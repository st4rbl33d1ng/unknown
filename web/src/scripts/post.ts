import DOMPurify from 'dompurify';
import { marked } from 'marked';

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
        image.src = URL.createObjectURL(blob);
        image.referrerPolicy = 'no-referrer';
      } catch {
        image.remove();
      }
    }),
  );
}

async function loadPost(): Promise<void> {
  if (!apiBase) {
    status.textContent =
      'La puerta de lectura aún no está conectada a este sitio.';
    return;
  }
  if (!slug || !/^[a-z\d]+(?:-[a-z\d]+)*$/i.test(slug)) {
    status.textContent = 'Esta hoja no está en el índice.';
    return;
  }
  let token: string | null;
  try {
    token = localStorage.getItem(storageKey);
  } catch {
    status.textContent =
      'No se pudo leer la sesión guardada. Vuelve al índice y prueba la llave.';
    return;
  }
  if (!token) {
    status.textContent = 'Desbloquea esta hoja desde el índice.';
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
        'La sesión caducó. Vuelve al índice y prueba la llave de nuevo.';
      return;
    }
    if (response.status === 404) {
      status.textContent = 'La llave guardada no abre esta hoja.';
      return;
    }
    if (!response.ok) throw new Error('No se pudo abrir la hoja.');
    const post = (await response.json()) as ProtectedPost;
    document.querySelector('#post-title')!.textContent = post.title;
    const html = await marked.parse(post.content, { async: true });
    const postContent = document.querySelector<HTMLElement>('#post-content')!;
    postContent.innerHTML = DOMPurify.sanitize(html, {
      USE_PROFILES: { html: true },
    });
    await loadPrivateImages(postContent, token);
    const counter = document.querySelector<HTMLElement>('#view-count')!;
    const viewCount = Number.isSafeInteger(post.viewCount)
      ? Math.max(0, post.viewCount)
      : 0;
    const padded = String(viewCount).padStart(5, '0');
    counter.replaceChildren(
      ...padded.split('').map((digit) => {
        const cell = document.createElement('span');
        cell.setAttribute('aria-hidden', 'true');
        cell.textContent = digit;
        return cell;
      }),
    );
    counter.setAttribute('aria-label', `Visitas: ${viewCount}`);
    status.hidden = true;
    sheet.hidden = false;
    await loadComments(token);
  } catch {
    status.textContent = 'No se pudo conectar con la puerta del cuaderno.';
  }
}

function renderComment(comment: PublicComment): HTMLElement {
  const article = document.createElement('article');
  article.className = 'comment';
  const byline = document.createElement('p');
  byline.className = 'comment-byline';
  const date = new Date(comment.createdAt);
  const formattedDate = Number.isNaN(date.valueOf())
    ? ''
    : new Intl.DateTimeFormat('es', { dateStyle: 'medium' }).format(date);
  byline.textContent = formattedDate
    ? `${comment.alias} · ${formattedDate}`
    : comment.alias;
  const body = document.createElement('p');
  body.className = 'comment-text';
  body.textContent = comment.body;
  article.append(byline, body);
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
  commentsStatus.textContent = 'Cargando comentarios…';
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
      ? `${result.comments.length} comentarios.`
      : 'Todavía no hay comentarios.';
    renderCommentForm(token);
  } catch {
    commentsStatus.textContent = 'No se pudieron cargar los comentarios.';
  }
}

function renderCommentForm(token: string): void {
  if (!siteKey) {
    commentsStatus.textContent = 'Los comentarios aún no están habilitados.';
    return;
  }
  const form = document.createElement('form');
  form.className = 'comment-form';
  const aliasLabel = document.createElement('label');
  aliasLabel.className = 'field-label';
  aliasLabel.textContent = 'Alias (opcional)';
  const aliasInput = document.createElement('input');
  aliasInput.className = 'field-input';
  aliasInput.name = 'alias';
  aliasInput.maxLength = 60;
  aliasInput.autocomplete = 'nickname';
  aliasLabel.append(aliasInput);
  const bodyLabel = document.createElement('label');
  bodyLabel.className = 'field-label';
  bodyLabel.textContent = 'Tu comentario';
  const bodyInput = document.createElement('textarea');
  bodyInput.className = 'field-input comment-input';
  bodyInput.name = 'body';
  bodyInput.maxLength = 2000;
  bodyInput.required = true;
  bodyInput.rows = 5;
  bodyLabel.append(bodyInput);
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
  submit.className = 'button bevel';
  submit.type = 'submit';
  submit.textContent = 'Publicar comentario';
  const feedback = document.createElement('p');
  feedback.className = 'form-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  form.append(aliasLabel, bodyLabel, honeypot, widget, submit, feedback);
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
      feedback.textContent = 'No se pudo cargar la comprobación anti-spam.';
    });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    feedback.textContent = 'Enviando comentario…';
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
          result.error ?? 'No se pudo publicar el comentario.';
        return;
      }
      form.reset();
      turnstileToken = '';
      (window as TurnstileWindow).turnstile?.reset(turnstileWidgetId);
      feedback.textContent = 'Comentario publicado.';
      await loadComments(token);
    } catch {
      feedback.textContent = 'No se pudo conectar para publicar el comentario.';
    } finally {
      submit.disabled = false;
    }
  });
}

void loadPost();
