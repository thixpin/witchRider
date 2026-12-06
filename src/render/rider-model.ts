import * as THREE from 'three';
import { riderPose } from '../flight/rider-animation';

/** Deterministic pseudo-random sequence (mulberry32) so the model is identical every run. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Shade = (p: THREE.Vector3, i: number) => THREE.Color;

/** Merges primitives into one vertex-coloured geometry, so each body part group is a single draw call. */
class MeshBuilder {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];

  get vertexCount(): number {
    return this.position.length / 3;
  }

  /** Appends `geometry` transformed by `matrix`; returns its first vertex index. Disposes the source. */
  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, shade: THREE.Color | Shade): number {
    const start = this.vertexCount;
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const pos = geometry.attributes.position!;
    const nor = geometry.attributes.normal!;
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(matrix);
      n.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize();
      const c = shade instanceof THREE.Color ? shade : shade(p, i);
      this.position.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
      this.color.push(c.r, c.g, c.b);
    }
    if (geometry.index) for (const i of geometry.index.array) this.index.push(start + i);
    else for (let i = 0; i < pos.count; i++) this.index.push(start + i);
    geometry.dispose();
    return start;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.color, 3));
    g.setIndex(this.index);
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** Matrix placing a unit +Y primitive (base at the origin) between two points. */
function between(from: THREE.Vector3, to: THREE.Vector3, out = new THREE.Matrix4()): THREE.Matrix4 {
  const d = to.clone().sub(from);
  const len = Math.max(0.001, d.length());
  const q = new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(len));
  return out.compose(from, q, new THREE.Vector3(1, len, 1));
}

const at = (x: number, y: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);
const hex = (h: number): THREE.Color => new THREE.Color(h);
/** Unit-length tapered tube along +Y from the origin. */
const tube = (r0: number, r1: number, sides: number, rows = 1): THREE.BufferGeometry =>
  new THREE.CylinderGeometry(r1, r0, 1, sides, rows, true).translate(0, 0.5, 0);

const BRISTLES = 110;
const ARM_SIDES = 7;
const HAT_HEIGHT = 0.72;
const HAT_BEND = 0.24;
const CLOAK_ROWS = 8;
const CLOAK_COLS = 2;
const CLOAK_TOP_WIDTH = 0.42;
const CLOAK_HEM_WIDTH = 0.8;

interface CloakStrip {
  centre: number;
  width: number;
  length: number;
  /** Extra length per column at the hem (tatters). */
  jag: number[];
  depth: number;
}

/**
 * Procedural broom rider (FR-027), an original design: a hunched flyer in a battered, back-bent felt hat,
 * a rust scarf and a tattered soot-black cloak, gripping a twig broom with both hands, legs astride the shaft.
 * Three draw calls: broom rig (shaft, cord, bristles, legs, gloves, arms), upper body with hat, and cloak.
 * Faces -Z; animate with `pose()`, which only rewrites preallocated vertex buffers.
 */
export class RiderModel {
  readonly root = new THREE.Group();
  private readonly model = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly capePivot = new THREE.Group();
  private readonly broom: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly upper: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly cloak: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly shoulders = [new THREE.Vector3(-0.21, 0.62, 0), new THREE.Vector3(0.21, 0.62, 0)];
  private readonly hands = [new THREE.Vector3(-0.055, 0.045, -0.52), new THREE.Vector3(0.055, 0.045, -0.31)];
  // Animated ranges: rest positions plus per-vertex weights, all allocated once.
  private readonly bristleStart: number;
  private readonly bristleRest: Float32Array;
  private readonly bristleT: Float32Array;
  private readonly bristlePhase: Float32Array;
  private readonly armStart: number[] = [];
  private readonly armRest: Float32Array;
  private readonly armRestNormal: Float32Array;
  private readonly hatStart: number;
  private readonly hatRest: Float32Array;
  private readonly hatH: Float32Array;
  private readonly cloakRest: Float32Array;
  private readonly cloakF: Float32Array;
  private readonly cloakSide: Float32Array;
  private readonly cloakPhase: Float32Array;
  private readonly cloakNormalSum: Float32Array;
  private readonly scratch = { v: new THREE.Vector3(), n: new THREE.Vector3(), s: new THREE.Vector3(), d: new THREE.Vector3(), q: new THREE.Quaternion(), m: new THREE.Matrix4(), scale: new THREE.Vector3() };
  private time = 0;

  constructor() {
    const rand = random(0x5eed);
    const v = new THREE.Vector3();

    // ---- Broom rig: shaft, cord binding, bristles, legs, gloves and arms (model space). ----
    const rig = new MeshBuilder();
    const wood = hex(0x6b4423);
    rig.add(tube(0.055, 0.045, 9, 6), between(v.set(0, 0, -1.35), new THREE.Vector3(0, 0, 1.15)), (p, i) =>
      wood.clone().multiplyScalar(0.8 + 0.35 * Math.abs(Math.sin(p.z * 9 + i))),
    );
    // A knot at the front end of the shaft.
    rig.add(new THREE.SphereGeometry(0.068, 9, 7), at(0, 0, -1.36), wood.clone().multiplyScalar(0.75));
    const cord = hex(0x3a2a1c);
    for (const z of [1.04, 1.11, 1.18]) {
      rig.add(new THREE.TorusGeometry(0.068, 0.017, 6, 16), at(0, 0, z), (_p, i) => cord.clone().multiplyScalar(0.8 + 0.4 * ((i * 7) % 3) / 2));
    }

    // Bristles: individual twigs bound tight under the cord, splaying and of uneven length towards the end.
    const straw = [hex(0xc9a35a), hex(0xa9823f), hex(0xd8bd78), hex(0x8c6a34)];
    this.bristleStart = rig.vertexCount;
    const roots: number[] = [];
    const tips: number[] = [];
    const t: number[] = [];
    const phase: number[] = [];
    for (let k = 0; k < BRISTLES; k++) {
      const s = Math.sqrt((k + 0.5) / BRISTLES);
      const angle = k * 2.39996 + rand() * 0.3;
      const r0 = 0.012 + 0.045 * s;
      const r1 = (0.06 + 0.3 * s) * (0.85 + 0.3 * rand());
      const from = new THREE.Vector3(Math.cos(angle) * r0, Math.sin(angle) * r0, 1.0 + rand() * 0.06);
      const to = new THREE.Vector3(Math.cos(angle) * r1, Math.sin(angle) * r1 - 0.03 * s, 1.95 + 0.3 * rand() - 0.12 * s);
      const strand = tube(0.011, 0.005, 3, 2);
      const local = strand.attributes.position!;
      const tone = straw[Math.floor(rand() * straw.length)]!.clone().multiplyScalar(0.85 + 0.3 * rand());
      const start = rig.add(strand, between(from, to), (_p, i) => tone.clone().multiplyScalar(0.7 + 0.3 * local.getY(i)));
      const ph = rand() * Math.PI * 2;
      for (let i = 0; i < local.count; i++) {
        t.push(local.getY(i));
        phase.push(ph);
        if (local.getY(i) === 0 && roots.length === k) roots.push(start + i);
        if (local.getY(i) === 1 && tips.length === k) tips.push(start + i);
      }
    }
    this.bristleT = Float32Array.from(t);
    this.bristlePhase = Float32Array.from(phase);

    // Legs straddle the shaft: thighs out and down, shins tucked back into tall boots.
    const trousers = hex(0x3a3129);
    const boot = hex(0x261b14);
    for (const side of [-1, 1]) {
      const hip = new THREE.Vector3(side * 0.13, 0.12, 0.3);
      const knee = new THREE.Vector3(side * 0.3, -0.2, 0.05);
      const ankle = new THREE.Vector3(side * 0.2, -0.42, 0.5);
      rig.add(tube(0.09, 0.075, 8), between(hip, knee), trousers);
      rig.add(new THREE.SphereGeometry(0.078, 8, 6), at(knee.x, knee.y, knee.z), trousers);
      rig.add(tube(0.08, 0.068, 8), between(knee, ankle), boot);
      rig.add(new THREE.BoxGeometry(0.12, 0.1, 0.26), at(ankle.x, ankle.y - 0.02, ankle.z + 0.06), boot);
    }
    const glove = hex(0x4a3020);
    for (const h of this.hands) rig.add(new THREE.SphereGeometry(0.062, 10, 8).scale(1, 0.9, 1.25), at(h.x, h.y, h.z), glove);

    // Arms: unit tubes rewritten each frame from the (leaning) shoulders to the hands.
    const sleeve = hex(0x2c2b29);
    const armEnds: number[][] = [];
    const armTemplate = tube(0.065, 0.048, ARM_SIDES);
    this.armRest = Float32Array.from(armTemplate.attributes.position!.array);
    this.armRestNormal = Float32Array.from(armTemplate.attributes.normal!.array);
    for (let a = 0; a < 2; a++) {
      const start = rig.add(armTemplate.clone(), new THREE.Matrix4(), sleeve);
      this.armStart.push(start);
      const ring: number[] = [];
      for (let i = 0; i < this.armRest.length / 3; i++) if (this.armRest[i * 3 + 1] === 1) ring.push(start + i);
      armEnds.push(ring);
    }
    armTemplate.dispose();

    const broomGeometry = rig.build();
    this.bristleRest = Float32Array.from(
      (broomGeometry.attributes.position!.array as Float32Array).subarray(this.bristleStart * 3, (this.bristleStart + this.bristleT.length) * 3),
    );
    this.broom = new THREE.Mesh(broomGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
    this.broom.name = 'rider-broom';
    this.broom.userData = { bristleRoots: roots, bristleTips: tips, armEnds };

    // ---- Upper body and hat (body space: hips at the origin, leaning as one). ----
    const top = new MeshBuilder();
    const tunic = hex(0x343a2c);
    const skin = hex(0xd6a47c);
    top.add(new THREE.CylinderGeometry(0.19, 0.26, 0.7, 12), at(0, 0.35, 0), (p) => tunic.clone().multiplyScalar(0.85 + 0.25 * (p.y / 0.7)));
    top.add(new THREE.CylinderGeometry(0.2, 0.2, 0.06, 12), at(0, 0.12, 0), hex(0x2a1d14)); // belt
    top.add(new THREE.TorusGeometry(0.13, 0.045, 7, 14).rotateX(Math.PI / 2), at(0, 0.71, 0), (_p, i) => hex(0x8a4526).multiplyScalar(0.8 + 0.3 * ((i * 5) % 4) / 3));
    top.add(new THREE.SphereGeometry(0.155, 14, 12), at(0, 0.86, 0), skin);
    top.add(new THREE.ConeGeometry(0.028, 0.08, 6).rotateX(-Math.PI / 2), at(0, 0.85, -0.17), skin);
    top.add(new THREE.SphereGeometry(0.162, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62).rotateX(1.1), at(0, 0.87, 0.02), hex(0x5a5048));

    // Felt hat: a wavy, dented brim and a tall cone whose upper part bends back; shading mottled to look worn.
    const felt = hex(0x2f2822);
    const wornFelt = (p: THREE.Vector3, i: number): THREE.Color => {
      const h = Math.max(0, (p.y - 0.97) / HAT_HEIGHT);
      const blotch = Math.sin(i * 12.9898) * 43758.5453;
      return felt.clone().multiplyScalar(0.7 + 0.45 * (blotch - Math.floor(blotch)) + 0.35 * h);
    };
    const brim = new THREE.CylinderGeometry(0.36, 0.37, 0.022, 28, 1);
    const bp = brim.attributes.position!;
    for (let i = 0; i < bp.count; i++) {
      const r = Math.hypot(bp.getX(i), bp.getZ(i));
      const a = Math.atan2(bp.getZ(i), bp.getX(i));
      bp.setY(i, bp.getY(i) + (r / 0.37) * (0.018 * Math.sin(5 * a + 1) - 0.03 * Math.max(0, Math.sin(a))));
    }
    top.add(brim, at(0, 0.97, 0), wornFelt);
    top.add(new THREE.CylinderGeometry(0.205, 0.215, 0.06, 20, 1, true), at(0, 1.0, 0), (_p, i) => hex(0x7d6038).multiplyScalar(0.75 + 0.35 * ((i * 3) % 5) / 4));
    const cone = new THREE.CylinderGeometry(0, 0.2, HAT_HEIGHT, 16, 12, true).translate(0, HAT_HEIGHT / 2, 0);
    const cp = cone.attributes.position!;
    const hatH: number[] = [];
    let tipLocal = 0;
    for (let i = 0; i < cp.count; i++) {
      const h = Math.max(0, Math.min(1, cp.getY(i) / HAT_HEIGHT));
      const dent = 1 + 0.07 * Math.sin(i * 1.7) * Math.sin(h * 9);
      cp.setXYZ(i, cp.getX(i) * dent, cp.getY(i) - 0.25 * HAT_BEND * h ** 3, cp.getZ(i) * dent + HAT_BEND * h ** 2.2);
      hatH.push(h);
      if (h > hatH[tipLocal]!) tipLocal = i;
    }
    this.hatH = Float32Array.from(hatH);
    this.hatStart = top.add(cone, at(0, 0.985, 0), wornFelt);
    const upperGeometry = top.build();
    this.hatRest = Float32Array.from((upperGeometry.attributes.position!.array as Float32Array).subarray(this.hatStart * 3, (this.hatStart + hatH.length) * 3));
    this.upper = new THREE.Mesh(upperGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }));
    this.upper.name = 'rider-body';
    this.upper.userData = { hatTip: this.hatStart + tipLocal, hatBase: [0, 0.985, 0], hatRange: [this.hatStart, hatH.length] };

    // ---- Cloak: layered strips of uneven length sewn at the shoulders, hanging down local -Y. ----
    const strips: CloakStrip[] = [];
    const layer = (count: number, minLength: number, maxLength: number, depth: number): void => {
      for (let s = 0; s < count; s++) {
        strips.push({
          centre: ((s + 0.5) / count - 0.5) * (1 - 1 / count / 2),
          width: (1 / count) * 1.4,
          length: minLength + (maxLength - minLength) * rand(),
          jag: [0, 0, 0].map((_, c) => (c === 1 ? 0.06 : -0.05) + 0.12 * (rand() - 0.5)),
          depth,
        });
      }
    };
    layer(5, 0.95, 1.25, 0); // long under-layer
    layer(6, 0.55, 0.95, 0.018); // shorter, more torn over-layer
    const perStrip = (CLOAK_ROWS + 1) * (CLOAK_COLS + 1);
    const count = strips.length * perStrip;
    const rest = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    this.cloakF = new Float32Array(count);
    this.cloakSide = new Float32Array(count);
    this.cloakPhase = new Float32Array(count);
    const index: number[] = [];
    const hem: number[] = [];
    const soot = hex(0x1b1a19);
    const ash = hex(0x3b3936);
    const c = new THREE.Color();
    strips.forEach((strip, s) => {
      const ph = rand() * Math.PI * 2;
      for (let r = 0; r <= CLOAK_ROWS; r++) {
        const f = r / CLOAK_ROWS;
        const width = CLOAK_TOP_WIDTH + (CLOAK_HEM_WIDTH - CLOAK_TOP_WIDTH) * f;
        for (let col = 0; col <= CLOAK_COLS; col++) {
          const i = s * perStrip + r * (CLOAK_COLS + 1) + col;
          const x = (strip.centre + (col / CLOAK_COLS - 0.5) * strip.width) * width;
          rest[i * 3] = x;
          rest[i * 3 + 1] = -(f * strip.length + f ** 3 * strip.jag[col]!);
          rest[i * 3 + 2] = strip.depth * (0.4 + f);
          this.cloakF[i] = f;
          this.cloakSide[i] = x / (CLOAK_HEM_WIDTH / 2);
          this.cloakPhase[i] = ph + col * 0.4;
          // Soot black, ash-greyed towards the frayed hem and in random smudges.
          const smudge = Math.sin((i + 1) * 78.233) * 12345.678;
          c.copy(soot).lerp(ash, Math.min(1, 0.55 * f ** 2 + 0.35 * (smudge - Math.floor(smudge))));
          colors.set([c.r, c.g, c.b], i * 3);
          if (r === CLOAK_ROWS) hem.push(i);
          if (r < CLOAK_ROWS && col < CLOAK_COLS) {
            const a = i, b = i + 1, d = i + CLOAK_COLS + 1, e = d + 1;
            index.push(a, d, b, b, d, e);
          }
        }
      }
    });
    this.cloakRest = rest;
    this.cloakNormalSum = new Float32Array(count * 3);
    const cloakGeometry = new THREE.BufferGeometry();
    cloakGeometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(rest), 3).setUsage(THREE.DynamicDrawUsage));
    cloakGeometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage));
    cloakGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    cloakGeometry.setIndex(index);
    this.cloak = new THREE.Mesh(cloakGeometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
    this.cloak.name = 'rider-cloak';
    this.cloak.userData = { restPositions: rest, hemVertices: hem, strips: strips.length };
    this.capePivot.position.set(0, 0.64, 0.14);
    this.capePivot.add(this.cloak);

    this.body.position.set(0, 0.12, 0.3);
    this.body.add(this.upper, this.capePivot);
    for (const g of [broomGeometry, upperGeometry]) (g.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);

    // Drawn a little larger than life so the pose reads from the chase camera (collision uses FLIGHT.radius).
    this.model.scale.setScalar(1.35);
    this.model.add(this.broom, this.body);
    this.root.add(this.model);
    for (const mesh of [this.broom, this.upper, this.cloak]) {
      mesh.castShadow = true;
      // Vertices move every frame; the rider is always in front of the chase camera anyway.
      mesh.frustumCulled = false;
    }
    this.pose({ x: 0, y: 0, z: 0 }, 0, 0, 0, 0, 0);
  }

  /** yaw/pitch/bank in radians; speed in m/s; dt in seconds for the cloth and twigs. */
  pose(position: { x: number; y: number; z: number }, yaw: number, pitch: number, bank: number, speed: number, dt: number): void {
    this.root.position.set(position.x, position.y, position.z);
    // The broom pitches, yaws and rolls into the turn.
    this.root.rotation.set(pitch, yaw, -bank, 'YXZ');
    const p = riderPose({ speed, bank, pitch });
    this.body.rotation.set(-p.lean, 0, -p.bodyRoll);
    // The cloak angle is set in root space, so undo the torso lean.
    this.capePivot.rotation.x = -(p.capeLift - p.lean);
    this.time += dt;
    this.animateBristles(p.speedT, bank);
    this.animateArms();
    this.animateHat(p.speedT);
    this.animateCloak(p.speedT, p.flutter, bank);
  }

  private animateBristles(speedT: number, bank: number): void {
    const pos = this.broom.geometry.attributes.position!;
    const arr = pos.array as Float32Array;
    const amp = 0.012 + 0.03 * speedT;
    const rate = 5 + 9 * speedT;
    const swing = -bank * 0.06;
    const base = this.bristleStart * 3;
    for (let i = 0; i < this.bristleT.length; i++) {
      const w = this.bristleT[i]! ** 2;
      const ph = this.bristlePhase[i]!;
      arr[base + i * 3] = this.bristleRest[i * 3]! + w * (amp * Math.sin(this.time * rate + ph) + swing);
      arr[base + i * 3 + 1] = this.bristleRest[i * 3 + 1]! + w * amp * 0.6 * Math.sin(this.time * rate * 1.37 + 2 * ph);
    }
    pos.needsUpdate = true;
  }

  /** Rewrites the two arm tubes from the shoulders (which lean and roll with the body) to the hands. */
  private animateArms(): void {
    const { v, n, s, d, q, m, scale } = this.scratch;
    const geometry = this.broom.geometry;
    const pos = geometry.attributes.position!;
    const nor = geometry.attributes.normal!;
    this.body.updateMatrix();
    for (let a = 0; a < 2; a++) {
      s.copy(this.shoulders[a]!).applyMatrix4(this.body.matrix);
      d.copy(this.hands[a]!).sub(s);
      const len = Math.max(0.001, d.length());
      q.setFromUnitVectors(UP, d.divideScalar(len));
      m.compose(s, q, scale.set(1, len, 1));
      const start = this.armStart[a]!;
      for (let i = 0; i < this.armRest.length / 3; i++) {
        v.fromArray(this.armRest, i * 3).applyMatrix4(m);
        n.fromArray(this.armRestNormal, i * 3).applyQuaternion(q);
        pos.setXYZ(start + i, v.x, v.y, v.z);
        nor.setXYZ(start + i, n.x, n.y, n.z);
      }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }

  /** The hat tip streams further back with speed and trembles in the wind. */
  private animateHat(speedT: number): void {
    const pos = this.upper.geometry.attributes.position!;
    const arr = pos.array as Float32Array;
    const back = 0.12 * speedT + (0.006 + 0.014 * speedT) * Math.sin(this.time * (6 + 8 * speedT));
    const base = this.hatStart * 3;
    for (let i = 0; i < this.hatH.length; i++) {
      const h = this.hatH[i]!;
      const w = h * h;
      arr[base + i * 3 + 1] = this.hatRest[i * 3 + 1]! - 0.3 * back * w * h;
      arr[base + i * 3 + 2] = this.hatRest[i * 3 + 2]! + back * w;
    }
    pos.needsUpdate = true;
  }

  /**
   * Cloak strips billow and flutter more with speed, the side towards the bank lifts while the whole cloak
   * swings out of the turn, and a slow gust term adds wind. Local +Z lifts the cloth off the rider's back.
   */
  private animateCloak(speedT: number, flutter: number, bank: number): void {
    const geometry = this.cloak.geometry;
    const pos = geometry.attributes.position!;
    const arr = pos.array as Float32Array;
    const rest = this.cloakRest;
    const time = this.time;
    const rate = 7 + 11 * speedT;
    const billow = 0.04 + 0.16 * speedT;
    const gust = 0.02 + 0.05 * speedT;
    const lift = Math.abs(bank) * 0.5;
    const sign = Math.sign(bank);
    for (let i = 0; i < this.cloakF.length; i++) {
      const f = this.cloakF[i]!;
      const side = this.cloakSide[i]!;
      const ph = this.cloakPhase[i]!;
      const wave = Math.sin(time * rate - f * 3.2 + ph) + 0.35 * Math.sin(time * rate * 2.3 - f * 7.1 + 1.7 * ph);
      const wind = Math.sin(time * 1.3 + ph * 0.7) * Math.sin(time * 0.47 + side * 1.5);
      const dz = f ** 1.2 * (flutter * wave + gust * wind) + billow * f * (1 - 0.5 * side * side) + lift * f * Math.max(0, side * sign);
      arr[i * 3] = rest[i * 3]! - bank * 0.3 * f * f;
      arr[i * 3 + 1] = rest[i * 3 + 1]!;
      arr[i * 3 + 2] = rest[i * 3 + 2]! + dz;
    }
    pos.needsUpdate = true;
    this.cloakNormals();
  }

  /** Area-weighted vertex normals without the temporaries `computeVertexNormals` allocates. */
  private cloakNormals(): void {
    const geometry = this.cloak.geometry;
    const p = geometry.attributes.position!.array as Float32Array;
    const nor = geometry.attributes.normal!;
    const out = nor.array as Float32Array;
    const sum = this.cloakNormalSum;
    const idx = geometry.index!.array;
    sum.fill(0);
    for (let k = 0; k < idx.length; k += 3) {
      const a = idx[k]! * 3, b = idx[k + 1]! * 3, c = idx[k + 2]! * 3;
      const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
      const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      sum[a] = sum[a]! + nx; sum[a + 1] = sum[a + 1]! + ny; sum[a + 2] = sum[a + 2]! + nz;
      sum[b] = sum[b]! + nx; sum[b + 1] = sum[b + 1]! + ny; sum[b + 2] = sum[b + 2]! + nz;
      sum[c] = sum[c]! + nx; sum[c + 1] = sum[c + 1]! + ny; sum[c + 2] = sum[c + 2]! + nz;
    }
    for (let i = 0; i < sum.length; i += 3) {
      const l = Math.hypot(sum[i]!, sum[i + 1]!, sum[i + 2]!) || 1;
      out[i] = sum[i]! / l;
      out[i + 1] = sum[i + 1]! / l;
      out[i + 2] = sum[i + 2]! / l;
    }
    nor.needsUpdate = true;
  }
}
