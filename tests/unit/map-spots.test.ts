import { describe, expect, it } from 'vitest';
import { CollisionWorld, type Collider } from '../../src/flight/collision';
import type { Vec3 } from '../../src/flight/flight-state';
import { HUNT } from '../../src/gameplay/ring-hunt';
import { PATH_MARGIN, RING_MARGIN } from '../../src/world/course';
import { chunkColliders, courseFromManifest, landmarkParts } from '../../src/world/yangon-map';
import { loadMap } from '../support/yangon';

const { manifest, chunks } = loadMap();
const g = manifest.groundY;
const colliders: Collider[] = chunks.flatMap((c) => chunkColliders(c, g));
const world = new CollisionWorld([...colliders, { kind: 'heightfield', heightAt: () => g }]);

/** Points on a ring's circle; the ring plane is perpendicular to (nx, 0, nz). */
function circle(center: Vec3, nx: number, nz: number, r: number, n = 16): Vec3[] {
  const ax = -nz, az = nx;
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return { x: center.x + ax * Math.cos(a) * r, y: center.y + Math.sin(a) * r, z: center.z + az * Math.cos(a) * r };
  });
}
const clear = (p: Vec3, r: number): boolean => !world.sweep(p, p, r).hit;

describe('Yangon ring spots, gems and course clearance (FR-036 – FR-038, FR-040, SC-012)', () => {
  it('every hunt ring at every spot keeps ≥ 3 m from all colliders, landmarks included', () => {
    const spots = chunks.flatMap((c) => c.rings);
    expect(spots.length).toBeGreaterThan(1000);
    const bad = spots.filter((s) => {
      const center = { x: s.x, y: g + HUNT.ringBottom + s.r, z: s.z };
      return !circle(center, s.dx, s.dz, s.r).every((p) => clear(p, RING_MARGIN));
    });
    expect(bad).toEqual([]);
  });

  it('marks narrow-gap rings by clear width and has some in the map', () => {
    const spots = chunks.flatMap((c) => c.rings);
    const narrow = spots.filter((s) => s.width <= HUNT.narrowWidth);
    expect(narrow.length).toBeGreaterThan(50);
    for (const s of spots) {
      expect(s.r).toBeGreaterThanOrEqual(4);
      expect(s.r).toBeLessThanOrEqual(10);
      expect(2 * (s.r + RING_MARGIN)).toBeLessThanOrEqual(s.width + 0.2);
    }
  });

  it('every gem keeps ≥ 3 m from colliders, sits 3–10 m above the ground and is spread over the map', () => {
    const gems = chunks.flatMap((c) => c.gems);
    expect(gems.length).toBe(manifest.gemCount);
    expect(gems.length).toBeGreaterThanOrEqual(30);
    for (const gem of gems) {
      expect(clear(gem, RING_MARGIN), gem.id).toBe(true);
      expect(gem.y - g).toBeGreaterThanOrEqual(3);
      expect(gem.y - g).toBeLessThanOrEqual(10);
    }
    expect(new Set(gems.map((x) => x.id)).size).toBe(gems.length);
  });

  it('the race course is low, clear and flyable in straight legs (FR-029, FR-037)', () => {
    const course = courseFromManifest(manifest);
    expect(course.id).toBe(`yangon-${manifest.version}`);
    expect(course.rings).toHaveLength(20);
    let prev: Vec3 = course.spawn.position;
    for (const ring of course.rings) {
      const bottom = ring.center.y - ring.radius - g;
      expect(bottom).toBeGreaterThanOrEqual(3);
      expect(bottom).toBeLessThanOrEqual(12);
      expect(circle(ring.center, ring.normal.x, ring.normal.z, ring.radius).every((p) => clear(p, RING_MARGIN)), `ring ${ring.index}`).toBe(true);
      expect(world.sweep(prev, ring.center, PATH_MARGIN).hit, `leg to ring ${ring.index}`).toBe(false);
      prev = ring.center;
    }
  });

  it('draws and collides landmarks inside their footprints, with the named landmarks present (FR-040)', () => {
    const landmarks = chunks.flatMap((c) => c.landmarks);
    for (const name of ['Shwedagon Pagoda', 'Sule Pagoda', 'Holy Trinity Cathedral', 'Yangon Central Railway Station', 'Sakura Tower']) {
      expect(landmarks.map((l) => l.name)).toContain(name);
    }
    for (const l of landmarks) {
      const c = Math.cos(l.angle), s = Math.sin(l.angle);
      for (const p of landmarkParts(l, g)) {
        const u = (p.x - l.x) * c + (p.z - l.z) * s, v = -(p.x - l.x) * s + (p.z - l.z) * c;
        const [eu, ev] = p.shape === 'box' ? [p.hx, p.hz] : [p.radius, p.radius];
        expect(Math.abs(u) + eu, `${l.name} ${p.shape}`).toBeLessThanOrEqual(l.hx + 0.01);
        expect(Math.abs(v) + ev, `${l.name} ${p.shape}`).toBeLessThanOrEqual(l.hz + 0.01);
        expect(p.y1).toBeLessThanOrEqual(g + l.height + 0.01);
      }
    }
  });
});
