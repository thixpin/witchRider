import * as THREE from 'three';
import { landmarkParts, type LandmarkPart, type MapLandmark } from './yangon-map';

const GOLD = 0xd9a520;
const materials = new Map<number, THREE.MeshStandardMaterial>();

/** Shared per colour across all landmarks; gold reads as gilded. Never disposed with a chunk. */
function material(colour: number): THREE.MeshStandardMaterial {
  let m = materials.get(colour);
  if (!m) {
    m = colour === GOLD
      ? new THREE.MeshStandardMaterial({ color: colour, metalness: 0.7, roughness: 0.3, emissive: colour, emissiveIntensity: 0.18 })
      : new THREE.MeshStandardMaterial({ color: colour, roughness: 0.75 });
    materials.set(colour, m);
  }
  return m;
}

function partMesh(p: LandmarkPart): THREE.Mesh {
  const h = p.y1 - p.y0;
  if (p.shape === 'box') {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2 * p.hx, h, 2 * p.hz), material(p.colour));
    mesh.position.set(p.x, p.y0 + h / 2, p.z);
    mesh.rotation.y = -p.angle;
    return mesh;
  }
  let geometry: THREE.BufferGeometry;
  if (p.shape === 'cylinder') geometry = new THREE.CylinderGeometry(p.radius, p.radius, h, 24).translate(0, h / 2, 0);
  else if (p.shape === 'cone') geometry = new THREE.ConeGeometry(p.radius, h, 24).translate(0, h / 2, 0);
  else geometry = new THREE.SphereGeometry(p.radius, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, h / p.radius, 1);
  const mesh = new THREE.Mesh(geometry, material(p.colour));
  mesh.position.set(p.x, p.y0, p.z);
  return mesh;
}

/** Draws exactly the parts that collide (FR-040), so the colliders enclose what is drawn. */
export function buildLandmark(l: MapLandmark, groundY: number): THREE.Group {
  const group = new THREE.Group();
  group.name = l.name;
  group.userData.landmark = l.id;
  for (const p of landmarkParts(l, groundY)) group.add(partMesh(p));
  return group;
}
