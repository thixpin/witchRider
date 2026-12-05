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

export const RING_RADIUS = 14;
/** Minimum distance from a ring to any obstacle, and from the straight path between rings (FR-029). */
export const RING_MARGIN = 3;
export const PATH_MARGIN = 4;
