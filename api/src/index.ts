import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { cors } from 'hono/cors';
import { createAdminRouter } from './admin.js';
import { requestLimit } from './request-limit.js';
import {
  equalBytes,
  hashAnswer,
  hashDailyVisit,
  hashVisitorKey,
  normalizeAnswer,
  signAccessToken,
  TOKEN_LIFETIME_SECONDS,
  verifyAccessToken,
} from './access.js';

type Bindings = {
  DB: D1Database;
  IMAGES: R2Bucket;
  TOKEN_SECRET?: string;
  RATE_LIMIT_SECRET?: string;
  TURNSTILE_SECRET_KEY?: string;
  CORS_ORIGIN?: string;
  VIEW_FINGERPRINT_SECRET?: string;
  ADMIN_OWNER_EMAIL?: string;
  PUBLIC_SITE_URL?: string;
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
const verifiedAdminIdentities = new WeakMap<Request, string>();
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;
const WINDOW_MS = LOCK_MS;
const COMMENT_RATE_WINDOW_MS = 10 * 60 * 1000;
const COMMENT_RATE_LIMIT = 3;
const DUMMY_KEY: KeyRecord = {
  key_id: 'missing-key',
  answer_hash:
    '0000000000000000000000000000000000000000000000000000000000000000',
  answer_salt: '00000000000000000000000000000000',
  hash_iterations: 100_000,
};

function isBasicBot(userAgent: string): boolean {
  return (
    !userAgent ||
    userAgent.length > 512 ||
    /bot|crawler|spider|slurp|headless|curl|wget|python-requests|go-http-client|node-fetch|axios|lighthouse|pingdom|uptime|monitor/i.test(
      userAgent,
    )
  );
}

async function recordVisit(
  database: D1Database,
  secret: string,
  postId: string,
  ip: string,
  userAgent: string,
  now = new Date(),
): Promise<void> {
  const day = now.toISOString().slice(0, 10);
  const fingerprint = await hashDailyVisit(secret, day, ip, userAgent);
  await database.batch([
    database
      .prepare(
        `INSERT OR IGNORE INTO daily_view_fingerprints (post_id, visit_day, fingerprint)
         VALUES (?1, ?2, ?3)`,
      )
      .bind(postId, day, fingerprint),
    database
      .prepare(
        `INSERT INTO views (post_id, total)
         SELECT ?1, 1 WHERE changes() = 1
         ON CONFLICT(post_id) DO UPDATE SET total = views.total + 1`,
      )
      .bind(postId),
    database
      .prepare('DELETE FROM daily_view_fingerprints WHERE visit_day < ?1')
      .bind(day),
  ]);
}

app.use('/api/*', async (context, next) => {
  if (!context.env.CORS_ORIGIN) return next();
  const allowedOrigins = context.env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return cors({
    origin: (origin) => (allowedOrigins.includes(origin) ? origin : ''),
    allowHeaders: ['Authorization', 'Content-Type'],
    allowMethods: ['GET', 'POST', 'OPTIONS'],
    maxAge: 600,
  })(context, next);
});

app.use('/api/*', requestLimit);

function secureResponse(response: Response, pathname: string): Response {
  const headers = new Headers(response.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.set('Strict-Transport-Security', 'max-age=31536000');
  if (pathname.startsWith('/api/')) headers.set('Cache-Control', 'no-store');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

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

app.get('/api/posts', async (context) => {
  const authorization = context.req.header('Authorization') ?? '';
  const match = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(authorization);
  const payload =
    match && secretsAvailable(context.env)
      ? await verifyAccessToken(match[1]!, context.env.TOKEN_SECRET)
      : null;
  const unlockedKeys = new Set(payload?.keys ?? []);
  const results = await context.env.DB.prepare(
    `SELECT p.slug, p.title, k.question, k.id AS key_id,
            COALESCE(GROUP_CONCAT(t.name, char(31)), '') AS tags
     FROM posts p JOIN post_keys pk ON pk.post_id = p.id JOIN keys k ON k.id = pk.key_id
     LEFT JOIN post_tags pt ON pt.post_id = p.id LEFT JOIN tags t ON t.id = pt.tag_id
     WHERE p.status = 'published' AND p.hidden = 0
     GROUP BY p.id, p.slug, p.title, k.question, k.id
     ORDER BY p.created_at DESC, p.id DESC`,
  ).all<{
    slug: string;
    title: string;
    question: string;
    key_id: string;
    tags: string;
  }>();
  context.header('Cache-Control', 'no-store');
  return context.json({
    posts: (results.results ?? []).map(
      ({ slug, title, question, key_id, tags }) => ({
        slug,
        title,
        question,
        tags: tags ? tags.split(String.fromCharCode(31)) : [],
        unlocked: unlockedKeys.has(key_id),
      }),
    ),
  });
});

app.get('/api/ascii-gallery', async (context) => {
  const results = await context.env.DB.prepare(
    `SELECT id,slug,title,subtitle,body_html,data_blocks_html,scoped_css,script_content,tags,
            created_at AS createdAt,updated_at AS updatedAt
     FROM ascii_gallery_posts
     ORDER BY created_at DESC, id`,
  ).all<{
    id: string;
    slug: string;
    title: string;
    subtitle: string | null;
    body_html: string;
    data_blocks_html: string;
    scoped_css: string;
    script_content: string;
    tags: string;
    createdAt: string;
    updatedAt: string;
  }>();
  context.header('Cache-Control', 'public, max-age=300');
  return context.json({
    posts: (results.results ?? []).map((g) => ({
      id: g.id,
      slug: g.slug,
      title: g.title,
      subtitle: g.subtitle,
      tags: g.tags ? g.tags.split(',').filter(Boolean) : [],
      createdAt: g.createdAt,
    })),
  });
});

app.get('/api/ascii-gallery/:slug', async (context) => {
  const slug = context.req.param('slug');
  const post = await context.env.DB.prepare(
    `SELECT id,slug,title,subtitle,body_html,data_blocks_html,scoped_css,script_content,tags,
            created_at AS createdAt,updated_at AS updatedAt
     FROM ascii_gallery_posts WHERE slug=?1 LIMIT 1`,
  )
    .bind(slug)
    .first<{
      id: string;
      slug: string;
      title: string;
      subtitle: string | null;
      body_html: string;
      data_blocks_html: string;
      scoped_css: string;
      script_content: string;
      tags: string;
      createdAt: string;
      updatedAt: string;
    }>();
  if (!post) return context.json({ error: 'Obra no encontrada.' }, 404);

  if (
    context.env.VIEW_FINGERPRINT_SECRET &&
    context.env.VIEW_FINGERPRINT_SECRET.length >= 32
  ) {
    const userAgent = context.req.header('User-Agent') ?? '';
    if (!/bot|crawler|spider|slurp|headless|curl|wget|python-requests|go-http-client|node-fetch|axios|lighthouse|pingdom|uptime|monitor/i.test(userAgent)) {
      const ip = context.req.header('cf-connecting-ip') ?? 'local-development';
      const day = new Date().toISOString().slice(0, 10);
      const fingerprint = await hashDailyVisit(context.env.VIEW_FINGERPRINT_SECRET, day, ip, userAgent);
      await context.env.DB.batch([
        context.env.DB.prepare(
          `INSERT OR IGNORE INTO daily_view_fingerprints (post_id, visit_day, fingerprint) VALUES (?1, ?2, ?3)`,
        ).bind(post.id, day, fingerprint),
        context.env.DB.prepare(
          `INSERT INTO views (post_id, total) SELECT ?1, 1 WHERE changes() = 1
           ON CONFLICT(post_id) DO UPDATE SET total = views.total + 1`,
        ).bind(post.id),
      ]);
    }
  }

  context.header('Cache-Control', 'public, max-age=300');
  return context.json({
    slug: post.slug,
    title: post.title,
    subtitle: post.subtitle,
    bodyHtml: post.body_html,
    dataBlocksHtml: post.data_blocks_html,
    scopedCss: post.scoped_css,
    scriptContent: post.script_content,
    tags: post.tags ? post.tags.split(',').filter(Boolean) : [],
    viewCount: 0,
  });
});

app.get('/api/rss', async (context) => {
  const results = await context.env.DB.prepare(
    `SELECT slug, title, created_at FROM posts
     WHERE status = 'published' AND hidden = 0
     ORDER BY created_at DESC, id DESC LIMIT 50`,
  ).all<{ slug: string; title: string; created_at: string }>();
  const escapeXml = (value: string) =>
    value.replace(
      /[&<>"']/g,
      (character) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&apos;',
        })[character]!,
    );
  const origin = context.env.PUBLIC_SITE_URL || 'https://unknown-f0b.pages.dev';
  const items = (results.results ?? [])
    .map(
      (post) =>
        `<item><title>${escapeXml(post.title)}</title><link>${origin}/post/?slug=${encodeURIComponent(post.slug)}</link><guid isPermaLink="false">${escapeXml(post.slug)}</guid><pubDate>${new Date(post.created_at).toUTCString()}</pubDate></item>`,
    )
    .join('');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>unknown</title><link>${origin}</link><description>Títulos de entradas nuevas; contenido protegido.</description>${items}</channel></rss>`,
    {
      headers: {
        'Content-Type': 'application/rss+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    },
  );
});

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
    const authorization = context.req.header('Authorization') ?? '';
    const previousToken = /^Bearer ([A-Za-z0-9._-]{20,4096})$/.exec(
      authorization,
    );
    const previousPayload = previousToken
      ? await verifyAccessToken(previousToken[1]!, context.env.TOKEN_SECRET)
      : null;
    const token = await signAccessToken(
      [...(previousPayload?.keys ?? []), candidate.key_id],
      context.env.TOKEN_SECRET,
    );
    context.header('Cache-Control', 'no-store');
    return context.json({ token, expiresIn: TOKEN_LIFETIME_SECONDS });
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
  const userAgent = context.req.header('User-Agent') ?? '';
  if (
    context.env.VIEW_FINGERPRINT_SECRET &&
    context.env.VIEW_FINGERPRINT_SECRET.length >= 32 &&
    !isBasicBot(userAgent)
  ) {
    const ip = context.req.header('cf-connecting-ip') ?? 'local-development';
    await recordVisit(
      context.env.DB,
      context.env.VIEW_FINGERPRINT_SECRET,
      post.id,
      ip,
      userAgent,
    );
  }
  const viewRow = await context.env.DB.prepare(
    'SELECT total FROM views WHERE post_id = ?1',
  )
    .bind(post.id)
    .first<{ total: number }>();
  context.header('Cache-Control', 'no-store');
  return context.json({
    slug: post.slug,
    title: post.title,
    content: post.content_markdown,
    viewCount: viewRow?.total ?? 0,
  });
});

app.get('/api/images/:id', requireAccess, async (context) => {
  const images = await context.env.DB.prepare(
    `SELECT i.object_key AS objectKey, i.alt_text AS altText, pk.key_id AS keyId
     FROM images i
     JOIN posts p ON p.id = i.post_id
     JOIN post_keys pk ON pk.post_id = p.id
     WHERE i.id = ?1 AND p.status = 'published' LIMIT 1`,
  )
    .bind(context.req.param('id'))
    .all<{ objectKey: string; altText: string; keyId: string }>();
  const image = (images.results ?? []).find(({ keyId }) =>
    context.get('activeKeys').has(keyId),
  );
  if (!image) {
    return context.json({ error: 'La imagen no está disponible.' }, 404);
  }

  const object = await context.env.IMAGES.get(image.objectKey);
  if (!object)
    return context.json({ error: 'La imagen no está disponible.' }, 404);
  const contentType = object.httpMetadata?.contentType;
  if (!['image/webp', 'image/jpeg', 'image/png'].includes(contentType ?? '')) {
    return context.json({ error: 'La imagen no está disponible.' }, 404);
  }
  const headers = new Headers({
    'Content-Type': contentType!,
    'Content-Disposition': 'inline; filename="post-image"',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  return new Response(object.body, { headers });
});

type CommentInput = {
  alias?: unknown;
  body?: unknown;
  turnstileToken?: unknown;
  website?: unknown;
};

async function authorizedPostKey(
  database: D1Database,
  slug: string,
): Promise<string | null> {
  const row = await database
    .prepare(
      `SELECT pk.key_id FROM posts p JOIN post_keys pk ON pk.post_id = p.id
       WHERE p.slug = ?1 AND p.status = 'published' LIMIT 1`,
    )
    .bind(slug)
    .first<{ key_id: string }>();
  return row?.key_id ?? null;
}

app.get('/api/posts/:slug/comments', requireAccess, async (context) => {
  const keyId = await authorizedPostKey(
    context.env.DB,
    context.req.param('slug'),
  );
  if (!keyId || !context.get('activeKeys').has(keyId)) {
    return context.json({ error: 'La hoja no está disponible.' }, 404);
  }
  const rows = await context.env.DB.prepare(
    `SELECT alias, body, created_at FROM comments
     WHERE post_id = (SELECT id FROM posts WHERE slug = ?1 AND status = 'published')
       AND status = 'visible'
     ORDER BY created_at ASC, id ASC LIMIT 200`,
  )
    .bind(context.req.param('slug'))
    .all<{ alias: string | null; body: string; created_at: string }>();
  context.header('Cache-Control', 'no-store');
  return context.json({
    comments: (rows.results ?? []).map((comment) => ({
      alias: comment.alias || 'anónimo',
      body: comment.body,
      createdAt: comment.created_at,
    })),
  });
});

app.post('/api/posts/:slug/comments', requireAccess, async (context) => {
  const keyId = await authorizedPostKey(
    context.env.DB,
    context.req.param('slug'),
  );
  if (!keyId || !context.get('activeKeys').has(keyId)) {
    return context.json({ error: 'La hoja no está disponible.' }, 404);
  }
  if (
    !context.env.TURNSTILE_SECRET_KEY ||
    context.env.TURNSTILE_SECRET_KEY.length < 20 ||
    !secretsAvailable(context.env)
  ) {
    return context.json(
      { error: 'Los comentarios no están disponibles.' },
      503,
    );
  }

  let input: CommentInput;
  try {
    input = await context.req.json<CommentInput>();
  } catch {
    return context.json({ error: 'Solicitud inválida.' }, 400);
  }
  if (
    !input ||
    typeof input !== 'object' ||
    (input.alias !== undefined && typeof input.alias !== 'string') ||
    typeof input.body !== 'string' ||
    typeof input.turnstileToken !== 'string' ||
    typeof input.website !== 'string'
  ) {
    return context.json({ error: 'Solicitud inválida.' }, 400);
  }
  if (input.website.trim()) return context.json({ ok: true }, 202);
  const alias = (input.alias ?? '').trim();
  const body = input.body.trim();
  if (alias.length > 60 || body.length < 1 || body.length > 2000) {
    return context.json(
      { error: 'Revisa el alias y la longitud del comentario.' },
      400,
    );
  }
  if (input.turnstileToken.length < 1 || input.turnstileToken.length > 2048) {
    return context.json({ error: 'Completa la comprobación anti-spam.' }, 400);
  }

  let turnstilePassed = false;
  try {
    const verification = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          secret: context.env.TURNSTILE_SECRET_KEY,
          response: input.turnstileToken,
        }),
      },
    );
    const result = (await verification.json()) as { success?: boolean };
    turnstilePassed = verification.ok && result.success === true;
  } catch {
    return context.json({ error: 'No se pudo comprobar el anti-spam.' }, 503);
  }
  if (!turnstilePassed) {
    return context.json(
      { error: 'Completa de nuevo la comprobación anti-spam.' },
      400,
    );
  }

  const ip = context.req.header('cf-connecting-ip') ?? 'local-development';
  const bucketHash = await hashVisitorKey(
    context.env.RATE_LIMIT_SECRET,
    ip,
    `comment:${keyId}`,
  );
  const now = Date.now();
  const rate = await context.env.DB.prepare(
    `INSERT INTO comment_rate_limits (bucket_hash, window_started_at, attempts)
     VALUES (?1, ?2, 1)
     ON CONFLICT(bucket_hash) DO UPDATE SET
       attempts = CASE
         WHEN comment_rate_limits.window_started_at <= ?3 THEN 1
         ELSE comment_rate_limits.attempts + 1
       END,
       window_started_at = CASE
         WHEN comment_rate_limits.window_started_at <= ?3 THEN ?2
         ELSE comment_rate_limits.window_started_at
       END
     WHERE comment_rate_limits.window_started_at <= ?3
        OR comment_rate_limits.attempts < ?4`,
  )
    .bind(bucketHash, now, now - COMMENT_RATE_WINDOW_MS, COMMENT_RATE_LIMIT)
    .run();
  if (!rate.meta.changes) {
    return context.json(
      {
        error:
          'Has enviado varios comentarios. Prueba de nuevo en unos minutos.',
      },
      429,
    );
  }

  const post = await context.env.DB.prepare(
    `SELECT id FROM posts WHERE slug = ?1 AND status = 'published' LIMIT 1`,
  )
    .bind(context.req.param('slug'))
    .first<{ id: string }>();
  if (!post) return context.json({ error: 'La hoja no está disponible.' }, 404);
  await context.env.DB.prepare(
    `INSERT INTO comments (id, post_id, alias, body, status)
     VALUES (?1, ?2, ?3, ?4, 'visible')`,
  )
    .bind(crypto.randomUUID(), post.id, alias || null, body)
    .run();
  await context.env.DB.prepare(
    'DELETE FROM comment_rate_limits WHERE window_started_at <= ?1',
  )
    .bind(now - COMMENT_RATE_WINDOW_MS)
    .run();
  context.header('Cache-Control', 'no-store');
  return context.json({ ok: true }, 201);
});

app.route(
  '/',
  createAdminRouter((request) => verifiedAdminIdentities.get(request)),
);

app.notFound((context) => context.json({ error: 'Not found' }, 404));

export default {
  async fetch(
    request: Request,
    environment: Bindings,
    executionContext: ExecutionContext,
  ): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    try {
      const isAdminPath =
        pathname === '/admin' ||
        pathname.startsWith('/api/admin/') ||
        pathname === '/api/admin';
      if (isAdminPath) {
        const identity = await executionContext.access?.getIdentity();
        if (!identity?.email) {
          return Response.json(
            { error: 'Se requiere una sesión de Cloudflare Access.' },
            { status: 403, headers: { 'Cache-Control': 'no-store' } },
          );
        }
        verifiedAdminIdentities.set(request, identity.email);
      }
      const response = await app.fetch(request, environment, executionContext);
      return secureResponse(response, pathname);
    } catch {
      return secureResponse(
        Response.json(
          { error: 'Error interno del servidor.' },
          { status: 500, headers: { 'Cache-Control': 'no-store' } },
        ),
        pathname,
      );
    }
  },
};
