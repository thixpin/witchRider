import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA, FLIGHT } from '../../src/config/tuning';
import { ChaseCamera, type CameraPose } from '../../src/render/chase-camera';
import { RiderModel } from '../../src/render/rider-model';

const DT = 1 / 60;
const CLEARANCE = 1.5;

/** Settles the camera behind a steady rider and returns both. */
function frame(opts: { distance: 'near' | 'normal' | 'far'; speed: number; bank: number; yaw?: number; pitch?: number; aspect?: number }) {
  const pose: CameraPose = { position: { x: 40, y: 30, z: -20 }, yaw: opts.yaw ?? 0.4, pitch: opts.pitch ?? 0 };
  const rider = new RiderModel();
  const chase = new ChaseCamera();
  chase.reducedMotion = true;
  chase.setDistance(opts.distance);
  chase.camera.aspect = opts.aspect ?? 16 / 9;
  chase.camera.updateProjectionMatrix();
  chase.snap(pose);
  for (let f = 0; f < 120; f++) {
    rider.pose(pose.position, pose.yaw, pose.pitch, opts.bank, opts.speed, DT);
    chase.update(pose, opts.speed, DT);
  }
  chase.camera.updateMatrixWorld(true);
  return { rider, chase };
}

/** NDC of every rider vertex (cloak, hat, bristles included) as posed. */
function riderNdc(rider: RiderModel, camera: THREE.PerspectiveCamera): THREE.Vector3[] {
  rider.root.updateMatrixWorld(true);
  const out: THREE.Vector3[] = [];
  rider.root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const p = (o.geometry as THREE.BufferGeometry).attributes.position!;
    for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).project(camera));
  });
  return out;
}

describe('chase camera framing (FR-015, FR-027)', () => {
  const speeds = { cruise: FLIGHT.cruiseSpeeds.normal, boost: FLIGHT.boostSpeed };
  for (const distance of ['near', 'normal', 'far'] as const) {
    for (const [label, speed] of Object.entries(speeds)) {
      for (const bank of [0, FLIGHT.bankLimit, -FLIGHT.bankLimit]) {
        for (const aspect of [16 / 9, 4 / 3]) {
          it(`keeps the whole rider in view: ${distance}, ${label}, bank ${bank.toFixed(2)}, aspect ${aspect.toFixed(2)}`, () => {
            const { rider, chase } = frame({ distance, speed, bank, aspect });
            for (const c of riderNdc(rider, chase.camera)) {
              expect(Math.abs(c.x)).toBeLessThan(0.95);
              expect(Math.abs(c.y)).toBeLessThan(0.95);
              expect(c.z).toBeLessThan(1);
              expect(c.z).toBeGreaterThan(-1);
            }
          });
        }
      }
    }
  }

  it('keeps the whole rider in view while climbing and diving', () => {
    for (const distance of ['near', 'normal', 'far'] as const) {
      for (const pitch of [-FLIGHT.pitchLimit, -FLIGHT.pitchLimit / 2, FLIGHT.pitchLimit / 2, FLIGHT.pitchLimit]) {
        const { rider, chase } = frame({ distance, speed: speeds.cruise, bank: FLIGHT.bankLimit, pitch, aspect: 4 / 3 });
        for (const c of riderNdc(rider, chase.camera)) {
          expect(Math.abs(c.x)).toBeLessThan(0.95);
          expect(Math.abs(c.y)).toBeLessThan(0.95);
        }
      }
    }
  });

  it('frames the rider below the centre of the view, leaving the route ahead visible', () => {
    const { rider, chase } = frame({ distance: 'normal', speed: speeds.cruise, bank: 0 });
    const centre = new THREE.Vector3();
    new THREE.Box3().setFromObject(rider.root, true).getCenter(centre);
    const ndc = centre.project(chase.camera);
    expect(ndc.y).toBeLessThan(-0.1);
    expect(ndc.y).toBeGreaterThan(-0.7);
    expect(Math.abs(ndc.x)).toBeLessThan(0.05);
  });
});

describe('chase camera safety (FR-015)', () => {
  it('backs off at once when a collision pushes the broom back towards the camera', () => {
    for (const distance of ['near', 'normal', 'far'] as const) {
      const chase = new ChaseCamera();
      chase.reducedMotion = true;
      chase.setDistance(distance);
      const pose: CameraPose = { position: { x: 0, y: 30, z: 0 }, yaw: 0, pitch: 0 };
      chase.snap(pose);
      for (let f = 0; f < 60; f++) chase.update(pose, 12, DT);
      // Bounced 6 m backwards (towards the camera) by a collision.
      pose.position = { x: 0, y: 30, z: 6 };
      chase.update(pose, 12, DT);
      const c = chase.camera.position;
      expect(Math.hypot(c.x - pose.position.x, c.y - pose.position.y, c.z - pose.position.z), distance).toBeGreaterThanOrEqual(0.8 * CAMERA.distances[distance] - 1e-6);
    }
  });

  it('stays at least 80 % of its distance from the rider in a tight, slow turn instead of cutting the corner', () => {
    for (const distance of ['near', 'normal', 'far'] as const) {
      const chase = new ChaseCamera();
      chase.reducedMotion = true;
      chase.setDistance(distance);
      const pose: CameraPose = { position: { x: 0, y: 30, z: 0 }, yaw: 0, pitch: 0 };
      chase.snap(pose);
      const speed = 14; // braking hard: about 50 km/h
      let closest = Infinity;
      for (let f = 0; f < 240; f++) {
        // Turning at the maximum rate, moving forward along the heading.
        pose.yaw += FLIGHT.maxTurnRate * DT;
        pose.position = { x: pose.position.x - Math.sin(pose.yaw) * speed * DT, y: 30, z: pose.position.z - Math.cos(pose.yaw) * speed * DT };
        chase.update(pose, speed, DT);
        const c = chase.camera.position;
        closest = Math.min(closest, Math.hypot(c.x - pose.position.x, c.y - pose.position.y, c.z - pose.position.z));
      }
      expect(closest, distance).toBeGreaterThanOrEqual(0.8 * CAMERA.distances[distance] - 1e-6);
    }
  });

  it('never goes below the ground clearance, also while smoothing towards a rising ground', () => {
    const chase = new ChaseCamera();
    chase.reducedMotion = true;
    let ground = 0;
    const groundHeight = (): number => ground;
    const pose: CameraPose = { position: { x: 0, y: 3, z: 0 }, yaw: 0, pitch: -0.3 };
    chase.snap(pose, groundHeight);
    expect(chase.camera.position.y).toBeGreaterThanOrEqual(ground + CLEARANCE - 1e-9);
    for (let f = 0; f < 120; f++) {
      if (f === 30) ground = 6;
      pose.position.z -= 0.5;
      chase.update(pose, FLIGHT.cruiseSpeeds.normal, DT, groundHeight);
      expect(chase.camera.position.y).toBeGreaterThanOrEqual(ground + CLEARANCE - 1e-9);
    }
  });

  it('smooths a sudden jump instead of snapping, and snap() places it immediately', () => {
    const chase = new ChaseCamera();
    chase.reducedMotion = true;
    const pose: CameraPose = { position: { x: 0, y: 20, z: 0 }, yaw: 0, pitch: 0 };
    chase.snap(pose);
    const start = chase.camera.position.clone();
    pose.position.x = 50;
    chase.update(pose, FLIGHT.cruiseSpeeds.normal, DT);
    const moved = chase.camera.position.x - start.x;
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(25);
    chase.snap(pose);
    expect(chase.camera.position.x).toBeCloseTo(50, 5);
  });

  it('keeps the field of view within its limits, and narrower with reduced motion', () => {
    const chase = new ChaseCamera();
    const pose: CameraPose = { position: { x: 0, y: 20, z: 0 }, yaw: 0, pitch: 0 };
    for (const reduced of [false, true]) {
      chase.reducedMotion = reduced;
      for (const speed of [0, FLIGHT.minSpeed, FLIGHT.cruiseSpeeds.normal, FLIGHT.boostSpeed, FLIGHT.boostSpeed * 2]) {
        chase.update(pose, speed, DT);
        expect(chase.camera.fov).toBeGreaterThanOrEqual(CAMERA.baseFov);
        expect(chase.camera.fov).toBeLessThanOrEqual(CAMERA.baseFov + (reduced ? CAMERA.reducedMotionFovBoost : CAMERA.maxFovBoost) + 1e-9);
      }
    }
  });

  it('is deterministic with reduced motion (no shake)', () => {
    const run = (): number[] => {
      const chase = new ChaseCamera();
      chase.reducedMotion = true;
      const pose: CameraPose = { position: { x: 0, y: 20, z: 0 }, yaw: 0, pitch: 0 };
      chase.snap(pose);
      for (let f = 0; f < 30; f++) {
        pose.yaw += 0.02;
        chase.update(pose, FLIGHT.boostSpeed, DT);
      }
      return chase.camera.position.toArray();
    };
    expect(run()).toEqual(run());
  });
});
