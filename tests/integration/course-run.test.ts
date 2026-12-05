import { describe, expect, it } from 'vitest';
import { SIM, WORLD } from '../../src/config/tuning';
import { applyBounds } from '../../src/flight/bounds';
import { CollisionWorld } from '../../src/flight/collision';
import { createFlightState } from '../../src/flight/flight-state';
import { resolveMotion, respawned, withRespawnPoint } from '../../src/flight/respawn';
import { step } from '../../src/flight/step';
import { RaceMode } from '../../src/gameplay/race-mode';
import { KeyboardProvider } from '../../src/input/keyboard-provider';
import { generateWorldLayout } from '../../src/world/world';
import { autopilotKeys, type AutopilotKeys } from '../support/autopilot';

describe('seeded course run (SC-001)', () => {
  it('a keyboard autopilot completes the course, every ring counted once and in order', () => {
    const layout = generateWorldLayout(WORLD.seed);
    const { rings, spawn } = layout.course;
    const world = new CollisionWorld(layout.colliders);
    const keyboard = new KeyboardProvider(null);
    void keyboard.start();
    const race = new RaceMode('race', rings);
    let s = createFlightState({ position: spawn.position, yaw: spawn.yaw, speed: 32, respawnPoint: spawn });
    const passed: number[] = [];
    let now = 0;
    const dtMs = SIM.dt * 1000;

    for (let i = 0; i < 60 * 60 * 10 && race.state.phase !== 'finished'; i++) {
      now += dtMs;
      race.tick(dtMs);
      if (race.state.phase !== 'running') continue;
      const ring = race.target!;
      const keys = autopilotKeys(s, ring);
      for (const code of Object.keys(keys) as (keyof AutopilotKeys)[]) keyboard.handleKey(code, keys[code]);
      const control = keyboard.sample(now);
      const prev = s;
      const moved = step(s, control, SIM.dt, { cruiseSpeed: 32 });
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
