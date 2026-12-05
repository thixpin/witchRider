import type { InputError } from '../input/input-provider';

export interface CapabilityEnv {
  isSecureContext: boolean;
  hasGetUserMedia: boolean;
  webgl2: boolean;
}

export type Availability = { available: true } | { available: false; reason: string };
export type CameraAvailability = { available: true } | { available: false; reason: string; error: InputError };

export interface Capabilities {
  camera: CameraAvailability;
  webgl2: Availability;
}

/** Decides which features this browser can offer, with a reason when it cannot (FR-019). */
export function detectCapabilities(env: CapabilityEnv): Capabilities {
  let camera: CameraAvailability = { available: true };
  if (!env.isSecureContext) {
    camera = {
      available: false,
      reason: 'Camera control needs a secure page. Open the game over HTTPS or on localhost.',
      error: { code: 'insecure-context' },
    };
  } else if (!env.hasGetUserMedia) {
    camera = {
      available: false,
      reason: 'This browser does not support camera access. Use a recent desktop Chrome, Edge, Firefox or Safari.',
      error: { code: 'unsupported-browser' },
    };
  }
  const webgl2: Availability = env.webgl2
    ? { available: true }
    : { available: false, reason: 'This browser does not support WebGL2, which the game needs.' };
  return { camera, webgl2 };
}

export function browserCapabilities(webgl2: boolean): Capabilities {
  return detectCapabilities({
    isSecureContext: window.isSecureContext,
    hasGetUserMedia: typeof navigator.mediaDevices?.getUserMedia === 'function',
    webgl2,
  });
}
