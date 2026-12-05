import * as THREE from 'three';
import { AudioEngine, browserAudioFactory } from '../audio/audio-engine';
import { QUALITY } from '../config/quality';
import { FLIGHT, SIM, WORLD } from '../config/tuning';
import { ChaseCamera } from '../render/chase-camera';
import { CollisionWorld } from '../flight/collision';
import { applyBounds } from '../flight/bounds';
import { createFlightState, type FlightState, type Vec3 } from '../flight/flight-state';
import { resolveMotion, respawned, withRespawnPoint } from '../flight/respawn';
import { RiderModel } from '../render/rider-model';
import { speedKey, stepCruise } from '../flight/speed-control';
import { step } from '../flight/step';
import type { TrackingStatus } from '../input/control-state';
import type { InputProvider } from '../input/input-provider';
import { KeyboardProvider } from '../input/keyboard-provider';
import { WebcamProvider, type TrackingSnapshot } from '../input/webcam-provider';
import { BestTimes } from '../persistence/best-times';
import type { Settings } from '../persistence/settings-schema';
import { SettingsStore } from '../persistence/settings-store';
import { VersionedStorage, browserStorage } from '../persistence/storage';
import { createCalibrationWizard, type CalibrationWizard } from '../ui/calibration-wizard';
import { createCameraErrorScreen, type CameraErrorScreen } from '../ui/camera-error';
import { CameraPip, nextPreviewCorner, previewCornerLabel, shouldShowPip } from '../ui/camera-pip';
import { createConsentScreen } from '../ui/consent-screen';
import { createControlsScreen } from '../ui/controls-screen';
import { Countdown } from '../ui/countdown';
import { Notices } from '../ui/notices';
import { SpeedLines } from '../ui/speed-lines';
import { fovFor, speedLineIntensity } from '../flight/effects';
import { createDebugPanel } from '../ui/debug-panel';
import { announce } from '../ui/a11y';
import { Hud } from '../ui/hud';
import { createMainMenu, type MainMenu, type MenuItem } from '../ui/main-menu';
import { createPauseMenu, type PauseMenu } from '../ui/pause-menu';
import { createSettingsScreen, type SettingsScreen } from '../ui/settings-screen';
import { createResultsScreen, formatRaceTime, type ResultsScreen } from '../ui/results';
import { createTrackingPause, type TrackingPause } from '../ui/tracking-pause';
import { FreeFlight, bearingArrow, ringGuidance } from '../gameplay/free-flight';
import { RaceMode } from '../gameplay/race-mode';
import { TimeTrial } from '../gameplay/time-trial';
import { GhostPlayback, GhostRecorder } from '../gameplay/ghost';
import { GhostModel } from '../world/ghost-model';
import type { Course } from '../world/course';
import { buildWorld, generateWorldLayout, type BuiltWorld, type WorldLayout } from '../world/world';
import { browserCapabilities } from './capabilities';
import { ControlSwitch } from './control-switch';
import { GameLoop } from './game-loop';
import { catchUpSteps, e2eCourse } from './e2e-options';
import type { MapCache } from '../persistence/map-cache';
import { CityStream } from '../world/city-stream';
import { GemMeshes, HuntRingMeshes } from '../world/hunt-meshes';
import { RingHunt } from '../gameplay/ring-hunt';
import { Gems } from '../gameplay/gems';
import type { MapManifest } from '../world/yangon-map';
import { e2ePoseLoader } from './pose-stub';
import { Renderer } from './renderer';
import { ScreenRouter } from './screens';
import { installTestHook } from './test-hook';
import { watchVisibility } from './visibility';

export type Mode = 'play' | 'free' | 'race' | 'trial' | 'hunt';

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Owns the loop and wires input → simulation → rendering → UI. */
export class Game {
  private readonly notices = new Notices();
  private readonly storage = new VersionedStorage(browserStorage, (n) => this.notices.add(n));
  private readonly store = new SettingsStore(this.storage);
  /** Read-only view; every change goes through `store.update` so it is validated and saved. */
  private readonly settings: Readonly<Settings> = this.store.settings;
  private readonly bestTimes = new BestTimes(this.storage);
  private readonly pip = new CameraPip();
  private readonly renderer: Renderer;
  private readonly scene = new THREE.Scene();
  private readonly chase = new ChaseCamera();
  private readonly rider = new RiderModel();
  private readonly layout: WorldLayout;
  private readonly world: BuiltWorld;
  private readonly course: Course;
  private free: FreeFlight | null = null;
  private race: RaceMode | null = null;
  /** Time Trial ghost (FR-021): this run's recording and the replay of the stored best run. */
  private ghostRecorder: GhostRecorder | null = null;
  private ghostPlayback: GhostPlayback | null = null;
  private ghostModel: GhostModel | null = null;
  private ghostTime = 0;
  private readonly collision: CollisionWorld;
  private readonly city: CityStream;
  /** The simulation is waiting for map chunks around the broom (FR-033 hold rule). */
  private holding = false;
  private hunt: RingHunt | null = null;
  private gems: Gems | null = null;
  private readonly huntRings = new HuntRingMeshes();
  private readonly gemMeshes = new GemMeshes();
  private readonly manifest: MapManifest;
  private landmark: string | null = null;
  private location: { township: string | null; street: string | null } = { township: null, street: null };
  private locationAt = 0;
  private readonly keyboard = new KeyboardProvider(window);
  private provider: InputProvider = this.keyboard;
  private readonly router: ScreenRouter;
  private readonly menu: MainMenu;
  private readonly pauseMenu: PauseMenu;
  private readonly hud = new Hud();
  private readonly countdown = new Countdown();
  private readonly speedLines = new SpeedLines();
  private readonly audio: AudioEngine;
  /** Cruise target for the current flight (speed control, FR-001); starts at the Settings preset. */
  private cruiseTarget: number = FLIGHT.cruiseSpeeds.normal;
  private readonly loop: GameLoop;
  private readonly webcam: WebcamProvider;
  private readonly control: ControlSwitch;
  private readonly wizard: CalibrationWizard;
  private readonly cameraError: CameraErrorScreen;
  private readonly trackingPause: TrackingPause;
  private readonly results: ResultsScreen;
  private readonly settingsScreen: SettingsScreen;
  private cameraCalibrated = false;
  private frameMs = 0;

  private mode: Mode | null = null;
  private paused = false;
  private warning = false;
  private prev: FlightState | null = null;
  private curr: FlightState | null = null;
  private menuTime = 0;

  constructor(canvas: HTMLCanvasElement, overlay: HTMLElement, manifest: MapManifest, cache: MapCache) {
    this.renderer = new Renderer(canvas, this.settings.quality);
    this.audio = new AudioEngine(browserAudioFactory(), this.settings);
    // Browsers allow audio only after a player action, and FR-017 asks for exactly that.
    const unlock = (): void => {
      this.audio.start();
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('pointerdown', unlock, true);
    };
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('pointerdown', unlock, true);
    this.layout = generateWorldLayout(WORLD.seed, manifest);
    this.world = buildWorld(this.layout, this.settings.quality);
    this.course = e2eCourse(this.layout.course);
    this.collision = new CollisionWorld(this.world.colliders);
    this.city = new CityStream(manifest, cache, this.collision, QUALITY[this.settings.quality].shadows);
    this.world.group.add(this.city.group, this.huntRings.group, this.gemMeshes.group);
    this.manifest = manifest;
    this.scene.background = this.world.background;
    this.scene.fog = new THREE.FogExp2(this.world.background, QUALITY[this.settings.quality].fogDensity);
    this.scene.add(this.world.group, this.rider.root);
    this.chase.setFar(QUALITY[this.settings.quality].drawDistance);
    this.chase.setDistance(this.settings.chaseDistance);
    this.chase.reducedMotion = this.settings.reducedMotion;

    overlay.append(this.speedLines.element, this.hud.element, this.pip.element, this.countdown.element);
    this.router = new ScreenRouter(overlay);
    this.menu = createMainMenu((item) => this.onMenu(item));
    this.pauseMenu = createPauseMenu({
      resume: () => this.resume(),
      restart: () => this.restart(),
      menu: () => this.toMenu(),
      previewNext: () => {
        this.store.update({ cameraPreview: nextPreviewCorner(this.settings.cameraPreview) });
        this.pauseMenu.setPreviewOption(previewCornerLabel(this.settings.cameraPreview));
      },
    });
    this.notices.bind((text) => this.menu.setNote(text));
    this.refreshMenuBest();
    this.results = createResultsScreen({ restart: () => this.restart(), menu: () => this.toMenu() });
    this.router.register(this.menu);
    this.router.register(this.pauseMenu);
    this.router.register(this.results);
    this.settingsScreen = createSettingsScreen({
      settings: () => this.settings,
      update: (patch) => this.store.update(patch),
      chooseCamera: () => this.chooseCameraFromSettings(),
      chooseKeyboard: () => {
        this.store.update({ controlMode: 'keyboard' });
        this.control.useKeyboard();
        this.settingsScreen.refresh();
      },
      devices: () => this.cameraDevices(),
      cameraNote: () =>
        this.settings.controlMode === 'camera' && !this.cameraFlight() ? 'Keyboard is used until you turn the camera on again and calibrate (Calibration).' : '',
      back: () => this.router.show('menu'),
    });
    this.router.register(this.settingsScreen);
    this.router.register(createControlsScreen(() => this.router.show('menu')));
    this.store.onChange((changed) => this.applySettings(changed));

    const loader = e2ePoseLoader() ?? (() => import('../tracking/pose-landmarker').then((m) => m.loadPoseLandmarker()));
    this.webcam = new WebcamProvider(loader, this.settings, this.keyboard);
    this.control = new ControlSwitch(this.webcam);
    this.webcam.onStatusChange((status) => this.onTrackingStatus(status));
    this.trackingPause = createTrackingPause({
      resume: () => this.resumeTracking(),
      keyboard: () => this.switchToKeyboard(),
      menu: () => this.toMenu(),
    });
    this.router.register(this.trackingPause);
    this.router.register(
      createConsentScreen({
        accept: () => {
          this.control.grantConsent();
          void this.startCalibration();
        },
        keyboard: () => this.useKeyboard(),
        menu: () => this.toMenu(),
      }),
    );
    const debug = createDebugPanel(() => ({ status: this.webcam.currentStatus, frameMs: this.frameMs, markers: markerText(this.webcam.snapshot().markers) }));
    this.wizard = createCalibrationWizard(
      {
        snapshot: () => this.webcam.snapshot(),
        setProfile: (p) => {
          this.webcam.setProfile(p);
          this.cameraCalibrated = false;
        },
        done: () => {
          this.webcam.confirm();
          this.cameraCalibrated = true;
          // Consent was given this session, so the camera preference takes effect now.
          this.store.update({ controlMode: 'camera' });
          this.toMenu();
        },
        keyboard: () => this.useKeyboard(),
        menu: () => this.toMenu(),
        resumeCamera: () => void this.startCamera(),
        deadZone: () => this.settings.deadZone,
        mirror: () => this.settings.mirrorPreview,
        setMirror: (on) => this.store.update({ mirrorPreview: on }),
        debugVisible: () => this.settings.showDebug,
        setDebugVisible: (on) => this.store.update({ showDebug: on }),
      },
      debug,
    );
    this.wizard.setVideo(this.webcam.camera.video);
    this.cameraError = createCameraErrorScreen({ keyboard: () => this.useKeyboard(), retry: () => void this.startCalibration() });
    this.router.register(this.wizard);
    this.router.register(this.cameraError);

    this.loop = new GameLoop(SIM.dt, catchUpSteps(SIM.maxCatchUpSteps), (dt) => this.tick(dt), (alpha, frameDt) => this.draw(alpha, frameDt));
    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    watchVisibility((e) => {
      if (e === 'pause') {
        this.store.flush();
        this.audio.suspend();
      }
      if (e === 'visible' && !this.paused) this.audio.resume();
      if (e === 'pause' && this.mode && !this.paused) this.pause('Paused while the page was hidden.');
      if (e === 'release-camera' && this.control.release() && this.router.active === 'calibration') this.wizard.setPhase('paused');
    });
    installTestHook(() => this.snapshot());
  }

  start(): void {
    this.toMenu();
    this.loop.start();
  }

  private onMenu(item: MenuItem): void {
    if (item === 'play') this.begin('play');
    if (item === 'free') this.begin('free');
    if (item === 'race') this.begin('race');
    if (item === 'trial') this.begin('trial');
    if (item === 'hunt') this.begin('hunt');
    if (item === 'settings') this.router.show('settings');
    if (item === 'controls') this.router.show('controls');
    if (item === 'calibration') {
      const camera = browserCapabilities(true).camera;
      if (!camera.available) {
        this.cameraError.setError(camera.error, camera.reason);
        this.router.show('camera-error');
      } else if (this.control.consented) {
        void this.startCalibration();
      } else {
        this.router.show('consent');
      }
    }
  }

  /** Camera chosen in Settings: a saved preference, which takes effect only after consent and calibration (FR-002, FR-018). */
  private chooseCameraFromSettings(): void {
    this.store.update({ controlMode: 'camera' });
    const camera = browserCapabilities(true).camera;
    if (!camera.available) {
      this.cameraError.setError(camera.error, camera.reason);
      this.router.show('camera-error');
    } else if (!this.control.consented) {
      this.router.show('consent');
    } else if (!this.webcam.calibration) {
      void this.startCalibration();
    } else {
      this.settingsScreen.refresh();
    }
  }

  /** Device names exist only after permission, so nothing is enumerated before consent this session. */
  private async cameraDevices(): Promise<{ id: string; label: string }[]> {
    if (!this.control.consented || !navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      return all.filter((d) => d.kind === 'videoinput' && d.deviceId).map((d) => ({ id: d.deviceId, label: d.label }));
    } catch {
      return [];
    }
  }

  private applySettings(changed: (keyof Settings)[]): void {
    const s = this.settings;
    if (changed.includes('quality')) {
      this.renderer.applyQuality(s.quality);
      if (this.scene.fog instanceof THREE.FogExp2) this.scene.fog.density = QUALITY[s.quality].fogDensity;
      this.chase.setFar(QUALITY[s.quality].drawDistance);
    }
    if (changed.includes('chaseDistance')) this.chase.setDistance(s.chaseDistance);
    if (changed.includes('reducedMotion')) this.chase.reducedMotion = s.reducedMotion;
    if (changed.some((k) => k === 'masterVolume' || k === 'effectsVolume' || k === 'muted')) this.audio.setLevels(s);
  }

  private async startCalibration(): Promise<void> {
    this.wizard.reset();
    this.router.show('calibration');
    await this.startCamera();
  }

  private async startCamera(): Promise<void> {
    this.wizard.setPhase('loading');
    try {
      await this.control.startCamera();
    } catch {
      // The status listener shows the camera error screen.
      return;
    }
    if (this.router.active === 'calibration' && this.webcam.currentStatus !== 'inactive') this.wizard.setPhase('ready');
  }

  private useKeyboard(): void {
    this.store.update({ controlMode: 'keyboard' });
    this.control.useKeyboard();
    this.toMenu();
  }

  private cameraFlight(): boolean {
    return this.settings.controlMode === 'camera' && this.control.consented && this.webcam.calibration !== null;
  }

  /** Bottom hint: direction and distance to the next ring (Free Flight, Race, Time Trial). */
  private ringHint(s: FlightState): string {
    if (this.hunt) {
      const ring = this.hunt.active;
      if (!ring) return 'Looking for rings…';
      const g = ringGuidance([ring], 0, s.position, s.yaw);
      const label = ring.narrow ? `Narrow gap +${ring.points}` : `Ring +${ring.points}`;
      return g ? `${label} ${bearingArrow(g.bearing)} ${Math.round(g.distance)} m` : label;
    }
    if (this.race) {
      const target = this.race.target;
      const g = target ? ringGuidance(this.race.rings, target.index, s.position, s.yaw) : null;
      return g ? `Next ring ${bearingArrow(g.bearing)} ${Math.round(g.distance)} m` : '';
    }
    if (!this.free) return '';
    const g = this.free.guidance(s.position, s.yaw);
    if (!g) return 'Route complete – fly anywhere';
    return `Next ring ${g.number}/${g.total} ${bearingArrow(g.bearing)} ${Math.round(g.distance)} m`;
  }

  private refreshMenuBest(): void {
    const best = this.bestTimes.get(this.course.id);
    this.menu.setDetail('trial', best ? `Best ${formatRaceTime(best.timeMs)}` : null);
  }

  /** Mini camera preview: shown only during camera flight with a live stream; detached otherwise (FR-026). */
  private syncPip(): void {
    const stream = this.webcam.camera.liveStream;
    const show = shouldShowPip({
      flying: this.mode !== null,
      cameraControl: this.provider === this.webcam,
      streamActive: stream !== null,
      corner: this.settings.cameraPreview,
    });
    this.pip.update(show ? stream : null, this.settings.cameraPreview, this.settings.mirrorPreview);
  }

  private onTrackingStatus(status: TrackingStatus): void {
    this.syncPip();
    if (status === 'error' && this.webcam.error) {
      // Pause first so the broom never flies on while the error is shown.
      if (this.mode) this.paused = true;
      this.cameraError.setError(this.webcam.error);
      this.router.show('camera-error');
      return;
    }
    if (!this.mode || this.provider !== this.webcam) return;
    if (status === 'lost') {
      this.paused = true;
      this.trackingPause.setResumable(false);
      if (this.router.active !== 'tracking-pause') this.router.show('tracking-pause');
    } else if (status === 'resumable') {
      this.trackingPause.setResumable(true);
      announce('Tracking is steady again. Resume is available.');
    }
  }

  /** Deliberate resume after tracking loss (Resume button, or Enter on it). */
  private resumeTracking(): void {
    this.webcam.resume();
    if (this.webcam.currentStatus !== 'tracking') return;
    this.paused = false;
    this.audio.resume();
    (document.activeElement as HTMLElement | null)?.blur();
    this.router.hide();
  }

  private switchToKeyboard(): void {
    this.store.update({ controlMode: 'keyboard' });
    this.control.useKeyboard();
    this.provider = this.keyboard;
    this.syncPip();
    this.pauseMenu.setPreviewOption(null);
    this.pauseMenu.setMessage('Switched to keyboard. Select Resume to continue.');
    this.pauseMenu.setResumeEnabled(true);
    this.router.show('pause');
  }

  private begin(mode: Mode): void {
    this.mode = mode;
    const { spawn, rings } = this.course;
    this.free = mode === 'free' ? new FreeFlight(rings) : null;
    this.race = mode === 'race' ? new RaceMode('race', rings) : mode === 'trial' ? new TimeTrial(rings) : null;
    this.setupGhost(mode === 'trial');
    this.world.rings.setNext(0);
    // Ring Hunt shows its own rings; gems count in Free Flight and Ring Hunt (FR-038).
    this.world.rings.group.visible = mode !== 'hunt';
    this.hunt = mode === 'hunt' ? new RingHunt(WORLD.seed, () => this.city.ringSpots(), this.manifest.groundY) : null;
    this.hunt?.start(spawn.position, spawn.yaw);
    this.huntRings.set(this.hunt?.active ?? null, this.hunt?.next ?? null);
    this.gems = mode === 'free' || mode === 'hunt' ? new Gems([]) : null;
    this.gemMeshes.sync([], () => false);
    const camera = this.cameraFlight();
    this.provider = camera ? this.webcam : this.keyboard;
    this.cruiseTarget = FLIGHT.cruiseSpeeds[this.settings.cruisePreset];
    // Camera flights start slow; throttle then ramps up over at least 1 s.
    const state = createFlightState({ position: spawn.position, yaw: spawn.yaw, speed: camera ? FLIGHT.minSpeed : this.cruiseSpeed(), respawnPoint: spawn });
    this.prev = state;
    this.curr = state;
    this.warning = false;
    this.chase.snap(state, (x, z) => this.collision.groundHeight(x, z));
    (document.activeElement as HTMLElement | null)?.blur();
    this.router.hide();
    this.hud.show(true);
    this.paused = false;
    this.audio.resume();
    void this.keyboard.start();
    if (camera) void this.control.startCamera().catch(() => undefined);
  }

  private pause(message = ''): void {
    if (!this.mode || this.paused) return;
    this.paused = true;
    this.race?.state.pause();
    this.hunt?.pause();
    this.audio.suspend();
    this.pauseMenu.setMessage(message);
    this.pauseMenu.setResumeEnabled(true);
    this.pauseMenu.setPreviewOption(this.provider === this.webcam ? previewCornerLabel(this.settings.cameraPreview) : null);
    this.router.show('pause');
  }

  private resume(): void {
    if (!this.mode || !this.paused) return;
    if (this.provider === this.webcam) {
      const status = this.webcam.currentStatus;
      if (status === 'lost' || status === 'resumable') {
        this.router.show('tracking-pause');
        return;
      }
      // Released while the page was hidden: restarting the camera is this deliberate action.
      if (status === 'inactive') void this.control.startCamera().catch(() => undefined);
    }
    this.paused = false;
    this.race?.state.resume();
    this.hunt?.resume();
    this.audio.resume();
    (document.activeElement as HTMLElement | null)?.blur();
    this.router.hide();
  }

  private restart(): void {
    if (this.mode) this.begin(this.mode);
  }

  private toMenu(): void {
    this.mode = null;
    this.race = null;
    this.setupGhost(false);
    this.free = null;
    this.hunt = null;
    this.gems = null;
    this.huntRings.clear();
    this.gemMeshes.sync([], () => false);
    this.world.rings.group.visible = true;
    this.paused = false;
    this.prev = this.curr = null;
    this.keyboard.stop();
    this.control.useKeyboard();
    this.syncPip();
    this.hud.show(false);
    this.router.show('menu');
  }

  private onKeyDown(e: KeyboardEvent): void {
    const speed = speedKey(e.code);
    if (speed !== 0) {
      if (this.mode && !this.paused) {
        e.preventDefault();
        this.cruiseTarget = stepCruise(this.cruiseTarget, speed);
      }
      return;
    }
    if (e.code !== 'Escape') return;
    if (!this.mode) {
      if (this.router.active === 'settings' || this.router.active === 'controls') {
        e.preventDefault();
        this.router.show('menu');
      }
      return;
    }
    e.preventDefault();
    // Only a deliberate Resume leaves the tracking-loss pause.
    if (this.router.active === 'tracking-pause' || this.router.active === 'results') return;
    if (this.paused) this.resume();
    else this.pause();
  }

  private cruiseSpeed(): number {
    return this.cruiseTarget;
  }

  private tick(dt: number): void {
    if (!this.mode || this.paused || !this.curr) {
      this.menuTime += dt;
      return;
    }
    // Hold rule (FR-033): never fly into map chunks whose colliders have not loaded; speed is unchanged.
    this.holding = !this.city.canAdvance(this.curr.position);
    if (this.holding) return;
    const control = this.provider.sample(performance.now());
    // Hold the broom while the camera and model start; nothing moves until tracking begins.
    if (control.status === 'calibrating' || control.status === 'inactive') return;
    if (this.race) {
      if (this.race.state.phase === 'finished') return;
      if (this.race instanceof TimeTrial) this.race.noteOverrides(this.settings.showDebug);
      this.race.tick(dt * 1000);
      // The broom waits at the start during the countdown.
      if (this.race.state.phase !== 'running') return;
      if (this.ghostRecorder && !this.ghostRecorder.started) this.ghostRecorder.start(this.curr);
    }
    if (this.hunt) {
      if (this.hunt.phase === 'finished') return;
      if (this.hunt.tick(dt * 1000).finished) {
        this.finishHunt();
        return;
      }
      if (this.hunt.phase !== 'running') return;
    }
    const moved = step(this.curr, control, dt, { cruiseSpeed: this.cruiseSpeed() });
    const resolved = resolveMotion(this.curr, moved, this.collision);
    const bounded = applyBounds(resolved, dt);
    if (resolved.recentHits.length > 0 && resolved.recentHits[resolved.recentHits.length - 1] === resolved.time) this.audio.collision();
    this.prev = this.curr;
    this.curr = bounded.state;
    this.ghostRecorder?.tick(dt, this.curr);
    if (this.race) this.onRaceEvents();
    if (this.hunt) this.onHuntEvents();
    if (this.gems) this.onGems();
    if (this.free?.update(this.prev.position, this.curr.position)) {
      this.world.rings.setNext(this.free.next);
      this.audio.chime();
      announce(this.free.next === null ? 'Route complete. Fly anywhere you like.' : `Ring passed. Next ring ${this.free.next + 1}.`);
    }
    this.warning = bounded.warning;
  }

  private onRaceEvents(): void {
    const { race, prev, curr } = this;
    if (!race || !prev || !curr) return;
    const e = race.update(prev.position, curr.position, respawned(prev, curr));
    if (e.respawnPoint) this.curr = withRespawnPoint(curr, e.respawnPoint);
    if (e.missed !== undefined) announce(`Missed ring ${e.missed + 1}. Turn back and fly through it.`);
    if (e.passed === undefined) return;
    this.audio.chime();
    this.world.rings.setNext(race.target?.index ?? null);
    if (e.finished) this.finishRace();
    else announce(`Ring ${e.passed + 1} of ${race.rings.length}.`);
  }

  private onHuntEvents(): void {
    const { hunt, prev, curr } = this;
    if (!hunt || !prev || !curr) return;
    const e = hunt.update(prev.position, curr.position);
    if (e.passed || e.replaced) this.huntRings.set(hunt.active, hunt.next);
    if (e.passed) {
      this.audio.chime();
      announce(e.passed.narrow ? `Narrow gap! Plus ${e.passed.points}. Score ${hunt.score}.` : `Ring plus ${e.passed.points}. Score ${hunt.score}.`);
    }
  }

  private onGems(): void {
    const { gems, prev, curr } = this;
    if (!gems || !prev || !curr) return;
    gems.setAvailable(this.city.gems());
    for (const gem of gems.update(prev.position, curr.position)) {
      this.gemMeshes.collect(gem);
      this.audio.sparkle();
      this.hunt?.addGem();
      announce(`Secret gem found! ${gems.collected} of ${this.manifest.gemCount}.`);
    }
  }

  private finishHunt(): void {
    const hunt = this.hunt;
    if (!hunt) return;
    this.paused = true;
    this.control.useKeyboard();
    this.keyboard.stop();
    this.syncPip();
    this.huntRings.clear();
    this.results.setResults({
      title: 'Ring Hunt complete',
      timeMs: 0,
      headline: `Score ${hunt.score}`,
      notes: [`Rings ${hunt.ringsPassed} (narrow gaps ${hunt.narrowPassed})`, `Gems ${hunt.gems}`],
    });
    this.router.show('results');
  }

  private finishRace(): void {
    const race = this.race;
    if (!race) return;
    this.paused = true;
    this.control.useKeyboard();
    this.keyboard.stop();
    this.syncPip();
    const notes = [`All ${race.rings.length} rings passed in order.`];
    if (race instanceof TimeTrial) {
      const isBest = this.bestTimes.record(this.course.id, race.state, new Date(), this.ghostRecorder?.path());
      const best = this.bestTimes.get(this.course.id);
      if (!race.state.valid) notes.push('Not saved as a best time: the debug panel was on during this run.');
      if (isBest) notes.push('New personal best!');
      else if (best) notes.push(`Personal best ${formatRaceTime(best.timeMs)}`);
      this.refreshMenuBest();
    }
    this.results.setResults({ title: race instanceof TimeTrial ? 'Time trial complete' : 'Race complete', timeMs: race.state.elapsedMs, notes });
    this.router.show('results');
  }

  private draw(alpha: number, frameDt: number): void {
    this.frameMs = frameDt * 1000;
    const countdownMs = this.race ? this.race.state.countdownRemainingMs : this.hunt?.phase === 'countdown' ? this.hunt.countdownMs : null;
    this.countdown.update(!this.paused ? countdownMs : null, performance.now());
    if (this.gems) this.gemMeshes.sync(this.city.gems(), (id) => this.gems?.isCollected(id) ?? false);
    this.gemMeshes.update(this.paused ? 0 : frameDt, performance.now() / 1000);
    this.syncPip();
    this.drawGhost(alpha, frameDt);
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
      this.speedLines.set(this.paused ? 0 : speedLineIntensity(curr.speed, this.settings.reducedMotion));
      this.audio.setSpeed(this.paused ? 0 : curr.speed);
      this.hud.update({ speed: curr.speed, altitude: curr.position.y - Math.max(0, this.collision.groundHeight(curr.position.x, curr.position.z)), yaw: curr.yaw });
      const camera = this.provider === this.webcam;
      const status = this.webcam.currentStatus;
      const stale = camera && status === 'stale';
      const missed = this.race?.state.missedRing === true;
      this.hud.setWarning(
        this.holding
          ? 'Loading map…'
          : stale
            ? 'Tracking weak – slowing down'
            : missed
              ? 'Missed ring – turn back'
              : this.warning
                ? 'Edge of the world – turning back'
                : '',
      );
      const near = this.city.landmarkNear(curr.position, 250)?.name ?? null;
      if (near !== this.landmark) {
        this.landmark = near;
        if (near) announce(near);
      }
      const lines = this.paused ? ['Paused'] : [];
      lines.push(`Cruise ${Math.round(this.cruiseTarget * 3.6)} km/h`);
      if (this.hunt) lines.push(`Score ${this.hunt.score}`, `Time left ${formatRaceTime(this.hunt.remainingMs).slice(0, -2)}`);
      if (this.gems) lines.push(`Gems ${this.gems.collected}/${this.manifest.gemCount}`);
      if (this.landmark) lines.push(this.landmark);
      // Township and nearest street (FR-046), looked up a few times a second.
      if (performance.now() - this.locationAt > 250) {
        this.locationAt = performance.now();
        this.location = this.city.location(curr.position);
      }
      if (this.location.street) lines.push(this.location.street);
      if (this.location.township) lines.push(`${this.location.township} Township`);
      if (this.race) {
        const r = this.race.state;
        lines.push(`Time ${formatRaceTime(r.elapsedMs)}`, `Ring ${Math.min(r.nextRing + 1, r.ringCount)}/${r.ringCount}`);
      }
      if (camera) lines.push(`Camera ${status === 'calibrating' ? 'starting…' : status} · ${Math.round(this.webcam.snapshot().confidence * 100)}%`);
      this.hud.setStatus(lines);
      this.hud.setHint(this.ringHint(curr));
    } else {
      // Slow orbit behind the menu.
      this.rider.root.visible = false;
      this.speedLines.set(0);
      this.audio.setSpeed(0);
      const t = this.menuTime * 0.05;
      const cam = this.chase.camera;
      // From People's Park towards Shwedagon, gently swaying: the view the flight starts with (FR-041).
      const { position: p, yaw } = this.course.spawn;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const side = Math.sin(t * 2) * 40;
      cam.position.set(p.x - fx * 80 - fz * side, p.y + 30, p.z - fz * 80 + fx * side);
      cam.lookAt(p.x + fx * 450, 55, p.z + fz * 450);
    }
    const here = this.mode && this.curr ? this.curr : null;
    // Chunks around the broom first, then ahead along its heading (FR-033); before a flight, around the
    // People's Park start and along its heading towards Shwedagon (FR-041).
    const start = this.course.spawn;
    this.city.update(
      here ? here.position : start.position,
      { x: -Math.sin(here ? here.yaw : start.yaw), z: -Math.cos(here ? here.yaw : start.yaw) },
      performance.now() / 1000,
    );
    this.renderer.render(this.scene, this.chase.camera);
  }

  /** Time Trial only: record every run, and replay the stored best run's ghost when there is one. */
  private setupGhost(trial: boolean): void {
    this.ghostRecorder = trial ? new GhostRecorder() : null;
    const path = trial ? this.bestTimes.get(this.course.id)?.ghost : undefined;
    this.ghostPlayback = path ? new GhostPlayback(path) : null;
    this.ghostTime = 0;
    if (this.ghostPlayback && !this.ghostModel) {
      this.ghostModel = new GhostModel();
      this.scene.add(this.ghostModel.root);
    } else if (!this.ghostPlayback && this.ghostModel) {
      this.ghostModel.dispose();
      this.ghostModel = null;
    }
    if (this.ghostModel) this.ghostModel.root.visible = false;
  }

  /** The ghost follows the race timer, so paused time is excluded; drawn at the same moment as the interpolated rider. */
  private drawGhost(alpha: number, frameDt: number): void {
    const { ghostModel: model, ghostPlayback: play, race } = this;
    if (!model || !play || !race) return;
    const moving = race.state.phase === 'running' && !this.paused;
    this.ghostTime = Math.max(0, race.state.elapsedMs / 1000 - (moving ? (1 - alpha) * SIM.dt : 0));
    model.root.visible = true;
    model.pose(play.at(this.ghostTime), moving ? frameDt : 0);
  }

  private targetRing(): { center: Vec3; normal: Vec3 } | null {
    const ring = this.hunt ? this.hunt.active : this.race ? this.race.target : this.free?.next != null ? this.course.rings[this.free.next] : null;
    return ring ? { center: ring.center, normal: ring.normal } : null;
  }

  private snapshot(): unknown {
    const c = this.curr;
    return {
      screen: this.router.active,
      mode: this.mode,
      paused: this.paused,
      simTime: c?.time ?? 0,
      render: { ...this.renderer.three.info.render, geometries: this.renderer.three.info.memory.geometries, textures: this.renderer.three.info.memory.textures, frameMs: this.frameMs },
      timerMs: this.race ? this.race.state.elapsedMs : null,
      map: { ready: this.city.readyCount, holding: this.holding, landmark: this.landmark, version: this.manifest.version, township: this.location.township, street: this.location.street },
      hunt: this.hunt
        ? {
            phase: this.hunt.phase,
            score: this.hunt.score,
            ringsPassed: this.hunt.ringsPassed,
            narrowPassed: this.hunt.narrowPassed,
            gems: this.hunt.gems,
            remainingMs: this.hunt.remainingMs,
            active: this.hunt.active ? { center: this.hunt.active.center, normal: this.hunt.active.normal, radius: this.hunt.active.radius, narrow: this.hunt.active.narrow } : null,
          }
        : null,
      gems: this.gems ? { collected: this.gems.collected, total: this.manifest.gemCount, visible: this.gemMeshes.visibleCount } : null,
      world: {
        seed: this.layout.seed,
        ringCount: this.course.rings.length,
        courseId: this.course.id,
        nextRing: this.race ? this.race.target?.index ?? null : this.free?.next ?? null,
        target: this.targetRing(),
      },
      race: this.race
        ? {
            phase: this.race.state.phase,
            nextRing: this.race.state.nextRing,
            missedRing: this.race.state.missedRing,
            elapsedMs: this.race.state.elapsedMs,
            valid: this.race.state.valid,
            countdownMs: this.race.state.countdownRemainingMs,
          }
        : null,
      camera: {
        status: this.webcam.currentStatus,
        consented: this.control.consented,
        calibrated: this.cameraCalibrated,
        mirror: this.settings.mirrorPreview,
      },
      warning: this.warning,
      view: {
        quality: this.renderer.qualityLevel,
        fov: c ? fovFor(c.speed, this.settings.reducedMotion) : this.chase.camera.fov,
        chaseDistance: this.chase.distance,
        reducedMotion: this.settings.reducedMotion,
        speedLines: this.speedLines.intensity,
      },
      controlMode: this.settings.controlMode,
      cruiseTarget: this.cruiseTarget,
      audio: this.audio.snapshot(),
      flight: c ? { position: c.position, yaw: c.yaw, pitch: c.pitch, speed: c.speed } : null,
      ghost: this.ghostPlayback && this.ghostModel ? { visible: this.ghostModel.root.visible, t: this.ghostTime } : null,
    };
  }
}

/** Debug panel line for the optional prop markers (FR-012). */
function markerText(m: TrackingSnapshot['markers']): string {
  if (!m) return 'off (choose marker colours in Settings)';
  const seen = m.a && m.b ? 'both seen' : m.a || m.b ? 'one seen' : 'none seen';
  return `${seen} · confidence ${m.confidence.toFixed(2)} · pitch from ${m.used ? 'markers' : 'wrists'}`;
}
