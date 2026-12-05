import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildLandmark } from '../../src/world/landmarks';
import { stupaBands, stupaLayout, stupaParts, stupaProfile } from '../../src/world/stupa';
import { CollisionWorld, type Collider } from '../../src/flight/collision';
import type { Vec3 } from '../../src/flight/flight-state';
import { HUNT } from '../../src/gameplay/ring-hunt';
import { PATH_MARGIN, RING_MARGIN } from '../../src/world/course';
import { chunkColliders, courseFromManifest, partCollider, type LandmarkPart, type MapLandmark } from '../../src/world/yangon-map';
import { loadMap } from '../support/yangon';

const G = 2;
const { manifest, chunks } = loadMap();
const mapStupas = chunks.flatMap((c) => c.landmarks).filter((l) => l.kind === 'stupa');
const synthetic: MapLandmark = { id: 1, name: 'Test Stupa', kind: 'stupa', x: 120, z: -40, hx: 30, hz: 18, angle: 0.6, height: 50 };
const cases = [...mapStupas, synthetic];

/** Footprint-local (u, v) of a world point. */
function local(l: MapLandmark, x: number, z: number): { u: number; v: number } {
  const c = Math.cos(l.angle), s = Math.sin(l.angle);
  return { u: (x - l.x) * c + (z - l.z) * s, v: -(x - l.x) * s + (z - l.z) * c };
}

/** Profile radius at height y (largest where a step puts two points at one height). */
function radiusAt(profile: { y: number; r: number }[], y: number): number {
  let r = 0;
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i]!, b = profile[i + 1]!;
    if (y < a.y || y > b.y) continue;
    r = Math.max(r, b.y === a.y ? Math.max(a.r, b.r) : a.r + ((b.r - a.r) * (y - a.y)) / (b.y - a.y));
  }
  return r;
}

const rounds = (parts: LandmarkPart[]) => parts.filter((p): p is Extract<LandmarkPart, { radius: number }> => p.shape !== 'box');

it('uses the real Shwedagon Pagoda from the baked map', () => {
  expect(mapStupas.some((l) => l.name.includes('Shwedagon'))).toBe(true);
});

describe('stupaProfile (FR-043, R-22)', () => {
  const H = 94, R = 33;
  const profile = stupaProfile(H, R);

  it('rises from the ground to a point at the full height', () => {
    expect(profile[0]!.y).toBe(0);
    for (let i = 1; i < profile.length; i++) expect(profile[i]!.y).toBeGreaterThanOrEqual(profile[i - 1]!.y);
    expect(profile.at(-1)!.y).toBeCloseTo(H, 6);
    expect(profile.at(-1)!.r).toBeLessThan(0.01);
    expect(Math.max(...profile.map((p) => p.r))).toBeCloseTo(R, 6);
  });

  it('has the Shwedagon sequence: plinth, octagonal base, bell in the middle third, long tapering spire', () => {
    const bands = stupaBands(H, R);
    const names = bands.map((b) => b.name);
    for (const n of ['terrace', 'octagon', 'ring', 'bell', 'molding', 'bowl', 'lotus', 'bud', 'hti', 'vane', 'orb']) {
      expect(names.some((x) => x.startsWith(n)), n).toBe(true);
    }
    expect(bands.filter((b) => b.name.startsWith('terrace')).every((b) => b.sides === 4)).toBe(true);
    expect(bands.filter((b) => b.name.startsWith('octagon')).every((b) => b.sides === 8)).toBe(true);
    const bell = bands.filter((b) => b.name.startsWith('bell')).flatMap((b) => b.points);
    const bellR = Math.max(...bell.map((p) => p.r));
    const above = bands.filter((b) => !b.name.startsWith('terrace') && !b.name.startsWith('octagon') && !b.name.startsWith('bell'));
    for (const b of above) for (const p of b.points) expect(p.r, b.name).toBeLessThanOrEqual(bellR);
    expect(bell[0]!.y).toBeGreaterThan(0.2 * H);
    expect(bell.at(-1)!.y).toBeLessThan(0.62 * H);
    const spireStart = bands.find((b) => b.name.startsWith('lotus'))!.points[0]!.y;
    expect(spireStart).toBeLessThan(0.67 * H);
    // Bands are contiguous, so a band's colliders cover every segment of the profile.
    for (let i = 1; i < bands.length; i++) expect(bands[i]!.points[0]!.y).toBe(bands[i - 1]!.points.at(-1)!.y);
  });
});

describe('stupaParts colliders (FR-043)', () => {
  for (const l of cases) {
    describe(l.name, () => {
      const parts = stupaParts(l, G);
      const layout = stupaLayout(l, G);

      it('works as colliders and stays inside the footprint and height', () => {
        for (const p of parts) {
          const c = partCollider(p);
          if (c.kind !== 'obb' && c.kind !== 'cylinder') expect.fail('stupa parts are obb or cylinder colliders');
          else expect(c.y1).toBeGreaterThan(c.y0);
          const { u, v } = local(l, p.x, p.z);
          const [eu, ev] = p.shape === 'box' ? [p.hx, p.hz] : [p.radius, p.radius];
          expect(Math.abs(u) + eu, p.shape).toBeLessThanOrEqual(l.hx + 0.01);
          expect(Math.abs(v) + ev, p.shape).toBeLessThanOrEqual(l.hz + 0.01);
          expect(p.y1).toBeLessThanOrEqual(G + l.height + 0.01);
        }
        expect(parts.filter((p) => p.shape === 'box')).toHaveLength(1);
        expect(layout.shrines.length).toBeGreaterThanOrEqual(12);
      });

      it('encloses the drawn profile: at every height the surface radius ≤ a covering cylinder', () => {
        const profile = stupaProfile(layout.height, layout.baseRadius);
        const main = rounds(parts).filter((p) => Math.hypot(p.x - l.x, p.z - l.z) < 1e-6);
        for (let i = 0; i <= 2000; i++) {
          const y = (layout.height * i) / 2000;
          const r = radiusAt(profile, y);
          const cover = main.filter((p) => p.y0 <= layout.baseY + y + 1e-9 && p.y1 >= layout.baseY + y - 1e-9);
          expect(cover.length, `y=${y}`).toBeGreaterThan(0);
          expect(r, `y=${y}`).toBeLessThanOrEqual(Math.max(...cover.map((p) => p.radius)) + 1e-9);
        }
      });

      it('keeps the shrines on the platform, clear of the main stupa and of each other', () => {
        const main = rounds(parts).filter((p) => Math.hypot(p.x - l.x, p.z - l.z) < 1e-6);
        const mainR = Math.max(...main.map((p) => p.radius));
        const shrines = rounds(parts).filter((p) => !main.includes(p));
        expect(shrines).toHaveLength(layout.shrines.length);
        for (const s of shrines) {
          expect(Math.hypot(s.x - l.x, s.z - l.z) - s.radius).toBeGreaterThan(mainR + 1);
          expect(s.y0).toBeCloseTo(layout.baseY, 6);
          for (const o of shrines) if (o !== s) expect(Math.hypot(s.x - o.x, s.z - o.z)).toBeGreaterThan(s.radius + o.radius);
        }
      });

      it('is deterministic', () => {
        expect(stupaParts(l, G)).toEqual(parts);
        expect(stupaProfile(50, 10)).toEqual(stupaProfile(50, 10));
      });
    });
  }
});

describe('buildLandmark for a stupa (FR-043)', () => {
  for (const l of cases) {
    it(`${l.name}: ≤ 4 meshes, inside the footprint and height, enclosed by its colliders`, () => {
      const group = buildLandmark(l, G);
      group.updateMatrixWorld(true);
      const meshes: THREE.Mesh[] = [];
      group.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o as THREE.Mesh); });
      expect(meshes.length).toBeGreaterThanOrEqual(2);
      expect(meshes.length).toBeLessThanOrEqual(4);
      expect(meshes.some((m) => (m.material as THREE.MeshStandardMaterial).metalness > 0.3)).toBe(true);

      const parts = stupaParts(l, G);
      const v = new THREE.Vector3();
      let top = -Infinity;
      for (const mesh of meshes) {
        const pos = mesh.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
          top = Math.max(top, v.y);
          const { u, v: w } = local(l, v.x, v.z);
          if (Math.abs(u) > l.hx + 0.01 || Math.abs(w) > l.hz + 0.01 || v.y > G + l.height + 0.01 || v.y < G - 1.01) {
            expect.fail(`${l.name} vertex ${v.toArray().join()}`);
          }
          const eps = 1e-3; // float32 vertex positions at world coordinates of hundreds of metres
          const enclosed = parts.some((p) => {
            if (v.y < p.y0 - eps || v.y > p.y1 + eps) return false;
            if (p.shape !== 'box') return Math.hypot(v.x - p.x, v.z - p.z) <= p.radius + eps;
            const q = local({ ...l, x: p.x, z: p.z, angle: p.angle }, v.x, v.z);
            return Math.abs(q.u) <= p.hx + eps && Math.abs(q.v) <= p.hz + eps;
          });
          if (!enclosed) expect.fail(`${l.name} vertex outside colliders ${v.toArray().join()}`);
        }
      }
      expect(top).toBeGreaterThan(G + 0.99 * l.height);
    });
  }

  it('faces the lathe outward (front faces point away from the axis)', () => {
    const group = buildLandmark(synthetic, G);
    group.updateMatrixWorld(true);
    const layout = stupaLayout(synthetic, G);
    const meshes: THREE.Mesh[] = [];
    group.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o as THREE.Mesh); });
    const geo = meshes.find((m) => m.position.x === synthetic.x && m.position.z === synthetic.z && m.position.y === layout.baseY)!.geometry;
    const pos = geo.getAttribute('position'), index = geo.getIndex();
    const at = (i: number): number => (index ? index.getX(i) : i);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    let outward = 0, inward = 0;
    for (let i = 0; i < (index ? index.count : pos.count); i += 3) {
      a.fromBufferAttribute(pos, at(i)); b.fromBufferAttribute(pos, at(i + 1)); c.fromBufferAttribute(pos, at(i + 2));
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      const centre = a.clone().add(b).add(c).divideScalar(3);
      const radial = n.x * centre.x + n.z * centre.z;
      if (Math.abs(radial) < 1e-9) continue;
      if (radial > 0) outward++; else inward++;
    }
    expect(outward).toBeGreaterThan(10 * inward);
  });

  it('shades the square and octagonal tiers flat (per-triangle normals agree) and the rest smooth', () => {
    const layout = stupaLayout(synthetic, G);
    const stupa = buildLandmark(synthetic, G).children.find((m) => m.position.y === layout.baseY) as THREE.Mesh;
    const pos = stupa.geometry.getAttribute('position'), normal = stupa.geometry.getAttribute('normal');
    const octTop = stupaBands(layout.height, layout.baseRadius).filter((b) => b.sides < 32).at(-1)!.points.at(-1)!.y;
    let flat = 0, smooth = 0;
    for (let i = 0; i < pos.count; i += 3) {
      const ys = [0, 1, 2].map((k) => pos.getY(i + k));
      const n = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(normal, i + k));
      const same = n[0]!.distanceTo(n[1]!) < 1e-6 && n[0]!.distanceTo(n[2]!) < 1e-6;
      if (ys.every((y) => y < octTop - 1e-3)) expect(same).toBe(true);
      if (same) flat++; else smooth++;
    }
    expect(flat).toBeGreaterThan(0);
    expect(smooth).toBeGreaterThan(0);
  });
});

describe('baked rings, gems and course keep 3 m from the stupa colliders (FR-043)', () => {
  // The map's colliders as they will be once stupaParts replaces the 'stupa' case of landmarkParts.
  const g = manifest.groundY;
  const colliders: Collider[] = chunks.flatMap((c) => [
    ...chunkColliders({ ...c, landmarks: c.landmarks.filter((l) => l.kind !== 'stupa') }, g),
    ...c.landmarks.filter((l) => l.kind === 'stupa').flatMap((l) => stupaParts(l, g).map(partCollider)),
  ]);
  const world = new CollisionWorld([...colliders, { kind: 'heightfield', heightAt: () => g }]);
  const clear = (p: Vec3): boolean => !world.sweep(p, p, RING_MARGIN).hit;
  const circle = (c: Vec3, nx: number, nz: number, r: number, n = 16): Vec3[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return { x: c.x - nz * Math.cos(a) * r, y: c.y + Math.sin(a) * r, z: c.z + nx * Math.cos(a) * r };
    });

  it('hunt rings', () => {
    const bad = chunks.flatMap((c) => c.rings).filter((s) => !circle({ x: s.x, y: g + HUNT.ringBottom + s.r, z: s.z }, s.dx, s.dz, s.r).every(clear));
    expect(bad).toEqual([]);
  });

  it('gems', () => {
    for (const gem of chunks.flatMap((c) => c.gems)) expect(clear(gem), gem.id).toBe(true);
  });

  it('race course rings and legs', () => {
    const course = courseFromManifest(manifest);
    let prev: Vec3 = course.spawn.position;
    for (const ring of course.rings) {
      expect(circle(ring.center, ring.normal.x, ring.normal.z, ring.radius).every(clear), `ring ${ring.index}`).toBe(true);
      expect(world.sweep(prev, ring.center, PATH_MARGIN).hit, `leg to ring ${ring.index}`).toBe(false);
      prev = ring.center;
    }
  });
});
