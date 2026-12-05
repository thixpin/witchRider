import type { CalibrationProfile, PoseLandmarks, PoseMetrics } from './types';

export type { Landmark, PoseLandmarks, PoseMetrics } from './types';

const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Body measurements from unmirrored landmarks (research R-03). The player faces the camera, so
 * leaning to their right moves the shoulders to smaller image x.
 */
export function poseMetrics(p: PoseLandmarks): PoseMetrics {
  const shoulder = mid(p.leftShoulder, p.rightShoulder);
  const hip = mid(p.leftHip, p.rightHip);
  const wrist = mid(p.leftWrist, p.rightWrist);
  const dx = shoulder.x - hip.x;
  const up = hip.y - shoulder.y;
  const torsoLength = Math.hypot(dx, up) || 1e-6;
  return {
    lean: Math.atan2(-dx, up),
    lift: (hip.y - wrist.y) / torsoLength,
    torsoLength,
    hipMid: hip,
  };
}

/** Marker lift above the hips in torso lengths, from a marker centroid in unmirrored image coordinates. */
export function markerLift(m: PoseMetrics, markerY: number): number {
  return (m.hipMid.y - markerY) / m.torsoLength;
}

/**
 * Raw (unfiltered) steer and pitch from calibrated ranges. Steer +1 = the player's full right lean.
 * A confident marker height replaces the wrist height when given (FR-012).
 */
export function mapPose(m: PoseMetrics, profile: CalibrationProfile, opts: { markerLift?: number | null } = {}): { steer: number; pitch: number } {
  const dLean = m.lean - profile.neutralLean;
  const steer = dLean / (dLean >= 0 ? profile.rightRange : profile.leftRange);
  const lift = opts.markerLift ?? m.lift;
  const dLift = lift - profile.neutralLift;
  const pitch = dLift / (dLift >= 0 ? profile.upRange : profile.downRange);
  return { steer: Number.isFinite(steer) ? steer : 0, pitch: Number.isFinite(pitch) ? pitch : 0 };
}

/** Preview drawing only: control mapping never uses the mirror setting. */
export function previewX(x: number, mirrored: boolean): number {
  return mirrored ? 1 - x : x;
}
