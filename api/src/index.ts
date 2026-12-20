import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import {
  equalBytes,
  hashAnswer,
  hashVisitorKey,
  normalizeAnswer,
  signAccessToken,
  verifyAccessToken,
} from './access.js';

type Bindings = {
  DB: D1Database;
  TOKEN_SECRET?: string;
  RATE_LIMIT_SECRET?: string;
};

type Variables = {
  activeKeys: Set<string>;
};

type KeyRecord = {
  key_id: string;
  answer_hash: string;
  answer_salt: string;
  hash_iterations: number;
};

type AttemptRecord = {
  blocked_until: number | null;
};

type PostRecord = {
  id: string;
  slug: string;
  title: string;
  content_markdown: string;
};

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const WINDOW_MS = LOCK_MS;
const DUMMY_KEY: KeyRecord = {
  key_id: 'missing-key',
  answer_hash:
    '0000000000000000000000000000000000000000000000000000000000000000',
  answer_salt: '00000000000000000000000000000000',
  hash_iterations: 310_000,
};

function secretsAvailable(environment: Bindings): environment is Bindings & {
  TOKEN_SECRET: string;
  RATE_LIMIT_SECRET: string;
} {
  return Boolean(
    environment.TOKEN_SECRET &&
    environment.RATE_LIMIT_SECRET &&
    environment.TOKEN_SECRET.length >= 32 &&
    environment.RATE_LIMIT_SECRET.length >= 32,
  );
}

const requireAccess = createMiddleware<{
  Bindings: Bindings;
  Variables: Variables;
}>(async (context, next) => {
  const authorization = context.req.header('Authorization') ?? '';
  const match = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(authorization);
  if (!match || !secretsAvailable(context.env)) {
    return context.json({ error: 'Se requiere una llave activa.' }, 401);
  }
  const payload = await verifyAccessToken(match[1]!, context.env.TOKEN_SECRET);
  if (!payload)
    return context.json({ error: 'Se requiere una llave activa.' }, 401);
  context.set('activeKeys', new Set(payload.keys));
  await next();
});

app.get('/api/health', (context) =>
  context.json({ ok: true, service: 'unknow-api' }),
);

app.post('/api/unlock', async (context) => {
  if (!secretsAvailable(context.env)) {
    return context.json({ error: 'El acceso no está disponible.' }, 503);
  }

  let input: unknown;
  try {
    input = await context.req.json();
  } catch {
    return context.json({ error: 'Solicitud inválida.' }, 400);
  }
  if (
    !input ||
    typeof input !== 'object' ||
    !('slug' in input) ||
    !('answer' in input)
  ) {
    return context.json({ error: 'Solicitud inválida.' }, 400);
  }
  const { slug, answer } = input as { slug?: unknown; answer?: unknown };
  if (
    typeof slug !== 'string' ||
    slug.length > 180 ||
    typeof answer !== 'string' ||
    answer.length > 300
  ) {
    return context.json({ error: 'Solicitud inválida.' }, 400);
  }

  const normalized = normalizeAnswer(answer);
  const candidate = /^[a-z\d]+(?:-[a-z\d]+)*$/i.test(slug)
    ? await context.env.DB.prepare(
        `SELECT k.id AS key_id, k.answer_hash, k.answer_salt, k.hash_iterations
         FROM posts p JOIN post_keys pk ON pk.post_id = p.id JOIN keys k ON k.id = pk.key_id
         WHERE p.slug = ?1 AND p.status = 'published' LIMIT 1`,
      )
        .bind(slug)
        .first<KeyRecord>()
    : null;
  const key = candidate ?? DUMMY_KEY;
  const rateIdentity = candidate ? key.key_id : `missing:${slug}`;
  const visitorIp =
    context.req.header('cf-connecting-ip') ?? 'local-development';
  const bucketHash = await hashVisitorKey(
    context.env.RATE_LIMIT_SECRET,
    visitorIp,
    rateIdentity,
  );
  const now = Date.now();
  const attempt = await context.env.DB.prepare(
    'SELECT blocked_until FROM unlock_attempts WHERE bucket_hash = ?1',
  )
    .bind(bucketHash)
    .first<AttemptRecord>();

  if (attempt?.blocked_until && attempt.blocked_until > now) {
    context.header(
      'Retry-After',
      String(Math.ceil((attempt.blocked_until - now) / 1000)),
    );
    return context.json(
      { error: 'Demasiados intentos. Prueba de nuevo más tarde.' },
      429,
    );
  }

  let matches = false;
  try {
    const candidateHash = await hashAnswer(
      normalized,
      key.answer_salt,
      key.hash_iterations,
    );
    const storedHash = Uint8Array.from(
      key.answer_hash.match(/.{2}/g) ?? [],
      (byte) => Number.parseInt(byte, 16),
    );
    matches = Boolean(candidate && equalBytes(candidateHash, storedHash));
  } catch {
    return context.json({ error: 'El acceso no está disponible.' }, 503);
  }

  if (matches && candidate) {
    await context.env.DB.prepare(
      'DELETE FROM unlock_attempts WHERE bucket_hash = ?1',
    )
      .bind(bucketHash)
      .run();
    const token = await signAccessToken(
      [candidate.key_id],
      context.env.TOKEN_SECRET,
    );
    context.header('Cache-Control', 'no-store');
    return context.json({ token, expiresIn: 7 * 24 * 60 * 60 });
  }

  await context.env.DB.prepare(
    `INSERT INTO unlock_attempts (bucket_hash, failed_attempts, window_started_at, blocked_until)
     VALUES (?1, 1, ?2, NULL)
     ON CONFLICT(bucket_hash) DO UPDATE SET
       failed_attempts = CASE
         WHEN unlock_attempts.blocked_until > ?2 THEN unlock_attempts.failed_attempts
         WHEN unlock_attempts.window_started_at <= ?3 THEN 1
         ELSE unlock_attempts.failed_attempts + 1
       END,
       window_started_at = CASE WHEN unlock_attempts.window_started_at <= ?3 THEN ?2 ELSE unlock_attempts.window_started_at END,
       blocked_until = CASE
         WHEN unlock_attempts.blocked_until > ?2 THEN unlock_attempts.blocked_until
         WHEN unlock_attempts.window_started_at <= ?3 THEN NULL
         WHEN unlock_attempts.failed_attempts + 1 >= ?4 THEN ?5
         ELSE NULL
       END
     `,
  )
    .bind(bucketHash, now, now - WINDOW_MS, MAX_FAILURES, now + LOCK_MS)
    .run();

  return context.json({ error: 'Respuesta incorrecta.' }, 401);
});

app.get('/api/posts/:slug', requireAccess, async (context) => {
  const slug = context.req.param('slug');
  const link = await context.env.DB.prepare(
    `SELECT pk.key_id FROM posts p JOIN post_keys pk ON pk.post_id = p.id
     WHERE p.slug = ?1 AND p.status = 'published' LIMIT 1`,
  )
    .bind(slug)
    .first<{ key_id: string }>();
  if (!link || !context.get('activeKeys').has(link.key_id)) {
    return context.json({ error: 'La hoja no está disponible.' }, 404);
  }

  const post = await context.env.DB.prepare(
    `SELECT id, slug, title, content_markdown FROM posts
     WHERE slug = ?1 AND status = 'published' LIMIT 1`,
  )
    .bind(slug)
    .first<PostRecord>();
  if (!post) return context.json({ error: 'La hoja no está disponible.' }, 404);
  context.header('Cache-Control', 'no-store');
  return context.json({
    slug: post.slug,
    title: post.title,
    content: post.content_markdown,
  });
});

app.notFound((context) => context.json({ error: 'Not found' }, 404));

export default app;
