import { describe, expect, it } from 'vitest';
import { AxisFilter, DeadZone, OneEuroFilter, OutlierGate, minCutoffFor } from '../../src/tracking/filters';

describe('OutlierGate', () => {
  it('rejects a jump larger than 0.5 within one sample', () => {
    const g = new OutlierGate(0.5);
    expect(g.apply(0.1)).toBe(0.1);
    expect(g.apply(0.9)).toBe(0.1);
    expect(g.apply(0.3)).toBe(0.3);
  });
  it('accepts a sustained change after three consecutive rejections', () => {
    const g = new OutlierGate(0.5);
    g.apply(0);
    expect(g.apply(0.9)).toBe(0);
    expect(g.apply(0.9)).toBe(0);
    expect(g.apply(0.9)).toBe(0.9);
  });
});

describe('OneEuroFilter', () => {
  it('uses min cutoff 1.0 Hz, beta 0.02 and d-cutoff 1.0 Hz by default', () => {
    const f = new OneEuroFilter();
    expect([f.minCutoff, f.beta, f.dCutoff]).toEqual([1.0, 0.02, 1.0]);
  });
  it('smooths noise around a constant value', () => {
    const f = new OneEuroFilter();
    let out = 0;
    for (let i = 0; i < 90; i++) out = f.filter(0.5 + (i % 2 ? 0.05 : -0.05), i / 30);
    expect(Math.abs(out - 0.5)).toBeLessThan(0.02);
  });
  it('follows a step change within a second', () => {
    const f = new OneEuroFilter();
    for (let i = 0; i < 30; i++) f.filter(0, i / 30);
    let out = 0;
    for (let i = 30; i < 60; i++) out = f.filter(1, i / 30);
    expect(out).toBeGreaterThan(0.9);
  });
  it('handles a variable sample rate (time-aware)', () => {
    const f = new OneEuroFilter();
    f.filter(0, 0);
    const slow = f.filter(1, 1 / 15);
    const g = new OneEuroFilter();
    g.filter(0, 0);
    const fast = g.filter(1, 1 / 30);
    expect(slow).toBeGreaterThan(fast);
  });
  it('maps the smoothing setting to min cutoff (0.5 → 1.0 Hz)', () => {
    expect(minCutoffFor(0.5)).toBeCloseTo(1.0);
    expect(minCutoffFor(1)).toBeLessThan(minCutoffFor(0));
  });
});

describe('DeadZone', () => {
  it('zeroes input inside 0.08 and rescales outside it', () => {
    const d = new DeadZone(0.08, 0.02);
    expect(d.apply(0.05)).toBe(0);
    expect(d.apply(-0.09)).toBe(0); // not yet past 0.08 + hysteresis
    expect(d.apply(1)).toBeCloseTo(1);
  });
  it('applies 0.02 hysteresis around the edge', () => {
    const d = new DeadZone(0.08, 0.02);
    expect(d.apply(0.09)).toBe(0);
    expect(d.apply(0.11)).toBeGreaterThan(0);
    // Once active, stays active until below 0.06.
    expect(d.apply(0.07)).toBeGreaterThanOrEqual(0);
    expect(d.apply(0.07)).not.toBe(0);
    expect(d.apply(0.05)).toBe(0);
  });
});

describe('AxisFilter', () => {
  it('applies sensitivity gain and clamps output to [-1, 1]', () => {
    const low = new AxisFilter({ deadZone: 0, smoothing: 0, sensitivity: 1 });
    const high = new AxisFilter({ deadZone: 0, smoothing: 0, sensitivity: 2 });
    let a = 0, b = 0;
    for (let i = 0; i < 60; i++) {
      a = low.update(0.4, i / 30).filtered;
      b = high.update(0.4, i / 30).filtered;
    }
    expect(b).toBeGreaterThan(a * 1.8);
    const big = new AxisFilter({ deadZone: 0, smoothing: 0, sensitivity: 2 });
    let c = 0;
    for (let i = 0; i < 60; i++) c = big.update(3, i / 30).filtered;
    expect(c).toBeLessThanOrEqual(1);
    expect(c).toBeGreaterThanOrEqual(-1);
  });
  it('reports the raw value next to the filtered one', () => {
    const f = new AxisFilter({ deadZone: 0.08, smoothing: 0.5, sensitivity: 1 });
    expect(f.update(0.42, 0).raw).toBe(0.42);
  });
});
