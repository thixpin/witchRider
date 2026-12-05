export type TrackingStatus = 'inactive' | 'calibrating' | 'tracking' | 'stale' | 'lost' | 'resumable' | 'error';

export type ControlSource = 'keyboard' | 'camera' | 'mock';

/** Normalized control input shared by every provider (FR-009). */
export interface ControlState {
  /** [-1, 1]; negative = player's left */
  steer: number;
  /** [-1, 1]; positive = climb */
  pitch: number;
  /** [0, 1] */
  throttle: number;
  boost: boolean;
  brake: boolean;
  /** [0, 1]; keyboard = 1 */
  confidence: number;
  status: TrackingStatus;
  /** performance.now() ms of the source sample */
  timestamp: number;
  source: ControlSource;
}

export const clamp = (v: number, min: number, max: number): number =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : 0;

export function clampControl(c: ControlState): ControlState {
  return {
    ...c,
    steer: clamp(c.steer, -1, 1),
    pitch: clamp(c.pitch, -1, 1),
    throttle: clamp(c.throttle, 0, 1),
    confidence: clamp(c.confidence, 0, 1),
  };
}

export function neutralControl(source: ControlSource, timestamp = 0, status: TrackingStatus = 'tracking'): ControlState {
  return { steer: 0, pitch: 0, throttle: 0, boost: false, brake: false, confidence: source === 'keyboard' ? 1 : 0, status, timestamp, source };
}

/** Statuses in which speed must never increase (FR-003). */
export const NO_ACCELERATION: ReadonlySet<TrackingStatus> = new Set(['stale', 'lost', 'resumable', 'error']);
