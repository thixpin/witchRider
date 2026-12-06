import { WORLD } from '../config/tuning';
import type { Collider } from '../flight/collision';
import type { Gem } from '../gameplay/gems';
import type { RingSpot } from '../gameplay/ring-hunt';
import type { ManifestEntry } from '../persistence/map-cache';
import type { Course } from './course';
import { stupaParts } from './stupa';

/** The baked Yangon map (FR-031, data-model "Yangon map"). Pure: no DOM, no Three.js. */
export interface MapManifest {
  version: string;
  source: string;
  osmDate: string;
  origin: { lat: number; lon: number };
  chunkSize: number;
  groundY: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Township outlines for the HUD (FR-046). */
  townships: Township[];
  /** People's Park, where every flight starts (FR-041). */
  park: { name: string; outline: [number, number][] };
  water: [number, number][][];
  course: {
    spawn: { x: number; y: number; z: number; yaw: number };
    rings: { x: number; y: number; z: number; nx: number; nz: number; r: number }[];
  };
  gemCount: number;
  chunks: ManifestEntry[];
}

export interface Township {
  name: string;
  nameMy: string;
  outline: [number, number][];
}

/** Building archetypes (FR-042, R-22). */
export const ARCHETYPES = ['shophouse', 'house', 'midrise', 'tower', 'civic', 'religious'] as const;

export const FACADES = ['shophouse', 'colonial', 'glass', 'residential', 'plain'] as const;
export const ROOFS = ['flat', 'hipped', 'dome'] as const;

export interface MapBuilding {
  x: number;
  z: number;
  hx: number;
  hz: number;
  angle: number;
  height: number;
  facade: number;
  roof: number;
  /** 0xRRGGBB from OSM, or -1 for the facade's own palette. */
  colour: number;
  /** Index into ARCHETYPES. */
  archetype: number;
}

/** OSM or planted tree: trunk and crown are solid (FR-044). */
export interface MapTree {
  x: number;
  z: number;
  height: number;
  radius: number;
}

/** Street lamp at the curb; `angle` points the arm over the road (decorative, no collider). */
export interface MapLamp {
  x: number;
  z: number;
  angle: number;
}

/** Signboard flush with a facade, facing out along `angle` (decorative, no collider). */
export interface MapSign {
  x: number;
  z: number;
  angle: number;
  width: number;
  height: number;
  /** Bottom edge above the ground. */
  y: number;
  colour: number;
}

export type LandmarkKind = 'stupa' | 'church' | 'mosque' | 'station' | 'colonial' | 'tower' | 'hall';

export interface MapLandmark {
  id: number;
  name: string;
  kind: LandmarkKind;
  x: number;
  z: number;
  hx: number;
  hz: number;
  angle: number;
  height: number;
}

export interface MapStreet {
  kind: 'major' | 'minor' | 'alley';
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  name: string | null;
}

export interface MapChunk {
  key: string;
  buildings: MapBuilding[];
  landmarks: MapLandmark[];
  streets: MapStreet[];
  rings: RingSpot[];
  gems: Gem[];
  trees: MapTree[];
  lamps: MapLamp[];
  signs: MapSign[];
}

const fail = (what: string): never => {
  throw new Error(`Invalid map data: ${what}`);
};
const num = (v: unknown, what: string): number => (typeof v === 'number' && Number.isFinite(v) ? v : fail(what));
const arr = (v: unknown, what: string): unknown[] => (Array.isArray(v) ? v : fail(what));
const obj = (v: unknown, what: string): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : fail(what));
const str = (v: unknown, what: string): string => (typeof v === 'string' ? v : fail(what));
const tuple = (v: unknown, n: number, what: string): number[] => {
  const a = arr(v, what);
  if (a.length !== n) fail(what);
  return a.map((x) => num(x, what));
};

export function parseManifest(text: string): MapManifest {
  const m = obj(JSON.parse(text), 'manifest');
  const b = obj(m.bounds, 'bounds');
  const c = obj(m.course, 'course');
  const spawn = obj(c.spawn, 'spawn');
  const origin = obj(m.origin, 'origin');
  return {
    version: str(m.version, 'version'),
    source: str(m.source, 'source'),
    osmDate: str(m.osmDate, 'osmDate'),
    origin: { lat: num(origin.lat, 'lat'), lon: num(origin.lon, 'lon') },
    chunkSize: num(m.chunkSize, 'chunkSize'),
    groundY: num(m.groundY, 'groundY'),
    bounds: { minX: num(b.minX, 'bounds'), maxX: num(b.maxX, 'bounds'), minZ: num(b.minZ, 'bounds'), maxZ: num(b.maxZ, 'bounds') },
    townships: arr(m.townships, 'townships').map((t) => {
      const o = obj(t, 'township');
      return { name: str(o.name, 'township'), nameMy: str(o.nameMy, 'township'), outline: arr(o.outline, 'township').map((pt) => tuple(pt, 2, 'township point') as [number, number]) };
    }),
    park: (() => {
      const o = obj(m.park, 'park');
      return { name: str(o.name, 'park'), outline: arr(o.outline, 'park').map((pt) => tuple(pt, 2, 'park point') as [number, number]) };
    })(),
    water: arr(m.water, 'water').map((p) => arr(p, 'water').map((pt) => tuple(pt, 2, 'water point') as [number, number])),
    course: {
      spawn: { x: num(spawn.x, 'spawn'), y: num(spawn.y, 'spawn'), z: num(spawn.z, 'spawn'), yaw: num(spawn.yaw, 'spawn') },
      rings: arr(c.rings, 'rings').map((r) => {
        const o = obj(r, 'ring');
        return { x: num(o.x, 'ring'), y: num(o.y, 'ring'), z: num(o.z, 'ring'), nx: num(o.nx, 'ring'), nz: num(o.nz, 'ring'), r: num(o.r, 'ring') };
      }),
    },
    gemCount: num(m.gemCount, 'gemCount'),
    chunks: arr(m.chunks, 'chunks').map((e) => {
      const o = obj(e, 'chunk entry');
      const sha256 = str(o.sha256, 'sha256');
      if (!/^[0-9a-f]{64}$/.test(sha256)) fail('sha256');
      return { key: str(o.key, 'key'), file: str(o.file, 'file'), sha256, bytes: num(o.bytes, 'bytes') };
    }),
  };
}

const KINDS: readonly LandmarkKind[] = ['stupa', 'church', 'mosque', 'station', 'colonial', 'tower', 'hall'];
const STREET_KINDS = ['major', 'minor', 'alley'] as const;

export function parseChunk(text: string, manifest: Pick<MapManifest, 'groundY'>): MapChunk {
  const c = obj(JSON.parse(text), 'chunk');
  const key = str(c.key, 'key');
  const names = arr(c.names, 'names').map((n) => str(n, 'name'));
  return {
    key,
    buildings: arr(c.buildings, 'buildings').map((b) => {
      const [x, z, hx, hz, angle, height, facade, roof, colour, archetype] = tuple(b, 10, 'building') as [number, number, number, number, number, number, number, number, number, number];
      if (hx <= 0 || hz <= 0 || height <= 0 || !FACADES[facade] || !ROOFS[roof] || !ARCHETYPES[archetype]) fail('building values');
      return { x, z, hx, hz, angle, height, facade, roof, colour, archetype };
    }),
    landmarks: arr(c.landmarks, 'landmarks').map((l) => {
      const o = obj(l, 'landmark');
      const kind = str(o.kind, 'landmark kind') as LandmarkKind;
      if (!KINDS.includes(kind)) fail('landmark kind');
      return {
        id: num(o.id, 'landmark'),
        name: str(o.name, 'landmark'),
        kind,
        x: num(o.x, 'landmark'),
        z: num(o.z, 'landmark'),
        hx: num(o.hx, 'landmark'),
        hz: num(o.hz, 'landmark'),
        angle: num(o.angle, 'landmark'),
        height: num(o.height, 'landmark'),
      };
    }),
    streets: arr(c.streets, 'streets').map((s) => {
      const [k, x0, z0, x1, z1, n] = tuple(s, 6, 'street') as [number, number, number, number, number, number];
      return { kind: STREET_KINDS[k] ?? fail('street kind'), x0, z0, x1, z1, name: n < 0 ? null : (names[n] ?? fail('street name')) };
    }),
    rings: arr(c.rings, 'rings').map((r) => {
      const [x, z, dx, dz, radius, width] = tuple(r, 6, 'ring spot') as [number, number, number, number, number, number];
      return { x, z, dx, dz, r: radius, width };
    }),
    gems: arr(c.gems, 'gems').map((g, i) => {
      const [x, z, h] = tuple(g, 3, 'gem') as [number, number, number];
      return { id: `${key}:${i}`, x, y: manifest.groundY + h, z };
    }),
    trees: arr(c.trees, 'trees').map((t) => {
      const [x, z, height, radius] = tuple(t, 4, 'tree') as [number, number, number, number];
      return { x, z, height, radius };
    }),
    lamps: arr(c.lamps, 'lamps').map((l) => {
      const [x, z, angle] = tuple(l, 3, 'lamp') as [number, number, number];
      return { x, z, angle };
    }),
    signs: arr(c.signs, 'signs').map((g) => {
      const [x, z, angle, width, height, y, colour] = tuple(g, 7, 'sign') as [number, number, number, number, number, number, number];
      return { x, z, angle, width, height, y, colour };
    }),
  };
}

/** World offset of a point given in a footprint's local (u, v) axes. */
export function fromLocal(f: { x: number; z: number; angle: number }, u: number, v: number): { x: number; z: number } {
  const c = Math.cos(f.angle), s = Math.sin(f.angle);
  return { x: f.x + u * c - v * s, z: f.z + u * s + v * c };
}

/** One solid piece of a landmark; drawn and collided identically (FR-040). */
export type LandmarkPart =
  | { shape: 'box'; x: number; z: number; hx: number; hz: number; angle: number; y0: number; y1: number; colour: number }
  | { shape: 'cylinder' | 'cone' | 'dome'; x: number; z: number; radius: number; y0: number; y1: number; colour: number };

const GOLD = 0xd9a520, WHITE = 0xeee8dc, BRICK = 0xa5553a, STONE = 0xc9bfa8, GLASS = 0x6f8fa8, ROOF = 0x7a3b2e, GREEN = 0x5f8a6a;

/** Landmark geometry by kind (R-21). Every part stays inside the footprint box, so footprint clearance covers it. */
export function landmarkParts(l: MapLandmark, groundY: number): LandmarkPart[] {
  const g = groundY, h = l.height;
  // Long axis along local u.
  const long = Math.max(l.hx, l.hz), short = Math.min(l.hx, l.hz);
  const alongU = l.hx >= l.hz;
  const at = (along: number, across: number): { x: number; z: number } => (alongU ? fromLocal(l, along, across) : fromLocal(l, across, along));
  const box = (along: number, across: number, hl: number, hs: number, y0: number, y1: number, colour: number): LandmarkPart => {
    const p = at(along, across);
    return { shape: 'box', x: p.x, z: p.z, hx: alongU ? hl : hs, hz: alongU ? hs : hl, angle: l.angle, y0, y1, colour };
  };
  const round = (shape: 'cylinder' | 'cone' | 'dome', along: number, across: number, radius: number, y0: number, y1: number, colour: number): LandmarkPart => {
    const p = at(along, across);
    return { shape, x: p.x, z: p.z, radius, y0, y1, colour };
  };
  switch (l.kind) {
    case 'stupa':
      // Multi-tiered stupa: platform, banded profile and surrounding shrines (FR-043).
      return stupaParts(l, groundY);
    case 'church':
      return [
        box(0, 0, long, short, g - 1, g + 0.45 * h, STONE),
        box(long - 0.45 * short, 0, 0.4 * short, 0.4 * short, g + 0.45 * h, g + 0.65 * h, STONE),
        round('cone', long - 0.45 * short, 0, 0.35 * short, g + 0.65 * h, g + h, ROOF),
      ];
    case 'mosque': {
      const r = Math.min(2, 0.15 * short);
      return [
        box(0, 0, long, short, g - 1, g + 0.4 * h, WHITE),
        round('dome', 0, 0, 0.55 * short, g + 0.4 * h, g + 0.8 * h, GREEN),
        round('cylinder', long - r - 0.5, short - r - 0.5, r, g + 0.4 * h, g + h, WHITE),
      ];
    }
    case 'station':
      return [
        box(0, 0, long, short, g - 1, g + 0.5 * h, BRICK),
        box(0, 0, 0.5 * long, 0.8 * short, g + 0.5 * h, g + 0.7 * h, ROOF),
        box(0, 0, 0.15 * long, 0.6 * short, g + 0.7 * h, g + h, ROOF),
      ];
    case 'hall':
      return [
        box(0, 0, long, short, g - 1, g + 0.5 * h, WHITE),
        box(0, 0, 0.75 * long, 0.75 * short, g + 0.5 * h, g + 0.75 * h, GOLD),
        box(0, 0, 0.45 * long, 0.45 * short, g + 0.75 * h, g + h, GOLD),
      ];
    case 'colonial':
      return [box(0, 0, long, short, g - 1, g + 0.8 * h, STONE), box(0, 0, 0.2 * long, 0.3 * short, g + 0.8 * h, g + h, ROOF)];
    case 'tower':
      return [box(0, 0, long, short, g - 1, g + 0.92 * h, GLASS), box(0, 0, 0.6 * long, 0.6 * short, g + 0.92 * h, g + h, GLASS)];
  }
}

export function partCollider(p: LandmarkPart): Collider {
  return p.shape === 'box'
    ? { kind: 'obb', x: p.x, z: p.z, hx: p.hx, hz: p.hz, angle: p.angle, y0: p.y0, y1: p.y1 }
    : { kind: 'cylinder', x: p.x, z: p.z, radius: p.radius, y0: p.y0, y1: p.y1 };
}

/** One box of a building, from 1 m below ground to `top` above it; tiers nest inside the footprint. */
export interface BuildingTier {
  x: number;
  z: number;
  hx: number;
  hz: number;
  angle: number;
  /** Height of the tier's top above the ground. */
  top: number;
}

const TOWER = ARCHETYPES.indexOf('tower'), MIDRISE = ARCHETYPES.indexOf('midrise');

/**
 * Stepped tiers (FR-042, R-22): towers get a podium, a shaft inset 12 % and a crown inset 30 %; flat-roofed mid-rise
 * blocks of 16 m or more get a crown inset 15 % on the top floor. Every tier starts at ground level, so the drawn
 * boxes and the colliders are the same boxes and nothing hangs in the air.
 */
export function buildingTiers(b: MapBuilding): BuildingTier[] {
  const tier = (inset: number, top: number): BuildingTier => ({ x: b.x, z: b.z, hx: b.hx * (1 - inset), hz: b.hz * (1 - inset), angle: b.angle, top });
  if (b.roof !== 0) return [tier(0, b.height)];
  if (b.archetype === TOWER) return [tier(0, Math.min(10.6, 0.3 * b.height)), tier(0.12, 0.92 * b.height), tier(0.3, b.height)];
  if (b.archetype === MIDRISE && b.height >= 16) return [tier(0, b.height - 3.2), tier(0.15, b.height)];
  return [tier(0, b.height)];
}

/** Tree trunk and crown (FR-044). */
export function treeColliders(t: MapTree, groundY: number): Collider[] {
  return [
    { kind: 'cylinder', x: t.x, z: t.z, radius: 0.4, y0: groundY - 1, y1: groundY + 0.45 * t.height },
    { kind: 'cylinder', x: t.x, z: t.z, radius: t.radius, y0: groundY + 0.35 * t.height, y1: groundY + t.height },
  ];
}

/** Township containing a point, or null outside the nine (FR-046). */
export function townshipAt(m: Pick<MapManifest, 'townships'>, x: number, z: number): Township | null {
  for (const t of m.townships) {
    let inside = false;
    const o = t.outline;
    for (let i = 0, j = o.length - 1; i < o.length; j = i++) {
      const [xi, zi] = o[i]!, [xj, zj] = o[j]!;
      if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    if (inside) return t;
  }
  return null;
}

/** Name of the nearest named street segment within `within` metres (FR-046). */
export function nearestStreet(chunks: Iterable<Pick<MapChunk, 'streets'>>, x: number, z: number, within: number): string | null {
  let best: string | null = null, bestD = within;
  for (const c of chunks)
    for (const s of c.streets) {
      if (!s.name) continue;
      const dx = s.x1 - s.x0, dz = s.z1 - s.z0, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.x0) * dx + (z - s.z0) * dz) / L2));
      const d = Math.hypot(x - s.x0 - dx * t, z - s.z0 - dz * t);
      if (d <= bestD) [best, bestD] = [s.name, d];
    }
  return best;
}

/** Colliders for a chunk: every building tier (the drawn boxes, FR-035, FR-042), landmark parts and trees. */
export function chunkColliders(chunk: MapChunk, groundY: number): Collider[] {
  return [
    ...chunk.buildings.flatMap((b) => buildingTiers(b).map((t): Collider => ({ kind: 'obb', x: t.x, z: t.z, hx: t.hx, hz: t.hz, angle: t.angle, y0: groundY - 1, y1: groundY + t.top }))),
    ...chunk.landmarks.flatMap((l) => landmarkParts(l, groundY).map(partCollider)),
    ...chunk.trees.flatMap((t) => treeColliders(t, groundY)),
  ];
}

/** Race and Time Trial course from the manifest; its id carries the map version (FR-037). */
export function courseFromManifest(m: MapManifest): Course {
  const { spawn, rings } = m.course;
  return {
    id: `yangon-${m.version}`,
    seed: WORLD.seed,
    spawn: { position: { x: spawn.x, y: spawn.y, z: spawn.z }, yaw: spawn.yaw },
    rings: rings.map((r, index) => ({ index, center: { x: r.x, y: r.y, z: r.z }, normal: { x: r.nx, y: 0, z: r.nz }, radius: r.r })),
  };
}

/** Is a point over the baked map rectangle (flat city ground)? */
export function onMap(m: Pick<MapManifest, 'bounds'>, x: number, z: number, margin = 0): boolean {
  const b = m.bounds;
  return x >= b.minX - margin && x <= b.maxX + margin && z >= b.minZ - margin && z <= b.maxZ + margin;
}
