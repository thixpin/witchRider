import type { LandmarkPart, MapLandmark } from './yangon-map';

/** One point of a lathe profile: radius r at height y above the stupa's base. */
export interface ProfilePoint {
  y: number;
  r: number;
}

/** A named section of the profile; `sides` is how many faces it is drawn with (4 square, 8 octagonal, 32 round). */
export interface StupaBand {
  name: string;
  sides: number;
  points: ProfilePoint[];
}

export interface StupaLayout {
  platform: Extract<LandmarkPart, { shape: 'box' }>;
  /** World height of the platform top, where the stupa and shrines stand. */
  baseY: number;
  height: number;
  baseRadius: number;
  shrines: { x: number; z: number; radius: number; height: number }[];
}

const GOLD = 0xd9a520, WHITE = 0xeee8dc;
const SHRINES = 16;

type Pt = [y: number, r: number];

/** Samples f(t), t in [0, 1], from y0 to y1 in n steps. */
const curve = (y0: number, y1: number, n: number, f: (t: number) => number): Pt[] =>
  Array.from({ length: n + 1 }, (_, i): Pt => [y0 + ((y1 - y0) * i) / n, f(i / n)]);

/** A raised ring molding between y0 and y1. */
const ring = (y0: number, y1: number, r: number): Pt[] => [[y0, r - 0.025], [(y0 + y1) / 2, r], [y1, r - 0.025]];

const hti = (): Pt[] => {
  const pts: Pt[] = [];
  for (let i = 0; i < 5; i++) {
    const y = 0.86 + 0.02 * i;
    pts.push([y, 0.025], [y + 0.004, 0.07 - 0.01 * i]);
  }
  pts.push([0.96, 0.025]);
  return pts;
};

const bell = curve(0.28, 0.56, 18, (t) => 0.3 + 0.3 * Math.pow(1 - t * t, 0.8));
const bud = curve(0.71, 0.86, 12, (t) => 0.035 + 0.12 * (1 - Math.pow(t, 1.8)) + 0.02 * Math.sin(Math.PI * t));

/**
 * Shwedagon-like profile as fractions of height (y) and base radius (r), from general reference descriptions,
 * not measured drawings (R-22): bell in the middle third, spire in the top third. Each band starts at the
 * height where the previous one ends, so per-band colliders cover the whole silhouette.
 */
const BANDS: { name: string; sides: number; pts: Pt[] }[] = [
  { name: 'terrace-1', sides: 4, pts: [[0, 1], [0.035, 1]] },
  { name: 'terrace-2', sides: 4, pts: [[0.035, 0.92], [0.07, 0.92]] },
  { name: 'terrace-3', sides: 4, pts: [[0.07, 0.84], [0.1, 0.84]] },
  { name: 'octagon-1', sides: 8, pts: [[0.1, 0.74], [0.13, 0.74]] },
  { name: 'octagon-2', sides: 8, pts: [[0.13, 0.69], [0.16, 0.69]] },
  { name: 'octagon-3', sides: 8, pts: [[0.16, 0.64], [0.19, 0.64]] },
  { name: 'ring-1', sides: 32, pts: ring(0.19, 0.22, 0.58) },
  { name: 'ring-2', sides: 32, pts: ring(0.22, 0.25, 0.55) },
  { name: 'ring-3', sides: 32, pts: ring(0.25, 0.28, 0.52) },
  { name: 'bell-1', sides: 32, pts: bell.slice(0, 7) },
  { name: 'bell-2', sides: 32, pts: bell.slice(6, 13) },
  { name: 'bell-3', sides: 32, pts: bell.slice(12) },
  { name: 'molding', sides: 32, pts: [[0.56, 0.3], [0.57, 0.33], [0.58, 0.31], [0.59, 0.32], [0.6, 0.27]] },
  { name: 'bowl', sides: 32, pts: [[0.6, 0.25], [0.61, 0.29], [0.625, 0.3], [0.635, 0.28], [0.64, 0.22]] },
  { name: 'lotus-down', sides: 32, pts: [[0.64, 0.23], [0.65, 0.2], [0.655, 0.22], [0.665, 0.19], [0.67, 0.17]] },
  { name: 'lotus-up', sides: 32, pts: [[0.67, 0.15], [0.68, 0.19], [0.69, 0.17], [0.7, 0.2], [0.71, 0.15]] },
  { name: 'bud-1', sides: 32, pts: bud.slice(0, 7) },
  { name: 'bud-2', sides: 32, pts: bud.slice(6) },
  { name: 'hti', sides: 32, pts: hti() },
  { name: 'vane', sides: 32, pts: [[0.96, 0.025], [0.962, 0.04], [0.975, 0.012]] },
  { name: 'orb', sides: 32, pts: [[0.975, 0.012], [0.983, 0.022], [0.993, 0.015], [1, 0]] },
];

/** The profile bands scaled to a stupa of this height and base radius. */
export function stupaBands(height: number, baseRadius: number): StupaBand[] {
  return BANDS.map((b) => ({ name: b.name, sides: b.sides, points: b.pts.map(([y, r]) => ({ y: y * height, r: r * baseRadius })) }));
}

/** Consecutive points with identical height and radius collapsed to one. */
function dedupe(points: ProfilePoint[]): ProfilePoint[] {
  return points.filter((p, i) => i === 0 || p.y !== points[i - 1]!.y || p.r !== points[i - 1]!.r);
}

/** Radius by height from the ground (y = 0, widest) to the tip (y = height, r = 0). */
export function stupaProfile(height: number, baseRadius: number): ProfilePoint[] {
  return dedupe(stupaBands(height, baseRadius).flatMap((b) => b.points));
}

/** Consecutive bands with the same number of sides, closed to the axis at both ends, for one lathe each. */
export function stupaLatheSections(height: number, baseRadius: number): { sides: number; points: ProfilePoint[] }[] {
  const sections: { sides: number; points: ProfilePoint[] }[] = [];
  for (const b of stupaBands(height, baseRadius)) {
    const last = sections.at(-1);
    if (last?.sides === b.sides) last.points.push(...b.points);
    else sections.push({ sides: b.sides, points: [...b.points] });
  }
  return sections.map((s) => {
    const first = s.points[0]!, end = s.points.at(-1)!;
    const closed = [{ y: first.y, r: 0 }, ...s.points, ...(end.r > 0 ? [{ y: end.y, r: 0 }] : [])];
    return { sides: s.sides, points: dedupe(closed) };
  });
}

/**
 * Platform over the whole footprint, the main stupa at its centre and a ring of shrines between them,
 * all sized from the footprint's shorter half-side so everything stays inside the footprint box.
 */
export function stupaLayout(l: MapLandmark, groundY: number): StupaLayout {
  const s = Math.min(l.hx, l.hz);
  const baseY = groundY + Math.min(5, 0.05 * l.height);
  const shrineR = 0.06 * s, ringR = 0.85 * s;
  const shrineH = Math.min(0.15 * l.height, 5 * shrineR);
  const c = Math.cos(l.angle), sn = Math.sin(l.angle);
  const shrines = Array.from({ length: SHRINES }, (_, i) => {
    const a = ((i + 0.5) * 2 * Math.PI) / SHRINES;
    const u = ringR * Math.cos(a), v = ringR * Math.sin(a);
    return { x: l.x + u * c - v * sn, z: l.z + u * sn + v * c, radius: shrineR, height: shrineH };
  });
  return {
    platform: { shape: 'box', x: l.x, z: l.z, hx: l.hx, hz: l.hz, angle: l.angle, y0: groundY - 1, y1: baseY, colour: WHITE },
    baseY,
    height: groundY + l.height - baseY,
    baseRadius: 0.6 * s,
    shrines,
  };
}

/** Colliders that enclose the drawn stupa (FR-043): platform box, one cylinder per band at its widest, one per shrine. */
export function stupaParts(l: MapLandmark, groundY: number): LandmarkPart[] {
  const { platform, baseY, height, baseRadius, shrines } = stupaLayout(l, groundY);
  const bands = stupaBands(height, baseRadius).map((b): LandmarkPart => ({
    shape: 'cylinder',
    x: l.x,
    z: l.z,
    radius: Math.max(...b.points.map((p) => p.r)),
    y0: baseY + b.points[0]!.y,
    y1: baseY + b.points.at(-1)!.y,
    colour: GOLD,
  }));
  const shrineParts = shrines.map((s): LandmarkPart => ({ shape: 'cylinder', x: s.x, z: s.z, radius: s.radius, y0: baseY, y1: baseY + s.height, colour: GOLD }));
  return [platform, ...bands, ...shrineParts];
}
