import { describe, expect, it } from 'vitest';
import { GHOST, GhostPlayback, GhostRecorder, validateGhostPath, type GhostPose } from '../../src/gameplay/ghost';
import { createFlightState } from '../../src/flight/flight-state';

const DT = 1 / 60;

/** Straight flight along -Z at `speed` m/s, turning at `turn` rad/s. */
const poseAt = (t: number, speed = 30, turn = 0): GhostPose => ({ position: { x: 0, y: 50, z: -speed * t }, yaw: turn * t, pitch: 0.1, bank: 0.2 });

/** Records `seconds` of simulation ticks of `pose(t)`; time comes only from the summed ticks. */
function record(seconds: number, pose: (t: number) => GhostPose = poseAt): GhostRecorder {
  const r = new GhostRecorder();
  r.start(pose(0));
  const steps = Math.round(seconds / DT);
  for (let i = 1; i <= steps; i++) r.tick(DT, pose(i * DT));
  return r;
}

describe('ghost recorder (FR-021)', () => {
  it('samples at a fixed rate of simulation time, independent of the tick size', () => {
    const path = record(2).path();
    expect(path.rateHz).toBe(GHOST.rateHz);
    // t = 0, 0.1, … 2.0
    expect(path.samples.length / GHOST.fields).toBe(2 * GHOST.rateHz + 1);

    const coarse = new GhostRecorder();
    coarse.start(poseAt(0));
    for (let i = 1; i <= 8; i++) coarse.tick(0.25, poseAt(i * 0.25));
    expect(coarse.path().samples).toEqual(record(2).path().samples);
  });

  it('records only position and orientation, rounded to cm and mrad; no camera, landmark or calibration data', () => {
    const r = new GhostRecorder();
    const flight = createFlightState({ position: { x: 1.23456, y: 50.009, z: -3.3333 }, yaw: 0.123456, pitch: 0.2 });
    r.start(flight);
    const path = r.path();
    expect(Object.keys(path).sort()).toEqual(['rateHz', 'samples']);
    expect(path.samples).toEqual([123, 5001, -333, 123, 200, 0]);
    expect(path.samples.every(Number.isInteger)).toBe(true);
    const json = JSON.stringify(path);
    expect(json).not.toMatch(/camera|landmark|calibration|video|frame|velocity|speed|time/i);
  });

  it('stops at the length cap so stored records stay small', () => {
    const r = new GhostRecorder();
    r.start(poseAt(0));
    const seconds = GHOST.maxSamples / GHOST.rateHz + 30;
    for (let i = 1; i <= seconds * 10; i++) r.tick(0.1, poseAt(i * 0.1));
    expect(r.path().samples.length).toBe(GHOST.maxSamples * GHOST.fields);
    expect(r.truncated).toBe(true);
    expect(GHOST.maxSamples / GHOST.rateHz).toBe(600);
  });

  it('keeps a typical one-minute run well under 30 kB of JSON', () => {
    const bytes = JSON.stringify(record(60, (t) => ({ position: { x: 1200 + 20 * t, y: 60 + Math.sin(t), z: -800 - 25 * t }, yaw: 0.3 * t, pitch: 0.05, bank: -0.1 })).path()).length;
    expect(bytes).toBeLessThan(30_000);
  });
});

describe('ghost playback (FR-021)', () => {
  it('interpolates linearly between samples and holds the last sample past the end', () => {
    const play = new GhostPlayback(record(1).path());
    expect(play.duration).toBeCloseTo(1, 6);
    expect(play.at(0.25).position.z).toBeCloseTo(-7.5, 2);
    expect(play.at(0.05).position.z).toBeCloseTo(-1.5, 2);
    expect(play.at(0.25).bank).toBeCloseTo(0.2, 3);
    expect(play.at(0.25).speed).toBeCloseTo(30, 0);
    expect(play.at(5).position.z).toBeCloseTo(-30, 2);
    expect(play.at(5).speed).toBe(0);
    expect(play.at(-1).position.z).toBe(0);
  });

  it('interpolates angles along the short way round', () => {
    const r = new GhostRecorder();
    r.start({ position: { x: 0, y: 0, z: 0 }, yaw: Math.PI - 0.05, pitch: 0, bank: 0 });
    r.tick(0.1, { position: { x: 0, y: 0, z: 0 }, yaw: -Math.PI + 0.05, pitch: 0, bank: 0 });
    const yaw = new GhostPlayback(r.path()).at(0.05).yaw;
    expect(Math.abs(Math.cos(yaw) - -1)).toBeLessThan(1e-3);
  });

  it('accepts only well-formed paths', () => {
    const good = record(0.5).path();
    expect(validateGhostPath(JSON.parse(JSON.stringify(good)))).toEqual(good);
    expect(validateGhostPath(null)).toBeNull();
    expect(validateGhostPath({ rateHz: 10, samples: [1, 2, 3] })).toBeNull();
    expect(validateGhostPath({ rateHz: 10, samples: [] })).toBeNull();
    expect(validateGhostPath({ rateHz: 0, samples: good.samples })).toBeNull();
    expect(validateGhostPath({ rateHz: 10, samples: [1, 2, 3, 4, 5, 'x'] })).toBeNull();
    expect(validateGhostPath({ rateHz: 10, samples: new Array((GHOST.maxSamples + 1) * GHOST.fields).fill(0) })).toBeNull();
    // Extra keys are never carried along.
    expect(Object.keys(validateGhostPath({ ...good, camera: 'x' })!).sort()).toEqual(['rateHz', 'samples']);
  });
});
