import type { PoseLandmarks } from './types';

export const MIN_VISIBILITY = 0.6;
export const TORSO_RATIO = { min: 0.5, max: 2 } as const;

/**
 * A sample is reliable when both shoulders and hips are clearly visible (mean ≥ 0.6) and the torso
 * is 50–200% of its calibrated length (research R-04). Wrists are ignored: hands may hold the prop.
 */
export function isReliable(p: PoseLandmarks | null, calibratedTorso: number | null): boolean {
  if (!p) return false;
  const vis = (p.leftShoulder.visibility + p.rightShoulder.visibility + p.leftHip.visibility + p.rightHip.visibility) / 4;
  if (!(vis >= MIN_VISIBILITY)) return false;
  if (calibratedTorso === null || calibratedTorso <= 0) return true;
  const sx = (p.leftShoulder.x + p.rightShoulder.x) / 2, sy = (p.leftShoulder.y + p.rightShoulder.y) / 2;
  const hx = (p.leftHip.x + p.rightHip.x) / 2, hy = (p.leftHip.y + p.rightHip.y) / 2;
  const ratio = Math.hypot(sx - hx, sy - hy) / calibratedTorso;
  // Small tolerance so exact 50%/200% boundaries are not lost to rounding.
  return ratio >= TORSO_RATIO.min - 1e-9 && ratio <= TORSO_RATIO.max + 1e-9;
}
