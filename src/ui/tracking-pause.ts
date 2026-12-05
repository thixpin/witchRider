import type { Screen } from '../app/screens';
import { arrowNavigation, el } from './a11y';

export interface TrackingPause extends Screen {
  /** Resume is enabled only once tracking is reliable again (`resumable`). */
  setResumable(on: boolean): void;
}

/** Shown when tracking is lost (FR-003): the game is paused and only a deliberate Resume continues. */
export function createTrackingPause(handlers: { resume: () => void; keyboard: () => void; menu: () => void }): TrackingPause {
  const status = el('p', { role: 'status' });
  const resume = el('button', { type: 'button', disabled: true }, 'Resume');
  const keyboard = el('button', { type: 'button' }, 'Use keyboard');
  const menu = el('button', { type: 'button' }, 'Menu');
  resume.addEventListener('click', handlers.resume);
  keyboard.addEventListener('click', handlers.keyboard);
  menu.addEventListener('click', handlers.menu);
  const list = el('ul', { className: 'menu' }, el('li', {}, resume), el('li', {}, keyboard), el('li', {}, menu));
  arrowNavigation(list);
  const help = el(
    'ul',
    {},
    el('li', {}, 'Sit back in your chair so your shoulders and hips are in view.'),
    el('li', {}, 'Check that the room is lit and nothing blocks the camera.'),
    el('li', {}, 'Hold still for a moment; Resume becomes available when tracking is steady.'),
  );
  const panel = el('div', { className: 'panel' }, el('h2', {}, 'Tracking lost'), el('p', {}, 'The game is paused because the camera could not see you clearly.'), help, status, list);

  const screen: TrackingPause = {
    id: 'tracking-pause',
    title: 'Tracking lost. Game paused.',
    element: el('section', { className: 'screen', ariaLabel: 'Tracking lost' }, panel),
    setResumable(on) {
      if (resume.disabled === !on) return;
      resume.disabled = !on;
      status.textContent = on ? 'Tracking is steady again. Select Resume when you are ready.' : 'Waiting for steady tracking…';
      if (on) resume.focus();
    },
  };
  screen.setResumable(false);
  status.textContent = 'Waiting for steady tracking…';
  return screen;
}
