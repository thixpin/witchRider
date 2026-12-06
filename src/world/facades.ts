import * as THREE from 'three';
import { FACADES } from './yangon-map';

/** One texture tile covers one floor (3.2 m) high and this many metres wide (FR-039). */
export const FLOOR_HEIGHT = 3.2;
export const TILE_WIDTH = 4;

const SIZE = 64;
type Rgb = readonly [number, number, number];
type Painter = (px: (x0: number, y0: number, x1: number, y1: number, c: Rgb) => void) => void;

/*
 * Tiles are drawn bottom-up (row 0 = v 0 = floor level) on a light wall so the instance colour tints
 * the wall. Built from bytes rather than a canvas so it also runs in node tests.
 */
const WALL: Rgb = [236, 232, 224];
const FRAME: Rgb = [200, 194, 182];
const PAINTERS: Record<(typeof FACADES)[number], Painter> = {
  shophouse: (px) => {
    px(8, 14, 56, 46, FRAME);
    px(10, 16, 31, 44, [72, 128, 118]);
    px(33, 16, 54, 44, [72, 128, 118]);
    for (let y = 18; y < 44; y += 4) {
      px(10, y, 31, y + 1, [52, 98, 90]);
      px(33, y, 54, y + 1, [52, 98, 90]);
    }
    px(4, 9, 60, 12, [120, 112, 100]);
    for (let x = 6; x < 60; x += 4) px(x, 12, x + 1, 20, [120, 112, 100]);
    px(4, 20, 60, 21, [120, 112, 100]);
  },
  colonial: (px) => {
    px(0, 0, 64, 4, [214, 206, 190]);
    px(20, 8, 44, 48, FRAME);
    px(22, 10, 42, 46, [150, 170, 182]);
    for (let y = 46; y < 58; y++) {
      const half = Math.sqrt(Math.max(0, 144 - (y - 46) ** 2));
      px(Math.round(32 - half), y, Math.round(32 + half), y + 1, y < 56 ? [150, 170, 182] : FRAME);
    }
    px(31, 10, 33, 56, FRAME);
    px(22, 30, 42, 31, FRAME);
  },
  glass: (px) => {
    px(0, 0, 64, 64, [92, 116, 138]);
    px(0, 0, 64, 7, [150, 156, 162]);
    for (let x = 0; x < 64; x += 16) px(x, 0, x + 2, 64, [170, 176, 182]);
    for (let x = 2; x < 64; x += 16) px(x, 7, x + 7, 64, [104, 130, 152]);
  },
  residential: (px) => {
    for (const x of [8, 38]) {
      px(x - 1, 19, x + 19, 43, FRAME);
      px(x, 20, x + 18, 42, [84, 96, 108]);
      px(x + 8, 20, x + 10, 42, FRAME);
    }
    px(0, 16, 64, 18, [210, 204, 194]);
  },
  plain: (px) => {
    px(25, 21, 39, 39, FRAME);
    px(26, 22, 38, 38, [96, 104, 112]);
  },
};

let cache: THREE.DataTexture[] | null = null;

/** One procedural window texture per FACADES entry, shared by every chunk; never dispose these. */
export function facadeTextures(): THREE.DataTexture[] {
  cache ??= FACADES.map((style) => {
    const data = new Uint8Array(SIZE * SIZE * 4);
    const px = (x0: number, y0: number, x1: number, y1: number, c: Rgb): void => {
      for (let y = Math.max(0, y0); y < Math.min(SIZE, y1); y++) {
        for (let x = Math.max(0, x0); x < Math.min(SIZE, x1); x++) data.set([c[0], c[1], c[2], 255], (y * SIZE + x) * 4);
      }
    };
    px(0, 0, SIZE, SIZE, WALL);
    PAINTERS[style](px);
    const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    return tex;
  });
  return cache;
}
