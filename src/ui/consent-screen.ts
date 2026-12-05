import type { Screen } from '../app/screens';
import { arrowNavigation, el } from './a11y';

/** Explains camera use before any camera access (FR-002). Nothing here touches the camera. */
export function createConsentScreen(handlers: { accept: () => void; keyboard: () => void; menu: () => void }): Screen {
  const accept = el('button', { type: 'button' }, 'Turn on camera');
  const keyboard = el('button', { type: 'button' }, 'Use keyboard instead');
  const menu = el('button', { type: 'button' }, 'Menu');
  accept.addEventListener('click', handlers.accept);
  keyboard.addEventListener('click', handlers.keyboard);
  menu.addEventListener('click', handlers.menu);
  const list = el('ul', { className: 'menu' }, el('li', {}, accept), el('li', {}, keyboard), el('li', {}, menu));
  arrowNavigation(list);
  const panel = el(
    'div',
    { className: 'panel' },
    el('h2', {}, 'Camera control'),
    el('p', {}, 'You can steer the broom with small seated movements: lean gently left or right to turn, raise or lower your hands to climb or dive.'),
    el('p', {}, 'Your camera images are processed only in this browser. Frames, body positions and calibration never leave this device and are not saved. The camera turns off when you leave, switch to keyboard or hide this page.'),
    el('p', {}, 'Stay seated, keep movements small and stop if anything feels uncomfortable.'),
    list,
  );
  return { id: 'consent', title: 'Camera control', element: el('section', { className: 'screen', ariaLabel: 'Camera control' }, panel) };
}
