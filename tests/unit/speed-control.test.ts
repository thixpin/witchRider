import { describe, expect, it } from 'vitest';
import { FLIGHT } from '../../src/config/tuning';
import { SPEED_STEP, speedKey, stepCruise } from '../../src/flight/speed-control';

describe('speed control (FR-001)', () => {
  it('steps the cruise target by 5 m/s', () => {
    expect(SPEED_STEP).toBe(5);
    expect(stepCruise(42, 1)).toBe(47);
    expect(stepCruise(42, -1)).toBe(37);
  });

  it('stays between the minimum speed and the Fast preset', () => {
    expect(stepCruise(FLIGHT.cruiseSpeeds.fast - 1, 1)).toBe(FLIGHT.cruiseSpeeds.fast);
    expect(stepCruise(FLIGHT.cruiseSpeeds.fast, 1)).toBe(FLIGHT.cruiseSpeeds.fast);
    expect(stepCruise(FLIGHT.minSpeed + 2, -1)).toBe(FLIGHT.minSpeed);
    expect(stepCruise(FLIGHT.minSpeed, -1)).toBe(FLIGHT.minSpeed);
  });

  it('maps Q / minus to slower and E / equals to faster; other keys do nothing', () => {
    expect(speedKey('KeyQ')).toBe(-1);
    expect(speedKey('Minus')).toBe(-1);
    expect(speedKey('NumpadSubtract')).toBe(-1);
    expect(speedKey('KeyE')).toBe(1);
    expect(speedKey('Equal')).toBe(1);
    expect(speedKey('NumpadAdd')).toBe(1);
    expect(speedKey('KeyW')).toBe(0);
  });
});
