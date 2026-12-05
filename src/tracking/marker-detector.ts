import { TRACKING } from '../config/tuning';
import type { PoseMetrics } from './types';

export interface ImageLike {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface MarkerColor {
  /** Hue in degrees, 0–360. */
  hue: number;
  /** Allowed hue distance in degrees. */
  tolerance: number;
  /** 0–1 */
  minSaturation: number;
  /** 0–1 */
  minValue: number;
}

export interface Marker {
  /** Centroid, normalized unmirrored image coordinates. */
  x: number;
  y: number;
  /** Blob area as a fraction of the frame. */
  area: number;
  /** 0–1 */
  confidence: number;
}

export const MIN_AREA = 0.001;
export const MAX_AREA = 0.1;

const hueDistance = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

function matches(r: number, g: number, b: number, c: MarkerColor): boolean {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const v = max / 255;
  const s = max === 0 ? 0 : (max - min) / max;
  if (v < c.minValue || s < c.minSaturation || max === min) return false;
  let h: number;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  h = (h * 60 + 360) % 360;
  return hueDistance(h, c.hue) <= c.tolerance;
}

/**
 * Finds the largest blob of one marker color (FR-012): HSV threshold → 4-connected components →
 * area filter (0.1%–10% of the frame) → centroid. Run it on a downscaled frame (e.g. 160×120).
 */
export function detectMarker(img: ImageLike, color: MarkerColor): Marker | null {
  const { width: w, height: h, data } = img;
  const mask = new Uint8Array(w * h);
  let total = 0;
  for (let i = 0; i < w * h; i++) {
    if (matches(data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!, color)) {
      mask[i] = 1;
      total++;
    }
  }
  if (total === 0) return null;

  let best = { count: 0, sx: 0, sy: 0, minX: 0, maxX: 0, minY: 0, maxY: 0 };
  const stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (mask[start] !== 1) continue;
    const blob = { count: 0, sx: 0, sy: 0, minX: w, maxX: 0, minY: h, maxY: 0 };
    mask[start] = 2;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i - x) / w;
      blob.count++;
      blob.sx += x + 0.5;
      blob.sy += y + 0.5;
      blob.minX = Math.min(blob.minX, x);
      blob.maxX = Math.max(blob.maxX, x);
      blob.minY = Math.min(blob.minY, y);
      blob.maxY = Math.max(blob.maxY, y);
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (n >= 0 && mask[n] === 1) {
          mask[n] = 2;
          stack.push(n);
        }
      }
    }
    if (blob.count > best.count) best = blob;
  }

  const area = best.count / (w * h);
  if (area < MIN_AREA || area > MAX_AREA) return null;
  const compactness = best.count / ((best.maxX - best.minX + 1) * (best.maxY - best.minY + 1));
  return {
    x: best.sx / best.count / w,
    y: best.sy / best.count / h,
    area,
    confidence: compactness * (best.count / total),
  };
}

export function colorsOverlap(a: MarkerColor, b: MarkerColor): boolean {
  return hueDistance(a.hue, b.hue) < a.tolerance + b.tolerance;
}

/** Both prop markers; confidence is low when the colors overlap and zero when one is missing. */
export function detectMarkers(img: ImageLike, a: MarkerColor, b: MarkerColor): { a: Marker | null; b: Marker | null; confidence: number } {
  const ma = detectMarker(img, a);
  const mb = detectMarker(img, b);
  if (!ma || !mb) return { a: ma, b: mb, confidence: 0 };
  const confidence = Math.min(ma.confidence, mb.confidence) * (colorsOverlap(a, b) ? 0.2 : 1);
  return { a: ma, b: mb, confidence };
}

const preset = (hue: number): MarkerColor => ({ hue, tolerance: 18, minSaturation: 0.45, minValue: 0.35 });

/** Colour pairs offered in Settings (FR-012); hues far apart so the pair never overlaps. */
export const MARKER_PRESETS = {
  'pink-green': [preset(330), preset(120)],
  'blue-orange': [preset(215), preset(28)],
  'yellow-purple': [preset(55), preset(275)],
} as const satisfies Record<string, readonly [MarkerColor, MarkerColor]>;

export type MarkerPreset = keyof typeof MARKER_PRESETS;

/** Prop height (mean of both centroids) above the hips in torso lengths, or null unless the pair is confident. */
export function pairLift(m: PoseMetrics, pair: { a: Marker | null; b: Marker | null; confidence: number } | null): number | null {
  if (!pair?.a || !pair.b || pair.confidence < TRACKING.markerConfidence) return null;
  return (m.hipMid.y - (pair.a.y + pair.b.y) / 2) / m.torsoLength;
}
