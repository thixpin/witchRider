import { expect, type Page } from '@playwright/test';
import { autopilotKeys } from './autopilot';

export interface FlightSnapshot {
  position: { x: number; y: number; z: number };
  yaw: number;
  pitch: number;
  speed: number;
}

export interface CameraSnapshot {
  status: string;
  consented: boolean;
  calibrated: boolean;
  mirror: boolean;
}

export interface GameSnapshot {
  screen: string | null;
  camera: CameraSnapshot;
  mode: string | null;
  paused: boolean;
  simTime: number;
  /** three.js renderer counters for the last frame (test hook only). */
  render: { calls: number; triangles: number; geometries: number; textures: number; frameMs: number };
  warning: boolean;
  flight: FlightSnapshot | null;
  /** Elapsed race/trial time; null in modes without a timer. */
  timerMs: number | null;
  world: {
    seed: number;
    ringCount: number;
    nextRing: number | null;
    courseId: string;
    target: { center: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number } } | null;
  } | null;
  /** What the current settings do right now (FR-007, FR-015, FR-017). */
  view: { quality: string; fov: number; chaseDistance: number; reducedMotion: boolean; speedLines: number };
  audio: { started: boolean; master: number; effects: number; muted: boolean };
  controlMode: string;
  /** Cruise target of the current flight in m/s (speed control). */
  cruiseTarget: number;
  /** Map streaming (FR-033). */
  map: { ready: number; holding: boolean; landmark: string | null; version: string; township: string | null; street: string | null };
  /** Ring Hunt run; null in other modes (FR-036). */
  hunt: {
    phase: string;
    score: number;
    ringsPassed: number;
    narrowPassed: number;
    gems: number;
    remainingMs: number;
    active: { center: { x: number; y: number; z: number }; normal: { x: number; y: number; z: number }; radius: number; narrow: boolean } | null;
  } | null;
  /** Secret gems in Free Flight and Ring Hunt (FR-038). */
  gems: { collected: number; total: number; visible: number } | null;
  /** Time Trial ghost of the stored best run (FR-021); null when none is shown. `t` is its replay time in s. */
  ghost: { visible: boolean; t: number } | null;
  /** Race or Time Trial run; null in other modes. */
  race: { phase: string; nextRing: number; missedRing: boolean; elapsedMs: number; valid: boolean; countdownMs: number } | null;
}

export async function state(page: Page): Promise<GameSnapshot> {
  return page.evaluate(() => (window as unknown as { __witchrider: { state(): GameSnapshot } }).__witchrider.state());
}

/** `query` adds e2e options, e.g. `rings=3` for the short test course. */
/**
 * Starts the page at low quality. Camera tracking judges staleness by wall-clock frame age, and the e2e
 * browser's software renderer draws the full city at only a few frames per second; low quality keeps frames
 * fast enough for the tracking timings under test. Call before `openGame`.
 */
export async function lowQuality(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (!localStorage.getItem('witchrider:settings')) localStorage.setItem('witchrider:settings', JSON.stringify({ version: 1, data: { quality: 'low' } }));
  });
}

export async function openGame(page: Page, query = ''): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?test=1${query ? `&${query}` : ''}`);
  await expect(page.getByRole('heading', { name: 'WitchRider' })).toBeVisible();
  (page as unknown as { __errors: string[] }).__errors = errors;
}

export function pageErrors(page: Page): string[] {
  return (page as unknown as { __errors?: string[] }).__errors ?? [];
}

/** Holds a key for `seconds` of simulation time, so slow software rendering cannot shorten the input. */
export async function holdSim(page: Page, key: string, seconds: number): Promise<void> {
  const start = (await state(page)).simTime;
  await page.keyboard.down(key);
  await expect.poll(async () => (await state(page)).simTime - start, { timeout: 30_000, intervals: [50] }).toBeGreaterThanOrEqual(seconds);
  await page.keyboard.up(key);
}

export async function hold(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}

/**
 * Flies the current race or Ring Hunt with the test autopilot: an in-page loop sends keydown/keyup events every frame
 * (no round trip through the test runner, so steering keeps up on slow machines). Stops at the finish.
 */
export async function startAutopilot(page: Page): Promise<void> {
  await page.evaluate((src) => {
    type Keys = Record<string, boolean>;
    // Test-only: rebuilds the autopilot from its source inside the page (e2e pages have no CSP).
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call
    const decide = new Function(`return (${src})`)() as (flight: unknown, target: unknown) => Keys;
    const hook = (window as unknown as { __witchrider: { state(): GameSnapshot } }).__witchrider;
    const held: Keys = {};
    const send = (code: string, down: boolean): void => {
      held[code] = down;
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
    };
    const tick = (): void => {
      const s = hook.state();
      const run = s.race ?? s.hunt;
      if (!run || run.phase === 'finished') {
        for (const code of Object.keys(held)) if (held[code]) send(code, false);
        return;
      }
      if (run.phase === 'running' && !s.paused && s.flight && s.world?.target) {
        const keys = decide(s.flight, s.world.target);
        for (const code of Object.keys(keys)) if (keys[code] !== (held[code] ?? false)) send(code, keys[code]!);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, autopilotKeys.toString());
}

/** The `data` of the stored settings, or null when nothing is stored. */
export async function storedSettings(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('witchrider:settings');
    return raw ? (JSON.parse(raw) as { data: Record<string, unknown> }).data : null;
  });
}
