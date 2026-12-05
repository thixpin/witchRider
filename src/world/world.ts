import * as THREE from 'three';
import { QUALITY, type QualityLevel } from '../config/quality';
import { CollisionWorld, type Collider } from '../flight/collision';
import { buildCity, generateCity, type Building, type Road } from './city';
import { generateCourse, type Course, type Waypoint } from './course';
import { buildForest, generateForest, thinTrees, type Tree } from './forest';
import { mulberry32 } from './prng';
import { RingMeshes } from './rings';
import { buildRiver, riverX } from './river-valley';
import { buildSky, generateClouds, type Cloud } from './sky';
import { CITY_GROUND, buildTerrain, createHeightField, type Circle } from './terrain';

export type Region = 'city' | 'riverValley' | 'forest' | 'mountains';

export interface WorldConfig {
  seed: number;
  quality: QualityLevel;
}

/** Fixed region layout; the seed varies terrain, buildings, trees, clouds and the river's bends. */
export const REGIONS = {
  city: { x: -900, z: 1000, r: 480 } satisfies Circle,
  forest: { x: -800, z: -450, r: 520 } satisfies Circle,
  mountainsZ: -1100,
  valleyHalfWidth: 280,
} as const;

export interface WorldLayout {
  seed: number;
  heightAt: (x: number, z: number) => number;
  riverPhase: number;
  buildings: Building[];
  roads: Road[];
  trees: Tree[];
  clouds: Cloud[];
  course: Course;
  /** Every collider, with all trees (the course is validated against these). */
  colliders: Collider[];
  regionAt: (x: number, z: number) => Region | null;
}

const treeCollider = (t: Tree): Collider => ({ kind: 'cylinder', x: t.x, z: t.z, radius: t.radius, y0: t.y, y1: t.y + t.height });

/** Pure world generation from a 32-bit seed (FR-004, research R-08): same seed, same layout. */
export function generateWorldLayout(seed: number): WorldLayout {
  const rng = mulberry32(seed);
  const riverPhase = rng() * Math.PI * 2;
  const heightAt = createHeightField({ seed, city: REGIONS.city, riverPhase, mountainsZ: REGIONS.mountainsZ });
  const distTo = (c: Circle, x: number, z: number): number => Math.hypot(x - c.x, z - c.z);
  const regionAt = (x: number, z: number): Region | null => {
    if (z < REGIONS.mountainsZ) return 'mountains';
    if (distTo(REGIONS.city, x, z) < REGIONS.city.r + 40) return 'city';
    if (distTo(REGIONS.forest, x, z) < REGIONS.forest.r) return 'forest';
    if (Math.abs(x - riverX(z, riverPhase)) < REGIONS.valleyHalfWidth) return 'riverValley';
    return null;
  };

  const { buildings, roads } = generateCity(rng, REGIONS.city, CITY_GROUND);
  const trees = generateForest(rng, REGIONS.forest, heightAt, (x, z) => distTo(REGIONS.city, x, z) < REGIONS.city.r + 80 || Math.abs(x - riverX(z, riverPhase)) < 120 || Math.hypot(x, z - 1750) < 120);
  const clouds = generateClouds(rng);
  const colliders: Collider[] = [
    { kind: 'heightfield', heightAt },
    ...buildings.map((b): Collider => ({ kind: 'box', min: b.min, max: b.max })),
    ...trees.map(treeCollider),
  ];
  const world = new CollisionWorld(colliders);
  const rx = (z: number): number => riverX(z, riverPhase);
  const c = REGIONS.city;
  const route: Waypoint[] = [
    { x: -350, z: 1450, clearance: 8 },
    // Into the city from the south and down the open avenue, weaving from side to side between the towers.
    { x: c.x, z: c.z + c.r + 60, clearance: 6 },
    { x: c.x + 20, z: c.z + 360, clearance: 6 },
    { x: c.x - 20, z: c.z + 180, clearance: 6 },
    { x: c.x + 20, z: c.z, clearance: 6 },
    { x: c.x - 20, z: c.z - 180, clearance: 6 },
    { x: c.x + 20, z: c.z - 360, clearance: 6 },
    { x: c.x, z: c.z - c.r - 60, clearance: 6 },
    { x: -300, z: 450, clearance: 6 },
    { x: 250, z: 250, clearance: 6 },
    // Low along the river valley.
    { x: rx(0), z: 0, clearance: 6 },
    { x: rx(-350), z: -350, clearance: 6 },
    { x: rx(-700), z: -700, clearance: 6 },
    { x: 150, z: -600, clearance: 6 },
    // Between the trees of the forest.
    { x: -350, z: -350, clearance: 6 },
    { x: -650, z: -480, clearance: 6 },
    { x: -950, z: -600, clearance: 6 },
    // Into the mountains.
    { x: -700, z: -1150, clearance: 10 },
    { x: -200, z: -1450, clearance: 10 },
    { x: 350, z: -1650, clearance: 10 },
  ];
  const course = generateCourse(seed, { x: 0, z: 1750, clearance: 60 }, route, world);
  return { seed, heightAt, riverPhase, buildings, roads, trees, clouds, course, colliders, regionAt };
}

export interface BuiltWorld {
  group: THREE.Group;
  background: THREE.Color;
  /** Colliders for what was actually built (trees thinned by quality). */
  colliders: Collider[];
  rings: RingMeshes;
}

/** Builds the Three.js scene for a layout at a quality level (replaces the US1 placeholder scene). */
export function buildWorld(layout: WorldLayout, quality: QualityLevel): BuiltWorld {
  const q = QUALITY[quality];
  const group = new THREE.Group();
  const sky = buildSky(layout.clouds, q);
  const trees = thinTrees(layout.trees, q.vegetationDensity);
  const rings = new RingMeshes(layout.course.rings);
  group.add(
    sky.group,
    buildTerrain(layout.heightAt, q.shadows),
    buildRiver(layout.riverPhase),
    buildCity(layout.buildings, layout.roads, CITY_GROUND, q.shadows),
    buildForest(trees, q.shadows),
    rings.group,
  );
  const colliders: Collider[] = [...layout.colliders.filter((c) => c.kind !== 'cylinder'), ...trees.map(treeCollider)];
  return { group, background: sky.background, colliders, rings };
}
