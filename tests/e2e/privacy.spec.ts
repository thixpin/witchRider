import { expect, test } from '@playwright/test';
import { pose } from '../fixtures/poses';
import { calibrateCamera, instrumentCamera, setPose } from '../support/camera';
import { lowQuality, pageErrors, state } from '../support/game';

/** Keys that would mean camera-derived data was stored. */
const CAMERA_DERIVED = /landmark|calibrat|neutral|frame|image|pixel|pose|video|wrist|shoulder/i;

function keysDeep(value: unknown, out: string[] = []): string[] {
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      keysDeep(v, out);
    }
  }
  return out;
}

test('a camera-controlled session only fetches same-origin map chunks and stores only settings and best times (FR-018, SC-005)', async ({ page }) => {
  test.setTimeout(90_000);
  const requests: string[] = [];
  let loaded = false;
  page.on('request', (r) => {
    if (loaded) requests.push(r.url());
  });

  await instrumentCamera(page);
  await lowQuality(page);
  await page.goto('/?test=1&pose=stub');
  await page.waitForLoadState('load');
  await expect(page.getByRole('heading', { name: 'WitchRider' })).toBeVisible();
  loaded = true;
  const origin = new URL(page.url()).origin;

  // Calibrate and fly with the camera for a few seconds of simulation time.
  await calibrateCamera(page);
  await setPose(page, pose());
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).camera.status).toBe('tracking');
  await expect.poll(async () => (await state(page)).simTime, { timeout: 30_000 }).toBeGreaterThan(3);
  await setPose(page, pose({ leanDeg: 8 }));
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(page.getByRole('navigation', { name: 'Main menu' })).toBeVisible();

  // Network: nothing cross-origin, and same-origin only map chunk files.
  for (const url of requests) {
    const u = new URL(url);
    expect(u.origin, url).toBe(origin);
    expect(u.pathname, url).toMatch(/^\/maps\/yangon\/[\w-]+\.json$/);
  }

  const stored = await page.evaluate(async () => {
    const local: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      local[k] = localStorage.getItem(k)!;
    }
    const cacheEntries: string[] = [];
    for (const name of await caches.keys()) {
      for (const req of await (await caches.open(name)).keys()) cacheEntries.push(`${name} ${new URL(req.url).pathname}`);
    }
    const databases = 'databases' in indexedDB ? (await indexedDB.databases()).map((d) => d.name) : [];
    return { local, session: sessionStorage.length, cookie: document.cookie, cacheEntries, databases };
  });

  // Storage: only settings and best times, with no camera-derived fields.
  for (const key of Object.keys(stored.local)) expect(['witchrider:settings', 'witchrider:best-times']).toContain(key);
  for (const [key, json] of Object.entries(stored.local)) {
    for (const k of keysDeep(JSON.parse(json))) expect(k, `${key} has ${k}`).not.toMatch(CAMERA_DERIVED);
  }
  expect(stored.session).toBe(0);
  expect(stored.cookie).toBe('');
  expect(stored.databases).toEqual([]);
  // Cache Storage holds only map chunk files (FR-034).
  for (const entry of stored.cacheEntries) expect(entry).toMatch(/ \/maps\/yangon\/[\w-]+\.json$/);

  expect(pageErrors(page)).toEqual([]);
});
