import { FLIGHT } from '../config/tuning';
import { NO_ACCELERATION, type ControlState } from '../input/control-state';
import { forward, type FlightState } from './flight-state';

export interface StepOptions {
  /** Speed at throttle 1 (from the cruise speed preset). */
  cruiseSpeed: number;
  /** When true, speed may only stay or fall (tracking stale/lost/resumable, FR-003). */
  noAcceleration?: boolean;
}

const approach = (current: number, target: number, maxDelta: number): number =>
  current < target ? Math.min(target, current + maxDelta) : Math.max(target, current - maxDelta);

const clamp = (v: number, lim: number): number => Math.max(-lim, Math.min(lim, v));

/** Tighter turns at low speed, wider at boost speed. */
const turnFactor = (speed: number): number => Math.max(0.6, Math.min(1.3, 1.3 - (0.7 * speed) / FLIGHT.boostSpeed));

/** Pure arcade flight step: returns a new state and never mutates `s`. */
export function step(s: FlightState, c: ControlState, dt: number, opts: StepOptions): FlightState {
  const pitch = clamp(approach(s.pitch, c.pitch * FLIGHT.pitchLimit, FLIGHT.pitchRate * dt), FLIGHT.pitchLimit);
  // Banking follows steering; with no steering it levels out at the same rate (auto-level).
  const bank = clamp(approach(s.bank, c.steer * FLIGHT.bankLimit, FLIGHT.bankRate * dt), FLIGHT.bankLimit);
  const yaw = s.yaw - c.steer * FLIGHT.maxTurnRate * turnFactor(s.speed) * dt;

  // Degraded tracking (stale/lost/resumable/error) may only keep or lose speed, whatever the caller passes (FR-003).
  const noAcceleration = opts.noAcceleration === true || NO_ACCELERATION.has(c.status);
  const target = c.brake
    ? FLIGHT.minSpeed
    : c.boost && !noAcceleration
      ? FLIGHT.boostSpeed
      : Math.max(FLIGHT.minSpeed, opts.cruiseSpeed * c.throttle);
  let speed = s.speed;
  if (speed < target) {
    if (!noAcceleration) speed = Math.min(target, speed + FLIGHT.acceleration * dt);
  } else if (speed > target) {
    const decel = c.brake ? FLIGHT.brakeDeceleration : FLIGHT.acceleration;
    speed = Math.max(target, speed - decel * dt);
  }
  speed = Math.max(0, Math.min(FLIGHT.boostSpeed, speed));
  if (noAcceleration) speed = Math.min(speed, s.speed);

  const f = forward(yaw, pitch);
  const velocity = { x: f.x * speed, y: f.y * speed, z: f.z * speed };
  return {
    ...s,
    position: { x: s.position.x + velocity.x * dt, y: s.position.y + velocity.y * dt, z: s.position.z + velocity.z * dt },
    velocity,
    yaw,
    pitch,
    bank,
    speed,
    recentHits: [...s.recentHits],
    respawnPoint: { position: { ...s.respawnPoint.position }, yaw: s.respawnPoint.yaw },
    time: s.time + dt,
  };
}
