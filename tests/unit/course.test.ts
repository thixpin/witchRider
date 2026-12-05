import { describe, expect, it } from 'vitest';
import { WORLD } from '../../src/config/tuning';
import { CollisionWorld } from '../../src/flight/collision';
import { chunkColliders } from '../../src/world/yangon-map';
import { generateWorldLayout } from '../../src/world/world';
import { loadMap } from '../support/yangon';

const { manifest, chunks } = loadMap();

describe('Yangon race course (FR-029, FR-037)', () => {
  const w = generateWorldLayout(WORLD.seed, manifest);
  const rings = w.course.rings;
  const collision = new CollisionWorld([...w.colliders, ...chunks.flatMap((c) => chunkColliders(c, manifest.groundY))]);

  it('has ring indices contiguous from 0 and a course id carrying the map version', () => {
    expect(rings.map((r) => r.index)).toEqual(rings.map((_, i) => i));
    expect(w.course.id).toBe(`yangon-${manifest.version}`);
  });

  it('keeps every ring inside the world and within the altitude band, all over the city map', () => {
    for (const r of rings) {
      expect(w.regionAt(r.center.x, r.center.z), `ring ${r.index}`).toBe('city');
      const above = r.center.y - collision.groundHeight(r.center.x, r.center.z);
      expect(above, `ring ${r.index}`).toBeGreaterThan(r.radius + 3);
      expect(r.center.y).toBeLessThan(WORLD.maxAltitude);
    }
  });

  it('has unit ring normals facing the way the course travels', () => {
    let prev = w.course.spawn.position;
    for (const r of rings) {
      expect(Math.hypot(r.normal.x, r.normal.y, r.normal.z)).toBeCloseTo(1, 2);
      const d = { x: r.center.x - prev.x, z: r.center.z - prev.z };
      expect((d.x * r.normal.x + d.z * r.normal.z) / Math.hypot(d.x, d.z), `ring ${r.index}`).toBeGreaterThan(0.5);
      prev = r.center;
    }
  });

  it('spawns above the central area, clear of obstacles, facing the first ring', () => {
    const s = w.course.spawn;
    expect(Math.hypot(s.position.x, s.position.z)).toBeLessThan(manifest.chunkSize);
    expect(collision.sweep(s.position, s.position, 2).hit).toBe(false);
    const first = rings[0]!;
    const facing = { x: -Math.sin(s.yaw), z: -Math.cos(s.yaw) };
    const to = { x: first.center.x - s.position.x, z: first.center.z - s.position.z };
    expect((facing.x * to.x + facing.z * to.z) / Math.hypot(to.x, to.z)).toBeGreaterThan(0.95);
  });

  it('keeps consecutive rings within a comfortable flying distance', () => {
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1]!.center, b = rings[i]!.center;
      expect(Math.hypot(b.x - a.x, b.z - a.z), `ring ${i}`).toBeLessThan(400);
    }
  });

  it('places every ring low, the ring bottom 3–12 m above the ground (FR-029)', () => {
    for (const r of rings) {
      const bottom = r.center.y - r.radius - collision.groundHeight(r.center.x, r.center.z);
      expect(bottom).toBeGreaterThanOrEqual(3);
      expect(bottom).toBeLessThanOrEqual(12);
    }
  });

  it('weaves close to buildings: several rings within 30 m of one (FR-029)', () => {
    const near = rings.filter((r) => collision.sweep(r.center, r.center, r.radius + 30).hit);
    expect(near.length).toBeGreaterThanOrEqual(5);
  });
});
