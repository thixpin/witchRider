import { describe, expect, it, vi } from 'vitest';
import { STORAGE_KEYS, VersionedStorage, type KeyValueStore } from '../../src/persistence/storage';
import { DEFAULT_SETTINGS, validateSettings } from '../../src/persistence/settings-schema';

class MapStore implements KeyValueStore {
  map = new Map<string, string>();
  failWrites = false;
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.failWrites) throw new Error('quota'); this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

const loadSettings = (s: VersionedStorage) =>
  s.load(STORAGE_KEYS.settings, (d) => validateSettings(d).settings, { ...DEFAULT_SETTINGS });

describe('VersionedStorage', () => {
  it('falls back to memory with a one-time notice when storage is unavailable', () => {
    const notices: string[] = [];
    const s = new VersionedStorage(() => { throw new Error('SecurityError'); }, (n) => notices.push(n.kind));
    expect(s.persistent).toBe(false);
    s.save(STORAGE_KEYS.settings, { ...DEFAULT_SETTINGS, quality: 'low' });
    expect(loadSettings(s).quality).toBe('low');
    loadSettings(s);
    expect(notices).toEqual(['unavailable']);
  });

  it('uses defaults and notifies on corrupt JSON', () => {
    const store = new MapStore();
    store.map.set(STORAGE_KEYS.settings, '{not json');
    const notices: string[] = [];
    const s = new VersionedStorage(() => store, (n) => notices.push(n.kind));
    expect(loadSettings(s)).toEqual(DEFAULT_SETTINGS);
    expect(notices).toEqual(['corrupt']);
  });

  it('treats an unknown version as corrupt', () => {
    const store = new MapStore();
    store.map.set(STORAGE_KEYS.settings, JSON.stringify({ version: 99, data: { quality: 'low' } }));
    const notices: string[] = [];
    const s = new VersionedStorage(() => store, (n) => notices.push(n.kind));
    expect(loadSettings(s).quality).toBe(DEFAULT_SETTINGS.quality);
    expect(notices).toEqual(['corrupt']);
  });

  it('resets only invalid fields', () => {
    const store = new MapStore();
    store.map.set(STORAGE_KEYS.settings, JSON.stringify({ version: 1, data: { quality: 'low', sensitivity: 99 } }));
    const s = new VersionedStorage(() => store, vi.fn());
    const settings = loadSettings(s);
    expect(settings.quality).toBe('low');
    expect(settings.sensitivity).toBe(DEFAULT_SETTINGS.sensitivity);
  });

  it('catches write failures and reports once', () => {
    const store = new MapStore();
    const notices: string[] = [];
    const s = new VersionedStorage(() => store, (n) => notices.push(n.kind));
    store.failWrites = true;
    expect(() => s.save(STORAGE_KEYS.settings, DEFAULT_SETTINGS)).not.toThrow();
    s.save(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
    expect(notices).toEqual(['write-failed']);
  });

  it('only ever writes the allow-listed keys', () => {
    const store = new MapStore();
    const s = new VersionedStorage(() => store, vi.fn());
    s.save(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
    s.save(STORAGE_KEYS.bestTimes, {});
    expect([...store.map.keys()].sort()).toEqual(['witchrider:best-times', 'witchrider:settings']);
    // @ts-expect-error arbitrary keys are rejected at compile time
    s.save('witchrider:camera', {});
  });
});

describe('marker colour setting (FR-012)', () => {
  it('defaults to off and accepts only the preset pairs', async () => {
    const { DEFAULT_SETTINGS, validateSettings } = await import('../../src/persistence/settings-schema');
    expect(DEFAULT_SETTINGS.markerColors).toBe('off');
    expect(validateSettings({ markerColors: 'blue-orange' }).settings.markerColors).toBe('blue-orange');
    expect(validateSettings({ markerColors: 'red-red' }).invalidFields).toContain('markerColors');
  });
});
