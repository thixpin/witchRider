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
  /** Height above the highest ground near the ring. */
  clearance: number;
}

export const RING_RADIUS = 14;

const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
};

/**
 * Ordered rings through the given waypoints. Each ring sits `clearance` above the highest ground
 * around it and is raised in 5 m steps until it is clear of every collider. Normals point to the next ring.
 */
export function generateCourse(seed: number, spawnAt: { x: number; z: number; clearance: number }, waypoints: Waypoint[], world: CollisionWorld): Course {
  const groundMax = (x: number, z: number, r: number): number => {
    let h = world.groundHeight(x, z);
    for (let a = 0; a < 8; a++) h = Math.max(h, world.groundHeight(x + Math.cos(a) * r, z + Math.sin(a) * r));
    return h;
  };
  const centers = waypoints.map((w) => {
    const c = { x: w.x, y: groundMax(w.x, w.z, RING_RADIUS + 10) + w.clearance, z: w.z };
    for (let i = 0; i < 60 && world.sweep(c, c, RING_RADIUS + 2).hit; i++) c.y += 5;
    return c;
  });
  const rings = centers.map((center, index) => {
    const next = centers[index + 1];
    const prev = centers[index - 1];
    const normal = unit(next ? sub(next, center) : prev ? sub(center, prev) : { x: 0, y: 0, z: -1 });
    return { index, center, normal, radius: RING_RADIUS };
  });
  const position = { x: spawnAt.x, y: world.groundHeight(spawnAt.x, spawnAt.z) + spawnAt.clearance, z: spawnAt.z };
  const first = centers[0] ?? { x: position.x, z: position.z - 1 };
  // Yaw 0 faces -Z; positive yaw turns left (towards -X).
  const yaw = Math.atan2(-(first.x - position.x), -(first.z - position.z));
  return { id: `course-${seed}`, seed, rings, spawn: { position, yaw } };
}
