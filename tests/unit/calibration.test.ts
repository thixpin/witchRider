import { describe, expect, it } from 'vitest';
import { COMFORT, CalibrationSession } from '../../src/tracking/calibration';
import { poseMetrics } from '../../src/tracking/pose-mapping';
import { pose } from '../fixtures/poses';

const DEG = Math.PI / 180;
const m = (leanDeg: number, lift = 0.3) => poseMetrics(pose({ leanDeg, lift }));

function calibrated(): CalibrationSession {
  const s = new CalibrationSession({ deadZone: 0.08 });
  expect(s.capture('neutral', m(0)).ok).toBe(true);
  expect(s.capture('right', m(10)).ok).toBe(true);
  expect(s.capture('left', m(-8)).ok).toBe(true);
  expect(s.capture('up', m(0, 0.6)).ok).toBe(true);
  expect(s.capture('down', m(0, 0.1)).ok).toBe(true);
  return s;
}

describe('CalibrationSession', () => {
  it('uses the seated comfort cap: 20° lean and 0.6 torso lengths of hand travel', () => {
    expect(COMFORT.maxLean).toBeCloseTo(20 * DEG);
    expect(COMFORT.maxLift).toBe(0.6);
  });

  it('needs the neutral sample first', () => {
    const r = new CalibrationSession({ deadZone: 0.08 }).capture('right', m(10));
    expect(r).toMatchObject({ ok: false, reason: 'need-neutral' });
  });

  it('builds a profile from neutral and four comfortable samples', () => {
    const p = calibrated().profile(123)!;
    expect(p.neutralLean).toBeCloseTo(0);
    expect(p.rightRange).toBeCloseTo(10 * DEG);
    expect(p.leftRange).toBeCloseTo(8 * DEG);
    expect(p.upRange).toBeCloseTo(0.3);
    expect(p.downRange).toBeCloseTo(0.2);
    expect(p.torsoLength).toBeCloseTo(0.3);
    expect(p.createdAt).toBe(123);
  });

  it('returns no profile until every sample is captured', () => {
    const s = new CalibrationSession({ deadZone: 0.08 });
    s.capture('neutral', m(0));
    s.capture('right', m(10));
    expect(s.profile(0)).toBeNull();
  });

  it('rejects ranges not more than twice the dead zone as too small', () => {
    const s = new CalibrationSession({ deadZone: 0.08 });
    s.capture('neutral', m(0));
    // 2 × 0.08 of the 20° cap = 3.2°.
    expect(s.capture('right', m(3))).toMatchObject({ ok: false, reason: 'too-small' });
    expect(s.capture('right', m(3.5)).ok).toBe(true);
    // 2 × 0.08 of 0.6 = 0.096 torso lengths.
    expect(s.capture('up', m(0, 0.39))).toMatchObject({ ok: false, reason: 'too-small' });
  });

  it('rejects lean beyond 20° or hand travel beyond 0.6 torso lengths as too large, with a reason', () => {
    const s = new CalibrationSession({ deadZone: 0.08 });
    s.capture('neutral', m(0));
    const lean = s.capture('left', m(-21));
    expect(lean).toMatchObject({ ok: false, reason: 'too-large' });
    expect(lean.ok ? '' : lean.message).toMatch(/smaller/i);
    expect(s.capture('up', m(0, 0.91))).toMatchObject({ ok: false, reason: 'too-large' });
    expect(s.capture('down', m(0, -0.31))).toMatchObject({ ok: false, reason: 'too-large' });
  });

  it('rejects a sample in the wrong direction', () => {
    const s = new CalibrationSession({ deadZone: 0.08 });
    s.capture('neutral', m(0));
    expect(s.capture('left', m(10))).toMatchObject({ ok: false, reason: 'wrong-direction' });
    expect(s.capture('down', m(0, 0.6))).toMatchObject({ ok: false, reason: 'wrong-direction' });
  });
});

describe('CalibrationSession with prop markers (FR-012)', () => {
  const mk = (leanDeg: number, lift: number, marker: number | null) => ({ ...m(leanDeg, lift), markerLift: marker });

  function run(markers: { neutral: number | null; up: number | null; down: number | null }) {
    const s = new CalibrationSession({ deadZone: 0.08 });
    s.capture('neutral', mk(0, 0.3, markers.neutral));
    s.capture('right', mk(10, 0.3, markers.neutral));
    s.capture('left', mk(-8, 0.3, markers.neutral));
    s.capture('up', mk(0, 0.6, markers.up));
    s.capture('down', mk(0, 0.1, markers.down));
    return s.profile(1)!;
  }

  it('adds marker ranges and pitchSource marker when both markers were seen in neutral, up and down', () => {
    const p = run({ neutral: 0.5, up: 0.9, down: 0.3 });
    expect(p.pitchSource).toBe('marker');
    expect(p.marker!.neutralLift).toBeCloseTo(0.5);
    expect(p.marker!.upRange).toBeCloseTo(0.4);
    expect(p.marker!.downRange).toBeCloseTo(0.2);
    // Wrist ranges are kept for the fallback.
    expect(p.upRange).toBeCloseTo(0.3);
    expect(p.downRange).toBeCloseTo(0.2);
  });

  it('stays on wrists when a marker was missing in any pitch capture', () => {
    for (const markers of [{ neutral: null, up: 0.9, down: 0.3 }, { neutral: 0.5, up: null, down: 0.3 }, { neutral: 0.5, up: 0.9, down: null }]) {
      const p = run(markers);
      expect(p.pitchSource).toBe('wrist');
      expect(p.marker).toBeUndefined();
    }
  });

  it('stays on wrists when the marker moved the wrong way or barely at all', () => {
    expect(run({ neutral: 0.5, up: 0.4, down: 0.3 }).marker).toBeUndefined();
    expect(run({ neutral: 0.5, up: 0.51, down: 0.3 }).marker).toBeUndefined();
  });
});
