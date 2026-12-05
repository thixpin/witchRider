import { expect, test, type Page } from '@playwright/test';
import { FLIGHT } from '../../src/config/tuning';
import { gumCalls, instrumentCamera, liveTracks } from '../support/camera';
import { holdSim, lowQuality, openGame, pageErrors, state, storedSettings } from '../support/game';

const settingsScreen = (page: Page) => page.getByRole('region', { name: 'Settings' });
const group = (page: Page, name: string) => settingsScreen(page).getByRole('radiogroup', { name });

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(settingsScreen(page)).toBeVisible();
}

test('each preference survives reload and takes effect', async ({ page }) => {
  await openGame(page);
  await openSettings(page);
  const s = settingsScreen(page);
  await group(page, 'Graphics quality').getByRole('radio', { name: 'Low' }).check();
  await group(page, 'Camera preview corner').getByRole('radio', { name: 'Top left' }).check();
  await group(page, 'Cruise speed').getByRole('radio', { name: 'Fast' }).check();
  await group(page, 'Chase camera distance').getByRole('radio', { name: 'Far' }).check();
  await s.getByRole('checkbox', { name: 'Mirror camera preview' }).uncheck();
  await s.getByRole('checkbox', { name: 'Reduced motion' }).check();
  await s.getByRole('checkbox', { name: 'Show debug panel' }).check();
  await s.getByRole('checkbox', { name: 'Mute' }).check();
  await s.getByRole('slider', { name: 'Sensitivity' }).fill('1.5');
  await s.getByRole('slider', { name: 'Dead zone' }).fill('0.12');
  await s.getByRole('slider', { name: 'Smoothing' }).fill('0.3');
  await s.getByRole('slider', { name: 'Master volume' }).fill('0.5');
  await s.getByRole('slider', { name: 'Effects volume' }).fill('0.4');

  const expected = {
    quality: 'low',
    cameraPreview: 'top-left',
    cruisePreset: 'fast',
    chaseDistance: 'far',
    mirrorPreview: false,
    reducedMotion: true,
    showDebug: true,
    muted: true,
    sensitivity: 1.5,
    deadZone: 0.12,
    smoothing: 0.3,
    masterVolume: 0.5,
    effectsVolume: 0.4,
  };
  // Written once, debounced, after the last change.
  await expect.poll(() => storedSettings(page)).toMatchObject(expected);
  const live = await state(page);
  expect(live.view).toMatchObject({ quality: 'low', chaseDistance: 13, reducedMotion: true });
  expect(live.audio).toMatchObject({ master: 0.5, effects: 0.4, muted: true });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'WitchRider' })).toBeVisible();
  await openSettings(page);
  await expect(group(page, 'Graphics quality').getByRole('radio', { name: 'Low' })).toBeChecked();
  await expect(group(page, 'Camera preview corner').getByRole('radio', { name: 'Top left' })).toBeChecked();
  await expect(group(page, 'Cruise speed').getByRole('radio', { name: 'Fast' })).toBeChecked();
  await expect(group(page, 'Chase camera distance').getByRole('radio', { name: 'Far' })).toBeChecked();
  await expect(s.getByRole('checkbox', { name: 'Mirror camera preview' })).not.toBeChecked();
  await expect(s.getByRole('checkbox', { name: 'Reduced motion' })).toBeChecked();
  await expect(s.getByRole('checkbox', { name: 'Mute' })).toBeChecked();
  await expect(s.getByRole('slider', { name: 'Sensitivity' })).toHaveValue('1.5');
  await expect(s.getByRole('slider', { name: 'Master volume' })).toHaveValue('0.5');
  expect(await storedSettings(page)).toMatchObject(expected);
  expect((await state(page)).view).toMatchObject({ quality: 'low', chaseDistance: 13, reducedMotion: true });

  // In flight: Fast cruise speed, and reduced motion keeps the boost FOV change within 5° with no speed lines.
  await s.getByRole('button', { name: 'Back' }).click();
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).flight?.speed ?? 0, { timeout: 30_000 }).toBeGreaterThan(FLIGHT.cruiseSpeeds.normal + 5);
  await page.keyboard.down('ShiftLeft');
  await expect.poll(async () => (await state(page)).flight?.speed ?? 0, { timeout: 30_000 }).toBeGreaterThan(FLIGHT.cruiseSpeeds.fast + 5);
  const boosted = await state(page);
  await page.keyboard.up('ShiftLeft');
  expect(boosted.view.fov).toBeLessThanOrEqual(70 + 5);
  expect(boosted.view.speedLines).toBe(0);

  expect(pageErrors(page)).toEqual([]);
});

test('camera in Settings needs consent first; after reload the saved camera mode keeps keyboard active and opens no camera', async ({ page }) => {
  await instrumentCamera(page);
  await lowQuality(page);
  await openGame(page, 'pose=stub');
  await openSettings(page);
  await group(page, 'Control mode').getByRole('radio', { name: 'Camera' }).check();
  await expect(page.getByRole('heading', { name: 'Camera control' })).toBeVisible();
  expect(await gumCalls(page)).toBe(0);
  await page.getByRole('button', { name: 'Turn on camera' }).click();
  await expect.poll(() => liveTracks(page)).toBe(1);
  await expect.poll(async () => (await storedSettings(page))?.controlMode).toBe('camera');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'WitchRider' })).toBeVisible();
  const reloaded = await state(page);
  expect(reloaded.controlMode).toBe('camera');
  expect(reloaded.camera).toMatchObject({ consented: false, status: 'inactive' });
  await openSettings(page);
  await expect(group(page, 'Control mode').getByRole('radio', { name: 'Camera' })).toBeChecked();
  await expect(settingsScreen(page)).toContainText('Keyboard is used until you turn the camera on again');
  await settingsScreen(page).getByRole('button', { name: 'Back' }).click();

  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(0.2);
  const before = (await state(page)).flight!;
  await holdSim(page, 'KeyA', 0.7);
  expect((await state(page)).flight!.yaw).toBeGreaterThan(before.yaw + 0.1);
  expect(await gumCalls(page)).toBe(0);
  expect((await state(page)).camera.status).toBe('inactive');
  expect(pageErrors(page)).toEqual([]);
});

test('disabled storage: a session-only notice, and settings still work for this session', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage is disabled', 'SecurityError');
      },
    });
  });
  await openGame(page);
  await expect(page.getByText('Settings and best times cannot be saved in this browser; they last until you close the page.')).toBeVisible();
  await openSettings(page);
  await group(page, 'Chase camera distance').getByRole('radio', { name: 'Near' }).check();
  await expect.poll(async () => (await state(page)).view.chaseDistance).toBe(6);
  expect(pageErrors(page)).toEqual([]);
});
