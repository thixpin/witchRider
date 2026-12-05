import type { Screen } from '../app/screens';
import type { InputError } from '../input/input-provider';
import { arrowNavigation, el } from './a11y';

export function cameraErrorMessage(e: InputError): string {
  switch (e.code) {
    case 'permission-denied':
      return 'Camera permission was not granted. You can allow it in your browser’s site settings, or keep playing with the keyboard.';
    case 'no-camera':
      return 'No camera was found, or it is in use by another app.';
    case 'device-lost':
      return 'The camera was disconnected.';
    case 'unsupported-browser':
      return 'This browser does not support camera access. Use a recent desktop Chrome, Edge, Firefox or Safari.';
    case 'insecure-context':
      return 'Camera control needs a secure page. Open the game over HTTPS or on localhost.';
    case 'model-load-failed':
      return 'The tracking model could not be loaded.';
  }
}

export interface CameraErrorScreen extends Screen {
  setError(e: InputError, reason?: string): void;
}

/** Every camera failure ends here, with keyboard play one key press away (FR-002, SC-002). */
export function createCameraErrorScreen(handlers: { keyboard: () => void; retry: () => void }): CameraErrorScreen {
  const message = el('p', { role: 'status' });
  const keyboard = el('button', { type: 'button' }, 'Use keyboard');
  const retry = el('button', { type: 'button' }, 'Try again');
  keyboard.addEventListener('click', handlers.keyboard);
  retry.addEventListener('click', handlers.retry);
  const list = el('ul', { className: 'menu' }, el('li', {}, keyboard), el('li', {}, retry));
  arrowNavigation(list);
  const panel = el('div', { className: 'panel' }, el('h2', {}, 'Camera unavailable'), message, el('p', {}, 'Keyboard: A/D steer, W/S climb and dive, Shift boost, Space brake.'), list);
  return {
    id: 'camera-error',
    title: 'Camera unavailable',
    element: el('section', { className: 'screen', ariaLabel: 'Camera unavailable' }, panel),
    setError(e, reason) {
      message.textContent = reason ?? cameraErrorMessage(e);
      retry.hidden = e.code === 'unsupported-browser' || e.code === 'insecure-context';
    },
  };
}
