import { describe, expect, it } from 'vitest';
import { FixedStepper } from '../../src/app/game-loop';
import { FLIGHT, SIM } from '../../src/config/tuning';
import { neutralControl, type ControlState } from '../../src/input/control-state';
import { createFlightState, type FlightState } from '../../src/flight/flight-state';
import { step } from '../../src/flight/step';

const opts = { cruiseSpeed: FLIGHT.cruiseSpeeds.normal };
const control = (p: Partial<ControlState> = {}): ControlState => ({ ...neutralControl('keyboard'), throttle: 1, ...p });
const start = (): FlightState => createFlightState({ position: { x: 0, y: 200, z: 0 }, yaw: 0, speed: FLIGHT.cruiseSpeeds.normal });

function runSeconds(seconds: number, fps: number, c: ControlState): FlightState {
  const stepper = new FixedStepper(SIM.dt, SIM.maxCatchUpSteps);
  let s = start();
  for (let f = 0; f < Math.round(seconds * fps); f++) {
    const { steps } = stepper.advance(1 / fps);
    for (let i = 0; i < steps; i++) s = step(s, c, SIM.dt, opts);
  }
  return s;
}

describe('flight step', () => {
  it('reaches the same state after 1 s at 30 and 144 render FPS', () => {
    const c = control({ steer: 0.5, pitch: 0.3 });
    const a = runSeconds(1, 30, c), b = runSeconds(1, 144, c);
    // At most one fixed step apart.
    const tol = FLIGHT.boostSpeed * SIM.dt;
    expect(Math.abs(a.position.x - b.position.x)).toBeLessThanOrEqual(tol);
    expect(Math.abs(a.position.y - b.position.y)).toBeLessThanOrEqual(tol);
    expect(Math.abs(a.position.z - b.position.z)).toBeLessThanOrEqual(tol);
    expect(Math.abs(a.yaw - b.yaw)).toBeLessThanOrEqual(FLIGHT.maxTurnRate * 1.3 * SIM.dt);
  });

  it('is pure: the input state is not modified', () => {
    const s = start();
    const copy = structuredClone(s);
    step(s, control({ steer: 1 }), SIM.dt, opts);
    expect(s).toEqual(copy);
  });

  it('flies forward along -Z at yaw 0', () => {
    const s = runSeconds(1, 60, control());
    expect(s.position.z).toBeLessThan(-20);
    expect(Math.abs(s.position.x)).toBeLessThan(1e-6);
  });

  it('turns right (yaw decreases) and climbs with positive input', () => {
    const s = runSeconds(1, 60, control({ steer: 1, pitch: 1 }));
    expect(s.yaw).toBeLessThan(0);
    expect(s.position.y).toBeGreaterThan(200);
  });

  it('keeps pitch within ±35° and bank within 45°', () => {
    for (const c of [control({ steer: 1, pitch: 1 }), control({ steer: -1, pitch: -1 })]) {
      const s = runSeconds(5, 60, c);
      expect(Math.abs(s.pitch)).toBeLessThanOrEqual(FLIGHT.pitchLimit + 1e-9);
      expect(Math.abs(s.bank)).toBeLessThanOrEqual(FLIGHT.bankLimit + 1e-9);
      expect(Math.abs(s.bank)).toBeGreaterThan(FLIGHT.bankLimit * 0.5);
    }
  });

  it('auto-levels bank when steering is released', () => {
    let s = runSeconds(2, 60, control({ steer: 1 }));
    for (let i = 0; i < 120; i++) s = step(s, control(), SIM.dt, opts);
    expect(Math.abs(s.bank)).toBeLessThan(0.05);
  });

  it('boost raises speed towards boost speed and brake lowers it towards minimum, within limits', () => {
    let boost = start();
    for (let i = 0; i < 600; i++) boost = step(boost, control({ boost: true }), SIM.dt, opts);
    expect(boost.speed).toBeGreaterThan(FLIGHT.cruiseSpeeds.normal);
    expect(boost.speed).toBeLessThanOrEqual(FLIGHT.boostSpeed);
    let brake = start();
    for (let i = 0; i < 600; i++) brake = step(brake, control({ brake: true }), SIM.dt, opts);
    expect(brake.speed).toBeLessThan(FLIGHT.cruiseSpeeds.normal);
    expect(brake.speed).toBeGreaterThanOrEqual(FLIGHT.minSpeed);
  });

  it('never increases speed when acceleration is blocked', () => {
    let s = createFlightState({ position: { x: 0, y: 200, z: 0 }, yaw: 0, speed: 10 });
    for (let i = 0; i < 120; i++) {
      const next = step(s, control({ boost: true }), SIM.dt, { ...opts, noAcceleration: true });
      expect(next.speed).toBeLessThanOrEqual(s.speed);
      s = next;
    }
  });
});
