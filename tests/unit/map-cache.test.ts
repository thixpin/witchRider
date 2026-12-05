import { describe, expect, it, vi } from 'vitest';
import { HASH_HEADER, MAP_CACHE_NAME, MapCache, type ManifestEntry } from '../../src/persistence/map-cache';

const BASE = '/maps/yangon/';
const ORIGIN = 'http://localhost';

const digest = (data: ArrayBuffer): Promise<ArrayBuffer> => crypto.subtle.digest('SHA-256', data);

async function sha256(text: string): Promise<string> {
  const buf = await digest(new TextEncoder().encode(text).buffer);
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Mimics the browser: stored keys are absolute same-origin URLs. */
class FakeCache {
  readonly store = new Map<string, Response>();
  failPut = false;
  private abs(url: string): string {
    return new URL(url, ORIGIN).href;
  }
  match(url: string): Promise<Response | undefined> {
    return Promise.resolve(this.store.get(this.abs(url))?.clone());
  }
  async put(url: string, res: Response): Promise<void> {
    if (this.failPut) throw new DOMException('quota', 'QuotaExceededError');
    const body = await res.arrayBuffer();
    this.store.set(this.abs(url), new Response(body, { headers: res.headers }));
  }
  delete(req: string | { url: string }): Promise<boolean> {
    return Promise.resolve(this.store.delete(this.abs(typeof req === 'string' ? req : req.url)));
  }
  keys(): Promise<{ url: string }[]> {
    return Promise.resolve([...this.store.keys()].map((url) => ({ url })));
  }
}

class FakeCaches {
  readonly opened: string[] = [];
  readonly cache = new FakeCache();
  open(name: string): Promise<FakeCache> {
    this.opened.push(name);
    return Promise.resolve(this.cache);
  }
}

function fakeFetch(files: Record<string, string>) {
  return vi.fn((url: string, init?: RequestInit) => {
    void init;
    const body = files[url];
    return Promise.resolve(body === undefined ? new Response('missing', { status: 404 }) : new Response(body));
  });
}

async function entry(file: string, text: string): Promise<ManifestEntry> {
  return { key: file, file, sha256: await sha256(text), bytes: text.length };
}

function setup(files: Record<string, string>, withCaches = true) {
  const caches = new FakeCaches();
  const fetch = fakeFetch(files);
  const mc = new MapCache(BASE, {
    fetch,
    caches: withCaches ? (caches as unknown as CacheStorage) : null,
    digest,
  });
  return { caches, fetch, mc };
}

describe('MapCache.load', () => {
  it('stores a new chunk with its hash and serves it later without a network request', async () => {
    const text = '{"chunk":"0_0"}';
    const e = await entry('c0_0.json', text);
    const { caches, fetch, mc } = setup({ [BASE + 'c0_0.json']: text });

    expect(await mc.load(e)).toBe(text);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]?.[0]).toBe('/maps/yangon/c0_0.json');
    expect(caches.opened).toContain(MAP_CACHE_NAME);
    const stored = caches.cache.store.get(ORIGIN + BASE + 'c0_0.json');
    expect(stored?.headers.get(HASH_HEADER)).toBe(e.sha256);
    expect(stored?.headers.get('content-type')).toBe('application/json');

    expect(await mc.load(e)).toBe(text);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(mc.stats).toEqual({ hits: 1, fetches: 1 });
  });

  it('refetches and replaces only the chunk whose hash changed', async () => {
    const files: Record<string, string> = { [BASE + 'a.json']: '{"v":1}', [BASE + 'b.json']: '{"b":1}' };
    const { caches, fetch, mc } = setup(files);
    const a1 = await entry('a.json', '{"v":1}');
    const b = await entry('b.json', '{"b":1}');
    await mc.load(a1);
    await mc.load(b);
    const bStored = caches.cache.store.get(ORIGIN + BASE + 'b.json');
    fetch.mockClear();

    files[BASE + 'a.json'] = '{"v":2}';
    const a2 = await entry('a.json', '{"v":2}');
    expect(await mc.load(a2)).toBe('{"v":2}');
    expect(await mc.load(b)).toBe('{"b":1}');
    expect(fetch.mock.calls.map((c) => c[0])).toEqual([BASE + 'a.json']);
    expect(caches.cache.store.get(ORIGIN + BASE + 'a.json')?.headers.get(HASH_HEADER)).toBe(a2.sha256);
    expect(caches.cache.store.get(ORIGIN + BASE + 'b.json')).toBe(bStored);
  });

  it('throws on a hash mismatch, stores nothing and drops a stale copy', async () => {
    const files: Record<string, string> = { [BASE + 'a.json']: '{"v":1}' };
    const { caches, mc } = setup(files);
    await mc.load(await entry('a.json', '{"v":1}'));

    files[BASE + 'a.json'] = '{"tampered":true}';
    const expected = await entry('a.json', '{"v":2}');
    await expect(mc.load(expected)).rejects.toThrow(/hash/i);
    expect(caches.cache.store.size).toBe(0);

    const fresh = setup({ [BASE + 'x.json']: 'evil' });
    await expect(fresh.mc.load(await entry('x.json', 'good'))).rejects.toThrow();
    expect(fresh.caches.cache.store.size).toBe(0);
  });

  it('throws on a non-OK response', async () => {
    const { mc } = setup({});
    await expect(mc.load(await entry('gone.json', '{}'))).rejects.toThrow(/404/);
  });

  it('still returns the fetched text when the Cache API fails', async () => {
    const text = '{"q":1}';
    const { caches, mc } = setup({ [BASE + 'q.json']: text });
    caches.cache.failPut = true;
    expect(await mc.load(await entry('q.json', text))).toBe(text);
  });

  it('fetches every time without Cache Storage', async () => {
    const text = '{"n":1}';
    const { fetch, mc } = setup({ [BASE + 'n.json']: text }, false);
    const e = await entry('n.json', text);
    expect(await mc.load(e)).toBe(text);
    expect(await mc.load(e)).toBe(text);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(mc.stats).toEqual({ hits: 0, fetches: 2 });
  });

  it('fetches every time and skips the hash check without a digest', async () => {
    const caches = new FakeCaches();
    const fetch = fakeFetch({ [BASE + 'n.json']: 'anything' });
    const mc = new MapCache(BASE, { fetch, caches: caches as unknown as CacheStorage, digest: null });
    const e = await entry('n.json', 'other');
    expect(await mc.load(e)).toBe('anything');
    expect(await mc.load(e)).toBe('anything');
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(caches.cache.store.size).toBe(0);
  });
});

describe('MapCache.prune', () => {
  it('deletes only chunks missing from the manifest and keeps the manifest copy', async () => {
    const files: Record<string, string> = {
      [BASE + 'manifest.json']: '{"chunks":[]}',
      [BASE + 'keep.json']: 'k',
      [BASE + 'old.json']: 'o',
    };
    const { caches, mc } = setup(files);
    await mc.manifest();
    const keep = await entry('keep.json', 'k');
    await mc.load(keep);
    await mc.load(await entry('old.json', 'o'));
    expect(caches.cache.store.size).toBe(3);

    await mc.prune([keep]);
    expect([...caches.cache.store.keys()].sort()).toEqual(
      [ORIGIN + BASE + 'keep.json', ORIGIN + BASE + 'manifest.json'].sort(),
    );
  });

  it('is a no-op without Cache Storage', async () => {
    const { mc } = setup({}, false);
    await expect(mc.prune([])).resolves.toBeUndefined();
  });
});

describe('MapCache.manifest', () => {
  it('revalidates with cache no-cache and falls back to the cached copy when offline', async () => {
    const files: Record<string, string> = { [BASE + 'manifest.json']: '{"version":1}' };
    const { fetch, mc } = setup(files);
    expect(await mc.manifest()).toBe('{"version":1}');
    expect(fetch).toHaveBeenCalledWith(BASE + 'manifest.json', { cache: 'no-cache' });

    fetch.mockImplementation(() => Promise.reject(new TypeError('offline')));
    expect(await mc.manifest()).toBe('{"version":1}');
  });

  it('rethrows when offline with no cached copy', async () => {
    const { fetch, mc } = setup({});
    fetch.mockImplementation(() => Promise.reject(new TypeError('offline')));
    await expect(mc.manifest()).rejects.toThrow('offline');
  });

  it('throws on a non-OK manifest response', async () => {
    const { mc } = setup({});
    await expect(mc.manifest()).rejects.toThrow(/404/);
  });
});

describe('MapCache.browser', () => {
  it('builds without throwing', () => {
    expect(MapCache.browser(BASE)).toBeInstanceOf(MapCache);
  });
});
