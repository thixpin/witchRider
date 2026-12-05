import { AxisFilter } from '../tracking/filters';
import { InferenceLoop, type FrameSource } from '../tracking/inference-loop';
import { LossEffects } from '../tracking/loss-effects';
import type { PoseDetector, PoseDetectorLoader } from '../tracking/pose-landmarker';
import { MARKER_PRESETS, detectMarkers, pairLift } from '../tracking/marker-detector';
import { mapPose, poseMetrics } from '../tracking/pose-mapping';
import type { MarkerColors } from '../persistence/settings-schema';
import { isReliable } from '../tracking/reliability';
import { TrackingStatusMachine, freshSample } from '../tracking/tracking-status';
import type { CalibrationProfile, PoseLandmarks, PoseMetrics } from '../tracking/types';
import { CameraSession } from './camera-session';
import { clampControl, type ControlState, type TrackingStatus } from './control-state';
import { InputFailure, toInputErrorValue, type InputError, type InputProvider } from './input-provider';

export interface WebcamTuning {
  sensitivity: number;
  deadZone: number;
  smoothing: number;
  cameraDeviceId: string;
  /** Optional prop markers (FR-012); off when absent. */
  markerColors?: MarkerColors;
}

/** Latest tracking values for the calibration wizard and the debug panel. Memory only. */
export interface TrackingSnapshot {
  pose: PoseLandmarks | null;
  metrics: PoseMetrics | null;
  reliable: boolean;
  confidence: number;
  raw: { steer: number; pitch: number };
  filtered: { steer: number; pitch: number };
  inferenceHz: number;
  inferenceMs: number;
  latencyMs: number;
  /** Prop marker pair in the latest frame; null when markers are off. */
  markers: { a: boolean; b: boolean; confidence: number; used: boolean } | null;
}

const emptySnapshot = (): TrackingSnapshot => ({
  pose: null,
  metrics: null,
  reliable: false,
  confidence: 0,
  raw: { steer: 0, pitch: 0 },
  filtered: { steer: 0, pitch: 0 },
  inferenceHz: 0,
  inferenceMs: 0,
  latencyMs: 0,
  markers: null,
});

/**
 * Camera control (FR-009): camera → pose model → reliability → mapping → filters → ControlState.
 * `sample()` never waits for inference. Boost and brake stay on the keyboard (research R-03).
 * Frames, landmarks and the calibration profile stay in memory and are cleared by `stop()`.
 */
export class WebcamProvider implements InputProvider {
  readonly kind = 'camera' as const;
  readonly camera = new CameraSession();
  private readonly machine = new TrackingStatusMachine();
  private readonly effects = new LossEffects();
  private lastSampleAt: number | null = null;
  private lastFrameTime = 0;
  private detector: PoseDetector | null = null;
  private loop: InferenceLoop | null = null;
  private generation = 0;
  private profile: CalibrationProfile | null = null;
  private snap = emptySnapshot();
  private readonly steer: AxisFilter;
  private readonly pitch: AxisFilter;
  private resultTimes: number[] = [];
  private lastVideoTime = -1;
  private markerFrame: CanvasRenderingContext2D | null = null;
  private markers: ReturnType<typeof detectMarkers> | null = null;
  error: InputError | null = null;

  constructor(
    private readonly loadDetector: PoseDetectorLoader,
    private tuning: WebcamTuning,
    private readonly controls: { sample(now: number): ControlState },
  ) {
    this.steer = new AxisFilter(tuning);
    this.pitch = new AxisFilter(tuning);
    this.camera.onLost(() => this.fail({ code: 'device-lost' }));
  }

  get currentStatus(): TrackingStatus {
    return this.machine.status;
  }

  get calibration(): CalibrationProfile | null {
    return this.profile;
  }

  configure(tuning: WebcamTuning): void {
    this.tuning = tuning;
    this.steer.configure(tuning);
    this.pitch.configure(tuning);
  }

  /** Starts camera and model. Rejects with an InputFailure; the camera is released on failure. */
  async start(): Promise<void> {
    if (this.machine.status !== 'inactive' && this.machine.status !== 'error') return;
    const gen = ++this.generation;
    this.error = null;
    this.effects.reset();
    this.lastSampleAt = null;
    this.machine.start();
    try {
      const video = await this.camera.start(this.tuning.cameraDeviceId);
      if (gen !== this.generation) {
        // Stopped while the browser was still opening the camera: release it now.
        this.camera.stop();
        return;
      }
      let detector: PoseDetector;
      try {
        detector = await this.loadDetector();
      } catch (e) {
        throw new InputFailure({ code: 'model-load-failed', detail: e instanceof Error ? e.message : String(e) });
      }
      if (gen !== this.generation) {
        detector.close();
        return;
      }
      this.detector = detector;
      const frames: FrameSource = {
        next: () => {
          if (video.readyState < 2 || video.currentTime === this.lastVideoTime) return null;
          this.lastVideoTime = video.currentTime;
          this.markers = this.findMarkers(video);
          return { frame: video, timeMs: performance.now() };
        },
      };
      this.loop = new InferenceLoop(detector, frames, (r) => this.onResult(r.pose, r.timestamp, r.inferenceMs));
      this.loop.start();
      // A profile kept from earlier in this session is reused after a hide (contract guarantee 6).
      if (this.profile) this.machine.confirm(performance.now());
    } catch (e) {
      if (gen !== this.generation) return;
      this.fail(toInputErrorValue(e));
      throw e instanceof InputFailure ? e : new InputFailure(toInputErrorValue(e));
    }
  }

  /** Idempotent. Ends every camera track, closes the model and clears buffers; keeps the session profile. */
  stop(): void {
    this.generation++;
    this.release();
    this.machine.stop();
  }

  /** Sets the profile used for mapping (direction check runs before it is confirmed). */
  setProfile(profile: CalibrationProfile | null): void {
    this.profile = profile;
    this.steer.reset();
    this.pitch.reset();
  }

  /** Calibration confirmed: calibrating → tracking. */
  confirm(): void {
    if (this.profile) this.machine.confirm(performance.now());
  }

  /** Deliberate resume after tracking loss (Resume button or Enter): resumable → tracking. */
  resume(): void {
    this.machine.resume(performance.now());
  }

  /** Forgets the session's calibration (e.g. recalibrate). */
  clearProfile(): void {
    this.setProfile(null);
  }

  snapshot(now = performance.now()): TrackingSnapshot {
    return { ...this.snap, latencyMs: this.snap.latencyMs ? now - this.snap.latencyMs : 0 };
  }

  sample(now: number): ControlState {
    const keys = this.controls.sample(now);
    this.machine.update(now, null);
    const status = this.machine.status;
    // Clamp dt so a long pause cannot jump the throttle ramp.
    const dt = this.lastSampleAt === null ? 0 : Math.min(50, Math.max(0, now - this.lastSampleAt));
    this.lastSampleAt = now;
    const out = this.effects.update(status, this.snap.filtered, dt);
    return clampControl({
      ...out,
      boost: status === 'tracking' && keys.boost,
      brake: keys.brake,
      confidence: this.snap.confidence,
      status,
      timestamp: this.lastFrameTime || now,
      source: 'camera',
    });
  }

  onStatusChange(cb: (s: TrackingStatus) => void): () => void {
    return this.machine.onChange(cb);
  }

  private onResult(pose: PoseLandmarks | null, frameTime: number, inferenceMs: number): void {
    const now = performance.now();
    this.resultTimes = this.resultTimes.filter((t) => now - t < 1000);
    this.resultTimes.push(now);
    const reliable = isReliable(pose, this.profile?.torsoLength ?? null);
    const body = pose ? poseMetrics(pose) : null;
    const metrics = body && this.markers ? { ...body, markerLift: pairLift(body, this.markers) } : body;
    const confidence = pose
      ? (pose.leftShoulder.visibility + pose.rightShoulder.visibility + pose.leftHip.visibility + pose.rightHip.visibility) / 4
      : 0;
    let { raw, filtered } = this.snap;
    const fresh = freshSample({ reliable, timestamp: frameTime }, now);
    this.machine.update(now, fresh);
    if (fresh) this.lastFrameTime = frameTime;
    if (fresh?.reliable && metrics && this.profile) {
      raw = mapPose(metrics, this.profile);
      const t = frameTime / 1000;
      filtered = { steer: this.steer.update(raw.steer, t).filtered, pitch: this.pitch.update(raw.pitch, t).filtered };
    }
    this.snap = {
      pose,
      metrics,
      reliable,
      confidence,
      raw,
      filtered,
      inferenceHz: this.resultTimes.length,
      inferenceMs,
      // Stored as the capture time; snapshot() turns it into an age.
      latencyMs: frameTime,
      markers: this.markers && {
        a: this.markers.a !== null,
        b: this.markers.b !== null,
        confidence: this.markers.confidence,
        used: metrics?.markerLift != null && this.profile?.marker !== undefined,
      },
    };
  }

  /**
   * Looks for the prop marker pair on a 160×120 copy of the frame (research R-05), only when markers
   * are on. The copy lives in this canvas in memory and is overwritten every frame (constitution I).
   */
  private findMarkers(video: HTMLVideoElement): ReturnType<typeof detectMarkers> | null {
    const choice = this.tuning.markerColors ?? 'off';
    if (choice === 'off') return null;
    if (!this.markerFrame) {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 120;
      this.markerFrame = canvas.getContext('2d', { willReadFrequently: true });
      if (!this.markerFrame) return null;
    }
    const ctx = this.markerFrame;
    ctx.drawImage(video, 0, 0, 160, 120);
    const [a, b] = MARKER_PRESETS[choice];
    return detectMarkers(ctx.getImageData(0, 0, 160, 120), a, b);
  }

  private fail(error: InputError): void {
    this.generation++;
    this.release();
    this.error = error;
    this.machine.deviceLost();
  }

  private release(): void {
    this.loop?.stop();
    this.loop = null;
    this.detector?.close();
    this.detector = null;
    this.camera.stop();
    this.snap = emptySnapshot();
    this.resultTimes = [];
    this.lastVideoTime = -1;
    this.lastFrameTime = 0;
    this.markers = null;
    this.markerFrame?.clearRect(0, 0, 160, 120);
    this.steer.reset();
    this.pitch.reset();
  }
}
