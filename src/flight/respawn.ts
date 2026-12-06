import { COLLISION, FLIGHT } from '../config/tuning';
import type { CollisionWorld } from './collision';
import { forward, type FlightState, type RespawnPoint } from './flight-state';

/** Returns the state placed safely at its respawn point (last ring passed, else spawn) (FR-014). */
export function respawn(s: FlightState): FlightState {
  const { position, yaw } = s.respawnPoint;
  const speed = FLIGHT.minSpeed;
  const f = forward(yaw, 0);
  return {
    ...s,
    position: { ...position },
    velocity: { x: f.x * speed, y: 0, z: f.z * speed },
    yaw,
    pitch: 0,
    bank: 0,
    speed,
    recentHits: [],
    invulnerableUntil: s.time + COLLISION.invulnerableS,
  };
}

export function withRespawnPoint(s: FlightState, point: RespawnPoint): FlightState {
  return { ...s, respawnPoint: { position: { ...point.position }, yaw: point.yaw } };
}

/**
 * Applies collisions to the motion from `prev` to `next` (FR-013, FR-014):
 * a hit slows the broom to 40% and pushes it clear; three hits within 3 s, or ending up
 * inside the terrain, respawns it. Hits during post-respawn protection only push clear.
 */
export function resolveMotion(prev: FlightState, next: FlightState, world: CollisionWorld): FlightState {
  const r = world.sweep(prev.position, next.position, FLIGHT.radius);
  if (r.belowTerrain) return respawn(next);
  if (!r.hit || !r.normal) return next;

  const n = r.normal;
  const into = next.velocity.x * n.x + next.velocity.y * n.y + next.velocity.z * n.z;
  const slide = into < 0
    ? { x: next.velocity.x - into * n.x, y: next.velocity.y - into * n.y, z: next.velocity.z - into * n.z }
    : next.velocity;

  if (next.time < next.invulnerableUntil) {
    return { ...next, position: r.position, velocity: slide };
  }

  const recentHits = [...next.recentHits.filter((t) => next.time - t < COLLISION.hitWindowS), next.time];
  if (recentHits.length >= COLLISION.hitsForRespawn) return respawn(next);

  const speed = next.speed * COLLISION.speedFactor;
  const k = next.speed > 0 ? speed / next.speed : 0;
  return {
    ...next,
    position: r.position,
    velocity: { x: slide.x * k, y: slide.y * k, z: slide.z * k },
    speed,
    recentHits,
  };
}

/** True when `next` was placed at its respawn point during this step (the motion was a teleport, not flight). */
export function respawned(prev: FlightState, next: FlightState): boolean {
  return next.invulnerableUntil > prev.invulnerableUntil;
}
