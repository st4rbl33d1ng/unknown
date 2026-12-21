import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { randomBytes } from 'node:crypto';
import { unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

const bundlePath = join(
  tmpdir(),
  `unknow-render-test-${randomBytes(8).toString('hex')}.mjs`,
);
const hostileComment = '<img src=x onerror="window.xssExecuted=true">';
let dom;
let imageRequestAuthorization = '';

before(async () => {
  await build({
    entryPoints: ['web/src/scripts/post.ts'],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    outfile: bundlePath,
  });
  dom = new JSDOM(
    '<!doctype html><html><head><meta name="api-base-url" content="https://api.test"><meta name="turnstile-site-key" content="test"></head><body><main><p id="post-status"></p><article id="post-sheet" hidden><h1 id="post-title"></h1><div id="post-content"></div><span id="view-count"></span><section id="comments" hidden><p id="comments-status"></p><div id="comment-list"></div><div id="comment-form-slot"></div></section></article></main></body></html>',
    { url: 'https://unknow.test/post/?slug=fixture' },
  );
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.localStorage = dom.window.localStorage;
  globalThis.location = dom.window.location;
  globalThis.fetch = async (input, options) => {
    const url = String(input);
    if (url.includes('/api/images/')) {
      imageRequestAuthorization = new Headers(options?.headers).get(
        'Authorization',
      );
      return new Response(Uint8Array.of(82, 73, 70, 70), {
        headers: { 'Content-Type': 'image/webp' },
      });
    }
    if (url.endsWith('/comments')) {
      return Response.json({
        comments: [
          {
            alias: 'Prueba',
            body: hostileComment,
            createdAt: '2026-12-21T00:00:00.000Z',
          },
        ],
      });
    }
    return Response.json({
      slug: 'fixture',
      title: 'Hoja de prueba',
      content:
        '# Contenido protegido\n\n<script>window.xssExecuted=true</script>\n\n<img src=x onerror="window.xssExecuted=true">\n\n![Imagen protegida](/api/images/00000000-0000-4000-8000-000000000000)\n\n[enlace](javascript:window.xssExecuted=true)',
      viewCount: 0,
    });
  };
  localStorage.setItem('unknow.access-token', 'test-token');
  await import(`${pathToFileURL(bundlePath).href}?run=${Date.now()}`);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (document.querySelector('.comment-text')) return;
    await delay(20);
  }
  throw new Error('The protected page did not finish rendering.');
});

after(() => {
  dom?.window.close();
  delete globalThis.window;
  delete globalThis.document;
  delete globalThis.localStorage;
  delete globalThis.location;
  delete globalThis.fetch;
  unlinkSync(bundlePath);
});

test('hostile Markdown is sanitized before insertion into the post', () => {
  const content = document.querySelector('#post-content');
  assert.ok(content.querySelector('h1'));
  assert.equal(content.querySelector('script'), null);
  assert.equal(content.querySelector('[onerror]'), null);
  assert.equal(content.querySelectorAll('img').length, 1);
  assert.match(content.querySelector('img').src, /^blob:/);
  assert.equal(imageRequestAuthorization, 'Bearer test-token');
  assert.equal(content.querySelector('a[href^="javascript:"]'), null);
  assert.equal(window.xssExecuted, undefined);
});

test('comments containing HTML are rendered only as literal text', () => {
  const comment = document.querySelector('.comment-text');
  assert.equal(comment.textContent, hostileComment);
  assert.equal(comment.querySelector('img'), null);
  assert.equal(window.xssExecuted, undefined);
});
