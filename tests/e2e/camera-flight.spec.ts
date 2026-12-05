import { expect, test } from '@playwright/test';
import { pose } from '../fixtures/poses';
import { calibrateCamera, instrumentCamera, setPose } from '../support/camera';
import { pageErrors, state } from '../support/game';

test('camera flight: lean steers, stale slows, loss pauses, deliberate resume ramps up', async ({ page }) => {
  await instrumentCamera(page);
  await page.goto('/?test=1&pose=stub');
  await calibrateCamera(page);

  await setPose(page, pose());
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).camera.status).toBe('tracking');
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(0.5);

  // Leaning right turns right (yaw decreases).
  const yaw0 = (await state(page)).flight!.yaw;
  await setPose(page, pose({ leanDeg: 10 }));
  await expect.poll(async () => (await state(page)).flight!.yaw, { timeout: 5000 }).toBeLessThan(yaw0 - 0.2);
  await setPose(page, pose());
  await page.waitForTimeout(1500);
  const cruise = (await state(page)).flight!.speed;

  // Nobody in frame: stale first (slowing), then lost (paused).
  await setPose(page, null);
  await expect.poll(async () => (await state(page)).camera.status, { intervals: [20] }).toBe('stale');
  await expect(page.getByText(/tracking weak/i)).toBeVisible();
  await expect.poll(async () => (await state(page)).camera.status, { intervals: [20] }).toBe('lost');
  const atLoss = await state(page);
  expect(atLoss.paused).toBe(true);
  expect(atLoss.flight!.speed).toBeLessThan(cruise);
  await expect(page.getByRole('heading', { name: 'Tracking lost' })).toBeVisible();
  const resume = page.getByRole('button', { name: 'Resume' });
  await expect(resume).toBeDisabled();

  // Esc does not bypass the deliberate resume.
  await page.keyboard.press('Escape');
  expect((await state(page)).paused).toBe(true);

  // Reliable again: Resume becomes available but the simulation stays paused.
  await setPose(page, pose());
  await expect.poll(async () => (await state(page)).camera.status).toBe('resumable');
  await expect(resume).toBeEnabled();
  const pausedTime = (await state(page)).simTime;
  await page.waitForTimeout(500);
  expect((await state(page)).simTime).toBe(pausedTime);

  await resume.click();
  await expect.poll(async () => (await state(page)).camera.status).toBe('tracking');
  expect((await state(page)).paused).toBe(false);
  const startSpeed = (await state(page)).flight!.speed;
  expect(startSpeed).toBeLessThanOrEqual(atLoss.flight!.speed + 0.5);
  await page.waitForTimeout(300);
  expect((await state(page)).flight!.speed).toBeLessThan(cruise * 0.8);
  await expect.poll(async () => (await state(page)).flight!.speed, { timeout: 6000 }).toBeGreaterThan(cruise * 0.9);

  expect(pageErrors(page)).toEqual([]);
});
