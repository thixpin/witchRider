import { InputFailure, type InputError } from './input-provider';

const PREFERRED: MediaTrackConstraints = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } };

function toInputError(e: unknown): InputError {
  const name = e instanceof DOMException || e instanceof Error ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return { code: 'permission-denied' };
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'NotReadableError') return { code: 'no-camera' };
  if (name === 'TypeError') return { code: 'unsupported-browser' };
  return { code: 'no-camera' };
}

/**
 * Owns the camera stream (FR-002, FR-018). Frames go only to an in-memory <video> element;
 * nothing is recorded, uploaded or stored. `stop()` ends every track.
 */
export class CameraSession {
  readonly video: HTMLVideoElement;
  private stream: MediaStream | null = null;
  private lostListeners = new Set<() => void>();
  private readonly onTrackEnded = (): void => this.lost();
  private readonly onDeviceChange = (): void => {
    if (this.stream && this.stream.getVideoTracks().every((t) => t.readyState === 'ended')) this.lost();
  };

  constructor() {
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('aria-label', 'Camera preview');
  }

  get active(): boolean {
    return this.stream !== null;
  }

  /** The live in-memory stream, or null when the camera is off. */
  get liveStream(): MediaStream | null {
    return this.stream;
  }

  /** Starts the camera; rejects with an InputError. */
  async start(deviceId = ''): Promise<HTMLVideoElement> {
    if (this.stream) return this.video;
    const md = navigator.mediaDevices;
    if (typeof md?.getUserMedia !== 'function') throw new InputFailure({ code: 'unsupported-browser' });
    const video: MediaTrackConstraints = deviceId ? { ...PREFERRED, deviceId: { exact: deviceId } } : PREFERRED;
    let stream: MediaStream;
    try {
      stream = await md.getUserMedia({ video, audio: false });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : '';
      if (name !== 'OverconstrainedError' && !(deviceId && name === 'NotFoundError')) throw new InputFailure(toInputError(e));
      // The preferred size/device is not available: fall back to any camera.
      try {
        stream = await md.getUserMedia({ video: true, audio: false });
      } catch (e2) {
        throw new InputFailure(toInputError(e2));
      }
    }
    this.stream = stream;
    for (const t of stream.getVideoTracks()) t.addEventListener('ended', this.onTrackEnded);
    md.addEventListener?.('devicechange', this.onDeviceChange);
    this.video.srcObject = stream;
    try {
      await this.video.play();
    } catch {
      // Autoplay of a muted inline video is allowed; ignore transient play() interruptions.
    }
    return this.video;
  }

  stop(): void {
    navigator.mediaDevices?.removeEventListener?.('devicechange', this.onDeviceChange);
    if (this.stream) {
      for (const t of this.stream.getTracks()) {
        t.removeEventListener('ended', this.onTrackEnded);
        t.stop();
      }
    }
    this.stream = null;
    this.video.pause();
    this.video.srcObject = null;
  }

  onLost(cb: () => void): () => void {
    this.lostListeners.add(cb);
    return () => this.lostListeners.delete(cb);
  }

  static async listDevices(): Promise<MediaDeviceInfo[]> {
    try {
      return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    } catch {
      return [];
    }
  }

  private lost(): void {
    this.stop();
    for (const l of this.lostListeners) l();
  }
}
