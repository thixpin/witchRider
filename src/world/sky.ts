import { WORLD } from '../config/tuning';
import * as THREE from 'three';
import type { QualityPreset } from '../config/quality';
import { range } from './prng';

export interface Cloud {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export function generateClouds(rng: () => number): Cloud[] {
  const spread = WORLD.half - 500;
  return Array.from({ length: 120 }, () => ({ x: range(rng, -spread, spread), y: range(rng, 420, 560), z: range(rng, -spread, spread), scale: range(rng, 30, 80) }));
}

export const SKY_COLOR = 0x9ec9f0;

/** Sky colour, hemisphere + sun light (optional shadows) and simple instanced clouds. */
export function buildSky(clouds: Cloud[], quality: QualityPreset): { group: THREE.Group; background: THREE.Color } {
  const group = new THREE.Group();
  const hemi = new THREE.HemisphereLight(0xdfefff, 0x4a5a3a, 1.2);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(600, 900, 400);
  if (quality.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const cam = sun.shadow.camera;
    cam.left = cam.bottom = -1200;
    cam.right = cam.top = 1200;
    cam.far = 3000;
  }
  group.add(hemi, sun);
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, transparent: true, opacity: 0.9 }), clouds.length);
  const m = new THREE.Matrix4();
  clouds.forEach((c, i) => {
    m.compose(new THREE.Vector3(c.x, c.y, c.z), new THREE.Quaternion(), new THREE.Vector3(c.scale * 1.6, c.scale * 0.45, c.scale));
    mesh.setMatrixAt(i, m);
  });
  group.add(mesh);
  return { group, background: new THREE.Color(SKY_COLOR) };
}
