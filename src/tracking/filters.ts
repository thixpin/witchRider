/** Rejects single-sample jumps larger than `maxJump`; a change that persists for 3 samples is accepted. */
export class OutlierGate {
  private last: number | null = null;
  private rejected = 0;

  constructor(private readonly maxJump = 0.5) {}

  apply(x: number): number {
    if (this.last === null || Math.abs(x - this.last) <= this.maxJump || ++this.rejected >= 3) {
      this.last = x;
      this.rejected = 0;
    }
    return this.last;
  }

  reset(): void {
    this.last = null;
    this.rejected = 0;
  }
}

const alpha = (cutoff: number, dt: number): number => 1 / (1 + 1 / (2 * Math.PI * cutoff) / dt);

/** One Euro filter (Casiez et al.): time-aware smoothing that lags less when the signal moves fast. */
export class OneEuroFilter {
  private x: number | null = null;
  private dx = 0;
  private t = 0;

  constructor(
    public minCutoff = 1.0,
    public beta = 0.02,
    public dCutoff = 1.0,
  ) {}

  /** `t` in seconds. */
  filter(value: number, t: number): number {
    if (this.x === null) {
      this.x = value;
      this.dx = 0;
      this.t = t;
      return value;
    }
    const dt = t > this.t ? t - this.t : 1 / 30;
    this.t = t;
    const rawDx = (value - this.x) / dt;
    this.dx += alpha(this.dCutoff, dt) * (rawDx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(cutoff, dt) * (value - this.x);
    return this.x;
  }

  reset(): void {
    this.x = null;
    this.dx = 0;
  }
}

/** Smoothing setting 0..1 → One Euro min cutoff in Hz (0.5 → 1.0 Hz; more smoothing = lower cutoff). */
export function minCutoffFor(smoothing: number): number {
  return 2 ** ((0.5 - smoothing) * 2);
}

/** Dead zone with hysteresis: activates above size + h, deactivates below size − h; output rescaled to reach ±1. */
export class DeadZone {
  private active = false;

  constructor(
    public size = 0.08,
    public hysteresis = 0.02,
  ) {}

  apply(x: number): number {
    const mag = Math.abs(x);
    const off = Math.max(0, this.size - this.hysteresis);
    if (this.active ? mag < off : mag <= this.size + this.hysteresis) {
      this.active = false;
      return 0;
    }
    this.active = true;
    return (Math.sign(x) * (mag - off)) / (1 - off);
  }

  reset(): void {
    this.active = false;
  }
}

export interface AxisFilterOptions {
  deadZone: number;
  smoothing: number;
  sensitivity: number;
}

/** Per-axis pipeline (FR-010): outlier rejection → One Euro → dead zone → sensitivity → clamp to [-1, 1]. */
export class AxisFilter {
  private readonly gate = new OutlierGate(0.5);
  private readonly euro = new OneEuroFilter();
  private readonly dead = new DeadZone();
  private sensitivity = 1;

  constructor(opts: AxisFilterOptions) {
    this.configure(opts);
  }

  configure(opts: AxisFilterOptions): void {
    this.euro.minCutoff = minCutoffFor(opts.smoothing);
    this.dead.size = opts.deadZone;
    this.sensitivity = opts.sensitivity;
  }

  /** `t` in seconds. */
  update(raw: number, t: number): { raw: number; filtered: number } {
    const smoothed = this.euro.filter(this.gate.apply(raw), t);
    const shaped = this.dead.apply(smoothed) * this.sensitivity;
    return { raw, filtered: Math.max(-1, Math.min(1, shaped)) };
  }

  reset(): void {
    this.gate.reset();
    this.euro.reset();
    this.dead.reset();
  }
}
