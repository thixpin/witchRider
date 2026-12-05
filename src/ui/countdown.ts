import { el } from './a11y';

/** Race start countdown "3, 2, 1, Go!" in a polite live region so screen readers hear each step. */
export class Countdown {
  readonly element = el('div', { className: 'countdown', role: 'status', ariaLive: 'polite' });
  private shown = '';
  private goUntil = 0;

  constructor() {
    this.element.hidden = true;
  }

  /** `remainingMs` > 0 during the countdown, 0 once running, null outside a race. `now` is in ms. */
  update(remainingMs: number | null, now: number): void {
    let text = '';
    if (remainingMs !== null && remainingMs > 0) {
      text = String(Math.ceil(remainingMs / 1000));
      this.goUntil = Infinity;
    } else if (remainingMs !== null && this.goUntil !== 0) {
      if (this.goUntil === Infinity) this.goUntil = now + 800;
      text = now < this.goUntil ? 'Go!' : '';
    } else {
      this.goUntil = 0;
    }
    if (text === this.shown) return;
    this.shown = text;
    this.element.textContent = text;
    this.element.hidden = text === '';
  }
}
