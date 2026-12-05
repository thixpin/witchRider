import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keyAt } from '../../src/world/map-streamer';
import { MAP_DIR, loadMap } from '../support/yangon';

const { manifest, chunks, raw } = loadMap();

describe('baked Yangon map (FR-031)', () => {
  it('lists every chunk file with its SHA-256, and nothing else is in the folder', () => {
    for (const e of manifest.chunks) {
      expect(createHash('sha256').update(raw.get(e.key)!).digest('hex'), e.key).toBe(e.sha256);
      expect(raw.get(e.key)!.length).toBe(e.bytes);
    }
    const files = readdirSync(MAP_DIR).filter((f) => f !== 'manifest.json').sort();
    expect(files).toEqual(manifest.chunks.map((e) => e.file).sort());
  });

  it('credits OpenStreetMap and records the snapshot', () => {
    expect(manifest.source).toContain('© OpenStreetMap contributors');
    expect(manifest.osmDate).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(manifest.version).toMatch(/^[0-9a-f]{12}$/);
  });

  it('puts each building, landmark, ring spot and gem in the chunk that holds it', () => {
    for (const c of chunks) {
      for (const b of [...c.buildings, ...c.landmarks]) expect(keyAt(b.x, b.z, manifest.chunkSize)).toBe(c.key);
      for (const r of c.rings) expect(keyAt(r.x, r.z, manifest.chunkSize)).toBe(c.key);
      for (const g of c.gems) expect(keyAt(g.x, g.z, manifest.chunkSize)).toBe(c.key);
    }
  });

  it('has the nine townships worth of buildings with plausible sizes and heights', () => {
    const buildings = chunks.flatMap((c) => c.buildings);
    expect(buildings.length).toBeGreaterThan(10_000);
    for (const b of buildings) {
      expect(b.hx).toBeGreaterThanOrEqual(1);
      expect(b.hz).toBeGreaterThanOrEqual(1);
      expect(b.height).toBeGreaterThanOrEqual(3);
      expect(b.height).toBeLessThanOrEqual(250);
      expect([0, 1, 2, 3, 4]).toContain(b.facade);
      expect([0, 1, 2]).toContain(b.roof);
    }
    // Heights vary (FR-039): not one flat skyline.
    expect(new Set(buildings.map((b) => Math.round(b.height / 3))).size).toBeGreaterThan(8);
  });

  it('is oriented east = +X, north = -Z: Sule Pagoda lies south-east of Shwedagon Pagoda', () => {
    const landmarks = chunks.flatMap((c) => c.landmarks);
    const shwedagon = landmarks.find((l) => l.name === 'Shwedagon Pagoda')!;
    const sule = landmarks.find((l) => l.name === 'Sule Pagoda')!;
    expect(sule.x).toBeGreaterThan(shwedagon.x + 500);
    expect(sule.z).toBeGreaterThan(shwedagon.z + 2000);
  });

  it('keeps streets open: few street centre-line samples fall inside a building box', () => {
    const buildings = chunks.flatMap((c) => c.buildings);
    const inside = (x: number, z: number): boolean =>
      buildings.some((b) => {
        const c = Math.cos(b.angle), s = Math.sin(b.angle);
        const u = (x - b.x) * c + (z - b.z) * s, v = -(x - b.x) * s + (z - b.z) * c;
        return Math.abs(u) < b.hx && Math.abs(v) < b.hz;
      });
    const samples = chunks.flatMap((c) => c.streets.filter((s) => s.kind !== 'alley')).filter((_, i) => i % 25 === 0);
    const hits = samples.filter((s) => inside((s.x0 + s.x1) / 2, (s.z0 + s.z1) / 2)).length;
    expect(samples.length).toBeGreaterThan(200);
    expect(hits / samples.length).toBeLessThan(0.05);
  });
});
