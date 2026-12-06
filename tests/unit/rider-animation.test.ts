import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FLIGHT } from '../../src/config/tuning';
import { CAPE_ROWS, capeOffsets, riderPose } from '../../src/flight/rider-animation';
import { RiderModel } from '../../src/render/rider-model';

const DEG = Math.PI / 180;

describe('rider animation (FR-027)', () => {
  it('rolls the rider into the turn, a little more than the broom', () => {
    expect(riderPose({ speed: 42, bank: 30 * DEG, pitch: 0 }).bodyRoll).toBeGreaterThan(0);
    expect(riderPose({ speed: 42, bank: -30 * DEG, pitch: 0 }).bodyRoll).toBeLessThan(0);
    expect(riderPose({ speed: 42, bank: 0, pitch: 0 }).bodyRoll).toBe(0);
    expect(Math.abs(riderPose({ speed: 42, bank: 45 * DEG, pitch: 0 }).bodyRoll)).toBeLessThan(25 * DEG);
  });

  it('leans forward, more as speed rises, within a natural range', () => {
    const slow = riderPose({ speed: 10, bank: 0, pitch: 0 }).lean;
    const fast = riderPose({ speed: 75, bank: 0, pitch: 0 }).lean;
    expect(slow).toBeGreaterThan(20 * DEG);
    expect(fast).toBeGreaterThan(slow);
    expect(fast).toBeLessThan(65 * DEG);
  });

  it('lifts the cape further back and flutters it harder with speed, always bounded', () => {
    const slow = riderPose({ speed: 10, bank: 0, pitch: 0 });
    const fast = riderPose({ speed: 75, bank: 0, pitch: 0 });
    expect(fast.capeLift).toBeGreaterThan(slow.capeLift);
    expect(fast.flutter).toBeGreaterThan(slow.flutter);
    for (let t = 0; t < 5; t += 0.37) {
      const rows = capeOffsets(fast, t);
      expect(rows).toHaveLength(CAPE_ROWS + 1);
      // Attached at the shoulders: the top row never moves.
      expect(rows[0]).toBe(0);
      for (const y of rows) expect(Math.abs(y)).toBeLessThan(0.4);
    }
  });

  it('flutters over time, more at the free end of the cape', () => {
    const p = riderPose({ speed: 55, bank: 0, pitch: 0 });
    const a = capeOffsets(p, 0.1), b = capeOffsets(p, 0.6);
    expect(a).not.toEqual(b);
    const swing = (i: number) => Math.max(...[0, 0.2, 0.4, 0.6, 0.8].map((t) => Math.abs(capeOffsets(p, t)[i]!)));
    expect(swing(CAPE_ROWS)).toBeGreaterThan(swing(1));
  });
});

describe('rider model (FR-027, T170)', () => {
  const ORIGIN = { x: 0, y: 0, z: 0 };
  const CRUISE = FLIGHT.cruiseSpeeds.normal;

  const meshes = (rider: RiderModel): THREE.Mesh[] => {
    const out: THREE.Mesh[] = [];
    rider.root.traverse((o) => {
      if (o instanceof THREE.Mesh) out.push(o as THREE.Mesh);
    });
    return out;
  };
  const named = (rider: RiderModel, name: string): THREE.Mesh => {
    const m = rider.root.getObjectByName(name);
    if (!(m instanceof THREE.Mesh)) throw new Error(`missing mesh ${name}`);
    return m as THREE.Mesh;
  };
  const positions = (mesh: THREE.Mesh): Float32Array => (mesh.geometry).attributes.position!.array as Float32Array;
  const vertex = (mesh: THREE.Mesh, i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute((mesh.geometry).attributes.position as THREE.BufferAttribute, i);

  /** Mean distance of the cloak vertices from their rest shape over a second of flight. */
  const cloakMotion = (speed: number, bank = 0): number => {
    const rider = new RiderModel();
    const cloak = named(rider, 'rider-cloak');
    const rest = cloak.userData.restPositions as Float32Array;
    let sum = 0;
    for (let f = 0; f < 60; f++) {
      rider.pose(ORIGIN, 0, 0, bank, speed, 1 / 60);
      const p = positions(cloak);
      for (let i = 0; i < p.length; i += 3) sum += Math.hypot(p[i]! - rest[i]!, p[i + 1]! - rest[i + 1]!, p[i + 2]! - rest[i + 2]!);
    }
    return sum / (60 * (rest.length / 3));
  };

  /** Mean cloak lift (local +Z) on the right side minus the left side. */
  const cloakTilt = (bank: number): number => {
    const rider = new RiderModel();
    rider.pose(ORIGIN, 0, 0, bank, CRUISE, 0.5);
    const p = positions(named(rider, 'rider-cloak'));
    let right = 0, left = 0, nr = 0, nl = 0;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i]! > 0.05) { right += p[i + 2]!; nr++; }
      if (p[i]! < -0.05) { left += p[i + 2]!; nl++; }
    }
    return right / nr - left / nl;
  };

  it('adds at most 4 draw calls for rider and broom', () => {
    const rider = new RiderModel();
    rider.pose(ORIGIN, 0, 0, 0, CRUISE, 1 / 60);
    let calls = 0;
    rider.root.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.InstancedMesh || o instanceof THREE.Points || o instanceof THREE.Line) calls++;
    });
    expect(calls).toBeGreaterThanOrEqual(3);
    expect(calls).toBeLessThanOrEqual(4);
  });

  it('has a broom tail of at least 60 individual bristles that splay toward the end', () => {
    const rider = new RiderModel();
    const broom = named(rider, 'rider-broom');
    const roots = broom.userData.bristleRoots as number[];
    const tips = broom.userData.bristleTips as number[];
    expect(tips.length).toBeGreaterThanOrEqual(60);
    expect(roots).toHaveLength(tips.length);
    const radius = (v: THREE.Vector3): number => Math.hypot(v.x, v.y);
    const rootR = Math.max(...roots.map((i) => radius(vertex(broom, i))));
    const tipR = tips.map((i) => radius(vertex(broom, i)));
    // Bound tight at the cord, fanned out at the end, and not all the same length.
    expect(Math.max(...tipR)).toBeGreaterThan(rootR * 2.5);
    const tipZ = tips.map((i) => vertex(broom, i).z);
    expect(Math.max(...tipZ) - Math.min(...tipZ)).toBeGreaterThan(0.1);
    for (const i of tips) expect(vertex(broom, i).z).toBeGreaterThan(Math.max(...roots.map((r) => vertex(broom, r).z)));
  });

  it('sways the bristles subtly with time', () => {
    const rider = new RiderModel();
    const broom = named(rider, 'rider-broom');
    const tip = (broom.userData.bristleTips as number[])[0]!;
    rider.pose(ORIGIN, 0, 0, 0, CRUISE, 0.1);
    const a = vertex(broom, tip);
    rider.pose(ORIGIN, 0, 0, 0, CRUISE, 0.3);
    const b = vertex(broom, tip);
    expect(a.distanceTo(b)).toBeGreaterThan(0.002);
    expect(a.distanceTo(b)).toBeLessThan(0.2);
  });

  it('has a ragged cloak hem of layered strips with uneven lengths', () => {
    const rider = new RiderModel();
    const cloak = named(rider, 'rider-cloak');
    const rest = cloak.userData.restPositions as Float32Array;
    const hem = cloak.userData.hemVertices as number[];
    expect(cloak.userData.strips).toBeGreaterThanOrEqual(6);
    expect(hem.length).toBeGreaterThanOrEqual(12);
    const lengths = hem.map((i) => -rest[i * 3 + 1]!);
    const mean = lengths.reduce((s, l) => s + l, 0) / lengths.length;
    const sd = Math.sqrt(lengths.reduce((s, l) => s + (l - mean) ** 2, 0) / lengths.length);
    expect(Math.max(...lengths) - Math.min(...lengths)).toBeGreaterThan(0.25);
    expect(sd).toBeGreaterThan(0.06);
  });

  it('colours the cloak soot-black: dark and not purple', () => {
    const cloak = named(new RiderModel(), 'rider-cloak');
    const material = cloak.material as THREE.MeshStandardMaterial;
    const colors = (cloak.geometry).attributes.color!;
    expect(material.vertexColors).toBe(true);
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < colors.count; i++) {
      const cr = colors.getX(i) * material.color.r, cg = colors.getY(i) * material.color.g, cb = colors.getZ(i) * material.color.b;
      expect(0.2126 * cr + 0.7152 * cg + 0.0722 * cb).toBeLessThan(0.12);
      r += cr; g += cg; b += cb;
    }
    r /= colors.count; g /= colors.count; b /= colors.count;
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeLessThan(0.06);
    // Purple reads as red and blue both well above green.
    expect(Math.min(r, b) - g).toBeLessThan(0.01);
    expect(b - g).toBeLessThan(0.01);
  });

  it('billows the cloak more with speed', () => {
    const slow = cloakMotion(FLIGHT.minSpeed);
    const fast = cloakMotion(FLIGHT.boostSpeed);
    expect(slow).toBeGreaterThan(0.005);
    expect(fast).toBeGreaterThan(slow * 1.5);
  });

  it('lifts and swings the cloak asymmetrically with bank', () => {
    const level = cloakTilt(0);
    expect(cloakTilt(0.6) - level).toBeGreaterThan(0.03);
    expect(cloakTilt(-0.6) - level).toBeLessThan(-0.03);
  });

  it('bends the hat tip back from the hat axis, with a worn, uneven finish', () => {
    const body = named(new RiderModel(), 'rider-body');
    const base = new THREE.Vector3().fromArray(body.userData.hatBase as number[]);
    const tip = vertex(body, body.userData.hatTip as number);
    // The model faces -Z, so "back" is +Z.
    expect(tip.y - base.y).toBeGreaterThan(0.3);
    expect(tip.z - base.z).toBeGreaterThan(0.1);
    expect(Math.abs(tip.x - base.x)).toBeLessThan(0.05);
    const [start, count] = body.userData.hatRange as [number, number];
    const colors = (body.geometry).attributes.color!;
    const lum: number[] = [];
    for (let i = start; i < start + count; i++) lum.push(0.2126 * colors.getX(i) + 0.7152 * colors.getY(i) + 0.0722 * colors.getZ(i));
    const mean = lum.reduce((s, l) => s + l, 0) / lum.length;
    expect(Math.max(...lum) - Math.min(...lum)).toBeGreaterThan(mean * 0.3);
  });

  it('bends the hat tip further back at speed', () => {
    const tipZ = (speed: number): number => {
      const rider = new RiderModel();
      rider.pose(ORIGIN, 0, 0, 0, speed, 0);
      const body = named(rider, 'rider-body');
      return vertex(body, body.userData.hatTip as number).z;
    };
    expect(tipZ(FLIGHT.boostSpeed)).toBeGreaterThan(tipZ(FLIGHT.minSpeed) + 0.03);
  });

  it('keeps both hands on the shaft and the arms reaching them', () => {
    const rider = new RiderModel();
    rider.pose(ORIGIN, 0, 0, 0.5, CRUISE, 1 / 60);
    const broom = named(rider, 'rider-broom');
    const hands = broom.userData.armEnds as number[][];
    expect(hands).toHaveLength(2);
    for (const ring of hands) {
      // Centre of the wrist ring at the end of each arm.
      const v = ring.reduce((c, i) => c.add(vertex(broom, i)), new THREE.Vector3()).divideScalar(ring.length);
      // On the shaft axis (x = y = 0) in front of the rider.
      expect(Math.hypot(v.x, v.y)).toBeLessThan(0.12);
      expect(v.z).toBeLessThan(0);
    }
  });

  it('does not allocate geometries or materials while animating', () => {
    const rider = new RiderModel();
    rider.pose(ORIGIN, 0, 0, 0, CRUISE, 1 / 60);
    const snapshot = () => meshes(rider).map((m) => [m, m.geometry, m.material, ...Object.values((m.geometry).attributes).map((a) => (a as THREE.BufferAttribute).array)]);
    const before = snapshot();
    for (let f = 0; f < 100; f++) rider.pose({ x: f, y: 20, z: -f }, f * 0.01, 0.1, Math.sin(f * 0.1) * 0.7, FLIGHT.boostSpeed, 1 / 60);
    const after = snapshot();
    expect(after).toHaveLength(before.length);
    after.forEach((row, i) => row.forEach((ref, j) => expect(ref).toBe(before[i]![j])));
    for (const m of meshes(rider)) for (const v of positions(m)) expect(Number.isFinite(v)).toBe(true);
  });

  it('is deterministic for the same inputs', () => {
    const run = (): Float32Array[] => {
      const rider = new RiderModel();
      for (let f = 0; f < 40; f++) rider.pose(ORIGIN, 0, 0, Math.sin(f * 0.2) * 0.6, CRUISE + f, 1 / 60);
      return meshes(rider).map((m) => Float32Array.from(positions(m)));
    };
    expect(run()).toEqual(run());
  });
});
