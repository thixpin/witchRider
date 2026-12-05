import * as THREE from 'three';
import type { Vec3 } from '../flight/flight-state';
import { range } from './prng';
import type { Circle } from './terrain';

export interface Building {
  min: Vec3;
  max: Vec3;
}

export interface Road {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

const BLOCK = 70;
/** Half-width of the open north–south avenue through the centre; the course flies along it. */
export const AVENUE_HALF_WIDTH = 45;

/** City blocks on a 70 m grid, taller towards the centre, leaving the central avenue open. */
export function generateCity(rng: () => number, city: Circle, ground: number): { buildings: Building[]; roads: Road[] } {
  const buildings: Building[] = [];
  const n = Math.floor(city.r / BLOCK);
  for (let gx = -n; gx <= n; gx++) {
    for (let gz = -n; gz <= n; gz++) {
      const cx = city.x + gx * BLOCK, cz = city.z + gz * BLOCK;
      const d = Math.hypot(cx - city.x, cz - city.z);
      if (d > city.r - 20) continue;
      const w = range(rng, 22, 40), depth = range(rng, 22, 40);
      const jx = range(rng, -1, 1) * (BLOCK - 12 - w) / 2, jz = range(rng, -1, 1) * (BLOCK - 12 - depth) / 2;
      const x = cx + jx, z = cz + jz;
      if (Math.abs(x - city.x) - w / 2 < AVENUE_HALF_WIDTH) continue;
      const height = 18 + 120 * (1 - d / city.r) ** 1.5 * range(rng, 0.4, 1);
      buildings.push({ min: { x: x - w / 2, y: ground - 1, z: z - depth / 2 }, max: { x: x + w / 2, y: ground + height, z: z + depth / 2 } });
    }
  }
  const roads: Road[] = [{ x0: city.x - AVENUE_HALF_WIDTH + 15, z0: city.z - city.r, x1: city.x + AVENUE_HALF_WIDTH - 15, z1: city.z + city.r }];
  for (let g = -n; g <= n; g++) {
    const z = city.z + (g + 0.5) * BLOCK;
    if (Math.abs(z - city.z) < city.r - 30) roads.push({ x0: city.x - city.r, z0: z - 5, x1: city.x + city.r, z1: z + 5 });
  }
  return { buildings, roads };
}

export function buildCity(buildings: Building[], roads: Road[], ground: number, shadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.8 }), buildings.length);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  const palette = [0x8a8fa8, 0xa39e93, 0x6f7a8c, 0xb8b2a6, 0x7d8a99];
  buildings.forEach((b, i) => {
    const size = new THREE.Vector3(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z);
    m.compose(new THREE.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2), new THREE.Quaternion(), size);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, c.setHex(palette[i % palette.length]!));
  });
  mesh.castShadow = shadows;
  mesh.receiveShadow = shadows;
  group.add(mesh);
  const roadMat = new THREE.MeshStandardMaterial({ color: 0x3a3a40, roughness: 1 });
  for (const r of roads) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0), roadMat);
    road.rotation.x = -Math.PI / 2;
    road.position.set((r.x0 + r.x1) / 2, ground + 0.08, (r.z0 + r.z1) / 2);
    group.add(road);
  }
  return group;
}
