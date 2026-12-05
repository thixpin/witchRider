import { el } from './a11y';

/** Decorative streaks at the screen edges at high speed (FR-028); hidden from assistive technology. */
export class SpeedLines {
  readonly element = el('div', { className: 'speed-lines', ariaHidden: 'true' });
  private shown = -1;

  /** 0 hides the lines; 1 is full strength. */
  set(intensity: number): void {
    const v = Math.round(intensity * 20) / 20;
    if (v === this.shown) return;
    this.shown = v;
    this.element.hidden = v === 0;
    this.element.style.opacity = String(v * 0.38);
  }

  get intensity(): number {
    return Math.max(0, this.shown);
  }
}
