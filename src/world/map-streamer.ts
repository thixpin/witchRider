/** Chunk streaming around the broom (contracts/map-streaming.md). Pure: no DOM, Three.js or timers. */

export interface ChunkGrid {
  chunkSize: number;
  /** Keys `i_j` that exist in the manifest. */
  keys: ReadonlySet<string>;
}

export interface XZ {
  x: number;
  z: number;
}

export type ChunkStatus = 'missing' | 'loading' | 'ready' | 'failed';

export function keyAt(x: number, z: number, size: number): string {
  return `${Math.floor(x / size)}_${Math.floor(z / size)}`;
}

function parseKey(key: string): [number, number] {
  const [i, j] = key.split('_').map(Number);
  return [i ?? NaN, j ?? NaN];
}

/** The 3x3 chunks around `pos` that exist in the grid, centre first. */
export function requiredKeys(grid: ChunkGrid, pos: XZ): string[] {
  const ci = Math.floor(pos.x / grid.chunkSize);
  const cj = Math.floor(pos.z / grid.chunkSize);
  const keys: string[] = [];
  const centre = `${ci}_${cj}`;
  if (grid.keys.has(centre)) keys.push(centre);
  for (let di = -1; di <= 1; di++) {
    for (let dj = -1; dj <= 1; dj++) {
      if (di === 0 && dj === 0) continue;
      const key = `${ci + di}_${cj + dj}`;
      if (grid.keys.has(key)) keys.push(key);
    }
  }
  return keys;
}

/** Required chunks, then for each step ahead the chunk on the heading and its two side neighbours. */
export function wantedKeys(grid: ChunkGrid, pos: XZ, heading: XZ, ahead = 3): string[] {
  const keys = requiredKeys(grid, pos);
  const seen = new Set(keys);
  const size = grid.chunkSize;
  const add = (x: number, z: number): void => {
    const key = keyAt(x, z, size);
    if (!seen.has(key) && grid.keys.has(key)) {
      seen.add(key);
      keys.push(key);
    }
  };
  for (let d = 1; d <= ahead; d++) {
    const cx = pos.x + heading.x * d * size;
    const cz = pos.z + heading.z * d * size;
    add(cx, cz);
    // perpendicular to the heading in the x/z plane
    add(cx - heading.z * size, cz + heading.x * size);
    add(cx + heading.z * size, cz - heading.x * size);
  }
  return keys;
}

/** Loaded keys whose Chebyshev chunk distance from `pos`'s chunk is greater than `keep`. */
export function evictKeys(grid: ChunkGrid, loaded: Iterable<string>, pos: XZ, keep = 3): string[] {
  const ci = Math.floor(pos.x / grid.chunkSize);
  const cj = Math.floor(pos.z / grid.chunkSize);
  const out: string[] = [];
  for (const key of loaded) {
    const [i, j] = parseKey(key);
    if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) > keep) out.push(key);
  }
  return out;
}

/** True when every required chunk around `pos` is ready (off the map nothing is required). */
export function canAdvance(grid: ChunkGrid, ready: ReadonlySet<string>, pos: XZ): boolean {
  return requiredKeys(grid, pos).every((key) => ready.has(key));
}

interface Waiter {
  keys: readonly string[];
  resolve: () => void;
}

export interface MapStreamerOptions {
  maxInFlight?: number;
  retryMs?: number;
  now?: () => number;
}

export class MapStreamer {
  private readonly readyKeys = new Set<string>();
  private readonly loading = new Set<string>();
  /** In-flight loads whose key was evicted; unloaded when they settle unless wanted again. */
  private readonly cancelled = new Set<string>();
  private readonly failedAt = new Map<string, number>();
  private readonly waiters: Waiter[] = [];
  private wanted: string[] = [];
  private readonly maxInFlight: number;
  private readonly retryMs: number;
  private readonly now: () => number;

  constructor(
    private readonly grid: ChunkGrid,
    private readonly load: (key: string) => Promise<void>,
    private readonly unload: (key: string) => void,
    opts: MapStreamerOptions = {},
  ) {
    this.maxInFlight = opts.maxInFlight ?? 2;
    this.retryMs = opts.retryMs ?? 3000;
    this.now = opts.now ?? Date.now;
  }

  get ready(): ReadonlySet<string> {
    return this.readyKeys;
  }

  status(key: string): ChunkStatus {
    if (this.readyKeys.has(key)) return 'ready';
    if (this.loading.has(key) && !this.cancelled.has(key)) return 'loading';
    if (this.failedAt.has(key)) return 'failed';
    return 'missing';
  }

  canAdvance(pos: XZ): boolean {
    return canAdvance(this.grid, this.readyKeys, pos);
  }

  update(pos: XZ, heading: XZ): void {
    const pinned = this.pinnedKeys();
    for (const key of evictKeys(this.grid, [...this.readyKeys, ...this.loading], pos)) {
      if (pinned.has(key)) continue;
      if (this.readyKeys.delete(key)) {
        this.unload(key);
      } else {
        this.cancelled.add(key);
      }
    }
    for (const key of evictKeys(this.grid, this.failedAt.keys(), pos)) {
      if (!pinned.has(key)) this.failedAt.delete(key);
    }

    this.wanted = wantedKeys(this.grid, pos, heading);
    for (const key of this.wanted) this.cancelled.delete(key);
    this.pump();
  }

  whenReady(keys: readonly string[]): Promise<void> {
    const unknown = keys.filter((key) => !this.grid.keys.has(key));
    if (unknown.length > 0) {
      return Promise.reject(new Error(`chunks not in the map: ${unknown.join(', ')}`));
    }
    if (keys.every((key) => this.readyKeys.has(key))) return Promise.resolve();
    for (const key of keys) this.cancelled.delete(key);
    return new Promise<void>((resolve) => {
      this.waiters.push({ keys, resolve });
      this.pump();
    });
  }

  private pinnedKeys(): Set<string> {
    const pinned = new Set<string>();
    for (const w of this.waiters) for (const key of w.keys) pinned.add(key);
    return pinned;
  }

  private pump(): void {
    const queue = [...this.pinnedKeys(), ...this.wanted];
    const t = this.now();
    for (const key of queue) {
      if (this.loading.size >= this.maxInFlight) return;
      if (this.readyKeys.has(key) || this.loading.has(key)) continue;
      const failed = this.failedAt.get(key);
      if (failed !== undefined && t - failed < this.retryMs) continue;
      this.start(key);
    }
  }

  private start(key: string): void {
    this.loading.add(key);
    this.failedAt.delete(key);
    this.load(key).then(
      () => { this.settle(key, true); },
      () => { this.settle(key, false); },
    );
  }

  private settle(key: string, ok: boolean): void {
    this.loading.delete(key);
    const evicted = this.cancelled.delete(key);
    if (ok && evicted) {
      this.unload(key);
    } else if (ok) {
      this.readyKeys.add(key);
      this.resolveWaiters();
    } else if (!evicted) {
      this.failedAt.set(key, this.now());
    }
    this.pump();
  }

  private resolveWaiters(): void {
    for (let i = this.waiters.length - 1; i >= 0; i--) {
      const w = this.waiters[i]!;
      if (w.keys.every((key) => this.readyKeys.has(key))) {
        this.waiters.splice(i, 1);
        w.resolve();
      }
    }
  }
}
