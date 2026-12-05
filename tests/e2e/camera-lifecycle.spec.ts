import { expect, test, type Page } from '@playwright/test';
import { NEUTRAL } from '../fixtures/poses';
import { gumCalls, instrumentCamera, liveTracks, setHidden, setPose } from '../support/camera';

async function cameraOn(page: Page) {
  await instrumentCamera(page);
  await page.goto('/?test=1&pose=stub');
  await setPose(page, NEUTRAL);
  await page.getByRole('button', { name: 'Calibration' }).click();
  await page.getByRole('button', { name: 'Turn on camera' }).click();
  await expect.poll(() => liveTracks(page)).toBe(1);
}

/** Within 1 s every track must have ended (SC-006). */
async function expectCameraOffWithin1s(page: Page) {
  await expect.poll(() => liveTracks(page), { timeout: 1000, intervals: [50] }).toBe(0);
}

test('camera turns off within 1 s of leaving to the menu', async ({ page }) => {
  await cameraOn(page);
  await page.getByRole('button', { name: 'Menu' }).click();
  await expectCameraOffWithin1s(page);
});

test('camera turns off within 1 s of switching to keyboard', async ({ page }) => {
  await cameraOn(page);
  await page.getByRole('button', { name: 'Use keyboard instead' }).click();
  await expectCameraOffWithin1s(page);
});

test('camera turns off when the page is hidden and restarts only on deliberate resume', async ({ page }) => {
  await cameraOn(page);
  const callsBefore = await gumCalls(page);

  await setHidden(page, true);
  await expectCameraOffWithin1s(page);

  await setHidden(page, false);
  await page.waitForTimeout(500);
  expect(await liveTracks(page)).toBe(0);
  expect(await gumCalls(page)).toBe(callsBefore);

  await page.getByRole('button', { name: 'Resume camera' }).click();
  await expect.poll(() => liveTracks(page)).toBe(1);
  expect(await gumCalls(page)).toBe(callsBefore + 1);
});
