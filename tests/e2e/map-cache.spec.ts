import { expect, test } from '@playwright/test';
import { openGame, state } from '../support/game';

test('map chunks: same-origin only; a second visit reuses cached chunks and fetches only the manifest (FR-034, SC-011)', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const chunkRequests = (): string[] => requests.filter((u) => /\/maps\/yangon\/-?\d+_-?\d+\.json/.test(u));

  await openGame(page);
  await expect.poll(async () => (await state(page)).map.ready, { timeout: 30_000 }).toBeGreaterThanOrEqual(9);
  const firstVisit = chunkRequests().length;
  expect(firstVisit).toBeGreaterThanOrEqual(9);
  expect(requests.filter((u) => u.includes('/maps/yangon/manifest.json'))).toHaveLength(1);
  expect(requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:'))).toEqual([]);
  // Every chunk the first visit stored is in Cache Storage under its hash.
  const cached = await page.evaluate(async () => {
    const cache = await caches.open('witchrider-map-v1');
    const keys = await cache.keys();
    return Promise.all(keys.map(async (k) => ({ url: k.url, sha: (await cache.match(k))?.headers.get('x-witchrider-sha256') ?? null })));
  });
  expect(cached.filter((c) => c.sha !== null).length).toBeGreaterThanOrEqual(9);

  requests.length = 0;
  await page.reload();
  await expect(page.getByRole('heading', { name: 'WitchRider' })).toBeVisible();
  await expect.poll(async () => (await state(page)).map.ready, { timeout: 30_000 }).toBeGreaterThanOrEqual(9);
  expect(requests.filter((u) => u.includes('/maps/yangon/manifest.json'))).toHaveLength(1);
  expect(chunkRequests()).toEqual([]);
});
