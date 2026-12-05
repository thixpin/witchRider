import { describe, expect, it } from 'vitest';
import { FreeFlight, bearingArrow } from '../../src/gameplay/free-flight';
import type { Ring } from '../../src/world/course';

const rings: Ring[] = [
  { index: 0, center: { x: 0, y: 50, z: -100 }, normal: { x: 0, y: 0, z: -1 }, radius: 14 },
  { index: 1, center: { x: 0, y: 50, z: -300 }, normal: { x: 0, y: 0, z: -1 }, radius: 14 },
];

describe('FreeFlight', () => {
  it('advances when flying through the next ring, then completes', () => {
    const f = new FreeFlight(rings);
    expect(f.update({ x: 0, y: 50, z: -90 }, { x: 0, y: 50, z: -110 })).toBe(true);
    expect(f.next).toBe(1);
    expect(f.update({ x: 0, y: 50, z: -290 }, { x: 0, y: 50, z: -310 })).toBe(true);
    expect(f.next).toBeNull();
    expect(f.guidance({ x: 0, y: 0, z: 0 }, 0)).toBeNull();
  });

  it('ignores passing outside the ring and later rings', () => {
    const f = new FreeFlight(rings);
    expect(f.update({ x: 30, y: 50, z: -90 }, { x: 30, y: 50, z: -110 })).toBe(false);
    expect(f.update({ x: 0, y: 50, z: -290 }, { x: 0, y: 50, z: -310 })).toBe(false);
    expect(f.next).toBe(0);
  });

  it('points at the next ring relative to the heading', () => {
    const f = new FreeFlight(rings);
    const ahead = f.guidance({ x: 0, y: 50, z: 0 }, 0)!;
    expect(ahead).toMatchObject({ number: 1, total: 2 });
    expect(ahead.distance).toBeCloseTo(100);
    expect(bearingArrow(ahead.bearing)).toBe('↑');
    // Facing west (yaw +90°), a ring to the north is on the right.
    expect(bearingArrow(f.guidance({ x: 0, y: 50, z: 0 }, Math.PI / 2)!.bearing)).toBe('→');
    expect(bearingArrow(f.guidance({ x: 0, y: 50, z: 0 }, Math.PI)!.bearing)).toBe('↓');
  });
});
