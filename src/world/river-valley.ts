import * as THREE from 'three';
import { WORLD } from '../config/tuning';

export const RIVER = { baseX: 5000, amplitude: 140, wavelength: 420, waterY: 2, halfWidth: 75 } as const;

/** Centre line of the river (x at a given z); the valley follows it north–south across the map. */
export function riverX(z: number, phase: number): number {
  return RIVER.baseX + RIVER.amplitude * Math.sin(z / RIVER.wavelength + phase);
}

/** Water ribbon along the river; the valley floor itself is carved into the terrain. */
export function buildRiver(phase: number): THREE.Mesh {
  const positions: number[] = [];
  const index: number[] = [];
  let row = 0;
  for (let z = -WORLD.half; z <= WORLD.half; z += 20, row++) {
    const x = riverX(z, phase);
    positions.push(x - RIVER.halfWidth, RIVER.waterY, z, x + RIVER.halfWidth, RIVER.waterY, z);
    if (row > 0) {
      const a = (row - 1) * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  const m = new THREE.MeshStandardMaterial({ color: 0x3b7fb8, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
  return new THREE.Mesh(g, m);
}
