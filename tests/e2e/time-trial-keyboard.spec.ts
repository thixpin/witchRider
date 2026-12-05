import { expect, test } from '@playwright/test';
import { openGame, pageErrors, startAutopilot, state } from '../support/game';

test('Time Trial: keyboard-only run, results show the time and a new personal best kept on the menu', async ({ page }) => {
  // Software-rendered CI runs the simulation at roughly a third of real time.
  test.setTimeout(240_000);
  await openGame(page, 'rings=2');
  await page.getByRole('button', { name: 'Time Trial' }).click();
  await expect.poll(async () => (await state(page)).mode).toBe('trial');
  expect((await state(page)).race).toMatchObject({ phase: 'countdown', valid: true });

  await expect.poll(async () => (await state(page)).race?.phase, { timeout: 30_000 }).toBe('running');
  await startAutopilot(page);
  await expect.poll(async () => (await state(page)).race?.phase, { timeout: 180_000 }).toBe('finished');
  const done = await state(page);
  expect(done.race?.valid).toBe(true);

  const results = page.getByRole('region', { name: 'Results' });
  await expect(results).toContainText('Time trial complete');
  await expect(results).toContainText(/Time \d+:\d\d\.\d/);
  await expect(results).toContainText('New personal best');

  const stored = await page.evaluate((id) => {
    const raw = localStorage.getItem('witchrider:best-times');
    return raw ? (JSON.parse(raw) as { data: Record<string, { timeMs: number }> }).data[id]?.timeMs : null;
  }, done.world!.courseId);
  expect(stored).toBe(done.timerMs);

  await results.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toContainText(/Best \d+:\d\d\.\d/);
  expect(pageErrors(page)).toEqual([]);
});
