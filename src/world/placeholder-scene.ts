import * as THREE from 'three';
import type { Collider } from '../flight/collision';
import type { RespawnPoint } from '../flight/flight-state';

export interface SceneContent {
  group: THREE.Group;
  colliders: Collider[];
  spawn: RespawnPoint;
  background: THREE.Color;
}

/** Minimal flat world with a few boxes so US1 is playable before the seeded world exists (replaced in US4). */
export function createPlaceholderScene(): SceneContent {
  const group = new THREE.Group();
  const background = new THREE.Color(0x9ec9f0);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshStandardMaterial({ color: 0x5f9a4f, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const hemi = new THREE.HemisphereLight(0xdfefff, 0x4a5a3a, 1.2);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
  sun.position.set(300, 600, 200);
  group.add(hemi, sun);

  const colliders: Collider[] = [{ kind: 'heightfield', heightAt: () => 0 }];
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x8a8fa8, roughness: 0.85 });
  const towers: [number, number, number, number, number][] = [
    [-60, -300, 30, 120, 30],
    [70, -520, 40, 180, 40],
    [-120, -800, 50, 90, 50],
    [150, -950, 35, 220, 35],
  ];
  for (const [x, z, w, h, d] of towers) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), towerMat);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    group.add(mesh);
    colliders.push({ kind: 'box', min: { x: x - w / 2, y: 0, z: z - d / 2 }, max: { x: x + w / 2, y: h, z: z + d / 2 } });
  }

  return { group, colliders, spawn: { position: { x: 0, y: 80, z: 0 }, yaw: 0 }, background };
}
