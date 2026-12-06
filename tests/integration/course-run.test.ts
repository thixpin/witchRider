import { describe, expect, it } from 'vitest';
import { FLIGHT, SIM, WORLD } from '../../src/config/tuning';
import { applyBounds } from '../../src/flight/bounds';
import { CollisionWorld } from '../../src/flight/collision';
import { createFlightState, type Vec3 } from '../../src/flight/flight-state';
import { resolveMotion, respawned, withRespawnPoint } from '../../src/flight/respawn';
import { step } from '../../src/flight/step';
import { RaceMode } from '../../src/gameplay/race-mode';
import { KeyboardProvider } from '../../src/input/keyboard-provider';
import { generateWorldLayout } from '../../src/world/world';
import { chunkColliders } from '../../src/world/yangon-map';
import { loadMap } from '../support/yangon';
import { autopilotKeys, type AutopilotKeys } from '../support/autopilot';

/** Highest ground over the next 150 m towards the target, plus a 25 m margin. */
function floorAhead(world: CollisionWorld, from: Vec3, to: Vec3): number {
  const dx = to.x - from.x, dz = to.z - from.z;
  const len = Math.hypot(dx, dz) || 1;
  let ground = world.groundHeight(from.x, from.z);
  for (let d = 25; d <= Math.min(150, len); d += 25) ground = Math.max(ground, world.groundHeight(from.x + (dx / len) * d, from.z + (dz / len) * d));
  return ground + 25;
}

describe('seeded course run (SC-001)', () => {
  it('a keyboard autopilot completes the course, every ring counted once and in order', () => {
    const { manifest, chunks } = loadMap();
    const layout = generateWorldLayout(WORLD.seed, manifest);
    const { rings, spawn } = layout.course;
    const world = new CollisionWorld([...layout.colliders, ...chunks.flatMap((c) => chunkColliders(c, manifest.groundY))]);
    const keyboard = new KeyboardProvider(null);
    void keyboard.start();
    const race = new RaceMode('race', rings);
    let s = createFlightState({ position: spawn.position, yaw: spawn.yaw, speed: FLIGHT.cruiseSpeeds.normal, respawnPoint: spawn });
    const passed: number[] = [];
    let now = 0;
    const dtMs = SIM.dt * 1000;

    for (let i = 0; i < 60 * 60 * 10 && race.state.phase !== 'finished'; i++) {
      now += dtMs;
      race.tick(dtMs);
      if (race.state.phase !== 'running') continue;
      const ring = race.target!;
      const keys = autopilotKeys(s, { ...ring, floor: floorAhead(world, s.position, ring.center) });
      for (const code of Object.keys(keys) as (keyof AutopilotKeys)[]) keyboard.handleKey(code, keys[code]);
      const control = keyboard.sample(now);
      const prev = s;
      const moved = step(s, control, SIM.dt, { cruiseSpeed: FLIGHT.cruiseSpeeds.normal });
      s = applyBounds(resolveMotion(s, moved, world), SIM.dt).state;
      const e = race.update(prev.position, s.position, respawned(prev, s));
      if (e.passed !== undefined) passed.push(e.passed);
      if (e.respawnPoint) s = withRespawnPoint(s, e.respawnPoint);
    }

    expect(race.state.phase).toBe('finished');
    expect(passed).toEqual(rings.map((r) => r.index));
    expect(race.state.elapsedMs).toBeGreaterThan(0);
  });
});
