import type { Vec3 } from '../flight/flight-state';

/** FR-038 / R-19: flying within this many metres of a gem collects it. */
export const GEM_RADIUS = 4;

export interface Gem {
  id: string;
  x: number;
  y: number;
  z: number;
}

/** Distance from point p to the segment a → b, so a fast step cannot tunnel past a gem. */
function segmentDistance(a: Vec3, b: Vec3, p: Gem): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const len2 = abx * abx + aby * aby + abz * abz;
  const t = len2 > 0 ? Math.min(1, Math.max(0, ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / len2)) : 0;
  return Math.hypot(a.x + abx * t - p.x, a.y + aby * t - p.y, a.z + abz * t - p.z);
}

/** Gem progress for the current run only (in memory). */
export class Gems {
  private gems: readonly Gem[];
  private readonly taken = new Set<string>();

  constructor(gems: readonly Gem[]) {
    this.gems = gems;
  }

  update(prev: Vec3, pos: Vec3): Gem[] {
    const got = this.gems.filter((g) => !this.taken.has(g.id) && segmentDistance(prev, pos, g) <= GEM_RADIUS);
    for (const g of got) this.taken.add(g.id);
    return got;
  }

  isCollected(id: string): boolean {
    return this.taken.has(id);
  }

  get collected(): number {
    return this.taken.size;
  }

  /** Size of the currently known set. */
  get total(): number {
    return this.gems.length;
  }

  reset(): void {
    this.taken.clear();
  }

  /** Chunks stream in and out; collected ids are kept so a gem never counts twice. */
  setAvailable(gems: readonly Gem[]): void {
    this.gems = gems;
  }
}
