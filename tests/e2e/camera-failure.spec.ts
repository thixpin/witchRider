import { expect, test } from '@playwright/test';
import { instrumentCamera, liveTracks, unplugCamera } from '../support/camera';
import { pageErrors, state } from '../support/game';

async function openCalibration(page: import('@playwright/test').Page, query: string) {
  await page.goto(`/?test=1&${query}`);
  await page.getByRole('button', { name: 'Calibration' }).click();
  await page.getByRole('button', { name: 'Turn on camera' }).click();
}

async function expectKeyboardFallback(page: import('@playwright/test').Page, message: RegExp) {
  await expect(page.getByRole('heading', { name: 'Camera unavailable' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Camera unavailable' }).getByText(message)).toBeVisible();
  await page.getByRole('button', { name: 'Use keyboard' }).click();
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).mode).toBe('play');
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(0.2);
}

test('permission denied offers keyboard play', async ({ page }) => {
  await instrumentCamera(page, 'NotAllowedError');
  await openCalibration(page, 'pose=stub');
  await expectKeyboardFallback(page, /permission/i);
  expect(pageErrors(page)).toEqual([]);
});

test('no camera offers keyboard play', async ({ page }) => {
  await instrumentCamera(page, 'NotFoundError');
  await openCalibration(page, 'pose=stub');
  await expectKeyboardFallback(page, /no camera/i);
});

test('model load failure offers keyboard play and releases the camera', async ({ page }) => {
  await instrumentCamera(page);
  await openCalibration(page, 'pose=fail');
  await expectKeyboardFallback(page, /tracking model/i);
  expect(await liveTracks(page)).toBe(0);
});

test('camera unplugged during setup goes straight to error and offers keyboard play', async ({ page }) => {
  await instrumentCamera(page);
  await openCalibration(page, 'pose=stub');
  await expect(page.getByRole('heading', { name: 'Calibration' })).toBeVisible();
  await expect.poll(() => liveTracks(page)).toBe(1);
  await unplugCamera(page);
  await expect.poll(async () => (await state(page)).camera.status).toBe('error');
  await expectKeyboardFallback(page, /disconnected/i);
});

test('keyboard play is available while the tracking model is still loading', async ({ page }) => {
  await instrumentCamera(page);
  await openCalibration(page, 'pose=slow');
  await expect(page.getByText(/Loading the tracking model/i)).toBeVisible();
  await page.getByRole('button', { name: 'Use keyboard instead' }).click();
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(0.2);
  expect(await liveTracks(page)).toBe(0);
});
