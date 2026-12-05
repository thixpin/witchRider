import { FLIGHT } from '../config/tuning';

const DEG = Math.PI / 180;

/** Cape segments from shoulders to hem. */
export const CAPE_ROWS = 6;

export interface RiderPoseInput {
  /** m/s */
  speed: number;
  /** Visual bank in radians; positive = banking right. */
  bank: number;
  pitch: number;
}

export interface RiderPose {
  /** 0 at minimum speed, 1 at boost speed. */
  speedT: number;
  /** Forward lean of the torso, radians. */
  lean: number;
  /** Extra roll of the rider into the turn on top of the broom's bank, radians. */
  bodyRoll: number;
  /** Angle of the cape from hanging straight down, radians (it streams back with speed). */
  capeLift: number;
  /** Flutter amplitude at the hem, metres. */
  flutter: number;
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Pure pose maths for the rider (FR-027); the Three.js model only applies it. */
export function riderPose({ speed, bank, pitch }: RiderPoseInput): RiderPose {
  const speedT = clamp01((speed - FLIGHT.minSpeed) / (FLIGHT.boostSpeed - FLIGHT.minSpeed));
  return {
    speedT,
    // Tucks lower as speed rises; a dive adds a little more lean.
    lean: (28 + 20 * speedT) * DEG + Math.max(0, -pitch) * 0.15,
    bodyRoll: bank * 0.35,
    capeLift: (35 + 55 * speedT) * DEG,
    flutter: 0.03 + 0.12 * speedT,
  };
}

/** Cape displacement (metres, perpendicular to the cape) per row at `time` seconds; row 0 is sewn to the shoulders. */
export function capeOffsets(p: RiderPose, time: number): number[] {
  const rate = 7 + 11 * p.speedT;
  const rows: number[] = [];
  for (let i = 0; i <= CAPE_ROWS; i++) {
    const f = i / CAPE_ROWS;
    // A travelling wave towards the hem, plus a faster ripple; amplitude grows towards the free end.
    const wave = Math.sin(time * rate - f * 3.2) + 0.35 * Math.sin(time * rate * 2.3 - f * 7.1);
    rows.push(i === 0 ? 0 : wave * p.flutter * f);
  }
  return rows;
}
