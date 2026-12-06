import { describe, expect, it } from 'vitest';
import { CAMERA, FLIGHT } from '../../src/config/tuning';
import { fovFor, shakeFor, speedLineIntensity } from '../../src/flight/effects';

const speeds = Array.from({ length: FLIGHT.boostSpeed + 1 }, (_, i) => i);

describe('speed effects and reduced motion (FR-015, FR-028)', () => {
  it('without reduced motion the FOV widens with speed, at most 15° above base', () => {
    let last = -Infinity;
    for (const s of speeds) {
      const boost = fovFor(s, false) - CAMERA.baseFov;
      expect(boost).toBeGreaterThanOrEqual(0);
      expect(boost).toBeLessThanOrEqual(15);
      expect(boost).toBeGreaterThanOrEqual(last);
      last = boost;
    }
    expect(fovFor(FLIGHT.cruiseSpeeds.normal, false)).toBeGreaterThan(CAMERA.baseFov);
    expect(fovFor(FLIGHT.boostSpeed, false) - CAMERA.baseFov).toBeCloseTo(15);
  });

  it('with reduced motion the FOV change is at most 5°, with no shake and no speed lines', () => {
    for (const s of speeds) {
      expect(fovFor(s, true) - CAMERA.baseFov).toBeLessThanOrEqual(5);
      expect(shakeFor(s, true)).toBe(0);
      expect(speedLineIntensity(s, true)).toBe(0);
    }
  });

  it('speed lines and shake appear only at high speed and stay bounded', () => {
    expect(speedLineIntensity(FLIGHT.cruiseSpeeds.slow, false)).toBe(0);
    expect(speedLineIntensity(FLIGHT.cruiseSpeeds.fast, false)).toBeGreaterThan(0);
    expect(speedLineIntensity(FLIGHT.boostSpeed, false)).toBeGreaterThan(0.6);
    expect(shakeFor(FLIGHT.cruiseSpeeds.normal, false)).toBe(0);
    expect(shakeFor(FLIGHT.boostSpeed, false)).toBeGreaterThan(0);
    for (const s of speeds) {
      expect(speedLineIntensity(s, false)).toBeLessThanOrEqual(1);
      expect(shakeFor(s, false)).toBeLessThanOrEqual(0.12);
    }
  });
});
