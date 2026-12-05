import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { TrafficLayer } from '../../src/world/traffic';
import { TRAFFIC, agentPose, chunkAgents, type Agent } from '../../src/world/traffic-sim';
import type { MapStreet } from '../../src/world/yangon-map';
import { loadMap } from '../support/yangon';

const { manifest, chunks } = loadMap();
const len = (s: { x0: number; z0: number; x1: number; z1: number }): number => Math.hypot(s.x1 - s.x0, s.z1 - s.z0);

/** Position of a pose relative to its agent's segment: distance along and signed lateral offset (+ = right of x0→x1). */
function local(a: Agent, p: { x: number; z: number }): { along: number; lateral: number } {
  const L = len(a), dx = (a.x1 - a.x0) / L, dz = (a.z1 - a.z0) / L, px = p.x - a.x0, pz = p.z - a.z0;
  return { along: px * dx + pz * dz, lateral: px * -dz + pz * dx };
}

const all = chunks.map((c) => ({ chunk: c, ...chunkAgents(c) }));
const sample = <T>(xs: T[], n: number): T[] => xs.filter((_, i) => i % Math.max(1, Math.floor(xs.length / n)) === 0);

describe('street life simulation (FR-045, R-22)', () => {
  it('is deterministic per chunk key and differs between keys', () => {
    const c = chunks[0]!;
    expect(chunkAgents(c)).toEqual(chunkAgents({ key: c.key, streets: [...c.streets] }));
    expect(chunkAgents({ key: 'other', streets: c.streets })).not.toEqual(chunkAgents(c));
  });

  it('keeps every chunk within the caps, with speeds and offsets in range', () => {
    for (const { vehicles, pedestrians } of all) {
      expect(vehicles.length).toBeLessThanOrEqual(TRAFFIC.maxVehicles);
      expect(pedestrians.length).toBeLessThanOrEqual(TRAFFIC.maxPedestrians);
      for (const v of vehicles) {
        expect(v.speed).toBeGreaterThanOrEqual(8);
        expect(v.speed).toBeLessThanOrEqual(14);
        expect(len(v)).toBeGreaterThanOrEqual(TRAFFIC.minVehicleStreet);
      }
      for (const p of pedestrians) {
        expect(p.speed).toBeGreaterThanOrEqual(1.2);
        expect(p.speed).toBeLessThanOrEqual(1.6);
        expect([5.5, 4.5, 1.2]).toContain(Math.abs(p.offset));
      }
    }
    expect(all.reduce((n, a) => n + a.vehicles.length + a.pedestrians.length, 0)).toBeGreaterThan(1000);
  });

  it('puts vehicles only on major and minor streets ≥ 30 m', () => {
    for (const { chunk, vehicles } of all) {
      for (const v of vehicles) {
        const s = chunk.streets.find((st) => st.x0 === v.x0 && st.z0 === v.z0 && st.x1 === v.x1 && st.z1 === v.z1);
        expect(s?.kind).not.toBe('alley');
      }
    }
  });

  it('scales counts with street length in chunks below the caps', () => {
    let expectedV = 0, gotV = 0, expectedP = 0, gotP = 0;
    for (const { chunk, vehicles, pedestrians } of all) {
      const ev = chunk.streets
        .filter((s) => s.kind !== 'alley' && len(s) >= TRAFFIC.minVehicleStreet)
        .reduce((n, s) => n + len(s) / TRAFFIC.vehicleSpacing[s.kind as 'major' | 'minor'], 0);
      const ep = chunk.streets.reduce((n, s) => n + len(s) / TRAFFIC.pedestrianSpacing, 0);
      if (ev < TRAFFIC.maxVehicles * 0.8) [expectedV, gotV] = [expectedV + ev, gotV + vehicles.length];
      if (ep < TRAFFIC.maxPedestrians * 0.8) [expectedP, gotP] = [expectedP + ep, gotP + pedestrians.length];
    }
    expect(expectedV).toBeGreaterThan(100);
    expect(expectedP).toBeGreaterThan(100);
    expect(gotV / expectedV).toBeGreaterThan(0.85);
    expect(gotV / expectedV).toBeLessThan(1.15);
    expect(gotP / expectedP).toBeGreaterThan(0.85);
    expect(gotP / expectedP).toBeLessThan(1.15);
  });

  it('a longer street gets more agents than a short one', () => {
    const street = (l: number): MapStreet[] => [{ kind: 'major', x0: 0, z0: 0, x1: l, z1: 0, name: null }];
    const count = (l: number): number => {
      let n = 0;
      for (let i = 0; i < 50; i++) n += chunkAgents({ key: `k${i}`, streets: street(l) }).vehicles.length;
      return n;
    };
    expect(count(600)).toBeGreaterThan(count(150) * 3);
    expect(chunkAgents({ key: 'a', streets: street(20) }).vehicles).toEqual([]);
  });

  it('keeps poses on their segment within the lane or sidewalk offset', { timeout: 60_000 }, () => {
    for (const { vehicles, pedestrians } of sample(all, 40)) {
      for (const a of [...vehicles, ...pedestrians]) {
        for (let t = 0; t < 120; t += 1.7) {
          const { along, lateral } = local(a, agentPose(a, t));
          expect(along).toBeGreaterThanOrEqual(-1e-6);
          expect(along).toBeLessThanOrEqual(len(a) + 1e-6);
          if (a.loop) expect(Math.abs(lateral)).toBeLessThanOrEqual(TRAFFIC.laneOffset + 1e-6);
          else expect(lateral).toBeCloseTo(a.offset, 6);
        }
      }
    }
  });

  it('moves continuously: a small step moves at most speed·dt', () => {
    const dt = 1 / 60;
    for (const { vehicles, pedestrians } of sample(all, 20)) {
      for (const a of [...vehicles, ...pedestrians]) {
        for (let t = 0; t < 60; t += 0.37) {
          const p = agentPose(a, t), q = agentPose(a, t + dt);
          expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThanOrEqual(a.speed * dt + 1e-6);
        }
      }
    }
  });

  it('faces the way it moves (yaw 0 faces −Z)', () => {
    const v = all.find((a) => a.vehicles.length > 0)!.vehicles[0]!;
    for (let t = 0; t < 30; t += 0.9) {
      const p = agentPose(v, t), q = agentPose(v, t + 0.01);
      const mx = (q.x - p.x) / 0.01, mz = (q.z - p.z) / 0.01;
      const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
      expect((mx * fx + mz * fz) / Math.hypot(mx, mz)).toBeGreaterThan(0.99);
    }
  });

  it('vehicles in opposite lanes face opposite ways (right-hand traffic)', () => {
    let right = 0, left = 0;
    for (const { vehicles } of sample(all, 40)) {
      for (const v of vehicles) {
        for (let t = 0; t < 60; t += 2.3) {
          const p = agentPose(v, t), { along, lateral } = local(v, p);
          if (along < TRAFFIC.laneOffset || along > len(v) - TRAFFIC.laneOffset) continue; // U-turn arcs
          const L = len(v), dot = (-Math.sin(p.yaw) * (v.x1 - v.x0) + -Math.cos(p.yaw) * (v.z1 - v.z0)) / L;
          if (lateral > 0) {
            right++;
            expect(dot).toBeGreaterThan(0.999);
          } else {
            left++;
            expect(dot).toBeLessThan(-0.999);
          }
        }
      }
    }
    expect(right).toBeGreaterThan(50);
    expect(left).toBeGreaterThan(50);
  });

  it('keeps the busiest 49 chunks (the streamed 7×7 window) under the layer capacity', () => {
    const top = (f: (a: (typeof all)[number]) => number): number =>
      all.map(f).sort((a, b) => b - a).slice(0, 49).reduce((n, x) => n + x, 0);
    expect(top((a) => a.vehicles.length)).toBeLessThanOrEqual(1500);
    expect(top((a) => a.pedestrians.length)).toBeLessThanOrEqual(2500);
  });
});

describe('TrafficLayer (FR-045)', () => {
  const three = all.filter((a) => a.vehicles.length > 0 && a.pedestrians.length > 0).slice(0, 4);
  const meshes = (layer: TrafficLayer): THREE.InstancedMesh[] => {
    const out: THREE.InstancedMesh[] = [];
    layer.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) out.push(o as THREE.InstancedMesh);
    });
    return out;
  };
  const counts = (layer: TrafficLayer): number[] => meshes(layer).map((m) => m.count);
  const expected = (sel: typeof three): number[] => {
    const v = sel.reduce((n, a) => n + a.vehicles.length, 0), p = sel.reduce((n, a) => n + a.pedestrians.length, 0);
    return [v, v, p, p];
  };

  it('draws with at most 4 instanced meshes and nothing else', () => {
    const layer = new TrafficLayer(manifest.groundY);
    let other = 0;
    layer.group.traverse((o) => {
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) other++;
    });
    expect(meshes(layer).length).toBeLessThanOrEqual(4);
    expect(other).toBe(0);
    expect(counts(layer)).toEqual([0, 0, 0, 0]);
    layer.dispose();
  });

  it('instance counts follow added and removed chunks; removal frees slots', () => {
    expect(three.length).toBeGreaterThanOrEqual(3);
    const layer = new TrafficLayer(manifest.groundY);
    for (const a of three) layer.addChunk(a.chunk);
    layer.addChunk(three[0]!.chunk); // duplicate add is a no-op
    expect(counts(layer)).toEqual(expected(three));
    layer.removeChunk(three[1]!.chunk.key);
    layer.removeChunk('nope');
    expect(counts(layer)).toEqual(expected([three[0]!, three[2]!, three[3]!]));
    for (const a of three) layer.removeChunk(a.chunk.key);
    expect(counts(layer)).toEqual([0, 0, 0, 0]);
    layer.addChunk(three[1]!.chunk);
    expect(counts(layer)).toEqual(expected([three[1]!]));
    layer.dispose();
  });

  it('never exceeds its capacity', () => {
    const layer = new TrafficLayer(manifest.groundY, { vehicles: 10, pedestrians: 20 });
    for (const a of three) layer.addChunk(a.chunk);
    expect(counts(layer)).toEqual([10, 10, 20, 20]);
    layer.update(1);
    layer.dispose();
  });

  it('places instances at the agent poses on the ground, with per-instance colours', () => {
    const layer = new TrafficLayer(manifest.groundY);
    const a = three[0]!;
    layer.addChunk(a.chunk);
    layer.update(12.5);
    const [body, , ped] = meshes(layer);
    const m = new THREE.Matrix4(), pos = new THREE.Vector3(), c = new THREE.Color();
    body!.getMatrixAt(0, m);
    pos.setFromMatrixPosition(m);
    const p = agentPose(a.vehicles[0]!, 12.5);
    expect(pos.x).toBeCloseTo(p.x, 4);
    expect(pos.z).toBeCloseTo(p.z, 4);
    expect(pos.y).toBeGreaterThanOrEqual(manifest.groundY);
    expect(pos.y).toBeLessThan(manifest.groundY + 0.5);
    body!.getColorAt(0, c);
    expect(c.getHex()).toBe(a.vehicles[0]!.colour);
    ped!.getColorAt(0, c);
    expect(c.getHex()).toBe(a.pedestrians[0]!.colour);
    layer.dispose();
  });

  it('updates 100 frames without creating geometries or buffers', () => {
    const layer = new TrafficLayer(manifest.groundY);
    for (const a of three) layer.addChunk(a.chunk);
    const before = meshes(layer).map((m) => [m.geometry, m.instanceMatrix.array, m.instanceColor?.array]);
    const children = layer.group.children.length;
    const id0 = new THREE.BufferGeometry().id;
    for (let i = 0; i < 100; i++) layer.update(i / 60);
    expect(new THREE.BufferGeometry().id).toBe(id0 + 1);
    expect(meshes(layer).map((m) => [m.geometry, m.instanceMatrix.array, m.instanceColor?.array])).toEqual(before);
    meshes(layer).forEach((m, i) => {
      expect(m.geometry).toBe(before[i]![0]);
      expect(m.instanceMatrix.array).toBe(before[i]![1]);
    });
    expect(layer.group.children.length).toBe(children);
    layer.dispose();
  });
});
