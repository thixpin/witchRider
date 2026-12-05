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
