import { mulberry32, range } from './prng';
import type { MapStreet } from './yangon-map';

/** Street-life tuning (FR-045, R-22). Distances in metres, speeds in m/s. */
export const TRAFFIC = {
  laneOffset: 2.5,
  minVehicleStreet: 30,
  vehicleSpacing: { major: 60, minor: 120 },
  vehicleSpeed: [8, 14],
  maxVehicles: 30,
  sidewalk: { major: 5.5, minor: 4.5, alley: 1.2 },
  pedestrianSpacing: 50,
  pedestrianSpeed: [1.2, 1.6],
  maxPedestrians: 50,
} as const;

const VEHICLE_COLOURS = [0xf2f2f2, 0xc8ccd2, 0x2b2f36, 0xb3261e, 0x1f4e9c, 0xe8c230, 0x2f7d4a, 0x8a8f96];
const PEDESTRIAN_COLOURS = [0x7a2e3a, 0x2c4f7c, 0x3f6b3a, 0xd9a441, 0x8c5a9e, 0xe6e1d3, 0x4a4a4a, 0xc0603a];

/**
 * One moving scenery agent on a street segment (x0,z0)→(x1,z1).
 * Vehicles (`loop`) drive a closed loop: forward in the right-hand lane at +offset, a U-turn inside the segment end,
 * back in the other lane. Pedestrians walk back and forth on one side at the signed lateral `offset`.
 */
export interface Agent {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  offset: number;
  speed: number;
  phase: number;
  loop: boolean;
  colour: number;
}

export interface AgentPose {
  x: number;
  z: number;
  yaw: number;
}

/** FNV-1a 32-bit hash of a chunk key, the seed of its agents. */
function hashKey(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

const length = (s: MapStreet): number => Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
const pick = <T>(rng: () => number, items: readonly T[]): T => items[Math.floor(rng() * items.length)] as T;

/** Stochastic rounding keeps the expected count proportional to length on short segments. */
const countFor = (rng: () => number, len: number, spacing: number): number => Math.floor(len / spacing + rng());

/** A deterministic, evenly spread subset when a chunk has more candidates than its cap. */
function capped(rng: () => number, agents: Agent[], max: number): Agent[] {
  if (agents.length <= max) return agents;
  for (let i = agents.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [agents[i], agents[j]] = [agents[j] as Agent, agents[i] as Agent];
  }
  return agents.slice(0, max);
}

/** Vehicles and pedestrians of one chunk, deterministic from its key (FR-045, R-22). */
export function chunkAgents(chunk: { key: string; streets: readonly MapStreet[] }): { vehicles: Agent[]; pedestrians: Agent[] } {
  const rng = mulberry32(hashKey(chunk.key));
  const vehicles: Agent[] = [];
  const pedestrians: Agent[] = [];
  for (const s of chunk.streets) {
    const len = length(s);
    if (len <= 0) continue;
    const seg = { x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1 };
    if (s.kind !== 'alley' && len >= TRAFFIC.minVehicleStreet) {
      const r = TRAFFIC.laneOffset;
      const perimeter = 2 * (len - 2 * r) + 2 * Math.PI * r;
      const n = countFor(rng, len, TRAFFIC.vehicleSpacing[s.kind]);
      for (let i = 0; i < n; i++) {
        vehicles.push({ ...seg, offset: r, speed: range(rng, ...TRAFFIC.vehicleSpeed), phase: rng() * perimeter, loop: true, colour: pick(rng, VEHICLE_COLOURS) });
      }
    }
    const side = TRAFFIC.sidewalk[s.kind];
    const n = countFor(rng, len, TRAFFIC.pedestrianSpacing);
    for (let i = 0; i < n; i++) {
      pedestrians.push({ ...seg, offset: rng() < 0.5 ? side : -side, speed: range(rng, ...TRAFFIC.pedestrianSpeed), phase: rng() * 2 * len, loop: false, colour: pick(rng, PEDESTRIAN_COLOURS) });
    }
  }
  return { vehicles: capped(rng, vehicles, TRAFFIC.maxVehicles), pedestrians: capped(rng, pedestrians, TRAFFIC.maxPedestrians) };
}

/** Pose at time t seconds, written into `out` (no allocation). Yaw 0 faces −Z; forward = (−sin yaw, −cos yaw). */
export function agentPoseInto(a: Agent, t: number, out: AgentPose): AgentPose {
  const len = Math.hypot(a.x1 - a.x0, a.z1 - a.z0);
  const dx = (a.x1 - a.x0) / len, dz = (a.z1 - a.z0) / len;
  // Right-hand side of travel direction d (y up, yaw 0 facing −Z): (−dz, dx).
  const rx = -dz, rz = dx;
  let along: number, lateral: number, hd: number, hr: number;
  if (a.loop) {
    const r = a.offset, straight = len - 2 * r, turn = Math.PI * r, period = 2 * (straight + turn);
    let u = (((a.phase + a.speed * t) % period) + period) % period;
    hr = 0;
    if (u < straight) {
      along = r + u;
      lateral = r;
      hd = 1;
    } else if ((u -= straight) < turn) {
      const th = u / r;
      along = len - r + r * Math.sin(th);
      lateral = r * Math.cos(th);
      hd = Math.cos(th);
      hr = -Math.sin(th);
    } else if ((u -= turn) < straight) {
      along = len - r - u;
      lateral = -r;
      hd = -1;
    } else {
      const th = (u - straight) / r;
      along = r - r * Math.sin(th);
      lateral = -r * Math.cos(th);
      hd = -Math.cos(th);
      hr = Math.sin(th);
    }
  } else {
    const period = 2 * len, s = (((a.phase + a.speed * t) % period) + period) % period;
    along = s < len ? s : period - s;
    lateral = a.offset;
    hd = s < len ? 1 : -1;
    hr = 0;
  }
  const hx = dx * hd + rx * hr, hz = dz * hd + rz * hr;
  out.x = a.x0 + dx * along + rx * lateral;
  out.z = a.z0 + dz * along + rz * lateral;
  out.yaw = Math.atan2(-hx, -hz);
  return out;
}

export const agentPose = (a: Agent, t: number): AgentPose => agentPoseInto(a, t, { x: 0, z: 0, yaw: 0 });
