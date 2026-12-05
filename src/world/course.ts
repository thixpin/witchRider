import type { CollisionWorld } from '../flight/collision';
import type { RespawnPoint, Vec3 } from '../flight/flight-state';

export interface Ring {
  index: number;
  center: Vec3;
  /** Unit vector: the direction a valid crossing travels. */
  normal: Vec3;
  radius: number;
}

export interface Course {
  id: string;
  seed: number;
  rings: Ring[];
  spawn: RespawnPoint;
}

export interface Waypoint {
  x: number;
  z: number;
  /** Gap between the ring's lowest point and the highest ground near it. */
  clearance: number;
}

export const RING_RADIUS = 14;
/** Minimum distance from a ring to any obstacle, and from the straight path between rings (FR-029). */
export const RING_MARGIN = 3;
export const PATH_MARGIN = 4;

/** Search order around a waypoint: the waypoint itself, then 10 m rings outwards to 80 m, 8 directions each. */
const OFFSETS: [number, number][] = [[0, 0]];
for (let d = 10; d <= 80; d += 10) for (let a = 0; a < 8; a++) OFFSETS.push([Math.cos((a * Math.PI) / 4) * d, Math.sin((a * Math.PI) / 4) * d]);

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};

/**
 * Ordered rings through the given waypoints, placed low (FR-029): for each waypoint the lowest candidate
 * (ring bottom `clearance` above the highest nearby ground, then raised in 5 m steps), searched up to 80 m
 * sideways, that keeps RING_MARGIN from every obstacle and a straight path from the previous ring with
 * PATH_MARGIN clearance. Normals point to the next ring.
 */
export function generateCourse(seed: number, spawnAt: { x: number; z: number; clearance: number }, waypoints: Waypoint[], world: CollisionWorld): Course {
  const groundMax = (x: number, z: number, r: number): number => {
    let h = world.groundHeight(x, z);
    for (let a = 0; a < 8; a++) h = Math.max(h, world.groundHeight(x + Math.cos(a) * r, z + Math.sin(a) * r));
    return h;
  };
  const position = { x: spawnAt.x, y: world.groundHeight(spawnAt.x, spawnAt.z) + spawnAt.clearance, z: spawnAt.z };
  const centers: Vec3[] = [];
  let prev: Vec3 = position;
  for (const w of waypoints) {
    const c = placeRing(w, prev, world, groundMax);
    centers.push(c);
    prev = c;
  }
  const rings = centers.map((center, index) => {
    const next = centers[index + 1];
    const prev = centers[index - 1];
    const normal = unit(next ? sub(next, center) : prev ? sub(center, prev) : { x: 0, y: 0, z: -1 });
    return { index, center, normal, radius: RING_RADIUS };
  });
  const first = centers[0] ?? { x: position.x, z: position.z - 1 };
  // Yaw 0 faces -Z; positive yaw turns left (towards -X).
  const yaw = Math.atan2(-(first.x - position.x), -(first.z - position.z));
  return { id: `course-${seed}`, seed, rings, spawn: { position, yaw } };
}

function placeRing(w: Waypoint, prev: Vec3, world: CollisionWorld, groundMax: (x: number, z: number, r: number) => number): Vec3 {
  const bases = OFFSETS.map(([ox, oz]) => {
    const x = w.x + ox, z = w.z + oz;
    return { x, z, y: groundMax(x, z, RING_RADIUS + 10) + RING_RADIUS + w.clearance };
  });
  for (let raise = 0; raise <= 300; raise += 5) {
    for (const b of bases) {
      const c = { x: b.x, y: b.y + raise, z: b.z };
      if (world.sweep(c, c, RING_RADIUS + RING_MARGIN).hit) continue;
      if (world.sweep(prev, c, PATH_MARGIN).hit) continue;
      return c;
    }
  }
  const b = bases[0]!;
  return { x: b.x, y: b.y + 300, z: b.z };
}
