import type { Screen } from '../app/screens';
import { el } from './a11y';

const KEYS: [string, string][] = [
  ['A / D or ← / →', 'Steer left / right'],
  ['W / S or ↑ / ↓', 'Climb / dive'],
  ['Q / E or − / =', 'Slower / faster cruise speed'],
  ['Shift', 'Boost'],
  ['Space', 'Brake'],
  ['Esc', 'Pause and resume'],
  ['Tab, arrows, Enter', 'Move through menus and settings'],
];

const GESTURES: [string, string][] = [
  ['Lean gently left or right', 'Steer'],
  ['Raise or lower your hands on the broom', 'Climb or dive'],
  ['Sit still in your neutral pose', 'Fly straight at cruise speed'],
];

function table(caption: string, head: [string, string], rows: [string, string][]): HTMLTableElement {
  return el(
    'table',
    { className: 'controls-table' },
    el('caption', {}, caption),
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, head[0]), el('th', { scope: 'col' }, head[1]))),
    el('tbody', {}, ...rows.map(([a, b]) => el('tr', {}, el('td', {}, a), el('td', {}, b)))),
  );
}

/** Controls (FR-020): keyboard keys, camera gestures and the seated safety guidance. */
export function createControlsScreen(back: () => void): Screen {
  const button = el('button', { type: 'button' }, 'Back');
  button.addEventListener('click', back);
  const panel = el(
    'div',
    { className: 'panel wide' },
    el('h2', {}, 'Controls'),
    table('Keyboard', ['Key', 'Action'], KEYS),
    table('Camera (optional)', ['Movement', 'Action'], GESTURES),
    el('h3', {}, 'Stay safe'),
    el(
      'ul',
      { className: 'safety' },
      el('li', {}, 'Play seated, with the broom or prop resting across your lap. Never stand or swing it.'),
      el('li', {}, 'Small movements are enough; calibration sets a comfortable range for you.'),
      el('li', {}, 'Keep the space around you clear and stop if anything feels uncomfortable.'),
      el('li', {}, 'If the camera loses you, the broom slows and pauses; select Resume when you are ready.'),
    ),
    el('p', { className: 'attribution' }, 'Yangon map data © OpenStreetMap contributors, available under the Open Database License (ODbL). Buildings, heights and landmarks are simplified and partly estimated.'),
    button,
  );
  return { id: 'controls', title: 'Controls', element: el('section', { className: 'screen', ariaLabel: 'Controls' }, panel) };
}
