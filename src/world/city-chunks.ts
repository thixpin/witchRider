import * as THREE from 'three';
import { facadeTextures, FLOOR_HEIGHT, TILE_WIDTH } from './facades';
import { buildLandmark } from './landmarks';
import { buildingTiers, FACADES, type BuildingTier, type MapBuilding, type MapChunk, type MapStreet } from './yangon-map';

/** Wall tint palettes and flat-roof colour per FACADES entry. */
const STYLE: { palette: number[]; roof: number }[] = [
  { palette: [0xe8d9b0, 0xd9c7a0, 0xf0e6cf, 0xe3c9a6, 0xcfd8c4, 0xe6c3b4], roof: 0x8d8a83 },
  { palette: [0xf2ead8, 0xe9dcc0, 0xf4e3c8, 0xd8cdb8], roof: 0x9a5b45 },
  { palette: [0xd0dbe4, 0xc4ced8, 0xdde2e6], roof: 0x6c737a },
  { palette: [0xd9d2c5, 0xe0c8b0, 0xc9cfc4, 0xe6dccb, 0xd4c1a8], roof: 0x77726b },
  { palette: [0xbdb6aa, 0xc9c1b3, 0xa9a49a, 0xd2cabb], roof: 0x8a857c },
];
const HIPPED_COLOURS = [0x9a5b45, 0x8b4a3c, 0x7a6a5a, 0x6d5f55];
const DOME_COLOURS = [0xd9a520, 0xeee8dc, 0x5f8a6a];
const STREET_WIDTH: Record<MapStreet['kind'], number> = { major: 14, minor: 8, alley: 4 };

/** Fraction of the height that is wall, per ROOFS entry; the rest is roof. */
const WALL_SHARE = [1, 0.8, 0.75];

const pick = (b: MapBuilding, list: number[]): number => list[Math.abs(Math.round(b.x * 7 + b.z * 13)) % list.length]!;

/*
 * Walls use the unit box's UVs (0..1 across each face) scaled by the instance's own size, read back from
 * the instance matrix columns, so windows repeat every 4 m and every 3.2 m floor from street level
 * whatever the building's size. The top face (normal +Y) is painted the flat-roof colour instead.
 */
function wallMaterial(facade: number): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ map: facadeTextures()[facade]!, roughness: 0.85 });
  const roofColour = new THREE.Color(STYLE[facade]!.roof);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.roofColour = { value: roofColour };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vRoof;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
#if defined( USE_INSTANCING ) && defined( USE_MAP )
  float across = abs( normal.x ) > 0.5 ? length( instanceMatrix[ 2 ].xyz ) : length( instanceMatrix[ 0 ].xyz );
  float tall = length( instanceMatrix[ 1 ].xyz );
  vMapUv = vec2( uv.x * max( 1.0, floor( across / ${TILE_WIDTH.toFixed(1)} + 0.5 ) ), ( uv.y * tall - 1.0 ) / ${FLOOR_HEIGHT.toFixed(1)} );
#endif
vRoof = normal.y > 0.5 ? 1.0 : 0.0;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRoof;\nuniform vec3 roofColour;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif ( vRoof > 0.5 ) diffuseColor.rgb = roofColour;');
  };
  material.customProgramCacheKey = () => 'witchrider-facade-wall';
  return material;
}

let shared: { walls: THREE.MeshStandardMaterial[]; roof: THREE.MeshStandardMaterial; streets: THREE.MeshStandardMaterial; props: THREE.MeshStandardMaterial } | null = null;

/** Materials are shared by all chunks (one shader program), so chunk disposal leaves them alone. */
function materials(): NonNullable<typeof shared> {
  shared ??= {
    walls: FACADES.map((_, i) => wallMaterial(i)),
    roof: new THREE.MeshStandardMaterial({ roughness: 0.7 }),
    streets: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    props: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
  };
  return shared;
}

/** Unit roof shapes spanning y 0..1 inside the unit square (±0.5). */
function roofGeometry(roof: number): THREE.BufferGeometry {
  return roof === 1
    ? new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0)
    : new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1);
}

/** Colours of the street layers: sidewalk, asphalt by kind, lane paint. */
const PAVEMENT = 0x8f8a80, ASPHALT: Record<MapStreet['kind'], number> = { major: 0x2b2b30, minor: 0x36363b, alley: 0x5d574d }, PAINT = 0xe8e2c8;

/**
 * Streets as one vertex-coloured mesh (FR-044 "richer streets"): sidewalks under major and minor roads, the
 * asphalt, and dashed centre lines on major roads, each layer a little higher so none of them flicker.
 */
function streetGeometry(streets: MapStreet[], y: number): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  const c = new THREE.Color();
  const quad = (x0: number, z0: number, x1: number, z1: number, half: number, yy: number, colour: number): void => {
    const len = Math.hypot(x1 - x0, z1 - z0) || 1;
    const px = (-(z1 - z0) / len) * half, pz = ((x1 - x0) / len) * half;
    const o = pos.length / 3;
    pos.push(x0 + px, yy, z0 + pz, x0 - px, yy, z0 - pz, x1 - px, yy, z1 - pz, x1 + px, yy, z1 + pz);
    c.setHex(colour);
    for (let k = 0; k < 4; k++) col.push(c.r, c.g, c.b);
    // (p0+p, p0-p, p1-p) is clockwise seen from above when p is d rotated +90°; reverse it to face +Y.
    index.push(o, o + 2, o + 1, o, o + 3, o + 2);
  };
  for (const s of streets) if (s.kind !== 'alley') quad(s.x0, s.z0, s.x1, s.z1, STREET_WIDTH[s.kind] / 2 + 1.5, y - 0.03, PAVEMENT);
  for (const s of streets) quad(s.x0, s.z0, s.x1, s.z1, STREET_WIDTH[s.kind] / 2, y, ASPHALT[s.kind]);
  for (const s of streets) {
    if (s.kind !== 'major') continue;
    const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0);
    const dx = (s.x1 - s.x0) / len, dz = (s.z1 - s.z0) / len;
    for (let t = 2; t + 4 < len; t += 10) quad(s.x0 + dx * t, s.z0 + dz * t, s.x0 + dx * (t + 4), s.z0 + dz * (t + 4), 0.15, y + 0.02, PAINT);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geometry.setIndex(index);
  return geometry;
}

const SIGN_COLOURS = [0xc0392b, 0x1f6fb2, 0xe0a526, 0x2e8b57, 0x8e44ad, 0xd35400];
const CROWN_COLOURS = [0x3f6b35, 0x4a7a3a, 0x35602e, 0x527f40];

/**
 * Trees, street lamps and signboards of a chunk merged into one vertex-coloured mesh (FR-044): one draw call per
 * chunk. Tree trunks and crowns sit inside their colliders (`treeColliders`); lamps and signs are decorative.
 */
export function propsGeometry(chunk: Pick<MapChunk, 'trees' | 'lamps' | 'signs'>, groundY: number): THREE.BufferGeometry | null {
  const parts: { geometry: THREE.BufferGeometry; matrix: THREE.Matrix4; colour: number }[] = [];
  const trunk = new THREE.CylinderGeometry(0.25, 0.35, 1, 6).toNonIndexed();
  const crown = new THREE.IcosahedronGeometry(1, 0);
  const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const m = (x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0): THREE.Matrix4 =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(sx, sy, sz));
  for (const t of chunk.trees) {
    const trunkTop = 0.45 * t.height;
    parts.push({ geometry: trunk, matrix: m(t.x, groundY + trunkTop / 2, t.z, 1, trunkTop, 1), colour: 0x5a4632 });
    // The crown (radius r, centred between 0.35·h + r·0.85 … h − r·0.85) stays inside the crown cylinder.
    const ry = (0.65 * t.height) / 2;
    parts.push({ geometry: crown, matrix: m(t.x, groundY + 0.35 * t.height + ry, t.z, t.radius * 0.95, ry * 0.95, t.radius * 0.95), colour: CROWN_COLOURS[Math.abs(Math.round(t.x + t.z)) % CROWN_COLOURS.length]! });
  }
  for (const l of chunk.lamps) {
    // angle is atan2(z, x) of the arm's direction in the map plane; rotation.y = −angle maps local +X onto it.
    const ax = Math.cos(l.angle), az = Math.sin(l.angle);
    parts.push({ geometry: box, matrix: m(l.x, groundY + 3.5, l.z, 0.18, 7, 0.18), colour: 0x4b4f55 });
    parts.push({ geometry: box, matrix: m(l.x + ax * 0.9, groundY + 6.9, l.z + az * 0.9, 1.8, 0.12, 0.12, -l.angle), colour: 0x4b4f55 });
    parts.push({ geometry: box, matrix: m(l.x + ax * 1.7, groundY + 6.75, l.z + az * 1.7, 0.5, 0.18, 0.3, -l.angle), colour: 0xfff1c4 });
  }
  for (const g of chunk.signs) {
    // The board's thin axis is local +X, turned to the facade's outward normal.
    parts.push({ geometry: box, matrix: m(g.x, groundY + g.y + g.height / 2, g.z, 0.15, g.height, g.width, -g.angle), colour: SIGN_COLOURS[g.colour % SIGN_COLOURS.length]! });
    const nx = Math.cos(g.angle) * 0.08, nz = Math.sin(g.angle) * 0.08;
    parts.push({ geometry: box, matrix: m(g.x + nx, groundY + g.y + g.height / 2, g.z + nz, 0.02, g.height * 0.35, g.width * 0.75, -g.angle), colour: 0xf5f0e0 });
  }
  if (parts.length === 0) return null;
  const count = parts.reduce((n, p) => n + p.geometry.getAttribute('position').count, 0);
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3);
  const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3(), c = new THREE.Color();
  let o = 0;
  for (const p of parts) {
    const P = p.geometry.getAttribute('position'), N = p.geometry.getAttribute('normal');
    nm.getNormalMatrix(p.matrix);
    c.setHex(p.colour);
    for (let i = 0; i < P.count; i++, o++) {
      v.fromBufferAttribute(P, i).applyMatrix4(p.matrix);
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      pos.set([v.x, v.y, v.z], o * 3);
      nor.set([n.x, n.y, n.z], o * 3);
      col.set([c.r, c.g, c.b], o * 3);
    }
  }
  for (const g of [trunk, crown, box]) g.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Three.js view of one baked map chunk: one instanced wall mesh per facade style, one instanced mesh per
 * pitched roof kind, merged streets and the landmarks. Every wall box is the building's collider box
 * (FR-035); roofs stay inside it.
 */
export function buildChunk(chunk: MapChunk, groundY: number, opts: { shadows: boolean }): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = `chunk ${chunk.key}`;
  const mats = materials();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scale = new THREE.Vector3(), c = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const instanced = <T extends { angle: number }>(geometry: THREE.BufferGeometry, material: THREE.Material, list: T[], place: (b: T) => number): THREE.InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((b, i) => {
      // Local +X is the footprint's u axis (cos angle, sin angle); rotation.y = θ maps +X to (cos θ, -sin θ).
      q.setFromAxisAngle(up, -b.angle);
      mesh.setColorAt(i, c.setHex(place(b)));
      mesh.setMatrixAt(i, m.compose(pos, q, scale));
    });
    mesh.castShadow = mesh.receiveShadow = opts.shadows;
    mesh.computeBoundingSphere();
    group.add(mesh);
    return mesh;
  };

  FACADES.forEach((_, f) => {
    // One instance per tier (FR-042): stepped towers add instances, not draw calls.
    const list = chunk.buildings.filter((b) => b.facade === f).flatMap((b) => buildingTiers(b).map((t): BuildingTier & { b: MapBuilding } => ({ ...t, b })));
    if (list.length === 0) return;
    const mesh = instanced(new THREE.BoxGeometry(1, 1, 1), mats.walls[f]!, list, (t) => {
      const wall = t.b.roof === 0 ? t.top : WALL_SHARE[t.b.roof]! * t.b.height;
      pos.set(t.x, groundY - 1 + (wall + 1) / 2, t.z);
      scale.set(2 * t.hx, wall + 1, 2 * t.hz);
      return t.b.colour >= 0 ? t.b.colour : pick(t.b, STYLE[f]!.palette);
    });
    mesh.userData.facade = f;
  });

  for (const roof of [1, 2]) {
    const list = chunk.buildings.filter((b) => b.roof === roof);
    if (list.length === 0) continue;
    const mesh = instanced(roofGeometry(roof), mats.roof, list, (b) => {
      const base = WALL_SHARE[roof]! * b.height;
      pos.set(b.x, groundY + base, b.z);
      if (roof === 1) scale.set(2 * b.hx, b.height - base, 2 * b.hz);
      else {
        const d = 2 * Math.min(b.hx, b.hz);
        scale.set(d, b.height - base, d);
      }
      return pick(b, roof === 1 ? HIPPED_COLOURS : DOME_COLOURS);
    });
    mesh.userData.roof = roof;
  }

  if (chunk.streets.length > 0) {
    const streets = new THREE.Mesh(streetGeometry(chunk.streets, groundY + 0.06), mats.streets);
    streets.receiveShadow = opts.shadows;
    streets.userData.streets = true;
    group.add(streets);
  }

  const props = propsGeometry(chunk, groundY);
  if (props) {
    const mesh = new THREE.Mesh(props, mats.props);
    mesh.castShadow = mesh.receiveShadow = opts.shadows;
    mesh.userData.props = true;
    group.add(mesh);
  }

  for (const l of chunk.landmarks) {
    const lg = buildLandmark(l, groundY);
    lg.traverse((o) => {
      o.castShadow = o.receiveShadow = opts.shadows;
    });
    group.add(lg);
  }

  return {
    group,
    dispose: () => {
      group.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose();
        if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
      });
      group.clear();
    },
  };
}
