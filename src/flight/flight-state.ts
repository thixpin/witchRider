export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RespawnPoint {
  position: Vec3;
  /** Heading that faces the next ring (radians; 0 = -Z). */
  yaw: number;
}

/** data-model.md FlightState. Angles in radians, distances in metres, time in seconds of sim time. */
export interface FlightState {
  position: Vec3;
  velocity: Vec3;
  /** Heading; 0 faces -Z, positive turns left (counter-clockwise seen from above). */
  yaw: number;
  /** Positive = nose up; within ±35°. */
  pitch: number;
  /** Visual bank; positive = banking right; within ±45°. */
  bank: number;
  /** m/s along the heading. */
  speed: number;
  /** Sim time until which hits are ignored after a respawn. */
  invulnerableUntil: number;
  /** Last ring passed in the current run (any mode), else spawn. */
  respawnPoint: RespawnPoint;
  /** Sim times of collisions in the last 3 s. */
  recentHits: number[];
  /** Elapsed sim time. */
  time: number;
}

export interface FlightInit {
  position: Vec3;
  yaw: number;
  speed?: number;
  pitch?: number;
  respawnPoint?: RespawnPoint;
  time?: number;
  invulnerableUntil?: number;
}

export function forward(yaw: number, pitch: number): Vec3 {
  const c = Math.cos(pitch);
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
}

export function createFlightState(init: FlightInit): FlightState {
  const speed = init.speed ?? 0;
  const pitch = init.pitch ?? 0;
  const f = forward(init.yaw, pitch);
  return {
    position: { ...init.position },
    velocity: { x: f.x * speed, y: f.y * speed, z: f.z * speed },
    yaw: init.yaw,
    pitch,
    bank: 0,
    speed,
    invulnerableUntil: init.invulnerableUntil ?? 0,
    respawnPoint: init.respawnPoint ?? { position: { ...init.position }, yaw: init.yaw },
    recentHits: [],
    time: init.time ?? 0,
  };
}
