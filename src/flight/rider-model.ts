import * as THREE from 'three';

/** Procedural low-poly witch on a broom. Faces -Z; animate with `pose()`. */
export class RiderModel {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly cloak: THREE.Mesh;
  private t = 0;

  constructor() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.9 });
    const straw = new THREE.MeshStandardMaterial({ color: 0xd9b45a, roughness: 1 });
    const robe = new THREE.MeshStandardMaterial({ color: 0x4b2a7a, roughness: 0.8 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xf1c7a0, roughness: 0.7 });
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x24123d, roughness: 0.8 });
    const band = new THREE.MeshStandardMaterial({ color: 0xffcc4d, roughness: 0.5 });

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.6, 8), wood);
    handle.rotation.x = Math.PI / 2;
    const bristles = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.9, 10, 1, true), straw);
    bristles.rotation.x = -Math.PI / 2;
    bristles.position.z = 1.6;
    const tie = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 12), band);
    tie.position.z = 1.15;

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.32, 0.8, 8), robe);
    torso.position.set(0, 0.5, 0.25);
    torso.rotation.x = -0.35;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), skin);
    head.position.set(0, 1.02, 0.05);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.03, 16), hatMat);
    brim.position.set(0, 1.15, 0.05);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 12), hatMat);
    cone.position.set(0, 1.42, 0.1);
    cone.rotation.x = 0.35;
    const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.06, 16), band);
    hatBand.position.set(0, 1.19, 0.05);
    const arms = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 0.12), robe);
    arms.position.set(0, 0.42, -0.25);
    this.cloak = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.9, 1, 4), new THREE.MeshStandardMaterial({ color: 0x2e1650, side: THREE.DoubleSide }));
    this.cloak.position.set(0, 0.55, 0.6);
    this.cloak.rotation.x = -1.1;

    this.body.add(torso, head, brim, cone, hatBand, arms, this.cloak);
    this.root.add(handle, bristles, tie, this.body);
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
  }

  /** yaw/pitch/bank in radians; speed in m/s; dt for the cloak flutter. */
  pose(position: { x: number; y: number; z: number }, yaw: number, pitch: number, bank: number, speed: number, dt: number): void {
    this.root.position.set(position.x, position.y, position.z);
    this.root.rotation.set(pitch, yaw, -bank, 'YXZ');
    // The rider leans into turns a little more than the broom.
    this.body.rotation.z = -bank * 0.25;
    this.t += dt * (2 + speed * 0.15);
    this.cloak.rotation.x = -1.1 + Math.sin(this.t * 6) * 0.08 * Math.min(1, speed / 30);
  }
}
