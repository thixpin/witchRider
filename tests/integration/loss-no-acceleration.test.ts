import { describe, expect, it } from 'vitest';
import { FLIGHT } from '../../src/config/tuning';
import { createFlightState, type FlightState } from '../../src/flight/flight-state';
import { step } from '../../src/flight/step';
import type { ControlState, TrackingStatus } from '../../src/input/control-state';
import { MockProvider, type MockEntry } from '../../src/input/mock-provider';
import { LossEffects } from '../../src/tracking/loss-effects';
import { TrackingStatusMachine } from '../../src/tracking/tracking-status';

const DT = 1000 / 60;
const TOL = 16.7;
const cruiseSpeed = FLIGHT.cruiseSpeeds.normal;

interface Frame {
  t: number;
  status: TrackingStatus;
  steer: number;
  pitch: number;
  throttle: number;
  speed: number;
}

/**
 * Mock samples → status machine → loss effects → step(), as the camera provider and game do.
 * Full right steer and climb until `lossAt`, then the pose vanishes (unreliable). Boost is held
 * throughout to prove it cannot accelerate the broom while tracking is degraded.
 */
function run(opts: { lossAt: number; recoverAt?: number; resumeAt?: number; until: number }): Frame[] {
  const script: MockEntry[] = [
    { t: 0, steer: 1, pitch: 1, confidence: 1, reliable: true },
    { t: opts.lossAt, steer: 1, pitch: 1, confidence: 0, reliable: false },
  ];
  if (opts.recoverAt !== undefined) script.push({ t: opts.recoverAt, steer: 0, pitch: 0, confidence: 1, reliable: true });
  const mock = new MockProvider(script);
  mock.startAt(0);
  const machine = new TrackingStatusMachine();
  machine.start();
  machine.confirm(0);
  const effects = new LossEffects();
  let flight: FlightState = createFlightState({ position: { x: 0, y: 100, z: 0 }, yaw: 0, speed: cruiseSpeed });
  const frames: Frame[] = [];
  let held = { steer: 0, pitch: 0 };
  for (let t = 0; t <= opts.until; t += DT) {
    const e = mock.entryAt(t)!;
    machine.update(t, { reliable: e.reliable, timestamp: t });
    if (opts.resumeAt !== undefined && t >= opts.resumeAt && machine.status === 'resumable') machine.resume(t);
    if (e.reliable) held = { steer: e.steer, pitch: e.pitch };
    const out = effects.update(machine.status, held, DT);
    const control: ControlState = {
      ...out,
      boost: true,
      brake: false,
      confidence: e.confidence,
      status: machine.status,
      timestamp: t,
      source: 'mock',
    };
    flight = step(flight, control, DT / 1000, { cruiseSpeed });
    frames.push({ t, status: machine.status, ...out, speed: flight.speed });
  }
  return frames;
}

const firstAt = (frames: Frame[], pred: (f: Frame) => boolean): number => frames.find(pred)!.t;

describe('tracking loss never accelerates the broom', () => {
  it('speed never increases while stale, lost or resumable, even with boost held', () => {
    const frames = run({ lossAt: 1000, recoverAt: 3000, until: 5000 });
    for (let i = 1; i < frames.length; i++) {
      if (['stale', 'lost', 'resumable'].includes(frames[i]!.status)) {
        expect(frames[i]!.speed, `at ${frames[i]!.t.toFixed(0)} ms`).toBeLessThanOrEqual(frames[i - 1]!.speed + 1e-9);
      }
    }
    expect(frames.some((f) => f.status === 'resumable')).toBe(true);
  });

  it('steer and pitch reach 0 within 250 ms of going stale; throttle reaches 50% within 500 ms', () => {
    const frames = run({ lossAt: 1000, until: 2000 });
    const staleAt = firstAt(frames, (f) => f.status === 'stale');
    expect(Math.abs(staleAt - 1300)).toBeLessThanOrEqual(TOL);
    const zeroAt = firstAt(frames, (f) => f.t >= staleAt && f.steer === 0 && f.pitch === 0);
    expect(zeroAt - staleAt).toBeLessThanOrEqual(250 + TOL);
    const halfAt = firstAt(frames, (f) => f.t >= staleAt && f.throttle <= 0.5 + 1e-9);
    expect(halfAt - staleAt).toBeLessThanOrEqual(500 + TOL);
    // Decay is a ramp, not a jump.
    const firstStale = frames.find((f) => f.t === staleAt)!;
    expect(firstStale.steer).toBeGreaterThan(0.8);
  });

  it('lost and resumable give zero input and zero throttle', () => {
    const frames = run({ lossAt: 1000, recoverAt: 3000, until: 4000 });
    for (const f of frames.filter((x) => x.status === 'lost' || x.status === 'resumable')) {
      expect([f.steer, f.pitch, f.throttle]).toEqual([0, 0, 0]);
    }
  });

  it('after a deliberate resume, throttle takes at least 1 s to reach cruise', () => {
    const frames = run({ lossAt: 1000, recoverAt: 3000, resumeAt: 4000, until: 7000 });
    const resumedAt = firstAt(frames, (f) => f.t >= 4000 && f.status === 'tracking');
    const fullAt = firstAt(frames, (f) => f.t >= resumedAt && f.throttle >= 1);
    expect(fullAt - resumedAt).toBeGreaterThanOrEqual(1000 - TOL);
    const atResume = frames.find((f) => f.t === resumedAt)!;
    expect(atResume.throttle).toBeLessThan(0.05);
  });
});
