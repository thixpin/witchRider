import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/persistence/settings-schema';
import { SettingsStore } from '../../src/persistence/settings-store';
import { STORAGE_KEYS, VersionedStorage, type KeyValueStore } from '../../src/persistence/storage';

class MapStore implements KeyValueStore {
  map = new Map<string, string>();
  writes = 0;
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.writes++; this.map.set(k, v); }
  removeItem(k: string) { this.map.delete(k); }
}

describe('SettingsStore (FR-007)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const setup = (initial?: object) => {
    const store = new MapStore();
    if (initial) store.map.set(STORAGE_KEYS.settings, JSON.stringify({ version: 1, data: initial }));
    const storage = new VersionedStorage(() => store, () => undefined);
    store.writes = 0;
    return { store, settings: new SettingsStore(storage) };
  };

  it('loads saved settings on start', () => {
    const { settings } = setup({ ...DEFAULT_SETTINGS, quality: 'low' });
    expect(settings.settings.quality).toBe('low');
  });

  it('writes once, 250 ms after the last change', () => {
    const { store, settings } = setup();
    settings.update({ quality: 'high' });
    vi.advanceTimersByTime(200);
    settings.update({ muted: true });
    vi.advanceTimersByTime(200);
    expect(store.writes).toBe(0);
    vi.advanceTimersByTime(60);
    expect(store.writes).toBe(1);
    expect((JSON.parse(store.map.get(STORAGE_KEYS.settings)!) as { data: unknown }).data).toMatchObject({ quality: 'high', muted: true });
  });

  it('keeps the same object, ignores invalid values and reports what changed', () => {
    const { store, settings } = setup();
    const obj = settings.settings;
    const seen: string[][] = [];
    settings.onChange((c) => seen.push(c));
    settings.update({ sensitivity: 9, deadZone: 0.1, quality: 'medium' });
    expect(settings.settings).toBe(obj);
    expect(obj.sensitivity).toBe(DEFAULT_SETTINGS.sensitivity);
    expect(obj.deadZone).toBe(0.1);
    expect(seen).toEqual([['deadZone']]);
    settings.flush();
    expect(store.writes).toBe(1);
  });
});
