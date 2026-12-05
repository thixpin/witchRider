import { clampControl, type ControlState, type TrackingStatus } from './control-state';
import type { InputProvider } from './input-provider';

export interface MockEntry {
  /** ms from provider start */
  t: number;
  steer: number;
  pitch: number;
  confidence: number;
  reliable: boolean;
  throttle?: number;
  status?: TrackingStatus;
}

/** Replays a scripted sequence; the latest entry with t <= elapsed wins. */
export class MockProvider implements InputProvider {
  readonly kind = 'mock' as const;
  private startedAt = 0;
  private status: TrackingStatus = 'inactive';
  private listeners = new Set<(s: TrackingStatus) => void>();

  constructor(private readonly script: readonly MockEntry[]) {}

  start(): Promise<void> {
    this.startedAt = 0;
    this.setStatus('tracking');
    return Promise.resolve();
  }

  /** Sets the time origin for `sample(now)`. */
  startAt(now: number): void {
    this.startedAt = now;
    this.setStatus('tracking');
  }

  stop(): void {
    this.setStatus('inactive');
  }

  entryAt(elapsed: number): MockEntry | undefined {
    let found: MockEntry | undefined;
    for (const e of this.script) {
      if (e.t <= elapsed) found = e;
      else break;
    }
    return found;
  }

  sample(now: number): ControlState {
    const e = this.entryAt(now - this.startedAt);
    if (e?.status && e.status !== this.status) this.setStatus(e.status);
    return clampControl({
      steer: e?.steer ?? 0,
      pitch: e?.pitch ?? 0,
      throttle: e?.throttle ?? 1,
      boost: false,
      brake: false,
      confidence: e?.confidence ?? 0,
      status: this.status,
      timestamp: now,
      source: 'mock',
    });
  }

  onStatusChange(cb: (s: TrackingStatus) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private setStatus(s: TrackingStatus): void {
    this.status = s;
    for (const l of this.listeners) l(s);
  }
}
