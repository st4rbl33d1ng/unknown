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
const tagFilters = document.querySelector<HTMLElement>('#tag-filters')!;
const modalWrap = document.querySelector<HTMLElement>('#unlock-modal-wrap')!;
const modalTitle = document.querySelector<HTMLElement>(
  '#unlock-modal .modal-title',
)!;
const modalQuestion = document.querySelector<HTMLElement>('#modal-question')!;
const unlockForm = document.querySelector<HTMLFormElement>('#unlock-form')!;
const unlockAnswer =
  document.querySelector<HTMLInputElement>('#unlock-answer')!;
const unlockFeedback =
  document.querySelector<HTMLParagraphElement>('#unlock-feedback')!;
const closeButtons = document.querySelectorAll<HTMLButtonElement>(
  '#unlock-modal-wrap [data-modal-close]',
);
const backdrop = document.querySelector<HTMLElement>(
  '#unlock-modal-wrap .modal-backdrop',
)!;

const configuredApi = document
  .querySelector<HTMLMetaElement>('meta[name="api-base-url"]')
  ?.content.replace(/\/+$/, '');
const localHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const apiBase = configuredApi || (localHost ? 'http://127.0.0.1:8787' : '');
const basePath = '';

let allPosts: PublicPost[] = [];
let visiblePosts: PublicPost[] = [];
let selectedIndex = 0;
let activeTag = '';
let activeModalPost: PublicPost | null = null;
let typewriterTimer: number | undefined;
let lastFocusedElement: HTMLElement | null = null;

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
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

function stopTypewriter(): void {
  if (typewriterTimer !== undefined) {
    window.clearInterval(typewriterTimer);
    typewriterTimer = undefined;
  }
}

function typeText(target: HTMLElement, text: string): void {
  stopTypewriter();
  if (prefersReducedMotion() || !text) {
    target.textContent = text;
    return;
  }
  target.textContent = '';
  let index = 0;
  typewriterTimer = window.setInterval(() => {
    index += 1;
    target.textContent = text.slice(0, index);
    if (index >= text.length) stopTypewriter();
  }, 18);
}

function setFeedback(message: string, isError = false): void {
  unlockFeedback.textContent = message;
  unlockFeedback.hidden = !message;
  unlockFeedback.classList.toggle('error-text', isError);
}

function openUnlockModal(post: PublicPost): void {
  activeModalPost = post;
  lastFocusedElement =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
  modalTitle.textContent = `${post.title} // acceso`;
  unlockForm.reset();
  setFeedback('');
  modalWrap.hidden = false;
  typeText(modalQuestion, post.question);
  unlockAnswer.focus();
}

function closeUnlockModal(): void {
  if (modalWrap.hidden) return;
  stopTypewriter();
  modalWrap.hidden = true;
  activeModalPost = null;
  unlockForm.reset();
  setFeedback('');
  lastFocusedElement?.focus();
}

function activatePost(post: PublicPost): void {
  if (post.unlocked) showPost(post);
  else openUnlockModal(post);
}

async function unlock(
  post: PublicPost,
  answer: string,
  submit: HTMLButtonElement | null,
): Promise<void> {
  if (submit) submit.disabled = true;
  setFeedback('comprobando llave…', false);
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
      setFeedback('demasiados intentos · acceso en pausa por 15 minutos', true);
    } else if (!response.ok || !result.token) {
      setFeedback(
        response.status === 401
          ? 'esa respuesta no abre esta entrada'
          : 'no se pudo comprobar la llave · inténtalo más tarde',
        true,
      );
    } else {
      try {
        localStorage.setItem(storageKey, result.token);
      } catch {
        /* The page still opens with this request. */
      }
      showPost(post);
    }
  } catch {
    setFeedback('error de conexión con el servidor', true);
  } finally {
    if (submit) submit.disabled = false;
  }
}

function renderTagFilters(): void {
  const tags = [
    ...new Set(allPosts.flatMap((post) => post.tags.map((t) => t.trim()))),
  ]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, 'es'));

  if (!tags.length) {
    tagFilters.hidden = true;
    tagFilters.replaceChildren();
    return;
  }

  tagFilters.hidden = false;
  const allBtn = document.createElement('button');
  allBtn.type = 'button';
  allBtn.className = activeTag ? 'tag-badge' : 'tag-badge is-active';
  allBtn.textContent = '#todas';
  allBtn.setAttribute('aria-pressed', String(!activeTag));
  allBtn.addEventListener('click', () => {
    activeTag = '';
    selectedIndex = 0;
    renderTagFilters();
    renderFilteredPosts();
  });

  const buttons = tags.map((tag) => {
    const button = document.createElement('button');
    button.type = 'button';
    const isActive = activeTag === tag;
    button.className = isActive ? 'tag-badge is-active' : 'tag-badge';
    button.textContent = `#${tag}`;
    button.setAttribute('aria-pressed', String(isActive));
    button.addEventListener('click', () => {
      activeTag = isActive ? '' : tag;
      selectedIndex = 0;
      renderTagFilters();
      renderFilteredPosts();
    });
    return button;
  });

  tagFilters.replaceChildren(allBtn, ...buttons);
}

function updateSelection(): void {
  const rows = [...list.querySelectorAll<HTMLElement>('.post-row')];
  rows.forEach((row, index) => {
    const isSelected = index === selectedIndex;
    row.classList.toggle('is-selected', isSelected);
    if (isSelected) row.scrollIntoView({ block: 'nearest' });
  });
}

function renderPostRow(post: PublicPost, index: number): HTMLElement {
  const article = document.createElement('article');
  article.className =
    index === selectedIndex ? 'post-row is-selected' : 'post-row';
  article.dataset.index = String(index);

  const main = document.createElement('div');
  main.className = 'post-row-main';

  const title = document.createElement('button');
  title.type = 'button';
  title.className = 'post-row-title post-row-button';
  title.textContent = post.title;
  title.addEventListener('click', () => {
    selectedIndex = index;
    updateSelection();
    activatePost(post);
  });

  const meta = document.createElement('p');
  meta.className = 'post-row-meta';
  const tagText = post.tags.length
    ? post.tags.map((t) => `#${t}`).join(' ')
    : '#sin-etiqueta';
  const tagSpan = document.createElement('span');
  tagSpan.textContent = tagText;
  const sep = document.createElement('span');
  sep.setAttribute('aria-hidden', 'true');
  sep.textContent = '·';
  const statusSpan = document.createElement('span');
  statusSpan.textContent = post.unlocked ? 'desbloqueado' : 'bloqueado';
  meta.append(tagSpan, sep, statusSpan);
  main.append(title, meta);

  const stats = document.createElement('div');
  stats.className = 'post-row-stats';
  const action = document.createElement('span');
  action.className = 'post-row-date';
  action.textContent = post.unlocked ? '[enter] abrir' : '[enter] llave';
  stats.append(action);

  article.append(main, stats);
  article.addEventListener('mouseenter', () => {
    selectedIndex = index;
    updateSelection();
  });
  return article;
}

function renderFilteredPosts(): void {
  const query = search.value.trim().toLocaleLowerCase();
  visiblePosts = allPosts.filter((post) => {
    const matchesTag = !activeTag || post.tags.includes(activeTag);
    const matchesQuery =
      !query ||
      `${post.title} ${post.tags.join(' ')}`
        .toLocaleLowerCase()
        .includes(query);
    return matchesTag && matchesQuery;
  });

  if (selectedIndex >= visiblePosts.length) selectedIndex = 0;

  list.replaceChildren(...visiblePosts.map(renderPostRow));

  if (query || activeTag) {
    searchStatus.textContent = `${visiblePosts.length} resultado${visiblePosts.length === 1 ? '' : 's'}.`;
  } else {
    searchStatus.textContent = '';
  }
}

closeButtons.forEach((button) => {
  button.addEventListener('click', closeUnlockModal);
});
backdrop.addEventListener('click', closeUnlockModal);

unlockForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!activeModalPost) return;
  const submit = unlockForm.querySelector<HTMLButtonElement>(
    'button[type="submit"]',
  );
  void unlock(activeModalPost, unlockAnswer.value, submit);
});

document.addEventListener('keydown', (event) => {
  const target = event.target instanceof HTMLElement ? event.target : null;
  const inInput = Boolean(
    target && ['INPUT', 'TEXTAREA'].includes(target.tagName),
  );

  if (event.key === 'Escape') {
    if (!modalWrap.hidden) {
      event.preventDefault();
      closeUnlockModal();
      return;
    }
    if (document.activeElement === search) {
      search.blur();
      return;
    }
  }

  if (!modalWrap.hidden || inInput || event.ctrlKey || event.metaKey) return;

  if (event.key === '/') {
    event.preventDefault();
    search.focus();
    return;
  }

  if (!visiblePosts.length) return;

  if (event.key === 'j' || event.key === 'ArrowDown') {
    event.preventDefault();
    selectedIndex = Math.min(visiblePosts.length - 1, selectedIndex + 1);
    updateSelection();
  } else if (event.key === 'k' || event.key === 'ArrowUp') {
    event.preventDefault();
    selectedIndex = Math.max(0, selectedIndex - 1);
    updateSelection();
  } else if (event.key === 'Enter' && target?.tagName !== 'A') {
    if (target?.tagName === 'BUTTON') return;
    event.preventDefault();
    activatePost(visiblePosts[selectedIndex]);
  }
});

if (!apiBase) {
  status.textContent = 'api no configurada para este entorno';
} else {
  const rssLink = document.querySelector<HTMLAnchorElement>('#rss-link');
  if (rssLink) rssLink.href = `${apiBase}/api/rss`;
  search.addEventListener('input', () => {
    selectedIndex = 0;
    renderFilteredPosts();
  });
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
      status.textContent = posts.length
        ? `${posts.length} entrada${posts.length === 1 ? '' : 's'} en el índice`
        : 'el índice todavía está vacío';
      renderTagFilters();
      renderFilteredPosts();
    })
    .catch(() => {
      status.textContent = 'no se pudo conectar con la api';
      status.classList.add('error-text');
    });
}
