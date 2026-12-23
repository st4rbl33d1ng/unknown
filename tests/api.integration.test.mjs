import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, pbkdf2Sync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, unlinkSync, writeFileSync } from 'node:fs';

const apiOrigin = 'http://127.0.0.1:8789';
const adminOrigin = 'http://127.0.0.1:8790';
const wranglerBin = fileURLToPath(
  new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url),
);
const answer = randomBytes(24).toString('hex');
const fixture = randomBytes(8).toString('hex');
const keyId = `test-key-${fixture}`;
const postId = `test-post-${fixture}`;
const slug = `test-post-${fixture}`;
const hiddenPostId = `test-hidden-${fixture}`;
const hiddenSlug = `oculta-${fixture}-${'x'.repeat(16)}`;
const salt = randomBytes(16);
const digest = pbkdf2Sync(answer, salt, 100_000, 32, 'sha256').toString('hex');
let worker;
let adminWorker;
const workerLogs = { public: '', admin: '' };
const generatedDevVars = 'api/.dev.vars';
let createdDevVars = false;
let integrationToken = '';

function startWorker(config, port, key) {
  const child = spawn(
    process.execPath,
    [
      wranglerBin,
      'dev',
      '--config',
      config,
      '--port',
      String(port),
      '--ip',
      '127.0.0.1',
    ],
    {
      cwd: '.',
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  );
  const keepLogs = (chunk) => {
    workerLogs[key] = `${workerLogs[key]}${chunk.toString()}`.slice(-8000);
  };
  child.stdout?.on('data', keepLogs);
  child.stderr?.on('data', keepLogs);
  return child;
}

function wrangler(args, options = {}) {
  const result = spawnSync(process.execPath, [wranglerBin, ...args], {
    cwd: '.',
    encoding: 'utf8',
    windowsHide: true,
    ...options,
  });
  if (result.status !== 0) {
    throw new Error(
      `Wrangler failed: ${result.error?.message || result.stderr || result.stdout}`,
    );
  }
  return result.stdout;
}

async function waitForWorker(url, label, key, child) {
  let lastStatus = 'sin respuesta';
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.exitCode !== null) {
      throw new Error(
        `${label} terminó con código ${child.exitCode}. ${workerLogs[key].slice(-2000)}`,
      );
    }
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(5000),
      });
      if (response.ok) return;
      lastStatus = `HTTP ${response.status}`;
    } catch {
      // The local Worker is still starting.
    }
    await delay(500);
  }
  throw new Error(
    `${label} no respondió (${lastStatus}). ${workerLogs[key].slice(-2000)}`,
  );
}

before(async () => {
  if (!existsSync(generatedDevVars)) {
    writeFileSync(
      generatedDevVars,
      [
        `TOKEN_SECRET=${randomBytes(48).toString('hex')}`,
        `RATE_LIMIT_SECRET=${randomBytes(48).toString('hex')}`,
        `VIEW_FINGERPRINT_SECRET=${randomBytes(48).toString('hex')}`,
        'CORS_ORIGIN=http://127.0.0.1:4321',
        'TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA',
        'ADMIN_OWNER_EMAIL=owner@localhost.invalid',
      ].join('\n'),
      { flag: 'wx' },
    );
    createdDevVars = true;
  }
  wrangler([
    'd1',
    'migrations',
    'apply',
    'unknow-db',
    '--local',
    '--config',
    'api/wrangler.jsonc',
  ]);
  const sql = `INSERT INTO keys (id, question, answer_hash, answer_salt, hash_algorithm, hash_iterations, internal_note) VALUES ('${keyId}', 'Pregunta de integración', '${digest}', '${salt.toString('hex')}', 'pbkdf2-sha256', 100000, ''); INSERT INTO posts (id, slug, title, content_markdown, status) VALUES ('${postId}', '${slug}', 'Hoja de integración', '# Contenido protegido\n\n<script>alert(1)</script>', 'published'); INSERT INTO post_keys (post_id, key_id) VALUES ('${postId}', '${keyId}'); INSERT INTO views (post_id, total) VALUES ('${postId}', 0); INSERT INTO posts (id, slug, title, content_markdown, status, hidden) VALUES ('${hiddenPostId}', '${hiddenSlug}', 'Hoja oculta de integración', '# Contenido oculto\n\nSolo por enlace directo.', 'published', 1); INSERT INTO post_keys (post_id, key_id) VALUES ('${hiddenPostId}', '${keyId}'); INSERT INTO views (post_id, total) VALUES ('${hiddenPostId}', 0);`;
  wrangler([
    'd1',
    'execute',
    'unknow-db',
    '--local',
    '--command',
    sql,
    '--config',
    'api/wrangler.jsonc',
  ]);
  worker = startWorker('api/wrangler.jsonc', 8789, 'public');
  await waitForWorker(
    `${apiOrigin}/api/health`,
    'Public Worker',
    'public',
    worker,
  );
  adminWorker = startWorker('api/wrangler-admin.jsonc', 8790, 'admin');
  await waitForWorker(
    `${adminOrigin}/api/admin/posts`,
    'Admin Worker',
    'admin',
    adminWorker,
  );
});

after(() => {
  worker?.kill();
  adminWorker?.kill();
  const sql = `DELETE FROM posts WHERE id IN ('${postId}', '${hiddenPostId}'); DELETE FROM keys WHERE id = '${keyId}';`;
  wrangler([
    'd1',
    'execute',
    'unknow-db',
    '--local',
    '--command',
    sql,
    '--config',
    'api/wrangler.jsonc',
  ]);
  if (createdDevVars) unlinkSync(generatedDevVars);
});

test('public listing exposes only public metadata, never Markdown', async () => {
  const response = await fetch(`${apiOrigin}/api/posts`);
  const data = await response.json();
  assert.equal(response.status, 200);
  const post = data.posts.find((item) => item.slug === slug);
  assert.deepEqual(Object.keys(post).sort(), [
    'question',
    'slug',
    'tags',
    'title',
    'unlocked',
  ]);
  assert.equal(JSON.stringify(data).includes('<script>'), false);
});

test('hidden posts stay out of the index and RSS but open through a direct unlock', async () => {
  const listing = await (await fetch(`${apiOrigin}/api/posts`)).json();
  assert.equal(
    listing.posts.some((item) => item.slug === hiddenSlug),
    false,
  );

  const rssResponse = await fetch(`${apiOrigin}/api/rss`);
  assert.equal(rssResponse.status, 200);
  assert.match(
    rssResponse.headers.get('content-type') ?? '',
    /^application\/rss\+xml/,
  );
  const rss = await rssResponse.text();
  assert.equal(rss.includes(hiddenSlug), false);
  assert.equal(rss.includes('Hoja oculta de integración'), false);
  assert.equal(rss.includes('Contenido protegido'), false);
  assert.ok(rss.includes(slug), 'RSS should list the visible fixture post');

  const unlocked = await fetch(`${apiOrigin}/api/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug: hiddenSlug, answer }),
  });
  assert.equal(unlocked.status, 200);
  const { token } = await unlocked.json();
  const direct = await fetch(`${apiOrigin}/api/posts/${hiddenSlug}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': 'unknow-integration-hidden-browser',
    },
  });
  assert.equal(direct.status, 200);
  const hidden = await direct.json();
  assert.equal(hidden.title, 'Hoja oculta de integración');
  assert.match(hidden.content, /Solo por enlace directo/);

  const listingAfterUnlock = await (
    await fetch(`${apiOrigin}/api/posts`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  ).json();
  assert.equal(
    listingAfterUnlock.posts.some((item) => item.slug === hiddenSlug),
    false,
  );
});

test('admin rejects a hidden post whose slug is not long enough', async () => {
  const response = await fetch(`${adminOrigin}/api/admin/posts`, {
    method: 'POST',
    headers: {
      Origin: adminOrigin,
      'X-Admin-Request': '1',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      slug: `oculta-${fixture}`,
      title: 'Oculta corta',
      content: 'Contenido de prueba.',
      status: 'published',
      hidden: true,
      keyId,
      tagIds: [],
    }),
  });
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /32 caracteres/);
});

test('post and comments are unavailable without a token or with a forged token', async () => {
  for (const path of [`/api/posts/${slug}`, `/api/posts/${slug}/comments`]) {
    for (const authorization of [undefined, 'Bearer forged.token.value']) {
      const response = await fetch(`${apiOrigin}${path}`, {
        headers: authorization ? { Authorization: authorization } : {},
      });
      assert.equal(response.status, 401);
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
  }
});

test('successful unlock returns a short-lived token and only that token reads content', async () => {
  const response = await fetch(`${apiOrigin}/api/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug, answer: `  ${answer.toUpperCase()}  ` }),
  });
  assert.equal(response.status, 200);
  const { token } = await response.json();
  integrationToken = token;
  assert.equal(typeof token, 'string');
  const payload = JSON.parse(
    Buffer.from(token.split('.')[0], 'base64url').toString(),
  );
  assert.equal(payload.expiresAt - payload.issuedAt, 24 * 60 * 60);
  const post = await fetch(`${apiOrigin}/api/posts/${slug}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'User-Agent': 'unknow-integration-browser',
    },
  });
  assert.equal(post.status, 200);
  assert.match((await post.json()).content, /<script>alert\(1\)<\/script>/);
});

test('R2 images upload through admin and stay behind the post token', async () => {
  const unavailable = await fetch(
    `${apiOrigin}/api/images/${randomBytes(16).toString('hex')}`,
  );
  assert.equal(unavailable.status, 401);

  const bytes = Buffer.from(
    'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==',
    'base64',
  );
  const form = new FormData();
  form.set('postId', postId);
  form.set('altText', 'Imagen de prueba');
  form.set('file', new Blob([bytes], { type: 'image/webp' }), 'image.webp');
  const uploaded = await fetch(`${apiOrigin}/api/admin/images/upload`, {
    method: 'POST',
    headers: { Origin: apiOrigin, 'X-Admin-Request': '1' },
    body: form,
  });
  assert.equal(uploaded.status, 201);
  const { image } = await uploaded.json();

  const locked = await fetch(`${apiOrigin}/api/images/${image.id}`);
  assert.equal(locked.status, 401);
  const unlocked = await fetch(`${apiOrigin}/api/images/${image.id}`, {
    headers: { Authorization: `Bearer ${integrationToken}` },
  });
  assert.equal(unlocked.status, 200);
  assert.equal(unlocked.headers.get('content-type'), 'image/webp');
  assert.deepEqual(Buffer.from(await unlocked.arrayBuffer()), bytes);

  const removed = await fetch(`${apiOrigin}/api/admin/images/${image.id}`, {
    method: 'DELETE',
    headers: { Origin: apiOrigin, 'X-Admin-Request': '1' },
  });
  assert.equal(removed.status, 200);
});

test('admin worker enforces write limits and serves private images to the public API', async () => {
  const adminHeaders = { Origin: adminOrigin, 'X-Admin-Request': '1' };
  const crossOrigin = await fetch(`${adminOrigin}/api/admin/posts`, {
    method: 'POST',
    headers: {
      Origin: 'https://attacker.example',
      'X-Admin-Request': '1',
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  assert.equal(crossOrigin.status, 403);

  const oversizedJson = await fetch(`${adminOrigin}/api/admin/posts`, {
    method: 'POST',
    headers: { ...adminHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'x'.repeat(130_000) }),
  });
  assert.equal(oversizedJson.status, 413);

  const oversizedForm = new FormData();
  oversizedForm.set('postId', postId);
  oversizedForm.set('altText', 'Demasiado grande');
  oversizedForm.set(
    'file',
    new Blob([Buffer.alloc(4_200_000)], { type: 'image/webp' }),
    'image.webp',
  );
  const oversizedUpload = await fetch(
    `${adminOrigin}/api/admin/images/upload`,
    { method: 'POST', headers: adminHeaders, body: oversizedForm },
  );
  assert.equal(oversizedUpload.status, 413);

  const bytes = Buffer.from(
    'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA/v89WAAAAA==',
    'base64',
  );
  const form = new FormData();
  form.set('postId', postId);
  form.set('altText', 'Imagen desde el Worker administrativo');
  form.set('file', new Blob([bytes], { type: 'image/webp' }), 'image.webp');
  const uploaded = await fetch(`${adminOrigin}/api/admin/images/upload`, {
    method: 'POST',
    headers: adminHeaders,
    body: form,
  });
  assert.equal(uploaded.status, 201);
  const { image } = await uploaded.json();

  const served = await fetch(`${apiOrigin}/api/images/${image.id}`, {
    headers: { Authorization: `Bearer ${integrationToken}` },
  });
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/webp');
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), bytes);

  const removed = await fetch(`${adminOrigin}/api/admin/images/${image.id}`, {
    method: 'DELETE',
    headers: adminHeaders,
  });
  assert.equal(removed.status, 200);
});

test('daily view fingerprints deduplicate repeated visits', async () => {
  const tokenResponse = await fetch(`${apiOrigin}/api/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug, answer }),
  });
  const { token } = await tokenResponse.json();
  const visit = (userAgent) =>
    fetch(`${apiOrigin}/api/posts/${slug}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': userAgent,
      },
    }).then((response) => response.json());
  const first = await visit('unknow-integration-browser');
  const repeat = await visit('unknow-integration-browser');
  const otherBrowser = await visit('unknow-integration-browser-2');
  assert.equal(first.viewCount, 1);
  assert.equal(repeat.viewCount, 1);
  assert.equal(otherBrowser.viewCount, 2);
});

test('comment route rejects empty Turnstile tokens and oversized writes', async () => {
  const tokenResponse = await fetch(`${apiOrigin}/api/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug, answer }),
  });
  const { token } = await tokenResponse.json();
  const comments = await fetch(`${apiOrigin}/api/posts/${slug}/comments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      alias: '',
      body: '<script>alert(1)</script>',
      turnstileToken: '',
      website: '',
    }),
  });
  assert.equal(comments.status, 400);
  const tooLarge = await fetch(`${apiOrigin}/api/unlock`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slug, answer: 'x'.repeat(130_000) }),
  });
  assert.equal(tooLarge.status, 413);
});

test('wrong answer and nonexistent slug use the same denial response', async () => {
  const failures = await Promise.all([
    fetch(`${apiOrigin}/api/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug, answer: 'incorrecta' }),
    }),
    fetch(`${apiOrigin}/api/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        slug: `missing-${fixture}`,
        answer: 'incorrecta',
      }),
    }),
  ]);
  const responses = await Promise.all(
    failures.map(async (response) => [response.status, await response.text()]),
  );
  assert.deepEqual(responses[0], responses[1]);
  assert.equal(responses[0][0], 401);
});
