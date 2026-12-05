import { expect, type Page } from '@playwright/test';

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
  warning: boolean;
  flight: FlightSnapshot | null;
  /** Elapsed race/trial time; null in modes without a timer. */
  timerMs: number | null;
  world: { seed: number; ringCount: number; nextRing: number | null } | null;
}

export async function state(page: Page): Promise<GameSnapshot> {
  return page.evaluate(() => (window as unknown as { __witchrider: { state(): GameSnapshot } }).__witchrider.state());
}

export async function openGame(page: Page): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?test=1');
  await expect(page.getByRole('heading', { name: 'WitchRider' })).toBeVisible();
  (page as unknown as { __errors: string[] }).__errors = errors;
}

export function pageErrors(page: Page): string[] {
  return (page as unknown as { __errors?: string[] }).__errors ?? [];
}

export async function hold(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}
