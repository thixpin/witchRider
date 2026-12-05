import { expect, test } from '@playwright/test';
import { openGame, pageErrors, startAutopilot, state } from '../support/game';

test('Ring Hunt: countdown, rings vanish when passed and score rises, gems and narrow gaps in the HUD (FR-036, FR-038)', async ({ page }) => {
  test.setTimeout(240_000);
  await openGame(page);
  await expect(page.getByRole('region', { name: 'Main menu' }).getByText('© OpenStreetMap contributors')).toBeVisible();
  await page.getByRole('button', { name: 'Ring Hunt' }).click();
  await expect.poll(async () => (await state(page)).hunt?.phase, { timeout: 30_000 }).toBe('running');
  const start = await state(page);
  expect(start.hunt!.remainingMs).toBeLessThanOrEqual(180_000);
  expect(start.hunt!.active).not.toBeNull();
  const hud = page.getByLabel('Flight display');
  await expect(hud).toContainText('Score 0');
  await expect(hud).toContainText(/Gems 0\/\d+/);
  await expect(hud).toContainText(/(Ring|Narrow gap) \+\d+/);
  // Starts in People's Park facing Shwedagon; the HUD names the township and, near one, the street (FR-041, FR-046).
  expect(start.flight!.position.y).toBeCloseTo(18, 0);
  await expect.poll(async () => (await state(page)).map.township, { timeout: 10_000 }).not.toBeNull();
  await expect(hud).toContainText(/\w+ Township/);
  // Gems of the loaded chunks are on show.
  await expect.poll(async () => (await state(page)).gems?.visible ?? 0).toBeGreaterThan(0);

  await startAutopilot(page);
  const first = start.hunt!.active!;
  await expect.poll(async () => (await state(page)).hunt!.ringsPassed, { timeout: 180_000 }).toBeGreaterThanOrEqual(1);
  const after = await state(page);
  expect(after.hunt!.score).toBeGreaterThanOrEqual(100);
  // The passed ring is gone; a different ring is active now.
  expect(after.hunt!.active?.center).not.toEqual(first.center);
  await expect(hud).toContainText(`Score ${after.hunt!.score}`);
  expect(pageErrors(page)).toEqual([]);
});
