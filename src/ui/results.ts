import type { Screen } from '../app/screens';
import { arrowNavigation, el } from './a11y';

/** m:ss.t (tenths), e.g. 1:05.3. */
export function formatRaceTime(ms: number): string {
  const tenths = Math.floor(Math.max(0, ms) / 100);
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenths % 10}`;
}

export interface ResultsInfo {
  title: string;
  timeMs: number;
  /** Replaces the time line, e.g. the Ring Hunt score. */
  headline?: string;
  /** Extra lines, e.g. personal best or why a time was not saved. */
  notes: string[];
}

export interface ResultsScreen extends Screen {
  setResults(info: ResultsInfo): void;
}

/** Results after a race or time trial: time, Restart (focused first) and Menu (FR-005). */
export function createResultsScreen(handlers: { restart: () => void; menu: () => void }): ResultsScreen {
  const heading = el('h2');
  const time = el('p', { className: 'result-time' });
  const notes = el('div');
  const restart = el('button', { type: 'button' }, 'Restart');
  const menu = el('button', { type: 'button' }, 'Menu');
  restart.addEventListener('click', handlers.restart);
  menu.addEventListener('click', handlers.menu);
  const list = el('ul', { className: 'menu' }, el('li', {}, restart), el('li', {}, menu));
  arrowNavigation(list);
  const element = el('section', { className: 'screen', ariaLabel: 'Results' }, el('div', { className: 'panel' }, heading, time, notes, list));
  const screen: ResultsScreen = {
    id: 'results',
    title: 'Results',
    element,
    setResults(info) {
      heading.textContent = info.title;
      const line = info.headline ?? `Time ${formatRaceTime(info.timeMs)}`;
      screen.title = `${info.title}. ${line}.`;
      time.textContent = line;
      notes.replaceChildren(...info.notes.map((n) => el('p', {}, n)));
    },
  };
  return screen;
}
