const DEG = Math.PI / 180;

export const SIM = {
  hz: 60,
  dt: 1 / 60,
  maxCatchUpSteps: 5,
} as const;

export const FLIGHT = {
  pitchLimit: 35 * DEG,
  bankLimit: 45 * DEG,
  pitchRate: 60 * DEG,
  bankRate: 120 * DEG,
  autoLevelRate: 2.5,
  maxTurnRate: 80 * DEG,
  // Fast arcade feel (FR-028, research R-16; raised 2026-12-05).
  minSpeed: 10,
  cruiseSpeeds: { slow: 35, normal: 50, fast: 65 },
  boostSpeed: 90,
  acceleration: 18,
  brakeDeceleration: 30,
  drag: 0.6,
  radius: 1.2,
} as const;

export const TRACKING = {
  staleMs: 300,
  lostMs: 1500,
  resumableAfterReliableMs: 500,
  neutralRampMs: 250,
  staleThrottleRampMs: 500,
  staleThrottleFactor: 0.5,
  resumeRampMs: 1000,
  /** Prop marker pair confidence needed before marker height replaces the wrists (FR-012, R-05). */
  markerConfidence: 0.5,
} as const;

export const WORLD = {
  /** Seed for the MVP world and course (FR-004). */
  seed: 20261205,
  /** 12 km square with the baked Yangon map (7.9 × 6.7 km) at the centre (FR-032, research R-17). */
  size: 12000,
  half: 6000,
  minAltitude: 5,
  maxAltitude: 600,
  edgeWarning: 100,
  turnBackRate: 50 * DEG,
} as const;

export const COLLISION = {
  speedFactor: 0.4,
  hitsForRespawn: 3,
  hitWindowS: 3,
  invulnerableS: 2,
} as const;

export const CAMERA = {
  baseFov: 70,
  maxFovBoost: 15,
  reducedMotionFovBoost: 5,
  distances: { near: 6, normal: 9, far: 13 },
  height: 2.5,
  damping: 6,
  lookAhead: 12,
} as const;

export const KEYBOARD = {
  rampMs: 150,
} as const;
