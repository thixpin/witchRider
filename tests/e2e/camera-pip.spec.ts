import { expect, test, type Page } from '@playwright/test';
import { pose } from '../fixtures/poses';
import { calibrateCamera, instrumentCamera, liveTracks, setPose, unplugCamera } from '../support/camera';
import { lowQuality, pageErrors, state } from '../support/game';

const pip = (page: Page) => page.getByRole('figure', { name: 'Flight camera preview' });
const pipStreamAttached = (page: Page) =>
  page.evaluate(() => document.querySelector<HTMLVideoElement>('[data-pip] video')?.srcObject != null);

async function cameraFlight(page: Page) {
  await calibrateCamera(page);
  await setPose(page, pose());
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).camera.status).toBe('tracking');
}

async function expectCorner(page: Page, corner: string) {
  await expect(pip(page)).toBeVisible();
  await expect(pip(page)).toHaveAttribute('data-corner', corner);
  const box = (await pip(page).boundingBox())!;
  const vp = page.viewportSize()!;
  const [v, h] = corner.split('-');
  expect(v === 'top' ? box.y < vp.height / 2 : box.y + box.height > vp.height / 2).toBe(true);
  expect(h === 'left' ? box.x < vp.width / 2 : box.x + box.width > vp.width / 2).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await instrumentCamera(page);
  await lowQuality(page);
  await page.goto('/?test=1&pose=stub');
});

test('preview in the default corner, follows mirror, corner choice persists, off hides it', async ({ page }) => {
  await cameraFlight(page);
  await expectCorner(page, 'bottom-right');
  const mirrored = (await state(page)).camera.mirror;
  await expect(pip(page)).toHaveAttribute('data-mirrored', String(mirrored));
  expect(await pipStreamAttached(page)).toBe(true);

  await page.keyboard.press('Escape');
  const select = page.getByRole('button', { name: /^Camera preview:/ });
  await expect(select).toHaveText('Camera preview: Bottom right');
  await select.click();
  await select.click();
  await expect(select).toHaveText('Camera preview: Top left');
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expectCorner(page, 'top-left');

  // Settings are written after a short debounce.
  await expect
    .poll(() => page.evaluate(() => (JSON.parse(localStorage.getItem('witchrider:settings') ?? 'null') as { data: { cameraPreview: string } } | null)?.data.cameraPreview))
    .toBe('top-left');

  await page.keyboard.press('Escape');
  await select.click();
  await select.click();
  await expect(select).toHaveText('Camera preview: Off');
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(pip(page)).toBeHidden();
  expect(await pipStreamAttached(page)).toBe(false);

  // Survives a reload (consent and calibration do not; they are memory only).
  await page.reload();
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem('witchrider:settings') ?? 'null') as { data: { cameraPreview: string } } | null);
  expect(after?.data.cameraPreview).toBe('off');
  expect(pageErrors(page)).toEqual([]);
});

test('preview is removed when the flight ends', async ({ page }) => {
  await cameraFlight(page);
  await expect(pip(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(pip(page)).toBeHidden();
  expect(await pipStreamAttached(page)).toBe(false);
  await expect.poll(() => liveTracks(page)).toBe(0);
});

test('preview is removed at once when the camera is unplugged, and never shown for keyboard flight', async ({ page }) => {
  await cameraFlight(page);
  await expect(pip(page)).toBeVisible();
  await unplugCamera(page);
  await expect(pip(page)).toBeHidden({ timeout: 200 });
  expect(await pipStreamAttached(page)).toBe(false);

  await page.getByRole('button', { name: 'Use keyboard' }).click();
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(0.3);
  await expect(pip(page)).toBeHidden();
});
