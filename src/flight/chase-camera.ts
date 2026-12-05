import * as THREE from 'three';
import { CAMERA, FLIGHT } from '../config/tuning';
import type { ChaseDistance } from '../persistence/settings-schema';
import { forward, type Vec3 } from './flight-state';

export interface CameraPose {
  position: Vec3;
  yaw: number;
  pitch: number;
}

/** Speed-based field of view: widens from slow cruise, at most +15° (+5° with reduced motion) above the base (FR-015, FR-028). */
export function fovFor(speed: number, reducedMotion: boolean): number {
  const cruise = FLIGHT.cruiseSpeeds.slow;
  const t = Math.max(0, Math.min(1, (speed - cruise) / (FLIGHT.boostSpeed - cruise)));
  return CAMERA.baseFov + t * (reducedMotion ? CAMERA.reducedMotionFovBoost : CAMERA.maxFovBoost);
}

/** Shake amplitude in metres; zero with reduced motion. */
export function shakeFor(speed: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  const t = Math.max(0, (speed - FLIGHT.cruiseSpeeds.fast) / (FLIGHT.boostSpeed - FLIGHT.cruiseSpeeds.fast));
  return 0.08 * Math.min(1, t);
}

/** Damped third-person camera with look-ahead (FR-015). */
export class ChaseCamera {
  readonly camera = new THREE.PerspectiveCamera(CAMERA.baseFov, 16 / 9, 0.5, 5000);
  distance: number = CAMERA.distances.normal;
  reducedMotion = false;
  private readonly lookTarget = new THREE.Vector3();
  private initialised = false;

  setDistance(d: ChaseDistance): void {
    this.distance = CAMERA.distances[d];
  }

  setFar(far: number): void {
    this.camera.far = far;
    this.camera.updateProjectionMatrix();
  }

  /** Places the camera behind the pose immediately (spawn, respawn, restart). */
  snap(pose: CameraPose, groundHeight?: (x: number, z: number) => number): void {
    this.initialised = false;
    this.update(pose, 0, 0, groundHeight);
  }

  update(pose: CameraPose, speed: number, dt: number, groundHeight?: (x: number, z: number) => number): void {
    const back = forward(pose.yaw, pose.pitch * 0.5);
    const desired = new THREE.Vector3(
      pose.position.x - back.x * this.distance,
      pose.position.y - back.y * this.distance + CAMERA.height,
      pose.position.z - back.z * this.distance,
    );
    if (groundHeight) desired.y = Math.max(desired.y, groundHeight(desired.x, desired.z) + 1.5);
    const ahead = forward(pose.yaw, pose.pitch);
    const look = new THREE.Vector3(
      pose.position.x + ahead.x * CAMERA.lookAhead,
      pose.position.y + ahead.y * CAMERA.lookAhead + 0.8,
      pose.position.z + ahead.z * CAMERA.lookAhead,
    );

    if (!this.initialised) {
      this.camera.position.copy(desired);
      this.lookTarget.copy(look);
      this.initialised = true;
    } else {
      const k = 1 - Math.exp(-CAMERA.damping * dt);
      this.camera.position.lerp(desired, k);
      this.lookTarget.lerp(look, Math.min(1, k * 2));
    }

    const shake = shakeFor(speed, this.reducedMotion);
    if (shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
    }
    this.camera.lookAt(this.lookTarget);

    const fov = fovFor(speed, this.reducedMotion);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
