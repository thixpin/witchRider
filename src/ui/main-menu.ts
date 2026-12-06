import type { Screen } from '../app/screens';
import { arrowNavigation, el } from './a11y';

export type MenuItem = 'play' | 'free' | 'race' | 'trial' | 'hunt' | 'settings' | 'controls' | 'calibration';

const ITEMS: [MenuItem, string][] = [
  ['play', 'Play'],
  ['free', 'Free Flight'],
  ['race', 'Race'],
  ['trial', 'Time Trial'],
  ['hunt', 'Ring Hunt'],
  ['settings', 'Settings'],
  ['controls', 'Controls'],
  ['calibration', 'Calibration'],
];

export interface MainMenu extends Screen {
  setEnabled(item: MenuItem, enabled: boolean): void;
  setNote(text: string): void;
  /** Short detail next to an entry, e.g. the personal best next to Time Trial; null removes it. */
  setDetail(item: MenuItem, text: string | null): void;
}

/** Main menu (FR-020). Entries for features not built yet start disabled. */
export function createMainMenu(onSelect: (item: MenuItem) => void, enabled: readonly MenuItem[] = ['play', 'free', 'race', 'trial', 'hunt', 'settings', 'controls', 'calibration']): MainMenu {
  const buttons = new Map<MenuItem, HTMLButtonElement>();
  const details = new Map<MenuItem, HTMLElement>();
  const list = el('ul', { className: 'menu' });
  for (const [id, label] of ITEMS) {
    const button = el('button', { type: 'button', disabled: !enabled.includes(id) }, label);
    button.addEventListener('click', () => onSelect(id));
    const detail = el('span', { className: 'menu-detail', id: `menu-detail-${id}`, hidden: true });
    buttons.set(id, button);
    details.set(id, detail);
    list.append(el('li', {}, button, detail));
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
    el('p', { className: 'attribution' }, 'Yangon map data © OpenStreetMap contributors (ODbL)'),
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
    setDetail(item, text) {
      const detail = details.get(item);
      const button = buttons.get(item);
      if (!detail || !button) return;
      detail.textContent = text ?? '';
      detail.hidden = text === null;
      if (text === null) button.removeAttribute('aria-describedby');
      else button.setAttribute('aria-describedby', detail.id);
    },
  };
}
