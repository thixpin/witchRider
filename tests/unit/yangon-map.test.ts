import { createHash } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { keyAt } from '../../src/world/map-streamer';
import { nearestStreet, townshipAt } from '../../src/world/yangon-map';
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

  it('classifies buildings into archetypes with taller blocks downtown and towers only from tagged heights (FR-042)', () => {
    const buildings = chunks.flatMap((c) => c.buildings);
    const count = (a: number): number => buildings.filter((b) => b.archetype === a).length;
    for (let a = 0; a < 6; a++) expect(count(a), `archetype ${a}`).toBeGreaterThan(10);
    for (const b of buildings.filter((x) => x.archetype === 3)) expect(b.height).toBeGreaterThanOrEqual(35);
    const median = (xs: number[]): number => [...xs].sort((p, q) => p - q)[Math.floor(xs.length / 2)]!;
    const downtown = manifest.townships.filter((t) => ['Kyauktada', 'Pabedan', 'Latha'].includes(t.name));
    expect(downtown).toHaveLength(3);
    const inTownship = (b: { x: number; z: number }): boolean => downtown.some((t) => townshipAt({ townships: [t] }, b.x, b.z) !== null);
    // Houses are low (1–2 floors unless OSM tags say otherwise).
    expect(median(buildings.filter((x) => x.archetype === 1).map((b) => b.height))).toBeLessThanOrEqual(8);
    const shophouses = buildings.filter((b) => b.archetype === 0);
    expect(median(shophouses.filter(inTownship).map((b) => b.height))).toBeGreaterThan(median(shophouses.filter((b) => !inTownship(b)).map((b) => b.height)));
  });

  it('carries the nine township outlines, street names and People\'s Park (FR-041, FR-046)', () => {
    expect(manifest.townships.map((t) => t.name).sort()).toEqual(['Ahlone', 'Bahan', 'Dagon', 'Kyauktada', 'Latha', 'Mingala Taungnyunt', 'Pabedan', 'Sanchaung', 'Tamwe']);
    for (const t of manifest.townships) expect(t.nameMy.length).toBeGreaterThan(0);
    const sule = chunks.flatMap((c) => c.landmarks).find((l) => l.name.startsWith('Sule'))!;
    expect(townshipAt(manifest, sule.x, sule.z)?.name).toBe('Kyauktada');
    const named = chunks.flatMap((c) => c.streets).filter((s) => s.name !== null);
    expect(named.length).toBeGreaterThan(5000);
    expect(nearestStreet(chunks, sule.x, sule.z, 80)).not.toBeNull();
    expect(manifest.park.outline.length).toBeGreaterThan(4);
  });

  it('stays within the ~2 MB map budget (SC-013)', () => {
    const total = manifest.chunks.reduce((n, e) => n + e.bytes, 0) + statSync(`${MAP_DIR}/manifest.json`).size;
    expect(total).toBeLessThanOrEqual(2.1 * 1024 * 1024);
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
