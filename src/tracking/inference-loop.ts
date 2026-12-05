import type { PoseDetector } from './pose-landmarker';
import type { PoseLandmarks } from './types';

export interface FrameSource {
  /** The newest frame not yet processed, or null (no new frame since the last call). */
  next(): { frame: TexImageSource; timeMs: number } | null;
}

export interface InferenceResult {
  pose: PoseLandmarks | null;
  /** performance.now() when the frame was captured. */
  timestamp: number;
  inferenceMs: number;
}

export const INFERENCE = { maxHz: 30, minHz: 15 } as const;

/**
 * Runs pose inference on its own timer, decoupled from rendering (research R-02). Targets 30 Hz and
 * adapts down to 15 Hz when inference is slow. Only the newest frame is used; while a call is in
 * flight new ticks are skipped, never queued. Main-thread only: the worker path is deferred.
 */
export class InferenceLoop {
  hz: number = INFERENCE.maxHz;
  lastInferenceMs = 0;
  private avgMs = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  private running = false;

  constructor(
    private readonly detector: PoseDetector,
    private readonly frames: FrameSource,
    private readonly onResult: (r: InferenceResult) => void,
    private readonly now: () => number = () => performance.now(),
  ) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.schedule();
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  /** One tick; public so tests can drive the loop without timers. */
  tick(): void {
    if (this.busy) return;
    const f = this.frames.next();
    if (!f) return;
    this.busy = true;
    const t0 = this.now();
    let pose: PoseLandmarks | null;
    try {
      pose = this.detector.detect(f.frame, f.timeMs);
    } catch {
      pose = null;
    } finally {
      this.busy = false;
    }
    const ms = this.now() - t0;
    this.lastInferenceMs = ms;
    this.adapt(ms);
    this.onResult({ pose, timestamp: f.timeMs, inferenceMs: ms });
  }

  private adapt(ms: number): void {
    this.avgMs = this.avgMs === 0 ? ms : this.avgMs * 0.8 + ms * 0.2;
    // Budget: inference may use at most half of each interval on the main thread.
    const affordable = 500 / Math.max(this.avgMs, 1e-3);
    this.hz = Math.max(INFERENCE.minHz, Math.min(INFERENCE.maxHz, Math.floor(affordable)));
  }

  private schedule(): void {
    if (!this.running) return;
    this.timer = setTimeout(() => {
      this.tick();
      this.schedule();
    }, 1000 / this.hz);
  }
}
