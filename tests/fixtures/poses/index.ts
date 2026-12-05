import type { PoseLandmarks } from '../../../src/tracking/pose-mapping';

/**
 * Synthetic seated poses in normalized, UNMIRRORED camera coordinates (x right, y down),
 * as MediaPipe reports them. The player faces the camera, so the player's own right side
 * appears at smaller x. No real camera recordings are used.
 */
export interface PoseSpec {
  /** Torso lean in degrees; positive = towards the player's right. */
  leanDeg?: number;
  /** Wrist lift above the hips in torso lengths. */
  lift?: number;
  /** Torso length in normalized image units. */
  torso?: number;
  visibility?: number;
  centerX?: number;
}

export function pose({ leanDeg = 0, lift = 0.3, torso = 0.3, visibility = 0.95, centerX = 0.5 }: PoseSpec = {}): PoseLandmarks {
  const hipY = 0.75;
  const a = (leanDeg * Math.PI) / 180;
  // Player's right is image-left (smaller x), so a right lean moves the shoulders to smaller x.
  const shoulderMid = { x: centerX - Math.sin(a) * torso, y: hipY - Math.cos(a) * torso };
  const halfShoulder = torso * 0.45, halfHip = torso * 0.3;
  const wristY = hipY - lift * torso;
  const lm = (x: number, y: number) => ({ x, y, visibility });
  return {
    // MediaPipe "left" = the player's left = image right (larger x).
    leftShoulder: lm(shoulderMid.x + halfShoulder, shoulderMid.y),
    rightShoulder: lm(shoulderMid.x - halfShoulder, shoulderMid.y),
    leftHip: lm(centerX + halfHip, hipY),
    rightHip: lm(centerX - halfHip, hipY),
    leftWrist: lm(centerX + 0.06, wristY),
    rightWrist: lm(centerX - 0.06, wristY),
  };
}

export const NEUTRAL = pose();
export const LEAN_RIGHT_10 = pose({ leanDeg: 10 });
export const LEAN_LEFT_10 = pose({ leanDeg: -10 });
export const HANDS_UP = pose({ lift: 0.6 });
export const HANDS_DOWN = pose({ lift: 0.05 });
