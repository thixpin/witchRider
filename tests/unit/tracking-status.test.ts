import { describe, expect, it } from 'vitest';
import type { TrackingStatus } from '../../src/input/control-state';
import { TrackingStatusMachine } from '../../src/tracking/tracking-status';

const STEP = 1000 / 60;
const TOL = 16.7;

function tracking(at = 0): TrackingStatusMachine {
  const m = new TrackingStatusMachine();
  m.start();
  m.confirm(at);
  return m;
}

/** Runs 60 Hz updates from `from` with the given reliability; returns when `status` is first seen. */
function runUntil(m: TrackingStatusMachine, from: number, reliable: boolean | null, status: TrackingStatus, limit = 5000): number {
  for (let t = from; t <= from + limit; t += STEP) {
    m.update(t, reliable === null ? null : { reliable, timestamp: t });
    if (m.status === status) return t;
  }
  throw new Error(`never reached ${status}; stuck in ${m.status}`);
}

describe('TrackingStatusMachine', () => {
  it('goes inactive → calibrating → tracking', () => {
    const m = new TrackingStatusMachine();
    expect(m.status).toBe('inactive');
    m.start();
    expect(m.status).toBe('calibrating');
    m.confirm(0);
    expect(m.status).toBe('tracking');
  });

  it('tracking → stale after 300 ms without a reliable sample', () => {
    const m = tracking();
    expect(Math.abs(runUntil(m, 0, false, 'stale') - 300)).toBeLessThanOrEqual(TOL);
  });

  it('treats missing samples like unreliable ones', () => {
    const m = tracking();
    expect(Math.abs(runUntil(m, 0, null, 'stale') - 300)).toBeLessThanOrEqual(TOL);
  });

  it('stale → tracking on a reliable sample', () => {
    const m = tracking();
    const t = runUntil(m, 0, false, 'stale');
    m.update(t + STEP, { reliable: true, timestamp: t + STEP });
    expect(m.status).toBe('tracking');
  });

  it('stale → lost at 1.5 s without a reliable sample', () => {
    const m = tracking();
    expect(Math.abs(runUntil(m, 0, false, 'lost') - 1500)).toBeLessThanOrEqual(TOL);
  });

  it('lost → resumable after 500 ms of reliable samples, never straight to tracking', () => {
    const m = tracking();
    const lostAt = runUntil(m, 0, false, 'lost');
    const seen = new Set<TrackingStatus>();
    let resumableAt = -1;
    for (let t = lostAt + STEP; t < lostAt + 3000; t += STEP) {
      m.update(t, { reliable: true, timestamp: t });
      seen.add(m.status);
      if (m.status === 'resumable' && resumableAt < 0) resumableAt = t;
    }
    expect(Math.abs(resumableAt - (lostAt + STEP) - 500)).toBeLessThanOrEqual(TOL);
    expect(seen.has('tracking')).toBe(false);
    expect(m.status).toBe('resumable');
  });

  it('an unreliable sample resets the 500 ms count while lost', () => {
    const m = tracking();
    const lostAt = runUntil(m, 0, false, 'lost');
    let t = lostAt;
    for (let i = 0; i < 20; i++) m.update((t += STEP), { reliable: true, timestamp: t });
    m.update((t += STEP), { reliable: false, timestamp: t });
    const start = t + STEP;
    expect(Math.abs(runUntil(m, start, true, 'resumable') - start - 500)).toBeLessThanOrEqual(TOL);
  });

  it('resumable → lost when reliability drops', () => {
    const m = tracking();
    const lostAt = runUntil(m, 0, false, 'lost');
    const r = runUntil(m, lostAt + STEP, true, 'resumable');
    m.update(r + STEP, { reliable: false, timestamp: r + STEP });
    expect(m.status).toBe('lost');
  });

  it('resumable → tracking only on deliberate resume', () => {
    const m = tracking();
    const lostAt = runUntil(m, 0, false, 'lost');
    const r = runUntil(m, lostAt + STEP, true, 'resumable');
    for (let t = r; t < r + 2000; t += STEP) m.update(t, { reliable: true, timestamp: t });
    expect(m.status).toBe('resumable');
    m.resume(r + 2000);
    expect(m.status).toBe('tracking');
  });

  it('resume does nothing while lost', () => {
    const m = tracking();
    const lostAt = runUntil(m, 0, false, 'lost');
    m.resume(lostAt + 10);
    expect(m.status).toBe('lost');
  });

  it.each(['calibrating', 'tracking', 'stale', 'lost', 'resumable'] as const)('device lost moves %s straight to error', (from) => {
    const m = new TrackingStatusMachine();
    m.start();
    if (from !== 'calibrating') m.confirm(0);
    if (from === 'stale') runUntil(m, 0, false, 'stale');
    if (from === 'lost') runUntil(m, 0, false, 'lost');
    if (from === 'resumable') runUntil(m, runUntil(m, 0, false, 'lost') + STEP, true, 'resumable');
    expect(m.status).toBe(from);
    const seen: TrackingStatus[] = [];
    m.onChange((s) => seen.push(s));
    m.deviceLost();
    expect(m.status).toBe('error');
    expect(seen).toEqual(['error']);
  });

  it('error → inactive when the player picks keyboard; stop() → inactive', () => {
    const m = tracking();
    m.deviceLost();
    m.stop();
    expect(m.status).toBe('inactive');
    const n = tracking();
    n.stop();
    expect(n.status).toBe('inactive');
  });

  it('a reliable sample keeps tracking indefinitely', () => {
    const m = tracking();
    for (let t = 0; t < 5000; t += STEP) m.update(t, { reliable: true, timestamp: t });
    expect(m.status).toBe('tracking');
  });
});
