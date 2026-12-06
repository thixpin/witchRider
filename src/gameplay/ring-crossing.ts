import type { Vec3 } from '../flight/flight-state';
import type { Ring } from '../world/course';

export type CrossingResult = { kind: 'passed'; ring: number } | { kind: 'missed'; ring: number } | null;

/** Crossing a ring's plane within this many radii, but outside the ring, is a near miss. */
export const NEAR_MISS_RADII = 4;

const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });

/** Distance from the ring centre where `prev → pos` crosses its plane in the normal direction, else null. */
function planeCrossing(prev: Vec3, pos: Vec3, ring: Ring): number | null {
  const d0 = dot(sub(prev, ring.center), ring.normal);
  const d1 = dot(sub(pos, ring.center), ring.normal);
  if (!(d0 < 0 && d1 >= 0)) return null;
  const t = d0 / (d0 - d1);
  const hit = { x: prev.x + (pos.x - prev.x) * t, y: prev.y + (pos.y - prev.y) * t, z: prev.z + (pos.z - prev.z) * t };
  return Math.hypot(hit.x - ring.center.x, hit.y - ring.center.y, hit.z - ring.center.z);
}

/**
 * Ordered ring rule (FR-005): only the next ring can be passed, through its radius and along its normal.
 * Crossing its plane just outside, or flying through a later ring first, is a miss of the next ring.
 */
export function detectCrossing(prev: Vec3, pos: Vec3, rings: readonly Ring[], next: number): CrossingResult {
  const ring = rings[next];
  if (!ring) return null;
  const d = planeCrossing(prev, pos, ring);
  if (d !== null && d <= ring.radius) return { kind: 'passed', ring: next };
  if (d !== null && d <= ring.radius * NEAR_MISS_RADII) return { kind: 'missed', ring: next };
  for (let j = next + 1; j < rings.length; j++) {
    const later = rings[j]!;
    const dl = planeCrossing(prev, pos, later);
    if (dl !== null && dl <= later.radius) return { kind: 'missed', ring: next };
  }
  return null;
}
