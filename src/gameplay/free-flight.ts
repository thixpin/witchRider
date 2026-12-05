import type { Vec3 } from '../flight/flight-state';
import type { Ring } from '../world/course';

export interface RingGuidance {
  /** 1-based number of the next ring. */
  number: number;
  total: number;
  distance: number;
  /** Bearing of the ring relative to the heading, radians; positive = to the left. */
  bearing: number;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Distance from point c to the segment a→b. */
function segmentDistance(a: Vec3, b: Vec3, c: Vec3): number {
  const ab = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const len2 = ab.x * ab.x + ab.y * ab.y + ab.z * ab.z;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((c.x - a.x) * ab.x + (c.y - a.y) * ab.y + (c.z - a.z) * ab.z) / len2));
  return Math.hypot(a.x + ab.x * t - c.x, a.y + ab.y * t - c.y, a.z + ab.z * t - c.z);
}

/**
 * Free Flight (US4): no timer and no failure; the rings are an optional guided route. Flying through
 * the next ring advances the guide. Race rules (plane crossing, missed rings) live in race mode.
 */
export class FreeFlight {
  next: number | null;

  constructor(private readonly rings: readonly Ring[]) {
    this.next = rings.length ? 0 : null;
  }

  /** Call once per simulation step; returns true when the next ring was flown through. */
  update(prev: Vec3, pos: Vec3): boolean {
    if (this.next === null) return false;
    const ring = this.rings[this.next];
    if (!ring || segmentDistance(prev, pos, ring.center) > ring.radius) return false;
    this.next = this.next + 1 < this.rings.length ? this.next + 1 : null;
    return true;
  }

  guidance(pos: Vec3, yaw: number): RingGuidance | null {
    return this.next === null ? null : ringGuidance(this.rings, this.next, pos, yaw);
  }
}

/** Direction and distance from `pos` to ring `index` (Free Flight hint and race HUD, FR-016). */
export function ringGuidance(rings: readonly Ring[], index: number, pos: Vec3, yaw: number): RingGuidance | null {
  const ring = rings[index];
  if (!ring) return null;
  const dx = ring.center.x - pos.x, dz = ring.center.z - pos.z;
  // Same convention as flight yaw: 0 faces -Z, positive turns left.
  const target = Math.atan2(-dx, -dz);
  return { number: index + 1, total: rings.length, distance: Math.hypot(dx, ring.center.y - pos.y, dz), bearing: wrap(target - yaw) };
}

const ARROWS = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'];

export function bearingArrow(bearing: number): string {
  return ARROWS[(((Math.round(bearing / (Math.PI / 4)) % 8) + 8) % 8)]!;
}
