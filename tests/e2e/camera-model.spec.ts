import { expect, test } from '@playwright/test';
import { instrumentCamera } from '../support/camera';
import { pageErrors } from '../support/game';

// Real MediaPipe loader (no `pose=` stub) with the fake camera: the model and WASM load from this origin.
test('real pose model loads locally and runs inference', async ({ page, baseURL }) => {
  // Compiling the 15 MB WASM under software GL is slow on 2-core CI runners.
  test.setTimeout(90_000);
  const origin = new URL(baseURL!).origin;
  const requests: { url: string; status: number; type: string }[] = [];
  page.on('response', (r) => requests.push({ url: r.url(), status: r.status(), type: r.headers()['content-type'] ?? '' }));
  const foreign: string[] = [];
  page.on('request', (r) => {
    if (!r.url().startsWith(origin) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) foreign.push(r.url());
  });
  const consoleErrors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });

  await instrumentCamera(page);
  await page.goto('/?test=1');
  await page.getByRole('button', { name: 'Calibration' }).click();
  await page.getByRole('button', { name: 'Turn on camera' }).click();

  await expect(page.getByRole('button', { name: 'Capture neutral pose' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Camera unavailable' })).toBeHidden();

  await page.getByRole('button', { name: 'Show debug panel' }).click();
  await expect(page.getByRole('region', { name: 'Tracking debug' })).toContainText(/Inference\s+[1-9]\d* Hz/, { timeout: 15_000 });

  const models = requests.filter((r) => new URL(r.url).pathname.startsWith('/models/'));
  expect(models.map((r) => new URL(r.url).pathname).sort()).toEqual(['/models/pose_landmarker_lite.task', '/models/vision_wasm_internal.js', '/models/vision_wasm_internal.wasm']);
  for (const r of models) expect(r.status, r.url).toBe(200);
  expect(models.find((r) => r.url.endsWith('.wasm'))?.type).toContain('application/wasm');
  expect(foreign).toEqual([]);
  expect(pageErrors(page)).toEqual([]);
  expect(consoleErrors).toEqual([]);
});
