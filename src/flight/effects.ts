import { CAMERA, FLIGHT } from '../config/tuning';

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Speed-based field of view: widens from slow cruise, at most +15° (+5° with reduced motion) above the base (FR-015, FR-028). */
export function fovFor(speed: number, reducedMotion: boolean): number {
  const t = clamp01((speed - FLIGHT.cruiseSpeeds.slow) / (FLIGHT.boostSpeed - FLIGHT.cruiseSpeeds.slow));
  return CAMERA.baseFov + t * (reducedMotion ? CAMERA.reducedMotionFovBoost : CAMERA.maxFovBoost);
}

/** Camera shake amplitude in metres above normal cruise; zero with reduced motion. */
export function shakeFor(speed: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  return 0.12 * clamp01((speed - FLIGHT.cruiseSpeeds.normal) / (FLIGHT.boostSpeed - FLIGHT.cruiseSpeeds.normal)) ** 1.5;
}

/** Speed-line overlay strength 0..1 from just above normal cruise; zero with reduced motion. */
export function speedLineIntensity(speed: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  return clamp01((speed - FLIGHT.cruiseSpeeds.normal) / (FLIGHT.boostSpeed - FLIGHT.cruiseSpeeds.normal) * 1.2);
}
