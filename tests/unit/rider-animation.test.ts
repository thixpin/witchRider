import { describe, expect, it } from 'vitest';
import { CAPE_ROWS, capeOffsets, riderPose } from '../../src/flight/rider-animation';

const DEG = Math.PI / 180;

describe('rider animation (FR-027)', () => {
  it('rolls the rider into the turn, a little more than the broom', () => {
    expect(riderPose({ speed: 42, bank: 30 * DEG, pitch: 0 }).bodyRoll).toBeGreaterThan(0);
    expect(riderPose({ speed: 42, bank: -30 * DEG, pitch: 0 }).bodyRoll).toBeLessThan(0);
    expect(riderPose({ speed: 42, bank: 0, pitch: 0 }).bodyRoll).toBe(0);
    expect(Math.abs(riderPose({ speed: 42, bank: 45 * DEG, pitch: 0 }).bodyRoll)).toBeLessThan(25 * DEG);
  });

  it('leans forward, more as speed rises, within a natural range', () => {
    const slow = riderPose({ speed: 10, bank: 0, pitch: 0 }).lean;
    const fast = riderPose({ speed: 75, bank: 0, pitch: 0 }).lean;
    expect(slow).toBeGreaterThan(20 * DEG);
    expect(fast).toBeGreaterThan(slow);
    expect(fast).toBeLessThan(65 * DEG);
  });

  it('lifts the cape further back and flutters it harder with speed, always bounded', () => {
    const slow = riderPose({ speed: 10, bank: 0, pitch: 0 });
    const fast = riderPose({ speed: 75, bank: 0, pitch: 0 });
    expect(fast.capeLift).toBeGreaterThan(slow.capeLift);
    expect(fast.flutter).toBeGreaterThan(slow.flutter);
    for (let t = 0; t < 5; t += 0.37) {
      const rows = capeOffsets(fast, t);
      expect(rows).toHaveLength(CAPE_ROWS + 1);
      // Attached at the shoulders: the top row never moves.
      expect(rows[0]).toBe(0);
      for (const y of rows) expect(Math.abs(y)).toBeLessThan(0.4);
    }
  });

  it('flutters over time, more at the free end of the cape', () => {
    const p = riderPose({ speed: 55, bank: 0, pitch: 0 });
    const a = capeOffsets(p, 0.1), b = capeOffsets(p, 0.6);
    expect(a).not.toEqual(b);
    const swing = (i: number) => Math.max(...[0, 0.2, 0.4, 0.6, 0.8].map((t) => Math.abs(capeOffsets(p, t)[i]!)));
    expect(swing(CAPE_ROWS)).toBeGreaterThan(swing(1));
  });
});
