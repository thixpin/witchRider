import { expect, test } from '@playwright/test';
import { openGame, pageErrors, startAutopilot, state } from '../support/game';

test('Race: countdown, keyboard run through every ring in order, results, restart', async ({ page }) => {
  // Software-rendered CI runs the simulation at roughly a third of real time.
  test.setTimeout(240_000);
  await openGame(page, 'rings=2');
  await page.getByRole('button', { name: 'Race' }).click();

  await expect.poll(async () => (await state(page)).mode).toBe('race');
  expect((await state(page)).race?.phase).toBe('countdown');
  await expect(page.getByRole('status').filter({ hasText: /^[123]$/ })).toBeVisible();
  const atStart = await state(page);
  expect(atStart.world?.ringCount).toBe(2);
  expect(atStart.timerMs).toBe(0);

  await expect.poll(async () => (await state(page)).race?.phase, { timeout: 30_000 }).toBe('running');
  const hud = page.getByLabel('Flight display');
  await expect(hud).toContainText('Ring 1/2');
  await expect(hud).toContainText(/Time \d+:\d\d\.\d/);

  await startAutopilot(page);
  await expect.poll(async () => (await state(page)).race?.phase, { timeout: 180_000 }).toBe('finished');
  const done = await state(page);
  expect(done.race?.nextRing).toBe(2);
  expect(done.timerMs).toBeGreaterThan(0);

  const results = page.getByRole('region', { name: 'Results' });
  await expect(results).toBeVisible();
  await expect(results).toContainText(/\d+:\d\d\.\d/);
  await expect(results.getByRole('button', { name: 'Restart' })).toBeFocused();
  await results.getByRole('button', { name: 'Restart' }).click();
  await expect.poll(async () => (await state(page)).race?.phase).toBe('countdown');
  expect((await state(page)).race?.nextRing).toBe(0);

  expect(pageErrors(page)).toEqual([]);
});
