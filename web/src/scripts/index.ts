import {
  isReducedMotion,
  randomGlyph,
  scrambleText,
  subscribeTick,
} from './motion';
import { MOTION_CONFIG } from './motion-config';

type PublicPost = {
  slug: string;
  title: string;
  question: string;
  tags: string[];
  unlocked: boolean;
};

const storageKey = 'unknow.access-token';
const bootStorageKey = 'unknow.booted';
const unlockedFlagKey = 'unknow.just-unlocked';

const brandText = document.querySelector<HTMLElement>('#brand-text');
const bootLine = document.querySelector<HTMLParagraphElement>('#boot-line');
const status = document.querySelector<HTMLParagraphElement>('#list-status')!;
const list = document.querySelector<HTMLElement>('#post-list')!;
const starField = document.querySelector<HTMLElement>('#star-field');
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

let visiblePosts: PublicPost[] = [];
let selectedIndex = 0;
let activeModalPost: PublicPost | null = null;
let typewriterStop: (() => void) | undefined;
let lastFocusedElement: HTMLElement | null = null;
let starLitBySelection: ((index: number) => void) | undefined;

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
  typewriterStop?.();
  typewriterStop = undefined;
}

function typeText(target: HTMLElement, text: string): void {
  stopTypewriter();
  if (isReducedMotion() || !text) {
    target.textContent = text;
    return;
  }
  target.textContent = '';
  let index = 0;
  const stop = subscribeTick(() => {
    index += 2;
    target.textContent = text.slice(0, index);
    if (index >= text.length) stopTypewriter();
  });
  typewriterStop = stop;
}

function setFeedback(message: string, mutedStrike = false): void {
  unlockFeedback.textContent = message;
  unlockFeedback.hidden = !message;
  unlockFeedback.classList.toggle('error-text', mutedStrike);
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
  let step = 0;
  const frames = [
    '[▮▯▯▯▯▯]',
    '[▮▮▯▯▯▯]',
    '[▮▮▮▯▯▯]',
    '[▮▮▮▮▯▯]',
    '[▮▮▮▮▮▯]',
    '[▮▮▮▮▮▮]',
  ];
  const stopBar =
    MOTION_CONFIG.unlock.enabled && !isReducedMotion()
      ? subscribeTick(() => {
          step = (step + 1) % frames.length;
          setFeedback(`descifrando ${frames[step]}`, false);
        })
      : undefined;
  if (!stopBar) setFeedback('comprobando llave…', false);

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
      attempts?: number;
      error?: string;
    };
    stopBar?.();
    if (response.status === 429) {
      setFeedback('acceso en pausa · demasiados intentos (15 min)', false);
    } else if (!response.ok || !result.token) {
      const msg =
        response.status === 401
          ? typeof result.attempts === 'number'
            ? `acceso denegado · ${result.attempts} intentos`
            : 'acceso denegado · esa respuesta no abre esta entrada'
          : 'no se pudo comprobar la llave · inténtalo más tarde';
      if (MOTION_CONFIG.unlock.enabled && !isReducedMotion()) {
        unlockFeedback.hidden = false;
        unlockFeedback.classList.remove('error-text');
        scrambleText(unlockFeedback, msg, 240);
      } else {
        setFeedback(msg, false);
      }
    } else {
      try {
        localStorage.setItem(storageKey, result.token);
        sessionStorage.setItem(unlockedFlagKey, '1');
      } catch {
        /* The page still opens with this request. */
      }
      showPost(post);
    }
  } catch {
    stopBar?.();
    setFeedback('error de conexión con el servidor', false);
  } finally {
    if (submit) submit.disabled = false;
  }
}

function censorTagText(text: string): string {
  return text.replace(/[^#\s]/g, '█');
}

function initLogoMotion(): void {
  if (!brandText || !MOTION_CONFIG.logo.enabled || isReducedMotion()) return;
  scrambleText(brandText, 'unknown', MOTION_CONFIG.logo.scrambleDurationMs);
  window.setInterval(() => {
    if (document.hidden || isReducedMotion()) return;
    const chars = 'unknown'.split('');
    const idx = Math.floor(Math.random() * chars.length);
    chars[idx] = randomGlyph();
    brandText.textContent = chars.join('');
    window.setTimeout(() => {
      brandText.textContent = 'unknown';
    }, MOTION_CONFIG.logo.glitchDurationMs);
  }, MOTION_CONFIG.logo.glitchIntervalMs);
}

function initStars(): void {
  if (!starField || !MOTION_CONFIG.stars.enabled) return;
  const count = Math.min(
    5,
    MOTION_CONFIG.stars.count,
    MOTION_CONFIG.stars.positions.length,
  );
  const stars: { el: HTMLSpanElement; xPct: number; yPct: number; periodMs: number; phase: number }[] = [];
  starField.replaceChildren();

  for (let i = 0; i < count; i += 1) {
    const pos = MOTION_CONFIG.stars.positions[i]!;
    const el = document.createElement('span');
    el.className = 'ascii-star';
    el.textContent = MOTION_CONFIG.stars.glyphs[i % MOTION_CONFIG.stars.glyphs.length]!;
    el.style.left = `${pos.xPct}%`;
    el.style.top = `${pos.yPct}%`;
    starField.append(el);
    stars.push({ el, ...pos });
  }

  if (isReducedMotion()) return;

  let driftStep = 0;
  let lastDrift = performance.now();
  subscribeTick((now) => {
    const glyphs = MOTION_CONFIG.stars.glyphs;
    for (const s of stars) {
      const idx = Math.floor((now / s.periodMs) * glyphs.length + s.phase) % glyphs.length;
      s.el.textContent = glyphs[idx]!;
    }
    if (now - lastDrift >= MOTION_CONFIG.stars.driftIntervalMs) {
      lastDrift = now;
      driftStep = (driftStep + 1) % 3;
      const offset = driftStep === 1 ? '1ch' : driftStep === 2 ? '-1ch' : '0px';
      if (stars[0]) stars[0].el.style.marginLeft = offset;
      if (stars[2]) stars[2].el.style.marginTop = offset;
    }
  });

  starLitBySelection = (rowIndex: number) => {
    if (!stars.length) return;
    const target = rowIndex % stars.length;
    stars.forEach((s, i) => s.el.classList.toggle('is-lit', i === target));
  };

  const hasFinePointer =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (hasFinePointer) {
    document.addEventListener('pointermove', (event) => {
      if (document.hidden) return;
      const rect = starField.getBoundingClientRect();
      const nx = (event.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (event.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      let closestIdx = -1;
      let closestDist = Infinity;

      stars.forEach((s, i) => {
        const px = Math.round(nx * 4);
        const py = Math.round(ny * 4);
        s.el.style.transform = `translate(${px}px, ${py}px)`;
        const sx = rect.left + (rect.width * s.xPct) / 100;
        const sy = rect.top + (rect.height * s.yPct) / 100;
        const d = Math.hypot(event.clientX - sx, event.clientY - sy);
        if (d < closestDist) {
          closestDist = d;
          closestIdx = i;
        }
      });

      stars.forEach((s, i) =>
        s.el.classList.toggle('is-lit', i === closestIdx && closestDist < 260),
      );
    });
  }
}

type RowController = {
  article: HTMLElement;
  setActive: (active: boolean, animate: boolean) => void;
  blinkTag: () => void;
};

let rowControllers: RowController[] = [];

function updateSelection(): void {
  rowControllers.forEach((ctrl, index) => {
    const isSelected = index === selectedIndex;
    ctrl.article.classList.toggle('is-selected', isSelected);
    ctrl.setActive(isSelected, false);
    if (isSelected) ctrl.article.scrollIntoView({ block: 'nearest' });
  });
  starLitBySelection?.(selectedIndex);
}

function renderPostRow(post: PublicPost, index: number): RowController {
  const article = document.createElement('article');
  article.className =
    index === selectedIndex ? 'post-row is-selected' : 'post-row';
  article.dataset.index = String(index);

  const main = document.createElement('div');
  main.className = 'post-row-main';

  const tagText = post.tags.length
    ? post.tags.map((t) => `#${t}`).join(' ')
    : '#sin-etiqueta';
  const censored =
    MOTION_CONFIG.rows.enabled && MOTION_CONFIG.rows.censorTags
      ? censorTagText(tagText)
      : tagText;

  const titleBtn = document.createElement('button');
  titleBtn.type = 'button';
  titleBtn.className = 'post-row-title post-row-button';
  titleBtn.setAttribute(
    'aria-label',
    `${post.title}. ${tagText}. ${post.unlocked ? 'desbloqueado' : 'bloqueado'}`,
  );

  const prefixSpan = document.createElement('span');
  prefixSpan.className = 'post-row-prefix';
  prefixSpan.setAttribute('aria-hidden', 'true');
  prefixSpan.textContent = index === selectedIndex ? '> ' : '';

  const titleText = document.createElement('span');
  titleText.setAttribute('aria-hidden', 'true');
  titleText.textContent = post.title;
  titleBtn.append(prefixSpan, titleText);

  titleBtn.addEventListener('click', () => {
    selectedIndex = index;
    updateSelection();
    activatePost(post);
  });

  const meta = document.createElement('p');
  meta.className = 'post-row-meta';

  const lockSpan = document.createElement('span');
  lockSpan.className = 'post-row-lock';
  lockSpan.setAttribute('aria-hidden', 'true');
  lockSpan.textContent = post.unlocked ? '[ ]' : '[#]';

  const tagSpan = document.createElement('span');
  tagSpan.setAttribute('aria-hidden', 'true');
  tagSpan.textContent = censored;

  const sep = document.createElement('span');
  sep.setAttribute('aria-hidden', 'true');
  sep.textContent = '·';

  const statusSpan = document.createElement('span');
  statusSpan.textContent = post.unlocked ? 'desbloqueado' : 'bloqueado';

  meta.append(lockSpan, tagSpan, sep, statusSpan);
  main.append(titleBtn, meta);

  const stats = document.createElement('div');
  stats.className = 'post-row-stats';
  const action = document.createElement('span');
  action.className = 'post-row-date';
  action.textContent = post.unlocked ? '[enter] abrir' : '[enter] llave';
  stats.append(action);

  article.append(main, stats);

  let stopTitle: (() => void) | undefined;
  let stopTags: (() => void) | undefined;

  function setActive(active: boolean, animate: boolean): void {
    prefixSpan.textContent = active ? '> ' : '';
    lockSpan.textContent = post.unlocked || active ? '[ ]' : '[#]';
    stopTitle?.();
    stopTags?.();
    if (!MOTION_CONFIG.rows.enabled) return;
    if (active) {
      if (animate && !isReducedMotion()) {
        stopTitle = scrambleText(titleText, post.title, 260);
      } else {
        titleText.textContent = post.title;
      }
      if (MOTION_CONFIG.rows.revealTagsOnHover) {
        if (animate && !isReducedMotion()) {
          stopTags = scrambleText(tagSpan, tagText, 280);
        } else {
          tagSpan.textContent = tagText;
        }
      }
    } else {
      titleText.textContent = post.title;
      tagSpan.textContent = censored;
    }
  }

  function blinkTag(): void {
    if (
      !MOTION_CONFIG.rows.enabled ||
      !MOTION_CONFIG.rows.censorTags ||
      isReducedMotion() ||
      tagSpan.textContent !== censored
    ) {
      return;
    }
    const chars = censored.split('');
    const blockIndices = chars
      .map((c, i) => (c === '█' ? i : -1))
      .filter((i) => i >= 0);
    if (!blockIndices.length) return;
    const pick = blockIndices[Math.floor(Math.random() * blockIndices.length)]!;
    chars[pick] = '░';
    tagSpan.textContent = chars.join('');
    window.setTimeout(() => {
      if (tagSpan.textContent?.includes('░')) tagSpan.textContent = censored;
    }, MOTION_CONFIG.rows.blinkDurationMs);
  }

  article.addEventListener('mouseenter', () => {
    selectedIndex = index;
    rowControllers.forEach((c, i) => {
      c.article.classList.toggle('is-selected', i === index);
      c.setActive(i === index, i === index);
    });
    starLitBySelection?.(index);
  });

  titleBtn.addEventListener('focus', () => {
    selectedIndex = index;
    rowControllers.forEach((c, i) => {
      c.article.classList.toggle('is-selected', i === index);
      c.setActive(i === index, i === index);
    });
    starLitBySelection?.(index);
  });

  return { article, setActive, blinkTag };
}

function renderPosts(): void {
  if (selectedIndex >= visiblePosts.length) selectedIndex = 0;
  rowControllers = visiblePosts.map(renderPostRow);
  list.replaceChildren(...rowControllers.map((r) => r.article));
  starLitBySelection?.(selectedIndex);

  if (
    MOTION_CONFIG.rows.enabled &&
    MOTION_CONFIG.rows.censorTags &&
    !isReducedMotion() &&
    rowControllers.length
  ) {
    const scheduleBlink = (): void => {
      const wait =
        MOTION_CONFIG.rows.blinkMinMs +
        Math.random() *
          (MOTION_CONFIG.rows.blinkMaxMs - MOTION_CONFIG.rows.blinkMinMs);
      window.setTimeout(() => {
        if (!document.hidden && rowControllers.length) {
          const pick =
            rowControllers[Math.floor(Math.random() * rowControllers.length)];
          pick?.blinkTag();
        }
        scheduleBlink();
      }, wait);
    };
    scheduleBlink();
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
  }

  if (!modalWrap.hidden || inInput || event.ctrlKey || event.metaKey) return;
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

initLogoMotion();
initStars();

let bootActive = false;
try {
  bootActive =
    Boolean(bootLine) &&
    MOTION_CONFIG.boot.enabled &&
    !isReducedMotion() &&
    !sessionStorage.getItem(bootStorageKey);
} catch {
  bootActive = false;
}

let bootSkipped = false;
const finishBoot = (): void => {
  if (!bootLine) return;
  bootSkipped = true;
  bootLine.hidden = true;
  bootLine.textContent = '';
  try {
    sessionStorage.setItem(bootStorageKey, '1');
  } catch {
    /* ignore */
  }
};

if (bootActive && bootLine) {
  bootLine.hidden = false;
  bootLine.textContent = '> conectando...';
  const skipOnce = () => finishBoot();
  window.addEventListener('keydown', skipOnce, { once: true });
  window.addEventListener('pointerdown', skipOnce, { once: true });
}

if (!apiBase) {
  finishBoot();
  status.textContent = 'api no configurada para este entorno';
  status.hidden = false;
} else {
  const headers = new Headers();
  const token = savedToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  fetch(`${apiBase}/api/posts`, { headers, cache: 'no-store' })
    .then(async (response) => {
      if (!response.ok) throw new Error('No se pudo abrir el índice.');
      return response.json() as Promise<{ posts: PublicPost[] }>;
    })
    .then(({ posts }) => {
      visiblePosts = posts;
      if (bootActive && !bootSkipped && bootLine) {
        bootLine.textContent = `> ${posts.length} entrada${posts.length === 1 ? '' : 's'} encontrada${posts.length === 1 ? '' : 's'}`;
        window.setTimeout(finishBoot, 700);
      }
      if (!posts.length) {
        status.textContent = 'el índice todavía está vacío';
        status.hidden = false;
      } else {
        status.hidden = true;
        status.textContent = '';
      }
      renderPosts();
    })
    .catch(() => {
      finishBoot();
      status.textContent = 'no se pudo conectar con la api';
      status.classList.add('error-text');
      status.hidden = false;
    });
}
