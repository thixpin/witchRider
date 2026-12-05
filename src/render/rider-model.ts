import * as THREE from 'three';
import { CAPE_ROWS, capeOffsets, riderPose } from '../flight/rider-animation';

const CAPE_WIDTH = 0.6;
const CAPE_LENGTH = 1.05;
const CAPE_COLUMNS = 3;

function limb(material: THREE.Material, radius: number): THREE.Mesh {
  // Unit-length cylinder along +Y from its base; stretched between two points each frame.
  const g = new THREE.CylinderGeometry(radius, radius * 0.85, 1, 8);
  g.translate(0, 0.5, 0);
  return new THREE.Mesh(g, material);
}

const UP = new THREE.Vector3(0, 1, 0);

function stretch(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3): void {
  const d = to.clone().sub(from);
  mesh.position.copy(from);
  mesh.scale.set(1, Math.max(0.01, d.length()), 1);
  mesh.quaternion.setFromUnitVectors(UP, d.normalize());
}

/**
 * Procedural broom rider (FR-027): leaning forward, hands on the handle, legs straddling the broom,
 * pointed hat and a wind-blown cape. Faces -Z; animate with `pose()`. Original design.
 */
export class RiderModel {
  readonly root = new THREE.Group();
  private readonly model = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly capePivot = new THREE.Group();
  private readonly cape: THREE.Mesh<THREE.PlaneGeometry>;
  private readonly capeBase: Float32Array;
  private readonly shoulders = [new THREE.Object3D(), new THREE.Object3D()];
  private readonly arms: THREE.Mesh[];
  private readonly hands = [new THREE.Vector3(-0.08, 0.05, -0.5), new THREE.Vector3(0.08, 0.05, -0.32)];
  private readonly hatTip = new THREE.Group();
  private time = 0;

  constructor() {
    const mat = (color: number, roughness = 0.8): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness });
    const wood = mat(0x7a4a24, 0.9);
    const straw = mat(0xd8b25c, 1);
    const twine = mat(0x9bb7c4, 0.6);
    const robe = mat(0x2f2a6b);
    const sleeve = mat(0x3a3480);
    const skin = mat(0xe0b48a, 0.7);
    const glove = mat(0x5a3a22, 0.7);
    const boot = mat(0x2b1d14, 0.7);
    const hat = mat(0x1d5560);
    const hatBand = mat(0xb8c4cc, 0.5);

    // Broom: long handle, bound bristle bundle at the back.
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.5, 8), wood);
    handle.rotation.x = Math.PI / 2;
    handle.position.z = -0.1;
    const bristles = new THREE.Mesh(new THREE.ConeGeometry(0.34, 1.0, 12, 1, true), straw);
    bristles.rotation.x = -Math.PI / 2;
    bristles.position.z = 1.55;
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 10), straw);
    inner.rotation.x = -Math.PI / 2;
    inner.position.z = 1.5;
    const ties = [1.08, 1.2].map((z) => {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.09 + (z - 1.08) * 0.5, 0.025, 6, 14), twine);
      t.position.z = z;
      return t;
    });

    // Legs straddle the handle: thighs out and down, shins tucked back, boots behind.
    const legs: THREE.Mesh[] = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Vector3(side * 0.13, 0.12, 0.3);
      const knee = new THREE.Vector3(side * 0.3, -0.22, 0.05);
      const ankle = new THREE.Vector3(side * 0.2, -0.42, 0.5);
      const thigh = limb(robe, 0.085);
      stretch(thigh, hip, knee);
      const shin = limb(robe, 0.07);
      stretch(shin, knee, ankle);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.1, 0.24), boot);
      foot.position.copy(ankle).add(new THREE.Vector3(0, -0.02, 0.06));
      legs.push(thigh, shin, foot);
    }

    // Torso, head and hat lean together from the hips.
    this.body.position.set(0, 0.12, 0.3);
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.27, 0.7, 10), robe);
    torso.position.y = 0.35;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), skin);
    head.position.y = 0.86;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.165, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), mat(0x3b2414, 0.9));
    hair.position.set(0, 0.87, 0.02);
    hair.rotation.x = 1.1;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.03, 20), hat);
    brim.position.y = 0.97;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.2, 0.07, 16), hatBand);
    band.position.y = 1.01;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.19, 0.32, 14), hat);
    crown.position.y = 1.16;
    // The tip bends back in the wind.
    this.hatTip.position.y = 1.31;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 12), hat);
    tip.position.y = 0.16;
    this.hatTip.add(tip);
    this.shoulders[0]!.position.set(-0.21, 0.62, 0);
    this.shoulders[1]!.position.set(0.21, 0.62, 0);

    // Cape sewn at the shoulders, hanging down its local -Y; vertices are animated each frame.
    const capeGeometry = new THREE.PlaneGeometry(CAPE_WIDTH, CAPE_LENGTH, CAPE_COLUMNS, CAPE_ROWS);
    capeGeometry.translate(0, -CAPE_LENGTH / 2, 0);
    // Taper: narrow at the shoulders, flaring towards the hem.
    const cp = capeGeometry.attributes.position!;
    for (let i = 0; i < cp.count; i++) cp.setX(i, cp.getX(i) * (0.6 + 0.75 * (-cp.getY(i) / CAPE_LENGTH)));
    this.capeBase = Float32Array.from(capeGeometry.attributes.position!.array);
    this.cape = new THREE.Mesh(capeGeometry, new THREE.MeshStandardMaterial({ color: 0x6b2d7a, roughness: 0.75, side: THREE.DoubleSide }));
    this.capePivot.position.set(0, 0.64, 0.14);
    this.capePivot.add(this.cape);

    this.body.add(torso, head, hair, brim, band, crown, this.hatTip, this.capePivot, ...this.shoulders);
    this.arms = [limb(sleeve, 0.06), limb(sleeve, 0.06)];
    const gloves = this.hands.map((h) => {
      const g = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), glove);
      g.position.copy(h);
      return g;
    });

    // Drawn a little larger than life so the pose reads from the chase camera (collision uses FLIGHT.radius).
    this.model.scale.setScalar(1.35);
    this.model.add(handle, bristles, inner, ...ties, ...legs, this.body, ...this.arms, ...gloves);
    this.root.add(this.model);
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
  }

  /** yaw/pitch/bank in radians; speed in m/s; dt in seconds for the cape. */
  pose(position: { x: number; y: number; z: number }, yaw: number, pitch: number, bank: number, speed: number, dt: number): void {
    this.root.position.set(position.x, position.y, position.z);
    // The broom pitches, yaws and rolls into the turn.
    this.root.rotation.set(pitch, yaw, -bank, 'YXZ');
    const p = riderPose({ speed, bank, pitch });
    this.body.rotation.set(-p.lean, 0, -p.bodyRoll);
    this.hatTip.rotation.x = 0.35 + 0.6 * p.speedT;
    // The cape angle is set in root space, so undo the torso lean.
    this.capePivot.rotation.x = -(p.capeLift - p.lean);
    this.time += dt;
    this.animateCape(capeOffsets(p, this.time));

    // Arms run from the (leaning, rolling) shoulders to the hands on the handle.
    this.root.updateMatrixWorld(true);
    const shoulder = new THREE.Vector3();
    this.shoulders.forEach((s, i) => {
      s.getWorldPosition(shoulder);
      this.model.worldToLocal(shoulder);
      stretch(this.arms[i]!, shoulder, this.hands[i]!);
    });
  }

  private animateCape(rows: number[]): void {
    const pos = this.cape.geometry.attributes.position!;
    const perRow = CAPE_COLUMNS + 1;
    for (let r = 0; r <= CAPE_ROWS; r++) {
      for (let c = 0; c < perRow; c++) {
        const i = r * perRow + c;
        // Edges lag the centre a little, so the cape billows rather than moving as one board.
        const edge = 1 + 0.25 * Math.abs(c / CAPE_COLUMNS - 0.5) * 2;
        pos.setZ(i, this.capeBase[i * 3 + 2]! + rows[r]! * edge);
      }
    }
    pos.needsUpdate = true;
    this.cape.geometry.computeVertexNormals();
  }
}
