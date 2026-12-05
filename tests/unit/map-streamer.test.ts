import { describe, expect, it, vi } from 'vitest';
import {
  MapStreamer,
  canAdvance,
  evictKeys,
  keyAt,
  requiredKeys,
  wantedKeys,
  type ChunkGrid,
} from '../../src/world/map-streamer';

const SIZE = 100;

function grid(min: number, max: number): ChunkGrid {
  const keys = new Set<string>();
  for (let i = min; i <= max; i++) for (let j = min; j <= max; j++) keys.add(`${i}_${j}`);
  return { chunkSize: SIZE, keys };
}

const G = grid(-5, 5);
const S = Math.SQRT1_2;

interface Pending { key: string; resolve: () => void; reject: (e: Error) => void }

function fakeLoader() {
  const calls: string[] = [];
  const pending: Pending[] = [];
  const unloads: string[] = [];
  let inFlight = 0;
  let maxSeen = 0;
  const load = (key: string): Promise<void> => {
    calls.push(key);
    inFlight++;
    maxSeen = Math.max(maxSeen, inFlight);
    return new Promise<void>((resolve, reject) => {
      pending.push({
        key,
        resolve: () => { inFlight--; resolve(); },
        reject: (e) => { inFlight--; reject(e); },
      });
    });
  };
  const take = (key?: string): Pending => {
    const i = key === undefined ? 0 : pending.findIndex((p) => p.key === key);
    if (i < 0) throw new Error(`no pending load for ${String(key)}`);
    return pending.splice(i, 1)[0]!;
  };
  return { calls, pending, unloads, load, unload: (k: string) => { unloads.push(k); }, take, maxSeen: () => maxSeen };
}

const flush = () => new Promise<void>((r) => { setTimeout(r, 0); });

async function drain(f: ReturnType<typeof fakeLoader>): Promise<void> {
  while (f.pending.length > 0) {
    f.take().resolve();
    await flush();
  }
}

describe('keyAt', () => {
  it('floors positive and negative coordinates', () => {
    expect(keyAt(50, 250, SIZE)).toBe('0_2');
    expect(keyAt(-1, -100, SIZE)).toBe('-1_-1');
    expect(keyAt(-101, 0, SIZE)).toBe('-2_0');
  });
});

describe('requiredKeys', () => {
  it('returns the 3x3 around the position, centre first', () => {
    const keys = requiredKeys(G, { x: 50, z: 50 });
    expect(keys[0]).toBe('0_0');
    expect(new Set(keys)).toEqual(
      new Set(['-1_-1', '-1_0', '-1_1', '0_-1', '0_0', '0_1', '1_-1', '1_0', '1_1']),
    );
    expect(keys).toHaveLength(9);
  });

  it('handles negative coordinates', () => {
    const keys = requiredKeys(G, { x: -1, z: -150 });
    expect(keys[0]).toBe('-1_-2');
    expect(new Set(keys)).toEqual(
      new Set(['-2_-3', '-2_-2', '-2_-1', '-1_-3', '-1_-2', '-1_-1', '0_-3', '0_-2', '0_-1']),
    );
  });

  it('only includes chunks that exist at the map edge', () => {
    const keys = requiredKeys(G, { x: 550, z: 550 });
    expect(keys[0]).toBe('5_5');
    expect(new Set(keys)).toEqual(new Set(['4_4', '4_5', '5_4', '5_5']));
  });

  it('is empty far off the map', () => {
    expect(requiredKeys(G, { x: 5000, z: 5000 })).toEqual([]);
  });

  it('omits a missing centre but keeps existing neighbours', () => {
    const keys = requiredKeys(G, { x: 650, z: 50 });
    expect(new Set(keys)).toEqual(new Set(['5_-1', '5_0', '5_1']));
  });
});

describe('wantedKeys', () => {
  it('adds chunks ahead along +X, nearest first, without duplicates', () => {
    const pos = { x: 50, z: 50 };
    const keys = wantedKeys(G, pos, { x: 1, z: 0 });
    expect(keys.slice(0, 9)).toEqual(requiredKeys(G, pos));
    expect(keys.slice(9)).toEqual(['2_0', '2_1', '2_-1', '3_0', '3_1', '3_-1']);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('follows a diagonal heading', () => {
    const pos = { x: 50, z: 50 };
    const keys = wantedKeys(G, pos, { x: S, z: S });
    expect(keys.slice(0, 9)).toEqual(requiredKeys(G, pos));
    expect(keys.slice(9)).toEqual(['1_2', '2_1', '2_2', '1_3', '3_1']);
  });

  it('respects the ahead distance and the map edge', () => {
    const pos = { x: 50, z: 50 };
    expect(wantedKeys(G, pos, { x: 1, z: 0 }, 1)).toEqual(requiredKeys(G, pos));
    const edge = wantedKeys(G, { x: 450, z: 50 }, { x: 1, z: 0 });
    expect(edge.every((k) => G.keys.has(k))).toBe(true);
    expect(edge).not.toContain('6_0');
  });
});

describe('evictKeys', () => {
  it('returns loaded keys further than keep chunks (Chebyshev)', () => {
    const loaded = ['0_0', '3_3', '-3_0', '4_0', '-4_-4', '0_5'];
    expect(evictKeys(G, loaded, { x: 50, z: 50 })).toEqual(['4_0', '-4_-4', '0_5']);
    expect(evictKeys(G, loaded, { x: 50, z: 50 }, 4)).toEqual(['0_5']);
  });
});

describe('canAdvance', () => {
  const pos = { x: 50, z: 50 };
  it('is true only when every required chunk is ready', () => {
    const ready = new Set(requiredKeys(G, pos));
    expect(canAdvance(G, ready, pos)).toBe(true);
    ready.delete('1_-1');
    expect(canAdvance(G, ready, pos)).toBe(false);
  });

  it('is true off the map and at the edge with only existing chunks', () => {
    expect(canAdvance(G, new Set(), { x: 5000, z: 0 })).toBe(true);
    expect(canAdvance(G, new Set(['4_4', '4_5', '5_4', '5_5']), { x: 550, z: 550 })).toBe(true);
  });
});

describe('MapStreamer', () => {
  const pos = { x: 50, z: 50 };
  const east = { x: 1, z: 0 };

  it('never has more than maxInFlight loads at once and loads in wanted order', async () => {
    const f = fakeLoader();
    const s = new MapStreamer(G, f.load, f.unload);
    s.update(pos, east);
    expect(f.calls).toHaveLength(2);
    expect(s.status(f.calls[0]!)).toBe('loading');
    await drain(f);
    expect(f.maxSeen()).toBe(2);
    expect(f.calls).toEqual(wantedKeys(G, pos, east));
    expect(s.ready.size).toBe(15);
    expect(s.status('3_0')).toBe('ready');
  });

  it('loads every required chunk before any ahead chunk', async () => {
    const f = fakeLoader();
    const s = new MapStreamer(G, f.load, f.unload, { maxInFlight: 3 });
    s.update(pos, east);
    const required = new Set(requiredKeys(G, pos));
    while (f.pending.length > 0) {
      expect(f.maxSeen()).toBeLessThanOrEqual(3);
      // resolve the newest first to try to let ahead chunks jump the queue
      f.pending[f.pending.length - 1]!.resolve();
      f.pending.pop();
      await flush();
    }
    const firstAhead = f.calls.findIndex((k) => !required.has(k));
    expect(firstAhead).toBe(9);
    expect(s.canAdvance(pos)).toBe(true);
  });

  it('reports canAdvance false until the required chunks are ready', async () => {
    const f = fakeLoader();
    const s = new MapStreamer(G, f.load, f.unload);
    expect(s.canAdvance(pos)).toBe(false);
    s.update(pos, east);
    await drain(f);
    expect(s.canAdvance(pos)).toBe(true);
  });

  it('marks failed loads and retries them only after retryMs', async () => {
    const one: ChunkGrid = { chunkSize: SIZE, keys: new Set(['0_0']) };
    const f = fakeLoader();
    let t = 0;
    const s = new MapStreamer(one, f.load, f.unload, { now: () => t });
    s.update(pos, east);
    expect(f.calls).toEqual(['0_0']);
    f.take().reject(new Error('net'));
    await flush();
    expect(s.status('0_0')).toBe('failed');
    expect(s.ready.has('0_0')).toBe(false);

    t = 2999;
    s.update(pos, east);
    expect(f.calls).toHaveLength(1);

    t = 3000;
    s.update(pos, east);
    expect(f.calls).toEqual(['0_0', '0_0']);
    expect(s.status('0_0')).toBe('loading');
    f.take().resolve();
    await flush();
    expect(s.status('0_0')).toBe('ready');
  });

  it('defaults to Date.now for the retry clock', async () => {
    const one: ChunkGrid = { chunkSize: SIZE, keys: new Set(['0_0']) };
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
    try {
      const f = fakeLoader();
      const s = new MapStreamer(one, f.load, f.unload);
      s.update(pos, east);
      f.take().reject(new Error('net'));
      await flush();
      s.update(pos, east);
      expect(f.calls).toHaveLength(1);
      clock.mockReturnValue(4000);
      s.update(pos, east);
      expect(f.calls).toHaveLength(2);
    } finally {
      clock.mockRestore();
    }
  });

  it('keeps the retry delay for a failed far-away whenReady key', async () => {
    const f = fakeLoader();
    let t = 0;
    const s = new MapStreamer(G, f.load, f.unload, { now: () => t });
    void s.whenReady(['5_5']);
    f.take('5_5').reject(new Error('net'));
    await flush();
    s.update(pos, east); // 5_5 is 5 chunks away
    expect(f.calls.filter((k) => k === '5_5')).toHaveLength(1);
    expect(s.status('5_5')).toBe('failed');
    await drain(f);
    expect(f.calls.filter((k) => k === '5_5')).toHaveLength(1);
    t = 3000;
    s.update(pos, east);
    expect(f.calls.filter((k) => k === '5_5')).toHaveLength(2);
  });

  it('unloads ready chunks that fall out of range', async () => {
    const f = fakeLoader();
    const s = new MapStreamer(G, f.load, f.unload);
    s.update(pos, east);
    await drain(f);
    s.update({ x: -250, z: 50 }, { x: -1, z: 0 }); // now in chunk -3_0
    expect(f.unloads).toContain('3_0');
    expect(f.unloads).toContain('1_0');
    expect(f.unloads).not.toContain('0_0');
    expect(s.status('3_0')).toBe('missing');
    expect(s.ready.has('3_0')).toBe(false);
  });

  it('does not leave a chunk ready when its load resolves after eviction', async () => {
    const f = fakeLoader();
    const s = new MapStreamer(G, f.load, f.unload);
    s.update(pos, east);
    expect(f.calls[0]).toBe('0_0');
    s.update({ x: -450, z: 50 }, { x: -1, z: 0 }); // 0_0 is now 4 chunks away
    f.take('0_0').resolve();
    await flush();
    expect(f.unloads).toContain('0_0');
    expect(s.ready.has('0_0')).toBe(false);
    expect(s.status('0_0')).toBe('missing');
  });

  it('keeps a load evicted then wanted again before it settles', async () => {
    const f = fakeLoader();
    const s = new MapStreamer(G, f.load, f.unload);
    s.update(pos, east);
    s.update({ x: -450, z: 50 }, { x: -1, z: 0 });
    s.update(pos, east);
    f.take('0_0').resolve();
    await flush();
    expect(f.unloads).not.toContain('0_0');
    expect(s.status('0_0')).toBe('ready');
    expect(f.calls.filter((k) => k === '0_0')).toHaveLength(1);
  });

  it('whenReady loads keys with priority and resolves once all are ready', async () => {
    const f = fakeLoader();
    const s = new MapStreamer(G, f.load, f.unload);
    s.update(pos, east);
    let done = false;
    const p = s.whenReady(['5_5', '-5_-5']).then(() => { done = true; });
    f.take().resolve();
    await flush();
    expect(f.calls[2]).toBe('5_5');
    f.take().resolve();
    await flush();
    expect(f.calls[3]).toBe('-5_-5');
    f.take('5_5').resolve();
    await flush();
    expect(done).toBe(false);
    f.take('-5_-5').resolve();
    await p;
    expect(done).toBe(true);
    expect(s.ready.has('5_5')).toBe(true);
  });

  it('whenReady resolves immediately for ready or empty key lists', async () => {
    const f = fakeLoader();
    const s = new MapStreamer(G, f.load, f.unload);
    await expect(s.whenReady([])).resolves.toBeUndefined();
    s.update(pos, east);
    await drain(f);
    await expect(s.whenReady(['0_0', '1_1'])).resolves.toBeUndefined();
  });

  it('whenReady rejects for a key that is not in the grid', async () => {
    const f = fakeLoader();
    const s = new MapStreamer(G, f.load, f.unload);
    await expect(s.whenReady(['0_0', '9_9'])).rejects.toThrow('9_9');
    expect(f.calls).toEqual([]);
  });

  it('does not evict pending whenReady keys, only after the promise resolved', async () => {
    const f = fakeLoader();
    const s = new MapStreamer(G, f.load, f.unload);
    const p = s.whenReady(['5_5']);
    s.update(pos, east); // 5_5 is 5 chunks away
    f.take('5_5').resolve();
    await p;
    expect(s.status('5_5')).toBe('ready');
    expect(f.unloads).not.toContain('5_5');
    s.update(pos, east);
    expect(s.status('5_5')).toBe('missing');
    expect(f.unloads).toContain('5_5');
  });
});
