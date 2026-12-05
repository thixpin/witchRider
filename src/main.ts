import { Game } from './app/game';
import { supportsWebGL2 } from './app/renderer';

const canvas = document.getElementById('scene');
const overlay = document.getElementById('overlay');

if (!(canvas instanceof HTMLCanvasElement) || !overlay) {
  throw new Error('App shell is missing #scene or #overlay');
}

if (supportsWebGL2()) {
  new Game(canvas, overlay).start();
} else {
  overlay.innerHTML =
    '<section class="screen"><div class="panel"><h1>WitchRider</h1><p>This browser does not support WebGL2, which the game needs. Please use a recent desktop Chrome, Edge, Firefox or Safari.</p></div></section>';
}
