import type { PoseLandmarks } from '../tracking/types';
import type { PoseDetector, PoseDetectorLoader } from '../tracking/pose-landmarker';

/**
 * e2e builds only (`?test=1&pose=stub|fail|slow`): replaces the pose model so tests can feed
 * scripted landmarks through `window.__poseStubValue`. Returns null in production builds.
 */
export function e2ePoseLoader(): PoseDetectorLoader | null {
  if (!__E2E__) return null;
  const params = new URLSearchParams(location.search);
  const mode = params.get('test') === '1' ? params.get('pose') : null;
  if (!mode) return null;
  const detector: PoseDetector = {
    detect: () => (window as unknown as { __poseStubValue?: PoseLandmarks | null }).__poseStubValue ?? null,
    close: () => undefined,
  };
  if (mode === 'fail') return () => Promise.reject(new Error('Simulated model load failure'));
  if (mode === 'slow') return () => new Promise<PoseDetector>(() => undefined);
  return () => Promise.resolve(detector);
}
