export type StarStyle = 'outline' | 'filled' | 'double';

export type StarSpec = {
  xRem: number;
  yRem: number;
  radius: number;
  tiltDeg: number;
  style: StarStyle;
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
    driftIntervalMs: 10000,
    // Constelación centrada (offset en rem desde el centro) sin solapamientos.
    constellation: [
      { xRem: -6.2, yRem: 0.5, radius: 14, tiltDeg: -10, style: 'outline', periodMs: 3200, phase: 0 },
      { xRem: 1.6, yRem: 2.2, radius: 5, tiltDeg: 12, style: 'outline', periodMs: 2600, phase: 1 },
      { xRem: -1.8, yRem: 5.5, radius: 12, tiltDeg: 6, style: 'filled', periodMs: 4400, phase: 2 },
      { xRem: 3.4, yRem: 9.8, radius: 12, tiltDeg: 0, style: 'double', periodMs: 3800, phase: 3 },
      { xRem: -2.2, yRem: 11.4, radius: 5, tiltDeg: -12, style: 'outline', periodMs: 2900, phase: 4 },
      { xRem: -0.6, yRem: 14.5, radius: 11, tiltDeg: 5, style: 'filled', periodMs: 5000, phase: 5 },
      { xRem: -5.4, yRem: 15.8, radius: 6, tiltDeg: -6, style: 'outline', periodMs: 3400, phase: 6 },
      { xRem: -4.8, yRem: 19.2, radius: 10, tiltDeg: 2, style: 'double', periodMs: 4200, phase: 7 },
    ] as readonly StarSpec[],
  },
  unlock: {
    enabled: true,
    lineRevealMaxMs: 1500,
  },
} as const;
