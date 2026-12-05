import { DEFAULT_SETTINGS, validateSettings, type Settings } from './settings-schema';
import { STORAGE_KEYS, type VersionedStorage } from './storage';

export const SETTINGS_WRITE_DELAY_MS = 250;

/**
 * The single owner of settings (FR-007): loads them on start, applies validated changes in place
 * (the object identity never changes, so providers holding it see updates live) and writes them
 * once, 250 ms after the last change.
 */
export class SettingsStore {
  readonly settings: Settings;
  private readonly listeners = new Set<(changed: (keyof Settings)[]) => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly storage: VersionedStorage,
    private readonly delayMs = SETTINGS_WRITE_DELAY_MS,
  ) {
    this.settings = storage.load(STORAGE_KEYS.settings, (d) => validateSettings(d).settings, { ...DEFAULT_SETTINGS });
  }

  /** Applies the valid fields of `patch`; invalid values are ignored. */
  update(patch: Partial<Settings>): void {
    const { settings: checked, invalidFields } = validateSettings({ ...this.settings, ...patch });
    const changed = (Object.keys(patch) as (keyof Settings)[]).filter((k) => !invalidFields.includes(k) && this.settings[k] !== checked[k]);
    if (changed.length === 0) return;
    for (const k of changed) (this.settings as unknown as Record<string, unknown>)[k] = checked[k];
    for (const l of this.listeners) l(changed);
    this.schedule();
  }

  onChange(listener: (changed: (keyof Settings)[]) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Writes a pending change now (e.g. before the page is hidden). */
  flush(): void {
    if (this.timer === null) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.storage.save(STORAGE_KEYS.settings, this.settings);
  }

  private schedule(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.storage.save(STORAGE_KEYS.settings, this.settings);
    }, this.delayMs);
  }
}
