import type { Vec3 } from '../flight/flight-state';
import type { Ring } from '../world/course';
import { mulberry32 } from '../world/prng';
import { COUNTDOWN_MS } from './race-state';

/** FR-036 / R-18 tuning. */
export const HUNT = {
  durationMs: 180_000,
  ringPoints: 100,
  narrowPoints: 250,
  gemPoints: 500,
  narrowWidth: 22,
  minAhead: 120,
  maxAhead: 450,
  maxAngleDeg: 70,
  replaceBehind: 600,
  ringBottom: 4,
} as const;

/** Spots closer than this to the active ring are never used for a new ring. */
const MIN_SPACING = 30;
const COS_MAX_ANGLE = Math.cos((HUNT.maxAngleDeg * Math.PI) / 180);

/** World metres; (dx, dz) unit direction along the street; r = ring radius; width = clear width across the street. */
export interface RingSpot {
  x: number;
  z: number;
  dx: number;
  dz: number;
  r: number;
  width: number;
}

export interface HuntRing extends Ring {
  narrow: boolean;
  points: number;
}

export type HuntPhase = 'countdown' | 'running' | 'paused' | 'finished';

export interface HuntEvent {
  passed?: HuntRing;
  spawned?: HuntRing;
  replaced?: boolean;
  finished?: boolean;
}

interface Point {
  x: number;
  z: number;
}

/** Signed distance of prev and pos to the ring plane have opposite signs and the crossing lies within the radius. */
function passes(prev: Vec3, pos: Vec3, ring: Ring): boolean {
  const { center: c, normal: n } = ring;
  const d0 = (prev.x - c.x) * n.x + (prev.y - c.y) * n.y + (prev.z - c.z) * n.z;
  const d1 = (pos.x - c.x) * n.x + (pos.y - c.y) * n.y + (pos.z - c.z) * n.z;
  if (d0 === d1 || (d0 < 0 && d1 < 0) || (d0 > 0 && d1 > 0)) return false;
  const t = d0 / (d0 - d1);
  const hx = prev.x + (pos.x - prev.x) * t - c.x;
  const hy = prev.y + (pos.y - prev.y) * t - c.y;
  const hz = prev.z + (pos.z - prev.z) * t - c.z;
  return Math.hypot(hx, hy, hz) <= ring.radius;
}

/** FR-036 Ring Hunt: a 3-minute score attack through seeded street rings, one active with the next previewed. */
export class RingHunt {
  phase: HuntPhase = 'countdown';
  remainingMs: number = HUNT.durationMs;
  countdownMs = COUNTDOWN_MS;
  score = 0;
  ringsPassed = 0;
  narrowPassed = 0;
  gems = 0;
  active: HuntRing | null = null;
  next: HuntRing | null = null;

  private rng: () => number;
  private index = 0;

  constructor(
    private readonly seed: number,
    private readonly spots: () => readonly RingSpot[],
    private readonly groundY: number,
  ) {
    this.rng = mulberry32(seed);
  }

  start(pos: Vec3, yaw: number): void {
    this.phase = 'countdown';
    this.remainingMs = HUNT.durationMs;
    this.countdownMs = COUNTDOWN_MS;
    this.score = 0;
    this.ringsPassed = 0;
    this.narrowPassed = 0;
    this.gems = 0;
    this.rng = mulberry32(this.seed);
    this.index = 0;
    this.active = null;
    this.next = null;
    this.respawn(pos, { x: -Math.sin(yaw), z: -Math.cos(yaw) });
  }

  tick(dtMs: number): HuntEvent {
    if (this.phase === 'countdown') {
      this.countdownMs -= dtMs;
      if (this.countdownMs > 0) return {};
      // The 3:00 starts exactly when the countdown ends.
      this.remainingMs += this.countdownMs;
      this.countdownMs = 0;
      this.phase = 'running';
    } else if (this.phase === 'running') {
      this.remainingMs -= dtMs;
    } else {
      return {};
    }
    if (this.remainingMs > 0) return {};
    this.remainingMs = 0;
    this.phase = 'finished';
    return { finished: true };
  }

  pause(): void {
    if (this.phase === 'running') this.phase = 'paused';
  }

  resume(): void {
    if (this.phase === 'paused') this.phase = 'running';
  }

  update(prev: Vec3, pos: Vec3): HuntEvent {
    const ring = this.active;
    if (this.phase !== 'running') return {};
    if (!ring) {
      // No spots were loaded when the hunt started (cold cache): keep trying as chunks arrive.
      this.respawn(pos, { x: pos.x - prev.x, z: pos.z - prev.z });
      return this.active ? { spawned: this.active } : {};
    }

    if (passes(prev, pos, ring)) {
      this.score += ring.points;
      this.ringsPassed += 1;
      if (ring.narrow) this.narrowPassed += 1;
      this.active = this.next;
      this.next = this.active ? this.spawn(this.active.center, dir(ring.center, this.active.center), this.active) : null;
      return this.next ? { passed: ring, spawned: this.next } : { passed: ring };
    }

    const awayX = pos.x - ring.center.x;
    const awayZ = pos.z - ring.center.z;
    const moving = { x: pos.x - prev.x, z: pos.z - prev.z };
    if (Math.hypot(awayX, awayZ) > HUNT.replaceBehind && awayX * moving.x + awayZ * moving.z > 0) {
      this.respawn(pos, moving, ring);
      return this.active ? { replaced: true, spawned: this.active } : { replaced: true };
    }
    return {};
  }

  addGem(): void {
    if (this.phase !== 'running') return;
    this.score += HUNT.gemPoints;
    this.gems += 1;
  }

  /** New active ring ahead of the broom along `heading`, then a new next ring after it. */
  private respawn(from: Point, heading: Point, avoid: HuntRing | null = null): void {
    this.active = this.spawn(from, heading, avoid);
    this.next = this.active ? this.spawn(this.active.center, dir(from, this.active.center), this.active) : null;
  }

  private spawn(ref: Point, heading: Point, avoid: HuntRing | null): HuntRing | null {
    const all = this.spots();
    const usable = avoid ? all.filter((s) => Math.hypot(s.x - avoid.center.x, s.z - avoid.center.z) > MIN_SPACING) : all;
    const pool = usable.length > 0 ? usable : all;
    if (pool.length === 0) return null;

    const h = norm(heading);
    const rel = pool.map((s) => {
      const dx = s.x - ref.x;
      const dz = s.z - ref.z;
      return { s, d: Math.hypot(dx, dz), along: dx * h.x + dz * h.z };
    });
    const candidates = rel.filter((c) => c.d >= HUNT.minAhead && c.d <= HUNT.maxAhead && c.along >= c.d * COS_MAX_ANGLE);
    const nearest = (list: typeof rel) => list.reduce<(typeof rel)[number] | undefined>((a, b) => (a && a.d <= b.d ? a : b), undefined);
    const pick =
      candidates.length > 0
        ? candidates[Math.min(candidates.length - 1, Math.floor(this.rng() * candidates.length))]!
        : (nearest(rel.filter((c) => c.along > 0)) ?? nearest(rel)!);
    return this.ring(pick.s, ref);
  }

  private ring(s: RingSpot, ref: Point): HuntRing {
    // The normal points away from the reference point, so it reads as "fly forward through it".
    const sign = (s.x - ref.x) * s.dx + (s.z - ref.z) * s.dz < 0 ? -1 : 1;
    const narrow = s.width <= HUNT.narrowWidth;
    return {
      index: this.index++,
      center: { x: s.x, y: this.groundY + HUNT.ringBottom + s.r, z: s.z },
      normal: { x: s.dx * sign || 0, y: 0, z: s.dz * sign || 0 },
      radius: s.r,
      narrow,
      points: narrow ? HUNT.narrowPoints : HUNT.ringPoints,
    };
  }
}

function norm(p: Point): Point {
  const l = Math.hypot(p.x, p.z);
  return l > 0 ? { x: p.x / l, z: p.z / l } : { x: 0, z: -1 };
}

const dir = (a: Point, b: Point): Point => norm({ x: b.x - a.x, z: b.z - a.z });
