#!/usr/bin/env node
// Bakes the Yangon city map (FR-031) from OpenStreetMap into same-origin chunks under public/maps/yangon/.
// Run by a maintainer, never at build or play time:
//   node scripts/bake-yangon-map.mjs            downloads once into .cache/osm/ (git-ignored), then bakes
//   node scripts/bake-yangon-map.mjs --offline  bakes from the cached download only
// Map data © OpenStreetMap contributors, ODbL 1.0 (docs/licenses.md).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const RAW = '.cache/osm/yangon-raw.json';
const OUT = 'public/maps/yangon';
const LANDMARKS = 'scripts/yangon-landmarks.json';
const ENDPOINT = 'https://overpass-api.de/api/interpreter';

/** Township relations: Kyauktada, Pabedan, Latha, Ahlone, Bahan, Dagon, Sanchaung, Mingalar Taung Nyunt, Tamwe. */
export const TOWNSHIP_RELATIONS = [5996668, 5996781, 5996684, 5996567, 5996574, 5996595, 5996819, 5996718, 5996842];
const WATER_BBOX = '16.74,96.10,16.84,96.20';

export const QUERY = `[out:json][timeout:300];
rel(id:${TOWNSHIP_RELATIONS.join(',')})->.r;
.r out tags bb;
.r map_to_area->.t;
(way["building"](area.t);way["highway"](area.t););
out tags geom qt;
.r out geom qt;
(way["natural"="water"](${WATER_BBOX});relation["natural"="water"](${WATER_BBOX});way["water"](${WATER_BBOX});way["waterway"="riverbank"](${WATER_BBOX});relation["waterway"="riverbank"](${WATER_BBOX}););
out tags geom qt;`;

async function download() {
  mkdirSync('.cache/osm', { recursive: true });
  // One query; back off politely while the public server is busy.
  for (const wait of [0, 30, 60, 120, 240, 480]) {
    if (wait) {
      console.log(`Overpass busy; retrying in ${wait} s`);
      await sleep(wait * 1000);
    }
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'witchrider-map-bake/1.0' },
      body: new URLSearchParams({ data: QUERY }),
    }).catch((e) => ({ ok: false, status: String(e) }));
    if (!res.ok) continue;
    const text = await res.text();
    try {
      if (JSON.parse(text).elements.length > 1000) {
        writeFileSync(RAW, text);
        return;
      }
    } catch {
      // Busy pages come back as HTML or truncated JSON.
    }
  }
  throw new Error('Overpass stayed busy; try again later');
}

// ---------------------------------------------------------------------------------------------------------

/** Map placement and tuning (research R-17 – R-19). */
export const MAP = {
  chunkSize: 500,
  groundY: 6,
  levelHeight: 3.2,
  ringMargin: 3,
  minRingRadius: 4,
  maxRingRadius: 10,
  ringBottom: 4,
  narrowWidth: 22,
  spotStep: 40,
  gemMinWidth: 7,
  gemMaxWidth: 16,
  gemCell: 700,
  courseRings: 20,
};

const r1 = (v) => Math.round(v * 10) / 10;
const r3 = (v) => Math.round(v * 1000) / 1000;

function bake(raw) {
  const townships = [...new Map(raw.elements.filter((e) => e.type === 'relation' && e.tags?.admin_level === '7' && e.bounds).map((e) => [e.id, e])).values()];
  if (townships.length !== TOWNSHIP_RELATIONS.length) throw new Error(`expected ${TOWNSHIP_RELATIONS.length} townships, got ${townships.length}`);
  const minLat = Math.min(...townships.map((t) => t.bounds.minlat)), maxLat = Math.max(...townships.map((t) => t.bounds.maxlat));
  const minLon = Math.min(...townships.map((t) => t.bounds.minlon)), maxLon = Math.max(...townships.map((t) => t.bounds.maxlon));
  const lat0 = (minLat + maxLat) / 2, lon0 = (minLon + maxLon) / 2;
  const phi = (lat0 * Math.PI) / 180;
  // Metres per degree at the map centre; east = +X, north = -Z.
  const mLat = 111132.92 - 559.82 * Math.cos(2 * phi) + 1.175 * Math.cos(4 * phi);
  const mLon = 111412.84 * Math.cos(phi) - 93.5 * Math.cos(3 * phi);
  const project = (p) => [(p.lon - lon0) * mLon, -(p.lat - lat0) * mLat];
  const bounds = { minX: r1((minLon - lon0) * mLon), maxX: r1((maxLon - lon0) * mLon), minZ: r1(-(maxLat - lat0) * mLat), maxZ: r1(-(minLat - lat0) * mLat) };

  const landmarkTable = new Map(JSON.parse(readFileSync(LANDMARKS, 'utf8')).landmarks.map((l) => [l.id, l]));
  const buildings = [];
  const landmarks = [];
  for (const e of raw.elements) {
    if (e.type !== 'way' || !e.tags?.building || !e.geometry || e.geometry.length < 4) continue;
    const box = minAreaBox(e.geometry.map(project));
    if (!box || box.hx < 1 || box.hz < 1) continue;
    const override = landmarkTable.get(e.id);
    if (override) {
      landmarks.push({ id: e.id, name: override.name, kind: override.kind, ...box, height: override.height ?? buildingHeight(e, box) });
      continue;
    }
    const height = buildingHeight(e, box);
    buildings.push({ id: e.id, ...box, height, ...buildingStyle(e, box, height) });
  }
  buildings.sort((a, b) => a.id - b.id);
  landmarks.sort((a, b) => a.id - b.id);
  const missing = [...landmarkTable.keys()].filter((id) => !landmarks.some((l) => l.id === id));
  if (missing.length) throw new Error(`landmarks not found in the download: ${missing.join(', ')}`);

  const kindOf = (h) =>
    ['trunk', 'trunk_link', 'primary', 'primary_link', 'secondary', 'secondary_link'].includes(h) ? 'major'
      : ['tertiary', 'tertiary_link', 'residential', 'unclassified', 'living_street'].includes(h) ? 'minor'
        : ['service', 'footway', 'path', 'steps', 'pedestrian', 'track', 'alley'].includes(h) ? 'alley' : null;
  const streets = [];
  for (const e of raw.elements) {
    if (e.type !== 'way' || !e.tags?.highway || !e.geometry) continue;
    const kind = kindOf(e.tags.highway);
    if (!kind) continue;
    const pts = e.geometry.map(project);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.5) streets.push({ id: e.id, kind, a, b });
    }
  }

  const water = [];
  for (const e of raw.elements) {
    const t = e.tags ?? {};
    if (t.building || t.highway || t.admin_level) continue;
    const rings = e.type === 'way' ? [e.geometry ?? []] : assembleOuter(e);
    for (const ring of rings) {
      if (ring.length < 4) continue;
      const poly = simplifyRing(ring.map(project), 4);
      if (poly.length >= 3 && Math.abs(area(poly)) > 400) water.push(poly);
    }
  }

  // Landmarks are obstacles too: spots and the course keep clear of their footprints.
  return { lat0, lon0, bounds, buildings, landmarks, streets, water, index: new BoxIndex([...buildings, ...landmarks]) };
}

/** Height (R-17): `height`, else `building:levels` × 3.2 m, else a deterministic estimate from id and footprint. */
function buildingHeight(e, box) {
  const t = e.tags;
  const num = (v) => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  let h = num(t.height) ?? (num(t['building:levels']) !== null ? num(t['building:levels']) * MAP.levelHeight + 1 : null);
  if (h === null) {
    const hash = (Math.imul(e.id ^ (e.id >>> 16), 0x45d9f3b) >>> 0) / 4294967296;
    const footprint = 4 * box.hx * box.hz;
    const base = footprint > 1500 ? 5 : footprint > 400 ? 3 : 2;
    h = (base + Math.floor(hash * 4)) * MAP.levelHeight + 1;
  }
  return r1(Math.min(250, Math.max(3, h)));
}

const FACADE = { shophouse: 0, colonial: 1, glass: 2, residential: 3, plain: 4 };
const ROOF = { flat: 0, hipped: 1, dome: 2 };
const NAMED_COLOURS = { white: 0xf2efe8, red: 0xa8432f, yellow: 0xe0c26a, blue: 0x5b7fa6, grey: 0x9a9a9a, gray: 0x9a9a9a, brown: 0x8a6a4a, gold: 0xd4af37, green: 0x6f8f5f, pink: 0xd9a5a5, orange: 0xd98a4a, beige: 0xd8cbb0 };

/** Facade, roof and colour (R-21): OSM tags when present, otherwise derived from type, height and a hash of the id. */
function buildingStyle(e, box, height) {
  const t = e.tags;
  const type = t.building;
  const hash = (Math.imul(e.id ^ (e.id >>> 11), 0x2c1b3c6d) >>> 0) / 4294967296;
  let facade;
  if (['apartments', 'residential', 'dormitory'].includes(type)) facade = height > 30 ? FACADE.glass : FACADE.residential;
  else if (['house', 'detached', 'hut', 'garage', 'shed'].includes(type)) facade = FACADE.plain;
  else if (['commercial', 'office', 'hotel', 'retail', 'supermarket'].includes(type)) facade = height > 25 ? FACADE.glass : FACADE.shophouse;
  else if (['church', 'mosque', 'temple', 'shrine', 'government', 'train_station', 'museum', 'public', 'civic'].includes(type) || t.historic) facade = FACADE.colonial;
  else if (height > 30) facade = FACADE.glass;
  else facade = hash < 0.45 ? FACADE.shophouse : hash < 0.75 ? FACADE.residential : hash < 0.9 ? FACADE.plain : FACADE.colonial;
  const shape = t['roof:shape'];
  let roof;
  if (shape) roof = ['dome', 'onion'].includes(shape) ? ROOF.dome : ['flat'].includes(shape) ? ROOF.flat : ROOF.hipped;
  else if (type === 'mosque') roof = ROOF.dome;
  else if (['house', 'shrine', 'temple', 'hut', 'church'].includes(type)) roof = ROOF.hipped;
  else roof = height < 10 && (hash * 7) % 1 < 0.35 ? ROOF.hipped : ROOF.flat;
  const colourTag = (t['building:colour'] ?? '').toLowerCase();
  const colour = /^#[0-9a-f]{6}$/.test(colourTag) ? parseInt(colourTag.slice(1), 16) : (NAMED_COLOURS[colourTag] ?? -1);
  return { facade, roof, colour };
}

/** Minimum-area oriented rectangle around a footprint (convex hull + rotating edges). */
function minAreaBox(pts) {
  const hull = convexHull(pts);
  if (hull.length < 3) return null;
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const [ax, az] = hull[i], [bx, bz] = hull[(i + 1) % hull.length];
    const angle = Math.atan2(bz - az, bx - ax);
    const c = Math.cos(angle), s = Math.sin(angle);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of hull) {
      const u = x * c + z * s, v = -x * s + z * c;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const a = (u1 - u0) * (v1 - v0);
    if (!best || a < best.a) {
      const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
      best = { a, x: cu * c - cv * s, z: cu * s + cv * c, hx: (u1 - u0) / 2, hz: (v1 - v0) / 2, angle };
    }
  }
  // Normalise to angle in [0, π/2) so equal boxes bake identically.
  let { x, z, hx, hz, angle } = best;
  while (angle < 0) {
    angle += Math.PI / 2;
    [hx, hz] = [hz, hx];
  }
  while (angle >= Math.PI / 2) {
    angle -= Math.PI / 2;
    [hx, hz] = [hz, hx];
  }
  return { x: r1(x), z: r1(z), hx: r1(hx), hz: r1(hz), angle: r3(angle) };
}

function convexHull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function assembleOuter(rel) {
  const parts = (rel.members ?? []).filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry).map((m) => m.geometry.map((g) => ({ lat: g.lat, lon: g.lon })));
  const key = (g) => `${g.lat},${g.lon}`;
  const rings = [];
  while (parts.length) {
    let ring = parts.shift();
    let grown = true;
    while (key(ring[0]) !== key(ring[ring.length - 1]) && grown) {
      grown = false;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        const end = key(ring[ring.length - 1]);
        if (key(p[0]) === end) ring = ring.concat(p.slice(1));
        else if (key(p[p.length - 1]) === end) ring = ring.concat([...p].reverse().slice(1));
        else continue;
        parts.splice(i, 1);
        grown = true;
        break;
      }
    }
    rings.push(ring);
  }
  return rings;
}

function area(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length];
    a += x0 * z1 - x1 * z0;
  }
  return a / 2;
}

/** Closed ring: simplify the two halves separately (the coincident endpoints would collapse it). */
function simplifyRing(pts, tol) {
  const open = pts.slice(0, -1);
  const mid = Math.floor(open.length / 2);
  return [...simplify(open.slice(0, mid + 1), tol), ...simplify([...open.slice(mid), open[0]], tol).slice(1, -1)];
}

/** Douglas–Peucker. */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i, j] = stack.pop();
    const [ax, az] = pts[i], [bx, bz] = pts[j];
    const L = Math.hypot(bx - ax, bz - az) || 1;
    let far = -1, dmax = tol;
    for (let k = i + 1; k < j; k++) {
      const d = Math.abs((bx - ax) * (az - pts[k][1]) - (ax - pts[k][0]) * (bz - az)) / L;
      if (d > dmax) {
        dmax = d;
        far = k;
      }
    }
    if (far >= 0) {
      keep[far] = 1;
      stack.push([i, far], [far, j]);
    }
  }
  return pts.filter((_, k) => keep[k]).map(([x, z]) => [r1(x), r1(z)]);
}

/** Uniform grid over building boxes for ray and distance queries. */
class BoxIndex {
  constructor(boxes, cell = 50) {
    this.cell = cell;
    this.grid = new Map();
    for (const b of boxes) {
      const r = Math.hypot(b.hx, b.hz);
      for (let i = Math.floor((b.x - r) / cell); i <= Math.floor((b.x + r) / cell); i++)
        for (let j = Math.floor((b.z - r) / cell); j <= Math.floor((b.z + r) / cell); j++) {
          const k = `${i},${j}`;
          (this.grid.get(k) ?? this.grid.set(k, []).get(k)).push(b);
        }
    }
  }
  near(x, z, r) {
    const out = new Set();
    for (let i = Math.floor((x - r) / this.cell); i <= Math.floor((x + r) / this.cell); i++)
      for (let j = Math.floor((z - r) / this.cell); j <= Math.floor((z + r) / this.cell); j++) for (const b of this.grid.get(`${i},${j}`) ?? []) out.add(b);
    return out;
  }
  /** Distance from a point to the nearest box footprint (0 inside), searching up to r. */
  distance(x, z, r = 40) {
    let d = r;
    for (const b of this.near(x, z, r)) d = Math.min(d, boxDistance(b, x, z));
    return d;
  }
  /** Distance along a 2D ray to the first box footprint, up to max. */
  ray(x, z, dx, dz, max) {
    let t = max;
    for (const b of this.near(x + (dx * max) / 2, z + (dz * max) / 2, max / 2 + 1)) t = Math.min(t, rayBox(b, x, z, dx, dz, t));
    return t;
  }
}

function toLocal(b, x, z) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const px = x - b.x, pz = z - b.z;
  return [px * c + pz * s, -px * s + pz * c];
}

function boxDistance(b, x, z) {
  const [u, v] = toLocal(b, x, z);
  const du = Math.max(Math.abs(u) - b.hx, 0), dv = Math.max(Math.abs(v) - b.hz, 0);
  return Math.hypot(du, dv);
}

function rayBox(b, x, z, dx, dz, max) {
  const [u, v] = toLocal(b, x, z);
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const du = dx * c + dz * s, dv = -dx * s + dz * c;
  let t0 = 0, t1 = max;
  for (const [p, d, h] of [[u, du, b.hx], [v, dv, b.hz]]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > h) return max;
      continue;
    }
    let a = (-h - p) / d, c2 = (h - p) / d;
    if (a > c2) [a, c2] = [c2, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, c2);
    if (t0 > t1) return max;
  }
  return t0;
}

/** Clear span across a street at a point: distances to the first building on each side (capped at 40 m). */
function clearSpan(index, x, z, dirX, dirZ) {
  const nx = -dirZ, nz = dirX;
  if (index.distance(x, z, 2) < 0.5) return null;
  const left = index.ray(x, z, nx, nz, 40), right = index.ray(x, z, -nx, -nz, 40);
  return { left, right, width: left + right, cx: x + (nx * (left - right)) / 2, cz: z + (nz * (left - right)) / 2 };
}

const segDist = (b, ax, az, bx, bz) => {
  // Distance from a box footprint to a segment, by sampling every metre (segments here are short).
  const L = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(L));
  let d = Infinity;
  for (let i = 0; i <= n; i++) d = Math.min(d, boxDistance(b, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n));
  return d;
};

/** Ring spots (R-18): across major and minor streets, sized to the clear span, ≥ ringMargin from every footprint. */
function ringSpots(m) {
  const spots = [];
  for (const s of m.streets) {
    if (s.kind === 'alley') continue;
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const dx = (s.b[0] - s.a[0]) / L, dz = (s.b[1] - s.a[1]) / L;
    for (let t = MAP.spotStep / 2; t < L; t += MAP.spotStep) {
      const span = clearSpan(m.index, s.a[0] + dx * t, s.a[1] + dz * t, dx, dz);
      if (!span || span.width < 2 * (MAP.minRingRadius + MAP.ringMargin)) continue;
      const nx = -dz, nz = dx;
      const near = [...m.index.near(span.cx, span.cz, MAP.maxRingRadius + MAP.ringMargin + 2)];
      let r = Math.floor(Math.min(MAP.maxRingRadius, span.width / 2 - MAP.ringMargin) * 2) / 2;
      for (; r >= MAP.minRingRadius; r -= 0.5) {
        const [ax, az, bx, bz] = [span.cx - nx * r, span.cz - nz * r, span.cx + nx * r, span.cz + nz * r];
        // Slack covers the 0.1 m rounding of positions and radius in the baked file.
        if (near.every((b) => segDist(b, ax, az, bx, bz) >= MAP.ringMargin + 0.25)) break;
      }
      if (r < MAP.minRingRadius) continue;
      spots.push({ x: r1(span.cx), z: r1(span.cz), dx: r3(dx), dz: r3(dz), r: r1(r), width: r1(span.width) });
    }
  }
  return dedupe(spots, 15);
}

/** Gem spots (R-19): the narrowest tucked-away gap per gemCell square, ≥ ringMargin from every footprint. */
function gemSpots(m) {
  const best = new Map();
  for (const s of m.streets) {
    if (s.kind === 'major') continue;
    const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const dx = (s.b[0] - s.a[0]) / L, dz = (s.b[1] - s.a[1]) / L;
    for (let t = 5; t < L; t += 20) {
      const span = clearSpan(m.index, s.a[0] + dx * t, s.a[1] + dz * t, dx, dz);
      if (!span || span.width < MAP.gemMinWidth || span.width > MAP.gemMaxWidth) continue;
      if (m.index.distance(span.cx, span.cz, 10) < MAP.ringMargin + 0.5) continue;
      const key = `${Math.floor(span.cx / MAP.gemCell)},${Math.floor(span.cz / MAP.gemCell)}`;
      const cur = best.get(key);
      if (!cur || span.width < cur.width || (span.width === cur.width && span.cx < cur.x)) best.set(key, { x: r1(span.cx), z: r1(span.cz), y: 5, width: span.width });
    }
  }
  return [...best.values()].sort((a, b) => a.z - b.z || a.x - b.x);
}

function dedupe(spots, minGap) {
  spots.sort((a, b) => a.x - b.x || a.z - b.z);
  const kept = [];
  const grid = new Map();
  for (const s of spots) {
    const i = Math.floor(s.x / minGap), j = Math.floor(s.z / minGap);
    let close = false;
    for (let a = -1; a <= 1 && !close; a++) for (let b = -1; b <= 1 && !close; b++) for (const k of grid.get(`${i + a},${j + b}`) ?? []) if (Math.hypot(k.x - s.x, k.z - s.z) < minGap) close = true;
    if (close) continue;
    kept.push(s);
    (grid.get(`${i},${j}`) ?? grid.set(`${i},${j}`, []).get(`${i},${j}`)).push(s);
  }
  return kept;
}

/** Seeded PRNG (same as src/world/prng.ts). */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ringY = (r) => MAP.groundY + MAP.ringBottom + r;

/** True when a sphere of radius `margin` moving from a to b stays clear of every footprint taller than its path. */
function pathClear(m, a, b, margin) {
  const L = Math.hypot(b.x - a.x, b.z - a.z);
  for (let t = 0; t <= L; t += 4) {
    const f = L ? t / L : 0;
    const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f, y = a.y + (b.y - a.y) * f;
    for (const box of m.index.near(x, z, margin + 1)) if (MAP.groundY + box.height > y - margin && boxDistance(box, x, z) < margin) return false;
  }
  return true;
}

/** Race and Time Trial course (FR-037): low street rings from near the centre, seeded, each reachable in a straight clear line. */
function raceCourse(m, spots) {
  const starts = spots.filter((s) => s.width < 40).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, 60);
  for (const start of starts) {
    for (const sign of [1, -1]) {
      const course = tryCourse(m, spots, start, { x: start.dx * sign, z: start.dz * sign });
      if (course) return course;
    }
  }
  throw new Error('no start spot gives a full course');
}

function tryCourse(m, spots, start, startDir) {
  const rng = mulberry32(20261205);
  // Spawn above the rooftops behind the first ring, so the first leg is a dive into the street.
  const spawn = { x: r1(start.x - startDir.x * 220), y: 40, z: r1(start.z - startDir.z * 220) };
  if (!pathClear(m, spawn, { x: start.x, y: ringY(start.r), z: start.z }, 4)) return null;
  const rings = [{ x: start.x, y: r1(ringY(start.r)), z: start.z, nx: r3(startDir.x), nz: r3(startDir.z), r: start.r }];
  let pos = { x: start.x, y: ringY(start.r), z: start.z }, dir = startDir;
  const used = new Set([start]);
  while (rings.length < MAP.courseRings) {
    let pick = null;
    for (const maxAngle of [35, 60, 90]) {
      const cos = Math.cos((maxAngle * Math.PI) / 180);
      const options = spots.filter((s) => {
        if (used.has(s)) return false;
        const vx = s.x - pos.x, vz = s.z - pos.z, d = Math.hypot(vx, vz);
        if (d < 150 || d > 330) return false;
        if ((vx * dir.x + vz * dir.z) / d < cos) return false;
        if (Math.abs((vx * s.dx + vz * s.dz) / d) < 0.8) return false;
        if (rings.some((r) => Math.hypot(r.x - s.x, r.z - s.z) < 120)) return false;
        return pathClear(m, pos, { x: s.x, y: ringY(s.r), z: s.z }, 4);
      });
      if (options.length) {
        pick = options[Math.floor(rng() * options.length)];
        break;
      }
    }
    if (!pick) return null;
    used.add(pick);
    const vx = pick.x - pos.x, vz = pick.z - pos.z, d = Math.hypot(vx, vz);
    const sign = vx * pick.dx + vz * pick.dz >= 0 ? 1 : -1;
    rings.push({ x: pick.x, y: r1(ringY(pick.r)), z: pick.z, nx: r3(pick.dx * sign), nz: r3(pick.dz * sign), r: pick.r });
    pos = { x: pick.x, y: ringY(pick.r), z: pick.z };
    dir = { x: vx / d, z: vz / d };
  }
  const yaw = Math.atan2(-(rings[0].x - spawn.x), -(rings[0].z - spawn.z));
  return { spawn: { ...spawn, yaw: r3(yaw) }, rings };
}

function write(m, osmDate) {
  const spots = ringSpots(m);
  const gems = gemSpots(m);
  const course = raceCourse(m, spots);
  const chunks = new Map();
  const keyOf = (x, z) => `${Math.floor(x / MAP.chunkSize)}_${Math.floor(z / MAP.chunkSize)}`;
  const chunk = (x, z) => {
    const k = keyOf(x, z);
    if (!chunks.has(k)) chunks.set(k, { key: k, buildings: [], landmarks: [], streets: [], rings: [], gems: [] });
    return chunks.get(k);
  };
  for (const b of m.buildings) chunk(b.x, b.z).buildings.push([b.x, b.z, b.hx, b.hz, b.angle, b.height, b.facade, b.roof, b.colour]);
  for (const l of m.landmarks) chunk(l.x, l.z).landmarks.push({ id: l.id, name: l.name, kind: l.kind, x: l.x, z: l.z, hx: l.hx, hz: l.hz, angle: l.angle, height: l.height });
  const kinds = { major: 0, minor: 1, alley: 2 };
  for (const s of m.streets) chunk((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2).streets.push([kinds[s.kind], r1(s.a[0]), r1(s.a[1]), r1(s.b[0]), r1(s.b[1])]);
  for (const s of spots) chunk(s.x, s.z).rings.push([s.x, s.z, s.dx, s.dz, s.r, s.width]);
  for (const g of gems) chunk(g.x, g.z).gems.push([g.x, g.z, g.y]);

  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const entries = [];
  for (const c of [...chunks.values()].sort((a, b) => (a.key < b.key ? -1 : 1))) {
    c.streets.sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[3] - b[3] || a[4] - b[4]);
    const bytes = Buffer.from(JSON.stringify(c));
    const file = `${c.key}.json`;
    writeFileSync(`${OUT}/${file}`, bytes);
    entries.push({ key: c.key, file, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length });
  }
  const version = createHash('sha256').update(entries.map((e) => e.sha256).join('')).digest('hex').slice(0, 12);
  const manifest = {
    version,
    source: '© OpenStreetMap contributors (ODbL 1.0)',
    osmDate,
    origin: { lat: Math.round(m.lat0 * 1e7) / 1e7, lon: Math.round(m.lon0 * 1e7) / 1e7 },
    chunkSize: MAP.chunkSize,
    groundY: MAP.groundY,
    bounds: m.bounds,
    water: m.water.sort((a, b) => a[0][0] - b[0][0] || a[0][1] - b[0][1]),
    course,
    gemCount: gems.length,
    chunks: entries,
  };
  writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest));
  const total = entries.reduce((s, e) => s + e.bytes, 0);
  console.log(`map ${version}: ${entries.length} chunks, ${(total / 1024).toFixed(0)} KiB; ${m.buildings.length} buildings, ${m.landmarks.length} landmarks, ${spots.length} ring spots (${spots.filter((s) => s.width <= MAP.narrowWidth).length} narrow), ${gems.length} gems, course ${course.rings.length} rings`);
}

function measure(m) {
  const { buildings, streets, water, index, bounds } = m;
  console.log('bounds', bounds, 'buildings', buildings.length, 'street segments', streets.length, 'water polygons', water.length);
  const heights = buildings.map((b) => b.height).sort((a, b) => a - b);
  console.log('height p10/p50/p90/max', heights[Math.floor(heights.length * 0.1)], heights[Math.floor(heights.length / 2)], heights[Math.floor(heights.length * 0.9)], heights.at(-1));
  for (const kind of ['major', 'minor', 'alley']) {
    const widths = [];
    let inside = 0, samples = 0;
    for (const s of streets.filter((q) => q.kind === kind)) {
      const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
      const dx = (s.b[0] - s.a[0]) / L, dz = (s.b[1] - s.a[1]) / L;
      for (let t = 10; t < L; t += MAP.spotStep) {
        const x = s.a[0] + dx * t, z = s.a[1] + dz * t;
        samples++;
        const span = clearSpan(index, x, z, dx, dz);
        if (!span) inside++;
        else widths.push(span.width);
      }
    }
    widths.sort((a, b) => a - b);
    const q = (f) => widths[Math.floor(widths.length * f)]?.toFixed(1);
    console.log(kind, 'samples', samples, 'inside a box', `${((100 * inside) / samples).toFixed(1)}%`, 'clear width p10/p25/p50/p75/p90', q(0.1), q(0.25), q(0.5), q(0.75), q(0.9));
  }
}

// ---------------------------------------------------------------------------------------------------------

const offline = process.argv.includes('--offline');
if (!existsSync(RAW)) {
  if (offline) throw new Error(`${RAW} is missing; run without --offline once`);
  await download();
}
if (process.argv.includes('--download-only')) process.exit(0);
const raw = JSON.parse(readFileSync(RAW, 'utf8'));
console.log(`OSM data from ${raw.osm3s.timestamp_osm_base}: ${raw.elements.length} elements`);
const baked = bake(raw);
if (process.argv.includes('--measure')) {
  measure(baked);
  process.exit(0);
}
write(baked, raw.osm3s.timestamp_osm_base);
