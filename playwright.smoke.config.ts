import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.BASE_URL;
if (!baseURL) throw new Error('Set BASE_URL to the deployed site, e.g. BASE_URL=https://witchrider.thixpin.me npm run test:smoke');

/** Post-deploy smoke test against a real deployment: no web server, no fake camera. */
export default defineConfig({
  testDir: 'tests/smoke',
  retries: 2,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
