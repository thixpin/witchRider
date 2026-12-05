import { el } from './a11y';

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** Compass heading in degrees clockwise from north (-Z). Yaw is counter-clockwise radians. */
export function headingDegrees(yaw: number): number {
  const deg = (-yaw * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function compassLabel(deg: number): string {
  return COMPASS[Math.round(deg / 45) % 8] ?? 'N';
}

export interface HudFlight {
  speed: number;
  altitude: number;
  yaw: number;
}

/** Heads-up display (FR-016). Writes text only when it changes. */
export class Hud {
  readonly element: HTMLElement;
  private readonly speed = el('span');
  private readonly altitude = el('span');
  private readonly heading = el('span');
  private readonly status = el('div', { className: 'hud-block hud-tr' });
  private readonly center = el('div', { className: 'hud-block hud-center', role: 'alert' });
  private readonly bottom = el('div', { className: 'hud-block hud-bottom' });
  private readonly cache = new Map<HTMLElement, string>();
  private statusLines = -1;

  constructor() {
    const flight = el(
      'div',
      { className: 'hud-block hud-tl' },
      el('div', {}, el('span', { className: 'label' }, 'Speed '), this.speed),
      el('div', {}, el('span', { className: 'label' }, 'Altitude '), this.altitude),
      el('div', {}, el('span', { className: 'label' }, 'Heading '), this.heading),
    );
    this.element = el('div', { className: 'hud', ariaLabel: 'Flight display' }, flight, this.status, this.center, this.bottom);
    this.element.hidden = true;
  }

  show(on: boolean): void {
    this.element.hidden = !on;
  }

  update(f: HudFlight): void {
    this.set(this.speed, `${Math.round(f.speed * 3.6)} km/h`);
    this.set(this.altitude, `${Math.round(f.altitude)} m`);
    const deg = headingDegrees(f.yaw);
    this.set(this.heading, `${Math.round(deg).toString().padStart(3, '0')}° ${compassLabel(deg)}`);
  }

  /** Top-right status lines (pause indicator, timer, rings, tracking). */
  setStatus(lines: string[]): void {
    this.set(this.status, lines.join('\n'));
    this.status.hidden = lines.length === 0;
    // The camera preview in a top corner sits below this block, which grows with mode and location lines.
    if (lines.length !== this.statusLines) {
      this.statusLines = lines.length;
      document.documentElement.style.setProperty('--hud-tr-lines', String(lines.length));
    }
  }

  /** Centre warning (edge of the world, missed ring, tracking lost). Empty hides it. */
  setWarning(text: string): void {
    this.set(this.center, text);
  }

  setHint(text: string): void {
    this.set(this.bottom, text);
  }

  private set(node: HTMLElement, text: string): void {
    if (this.cache.get(node) === text) return;
    this.cache.set(node, text);
    node.textContent = text;
  }
}
