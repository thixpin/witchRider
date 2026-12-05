import type { Vec3 } from '../flight/flight-state';

/** What a ghost stores per sample: game-state position and orientation only, never camera data (FR-021). */
export interface GhostPose {
  position: Vec3;
  yaw: number;
  pitch: number;
  bank: number;
}

/**
 * A recorded run: `samples` is a flat list of integers, `GHOST.fields` per sample taken every 1/`rateHz` s of
 * simulation time: x, y, z in centimetres, then yaw, pitch, bank in milliradians.
 */
export interface GhostPath {
  rateHz: number;
  samples: number[];
}

export const GHOST = {
  rateHz: 10,
  fields: 6,
  /** 10 minutes at 10 Hz; longer runs keep their first 10 minutes. */
  maxSamples: 6000,
} as const;

const CM = 100;
const MRAD = 1000;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** `+ 0` turns -0 into 0. */
const int = (v: number, scale: number): number => Math.round(v * scale) + 0;
const wrapAngle = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
const lerpAngle = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;

/** Samples a run at a fixed rate of simulation time; dt comes from the simulation ticks, never the wall clock. */
export class GhostRecorder {
  private readonly samples: number[] = [];
  private last: GhostPose | null = null;
  private time = 0;
  private count = 0;
  truncated = false;

  get started(): boolean {
    return this.last !== null;
  }

  /** The pose at run time 0. */
  start(pose: GhostPose): void {
    this.samples.length = 0;
    this.count = 0;
    this.time = 0;
    this.truncated = false;
    this.last = pose;
    this.push(pose, pose, 0);
  }

  /** Call after each simulation step of `dt` seconds with the pose at the end of the step. */
  tick(dt: number, pose: GhostPose): void {
    const last = this.last;
    if (!last || dt <= 0) return;
    const from = this.time;
    this.time += dt;
    // Each due sample is interpolated to its exact time within this step.
    while (!this.truncated && this.count / GHOST.rateHz <= this.time + 1e-9) this.push(last, pose, (this.count / GHOST.rateHz - from) / dt);
    this.last = pose;
  }

  path(): GhostPath {
    return { rateHz: GHOST.rateHz, samples: [...this.samples] };
  }

  private push(a: GhostPose, b: GhostPose, t: number): void {
    if (this.count >= GHOST.maxSamples) {
      this.truncated = true;
      return;
    }
    const f = Math.min(1, Math.max(0, t));
    this.samples.push(
      int(lerp(a.position.x, b.position.x, f), CM),
      int(lerp(a.position.y, b.position.y, f), CM),
      int(lerp(a.position.z, b.position.z, f), CM),
      int(lerpAngle(a.yaw, b.yaw, f), MRAD),
      int(lerp(a.pitch, b.pitch, f), MRAD),
      int(lerp(a.bank, b.bank, f), MRAD),
    );
    this.count += 1;
  }
}

/** Replays a recorded path: linear between samples, holding the last sample after the end. */
export class GhostPlayback {
  private readonly n: number;

  constructor(private readonly path: GhostPath) {
    this.n = path.samples.length / GHOST.fields;
  }

  /** Seconds from the first to the last sample. */
  get duration(): number {
    return (this.n - 1) / this.path.rateHz;
  }

  /** Pose and approximate speed (m/s) at `t` seconds of run time. */
  at(t: number): GhostPose & { speed: number } {
    const s = Math.max(0, t) * this.path.rateHz;
    const i = Math.min(Math.floor(s), this.n - 1);
    const j = Math.min(i + 1, this.n - 1);
    const f = j === i ? 0 : s - i;
    const v = (k: number, field: number): number => this.path.samples[k * GHOST.fields + field]!;
    const p = (field: number, scale: number): number => lerp(v(i, field), v(j, field), f) / scale;
    const speed = j === i ? 0 : (Math.hypot(v(j, 0) - v(i, 0), v(j, 1) - v(i, 1), v(j, 2) - v(i, 2)) / CM) * this.path.rateHz;
    return {
      position: { x: p(0, CM), y: p(1, CM), z: p(2, CM) },
      yaw: lerpAngle(v(i, 3) / MRAD, v(j, 3) / MRAD, f),
      pitch: p(4, MRAD),
      bank: p(5, MRAD),
      speed,
    };
  }
}

/** A stored path, or null when it is malformed; only the known fields are kept. */
export function validateGhostPath(raw: unknown): GhostPath | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { rateHz, samples } = raw as { rateHz?: unknown; samples?: unknown };
  if (typeof rateHz !== 'number' || !Number.isFinite(rateHz) || rateHz <= 0 || rateHz > 60) return null;
  if (!Array.isArray(samples) || samples.length === 0 || samples.length % GHOST.fields !== 0) return null;
  if (samples.length > GHOST.maxSamples * GHOST.fields || !samples.every((x) => Number.isInteger(x))) return null;
  return { rateHz, samples: samples as number[] };
}
