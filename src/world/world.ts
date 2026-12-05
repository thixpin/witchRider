import * as THREE from 'three';
import { QUALITY, type QualityLevel } from '../config/quality';
import { WORLD } from '../config/tuning';
import type { Collider } from '../flight/collision';
import type { Course } from './course';
import { buildForest, generateForest, thinTrees, type Tree } from './forest';
import { mulberry32 } from './prng';
import { RingMeshes } from './rings';
import { buildRiver, riverX } from './river-valley';
import { buildSky, generateClouds, type Cloud } from './sky';
import { buildTerrain, createHeightField, type Circle } from './terrain';
import { buildWater } from './water';
import { courseFromManifest, onMap, type MapManifest } from './yangon-map';

export type Region = 'city' | 'riverValley' | 'forest' | 'mountains';

/** Outskirts around the Yangon map (FR-032): forest to the west, river valley to the east, mountains to the north. */
export const REGIONS = {
  forest: { x: -5000, z: 800, r: 900 } satisfies Circle,
  mountainsZ: -4300,
  valleyHalfWidth: 280,
} as const;

export interface WorldLayout {
  seed: number;
  heightAt: (x: number, z: number) => number;
  riverPhase: number;
  trees: Tree[];
  clouds: Cloud[];
  /** Race and Time Trial course and the spawn above the central chunk, from the baked map (FR-037). */
  course: Course;
  /** Terrain and every tree; map buildings are added per chunk as they stream in. */
  colliders: Collider[];
  regionAt: (x: number, z: number) => Region | null;
  map: MapManifest;
}

const treeCollider = (t: Tree): Collider => ({ kind: 'cylinder', x: t.x, z: t.z, radius: t.radius, y0: t.y, y1: t.y + t.height });

/** Pure world generation (FR-004, R-08): the seed varies the outskirts' terrain, trees, clouds and river bends. */
export function generateWorldLayout(seed: number, map: MapManifest): WorldLayout {
  const rng = mulberry32(seed);
  const riverPhase = rng() * Math.PI * 2;
  const heightAt = createHeightField({ seed, city: map.bounds, riverPhase, mountainsZ: REGIONS.mountainsZ });
  const regionAt = (x: number, z: number): Region | null => {
    if (Math.abs(x) > WORLD.half || Math.abs(z) > WORLD.half) return null;
    if (onMap(map, x, z)) return 'city';
    if (z < REGIONS.mountainsZ) return 'mountains';
    if (Math.hypot(x - REGIONS.forest.x, z - REGIONS.forest.z) < REGIONS.forest.r) return 'forest';
    if (Math.abs(x - riverX(z, riverPhase)) < REGIONS.valleyHalfWidth) return 'riverValley';
    return null;
  };
  const trees = generateForest(rng, REGIONS.forest, heightAt, (x, z) => onMap(map, x, z, 120) || Math.abs(x - riverX(z, riverPhase)) < 120);
  const clouds = generateClouds(rng);
  const colliders: Collider[] = [{ kind: 'heightfield', heightAt }, ...trees.map(treeCollider)];
  return { seed, heightAt, riverPhase, trees, clouds, course: courseFromManifest(map), colliders, regionAt, map };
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
  // Mapped lakes and the Yangon River, drawn on the flat city ground; water is not solid (FR-032).
  const water = buildWater(layout.map.water, layout.map.groundY);
  group.add(sky.group, buildTerrain(layout.heightAt, q.shadows), buildRiver(layout.riverPhase), water.mesh, buildForest(trees, q.shadows), rings.group);
  const colliders: Collider[] = [...layout.colliders.filter((c) => c.kind !== 'cylinder'), ...trees.map(treeCollider)];
  return { group, background: sky.background, colliders, rings };
}
