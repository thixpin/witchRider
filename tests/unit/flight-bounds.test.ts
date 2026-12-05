import { describe, expect, it } from 'vitest';
import { FLIGHT, SIM, WORLD } from '../../src/config/tuning';
import { neutralControl } from '../../src/input/control-state';
import { applyBounds } from '../../src/flight/bounds';
import { createFlightState, type FlightState } from '../../src/flight/flight-state';
import { step } from '../../src/flight/step';

const fly = (s: FlightState, seconds: number, pitch = 0): FlightState => {
  const c = { ...neutralControl('keyboard'), throttle: 1, pitch };
  for (let i = 0; i < seconds * 60; i++) s = applyBounds(step(s, c, SIM.dt, { cruiseSpeed: FLIGHT.cruiseSpeeds.fast }), SIM.dt).state;
  return s;
};

describe('world bounds', () => {
  it('never leaves the 4000 m square', () => {
    // Heading straight at the -Z edge for long enough to cross it many times over.
    const s = fly(createFlightState({ position: { x: 0, y: 200, z: -1800 }, yaw: 0 }), 120);
    expect(Math.abs(s.position.x)).toBeLessThanOrEqual(WORLD.half);
    expect(Math.abs(s.position.z)).toBeLessThanOrEqual(WORLD.half);
  });

  it('keeps altitude between 5 and 600 m', () => {
    const up = fly(createFlightState({ position: { x: 0, y: 550, z: 0 }, yaw: 0 }), 30, 1);
    expect(up.position.y).toBeLessThanOrEqual(WORLD.maxAltitude);
    const down = fly(createFlightState({ position: { x: 0, y: 30, z: 0 }, yaw: 0 }), 30, -1);
    expect(down.position.y).toBeGreaterThanOrEqual(WORLD.minAltitude);
  });

  it('warns within 100 m of an edge and not further in', () => {
    const near = applyBounds(createFlightState({ position: { x: WORLD.half - 50, y: 200, z: 0 }, yaw: 0 }), SIM.dt);
    expect(near.warning).toBe(true);
    const inside = applyBounds(createFlightState({ position: { x: WORLD.half - 150, y: 200, z: 0 }, yaw: 0 }), SIM.dt);
    expect(inside.warning).toBe(false);
  });

  it('applies a soft turn-back force towards the centre near an edge', () => {
    // At the +X edge heading +X (yaw = -90°); the turn-back should rotate yaw away from -90°.
    const s = createFlightState({ position: { x: WORLD.half - 20, y: 200, z: 0 }, yaw: -Math.PI / 2 });
    const after = applyBounds(s, SIM.dt).state;
    expect(Math.abs(after.yaw - s.yaw)).toBeGreaterThan(0);
    // Turning gradually: no instant flip.
    expect(Math.abs(after.yaw - s.yaw)).toBeLessThan(0.1);
    const later = fly(s, 10);
    expect(later.position.x).toBeLessThan(WORLD.half - 20);
  });
});
