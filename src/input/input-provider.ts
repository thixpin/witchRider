import type { ControlState, TrackingStatus } from './control-state';

export type InputError =
  | { code: 'permission-denied' }
  | { code: 'no-camera' }
  | { code: 'device-lost' }
  | { code: 'unsupported-browser' }
  | { code: 'insecure-context' }
  | { code: 'model-load-failed'; detail: string };

/** See specs/001-witchrider-mvp/contracts/input-provider.md */
export interface InputProvider {
  readonly kind: 'keyboard' | 'camera' | 'mock';
  /** May reject with an InputError. */
  start(): Promise<void>;
  /** Idempotent; releases all resources. */
  stop(): void;
  /** Non-blocking; returns the latest filtered state. */
  sample(now: number): ControlState;
  onStatusChange(cb: (status: TrackingStatus) => void): () => void;
}

export function isInputError(e: unknown): e is InputError {
  return typeof e === 'object' && e !== null && 'code' in e && typeof e.code === 'string';
}
