import type { Vec3 } from './flight-state';

export type Collider =
  | { kind: 'box'; min: Vec3; max: Vec3 }
  /** Vertical cylinder (tree trunk, tower) from y0 to y1. */
  | { kind: 'cylinder'; x: number; z: number; radius: number; y0: number; y1: number }
  | { kind: 'heightfield'; heightAt: (x: number, z: number) => number };

export interface SweepResult {
  /** Final sphere centre: `to` when clear, otherwise the pushed-out contact position. */
  position: Vec3;
  hit: boolean;
  normal: Vec3 | null;
  /** The sphere ended up inside the terrain (respawn case). */
  belowTerrain: boolean;
}

type Solid = Exclude<Collider, { kind: 'heightfield' }>;

const len = (v: Vec3): number => Math.hypot(v.x, v.y, v.z);

/** Closest point on a solid to p, or null when p is inside it (with a push-out normal and depth). */
function contact(c: Solid, p: Vec3, r: number): { normal: Vec3; depth: number } | null {
  if (c.kind === 'box') {
    const q = {
      x: Math.max(c.min.x, Math.min(c.max.x, p.x)),
      y: Math.max(c.min.y, Math.min(c.max.y, p.y)),
      z: Math.max(c.min.z, Math.min(c.max.z, p.z)),
    };
    const d = { x: p.x - q.x, y: p.y - q.y, z: p.z - q.z };
    const dist = len(d);
    if (dist > 0) return dist < r ? { normal: { x: d.x / dist, y: d.y / dist, z: d.z / dist }, depth: r - dist } : null;
    // Centre inside the box: push out through the nearest face.
    const faces: [number, Vec3][] = [
      [p.x - c.min.x, { x: -1, y: 0, z: 0 }],
      [c.max.x - p.x, { x: 1, y: 0, z: 0 }],
      [p.y - c.min.y, { x: 0, y: -1, z: 0 }],
      [c.max.y - p.y, { x: 0, y: 1, z: 0 }],
      [p.z - c.min.z, { x: 0, y: 0, z: -1 }],
      [c.max.z - p.z, { x: 0, y: 0, z: 1 }],
    ];
    faces.sort((a, b) => a[0] - b[0]);
    const [depth, normal] = faces[0]!;
    return { normal, depth: depth + r };
  }
  const hx = p.x - c.x, hz = p.z - c.z;
  const hd = Math.hypot(hx, hz);
  const qy = Math.max(c.y0, Math.min(c.y1, p.y));
  const scale = hd > c.radius ? c.radius / hd : 1;
  const q = { x: c.x + hx * scale, y: qy, z: c.z + hz * scale };
  const d = { x: p.x - q.x, y: p.y - q.y, z: p.z - q.z };
  const dist = len(d);
  if (dist > 0) return dist < r ? { normal: { x: d.x / dist, y: d.y / dist, z: d.z / dist }, depth: r - dist } : null;
  const n = hd > 1e-9 ? { x: hx / hd, y: 0, z: hz / hd } : { x: 1, y: 0, z: 0 };
  return { normal: n, depth: c.radius - hd + r };
}

/** Static colliders with a uniform grid broadphase for solids. */
export class CollisionWorld {
  private readonly grid = new Map<string, Solid[]>();
  private readonly terrain: Extract<Collider, { kind: 'heightfield' }>[] = [];

  constructor(
    colliders: readonly Collider[],
    private readonly cell = 64,
  ) {
    for (const c of colliders) {
      if (c.kind === 'heightfield') {
        this.terrain.push(c);
        continue;
      }
      const [min, max] =
        c.kind === 'box' ? [c.min, c.max] : [{ x: c.x - c.radius, z: c.z - c.radius }, { x: c.x + c.radius, z: c.z + c.radius }];
      for (let i = Math.floor(min.x / cell); i <= Math.floor(max.x / cell); i++) {
        for (let j = Math.floor(min.z / cell); j <= Math.floor(max.z / cell); j++) {
          const key = `${i},${j}`;
          const list = this.grid.get(key);
          if (list) list.push(c);
          else this.grid.set(key, [c]);
        }
      }
    }
  }

  groundHeight(x: number, z: number): number {
    let h = -Infinity;
    for (const t of this.terrain) h = Math.max(h, t.heightAt(x, z));
    return h;
  }

  private candidates(a: Vec3, b: Vec3, r: number): Solid[] {
    const out = new Set<Solid>();
    const x0 = Math.floor((Math.min(a.x, b.x) - r) / this.cell), x1 = Math.floor((Math.max(a.x, b.x) + r) / this.cell);
    const z0 = Math.floor((Math.min(a.z, b.z) - r) / this.cell), z1 = Math.floor((Math.max(a.z, b.z) + r) / this.cell);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) for (const c of this.grid.get(`${i},${j}`) ?? []) out.add(c);
    return [...out];
  }

  /** Moves a sphere from `from` to `to` in substeps no longer than r/2 so it cannot tunnel (FR-013). */
  sweep(from: Vec3, to: Vec3, r: number): SweepResult {
    const ground = (p: Vec3): number => this.groundHeight(p.x, p.z);
    const belowTerrain = from.y < ground(from) || to.y < ground(to) - r;
    const solids = this.candidates(from, to, r);
    const distance = len({ x: to.x - from.x, y: to.y - from.y, z: to.z - from.z });
    const n = Math.max(1, Math.ceil(distance / (r * 0.5)));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const p = { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t };
      let normal: Vec3 | null = null;
      // A few relaxation passes resolve corners where two solids touch.
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (const s of solids) {
          const c = contact(s, p, r);
          if (!c) continue;
          p.x += c.normal.x * c.depth;
          p.y += c.normal.y * c.depth;
          p.z += c.normal.z * c.depth;
          normal = c.normal;
          moved = true;
        }
        const g = ground(p);
        if (p.y - r < g) {
          p.y = g + r;
          normal = { x: 0, y: 1, z: 0 };
          moved = true;
        }
        if (!moved) break;
      }
      if (normal) return { position: p, hit: true, normal, belowTerrain };
    }
    return { position: { ...to }, hit: false, normal: null, belowTerrain };
  }
}
