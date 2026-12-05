import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { Landmark, PoseLandmarks } from './types';

/** Anything that turns a video frame into pose landmarks; the MediaPipe landmarker or an e2e stub. */
export interface PoseDetector {
  detect(frame: TexImageSource, timestampMs: number): PoseLandmarks | null;
  close(): void;
}

export type PoseDetectorLoader = () => Promise<PoseDetector>;

// MediaPipe pose indices (left/right are the person's own sides).
const IDX = { leftShoulder: 11, rightShoulder: 12, leftWrist: 15, rightWrist: 16, leftHip: 23, rightHip: 24 } as const;

const toLandmark = (l: NormalizedLandmark | undefined): Landmark | null =>
  l ? { x: l.x, y: l.y, visibility: l.visibility ?? 0 } : null;

export function fromMediaPipe(points: NormalizedLandmark[] | undefined): PoseLandmarks | null {
  if (!points) return null;
  const out: Partial<PoseLandmarks> = {};
  for (const [name, i] of Object.entries(IDX) as [keyof PoseLandmarks, number][]) {
    const l = toLandmark(points[i]);
    if (!l) return null;
    out[name] = l;
  }
  return out as PoseLandmarks;
}

/**
 * Loads the lite Pose Landmarker in VIDEO mode from this site's own /models/ folder (research R-01).
 * Asynchronous: menus and keyboard play keep running while it loads. Rejects with a message on failure;
 * the caller maps that to `model-load-failed`.
 */
export const loadPoseLandmarker: PoseDetectorLoader = async () => {
  const base = `${import.meta.env.BASE_URL}models`;
  const fileset = await FilesetResolver.forVisionTasks(base);
  const create = (delegate: 'GPU' | 'CPU') =>
    PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: `${base}/pose_landmarker_lite.task`, delegate },
      runningMode: 'VIDEO',
      numPoses: 1,
    });
  let landmarker: PoseLandmarker;
  try {
    landmarker = await create('GPU');
  } catch {
    landmarker = await create('CPU');
  }
  return {
    detect: (frame, ts) => fromMediaPipe(landmarker.detectForVideo(frame, ts).landmarks[0]),
    close: () => landmarker.close(),
  };
};
