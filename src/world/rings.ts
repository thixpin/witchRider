import * as THREE from 'three';
import type { Ring } from './course';

const NEXT = 0xffc94d, UPCOMING = 0xbfe3ff, PASSED = 0x6b6b7a;

/** Ring meshes; the next ring is highlighted, passed rings are dimmed. */
export class RingMeshes {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>[] = [];

  constructor(rings: readonly Ring[]) {
    const z = new THREE.Vector3(0, 0, 1);
    for (const r of rings) {
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(r.radius, 1.1, 10, 40),
        new THREE.MeshStandardMaterial({ color: UPCOMING, emissive: new THREE.Color(UPCOMING), emissiveIntensity: 0.15, roughness: 0.4 }),
      );
      mesh.position.set(r.center.x, r.center.y, r.center.z);
      mesh.quaternion.setFromUnitVectors(z, new THREE.Vector3(r.normal.x, r.normal.y, r.normal.z));
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    this.setNext(0);
  }

  /** `next` = index of the next ring, or null when the route is complete. */
  setNext(next: number | null): void {
    this.meshes.forEach((mesh, i) => {
      const color = next !== null && i === next ? NEXT : next === null || i < next ? PASSED : UPCOMING;
      mesh.material.color.setHex(color);
      mesh.material.emissive.setHex(color);
      mesh.material.emissiveIntensity = i === next ? 0.8 : 0.15;
      mesh.material.transparent = next === null || i < next;
      mesh.material.opacity = mesh.material.transparent ? 0.35 : 1;
    });
  }
}
