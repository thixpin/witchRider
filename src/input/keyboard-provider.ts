import { KEYBOARD } from '../config/tuning';
import { clampControl, type ControlState, type TrackingStatus } from './control-state';
import type { InputProvider } from './input-provider';

const STEER_LEFT = ['KeyA', 'ArrowLeft'], STEER_RIGHT = ['KeyD', 'ArrowRight'];
const PITCH_UP = ['KeyW', 'ArrowUp'], PITCH_DOWN = ['KeyS', 'ArrowDown'];
const ARROWS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']);
const BOOST = ['ShiftLeft', 'ShiftRight'];
const BRAKE = 'Space';
const HANDLED = new Set([...STEER_LEFT, ...STEER_RIGHT, ...PITCH_UP, ...PITCH_DOWN, BRAKE, ...BOOST]);

/** Keyboard controls (contracts/input-provider.md): A/D or ←/→ steer, W/S or ↑/↓ pitch, Shift boost, Space brake. */
export class KeyboardProvider implements InputProvider {
  readonly kind = 'keyboard' as const;
  private readonly down = new Set<string>();
  private steer = 0;
  private pitch = 0;
  private last: number | null = null;
  private status: TrackingStatus = 'inactive';
  private readonly listeners = new Set<(s: TrackingStatus) => void>();

  private readonly onKeyDown = (e: Event): void => this.onKey(e as KeyboardEvent, true);
  private readonly onKeyUp = (e: Event): void => this.onKey(e as KeyboardEvent, false);
  private readonly onBlur = (): void => this.down.clear();

  /** `target` is the element/window to listen on; null for tests that call handleKey directly. */
  constructor(private readonly target: (EventTarget & { addEventListener: Window['addEventListener'] }) | null = window) {}

  start(): Promise<void> {
    if (this.status === 'tracking') return Promise.resolve();
    this.target?.addEventListener('keydown', this.onKeyDown);
    this.target?.addEventListener('keyup', this.onKeyUp);
    this.target?.addEventListener('blur', this.onBlur);
    this.last = null;
    this.setStatus('tracking');
    return Promise.resolve();
  }

  stop(): void {
    this.target?.removeEventListener('keydown', this.onKeyDown);
    this.target?.removeEventListener('keyup', this.onKeyUp);
    this.target?.removeEventListener('blur', this.onBlur);
    this.down.clear();
    this.steer = 0;
    this.pitch = 0;
    this.setStatus('inactive');
  }

  handleKey(code: string, pressed: boolean): void {
    if (pressed) this.down.add(code);
    else this.down.delete(code);
  }

  isHandled(code: string): boolean {
    return HANDLED.has(code);
  }

  sample(now: number): ControlState {
    const elapsed = this.last === null ? 0 : Math.max(0, now - this.last);
    this.last = now;
    const maxDelta = elapsed / KEYBOARD.rampMs;
    const held = (codes: string[]): number => (codes.some((c) => this.down.has(c)) ? 1 : 0);
    const steerTarget = held(STEER_RIGHT) - held(STEER_LEFT);
    const pitchTarget = held(PITCH_UP) - held(PITCH_DOWN);
    this.steer = approach(this.steer, steerTarget, maxDelta);
    this.pitch = approach(this.pitch, pitchTarget, maxDelta);
    return clampControl({
      steer: this.steer,
      pitch: this.pitch,
      throttle: 1,
      boost: held(BOOST) === 1,
      brake: this.down.has(BRAKE),
      confidence: 1,
      status: this.status,
      timestamp: now,
      source: 'keyboard',
    });
  }

  onStatusChange(cb: (s: TrackingStatus) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private onKey(e: KeyboardEvent, pressed: boolean): void {
    if (!HANDLED.has(e.code)) return;
    // Space and arrows would otherwise scroll the page or act on a focused button (menus keep their arrow keys).
    const onControl = e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement;
    if ((e.code === BRAKE || ARROWS.has(e.code)) && !onControl) e.preventDefault();
    this.handleKey(e.code, pressed);
  }

  private setStatus(s: TrackingStatus): void {
    if (s === this.status) return;
    this.status = s;
    for (const l of this.listeners) l(s);
  }
}

function approach(current: number, target: number, maxDelta: number): number {
  if (current < target) return Math.min(target, current + maxDelta);
  if (current > target) return Math.max(target, current - maxDelta);
  return current;
}
