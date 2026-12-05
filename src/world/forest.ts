import { WORLD } from '../config/tuning';
import * as THREE from 'three';
import { range } from './prng';
import type { Circle } from './terrain';

export interface Tree {
  x: number;
  z: number;
  /** Ground height at the trunk. */
  y: number;
  height: number;
  /** Collision radius (crown). */
  radius: number;
}

/**
 * Dense forest in its region plus scattered trees on the hills. `keepOut` rejects positions such as
 * the city or the river. The layout never depends on quality; quality only thins what is built.
 */
export function generateForest(
  rng: () => number,
  forest: Circle,
  heightAt: (x: number, z: number) => number,
  keepOut: (x: number, z: number) => boolean,
): Tree[] {
  const trees: Tree[] = [];
  const add = (x: number, z: number): void => {
    if (keepOut(x, z)) return;
    const y = heightAt(x, z);
    if (y < 3 || y > 140) return;
    const height = range(rng, 12, 24);
    trees.push({ x, z, y, height, radius: height * 0.22 });
  };
  for (let i = 0; i < 1100; i++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * forest.r;
    add(forest.x + Math.cos(a) * r, forest.z + Math.sin(a) * r);
  }
  const spread = WORLD.half - 150;
  for (let i = 0; i < 1500; i++) add(range(rng, -spread, spread), range(rng, -spread, spread));
  return trees;
}

/** Keeps an evenly spread fraction of trees so density follows the quality preset. */
export function thinTrees(trees: Tree[], density: number): Tree[] {
  const d = Math.max(0, Math.min(1, density));
  return trees.filter((_, i) => Math.floor((i + 1) * d) > Math.floor(i * d));
}

export function buildForest(trees: Tree[], shadows: boolean): THREE.Group {
  const group = new THREE.Group();
  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.7, 1, 6), new THREE.MeshStandardMaterial({ color: 0x5a3d26, roughness: 1 }), trees.length);
  const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.9 }), trees.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion();
  trees.forEach((t, i) => {
    const trunk = t.height * 0.3;
    m.compose(new THREE.Vector3(t.x, t.y + trunk / 2, t.z), q, new THREE.Vector3(1, trunk, 1));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(t.x, t.y + trunk + (t.height - trunk) / 2, t.z), q, new THREE.Vector3(t.radius * 1.2, t.height - trunk, t.radius * 1.2));
    crowns.setMatrixAt(i, m);
  });
  crowns.castShadow = shadows;
  group.add(trunks, crowns);
  return group;
}
