import { describe, expect, it } from 'vitest';
import { COLLISION, FLIGHT, SIM } from '../../src/config/tuning';
import { CollisionWorld, type Collider } from '../../src/flight/collision';
import { createFlightState, type FlightState } from '../../src/flight/flight-state';
import { resolveMotion } from '../../src/flight/respawn';

// A 1 m thick wall across the -Z path.
const wall: Collider = { kind: 'box', min: { x: -50, y: 0, z: -0.5 }, max: { x: 50, y: 100, z: 0.5 } };
const ground: Collider = { kind: 'heightfield', heightAt: () => 0 };

const at = (z: number, extra: Partial<FlightState> = {}): FlightState =>
  createFlightState({ position: { x: 0, y: 50, z }, yaw: 0, speed: FLIGHT.boostSpeed, ...extra });

describe('swept-sphere collision', () => {
  it('does not tunnel through a 1 m box even when moving several metres in one step', () => {
    const world = new CollisionWorld([wall]);
    // 10 m in one step is far more than boost speed covers (1 m/step) and still must not pass.
    const r = world.sweep({ x: 0, y: 50, z: 5 }, { x: 0, y: 50, z: -5 }, FLIGHT.radius);
    expect(r.hit).toBe(true);
    expect(r.position.z).toBeGreaterThanOrEqual(0.5 + FLIGHT.radius - 1e-6);
    expect(r.normal?.z).toBeCloseTo(1);
  });

  it('collides with cylinders and heightfields', () => {
    const world = new CollisionWorld([{ kind: 'cylinder', x: 0, z: 0, radius: 2, y0: 0, y1: 30 }, ground]);
    expect(world.sweep({ x: 0, y: 10, z: 6 }, { x: 0, y: 10, z: -6 }, 1).hit).toBe(true);
    const g = world.sweep({ x: 50, y: 3, z: 50 }, { x: 50, y: -2, z: 50 }, 1);
    expect(g.hit).toBe(true);
    expect(g.position.y).toBeGreaterThanOrEqual(1 - 1e-6);
  });

  it('reports no hit in open air', () => {
    const world = new CollisionWorld([wall, ground]);
    expect(world.sweep({ x: 0, y: 50, z: 100 }, { x: 0, y: 50, z: 90 }, FLIGHT.radius).hit).toBe(false);
  });
});

describe('hit response and respawn', () => {
  const world = new CollisionWorld([wall, ground]);
  const moveInto = (s: FlightState): FlightState =>
    resolveMotion(s, { ...s, position: { ...s.position, z: s.position.z - 3 }, time: s.time + SIM.dt }, world);

  it('multiplies speed by 0.4 and pushes out along the normal', () => {
    const s = at(2);
    const r = moveInto(s);
    expect(r.speed).toBeCloseTo(s.speed * COLLISION.speedFactor);
    expect(r.position.z).toBeGreaterThan(0.5);
    expect(r.recentHits).toHaveLength(1);
  });

  it('respawns at the respawn point after 3 hits within 3 s, facing the stored yaw, with 2 s invulnerability', () => {
    const respawnPoint = { position: { x: 100, y: 120, z: 300 }, yaw: 1.2 };
    let s = at(2, { respawnPoint, time: 10 });
    for (let i = 0; i < 3; i++) {
      s = moveInto({ ...s, position: { x: 0, y: 50, z: 2 }, time: 10 + i * 0.5 });
    }
    expect(s.position).toEqual(respawnPoint.position);
    expect(s.yaw).toBe(respawnPoint.yaw);
    expect(s.pitch).toBe(0);
    expect(s.bank).toBe(0);
    expect(s.invulnerableUntil).toBeCloseTo(s.time + COLLISION.invulnerableS);
    expect(s.recentHits).toHaveLength(0);
  });

  it('does not respawn when hits are spread over more than 3 s', () => {
    let s = at(2, { time: 0 });
    for (let i = 0; i < 3; i++) s = moveInto({ ...s, position: { x: 0, y: 50, z: 2 }, time: i * 2 });
    expect(s.position.z).toBeGreaterThan(0.5);
    expect(s.recentHits.length).toBeLessThan(3);
  });

  it('respawns when the broom ends up below the terrain', () => {
    const spawn = { position: { x: 0, y: 150, z: 400 }, yaw: 0 };
    const s = createFlightState({ position: { x: 300, y: 2, z: 300 }, yaw: 0, respawnPoint: spawn, time: 5 });
    const r = resolveMotion(s, { ...s, position: { x: 300, y: -20, z: 300 }, time: 5 + SIM.dt }, world);
    expect(r.position).toEqual(spawn.position);
  });

  it('ignores speed loss while invulnerable', () => {
    const s = at(2, { invulnerableUntil: 100, time: 50 });
    const r = moveInto(s);
    expect(r.speed).toBe(s.speed);
    expect(r.position.z).toBeGreaterThan(0.5);
  });
});
