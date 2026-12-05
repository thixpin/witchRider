import { describe, expect, it } from 'vitest';
import { generateWorldLayout, type WorldLayout } from '../../src/world/world';

/** FNV-1a over every generated transform (rounded to mm) plus a terrain height grid. */
function layoutHash(w: WorldLayout): string {
  let h = 0x811c9dc5;
  const add = (n: number): void => {
    const v = Math.round(n * 1000);
    for (let i = 0; i < 4; i++) {
      h ^= (v >>> (i * 8)) & 0xff;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  };
  for (const b of w.buildings) [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].forEach(add);
  for (const t of w.trees) [t.x, t.z, t.y, t.height, t.radius].forEach(add);
  for (const c of w.clouds) [c.x, c.y, c.z, c.scale].forEach(add);
  for (const r of w.course.rings) [r.index, r.center.x, r.center.y, r.center.z, r.normal.x, r.normal.y, r.normal.z, r.radius].forEach(add);
  [w.course.spawn.position.x, w.course.spawn.position.y, w.course.spawn.position.z, w.course.spawn.yaw].forEach(add);
  for (let x = -2000; x <= 2000; x += 100) for (let z = -2000; z <= 2000; z += 100) add(w.heightAt(x, z));
  return h.toString(16);
}

describe('seeded world', () => {
  it('same seed gives an identical layout hash', () => {
    expect(layoutHash(generateWorldLayout(1234))).toBe(layoutHash(generateWorldLayout(1234)));
  });

  it('different seeds give different layouts', () => {
    expect(layoutHash(generateWorldLayout(1234))).not.toBe(layoutHash(generateWorldLayout(98765)));
  });

  it('generates every kind of scenery', () => {
    const w = generateWorldLayout(1234);
    expect(w.buildings.length).toBeGreaterThan(50);
    expect(w.trees.length).toBeGreaterThan(200);
    expect(w.clouds.length).toBeGreaterThan(10);
    expect(w.course.rings.length).toBeGreaterThanOrEqual(10);
  });
});
