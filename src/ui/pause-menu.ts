import type { Screen } from '../app/screens';
import { arrowNavigation, el } from './a11y';

export interface PauseMenu extends Screen {
  setMessage(text: string): void;
  setResumeEnabled(enabled: boolean): void;
}

/** Pause overlay: Resume (Enter), Restart, Menu. */
export function createPauseMenu(handlers: { resume: () => void; restart: () => void; menu: () => void }): PauseMenu {
  const resume = el('button', { type: 'button' }, 'Resume');
  const restart = el('button', { type: 'button' }, 'Restart');
  const menu = el('button', { type: 'button' }, 'Menu');
  resume.addEventListener('click', handlers.resume);
  restart.addEventListener('click', handlers.restart);
  menu.addEventListener('click', handlers.menu);
  const message = el('p', { role: 'status' });
  const list = el('ul', { className: 'menu' }, el('li', {}, resume), el('li', {}, restart), el('li', {}, menu));
  arrowNavigation(list);
  const element = el('section', { className: 'screen', ariaLabel: 'Paused' }, el('div', { className: 'panel' }, el('h2', {}, 'Paused'), message, list));

  return {
    id: 'pause',
    title: 'Paused',
    element,
    setMessage(text) {
      message.textContent = text;
    },
    setResumeEnabled(on) {
      resume.disabled = !on;
    },
  };
}
