import { describe, expect, it } from 'vitest';
import { detectCrossing } from '../../src/gameplay/ring-crossing';
import type { Ring } from '../../src/world/course';

// Rings 200 m apart along -Z, crossed in the -Z direction.
const ring = (index: number, z: number): Ring => ({ index, center: { x: 0, y: 50, z }, normal: { x: 0, y: 0, z: -1 }, radius: 14 });
const rings = [ring(0, -100), ring(1, -300), ring(2, -500)];
const p = (x: number, z: number, y = 50) => ({ x, y, z });

describe('detectCrossing (FR-005)', () => {
  it('counts the next ring when the segment crosses its plane inside the radius, in the normal direction', () => {
    expect(detectCrossing(p(0, -95), p(0, -105), rings, 0)).toEqual({ kind: 'passed', ring: 0 });
    expect(detectCrossing(p(10, -95), p(10, -105), rings, 0)).toEqual({ kind: 'passed', ring: 0 });
  });

  it('counts once: a segment that stays on one side, or starts on the plane, is not a crossing', () => {
    expect(detectCrossing(p(0, -105), p(0, -110), rings, 0)).toBeNull();
    expect(detectCrossing(p(0, -90), p(0, -99), rings, 0)).toBeNull();
    // After passing, the caller advances to ring 1, so ring 0 can never count again.
    expect(detectCrossing(p(0, -95), p(0, -105), rings, 1)).toBeNull();
  });

  it('ignores crossings against the normal (flying through backwards)', () => {
    expect(detectCrossing(p(0, -105), p(0, -95), rings, 0)).toBeNull();
  });

  it('sets missed when the next ring plane is crossed just outside the radius', () => {
    expect(detectCrossing(p(20, -95), p(20, -105), rings, 0)).toEqual({ kind: 'missed', ring: 0 });
    // Far away from the ring is not a near miss; the player is simply elsewhere.
    expect(detectCrossing(p(300, -95), p(300, -105), rings, 0)).toBeNull();
  });

  it('reaching a later ring first is a miss of the next ring, and the later ring does not count', () => {
    expect(detectCrossing(p(0, -295), p(0, -305), rings, 0)).toEqual({ kind: 'missed', ring: 0 });
    expect(detectCrossing(p(0, -495), p(0, -505), rings, 0)).toEqual({ kind: 'missed', ring: 0 });
  });

  it('detects a fast crossing within one long step and nothing past the last ring', () => {
    expect(detectCrossing(p(0, -60), p(0, -140), rings, 0)).toEqual({ kind: 'passed', ring: 0 });
    expect(detectCrossing(p(0, -495), p(0, -505), rings, 3)).toBeNull();
  });
});
