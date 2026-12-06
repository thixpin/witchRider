/** Normalized image coordinates, UNMIRRORED (as the camera sees the player), y down. */
export interface Landmark {
  x: number;
  y: number;
  visibility: number;
}

/** The six MediaPipe pose landmarks the game uses. Left/right are the player's own sides. */
export interface PoseLandmarks {
  leftShoulder: Landmark;
  rightShoulder: Landmark;
  leftHip: Landmark;
  rightHip: Landmark;
  leftWrist: Landmark;
  rightWrist: Landmark;
}

export interface PoseMetrics {
  /** Torso lean in radians; positive = towards the player's right. */
  lean: number;
  /** Wrist height above the hips, in torso lengths. */
  lift: number;
  /** Hip midpoint to shoulder midpoint, normalized image units. */
  torsoLength: number;
  /** Hip midpoint (for marker lift). */
  hipMid: { x: number; y: number };
  /** Prop marker height above the hips in torso lengths, when a confident marker pair was seen (FR-012). */
  markerLift?: number | null;
}

/** Per-session calibration; memory only, never stored (constitution I). */
export interface CalibrationProfile {
  neutralLean: number;
  neutralLift: number;
  leftRange: number;
  rightRange: number;
  upRange: number;
  downRange: number;
  torsoLength: number;
  pitchSource: 'wrist' | 'marker';
  /** Marker-height pitch ranges; present only with pitchSource 'marker'. Wrist ranges stay for the fallback. */
  marker?: { neutralLift: number; upRange: number; downRange: number };
  createdAt: number;
}
