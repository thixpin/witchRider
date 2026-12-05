import { WORLD } from '../config/tuning';
import type { Collider } from '../flight/collision';
import type { Gem } from '../gameplay/gems';
import type { RingSpot } from '../gameplay/ring-hunt';
import type { ManifestEntry } from '../persistence/map-cache';
import type { Course } from './course';

/** The baked Yangon map (FR-031, data-model "Yangon map"). Pure: no DOM, no Three.js. */
export interface MapManifest {
  version: string;
  source: string;
  osmDate: string;
  origin: { lat: number; lon: number };
  chunkSize: number;
  groundY: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  water: [number, number][][];
  course: {
    spawn: { x: number; y: number; z: number; yaw: number };
    rings: { x: number; y: number; z: number; nx: number; nz: number; r: number }[];
  };
  gemCount: number;
  chunks: ManifestEntry[];
}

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
}

export interface MapChunk {
  key: string;
  buildings: MapBuilding[];
  landmarks: MapLandmark[];
  streets: MapStreet[];
  rings: RingSpot[];
  gems: Gem[];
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
  return {
    key,
    buildings: arr(c.buildings, 'buildings').map((b) => {
      const [x, z, hx, hz, angle, height, facade, roof, colour] = tuple(b, 9, 'building') as [number, number, number, number, number, number, number, number, number];
      if (hx <= 0 || hz <= 0 || height <= 0 || !FACADES[facade] || !ROOFS[roof]) fail('building values');
      return { x, z, hx, hz, angle, height, facade, roof, colour };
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
      const [k, x0, z0, x1, z1] = tuple(s, 5, 'street') as [number, number, number, number, number];
      return { kind: STREET_KINDS[k] ?? fail('street kind'), x0, z0, x1, z1 };
    }),
    rings: arr(c.rings, 'rings').map((r) => {
      const [x, z, dx, dz, radius, width] = tuple(r, 6, 'ring spot') as [number, number, number, number, number, number];
      return { x, z, dx, dz, r: radius, width };
    }),
    gems: arr(c.gems, 'gems').map((g, i) => {
      const [x, z, h] = tuple(g, 3, 'gem') as [number, number, number];
      return { id: `${key}:${i}`, x, y: manifest.groundY + h, z };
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
    case 'stupa': {
      const terrace = Math.min(8, 0.08 * h);
      return [
        box(0, 0, long, short, g - 1, g + terrace, WHITE),
        round('cylinder', 0, 0, 0.8 * short, g + terrace, g + 0.3 * h, GOLD),
        round('dome', 0, 0, 0.65 * short, g + 0.3 * h, g + 0.62 * h, GOLD),
        round('cone', 0, 0, 0.32 * short, g + 0.62 * h, g + 0.9 * h, GOLD),
        round('cone', 0, 0, 0.08 * short, g + 0.9 * h, g + h, GOLD),
      ];
    }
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

/** Colliders for a chunk: one oriented box per building (the drawn box, FR-035) plus landmark parts. */
export function chunkColliders(chunk: MapChunk, groundY: number): Collider[] {
  return [
    ...chunk.buildings.map((b): Collider => ({ kind: 'obb', x: b.x, z: b.z, hx: b.hx, hz: b.hz, angle: b.angle, y0: groundY - 1, y1: groundY + b.height })),
    ...chunk.landmarks.flatMap((l) => landmarkParts(l, groundY).map(partCollider)),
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
