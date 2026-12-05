import { describe, expect, it } from 'vitest';
import { BestTimes, validateBestTimes } from '../../src/persistence/best-times';
import { STORAGE_KEYS, VersionedStorage, type KeyValueStore } from '../../src/persistence/storage';
import { COUNTDOWN_MS, RaceState } from '../../src/gameplay/race-state';

class MapStore implements KeyValueStore {
  map = new Map<string, string>();
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

const COURSE = 'course-1';
const at = new Date('2026-12-05T10:00:00Z');

/** A finished run: countdown, `runMs` of flying with `pausedMs` paused in the middle, every ring passed. */
function finishedRun(runMs: number, opts: { mode?: 'race' | 'trial'; pausedMs?: number; valid?: boolean; rings?: number; passAll?: boolean } = {}): RaceState {
  const rings = opts.rings ?? 2;
  const r = new RaceState(opts.mode ?? 'trial', rings);
  r.tick(COUNTDOWN_MS);
  r.tick(runMs / 2);
  r.pause();
  r.tick(opts.pausedMs ?? 0);
  r.resume();
  r.tick(runMs / 2);
  if (opts.valid === false) r.invalidate();
  const passes = opts.passAll === false ? rings - 1 : rings;
  for (let i = 0; i < passes; i++) r.ringPassed();
  return r;
}

function setup() {
  const store = new MapStore();
  const storage = new VersionedStorage(() => store, () => undefined);
  return { store, storage, best: new BestTimes(storage) };
}

describe('BestTimes (FR-006)', () => {
  it('writes a valid time trial that beats the stored time, excluding paused time', () => {
    const { store, best } = setup();
    expect(best.get(COURSE)).toBeNull();
    expect(best.record(COURSE, finishedRun(30_000, { pausedMs: 20_000 }), at)).toBe(true);
    expect(best.get(COURSE)).toEqual({ timeMs: 30_000, achievedAt: at.toISOString() });
    expect(JSON.parse(store.map.get(STORAGE_KEYS.bestTimes)!)).toEqual({ version: 1, data: { [COURSE]: { timeMs: 30_000, achievedAt: at.toISOString() } } });

    expect(best.record(COURSE, finishedRun(25_000), at)).toBe(true);
    expect(best.get(COURSE)?.timeMs).toBe(25_000);
  });

  it('does not write slower or equal times', () => {
    const { best } = setup();
    best.record(COURSE, finishedRun(25_000), at);
    expect(best.record(COURSE, finishedRun(26_000), at)).toBe(false);
    expect(best.record(COURSE, finishedRun(25_000), at)).toBe(false);
    expect(best.get(COURSE)?.timeMs).toBe(25_000);
  });

  it('never writes invalid runs: debug override, unfinished (a ring not passed), or a Race instead of a Time Trial', () => {
    const { store, best } = setup();
    expect(best.record(COURSE, finishedRun(10_000, { valid: false }), at)).toBe(false);
    expect(best.record(COURSE, finishedRun(10_000, { passAll: false }), at)).toBe(false);
    expect(best.record(COURSE, finishedRun(10_000, { mode: 'race' }), at)).toBe(false);
    expect(store.map.has(STORAGE_KEYS.bestTimes)).toBe(false);
  });

  it('keeps best times per course and survives a reload', () => {
    const { store, storage, best } = setup();
    best.record(COURSE, finishedRun(25_000), at);
    best.record('course-2', finishedRun(40_000), at);
    const reloaded = new BestTimes(new VersionedStorage(() => store, () => undefined));
    expect(reloaded.get(COURSE)?.timeMs).toBe(25_000);
    expect(reloaded.get('course-2')?.timeMs).toBe(40_000);
    expect(storage.persistent).toBe(true);
  });

  it('drops invalid entries individually', () => {
    expect(
      validateBestTimes({ a: { timeMs: 1000, achievedAt: at.toISOString() }, b: { timeMs: -5, achievedAt: 'x' }, c: 'nope', d: { timeMs: 2000 } }),
    ).toEqual({ a: { timeMs: 1000, achievedAt: at.toISOString() } });
    expect(validateBestTimes(null)).toEqual({});
  });
});
