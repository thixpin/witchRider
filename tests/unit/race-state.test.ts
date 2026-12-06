import { describe, expect, it } from 'vitest';
import { COUNTDOWN_MS, RaceState } from '../../src/gameplay/race-state';

describe('RaceState', () => {
  it('starts in countdown and the timer starts only when the countdown ends', () => {
    const r = new RaceState('race', 3);
    expect(r).toMatchObject({ mode: 'race', phase: 'countdown', nextRing: 0, elapsedMs: 0, missedRing: false, valid: true });
    r.tick(COUNTDOWN_MS - 100);
    expect(r.phase).toBe('countdown');
    expect(r.countdownRemainingMs).toBe(100);
    expect(r.elapsedMs).toBe(0);
    r.tick(400);
    expect(r.phase).toBe('running');
    // Only the time after the countdown ended counts.
    expect(r.elapsedMs).toBe(300);
  });

  it('pauses and resumes; paused time is excluded', () => {
    const r = new RaceState('race', 3);
    r.tick(COUNTDOWN_MS);
    r.tick(1000);
    r.pause();
    expect(r.phase).toBe('paused');
    r.tick(5000);
    expect(r.elapsedMs).toBe(1000);
    r.resume();
    expect(r.phase).toBe('running');
    r.tick(500);
    expect(r.elapsedMs).toBe(1500);
  });

  it('advances one ring at a time, clears the missed flag, and finishes after the last ring', () => {
    const r = new RaceState('trial', 2);
    r.tick(COUNTDOWN_MS);
    r.ringMissed();
    expect(r.missedRing).toBe(true);
    r.ringPassed();
    expect(r).toMatchObject({ nextRing: 1, missedRing: false, phase: 'running' });
    r.tick(250);
    r.ringPassed();
    expect(r).toMatchObject({ nextRing: 2, phase: 'finished' });
    const final = r.elapsedMs;
    r.tick(1000);
    r.ringPassed();
    expect(r.elapsedMs).toBe(final);
    expect(r.nextRing).toBe(2);
  });

  it('ignores ring events outside the running phase', () => {
    const r = new RaceState('race', 2);
    r.ringPassed();
    r.ringMissed();
    expect(r).toMatchObject({ nextRing: 0, missedRing: false });
  });

  it('restart returns to countdown with a fresh run', () => {
    const r = new RaceState('trial', 2);
    r.tick(COUNTDOWN_MS + 2000);
    r.ringPassed();
    r.invalidate();
    r.restart();
    expect(r).toMatchObject({ phase: 'countdown', nextRing: 0, elapsedMs: 0, missedRing: false, valid: true, countdownRemainingMs: COUNTDOWN_MS });
  });
});
