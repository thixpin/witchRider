import * as THREE from 'three';
import { WORLD } from '../config/tuning';
import { riverX } from './river-valley';

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Seeded 2D value noise in [0, 1]. */
export function valueNoise(seed: number): (x: number, z: number) => number {
  const hash = (ix: number, iz: number): number => {
    let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(seed, 2246822519);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (x, z) => {
    const ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz;
    const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
    return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), u), lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v);
  };
}

export interface Circle {
  x: number;
  z: number;
  r: number;
}

/** Axis-aligned rectangle in x/z (the baked map's flat ground). */
export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface TerrainShape {
  seed: number;
  /** Flat city ground at CITY_GROUND (the Yangon map). */
  city: Rect;
  riverPhase: number;
  /** Mountains rise north of this z (north = -Z). */
  mountainsZ: number;
}

export const CITY_GROUND = 6;
export const VALLEY_FLOOR = 0.5;

/**
 * Height in metres at (x, z): rolling hills, mountains in the north, a flattened city and a river
 * valley carved along `riverX`. Pure and deterministic for a given shape (research R-08).
 */
export function createHeightField(shape: TerrainShape): (x: number, z: number) => number {
  const n = valueNoise(shape.seed);
  const r = valueNoise(shape.seed ^ 0x5bd1e995);
  const fbm = (x: number, z: number): number => (n(x, z) * 4 + n(x * 2.1, z * 2.1) * 2 + n(x * 4.3, z * 4.3)) / 7;
  const ridged = (x: number, z: number): number => {
    const a = 1 - Math.abs(r(x, z) * 2 - 1), b = 1 - Math.abs(r(x * 2.2, z * 2.2) * 2 - 1);
    return (a * a * 2 + b * b) / 3;
  };
  return (x, z) => {
    let h = 8 + 18 * fbm(x / 700, z / 700);
    const m = smoothstep(shape.mountainsZ + 150, shape.mountainsZ - 350, z);
    if (m > 0) h += m * (90 + 330 * ridged(x / 420, z / 420));
    const outside = Math.hypot(Math.max(shape.city.minX - x, 0, x - shape.city.maxX), Math.max(shape.city.minZ - z, 0, z - shape.city.maxZ));
    const c = 1 - smoothstep(80, 450, outside);
    h = lerp(h, CITY_GROUND, c);
    const d = Math.abs(x - riverX(z, shape.riverPhase));
    h = lerp(VALLEY_FLOOR, h, smoothstep(60, 280, d));
    return Math.max(0, h);
  };
}

const COLORS = {
  sand: new THREE.Color(0xc9b98a),
  grass: new THREE.Color(0x5f9a4f),
  dark: new THREE.Color(0x3f7040),
  rock: new THREE.Color(0x857d74),
  snow: new THREE.Color(0xf2f4f7),
};

function chunkGeometry(heightAt: (x: number, z: number) => number, x0: number, z0: number, size: number, segments: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(size, size, segments, segments);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + x0 + size / 2, z = pos.getZ(i) + z0 + size / 2;
    const h = heightAt(x, z);
    pos.setXYZ(i, x, h, z);
    if (h < 2.5) c.copy(COLORS.sand);
    else if (h < 60) c.copy(COLORS.grass).lerp(COLORS.dark, Math.min(1, h / 60));
    else if (h < 300) c.copy(COLORS.dark).lerp(COLORS.rock, Math.min(1, (h - 60) / 120));
    else c.copy(COLORS.rock).lerp(COLORS.snow, Math.min(1, (h - 300) / 60));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** 8×8 chunks of 500 m, each with two levels of detail (10 m and ~42 m grid). */
export function buildTerrain(heightAt: (x: number, z: number) => number, receiveShadow: boolean): THREE.Group {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: false });
  const size = 500;
  for (let x0 = -WORLD.half; x0 < WORLD.half; x0 += size) {
    for (let z0 = -WORLD.half; z0 < WORLD.half; z0 += size) {
      const lod = new THREE.LOD();
      const high = new THREE.Mesh(chunkGeometry(heightAt, x0, z0, size, 50), material);
      const low = new THREE.Mesh(chunkGeometry(heightAt, x0, z0, size, 12), material);
      high.receiveShadow = receiveShadow;
      lod.addLevel(high, 0);
      lod.addLevel(low, 1100);
      group.add(lod);
    }
  }
  return group;
}
