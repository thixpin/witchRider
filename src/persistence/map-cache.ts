/**
 * Cache Storage layer for map chunks (contracts/map-streaming.md, "Map cache").
 * Holds public map data only. Chunks are verified by SHA-256 before they are stored.
 */
export const MAP_CACHE_NAME = 'witchrider-map-v1';
export const HASH_HEADER = 'x-witchrider-sha256';

export interface ManifestEntry {
  key: string;
  file: string;
  sha256: string;
  bytes: number;
}

export interface MapCacheDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** null/undefined → no caching. */
  caches?: CacheStorage | null;
  /** SHA-256; null/undefined → no hash check and no caching. */
  digest?: ((data: ArrayBuffer) => Promise<ArrayBuffer>) | null;
}

const MANIFEST_FILE = 'manifest.json';

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Path part of a cache key; browsers store absolute URLs, our requests are relative. */
function pathOf(url: string): string {
  return new URL(url, 'http://local').pathname;
}

export class MapCache {
  readonly stats = { hits: 0, fetches: 0 };
  private readonly fetchFn: MapCacheDeps['fetch'];
  private readonly caches: CacheStorage | null;
  private readonly digest: ((data: ArrayBuffer) => Promise<ArrayBuffer>) | null;

  constructor(
    private readonly baseUrl: string,
    deps: MapCacheDeps,
  ) {
    this.fetchFn = deps.fetch;
    this.caches = deps.caches ?? null;
    this.digest = deps.digest ?? null;
  }

  static browser(baseUrl: string): MapCache {
    const subtle = globalThis.crypto?.subtle as SubtleCrypto | undefined;
    const caches = 'caches' in globalThis ? globalThis.caches : null;
    return new MapCache(baseUrl, {
      fetch: (url, init) => globalThis.fetch(url, init),
      caches,
      digest: subtle ? (data) => subtle.digest('SHA-256', data) : null,
    });
  }

  async manifest(): Promise<string> {
    const url = this.baseUrl + MANIFEST_FILE;
    try {
      const res = await this.fetchFn(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`Map manifest request failed: ${res.status}`);
      const text = await res.text();
      await this.put(url, new Response(text, { headers: { 'content-type': 'application/json' } }));
      return text;
    } catch (err) {
      const cached = await this.match(url);
      if (cached) return cached.text();
      throw err;
    }
  }

  async load(entry: ManifestEntry): Promise<string> {
    const url = this.baseUrl + entry.file;
    const caching = this.caches !== null && this.digest !== null;

    if (caching) {
      const cached = await this.match(url);
      if (cached && cached.headers.get(HASH_HEADER) === entry.sha256) {
        this.stats.hits++;
        return cached.text();
      }
    }

    this.stats.fetches++;
    const res = await this.fetchFn(url);
    if (!res.ok) throw new Error(`Map chunk ${entry.file} request failed: ${res.status}`);
    const bytes = await res.arrayBuffer();
    const text = new TextDecoder().decode(bytes);
    if (!this.digest) return text;

    const sha = toHex(await this.digest(bytes));
    if (sha !== entry.sha256) {
      await this.remove(url);
      throw new Error(`Map chunk ${entry.file} hash mismatch`);
    }
    if (caching) {
      await this.put(
        url,
        new Response(bytes, { headers: { 'content-type': 'application/json', [HASH_HEADER]: sha } }),
      );
    }
    return text;
  }

  async prune(entries: readonly ManifestEntry[]): Promise<void> {
    if (!this.caches) return;
    const keep = new Set([MANIFEST_FILE, ...entries.map((e) => e.file)].map((f) => pathOf(this.baseUrl + f)));
    try {
      const cache = await this.caches.open(MAP_CACHE_NAME);
      for (const req of await cache.keys()) {
        if (!keep.has(pathOf(req.url))) await cache.delete(req);
      }
    } catch {
      // Cache API unavailable or failing: nothing to prune.
    }
  }

  // Cache API failures (quota, private mode) must never break loading.
  private async match(url: string): Promise<Response | undefined> {
    if (!this.caches) return undefined;
    try {
      return await (await this.caches.open(MAP_CACHE_NAME)).match(url);
    } catch {
      return undefined;
    }
  }

  private async put(url: string, res: Response): Promise<void> {
    if (!this.caches) return;
    try {
      await (await this.caches.open(MAP_CACHE_NAME)).put(url, res);
    } catch {
      // Ignored: the caller still gets the fetched data.
    }
  }

  private async remove(url: string): Promise<void> {
    if (!this.caches) return;
    try {
      await (await this.caches.open(MAP_CACHE_NAME)).delete(url);
    } catch {
      // Ignored.
    }
  }
}
