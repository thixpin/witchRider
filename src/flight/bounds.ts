import { FLIGHT, WORLD } from '../config/tuning';
import type { FlightState } from './flight-state';

const CEILING_WARNING = 50;

/** Shortest signed angle from a to b. */
const angleDiff = (a: number, b: number): number => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/**
 * Keeps the broom inside the 4000 m square and the 5–600 m altitude band (FR-001).
 * Near an edge it warns and turns the heading back towards the centre; the hard limit clamps position.
 */
export function applyBounds(s: FlightState, dt: number): { state: FlightState; warning: boolean } {
  const { x, y, z } = s.position;
  const edgeDistance = WORLD.half - Math.max(Math.abs(x), Math.abs(z));
  let yaw = s.yaw;
  let pitch = s.pitch;
  let warning = false;

  if (edgeDistance < WORLD.edgeWarning) {
    warning = true;
    const towardCentre = Math.atan2(x, z);
    const outward = Math.cos(angleDiff(yaw, towardCentre)) < 0.7;
    if (outward) {
      const strength = Math.max(0.3, Math.min(1, 1 - edgeDistance / WORLD.edgeWarning));
      const diff = angleDiff(yaw, towardCentre);
      const maxTurn = WORLD.turnBackRate * strength * dt;
      yaw += Math.max(-maxTurn, Math.min(maxTurn, diff === Math.PI || diff === -Math.PI ? maxTurn : diff));
    }
  }

  if (y > WORLD.maxAltitude - CEILING_WARNING) {
    warning = true;
    if (pitch > 0) pitch = Math.max(0, pitch - FLIGHT.pitchRate * dt);
  }

  const position = {
    x: Math.max(-WORLD.half, Math.min(WORLD.half, x)),
    y: Math.max(WORLD.minAltitude, Math.min(WORLD.maxAltitude, y)),
    z: Math.max(-WORLD.half, Math.min(WORLD.half, z)),
  };
  if (position.x === x && position.y === y && position.z === z && yaw === s.yaw && pitch === s.pitch) {
    return { state: s, warning };
  }
  return { state: { ...s, position, yaw, pitch }, warning };
}
