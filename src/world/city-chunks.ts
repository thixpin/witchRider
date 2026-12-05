import * as THREE from 'three';
import { facadeTextures, FLOOR_HEIGHT, TILE_WIDTH } from './facades';
import { buildLandmark } from './landmarks';
import { FACADES, type MapBuilding, type MapChunk, type MapStreet } from './yangon-map';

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

let shared: { walls: THREE.MeshStandardMaterial[]; roof: THREE.MeshStandardMaterial; streets: THREE.MeshStandardMaterial } | null = null;

/** Materials are shared by all chunks (one shader program), so chunk disposal leaves them alone. */
function materials(): NonNullable<typeof shared> {
  shared ??= {
    walls: FACADES.map((_, i) => wallMaterial(i)),
    roof: new THREE.MeshStandardMaterial({ roughness: 0.7 }),
    streets: new THREE.MeshStandardMaterial({ color: 0x34343a, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  };
  return shared;
}

/** Unit roof shapes spanning y 0..1 inside the unit square (±0.5). */
function roofGeometry(roof: number): THREE.BufferGeometry {
  return roof === 1
    ? new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0)
    : new THREE.SphereGeometry(0.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1);
}

function streetGeometry(streets: MapStreet[], y: number): THREE.BufferGeometry {
  const pos = new Float32Array(streets.length * 12), normal = new Float32Array(streets.length * 12);
  const index: number[] = [];
  streets.forEach((s, i) => {
    const len = Math.hypot(s.x1 - s.x0, s.z1 - s.z0) || 1;
    const w = STREET_WIDTH[s.kind] / 2;
    const px = (-(s.z1 - s.z0) / len) * w, pz = ((s.x1 - s.x0) / len) * w;
    pos.set([s.x0 + px, y, s.z0 + pz, s.x0 - px, y, s.z0 - pz, s.x1 - px, y, s.z1 - pz, s.x1 + px, y, s.z1 + pz], i * 12);
    for (let k = 0; k < 4; k++) normal[i * 12 + k * 3 + 1] = 1;
    // (p0+p, p0-p, p1-p) is clockwise seen from above when p is d rotated +90°; reverse it to face +Y.
    const o = i * 4;
    index.push(o, o + 2, o + 1, o, o + 3, o + 2);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setIndex(index);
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
  const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material, list: MapBuilding[], place: (b: MapBuilding) => number): THREE.InstancedMesh => {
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
    const list = chunk.buildings.filter((b) => b.facade === f);
    if (list.length === 0) return;
    const mesh = instanced(new THREE.BoxGeometry(1, 1, 1), mats.walls[f]!, list, (b) => {
      const wall = WALL_SHARE[b.roof]! * b.height;
      pos.set(b.x, groundY - 1 + (wall + 1) / 2, b.z);
      scale.set(2 * b.hx, wall + 1, 2 * b.hz);
      return b.colour >= 0 ? b.colour : pick(b, STYLE[f]!.palette);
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
