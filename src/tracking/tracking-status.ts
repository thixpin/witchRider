import { TRACKING } from '../config/tuning';
import type { TrackingStatus } from '../input/control-state';

export interface ReliabilitySample {
  reliable: boolean;
  /** Capture time of the frame, ms (performance.now()). */
  timestamp: number;
}

/** Samples older than 300 ms when consumed are dropped, never applied (contracts/tracking-status.md). */
export function freshSample<T extends ReliabilitySample>(s: T | null, now: number): T | null {
  return s && now - s.timestamp <= TRACKING.staleMs ? s : null;
}

/**
 * Camera tracking status (contracts/tracking-status.md). Pure and time-driven so it can be tested
 * with synthetic sequences. Leaving `lost` never resumes play by itself; only `resume()` does.
 */
export class TrackingStatusMachine {
  private current: TrackingStatus = 'inactive';
  private lastReliable = 0;
  /** Start of the current unbroken run of reliable samples, or null. */
  private reliableSince: number | null = null;
  private readonly listeners = new Set<(s: TrackingStatus) => void>();

  get status(): TrackingStatus {
    return this.current;
  }

  onChange(cb: (s: TrackingStatus) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  /** Consent given and camera started. */
  start(): void {
    if (this.current === 'inactive' || this.current === 'error') this.set('calibrating');
  }

  /** Calibration confirmed, or the session profile is reused after a hide. */
  confirm(now: number): void {
    if (this.current !== 'calibrating') return;
    this.lastReliable = now;
    this.reliableSince = now;
    this.set('tracking');
  }

  /** Call for every consumed sample (`sample` = null when there is none) and on every simulation tick. */
  update(now: number, sample: ReliabilitySample | null): void {
    const s = freshSample(sample, now);
    if (s) {
      if (s.reliable) {
        // A gap longer than the stale threshold breaks the run.
        if (this.reliableSince === null || s.timestamp - this.lastReliable > TRACKING.staleMs) this.reliableSince = s.timestamp;
        this.lastReliable = Math.max(this.lastReliable, s.timestamp);
      } else {
        this.reliableSince = null;
      }
    }
    const sinceReliable = now - this.lastReliable;
    if (sinceReliable > TRACKING.staleMs) this.reliableSince = null;

    switch (this.current) {
      case 'tracking':
      case 'stale':
        if (sinceReliable >= TRACKING.lostMs) this.set('lost');
        else if (sinceReliable >= TRACKING.staleMs) this.set('stale');
        else this.set('tracking');
        break;
      case 'lost':
        if (this.reliableSince !== null && this.lastReliable - this.reliableSince >= TRACKING.resumableAfterReliableMs) this.set('resumable');
        break;
      case 'resumable':
        if (this.reliableSince === null) this.set('lost');
        break;
      default:
        break;
    }
  }

  /** Deliberate player action (Resume button or Enter). */
  resume(now: number): void {
    if (this.current !== 'resumable') return;
    this.lastReliable = now;
    this.set('tracking');
  }

  /** Device lost or permission revoked: any active status goes straight to error. */
  deviceLost(): void {
    if (this.current !== 'inactive') this.set('error');
  }

  /** stop(), switching to keyboard, or leaving the error screen. */
  stop(): void {
    this.reliableSince = null;
    this.set('inactive');
  }

  private set(s: TrackingStatus): void {
    if (s === this.current) return;
    this.current = s;
    for (const l of this.listeners) l(s);
  }
}
