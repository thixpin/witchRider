/** Fixed-timestep accumulator (FR-013). Pure: no timers, so it is unit-testable. */
export class FixedStepper {
  private acc = 0;

  constructor(
    readonly dt: number,
    readonly maxSteps: number,
  ) {}

  /** Adds frame time and returns how many fixed steps to run plus the render interpolation alpha. */
  advance(frameDt: number): { steps: number; alpha: number } {
    const safe = Number.isFinite(frameDt) && frameDt > 0 ? frameDt : 0;
    this.acc += safe;
    let steps = Math.floor(this.acc / this.dt);
    if (steps > this.maxSteps) {
      steps = this.maxSteps;
      this.acc = 0;
    } else {
      this.acc -= steps * this.dt;
    }
    return { steps, alpha: Math.min(1, Math.max(0, this.acc / this.dt)) };
  }

  reset(): void {
    this.acc = 0;
  }
}

/** Drives a FixedStepper from requestAnimationFrame. */
export class GameLoop {
  private raf = 0;
  private last = 0;
  private readonly stepper: FixedStepper;

  constructor(
    dt: number,
    maxSteps: number,
    private readonly step: (dt: number) => void,
    private readonly render: (alpha: number, frameDt: number) => void,
  ) {
    this.stepper = new FixedStepper(dt, maxSteps);
  }

  start(): void {
    if (this.raf) return;
    this.last = performance.now();
    this.stepper.reset();
    const frame = (now: number): void => {
      const frameDt = Math.min(0.25, (now - this.last) / 1000);
      this.last = now;
      const { steps, alpha } = this.stepper.advance(frameDt);
      for (let i = 0; i < steps; i++) this.step(this.stepper.dt);
      this.render(alpha, frameDt);
      this.raf = requestAnimationFrame(frame);
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}
