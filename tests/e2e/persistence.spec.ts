import { expect, test } from '@playwright/test';
import { openGame, pageErrors, state } from '../support/game';

const KEY = 'witchrider:best-times';

test('best time survives reload; a corrupt best-times value recovers with defaults and a notice', async ({ page }) => {
  await openGame(page, 'rings=2');
  const courseId = (await state(page)).world!.courseId;
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  await expect(menu).not.toContainText('Best');

  await page.evaluate(
    ([key, id]) => localStorage.setItem(key, JSON.stringify({ version: 1, data: { [id]: { timeMs: 83_400, achievedAt: '2026-12-05T10:00:00.000Z' } } })),
    [KEY, courseId] as const,
  );
  await page.reload();
  await expect(page.getByRole('heading', { name: 'WitchRider' })).toBeVisible();
  await expect(menu).toContainText('Best 1:23.4');

  await page.evaluate((key) => localStorage.setItem(key, '{not json'), KEY);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'WitchRider' })).toBeVisible();
  await expect(page.getByText('Saved best times could not be read and were reset.')).toBeVisible();
  await expect(menu).not.toContainText('Best');
  expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull();
  // The game still works with the defaults.
  await page.getByRole('button', { name: 'Time Trial' }).click();
  await expect.poll(async () => (await state(page)).mode).toBe('trial');

  expect(pageErrors(page)).toEqual([]);
});
