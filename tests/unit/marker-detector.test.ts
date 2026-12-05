import { describe, expect, it } from 'vitest';
import { MARKER_PRESETS, colorsOverlap, detectMarker, detectMarkers, pairLift, type ImageLike, type MarkerColor } from '../../src/tracking/marker-detector';
import { TRACKING } from '../../src/config/tuning';

const W = 160, H = 120;

function image(squares: { x: number; y: number; size: number; rgb: [number, number, number] }[]): ImageLike {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) data.set([110, 110, 110, 255], i * 4);
  for (const s of squares) {
    for (let y = s.y; y < s.y + s.size; y++) for (let x = s.x; x < s.x + s.size; x++) data.set([...s.rgb, 255], (y * W + x) * 4);
  }
  return { data, width: W, height: H };
}

const MAGENTA: MarkerColor = { hue: 300, tolerance: 20, minSaturation: 0.5, minValue: 0.35 };
const CYAN: MarkerColor = { hue: 180, tolerance: 20, minSaturation: 0.5, minValue: 0.35 };
const PINK: MarkerColor = { hue: 315, tolerance: 20, minSaturation: 0.5, minValue: 0.35 };

describe('detectMarker', () => {
  it('finds the centroid of a colored blob by HSV threshold', () => {
    const m = detectMarker(image([{ x: 40, y: 30, size: 10, rgb: [230, 30, 230] }]), MAGENTA)!;
    expect(m.x).toBeCloseTo(45 / W, 2);
    expect(m.y).toBeCloseTo(35 / H, 2);
    expect(m.area).toBeCloseTo(100 / (W * H), 4);
    expect(m.confidence).toBeGreaterThan(0.5);
  });

  it('ignores pixels of other hues and gray pixels', () => {
    expect(detectMarker(image([{ x: 40, y: 30, size: 10, rgb: [30, 200, 220] }]), MAGENTA)).toBeNull();
    expect(detectMarker(image([]), MAGENTA)).toBeNull();
  });

  it('rejects blobs smaller than 0.1% or larger than 10% of the frame', () => {
    // 0.1% of 19,200 px = 19.2 px.
    expect(detectMarker(image([{ x: 10, y: 10, size: 4, rgb: [230, 30, 230] }]), MAGENTA)).toBeNull();
    expect(detectMarker(image([{ x: 10, y: 10, size: 5, rgb: [230, 30, 230] }]), MAGENTA)).not.toBeNull();
    // 10% = 1,920 px.
    expect(detectMarker(image([{ x: 0, y: 0, size: 43, rgb: [230, 30, 230] }]), MAGENTA)).not.toBeNull();
    expect(detectMarker(image([{ x: 0, y: 0, size: 45, rgb: [230, 30, 230] }]), MAGENTA)).toBeNull();
  });

  it('uses the largest blob when there are several', () => {
    const m = detectMarker(
      image([
        { x: 10, y: 10, size: 6, rgb: [230, 30, 230] },
        { x: 100, y: 80, size: 12, rgb: [230, 30, 230] },
      ]),
      MAGENTA,
    )!;
    expect(m.x).toBeCloseTo(106 / W, 2);
  });
});

describe('detectMarkers', () => {
  const img = image([
    { x: 40, y: 30, size: 10, rgb: [230, 30, 230] },
    { x: 100, y: 70, size: 10, rgb: [30, 220, 220] },
  ]);

  it('finds two distinct markers with good confidence', () => {
    const r = detectMarkers(img, MAGENTA, CYAN);
    expect(r.a).not.toBeNull();
    expect(r.b).not.toBeNull();
    expect(r.confidence).toBeGreaterThan(0.5);
  });

  it('reports low confidence when the two colors overlap', () => {
    expect(detectMarkers(img, MAGENTA, PINK).confidence).toBeLessThan(0.3);
  });

  it('reports zero confidence when a marker is missing', () => {
    expect(detectMarkers(image([{ x: 40, y: 30, size: 10, rgb: [230, 30, 230] }]), MAGENTA, CYAN).confidence).toBe(0);
  });
});

describe('marker presets and pair height (FR-012)', () => {
  it('offers colour pairs that never overlap', () => {
    for (const [name, [a, b]] of Object.entries(MARKER_PRESETS)) expect(colorsOverlap(a, b), name).toBe(false);
  });

  it('gives the mean height of both markers above the hips, only when the pair is confident', () => {
    const metrics = { lean: 0, lift: 0.3, torsoLength: 0.25, hipMid: { x: 0.5, y: 0.8 } };
    const at = (y: number) => ({ x: 0.5, y, area: 0.01, confidence: 0.9 });
    expect(pairLift(metrics, { a: at(0.6), b: at(0.7), confidence: 0.9 })).toBeCloseTo((0.8 - 0.65) / 0.25, 6);
    expect(pairLift(metrics, { a: at(0.6), b: at(0.7), confidence: TRACKING.markerConfidence - 0.01 })).toBeNull();
    expect(pairLift(metrics, { a: at(0.6), b: null, confidence: 0 })).toBeNull();
    expect(pairLift(metrics, null)).toBeNull();
  });
});
