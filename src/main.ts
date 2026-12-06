import { Game } from './app/game';
import { supportsWebGL2 } from './app/renderer';
import { MapCache } from './persistence/map-cache';
import { el } from './ui/a11y';
import { parseManifest } from './world/yangon-map';

const canvas = document.getElementById('scene');
const overlay = document.getElementById('overlay');

if (!(canvas instanceof HTMLCanvasElement) || !overlay) {
  throw new Error('App shell is missing #scene or #overlay');
}

const MAP_BASE = '/maps/yangon/';

function message(text: string, retry?: () => void): void {
  const panel = el('div', { className: 'panel' }, el('h1', {}, 'WitchRider'), el('p', {}, text));
  if (retry) {
    const button = el('button', { type: 'button' }, 'Retry');
    button.addEventListener('click', retry);
    panel.append(button);
  }
  overlay!.replaceChildren(el('section', { className: 'screen', ariaLabel: 'Loading' }, panel));
  panel.querySelector('button')?.focus();
}

/** The city map's manifest comes first (same origin, revalidated each load, FR-034); chunks stream later. */
async function boot(): Promise<void> {
  message('Loading the city map…');
  const cache = MapCache.browser(MAP_BASE);
  try {
    const manifest = parseManifest(await cache.manifest());
    overlay!.replaceChildren();
    new Game(canvas as HTMLCanvasElement, overlay!, manifest, cache).start();
    void cache.prune(manifest.chunks);
  } catch {
    message('The city map could not be loaded. Check your connection and try again.', () => void boot());
  }
}

if (supportsWebGL2()) {
  void boot();
} else {
  overlay.innerHTML =
    '<section class="screen"><div class="panel"><h1>WitchRider</h1><p>This browser does not support WebGL2, which the game needs. Please use a recent desktop Chrome, Edge, Firefox or Safari.</p></div></section>';
}
