import * as THREE from 'three';
import type { Gem } from '../gameplay/gems';
import type { HuntRing } from '../gameplay/ring-hunt';

const GOLD = 0xffc94d, NARROW = 0xff4fd8;
const Z = new THREE.Vector3(0, 0, 1);

/** Ring Hunt rings (FR-036): the active ring bright (magenta for narrow-gap rings), the next one as a faint preview. */
export class HuntRingMeshes {
  readonly group = new THREE.Group();
  private meshes: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>[] = [];

  set(active: HuntRing | null, next: HuntRing | null): void {
    this.clear();
    for (const [ring, preview] of [[active, false], [next, true]] as const) {
      if (!ring) continue;
      const colour = ring.narrow ? NARROW : GOLD;
      const mesh = new THREE.Mesh(
        new THREE.TorusGeometry(ring.radius, ring.narrow ? 0.8 : 1.1, 10, 40),
        new THREE.MeshStandardMaterial({ color: colour, emissive: new THREE.Color(colour), emissiveIntensity: preview ? 0.2 : 0.9, transparent: preview, opacity: preview ? 0.35 : 1 }),
      );
      mesh.position.set(ring.center.x, ring.center.y, ring.center.z);
      mesh.quaternion.setFromUnitVectors(Z, new THREE.Vector3(ring.normal.x, ring.normal.y, ring.normal.z));
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
  }

  clear(): void {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.geometry.dispose();
      m.material.dispose();
    }
    this.meshes = [];
  }
}

interface Sparkle {
  points: THREE.Points;
  age: number;
}

/** Secret gems (FR-038): spinning crystals for the gems of loaded chunks; collected gems vanish with a sparkle. */
export class GemMeshes {
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.OctahedronGeometry(1.4, 0);
  private readonly material = new THREE.MeshStandardMaterial({ color: 0x4ff0d0, emissive: new THREE.Color(0x1fb8a0), emissiveIntensity: 0.9, metalness: 0.3, roughness: 0.2 });
  private readonly meshes = new Map<string, THREE.Mesh>();
  private sparkles: Sparkle[] = [];

  /** Shows exactly the given gems, minus the collected ones. */
  sync(gems: readonly Gem[], isCollected: (id: string) => boolean): void {
    const wanted = new Set<string>();
    for (const g of gems) {
      if (isCollected(g.id)) continue;
      wanted.add(g.id);
      if (this.meshes.has(g.id)) continue;
      const mesh = new THREE.Mesh(this.geometry, this.material);
      mesh.position.set(g.x, g.y, g.z);
      this.meshes.set(g.id, mesh);
      this.group.add(mesh);
    }
    for (const [id, mesh] of this.meshes) {
      if (wanted.has(id)) continue;
      this.group.remove(mesh);
      this.meshes.delete(id);
    }
  }

  collect(gem: Gem): void {
    const mesh = this.meshes.get(gem.id);
    if (mesh) {
      this.group.remove(mesh);
      this.meshes.delete(gem.id);
    }
    const n = 40, positions = new Float32Array(n * 3), velocities: number[] = [];
    for (let i = 0; i < n; i++) {
      positions.set([gem.x, gem.y, gem.z], i * 3);
      const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI - Math.PI / 2;
      velocities.push(Math.cos(a) * Math.cos(b) * 9, Math.sin(b) * 9 + 3, Math.sin(a) * Math.cos(b) * 9);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.userData.velocities = velocities;
    const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xbffff2, size: 0.8, transparent: true, opacity: 1 }));
    this.sparkles.push({ points, age: 0 });
    this.group.add(points);
  }

  /** Spin the gems and fade sparkles out over 0.8 s. */
  update(dt: number, time: number): void {
    for (const mesh of this.meshes.values()) {
      mesh.rotation.y = time * 1.6;
      mesh.position.y += Math.sin(time * 2 + mesh.position.x) * 0.004;
    }
    this.sparkles = this.sparkles.filter((s) => {
      s.age += dt;
      const pos = s.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const v = s.points.geometry.userData.velocities as number[];
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + v[i * 3]! * dt, pos.getY(i) + v[i * 3 + 1]! * dt, pos.getZ(i) + v[i * 3 + 2]! * dt);
      pos.needsUpdate = true;
      (s.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - s.age / 0.8);
      if (s.age < 0.8) return true;
      this.group.remove(s.points);
      s.points.geometry.dispose();
      (s.points.material as THREE.PointsMaterial).dispose();
      return false;
    });
  }

  get visibleCount(): number {
    return this.meshes.size;
  }
}
