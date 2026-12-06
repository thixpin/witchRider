import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildChunk } from '../../src/world/city-chunks';
import { facadeTextures } from '../../src/world/facades';
import { buildLandmark } from '../../src/world/landmarks';
import { buildWater } from '../../src/world/water';
import { buildingTiers, chunkColliders, FACADES, treeColliders, type MapChunk } from '../../src/world/yangon-map';
import { loadMap } from '../support/yangon';

const { manifest, chunks } = loadMap();
const G = manifest.groundY;
const EPS = 0.01;

const busiest = [...chunks].sort((a, b) => b.buildings.length - a.buildings.length)[0]!;
const withHipped = chunks.find((c) => c.buildings.some((b) => b.roof === 1))!;
const withDome = chunks.find((c) => c.buildings.some((b) => b.roof === 2))!;
const withLandmark = chunks.find((c) => c.landmarks.length > 0)!;
const withTower = chunks.find((c) => c.buildings.some((b) => buildingTiers(b).length === 3))!;
const sample: MapChunk[] = [...new Set([busiest, withHipped, withDome, withLandmark, withTower])];
/** Wall boxes of a facade style in drawing order: every tier of every building (FR-042). */
const tiersOf = (c: MapChunk, f: number) => c.buildings.filter((b) => b.facade === f).flatMap((b) => buildingTiers(b).map((t) => ({ ...t, b })));

const meshes = (o: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = [];
  o.traverse((c) => {
    if (c instanceof THREE.Mesh) out.push(c as THREE.Mesh);
  });
  return out;
};
/** Meshes that belong to the chunk itself, not to a landmark group. */
const chunkMeshes = (group: THREE.Group): THREE.Mesh[] => group.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);

/** Calls fn with every world-space vertex of a mesh (each instance for an InstancedMesh). */
function eachVertex(mesh: THREE.Mesh, fn: (v: THREE.Vector3, instance: number) => void): void {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.getAttribute('position');
  const count = mesh instanceof THREE.InstancedMesh ? mesh.count : 1;
  const m = new THREE.Matrix4(), v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    if (mesh instanceof THREE.InstancedMesh) mesh.getMatrixAt(i, m);
    else m.identity();
    m.premultiply(mesh.matrixWorld);
    for (let k = 0; k < pos.count; k++) fn(v.fromBufferAttribute(pos, k).applyMatrix4(m), i);
  }
}

/** Is a world point inside the oriented footprint box (x, z) and at or below the top? */
function inside(f: { x: number; z: number; hx: number; hz: number; angle: number }, top: number, p: THREE.Vector3): boolean {
  const dx = p.x - f.x, dz = p.z - f.z, c = Math.cos(f.angle), s = Math.sin(f.angle);
  const u = dx * c + dz * s, v = -dx * s + dz * c;
  return Math.abs(u) <= f.hx + EPS && Math.abs(v) <= f.hz + EPS && p.y <= top + EPS;
}

describe('facade textures (FR-039)', () => {
  it('makes one small repeating sRGB RGBA texture per facade style, shared between calls', () => {
    const t = facadeTextures();
    expect(t).toHaveLength(FACADES.length);
    for (const tex of t) {
      expect(tex).toBeInstanceOf(THREE.DataTexture);
      expect(tex.image.width * tex.image.height * 4).toBe((tex.image.data as Uint8Array).length);
      expect(tex.wrapS).toBe(THREE.RepeatWrapping);
      expect(tex.wrapT).toBe(THREE.RepeatWrapping);
      expect(tex.colorSpace).toBe(THREE.SRGBColorSpace);
      expect(tex.version).toBeGreaterThan(0);
    }
    expect(new Set(t.map((x) => Array.from(x.image.data as Uint8Array).join())).size).toBe(FACADES.length);
    expect(facadeTextures()).toBe(t);
  });
});

describe('city chunk view (FR-035, FR-039)', () => {
  it('draws one instance per building tier in the mesh of its facade style', () => {
    for (const c of sample) {
      const { group } = buildChunk(c, G, { shadows: false });
      const walls = chunkMeshes(group).filter((m) => m.userData.facade !== undefined);
      for (let f = 0; f < FACADES.length; f++) {
        const n = tiersOf(c, f).length;
        const mesh = walls.find((m) => m.userData.facade === f);
        if (n === 0) expect(mesh).toBeUndefined();
        else expect((mesh as THREE.InstancedMesh).count).toBe(n);
      }
    }
  });

  it('places each wall box on the collider: centre, rotation by the footprint angle, and footprint scale', () => {
   for (const c of [busiest, withTower]) {
    const { group } = buildChunk(c, G, { shadows: false });
    const walls = chunkMeshes(group).filter((m): m is THREE.InstancedMesh => m.userData.facade !== undefined);
    const m = new THREE.Matrix4(), pos = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (const mesh of walls) {
      tiersOf(c, mesh.userData.facade as number).forEach((t, i) => {
        if (i % 7 !== 0 && c === busiest) return;
        mesh.getMatrixAt(i, m); // float32: ~1e-4 m at km-scale coordinates
        m.decompose(pos, q, s);
        const b = t;
        const wall = t.b.roof === 0 ? t.top : t.b.roof === 1 ? 0.8 * t.b.height : 0.75 * t.b.height;
        expect(pos.x).toBeCloseTo(b.x, 3);
        expect(pos.z).toBeCloseTo(b.z, 3);
        expect(pos.y).toBeCloseTo(G - 1 + (wall + 1) / 2, 3);
        const u = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
        expect(u.x).toBeCloseTo(Math.cos(b.angle), 4);
        expect(u.z).toBeCloseTo(Math.sin(b.angle), 4);
        expect(s.x).toBeCloseTo(2 * b.hx, 3);
        expect(s.y).toBeCloseTo(wall + 1, 3);
        expect(s.z).toBeCloseTo(2 * b.hz, 3);
      });
    }
   }
  });

  it('steps towers and tall mid-rise blocks into nested tiers that are exactly their colliders (FR-042)', () => {
    const all = chunks.flatMap((c) => c.buildings);
    const towers = all.filter((b) => b.archetype === 3 && b.roof === 0);
    expect(towers.length).toBeGreaterThan(10);
    for (const b of all) {
      const tiers = buildingTiers(b);
      expect(tiers[0]!.hx).toBe(b.hx);
      expect(Math.max(...tiers.map((t) => t.top))).toBeCloseTo(b.height, 6);
      for (let i = 1; i < tiers.length; i++) {
        expect(tiers[i]!.hx).toBeLessThan(tiers[i - 1]!.hx);
        expect(tiers[i]!.top).toBeGreaterThan(tiers[i - 1]!.top);
      }
    }
    for (const b of towers) expect(buildingTiers(b)).toHaveLength(3);
    // Colliders are the drawn tier boxes, one obb each.
    for (const c of sample) {
      const obbs = chunkColliders(c, G).filter((k) => k.kind === 'obb');
      const boxes = c.buildings.flatMap((b) => buildingTiers(b));
      for (const t of boxes) expect(obbs.some((k) => k.kind === 'obb' && k.x === t.x && k.z === t.z && k.hx === t.hx && k.hz === t.hz && k.y1 === G + t.top)).toBe(true);
    }
  });

  it('keeps every wall and roof inside its footprint box and below the collider top', () => {
    for (const c of sample) {
      const { group } = buildChunk(c, G, { shadows: false });
      for (const mesh of chunkMeshes(group)) {
        const owners = mesh.userData.facade !== undefined
          ? tiersOf(c, mesh.userData.facade as number).map((t) => ({ ...t, height: t.top }))
          : mesh.userData.roof !== undefined
            ? c.buildings.filter((b) => b.roof === mesh.userData.roof)
            : null;
        if (!owners) continue;
        expect((mesh as THREE.InstancedMesh).count).toBe(owners.length);
        eachVertex(mesh, (v, i) => {
          const b = owners[i]!;
          if (!inside(b, G + b.height, v)) expect.fail(`chunk ${c.key} building at ${b.x},${b.z} vertex ${v.toArray().join()}`);
        });
      }
    }
  });

  it('textures walls per floor in metres and paints the top face as roof (shader patch applies)', () => {
    const { group } = buildChunk(busiest, G, { shadows: false });
    const wall = chunkMeshes(group).find((m) => m.userData.facade !== undefined)!;
    const mat = wall.material as THREE.MeshStandardMaterial;
    expect(mat.map).toBe(facadeTextures()[wall.userData.facade as number]);
    const shader = {
      uniforms: {} as Record<string, THREE.IUniform>,
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    };
    mat.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, {} as THREE.WebGLRenderer);
    expect(shader.vertexShader).toContain('vMapUv = vec2( uv.x * max( 1.0, floor( across / 4.0 + 0.5 ) ), ( uv.y * tall - 1.0 ) / 3.2 )');
    expect(shader.vertexShader).toContain('vRoof');
    expect(shader.fragmentShader).toContain('if ( vRoof > 0.5 ) diffuseColor.rgb = roofColour;');
    expect(shader.uniforms.roofColour).toBeDefined();
  });

  it('uses at most one draw object per facade style and roof kind plus streets and props', { timeout: 120_000 }, () => {
    for (const c of chunks) {
      const view = buildChunk(c, G, { shadows: false });
      const group = view.group;
      const styles = new Set(c.buildings.map((b) => b.facade)).size;
      expect(chunkMeshes(group).length, c.key).toBeLessThanOrEqual(styles + 2 + 2);
      view.dispose();
    }
  });

  it('merges a chunk’s sidewalks, roads and lane paint into one flat vertex-coloured mesh just above the ground', () => {
    const c = chunks.find((x) => x.streets.some((s) => s.kind === 'major'))!;
    const { group } = buildChunk(c, G, { shadows: false });
    const streets = chunkMeshes(group).filter((m) => m.userData.streets === true);
    expect(streets).toHaveLength(1);
    const quads = streets[0]!.geometry.getAttribute('position').count / 4;
    const sidewalks = c.streets.filter((s) => s.kind !== 'alley').length;
    expect(quads).toBeGreaterThan(c.streets.length + sidewalks);
    expect(streets[0]!.geometry.getAttribute('color')).toBeDefined();
    const box = new THREE.Box3().setFromObject(streets[0]!);
    expect(box.min.y).toBeCloseTo(G + 0.03, 5);
    expect(box.max.y).toBeCloseTo(G + 0.08, 5);
    const n = streets[0]!.geometry.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBe(1);
  });

  it('frees its geometries and empties the group on dispose, but keeps the shared textures', () => {
    const view = buildChunk(withLandmark, G, { shadows: true });
    const group = view.group;
    const all = meshes(group);
    expect(all.length).toBeGreaterThan(0);
    const spies = all.map((m) => vi.spyOn(m.geometry, 'dispose'));
    const texSpies = facadeTextures().map((t) => vi.spyOn(t, 'dispose'));
    view.dispose();
    for (const s of spies) expect(s).toHaveBeenCalled();
    for (const s of texSpies) expect(s).not.toHaveBeenCalled();
    expect(group.children).toHaveLength(0);
  });
});

describe('landmarks (FR-040)', () => {
  const landmarks = chunks.flatMap((c) => c.landmarks);

  it('draws trees, lamps and signboards as one mesh per chunk; tree trunks and crowns sit inside their colliders (FR-044)', () => {
    const c = [...chunks].sort((a, b) => b.trees.length - a.trees.length)[0]!;
    const { group } = buildChunk(c, G, { shadows: false });
    const props = chunkMeshes(group).filter((m) => m.userData.props === true);
    expect(props).toHaveLength(1);
    const cyl = c.trees.flatMap((t) => treeColliders(t, G));
    // Every vertex within a tree's reach must sit inside one of that chunk's tree cylinders.
    eachVertex(props[0]!, (v) => {
      const near = c.trees.find((t) => Math.hypot(v.x - t.x, v.z - t.z) <= t.radius + 0.01 && v.y > G - 0.01 && v.y <= G + t.height + 0.01);
      if (!near) return;
      const ok = cyl.some((k) => k.kind === 'cylinder' && Math.hypot(v.x - k.x, v.z - k.z) <= k.radius + 0.01 && v.y >= k.y0 - 0.01 && v.y <= k.y1 + 0.01);
      if (!ok) expect.fail(`tree vertex ${v.toArray().join()} outside its colliders`);
    });
  });

  it('draws every landmark inside its footprint and height', () => {
    expect(landmarks.length).toBeGreaterThanOrEqual(5);
    for (const l of landmarks) {
      const group = buildLandmark(l, G);
      expect(meshes(group).length).toBeGreaterThan(0);
      for (const mesh of meshes(group)) {
        eachVertex(mesh, (v) => {
          if (!inside(l, G + l.height, v)) expect.fail(`${l.name} vertex ${v.toArray().join()}`);
        });
      }
      const box = new THREE.Box3().setFromObject(group);
      expect(box.max.y).toBeGreaterThan(G + 0.9 * l.height);
    }
  });

  it('gilds the pagodas', () => {
    const stupa = landmarks.find((l) => l.kind === 'stupa')!;
    const mats = meshes(buildLandmark(stupa, G)).map((m) => m.material as THREE.MeshStandardMaterial);
    expect(mats.some((m) => m.metalness > 0.3)).toBe(true);
  });
});

describe('water (R-21)', () => {
  it('lays the water polygons flat at their world x, z just above the ground', () => {
    const water = buildWater(manifest.water, G);
    const mesh = water.mesh;
    const pts = manifest.water.flat();
    const box = new THREE.Box3().setFromObject(mesh);
    expect(box.min.x).toBeCloseTo(Math.min(...pts.map((p) => p[0])), 3);
    expect(box.max.x).toBeCloseTo(Math.max(...pts.map((p) => p[0])), 3);
    expect(box.min.z).toBeCloseTo(Math.min(...pts.map((p) => p[1])), 3);
    expect(box.max.z).toBeCloseTo(Math.max(...pts.map((p) => p[1])), 3);
    expect(box.min.y).toBeCloseTo(G + 0.05, 5);
    expect(box.max.y).toBeCloseTo(G + 0.05, 5);
    const spy = vi.spyOn(mesh.geometry, 'dispose');
    water.dispose();
    expect(spy).toHaveBeenCalled();
  });

  it('places an asymmetric polygon at the right x, z and faces up', () => {
    const { mesh } = buildWater([[[10, 100], [30, 100], [10, 140]]], 2);
    const box = new THREE.Box3().setFromObject(mesh);
    expect(box.min.toArray()).toEqual([10, 2.05, 100].map((x) => expect.closeTo(x, 5) as number));
    expect(box.max.toArray()).toEqual([30, 2.05, 140].map((x) => expect.closeTo(x, 5) as number));
    // The corner at (10, 140) exists, (30, 140) does not.
    const pos = mesh.geometry.getAttribute('position');
    const corners = Array.from({ length: pos.count }, (_, i) => [pos.getX(i), pos.getZ(i)].map(Math.round).join());
    expect(corners).toContain('10,140');
    expect(corners).not.toContain('30,140');
    const n = mesh.geometry.getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(n.getY(i)).toBeCloseTo(1, 5);
  });
});
