import { describe, expect, it } from 'vitest';
import type { CalibrationProfile } from '../../src/tracking/calibration';
import { mapPose, poseMetrics, previewX, type Landmark } from '../../src/tracking/pose-mapping';
import { HANDS_DOWN, HANDS_UP, LEAN_LEFT_10, LEAN_RIGHT_10, NEUTRAL, pose } from '../fixtures/poses';

const DEG = Math.PI / 180;
const profile: CalibrationProfile = {
  neutralLean: 0,
  neutralLift: 0.3,
  leftRange: 10 * DEG,
  rightRange: 10 * DEG,
  upRange: 0.3,
  downRange: 0.25,
  torsoLength: 0.3,
  pitchSource: 'wrist',
  createdAt: 0,
};

describe('pose metrics', () => {
  it('measures lean from the hip midpoint to the shoulder midpoint', () => {
    expect(poseMetrics(NEUTRAL).lean).toBeCloseTo(0, 6);
    expect(poseMetrics(LEAN_RIGHT_10).lean).toBeCloseTo(10 * DEG, 6);
    expect(poseMetrics(LEAN_LEFT_10).lean).toBeCloseTo(-10 * DEG, 6);
  });

  it('normalizes by torso length so distance from the camera does not matter', () => {
    const near = poseMetrics(pose({ leanDeg: 5, lift: 0.5, torso: 0.4 }));
    const far = poseMetrics(pose({ leanDeg: 5, lift: 0.5, torso: 0.2 }));
    expect(near.lean).toBeCloseTo(far.lean, 6);
    expect(near.lift).toBeCloseTo(far.lift, 6);
    expect(near.torsoLength).toBeCloseTo(0.4, 6);
  });
});

describe('mapPose', () => {
  it('steers towards the side the player leans to', () => {
    expect(mapPose(poseMetrics(LEAN_RIGHT_10), profile).steer).toBeCloseTo(1, 6);
    expect(mapPose(poseMetrics(LEAN_LEFT_10), profile).steer).toBeCloseTo(-1, 6);
    expect(mapPose(poseMetrics(pose({ leanDeg: 5 })), profile).steer).toBeCloseTo(0.5, 6);
    expect(mapPose(poseMetrics(NEUTRAL), profile).steer).toBeCloseTo(0, 6);
  });

  it('climbs when the hands rise and dives when they lower', () => {
    expect(mapPose(poseMetrics(HANDS_UP), profile).pitch).toBeCloseTo(1, 6);
    expect(mapPose(poseMetrics(HANDS_DOWN), profile).pitch).toBeCloseTo(-1, 6);
  });

  it('uses a confident marker height with the marker ranges from calibration (FR-012)', () => {
    const withMarker: CalibrationProfile = { ...profile, pitchSource: 'marker', marker: { neutralLift: 0.5, upRange: 0.4, downRange: 0.2 } };
    expect(mapPose({ ...poseMetrics(NEUTRAL), markerLift: 0.9 }, withMarker).pitch).toBeCloseTo(1, 6);
    expect(mapPose({ ...poseMetrics(NEUTRAL), markerLift: 0.4 }, withMarker).pitch).toBeCloseTo(-0.5, 6);
  });

  it('falls back to the wrists, with the wrist ranges, when no confident marker is seen', () => {
    const withMarker: CalibrationProfile = { ...profile, pitchSource: 'marker', marker: { neutralLift: 0.5, upRange: 0.4, downRange: 0.2 } };
    expect(mapPose({ ...poseMetrics(HANDS_UP), markerLift: null }, withMarker).pitch).toBeCloseTo(1, 6);
    expect(mapPose(poseMetrics(HANDS_UP), withMarker).pitch).toBeCloseTo(1, 6);
  });

  it('ignores a marker height when calibration had no markers', () => {
    expect(mapPose({ ...poseMetrics(NEUTRAL), markerLift: 0.9 }, profile).pitch).toBeCloseTo(0, 6);
  });

  it('works in unmirrored coordinates: mirroring the input would flip the sign', () => {
    const mirrored = Object.fromEntries(
      (Object.entries(LEAN_RIGHT_10) as [string, Landmark][]).map(([k, v]) => [k, { ...v, x: 1 - v.x }]),
    ) as unknown as typeof LEAN_RIGHT_10;
    // Flipping x (labels unchanged) is what a pipeline that wrongly used the mirrored preview would see.
    expect(mapPose(poseMetrics(mirrored), profile).steer).toBeLessThan(0);
    expect(mapPose(poseMetrics(LEAN_RIGHT_10), profile).steer).toBeGreaterThan(0);
  });

  it('the preview mirror setting only changes drawing, never steering', () => {
    expect(previewX(0.2, true)).toBeCloseTo(0.8);
    expect(previewX(0.2, false)).toBeCloseTo(0.2);
    const before = mapPose(poseMetrics(LEAN_RIGHT_10), profile);
    previewX(0.2, true);
    expect(mapPose(poseMetrics(LEAN_RIGHT_10), profile)).toEqual(before);
  });
});
