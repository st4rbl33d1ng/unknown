export type StarPosition = {
  xPct: number;
  yPct: number;
  periodMs: number;
  phase: number;
};

export const MOTION_CONFIG = {
  fps: 10,
  boot: {
    enabled: true,
    maxDurationMs: 1800,
  },
  logo: {
    enabled: true,
    scrambleDurationMs: 700,
    glitchIntervalMs: 30000,
    glitchDurationMs: 140,
  },
  rows: {
    enabled: true,
    censorTags: true,
    revealTagsOnHover: true,
    blinkMinMs: 3000,
    blinkMaxMs: 6000,
    blinkDurationMs: 130,
  },
  stars: {
    enabled: true,
    count: 5,
    glyphs: ['.', '+', '*', '+', '.'] as readonly string[],
    driftIntervalMs: 10000,
    // Centradas horizontalmente en el espacio vacío bajo la lista, con ligera irregularidad.
    positions: [
      { xPct: 44, yPct: 24, periodMs: 2600, phase: 0 },
      { xPct: 53, yPct: 18, periodMs: 3800, phase: 1 },
      { xPct: 48, yPct: 48, periodMs: 5200, phase: 2 },
      { xPct: 56, yPct: 58, periodMs: 3100, phase: 3 },
      { xPct: 46, yPct: 76, periodMs: 4400, phase: 4 },
    ] as readonly StarPosition[],
  },
  unlock: {
    enabled: true,
    lineRevealMaxMs: 1500,
  },
} as const;
