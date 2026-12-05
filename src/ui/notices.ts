import { STORAGE_KEYS, type StorageNotice } from '../persistence/storage';
import { announce } from './a11y';

export function storageNoticeText(n: StorageNotice): string {
  switch (n.kind) {
    case 'unavailable':
      return 'Settings and best times cannot be saved in this browser; they last until you close the page.';
    case 'write-failed':
      return 'Settings or best times could not be saved; changes last until you close the page.';
    case 'corrupt':
      return n.key === STORAGE_KEYS.bestTimes ? 'Saved best times could not be read and were reset.' : 'Saved settings could not be read and were reset to defaults.';
  }
}

/** Storage notices (FR-007): announced once each and shown as the main-menu note. */
export class Notices {
  private readonly items: string[] = [];
  private listener: ((text: string) => void) | null = null;

  add(n: StorageNotice): void {
    const text = storageNoticeText(n);
    if (this.items.includes(text)) return;
    this.items.push(text);
    announce(text);
    this.listener?.(this.text);
  }

  get text(): string {
    return this.items.join(' ');
  }

  /** Calls `show` now and whenever a notice is added. */
  bind(show: (text: string) => void): void {
    this.listener = show;
    show(this.text);
  }
}
