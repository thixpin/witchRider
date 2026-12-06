import { expect, test } from '@playwright/test';
import { FLIGHT } from '../../src/config/tuning';
import { pose } from '../fixtures/poses';
import { calibrateCamera, instrumentCamera, setPose } from '../support/camera';
import { lowQuality, pageErrors, state } from '../support/game';

test('camera flight: lean steers, stale slows, loss pauses, deliberate resume ramps up', async ({ page }) => {
  test.setTimeout(90_000);
  await instrumentCamera(page);
  await lowQuality(page);
  await page.goto('/?test=1&pose=stub');
  await calibrateCamera(page);

  await setPose(page, pose());
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).camera.status).toBe('tracking');
  await expect.poll(async () => (await state(page)).simTime, { timeout: 30_000 }).toBeGreaterThan(0.5);

  // Leaning right turns right (yaw decreases).
  const yaw0 = (await state(page)).flight!.yaw;
  await setPose(page, pose({ leanDeg: 10 }));
  await expect.poll(async () => (await state(page)).flight!.yaw, { timeout: 5000 }).toBeLessThan(yaw0 - 0.2);
  await setPose(page, pose());
  // Camera flights start slow; wait until the broom is really at cruise speed (slow CI runners take longer).
  const cruiseTarget = FLIGHT.cruiseSpeeds.normal;
  await expect.poll(async () => (await state(page)).flight!.speed, { timeout: 30_000 }).toBeGreaterThan(cruiseTarget * 0.95);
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
  const resumed = await state(page);
  const startSpeed = resumed.flight!.speed;
  expect(startSpeed).toBeLessThanOrEqual(atLoss.flight!.speed + 0.5);
  // No surprise acceleration: after Resume the throttle ramps up from zero over at least 1 s (exact ramp in
  // loss-no-acceleration.test.ts), and speed never rises faster than normal acceleration or above cruise.
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(150);
    const s = await state(page);
    const allowed = Math.min(cruise, startSpeed + FLIGHT.acceleration * (s.simTime - resumed.simTime));
    expect(s.flight!.speed).toBeLessThanOrEqual(Math.max(startSpeed, allowed) + 0.5);
  }
  await expect.poll(async () => (await state(page)).flight!.speed, { timeout: 30_000 }).toBeGreaterThan(cruise * 0.9);

  expect(pageErrors(page)).toEqual([]);
});
