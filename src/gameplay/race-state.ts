export type RaceKind = 'race' | 'trial';
export type RacePhase = 'countdown' | 'running' | 'paused' | 'finished';

export const COUNTDOWN_MS = 3000;

/** data-model.md RaceState. Time comes from simulation steps only, so paused time never counts. */
export class RaceState {
  phase: RacePhase = 'countdown';
  nextRing = 0;
  elapsedMs = 0;
  missedRing = false;
  valid = true;
  countdownRemainingMs = COUNTDOWN_MS;

  constructor(
    readonly mode: RaceKind,
    readonly ringCount: number,
  ) {}

  tick(dtMs: number): void {
    if (this.phase === 'countdown') {
      this.countdownRemainingMs -= dtMs;
      if (this.countdownRemainingMs > 0) return;
      // The timer starts exactly when the countdown ends.
      this.elapsedMs = -this.countdownRemainingMs;
      this.countdownRemainingMs = 0;
      this.phase = 'running';
    } else if (this.phase === 'running') {
      this.elapsedMs += dtMs;
    }
  }

  pause(): void {
    if (this.phase === 'running') this.phase = 'paused';
  }

  resume(): void {
    if (this.phase === 'paused') this.phase = 'running';
  }

  ringPassed(): void {
    if (this.phase !== 'running') return;
    this.nextRing += 1;
    this.missedRing = false;
    if (this.nextRing >= this.ringCount) this.phase = 'finished';
  }

  ringMissed(): void {
    if (this.phase === 'running') this.missedRing = true;
  }

  invalidate(): void {
    this.valid = false;
  }

  restart(): void {
    this.phase = 'countdown';
    this.nextRing = 0;
    this.elapsedMs = 0;
    this.missedRing = false;
    this.valid = true;
    this.countdownRemainingMs = COUNTDOWN_MS;
  }
}
