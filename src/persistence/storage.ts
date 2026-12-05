export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** The only keys this app may write (contracts/storage.md). */
export const STORAGE_KEYS = {
  settings: 'witchrider:settings',
  bestTimes: 'witchrider:best-times',
} as const;
export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];
const ALLOWED: ReadonlySet<string> = new Set(Object.values(STORAGE_KEYS));

export const STORAGE_VERSION = 1;

export type StorageNotice = { kind: 'unavailable' } | { kind: 'corrupt'; key: StorageKey } | { kind: 'write-failed' };

/** Upgrades data from an older version; returns null when it cannot. Only version 1 exists so far. */
function migrate(_key: StorageKey, fromVersion: number, data: unknown): unknown {
  return fromVersion === STORAGE_VERSION ? data : null;
}

class MemoryStore implements KeyValueStore {
  private readonly map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

/** Versioned JSON storage with an in-memory fallback; never throws to callers. */
export class VersionedStorage {
  readonly persistent: boolean;
  private readonly store: KeyValueStore;
  private writeFailureReported = false;

  constructor(
    backend: () => KeyValueStore | null,
    private readonly notify: (n: StorageNotice) => void,
  ) {
    let store: KeyValueStore | null;
    try {
      store = backend();
      if (store) {
        const probe = '__witchrider_probe__';
        store.setItem(probe, '1');
        store.removeItem(probe);
      }
    } catch {
      store = null;
    }
    this.persistent = store !== null;
    this.store = store ?? new MemoryStore();
    if (!this.persistent) notify({ kind: 'unavailable' });
  }

  load<T>(key: StorageKey, validate: (data: unknown) => T, defaults: T): T {
    let raw: string | null;
    try {
      raw = this.store.getItem(key);
    } catch {
      return defaults;
    }
    if (raw === null) return defaults;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (typeof parsed !== 'object' || parsed === null) throw new Error('not an object');
      const { version, data } = parsed as { version?: unknown; data?: unknown };
      if (typeof version !== 'number' || version > STORAGE_VERSION) throw new Error('unknown version');
      const migrated = migrate(key, version, data);
      if (migrated === null) throw new Error('cannot migrate');
      return validate(migrated);
    } catch {
      this.safeRemove(key);
      this.notify({ kind: 'corrupt', key });
      return defaults;
    }
  }

  save(key: StorageKey, data: unknown): void {
    if (!ALLOWED.has(key)) return;
    try {
      this.store.setItem(key, JSON.stringify({ version: STORAGE_VERSION, data }));
    } catch {
      if (!this.writeFailureReported) {
        this.writeFailureReported = true;
        this.notify({ kind: 'write-failed' });
      }
    }
  }

  private safeRemove(key: StorageKey): void {
    try {
      this.store.removeItem(key);
    } catch {
      // Nothing else to do; defaults are already in use.
    }
  }
}

export function browserStorage(): KeyValueStore | null {
  return typeof window !== 'undefined' ? window.localStorage : null;
}
