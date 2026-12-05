import { TRACKING } from '../config/tuning';
import type { TrackingStatus } from '../input/control-state';

export interface LossOutput {
  steer: number;
  pitch: number;
  throttle: number;
}

const approach = (v: number, target: number, maxDelta: number): number =>
  v < target ? Math.min(target, v + maxDelta) : Math.max(target, v - maxDelta);

/**
 * Effects of tracking status on control (contracts/tracking-status.md):
 * - tracking: filtered input; throttle rises to cruise no faster than 0 → 1 in 1 s (resume ramp)
 * - stale: steer/pitch ramp to 0 within 250 ms; throttle falls to 50% within 500 ms
 * - lost, resumable, error, calibrating, inactive: everything 0
 */
export class LossEffects {
  private out: LossOutput = { steer: 0, pitch: 0, throttle: 0 };

  update(status: TrackingStatus, input: { steer: number; pitch: number }, dtMs: number): LossOutput {
    const o = this.out;
    if (status === 'tracking') {
      this.out = { steer: input.steer, pitch: input.pitch, throttle: approach(o.throttle, 1, dtMs / TRACKING.resumeRampMs) };
    } else if (status === 'stale') {
      // Rate 1/250 ms takes any value in [-1, 1] to 0 within 250 ms.
      const decay = dtMs / TRACKING.neutralRampMs;
      const fall = (1 - TRACKING.staleThrottleFactor) * (dtMs / TRACKING.staleThrottleRampMs);
      this.out = {
        steer: approach(o.steer, 0, decay),
        pitch: approach(o.pitch, 0, decay),
        throttle: o.throttle > TRACKING.staleThrottleFactor ? Math.max(TRACKING.staleThrottleFactor, o.throttle - fall) : o.throttle,
      };
    } else {
      this.out = { steer: 0, pitch: 0, throttle: 0 };
    }
    return { ...this.out };
  }

  /** Starts a new session from zero (e.g. after the camera restarts). */
  reset(): void {
    this.out = { steer: 0, pitch: 0, throttle: 0 };
  }
}
