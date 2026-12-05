import { expect, test } from '@playwright/test';

test('HTTPS with a valid certificate, security headers and the menu', async ({ page, baseURL }) => {
  expect(baseURL!.startsWith('https://')).toBe(true);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  // Playwright rejects invalid certificates by default, so a successful load proves a valid one.
  const response = (await page.goto('/'))!;
  expect(response.status()).toBe(200);
  const h = response.headers();
  expect(h['content-security-policy']).toContain("connect-src 'self'");
  expect(h['permissions-policy']).toContain('camera=(self)');
  expect(h['strict-transport-security']).toContain('max-age=');
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('no-referrer');
  await expect(page.getByRole('heading', { name: 'WitchRider' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('plain HTTP redirects to HTTPS', async ({ request, baseURL }) => {
  const http = baseURL!.replace(/^https:/, 'http:');
  const r = await request.get(http, { maxRedirects: 0 });
  expect([301, 302, 307, 308]).toContain(r.status());
  expect(r.headers()['location']).toMatch(/^https:\/\//);
});

test('model and WASM are served from this origin with the right types', async ({ request }) => {
  const wasm = await request.get('/models/vision_wasm_internal.wasm');
  expect(wasm.status()).toBe(200);
  expect(wasm.headers()['content-type']).toContain('application/wasm');
  const model = await request.get('/models/pose_landmarker_lite.task');
  expect(model.status()).toBe(200);
  // Pages falls back to index.html for unknown paths, so make sure this is the real file.
  expect(model.headers()['content-type'] ?? '').not.toContain('text/html');
  expect((await model.body()).length).toBeGreaterThan(1_000_000);
});

test('hashed assets are cached as immutable', async ({ request }) => {
  const html = await (await request.get('/')).text();
  const asset = /\/assets\/[^"']+\.js/.exec(html)?.[0];
  expect(asset).toBeTruthy();
  const r = await request.get(asset!);
  expect(r.status()).toBe(200);
  expect(r.headers()['cache-control']).toContain('immutable');
});

test('favicon is served as SVG', async ({ request }) => {
  const icon = await request.get('/favicon.svg');
  expect(icon.status()).toBe(200);
  expect(icon.headers()['content-type']).toContain('image/svg+xml');
});
