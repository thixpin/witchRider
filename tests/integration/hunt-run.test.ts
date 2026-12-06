import { describe, expect, it } from 'vitest';
import { FLIGHT, SIM, WORLD } from '../../src/config/tuning';
import { applyBounds } from '../../src/flight/bounds';
import { CollisionWorld } from '../../src/flight/collision';
import { createFlightState } from '../../src/flight/flight-state';
import { resolveMotion } from '../../src/flight/respawn';
import { step } from '../../src/flight/step';
import { Gems } from '../../src/gameplay/gems';
import { HUNT, RingHunt, type HuntRing } from '../../src/gameplay/ring-hunt';
import { KeyboardProvider } from '../../src/input/keyboard-provider';
import { canAdvance, keyAt, requiredKeys, type ChunkGrid } from '../../src/world/map-streamer';
import { generateWorldLayout } from '../../src/world/world';
import { chunkColliders } from '../../src/world/yangon-map';
import { autopilotKeys, type AutopilotKeys } from '../support/autopilot';
import { loadMap } from '../support/yangon';

describe('Ring Hunt run (FR-036, FR-038, SC-012)', () => {
  it('a keyboard autopilot scores rings for 3 minutes using only chunks around the broom; passed rings vanish at once', { timeout: 120_000 }, () => {
    const { manifest, chunks } = loadMap();
    const layout = generateWorldLayout(WORLD.seed, manifest);
    const byKey = new Map(chunks.map((c) => [c.key, c]));
    const grid: ChunkGrid = { chunkSize: manifest.chunkSize, keys: new Set(byKey.keys()) };
    const world = new CollisionWorld(layout.colliders);
    // Streaming as in the game: the 3 × 3 chunks around the broom are loaded before each step (hold rule).
    const ready = new Set<string>();
    const ensure = (x: number, z: number): void => {
      for (const key of requiredKeys(grid, { x, z })) {
        if (ready.has(key)) continue;
        world.add(`chunk:${key}`, chunkColliders(byKey.get(key)!, manifest.groundY));
        ready.add(key);
      }
    };
    /** Highest roof (plus 8 m) along the way to the ring's approach point, so the test pilot flies over blocks, then drops into the street. */
    const roofsAhead = (p: { x: number; z: number }, ring: HuntRing): number => {
      const ax = ring.center.x - ring.normal.x * 60, az = ring.center.z - ring.normal.z * 60;
      const len = Math.hypot(ax - p.x, az - p.z);
      let top = manifest.groundY;
      for (let d = 0; d <= Math.min(len, 200); d += 8) {
        const x = p.x + ((ax - p.x) / (len || 1)) * d, z = p.z + ((az - p.z) / (len || 1)) * d;
        const hit = world.sweep({ x, y: 300, z }, { x, y: manifest.groundY, z }, 6);
        top = Math.max(top, hit.position.y);
      }
      return top + 8;
    };
    const spawn = layout.course.spawn;
    ensure(spawn.position.x, spawn.position.z);
    const hunt = new RingHunt(WORLD.seed, () => [...ready].flatMap((k) => byKey.get(k)!.rings), manifest.groundY);
    const gems = new Gems([]);
    hunt.start(spawn.position, spawn.yaw);
    const keyboard = new KeyboardProvider(null);
    void keyboard.start();
    let s = createFlightState({ position: spawn.position, yaw: spawn.yaw, speed: FLIGHT.cruiseSpeeds.normal, respawnPoint: spawn });
    const dtMs = SIM.dt * 1000;
    let now = 0;
    const passed: HuntRing[] = [];
    let finished = false;
    for (let i = 0; i < 60 * 60 * 4 && !finished; i++) {
      now += dtMs;
      ensure(s.position.x, s.position.z);
      expect(canAdvance(grid, ready, s.position)).toBe(true);
      finished = hunt.tick(dtMs).finished === true;
      if (hunt.phase !== 'running') continue;
      const ring = hunt.active!;
      const keys = autopilotKeys(s, { center: ring.center, normal: ring.normal, floor: roofsAhead(s.position, ring), floorRange: 60 });
      for (const code of Object.keys(keys) as (keyof AutopilotKeys)[]) keyboard.handleKey(code, keys[code]);
      const prev = s;
      const moved = step(s, keyboard.sample(now), SIM.dt, { cruiseSpeed: FLIGHT.cruiseSpeeds.normal });
      s = applyBounds(resolveMotion(s, moved, world), SIM.dt).state;
      const e = hunt.update(prev.position, s.position);
      if (e.passed) {
        passed.push(e.passed);
        // The passed ring is gone: neither active nor next.
        expect([hunt.active?.index, hunt.next?.index]).not.toContain(e.passed.index);
      }
      gems.setAvailable([...ready].flatMap((k) => byKey.get(k)!.gems));
      gems.update(prev.position, s.position).forEach(() => hunt.addGem());
    }
    expect(hunt.phase).toBe('finished');
    expect(passed.length).toBeGreaterThanOrEqual(5);
    expect(hunt.score).toBe(passed.reduce((a, r) => a + r.points, 0) + hunt.gems * HUNT.gemPoints);
    expect(new Set(passed.map((r) => r.index)).size).toBe(passed.length);
    // Rings came from chunks around the broom only.
    for (const r of passed) expect(ready.has(keyAt(r.center.x, r.center.z, manifest.chunkSize))).toBe(true);
  });
});
