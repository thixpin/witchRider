import type { Screen } from '../app/screens';
import { arrowNavigation, el } from './a11y';

export type MenuItem = 'play' | 'free' | 'race' | 'trial' | 'settings' | 'controls' | 'calibration';

const ITEMS: [MenuItem, string][] = [
  ['play', 'Play'],
  ['free', 'Free Flight'],
  ['race', 'Race'],
  ['trial', 'Time Trial'],
  ['settings', 'Settings'],
  ['controls', 'Controls'],
  ['calibration', 'Calibration'],
];

export interface MainMenu extends Screen {
  setEnabled(item: MenuItem, enabled: boolean): void;
  setNote(text: string): void;
}

/** Main menu (FR-020). Entries for features not built yet start disabled. */
export function createMainMenu(onSelect: (item: MenuItem) => void, enabled: readonly MenuItem[] = ['play', 'free', 'race', 'calibration']): MainMenu {
  const buttons = new Map<MenuItem, HTMLButtonElement>();
  const list = el('ul', { className: 'menu' });
  for (const [id, label] of ITEMS) {
    const button = el('button', { type: 'button', disabled: !enabled.includes(id) }, label);
    button.addEventListener('click', () => onSelect(id));
    buttons.set(id, button);
    list.append(el('li', {}, button));
  }
  const note = el('p', { className: 'note' });
  const nav = el('nav', { ariaLabel: 'Main menu' }, list);
  const panel = el(
    'div',
    { className: 'panel' },
    el('h1', {}, 'WitchRider'),
    el('p', {}, 'Ride the Broom. Rule the Sky.'),
    nav,
    note,
  );
  arrowNavigation(list);
  const element = el('section', { className: 'screen', ariaLabel: 'Main menu' }, panel);

  return {
    id: 'menu',
    title: 'Main menu',
    element,
    setEnabled(item, on) {
      const b = buttons.get(item);
      if (b) b.disabled = !on;
    },
    setNote(text) {
      note.textContent = text;
    },
  };
}
