import { describe, expect, it } from 'vitest';
import { isReliable } from '../../src/tracking/reliability';
import { NEUTRAL, pose } from '../fixtures/poses';

describe('isReliable', () => {
  it('accepts a clearly visible torso of the calibrated size', () => {
    expect(isReliable(NEUTRAL, 0.3)).toBe(true);
  });

  it('requires mean shoulder and hip visibility of at least 0.6', () => {
    expect(isReliable(pose({ visibility: 0.6 }), 0.3)).toBe(true);
    expect(isReliable(pose({ visibility: 0.59 }), 0.3)).toBe(false);
  });

  it('ignores wrist visibility (hands may be on the prop)', () => {
    const p = pose();
    expect(isReliable({ ...p, leftWrist: { ...p.leftWrist, visibility: 0 }, rightWrist: { ...p.rightWrist, visibility: 0 } }, 0.3)).toBe(true);
  });

  it('requires the torso length to be within 50–200% of the calibrated length', () => {
    expect(isReliable(pose({ torso: 0.15 }), 0.3)).toBe(true);
    expect(isReliable(pose({ torso: 0.14 }), 0.3)).toBe(false);
    expect(isReliable(pose({ torso: 0.6 }), 0.3)).toBe(true);
    expect(isReliable(pose({ torso: 0.61 }), 0.3)).toBe(false);
  });

  it('skips the size check before calibration', () => {
    expect(isReliable(pose({ torso: 0.1 }), null)).toBe(true);
  });

  it('rejects a missing pose', () => {
    expect(isReliable(null, 0.3)).toBe(false);
  });
});
