import { MOTION_CONFIG } from './motion-config';

const GLYPHS = 'abcdefghijklmnopqrstuvwxyz0123456789#%*+._-';

export function isReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

type TickListener = (now: number) => void;

const listeners = new Set<TickListener>();
let clockId: number | undefined;

function ensureClock(): void {
  if (clockId !== undefined || document.hidden || isReducedMotion()) return;
  const interval = Math.max(50, Math.round(1000 / MOTION_CONFIG.fps));
  clockId = window.setInterval(() => {
    if (document.hidden) return;
    const now = performance.now();
    for (const fn of [...listeners]) fn(now);
  }, interval);
}

function stopClock(): void {
  if (clockId !== undefined) {
    window.clearInterval(clockId);
    clockId = undefined;
  }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopClock();
    else if (listeners.size) ensureClock();
  });
}

export function subscribeTick(fn: TickListener): () => void {
  if (isReducedMotion()) return () => undefined;
  listeners.add(fn);
  ensureClock();
  return () => {
    listeners.delete(fn);
    if (!listeners.size) stopClock();
  };
}

export function randomGlyph(): string {
  return GLYPHS[Math.floor(Math.random() * GLYPHS.length)]!;
}

export function scrambleText(
  target: HTMLElement,
  finalText: string,
  durationMs: number,
): () => void {
  if (isReducedMotion() || durationMs <= 0 || !finalText) {
    target.textContent = finalText;
    return () => undefined;
  }
  const start = performance.now();
  const stop = subscribeTick((now) => {
    const progress = Math.min(1, (now - start) / durationMs);
    const resolved = Math.floor(progress * finalText.length);
    let out = '';
    for (let i = 0; i < finalText.length; i += 1) {
      const ch = finalText[i]!;
      if (i < resolved || ch === ' ') out += ch;
      else out += randomGlyph();
    }
    target.textContent = out;
    if (progress >= 1) {
      target.textContent = finalText;
      stop();
    }
  });
  return stop;
}
