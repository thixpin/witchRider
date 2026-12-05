import { describe, expect, it } from 'vitest';
import { WORLD } from '../../src/config/tuning';
import { generateWorldLayout, type WorldLayout } from '../../src/world/world';
import { loadMap } from '../support/yangon';

const { manifest } = loadMap();
const layout = (seed: number): WorldLayout => generateWorldLayout(seed, manifest);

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
  for (const t of w.trees) [t.x, t.z, t.y, t.height, t.radius].forEach(add);
  for (const c of w.clouds) [c.x, c.y, c.z, c.scale].forEach(add);
  for (const r of w.course.rings) [r.index, r.center.x, r.center.y, r.center.z, r.normal.x, r.normal.y, r.normal.z, r.radius].forEach(add);
  [w.course.spawn.position.x, w.course.spawn.position.y, w.course.spawn.position.z, w.course.spawn.yaw].forEach(add);
  for (let x = -WORLD.half; x <= WORLD.half; x += 300) for (let z = -WORLD.half; z <= WORLD.half; z += 300) add(w.heightAt(x, z));
  return h.toString(16);
}

describe('seeded world', () => {
  it('same seed gives an identical layout hash', () => {
    expect(layoutHash(layout(1234))).toBe(layoutHash(layout(1234)));
  });

  it('different seeds give different layouts', () => {
    expect(layoutHash(layout(1234))).not.toBe(layoutHash(layout(98765)));
  });

  it('generates every kind of scenery', () => {
    const w = layout(1234);
    expect(w.trees.length).toBeGreaterThan(200);
    expect(w.clouds.length).toBeGreaterThan(10);
    expect(w.course.rings.length).toBeGreaterThanOrEqual(10);
  });

  it('is 12 km across with the flat Yangon map at the centre and the outskirts around it (FR-032)', () => {
    const w = layout(1234);
    expect(WORLD.size).toBe(12_000);
    expect(w.regionAt(0, 0)).toBe('city');
    expect(w.heightAt(0, 0)).toBe(manifest.groundY);
    expect(w.heightAt(manifest.bounds.maxX - 10, manifest.bounds.maxZ - 10)).toBe(manifest.groundY);
    for (const region of ['forest', 'riverValley', 'mountains'] as const) {
      let found = false;
      for (let x = -5800; x <= 5800 && !found; x += 100) for (let z = -5800; z <= 5800 && !found; z += 100) found = w.regionAt(x, z) === region;
      expect(found, region).toBe(true);
    }
    // No tree grows on the city map.
    expect(w.trees.filter((t) => w.regionAt(t.x, t.z) === 'city')).toEqual([]);
  });
});
