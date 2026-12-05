import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { instrumentCamera } from '../support/camera';

/** Headers for `/*` from public/_headers, applied to every response as Cloudflare Pages would. */
function siteHeaders(): Record<string, string> {
  const lines = readFileSync('public/_headers', 'utf8').split('\n');
  const out: Record<string, string> = {};
  let inRoot = false;
  for (const line of lines) {
    if (!line.trim()) continue;
    if (!line.startsWith(' ')) {
      inRoot = line.trim() === '/*';
      continue;
    }
    if (!inRoot) continue;
    const i = line.indexOf(':');
    out[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  return out;
}

test('built site under the production CSP loads the menu and the real pose model from its own origin', async ({ page, baseURL }) => {
  // Compiling the 15 MB WASM under software GL is slow on 2-core CI runners.
  test.setTimeout(90_000);
  const headers = siteHeaders();
  expect(headers['content-security-policy']).toContain("connect-src 'self'");
  const origin = new URL(baseURL!).origin;
  await page.route('**/*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...headers } });
  });
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  const foreign: string[] = [];
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) foreign.push(u);
  });
  const models: { path: string; status: number }[] = [];
  page.on('response', (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith('/models/')) models.push({ path, status: r.status() });
  });

  await instrumentCamera(page);
  await page.goto('/?test=1');
  await expect(page.getByRole('heading', { name: 'WitchRider' })).toBeVisible();
  // The CSP is really enforced: an injected inline script is blocked and reported.
  const inline = await page.evaluate(async () => {
    const violated = new Promise<string>((resolve) => document.addEventListener('securitypolicyviolation', (e) => resolve(e.violatedDirective), { once: true }));
    const script = document.createElement('script');
    script.textContent = 'window.__inlineRan = true;';
    document.head.append(script);
    const directive = await Promise.race([violated, new Promise<string>((r) => setTimeout(() => r('none'), 1000))]);
    return { ran: '__inlineRan' in window, directive };
  });
  expect(inline).toEqual({ ran: false, directive: expect.stringMatching(/^script-src/) as unknown });
  problems.length = 0;
  await page.getByRole('button', { name: 'Calibration' }).click();
  await page.getByRole('button', { name: 'Turn on camera' }).click();
  await expect(page.getByRole('button', { name: 'Capture neutral pose' })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Show debug panel' }).click();
  await expect(page.getByRole('region', { name: 'Tracking debug' })).toContainText(/Inference\s+[1-9]\d* Hz/, { timeout: 15_000 });

  expect(models.length).toBe(3);
  for (const m of models) expect(m.status, m.path).toBe(200);
  expect(foreign).toEqual([]);
  expect(problems).toEqual([]);
});

test('the favicon is an SVG linked from the page and served from this origin (FR-030)', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(href).toBe('/favicon.svg');
  const icon = await request.get(href!);
  expect(icon.status()).toBe(200);
  expect(icon.headers()['content-type']).toContain('image/svg+xml');
  expect(await icon.text()).toContain('<svg');
});
