type PublicPost = {
  slug: string;
  title: string;
  question: string;
  tags: string[];
  unlocked: boolean;
};
const storageKey = 'unknow.access-token';
const status = document.querySelector<HTMLParagraphElement>('#list-status')!;
const list = document.querySelector<HTMLElement>('#post-list')!;
const search = document.querySelector<HTMLInputElement>('#post-search')!;
const searchStatus = document.querySelector<HTMLElement>('#search-status')!;
const configuredApi = document
  .querySelector<HTMLMetaElement>('meta[name="api-base-url"]')
  ?.content.replace(/\/+$/, '');
const localHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const apiBase = configuredApi || (localHost ? 'http://127.0.0.1:8787' : '');
const basePath = '';
let allPosts: PublicPost[] = [];

function renderFilteredPosts(): void {
  const query = search.value.trim().toLocaleLowerCase();
  const filtered = allPosts.filter((post) =>
    `${post.title} ${post.tags.join(' ')}`.toLocaleLowerCase().includes(query),
  );
  list.replaceChildren(...filtered.map(renderPost));
  searchStatus.textContent = query
    ? `${filtered.length} resultados en títulos y etiquetas.`
    : '';
}

function savedToken(): string | null {
  try {
    return localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function showPost(post: PublicPost): void {
  window.location.assign(
    `${basePath}/post/?slug=${encodeURIComponent(post.slug)}`,
  );
}

async function unlock(
  post: PublicPost,
  answer: string,
  feedback: HTMLElement,
  submit: HTMLButtonElement,
): Promise<void> {
  submit.disabled = true;
  feedback.textContent = 'Comprobando la llave…';
  const headers = new Headers({ 'Content-Type': 'application/json' });
  const token = savedToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  try {
    const response = await fetch(`${apiBase}/api/unlock`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ slug: post.slug, answer }),
    });
    const result = (await response.json()) as {
      token?: string;
      error?: string;
    };
    if (response.status === 429) {
      feedback.textContent =
        'Esta llave está en pausa por demasiados intentos. Prueba de nuevo en 15 minutos.';
    } else if (!response.ok || !result.token) {
      feedback.textContent =
        response.status === 401
          ? 'Esa respuesta no abre esta hoja.'
          : 'No se pudo comprobar la llave. Inténtalo más tarde.';
    } else {
      try {
        localStorage.setItem(storageKey, result.token);
      } catch {
        /* The page still opens with this request. */
      }
      showPost(post);
    }
  } catch {
    feedback.textContent = 'No se pudo conectar con la puerta del cuaderno.';
  } finally {
    submit.disabled = false;
  }
}

function renderPost(post: PublicPost): HTMLElement {
  const article = document.createElement('article');
  article.className = 'sheet post-card';
  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'hoja protegida';
  const heading = document.createElement('h2');
  const title = document.createElement('button');
  title.type = 'button';
  title.className = 'post-title';
  title.textContent = post.title;
  heading.append(title);
  article.append(eyebrow, heading);

  if (post.unlocked) {
    title.setAttribute('aria-label', `Abrir ${post.title}`);
    title.addEventListener('click', () => showPost(post));
    return article;
  }

  title.setAttribute('aria-expanded', 'false');
  const details = document.createElement('div');
  details.className = 'stack post-question';
  details.hidden = true;
  const question = document.createElement('p');
  question.className = 'question-copy';
  question.textContent = post.question;
  const form = document.createElement('form');
  form.className = 'stack';
  const label = document.createElement('label');
  label.className = 'field';
  label.textContent = 'Tu respuesta';
  const input = document.createElement('input');
  input.name = 'answer';
  input.type = 'password';
  input.autocomplete = 'off';
  input.required = true;
  input.maxLength = 300;
  input.setAttribute('aria-label', `Respuesta a: ${post.question}`);
  label.append(input);
  const submit = document.createElement('button');
  submit.className = 'button bevel';
  submit.type = 'submit';
  submit.textContent = 'Probar llave';
  const feedback = document.createElement('p');
  feedback.className = 'form-feedback';
  feedback.setAttribute('role', 'status');
  feedback.setAttribute('aria-live', 'polite');
  form.append(label, submit, feedback);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void unlock(post, input.value, feedback, submit);
  });
  title.addEventListener('click', () => {
    details.hidden = !details.hidden;
    title.setAttribute('aria-expanded', String(!details.hidden));
    if (!details.hidden) input.focus();
  });
  details.append(question, form);
  article.append(details);
  return article;
}

if (!apiBase) {
  status.textContent =
    'La puerta de lectura aún no está conectada a este sitio.';
} else {
  const rssLink = document.querySelector<HTMLAnchorElement>('#rss-link');
  if (rssLink) rssLink.href = `${apiBase}/api/rss`;
  search.addEventListener('input', renderFilteredPosts);
  const headers = new Headers();
  const token = savedToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  fetch(`${apiBase}/api/posts`, { headers, cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw new Error('No se pudo abrir el índice.');
      return response.json() as Promise<{ posts: PublicPost[] }>;
    })
    .then(({ posts }) => {
      allPosts = posts;
      renderFilteredPosts();
      status.textContent = posts.length
        ? `${posts.length} hojas en el índice.`
        : 'El cuaderno todavía está vacío.';
    })
    .catch(() => {
      status.textContent = 'No se pudo conectar con la puerta del cuaderno.';
    });
}
