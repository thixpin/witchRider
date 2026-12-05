import { describe, expect, it } from 'vitest';
import { GEM_RADIUS, Gems, type Gem } from '../../src/gameplay/gems';

const v = (x: number, y: number, z: number) => ({ x, y, z });
const GEMS: Gem[] = [
  { id: 'a', x: 0, y: 5, z: -100 },
  { id: 'b', x: 50, y: 5, z: 0 },
];

describe('Gems', () => {
  it('collects a gem within 4 m of a fast segment (no tunnelling), once', () => {
    const g = new Gems(GEMS);
    // 200 m in one step, passing 3.9 m beside gem a.
    const got = g.update(v(GEM_RADIUS - 0.1, 5, 0), v(GEM_RADIUS - 0.1, 5, -200));
    expect(got.map((x) => x.id)).toEqual(['a']);
    expect(g.isCollected('a')).toBe(true);
    expect(g.collected).toBe(1);
    expect(g.update(v(0, 5, -90), v(0, 5, -110))).toEqual([]);
    expect(g.collected).toBe(1);
  });

  it('does not collect beyond 4 m', () => {
    const g = new Gems(GEMS);
    expect(g.update(v(GEM_RADIUS + 0.1, 5, 0), v(GEM_RADIUS + 0.1, 5, -200))).toEqual([]);
    // Segment ends short of the gem.
    expect(g.update(v(0, 5, 0), v(0, 5, -95))).toEqual([]);
    expect(g.collected).toBe(0);
  });

  it('counts and resets', () => {
    const g = new Gems(GEMS);
    expect(g.total).toBe(2);
    g.update(v(50, 5, 1), v(50, 5, -1));
    expect(g.collected).toBe(1);
    g.reset();
    expect(g.collected).toBe(0);
    expect(g.isCollected('b')).toBe(false);
  });

  it('setAvailable replaces the known set and keeps collected ids', () => {
    const g = new Gems(GEMS);
    g.update(v(0, 5, -99), v(0, 5, -101));
    g.setAvailable([GEMS[1]!]);
    expect(g.total).toBe(1);
    expect(g.update(v(0, 5, -99), v(0, 5, -101))).toEqual([]);
    g.setAvailable(GEMS);
    expect(g.isCollected('a')).toBe(true);
    expect(g.update(v(0, 5, -99), v(0, 5, -101))).toEqual([]);
    expect(g.update(v(50, 5, 1), v(50, 5, -1)).map((x) => x.id)).toEqual(['b']);
  });
});
