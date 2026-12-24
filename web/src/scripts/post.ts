import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { isReducedMotion, subscribeTick } from './motion';
import { MOTION_CONFIG } from './motion-config';

type ProtectedPost = {
  slug: string;
  title: string;
  content: string;
  viewCount: number;
};
type PublicComment = {
  alias: string;
  body: string;
  createdAt: string;
};
type TurnstileApi = {
  render: (
    element: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
};
type TurnstileWindow = Window & { turnstile?: TurnstileApi };

const storageKey = 'unknow.access-token';
const status = document.querySelector<HTMLParagraphElement>('#post-status')!;
const sheet = document.querySelector<HTMLElement>('#post-sheet')!;
const comments = document.querySelector<HTMLElement>('#comments')!;
const commentsStatus = document.querySelector<HTMLElement>('#comments-status')!;
const commentList = document.querySelector<HTMLElement>('#comment-list')!;
const commentFormSlot =
  document.querySelector<HTMLElement>('#comment-form-slot')!;
const configuredApi = document
  .querySelector<HTMLMetaElement>('meta[name="api-base-url"]')
  ?.content.replace(/\/+$/, '');
const localHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const apiBase = configuredApi || (localHost ? 'http://127.0.0.1:8787' : '');
const configuredSiteKey = document.querySelector<HTMLMetaElement>(
  'meta[name="turnstile-site-key"]',
)?.content;
const siteKey =
  configuredSiteKey || (localHost ? '1x00000000000000000000AA' : '');
const slug = new URL(window.location.href).searchParams.get('slug');
let turnstileToken = '';
let turnstileWidgetId: string | undefined;

/* R6: 1-bit Floyd-Steinberg dithering with cream (#E9DFBD) on dark (#000000).
   The original private image stays intact in R2; dithering runs client-side
   only after authenticated download with a valid session token. */
async function ditherImageBlob(blob: Blob): Promise<Blob> {
  if (
    typeof createImageBitmap !== 'function' ||
    typeof document.createElement !== 'function'
  ) {
    return blob;
  }
  try {
    const bitmap = await createImageBitmap(blob);
    const maxWidth = 720;
    const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return blob;
    }
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    const lum = new Float32Array(width * height);
    for (let i = 0; i < width * height; i += 1) {
      const idx = i * 4;
      lum[i] =
        0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
    }

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const i = y * width + x;
        const oldVal = lum[i];
        const newVal = oldVal >= 128 ? 255 : 0;
        const err = oldVal - newVal;
        lum[i] = newVal;
        if (x + 1 < width) lum[i + 1] += (err * 7) / 16;
        if (y + 1 < height) {
          if (x > 0) lum[i + width - 1] += (err * 3) / 16;
          lum[i + width] += (err * 5) / 16;
          if (x + 1 < width) lum[i + width + 1] += err / 16;
        }
      }
    }

    // Cream #E9DFBD = (233, 223, 189) on background #000000 = (0, 0, 0)
    for (let i = 0; i < width * height; i += 1) {
      const idx = i * 4;
      const on = lum[i] > 0;
      data[idx] = on ? 233 : 0;
      data[idx + 1] = on ? 223 : 0;
      data[idx + 2] = on ? 189 : 0;
      data[idx + 3] = 255;
    }
    ctx.putImageData(imageData, 0, 0);

    const dithered = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    );
    return dithered ?? blob;
  } catch {
    return blob;
  }
}

async function loadPrivateImages(
  container: HTMLElement,
  token: string,
): Promise<void> {
  const images = [...container.querySelectorAll<HTMLImageElement>('img')];
  await Promise.all(
    images.map(async (image) => {
      const source = image.getAttribute('src') ?? '';
      if (!/^\/api\/images\/[\da-f-]{36}$/i.test(source)) {
        image.remove();
        return;
      }
      try {
        const response = await fetch(`${apiBase}${source}`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!response.ok) {
          image.remove();
          return;
        }
        const blob = await response.blob();
        if (!['image/webp', 'image/jpeg', 'image/png'].includes(blob.type)) {
          image.remove();
          return;
        }
        const processed = await ditherImageBlob(blob);
        image.src = URL.createObjectURL(processed);
        image.referrerPolicy = 'no-referrer';
        image.classList.add('dithered-image');
      } catch {
        image.remove();
      }
    }),
  );
}

function renderVisitBar(viewCount: number): void {
  const counter = document.querySelector<HTMLElement>('#view-count')!;
  const safeCount = Number.isSafeInteger(viewCount)
    ? Math.max(0, viewCount)
    : 0;
  const percent = Math.max(
    0,
    Math.min(100, Math.round((safeCount / 100) * 100)),
  );

  const bar = document.createElement('span');
  bar.className = 'visit-bar';
  bar.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('span');
  fill.className = 'visit-bar-fill';
  fill.style.width = `${safeCount > 0 ? Math.max(4, percent) : 0}%`;
  bar.append(fill);

  const count = document.createElement('span');
  count.className = 'visit-count';
  count.setAttribute('aria-hidden', 'true');
  count.textContent = String(safeCount);

  counter.replaceChildren(bar, count);
  counter.setAttribute('aria-label', `Visitas: ${safeCount}`);
}

async function loadPost(): Promise<void> {
  if (!apiBase) {
    status.textContent = 'api no configurada para este entorno';
    return;
  }
  if (!slug || !/^[a-z\d]+(?:-[a-z\d]+)*$/i.test(slug)) {
    status.textContent = 'unknown: entrada no encontrada';
    status.classList.add('error-text');
    return;
  }
  let token: string | null;
  try {
    token = localStorage.getItem(storageKey);
  } catch {
    status.textContent =
      'no se pudo leer la sesión · vuelve al índice y prueba la llave';
    status.classList.add('error-text');
    return;
  }
  if (!token) {
    status.textContent = 'entrada bloqueada · desbloquea desde el índice';
    status.classList.add('error-text');
    return;
  }
  try {
    const response = await fetch(
      `${apiBase}/api/posts/${encodeURIComponent(slug)}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
    );
    if (response.status === 401) {
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // The API will continue rejecting the expired token.
      }
      status.textContent =
        'sesión caducada · vuelve al índice y prueba la llave de nuevo';
      status.classList.add('error-text');
      return;
    }
    if (response.status === 404) {
      status.textContent = 'la llave guardada no abre esta entrada';
      status.classList.add('error-text');
      return;
    }
    if (!response.ok) throw new Error('No se pudo abrir la entrada.');
    const post = (await response.json()) as ProtectedPost;
    document.querySelector('#post-title')!.textContent = post.title;
    const html = await marked.parse(post.content, { async: true });
    const postContent = document.querySelector<HTMLElement>('#post-content')!;
    postContent.innerHTML = DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
    });
    await loadPrivateImages(postContent, token);
    renderVisitBar(post.viewCount);
    status.hidden = true;
    sheet.hidden = false;
    revealUnlockedContent(postContent);
    await loadComments(token);
  } catch {
    status.textContent = 'no se pudo conectar con la api';
    status.classList.add('error-text');
  }
}

function renderComment(comment: PublicComment): HTMLElement {
  const article = document.createElement('article');
  article.className = 'comment-log';
  const meta = document.createElement('header');
  meta.className = 'comment-log-meta';
  const date = new Date(comment.createdAt);
  const formattedDate = Number.isNaN(date.valueOf())
    ? ''
    : new Intl.DateTimeFormat('es', { dateStyle: 'short' }).format(date);
  if (formattedDate) {
    const time = document.createElement('time');
    time.className = 'comment-log-date';
    time.textContent = `[${formattedDate}]`;
    meta.append(time);
  }
  const alias = document.createElement('span');
  alias.className = 'comment-log-alias';
  alias.textContent = `${comment.alias}:`;
  meta.append(alias);
  const body = document.createElement('p');
  body.className = 'comment-log-body comment-text';
  body.textContent = comment.body;
  article.append(meta, body);
  return article;
}

function loadTurnstile(): Promise<TurnstileApi> {
  const turnstileWindow = window as TurnstileWindow;
  if (turnstileWindow.turnstile)
    return Promise.resolve(turnstileWindow.turnstile);
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-turnstile-loader]',
    );
    const script = existing ?? document.createElement('script');
    script.addEventListener(
      'load',
      () => {
        if (turnstileWindow.turnstile) resolve(turnstileWindow.turnstile);
        else reject(new Error('Turnstile did not load.'));
      },
      { once: true },
    );
    script.addEventListener(
      'error',
      () => reject(new Error('Turnstile failed to load.')),
      { once: true },
    );
    if (!existing) {
      script.src =
        'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.turnstileLoader = 'true';
      document.head.append(script);
    }
  });
}

async function loadComments(token: string): Promise<void> {
  comments.hidden = false;
  commentsStatus.textContent = 'cargando comentarios…';
  if (!slug) return;
  try {
    const response = await fetch(
      `${apiBase}/api/posts/${encodeURIComponent(slug)}/comments`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
    );
    if (!response.ok) throw new Error('No se pudieron cargar comentarios.');
    const result = (await response.json()) as { comments: PublicComment[] };
    commentList.replaceChildren(...result.comments.map(renderComment));
    commentsStatus.textContent = result.comments.length
      ? `${result.comments.length} comentario${result.comments.length === 1 ? '' : 's'}`
      : 'sin comentarios todavía';
    renderCommentForm(token);
  } catch {
    commentsStatus.textContent = 'no se pudieron cargar los comentarios';
    commentsStatus.classList.add('error-text');
  }
}

function renderCommentForm(token: string): void {
  if (!siteKey) {
    commentsStatus.textContent = 'comentarios no habilitados';
    return;
  }
  const form = document.createElement('form');
  form.className = 'comment-form stack';

  const aliasWrap = document.createElement('div');
  aliasWrap.className = 'prompt-field';
  const aliasLabel = document.createElement('label');
  aliasLabel.className = 'prompt-label';
  aliasLabel.htmlFor = 'comment-alias';
  aliasLabel.textContent = 'alias (opcional)';
  const aliasControl = document.createElement('div');
  aliasControl.className = 'prompt-control';
  const aliasGlyph = document.createElement('span');
  aliasGlyph.className = 'prompt-glyph';
  aliasGlyph.setAttribute('aria-hidden', 'true');
  aliasGlyph.textContent = '>';
  const aliasInput = document.createElement('input');
  aliasInput.id = 'comment-alias';
  aliasInput.name = 'alias';
  aliasInput.maxLength = 60;
  aliasInput.autocomplete = 'nickname';
  aliasInput.placeholder = 'anónimo';
  aliasControl.append(aliasGlyph, aliasInput);
  aliasWrap.append(aliasLabel, aliasControl);

  const bodyWrap = document.createElement('label');
  bodyWrap.className = 'field';
  bodyWrap.textContent = 'comentario';
  const bodyInput = document.createElement('textarea');
  bodyInput.className = 'comment-input';
  bodyInput.name = 'body';
  bodyInput.maxLength = 2000;
  bodyInput.required = true;
  bodyInput.rows = 5;
  bodyInput.placeholder = 'escribe tu comentario…';
  bodyWrap.append(bodyInput);

  const honeypot = document.createElement('input');
  honeypot.type = 'text';
  honeypot.name = 'website';
  honeypot.autocomplete = 'off';
  honeypot.tabIndex = -1;
  honeypot.setAttribute('aria-hidden', 'true');
  honeypot.hidden = true;

  const widget = document.createElement('div');
  widget.className = 'turnstile-widget';

  const submit = document.createElement('button');
  submit.className = 'text-button';
  submit.type = 'submit';
  const keyHint = document.createElement('span');
  keyHint.className = 'text-button-key';
  keyHint.textContent = '[enter]';
  const labelSpan = document.createElement('span');
  labelSpan.textContent = 'publicar comentario';
  submit.append(keyHint, labelSpan);

  const feedback = document.createElement('p');
  feedback.className = 'form-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');

  form.append(aliasWrap, bodyWrap, honeypot, widget, submit, feedback);
  commentFormSlot.replaceChildren(form);

  void loadTurnstile()
    .then((turnstile) => {
      turnstileWidgetId = turnstile.render(widget, {
        sitekey: siteKey,
        callback: (value) => {
          turnstileToken = value;
        },
        'expired-callback': () => {
          turnstileToken = '';
        },
        'error-callback': () => {
          turnstileToken = '';
        },
      });
    })
    .catch(() => {
      feedback.textContent = 'no se pudo cargar la comprobación anti-spam';
      feedback.classList.add('error-text');
    });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    feedback.classList.remove('error-text');
    feedback.textContent = 'enviando comentario…';
    try {
      const response = await fetch(
        `${apiBase}/api/posts/${encodeURIComponent(slug!)}/comments`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            alias: aliasInput.value,
            body: bodyInput.value,
            website: honeypot.value,
            turnstileToken,
          }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok && response.status !== 202) {
        turnstileToken = '';
        (window as TurnstileWindow).turnstile?.reset(turnstileWidgetId);
        feedback.textContent =
          result.error ?? 'no se pudo publicar el comentario';
        feedback.classList.add('error-text');
        return;
      }
      form.reset();
      turnstileToken = '';
      (window as TurnstileWindow).turnstile?.reset(turnstileWidgetId);
      feedback.textContent = 'comentario publicado';
      await loadComments(token);
    } catch {
      feedback.textContent = 'error de conexión al publicar';
      feedback.classList.add('error-text');
    } finally {
      submit.disabled = false;
    }
  });
}

document.addEventListener('keydown', (event) => {
  const target = event.target instanceof HTMLElement ? event.target : null;
  const inInput = Boolean(
    target && ['INPUT', 'TEXTAREA'].includes(target.tagName),
  );
  if (event.key === 'Escape' && !inInput) {
    event.preventDefault();
    window.location.assign('/');
  }
});

function revealUnlockedContent(container: HTMLElement): void {
  let justUnlocked = false;
  try {
    justUnlocked = sessionStorage.getItem('unknow.just-unlocked') === '1';
    sessionStorage.removeItem('unknow.just-unlocked');
  } catch {
    justUnlocked = false;
  }
  if (!justUnlocked || !MOTION_CONFIG.unlock.enabled || isReducedMotion()) {
    return;
  }
  const blocks = [...container.children].filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
  if (blocks.length <= 1) return;
  blocks.forEach((b) => {
    b.hidden = true;
  });
  let idx = 0;
  const start = performance.now();
  const stop = subscribeTick((now) => {
    if (now - start >= MOTION_CONFIG.unlock.lineRevealMaxMs) {
      blocks.forEach((b) => {
        b.hidden = false;
      });
      stop();
      return;
    }
    if (idx < blocks.length) {
      blocks[idx]!.hidden = false;
      idx += 1;
    }
    if (idx >= blocks.length) stop();
  });
}

void loadPost();
