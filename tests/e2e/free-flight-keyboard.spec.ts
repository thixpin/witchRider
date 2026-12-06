import { expect, test } from '@playwright/test';
import { holdSim, openGame, pageErrors, state } from '../support/game';

test('Free Flight: keyboard only, guided rings, no timer, Esc pauses and Enter resumes', async ({ page }) => {
  await openGame(page);
  await page.getByRole('button', { name: 'Free Flight' }).click();
  await expect.poll(async () => (await state(page)).mode).toBe('free');
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(0.3);

  // Seeded world, rings shown as an optional guided route; no timer anywhere.
  const s = await state(page);
  expect(s.world?.ringCount).toBeGreaterThanOrEqual(10);
  expect(s.timerMs).toBeNull();
  const hud = page.getByLabel('Flight display');
  await expect(hud).toContainText('Next ring');
  await expect(hud).not.toContainText(/time/i);

  const before = s.flight!;
  await holdSim(page, 'KeyA', 0.7);
  expect((await state(page)).flight!.yaw).toBeGreaterThan(before.yaw + 0.1);
  await holdSim(page, 'KeyW', 0.9);
  expect((await state(page)).flight!.position.y).toBeGreaterThan(before.position.y);

  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).paused).toBe(true);
  const paused = (await state(page)).simTime;
  await page.waitForTimeout(400);
  expect((await state(page)).simTime).toBe(paused);
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(paused + 0.2);
  expect((await state(page)).mode).toBe('free');

  expect(pageErrors(page)).toEqual([]);
});
