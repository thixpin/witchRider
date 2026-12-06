import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stupaLatheSections, stupaLayout, stupaProfile, type ProfilePoint } from './stupa';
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

function lathe(points: ProfilePoint[], segments: number, phiStart = 0): THREE.LatheGeometry {
  return new THREE.LatheGeometry(points.map((p) => new THREE.Vector2(p.r, p.y)), segments, phiStart);
}

/**
 * Platform, gilded stupa and merged shrines: three meshes (FR-043). The lathes stay inside stupaParts' cylinders;
 * square and octagonal tiers use 4 and 8 segments (corners on the collider radius, edges aligned to the footprint).
 */
function stupaMeshes(l: MapLandmark, groundY: number): THREE.Mesh[] {
  const s = stupaLayout(l, groundY);
  // Non-indexed so the square and octagonal tiers can take flat normals (a lathe's own normals are smooth).
  const sections = stupaLatheSections(s.height, s.baseRadius).map((sec) => {
    const flat = lathe(sec.points, sec.sides, Math.PI / sec.sides).toNonIndexed();
    if (sec.sides < 32) flat.computeVertexNormals();
    return flat;
  });
  const stupa = new THREE.Mesh(mergeGeometries(sections), material(GOLD));
  stupa.position.set(l.x, s.baseY, l.z);
  stupa.rotation.y = -l.angle;
  for (const g of sections) g.dispose();
  const shrineProfile = stupaProfile(s.shrines[0]!.height, s.shrines[0]!.radius);
  const shrineGeos = s.shrines.map((sh) => lathe(shrineProfile, 12).translate(sh.x, s.baseY, sh.z));
  const shrines = new THREE.Mesh(mergeGeometries(shrineGeos), material(GOLD));
  for (const g of shrineGeos) g.dispose();
  return [partMesh(s.platform), stupa, shrines];
}

/** Draws exactly the parts that collide (FR-040), so the colliders enclose what is drawn. */
export function buildLandmark(l: MapLandmark, groundY: number): THREE.Group {
  const group = new THREE.Group();
  group.name = l.name;
  group.userData.landmark = l.id;
  const meshes = l.kind === 'stupa' ? stupaMeshes(l, groundY) : landmarkParts(l, groundY).map(partMesh);
  for (const m of meshes) group.add(m);
  return group;
}
