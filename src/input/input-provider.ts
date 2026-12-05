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

/** Throwable wrapper so InputErrors keep a stack trace; it still satisfies `isInputError`. */
export class InputFailure extends Error {
  readonly code: InputError['code'];
  readonly detail: string | undefined;

  constructor(readonly error: InputError) {
    super(error.code);
    this.name = 'InputFailure';
    this.code = error.code;
    this.detail = 'detail' in error ? error.detail : undefined;
  }
}

/** Normalizes anything thrown by a provider into an InputError. */
export function toInputErrorValue(e: unknown): InputError {
  if (e instanceof InputFailure) return e.error;
  if (isInputError(e)) return e;
  return { code: 'no-camera' };
}
