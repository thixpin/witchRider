import * as THREE from 'three';
import { QUALITY } from '../config/quality';
import { FLIGHT, SIM } from '../config/tuning';
import { ChaseCamera } from '../flight/chase-camera';
import { CollisionWorld } from '../flight/collision';
import { applyBounds } from '../flight/bounds';
import { createFlightState, type FlightState } from '../flight/flight-state';
import { resolveMotion } from '../flight/respawn';
import { RiderModel } from '../flight/rider-model';
import { step } from '../flight/step';
import type { InputProvider } from '../input/input-provider';
import { KeyboardProvider } from '../input/keyboard-provider';
import { DEFAULT_SETTINGS, type Settings } from '../persistence/settings-schema';
import { Hud } from '../ui/hud';
import { createMainMenu, type MainMenu, type MenuItem } from '../ui/main-menu';
import { createPauseMenu, type PauseMenu } from '../ui/pause-menu';
import { createPlaceholderScene, type SceneContent } from '../world/placeholder-scene';
import { GameLoop } from './game-loop';
import { Renderer } from './renderer';
import { ScreenRouter } from './screens';
import { installTestHook } from './test-hook';
import { watchVisibility } from './visibility';

export type Mode = 'play' | 'free' | 'race' | 'trial';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Owns the loop and wires input → simulation → rendering → UI. */
export class Game {
  private readonly settings: Settings = { ...DEFAULT_SETTINGS };
  private readonly renderer: Renderer;
  private readonly scene = new THREE.Scene();
  private readonly chase = new ChaseCamera();
  private readonly rider = new RiderModel();
  private readonly content: SceneContent;
  private readonly collision: CollisionWorld;
  private readonly keyboard = new KeyboardProvider(window);
  private provider: InputProvider = this.keyboard;
  private readonly router: ScreenRouter;
  private readonly menu: MainMenu;
  private readonly pauseMenu: PauseMenu;
  private readonly hud = new Hud();
  private readonly loop: GameLoop;

  private mode: Mode | null = null;
  private paused = false;
  private warning = false;
  private prev: FlightState | null = null;
  private curr: FlightState | null = null;
  private menuTime = 0;

  constructor(canvas: HTMLCanvasElement, overlay: HTMLElement) {
    this.renderer = new Renderer(canvas, this.settings.quality);
    this.content = createPlaceholderScene();
    this.collision = new CollisionWorld(this.content.colliders);
    this.scene.background = this.content.background;
    this.scene.fog = new THREE.FogExp2(this.content.background, QUALITY[this.settings.quality].fogDensity);
    this.scene.add(this.content.group, this.rider.root);
    this.chase.setFar(QUALITY[this.settings.quality].drawDistance);
    this.chase.setDistance(this.settings.chaseDistance);
    this.chase.reducedMotion = this.settings.reducedMotion;

    overlay.append(this.hud.element);
    this.router = new ScreenRouter(overlay);
    this.menu = createMainMenu((item) => this.onMenu(item));
    this.pauseMenu = createPauseMenu({
      resume: () => this.resume(),
      restart: () => this.restart(),
      menu: () => this.toMenu(),
    });
    this.router.register(this.menu);
    this.router.register(this.pauseMenu);

    this.loop = new GameLoop(SIM.dt, SIM.maxCatchUpSteps, (dt) => this.tick(dt), (alpha, frameDt) => this.draw(alpha, frameDt));
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    watchVisibility((e) => {
      if (e === 'pause' && this.mode && !this.paused) this.pause('Paused while the page was hidden.');
    });
    installTestHook(() => this.snapshot());
  }

  start(): void {
    this.toMenu();
    this.loop.start();
  }

  private onMenu(item: MenuItem): void {
    if (item === 'play') this.begin('play');
  }

  private begin(mode: Mode): void {
    this.mode = mode;
    const { spawn } = this.content;
    const state = createFlightState({ position: spawn.position, yaw: spawn.yaw, speed: this.cruiseSpeed(), respawnPoint: spawn });
    this.prev = state;
    this.curr = state;
    this.warning = false;
    this.chase.snap(state, (x, z) => this.collision.groundHeight(x, z));
    (document.activeElement as HTMLElement | null)?.blur();
    this.router.hide();
    this.hud.show(true);
    this.paused = false;
    void this.provider.start();
  }

  private pause(message = ''): void {
    if (!this.mode || this.paused) return;
    this.paused = true;
    this.pauseMenu.setMessage(message);
    this.pauseMenu.setResumeEnabled(true);
    this.router.show('pause');
  }

  private resume(): void {
    if (!this.mode || !this.paused) return;
    this.paused = false;
    (document.activeElement as HTMLElement | null)?.blur();
    this.router.hide();
  }

  private restart(): void {
    if (this.mode) this.begin(this.mode);
  }

  private toMenu(): void {
    this.mode = null;
    this.paused = false;
    this.prev = this.curr = null;
    this.provider.stop();
    this.hud.show(false);
    this.router.show('menu');
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (e.code !== 'Escape' || !this.mode) return;
    e.preventDefault();
    if (this.paused) this.resume();
    else this.pause();
  }

  private cruiseSpeed(): number {
    return FLIGHT.cruiseSpeeds[this.settings.cruisePreset];
  }

  private tick(dt: number): void {
    if (!this.mode || this.paused || !this.curr) {
      this.menuTime += dt;
      return;
    }
    const control = this.provider.sample(performance.now());
    const moved = step(this.curr, control, dt, { cruiseSpeed: this.cruiseSpeed() });
    const resolved = resolveMotion(this.curr, moved, this.collision);
    const bounded = applyBounds(resolved, dt);
    this.prev = this.curr;
    this.curr = bounded.state;
    this.warning = bounded.warning;
  }

  private draw(alpha: number, frameDt: number): void {
    const { prev, curr } = this;
    if (prev && curr) {
      const a = this.paused ? 1 : alpha;
      const pose = {
        position: {
          x: lerp(prev.position.x, curr.position.x, a),
          y: lerp(prev.position.y, curr.position.y, a),
          z: lerp(prev.position.z, curr.position.z, a),
        },
        yaw: lerp(prev.yaw, curr.yaw, a),
        pitch: lerp(prev.pitch, curr.pitch, a),
      };
      const bank = lerp(prev.bank, curr.bank, a);
      this.rider.root.visible = true;
      this.rider.pose(pose.position, pose.yaw, pose.pitch, bank, curr.speed, this.paused ? 0 : frameDt);
      this.chase.update(pose, curr.speed, this.paused ? 0 : frameDt, (x, z) => this.collision.groundHeight(x, z));
      this.hud.update({ speed: curr.speed, altitude: curr.position.y - Math.max(0, this.collision.groundHeight(curr.position.x, curr.position.z)), yaw: curr.yaw });
      this.hud.setWarning(this.warning ? 'Edge of the world – turning back' : '');
      this.hud.setStatus(this.paused ? ['Paused'] : []);
    } else {
      // Slow orbit behind the menu.
      this.rider.root.visible = false;
      const t = this.menuTime * 0.05;
      const cam = this.chase.camera;
      cam.position.set(Math.sin(t) * 260, 140, Math.cos(t) * 260 - 400);
      cam.lookAt(0, 60, -400);
    }
    this.renderer.render(this.scene, this.chase.camera);
  }

  private snapshot(): unknown {
    const c = this.curr;
    return {
      screen: this.router.active,
      mode: this.mode,
      paused: this.paused,
      simTime: c?.time ?? 0,
      warning: this.warning,
      flight: c ? { position: c.position, yaw: c.yaw, pitch: c.pitch, speed: c.speed } : null,
    };
  }
}
