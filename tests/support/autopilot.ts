/**
 * Test autopilot: decides which keys to hold to fly through a ring. Self-contained (no imports or
 * closures) so e2e tests can send its source into the page with `autopilotKeys.toString()`.
 */
export interface AutopilotInput {
  position: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  speed: number;
}

export interface AutopilotTarget {
  center: { x: number; y: number; z: number };
  normal: { x: number; y: number; z: number };
  /** Optional lowest safe altitude on the path just ahead (terrain plus margin); the autopilot climbs below it. */
  floor?: number;
  /** Within this horizontal distance of the ring the floor is ignored and the ring's clearance is trusted (default 120 m). */
  floorRange?: number;
}

export interface AutopilotKeys {
  KeyA: boolean;
  KeyD: boolean;
  KeyW: boolean;
  KeyS: boolean;
  ShiftLeft: boolean;
  Space: boolean;
}

export function autopilotKeys(s: AutopilotInput, t: AutopilotTarget): AutopilotKeys {
  const dx = t.center.x - s.position.x, dy = t.center.y - s.position.y, dz = t.center.z - s.position.z;
  const dist = Math.hypot(dx, dz);
  // Line up behind the ring first so the crossing goes through it along its normal; once past it
  // (a miss), head back out to the approach side.
  const along = dx * t.normal.x + dz * t.normal.z;
  const lead = along <= 5 ? 100 : dist > 60 ? Math.min(50, along * 0.5) : 0;
  const ax = t.center.x - t.normal.x * lead - s.position.x;
  const az = t.center.z - t.normal.z * lead - s.position.z;
  // Yaw 0 faces -Z; positive yaw (and bearing) is to the left.
  const heading = Math.atan2(-ax, -az);
  const bearing = Math.atan2(Math.sin(heading - s.yaw), Math.cos(heading - s.yaw));
  let wantPitch = Math.max(-0.5, Math.min(0.5, Math.atan2(dy, Math.max(dist, 1)) * 1.5));
  // Near the ring trust its clearance; further out keep above the terrain floor.
  const floor = dist > (t.floorRange ?? 120) ? t.floor : undefined;
  if (floor !== undefined && s.position.y < floor) wantPitch = 0.5;
  else if (floor !== undefined && s.position.y < floor + 15) wantPitch = Math.max(wantPitch, 0);
  const dead = 0.04;
  return {
    KeyA: bearing > dead,
    KeyD: bearing < -dead,
    KeyW: wantPitch > s.pitch + 0.03,
    KeyS: wantPitch < s.pitch - 0.03,
    ShiftLeft: Math.abs(bearing) < 0.25 && dist > 120,
    Space: Math.abs(bearing) > 1.2,
  };
}
