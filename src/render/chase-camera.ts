import * as THREE from 'three';
import { CAMERA } from '../config/tuning';
import { fovFor, shakeFor } from '../flight/effects';
import type { ChaseDistance } from '../persistence/settings-schema';
import { forward, type Vec3 } from '../flight/flight-state';

export interface CameraPose {
  position: Vec3;
  yaw: number;
  pitch: number;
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
