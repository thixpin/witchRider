import { describe, expect, it } from 'vitest';
import { WORLD } from '../../src/config/tuning';
import { CollisionWorld } from '../../src/flight/collision';
import { generateWorldLayout } from '../../src/world/world';

const SEEDS = [1234, 98765, 42];

describe.each(SEEDS)('course for seed %i', (seed) => {
  const w = generateWorldLayout(seed);
  const rings = w.course.rings;
  const collision = new CollisionWorld(w.colliders);

  it('has ring indices contiguous from 0', () => {
    expect(rings.map((r) => r.index)).toEqual(rings.map((_, i) => i));
  });

  it('keeps every ring inside the world, clear of the edge warning zone and within the altitude band', () => {
    const limit = WORLD.half - WORLD.edgeWarning;
    for (const r of rings) {
      expect(Math.abs(r.center.x), `ring ${r.index}`).toBeLessThan(limit);
      expect(Math.abs(r.center.z), `ring ${r.index}`).toBeLessThan(limit);
      const above = r.center.y - collision.groundHeight(r.center.x, r.center.z);
      expect(above, `ring ${r.index}`).toBeGreaterThan(r.radius + WORLD.minAltitude);
      expect(r.center.y, `ring ${r.index}`).toBeLessThan(WORLD.maxAltitude);
    }
  });

  it('keeps every ring clear of buildings, trees and terrain', () => {
    for (const r of rings) {
      expect(collision.sweep(r.center, r.center, r.radius).hit, `ring ${r.index}`).toBe(false);
    }
  });

  it('has unit ring normals pointing roughly towards the next ring', () => {
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i]!;
      expect(Math.hypot(r.normal.x, r.normal.y, r.normal.z)).toBeCloseTo(1, 6);
      const next = rings[i + 1];
      if (!next) continue;
      const d = { x: next.center.x - r.center.x, y: next.center.y - r.center.y, z: next.center.z - r.center.z };
      const dot = (d.x * r.normal.x + d.y * r.normal.y + d.z * r.normal.z) / Math.hypot(d.x, d.y, d.z);
      expect(dot, `ring ${i}`).toBeGreaterThan(0.5);
    }
  });

  it('spawns clear of obstacles, facing the first ring', () => {
    const s = w.course.spawn;
    expect(collision.sweep(s.position, s.position, 2).hit).toBe(false);
    const first = rings[0]!;
    // Yaw 0 faces -Z; positive yaw turns left.
    const facing = { x: -Math.sin(s.yaw), z: -Math.cos(s.yaw) };
    const to = { x: first.center.x - s.position.x, z: first.center.z - s.position.z };
    expect((facing.x * to.x + facing.z * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(0.95);
  });

  it('keeps consecutive rings within a comfortable flying distance', () => {
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1]!.center, b = rings[i]!.center;
      expect(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), `ring ${i}`).toBeLessThan(900);
    }
  });

  it('guides the player through the city, river valley, forest and mountains', () => {
    const visited = new Set(rings.map((r) => w.regionAt(r.center.x, r.center.z)));
    for (const region of ['city', 'riverValley', 'forest', 'mountains'] as const) expect(visited.has(region), region).toBe(true);
  });
});
