import { expect, test } from '@playwright/test';
import { holdSim, openGame, pageErrors, state } from '../support/game';

test('keyboard-only Play: steer, pitch, pause and resume', async ({ page }) => {
  await openGame(page);

  // The first menu item is focused: Enter selects Play.
  await expect(page.getByRole('button', { name: 'Play' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).mode).toBe('play');
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(0.2);

  const before = (await state(page)).flight!;
  await holdSim(page, 'KeyD', 0.8);
  const afterTurn = (await state(page)).flight!;
  expect(afterTurn.yaw).toBeLessThan(before.yaw - 0.1);

  await holdSim(page, 'KeyW', 1.2);
  const afterClimb = (await state(page)).flight!;
  expect(afterClimb.position.y).toBeGreaterThan(afterTurn.position.y + 2);

  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).paused).toBe(true);
  await expect(page.getByRole('button', { name: 'Resume' })).toBeFocused();
  const paused = await state(page);
  await page.waitForTimeout(500);
  const stillPaused = await state(page);
  expect(stillPaused.simTime).toBe(paused.simTime);
  expect(stillPaused.flight).toEqual(paused.flight);

  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).paused).toBe(false);
  const resumed = await state(page);
  // Resumes from the paused state, not from a reset.
  expect(resumed.simTime).toBeGreaterThanOrEqual(paused.simTime);
  expect(resumed.simTime - paused.simTime).toBeLessThan(0.5);
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(paused.simTime + 0.2);

  expect(pageErrors(page)).toEqual([]);
});

test('arrow keys steer and climb like A/D and W/S (FR-001)', async ({ page }) => {
  await openGame(page);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(0.2);
  const before = (await state(page)).flight!;
  await holdSim(page, 'ArrowLeft', 0.8);
  const turned = (await state(page)).flight!;
  expect(turned.yaw).toBeGreaterThan(before.yaw + 0.1);
  await holdSim(page, 'ArrowUp', 1.2);
  expect((await state(page)).flight!.position.y).toBeGreaterThan(turned.position.y + 2);
  // The page does not scroll away from the game.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(pageErrors(page)).toEqual([]);
});

test('Q/E change the cruise speed in 5 m/s steps and the broom follows (FR-001)', async ({ page }) => {
  await openGame(page);
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(0.2);
  const start = (await state(page)).cruiseTarget;
  await page.keyboard.press('KeyE');
  await expect.poll(async () => (await state(page)).cruiseTarget).toBe(start + 5);
  await expect.poll(async () => (await state(page)).flight!.speed, { timeout: 20_000 }).toBeGreaterThan(start + 4);
  await page.keyboard.press('KeyQ');
  await page.keyboard.press('Minus');
  await page.keyboard.press('KeyQ');
  await expect.poll(async () => (await state(page)).cruiseTarget).toBe(start - 10);
  await expect.poll(async () => (await state(page)).flight!.speed, { timeout: 20_000 }).toBeLessThan(start - 9);
  await expect(page.getByLabel('Flight display')).toContainText(`Cruise ${Math.round((start - 10) * 3.6)} km/h`);
  expect(pageErrors(page)).toEqual([]);
});
