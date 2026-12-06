import * as THREE from 'three';
import type { GhostPose } from '../gameplay/ghost';
import { RiderModel } from '../render/rider-model';

/**
 * Translucent ghost of the best Time Trial run (FR-021): the rider model with one shared, pale, see-through
 * material; still three draw calls. It casts no shadow and does not write depth, so it never hides the world.
 */
export class GhostModel {
  private readonly rider = new RiderModel();
  private readonly material = new THREE.MeshStandardMaterial({
    color: 0xcfe8ff,
    emissive: 0x3a6f99,
    roughness: 1,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
    side: THREE.DoubleSide,
    // Transparent double-sided materials otherwise draw in two passes (six calls for three meshes).
    forceSinglePass: true,
  });
  readonly root = this.rider.root;

  constructor() {
    this.root.name = 'ghost-rider';
    this.root.visible = false;
    this.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      (o.material as THREE.Material).dispose();
      o.material = this.material;
      o.castShadow = false;
      o.receiveShadow = false;
    });
  }

  pose(p: GhostPose & { speed: number }, dt: number): void {
    this.rider.pose(p.position, p.yaw, p.pitch, p.bank, p.speed, dt);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
    });
    this.material.dispose();
  }
}
