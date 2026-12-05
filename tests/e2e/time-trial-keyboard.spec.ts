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
    return raw ? (JSON.parse(raw) as { data: Record<string, { timeMs: number; ghost?: { rateHz: number; samples: number[] } }> }).data[id] : null;
  }, done.world!.courseId);
  expect(stored?.timeMs).toBe(done.timerMs);
  // The ghost path (FR-021): position and orientation only, about 10 samples per second of the run.
  expect(Object.keys(stored!.ghost!).sort()).toEqual(['rateHz', 'samples']);
  expect(stored!.ghost!.samples.length / 6).toBeGreaterThanOrEqual(Math.floor((done.timerMs! / 1000) * 10));
  expect(done.ghost).toBeNull();

  // The second trial replays the best run's ghost, advancing with the race timer.
  await results.getByRole('button', { name: 'Restart' }).click();
  await expect.poll(async () => (await state(page)).ghost).toEqual({ visible: true, t: 0 });
  await expect.poll(async () => (await state(page)).ghost?.t ?? 0, { timeout: 60_000 }).toBeGreaterThan(0.5);
  const second = await state(page);
  expect(second.ghost!.t).toBeLessThanOrEqual(second.timerMs! / 1000);
  expect(second.ghost!.t).toBeGreaterThan(second.timerMs! / 1000 - 0.1);

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Menu' }).click();
  expect((await state(page)).ghost).toBeNull();
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toContainText(/Best \d+:\d\d\.\d/);
  expect(pageErrors(page)).toEqual([]);
});
