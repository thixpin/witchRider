import { describe, expect, it } from 'vitest';
import { FixedStepper } from '../../src/app/game-loop';

describe('FixedStepper', () => {
  it('runs 60 steps for one second regardless of frame rate', () => {
    for (const fps of [30, 60, 144]) {
      const s = new FixedStepper(1 / 60, 5);
      let steps = 0;
      for (let i = 0; i < fps; i++) steps += s.advance(1 / fps).steps;
      expect(Math.abs(steps - 60)).toBeLessThanOrEqual(1);
    }
  });

  it('caps catch-up at 5 steps per frame', () => {
    const s = new FixedStepper(1 / 60, 5);
    expect(s.advance(1).steps).toBe(5);
  });

  it('drops excess time after a large gap instead of exploding', () => {
    const s = new FixedStepper(1 / 60, 5);
    s.advance(10);
    expect(s.advance(1 / 60).steps).toBeLessThanOrEqual(2);
  });

  it('keeps interpolation alpha in [0, 1]', () => {
    const s = new FixedStepper(1 / 60, 5);
    for (const dt of [0, 0.001, 0.01, 0.02, 0.05, 1, -1, Number.NaN]) {
      const { alpha } = s.advance(dt);
      expect(alpha).toBeGreaterThanOrEqual(0);
      expect(alpha).toBeLessThanOrEqual(1);
    }
  });
});
