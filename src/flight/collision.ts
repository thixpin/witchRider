import type { Vec3 } from './flight-state';

export type Collider =
  | { kind: 'box'; min: Vec3; max: Vec3 }
  /** Vertical cylinder (tree trunk, tower) from y0 to y1. */
  | { kind: 'cylinder'; x: number; z: number; radius: number; y0: number; y1: number }
  /**
   * Box rotated about the vertical axis, centred at (x, z) with half-extents hx along local u and hz along local v.
   * Local coordinates: u = dx·cos(angle) + dz·sin(angle), v = −dx·sin(angle) + dz·cos(angle).
   */
  | { kind: 'obb'; x: number; z: number; hx: number; hz: number; angle: number; y0: number; y1: number }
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

type Contact = { normal: Vec3; depth: number } | null;

/** Contact with an axis-aligned box: closest point, or push-out through the nearest face when p is inside. */
function boxContact(min: Vec3, max: Vec3, p: Vec3, r: number): Contact {
  const q = {
    x: Math.max(min.x, Math.min(max.x, p.x)),
    y: Math.max(min.y, Math.min(max.y, p.y)),
    z: Math.max(min.z, Math.min(max.z, p.z)),
  };
  const d = { x: p.x - q.x, y: p.y - q.y, z: p.z - q.z };
  const dist = len(d);
  if (dist > 0) return dist < r ? { normal: { x: d.x / dist, y: d.y / dist, z: d.z / dist }, depth: r - dist } : null;
  const faces: [number, Vec3][] = [
    [p.x - min.x, { x: -1, y: 0, z: 0 }],
    [max.x - p.x, { x: 1, y: 0, z: 0 }],
    [p.y - min.y, { x: 0, y: -1, z: 0 }],
    [max.y - p.y, { x: 0, y: 1, z: 0 }],
    [p.z - min.z, { x: 0, y: 0, z: -1 }],
    [max.z - p.z, { x: 0, y: 0, z: 1 }],
  ];
  faces.sort((a, b) => a[0] - b[0]);
  const [depth, normal] = faces[0]!;
  return { normal, depth: depth + r };
}

/** Closest point on a solid to p, or null when p is inside it (with a push-out normal and depth). */
function contact(c: Solid, p: Vec3, r: number): Contact {
  if (c.kind === 'box') return boxContact(c.min, c.max, p, r);
  if (c.kind === 'obb') {
    const cos = Math.cos(c.angle), sin = Math.sin(c.angle);
    const dx = p.x - c.x, dz = p.z - c.z;
    const local = { x: dx * cos + dz * sin, y: p.y, z: -dx * sin + dz * cos };
    const hit = boxContact({ x: -c.hx, y: c.y0, z: -c.hz }, { x: c.hx, y: c.y1, z: c.hz }, local, r);
    if (!hit) return null;
    const n = hit.normal;
    return { normal: { x: n.x * cos - n.z * sin, y: n.y, z: n.x * sin + n.z * cos }, depth: hit.depth };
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

type Heightfield = Extract<Collider, { kind: 'heightfield' }>;

/** 2D (x, z) bounds of a solid for the broadphase grid. */
function bounds(c: Solid): [{ x: number; z: number }, { x: number; z: number }] {
  if (c.kind === 'box') return [c.min, c.max];
  if (c.kind === 'cylinder') return [{ x: c.x - c.radius, z: c.z - c.radius }, { x: c.x + c.radius, z: c.z + c.radius }];
  const cos = Math.abs(Math.cos(c.angle)), sin = Math.abs(Math.sin(c.angle));
  const ex = c.hx * cos + c.hz * sin, ez = c.hx * sin + c.hz * cos;
  return [{ x: c.x - ex, z: c.z - ez }, { x: c.x + ex, z: c.z + ez }];
}

/** Static colliders with a uniform grid broadphase for solids; named groups can be added and removed (map chunks). */
export class CollisionWorld {
  private readonly grid = new Map<string, Solid[]>();
  private terrain: Heightfield[] = [];
  private readonly groups = new Map<string, { solids: Set<Solid>; keys: Set<string>; terrain: Heightfield[] }>();

  constructor(
    colliders: readonly Collider[],
    private readonly cell = 64,
  ) {
    this.insert(colliders);
  }

  /** Adds colliders under a group name, replacing any group already registered with that name. */
  add(group: string, colliders: readonly Collider[]): void {
    this.remove(group);
    this.groups.set(group, this.insert(colliders));
  }

  /** Removes a group's solids from the grid and its heightfields from the terrain. */
  remove(group: string): void {
    const g = this.groups.get(group);
    if (!g) return;
    this.groups.delete(group);
    for (const key of g.keys) {
      const kept = (this.grid.get(key) ?? []).filter((c) => !g.solids.has(c));
      if (kept.length > 0) this.grid.set(key, kept);
      else this.grid.delete(key);
    }
    if (g.terrain.length > 0) this.terrain = this.terrain.filter((t) => !g.terrain.includes(t));
  }

  hasGroup(group: string): boolean {
    return this.groups.has(group);
  }

  private insert(colliders: readonly Collider[]): { solids: Set<Solid>; keys: Set<string>; terrain: Heightfield[] } {
    const solids = new Set<Solid>(), keys = new Set<string>(), terrain: Heightfield[] = [];
    for (const c of colliders) {
      if (c.kind === 'heightfield') {
        this.terrain.push(c);
        terrain.push(c);
        continue;
      }
      solids.add(c);
      const [min, max] = bounds(c);
      for (let i = Math.floor(min.x / this.cell); i <= Math.floor(max.x / this.cell); i++) {
        for (let j = Math.floor(min.z / this.cell); j <= Math.floor(max.z / this.cell); j++) {
          const key = `${i},${j}`;
          keys.add(key);
          const list = this.grid.get(key);
          if (list) list.push(c);
          else this.grid.set(key, [c]);
        }
      }
    }
    return { solids, keys, terrain };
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
