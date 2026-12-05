import * as THREE from 'three';
import { CAMERA } from '../config/tuning';
import { fovFor, shakeFor } from '../flight/effects';
import type { ChaseDistance } from '../persistence/settings-schema';
import { forward, type Vec3 } from '../flight/flight-state';

/** Metres the camera always keeps above the ground below it. */
const GROUND_CLEARANCE = 1.5;
/** Share of the chosen distance the camera always keeps from the rider. */
const MIN_SHARE = 0.8;

/** Height of the look target above the look-ahead point at the normal distance. */
const LOOK_HEIGHT = 0.8;
/**
 * At the near distance the broom tail and cloak are only ~3 m from the lens, so the camera drops a little and
 * aims lower to keep rider, cloak, hat and bristles in frame (FR-027). Scaled by how far below normal the setting is.
 */
const NEAR_DROP = 0.5;
const NEAR_AIM_DROP = 1.0;
/**
 * Share of the broom's pitch the camera follows (position) and aims along (look target). Following most of the
 * pitch keeps the broom tail, which swings towards the lens when climbing, inside the frame.
 */
const FOLLOW_PITCH = 0.9;
const AIM_PITCH = 0.5;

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
  private readonly desired = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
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
    const closeness = Math.max(0, Math.min(1, (CAMERA.distances.normal - this.distance) / (CAMERA.distances.normal - CAMERA.distances.near)));
    const back = forward(pose.yaw, pose.pitch * FOLLOW_PITCH);
    const desired = this.desired.set(
      pose.position.x - back.x * this.distance,
      pose.position.y - back.y * this.distance + CAMERA.height - NEAR_DROP * closeness,
      pose.position.z - back.z * this.distance,
    );
    if (groundHeight) desired.y = Math.max(desired.y, groundHeight(desired.x, desired.z) + GROUND_CLEARANCE);
    const ahead = forward(pose.yaw, pose.pitch * AIM_PITCH);
    const look = this.look.set(
      pose.position.x + ahead.x * CAMERA.lookAhead,
      pose.position.y + ahead.y * CAMERA.lookAhead + LOOK_HEIGHT - NEAR_AIM_DROP * closeness,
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

    // Smoothing must not let the rider fill the screen: when a collision pushes the broom back (or a turn
    // swings the target round), keep at least MIN_SHARE of the chosen distance by moving straight out.
    const p = this.camera.position;
    const dx = p.x - pose.position.x, dy = p.y - pose.position.y, dz = p.z - pose.position.z;
    const gap = Math.hypot(dx, dy, dz), min = MIN_SHARE * this.distance;
    if (gap < min) {
      if (gap > 1e-6) p.set(pose.position.x + (dx / gap) * min, pose.position.y + (dy / gap) * min, pose.position.z + (dz / gap) * min);
      else p.copy(desired);
    }

    const shake = shakeFor(speed, this.reducedMotion);
    if (shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
    }
    // Smoothing and shake must never take the camera below the clearance, e.g. when the ground rises suddenly.
    if (groundHeight) {
      const p = this.camera.position;
      p.y = Math.max(p.y, groundHeight(p.x, p.z) + GROUND_CLEARANCE);
    }
    this.camera.lookAt(this.lookTarget);

    const fov = fovFor(speed, this.reducedMotion);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
