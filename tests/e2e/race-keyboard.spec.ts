import { expect, test } from '@playwright/test';
import { openGame, pageErrors, startAutopilot, state } from '../support/game';

test('Race: countdown, keyboard run through every ring in order, results, restart', async ({ page }) => {
  test.setTimeout(120_000);
  await openGame(page, 'rings=3');
  await page.getByRole('button', { name: 'Race' }).click();

  await expect.poll(async () => (await state(page)).mode).toBe('race');
  expect((await state(page)).race?.phase).toBe('countdown');
  await expect(page.getByRole('status').filter({ hasText: /^[123]$/ })).toBeVisible();
  const atStart = await state(page);
  expect(atStart.world?.ringCount).toBe(3);
  expect(atStart.timerMs).toBe(0);

  await expect.poll(async () => (await state(page)).race?.phase).toBe('running');
  const hud = page.getByLabel('Flight display');
  await expect(hud).toContainText('Ring 1/3');
  await expect(hud).toContainText(/Time \d+:\d\d\.\d/);

  await startAutopilot(page);
  await expect.poll(async () => (await state(page)).race?.phase, { timeout: 90_000 }).toBe('finished');
  const done = await state(page);
  expect(done.race?.nextRing).toBe(3);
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
