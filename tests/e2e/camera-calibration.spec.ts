import { expect, test, type Page } from '@playwright/test';
import { pose } from '../fixtures/poses';
import { gumCalls, instrumentCamera, setPose } from '../support/camera';
import { hold, pageErrors, state } from '../support/game';

const settle = (page: Page) => page.waitForTimeout(300);

async function capture(page: Page, label: string, landmarks: ReturnType<typeof pose>) {
  await setPose(page, landmarks);
  await settle(page);
  await page.getByRole('button', { name: label }).click();
}

async function checkDirections(page: Page) {
  for (const [p, name] of [
    [pose({ leanDeg: 10 }), 'Right'],
    [pose({ leanDeg: -10 }), 'Left'],
    [pose({ lift: 0.6 }), 'Climb'],
    [pose({ lift: 0.05 }), 'Dive'],
  ] as const) {
    await setPose(page, p);
    await expect(page.getByRole('listitem').filter({ hasText: name })).toHaveAttribute('data-done', 'true');
  }
  await setPose(page, pose());
}

test('consent, calibration with rejection, direction check in both preview modes, debug panel', async ({ page }) => {
  await instrumentCamera(page);
  await page.goto('/?test=1&pose=stub');

  await page.getByRole('button', { name: 'Calibration' }).click();
  await expect(page.getByRole('heading', { name: 'Camera control' })).toBeVisible();
  await expect(page.getByText(/never leave this device/i)).toBeVisible();
  expect(await gumCalls(page)).toBe(0);

  await page.getByRole('button', { name: 'Turn on camera' }).click();
  await expect(page.getByRole('heading', { name: 'Calibration' })).toBeVisible();
  expect((await state(page)).camera.consented).toBe(true);

  // Framing: nobody in frame blocks the first capture.
  await setPose(page, null);
  await settle(page);
  await expect(page.getByRole('button', { name: 'Capture neutral pose' })).toBeDisabled();

  await capture(page, 'Capture neutral pose', pose());
  // Too large a lean is rejected with guidance and asked again.
  await capture(page, 'Capture lean left', pose({ leanDeg: -25 }));
  await expect(page.getByRole('status').filter({ hasText: /smaller/i })).toBeVisible();
  await capture(page, 'Capture lean left', pose({ leanDeg: -10 }));
  await capture(page, 'Capture lean right', pose({ leanDeg: 10 }));
  await capture(page, 'Capture hands up', pose({ lift: 0.6 }));
  await capture(page, 'Capture hands down', pose({ lift: 0.05 }));

  // Debug panel.
  await page.getByRole('button', { name: 'Show debug panel' }).click();
  const debug = page.getByRole('region', { name: 'Tracking debug' });
  for (const label of ['Landmarks', 'Raw', 'Filtered', 'Confidence', 'Status', 'Inference', 'Frame', 'Latency']) {
    await expect(debug).toContainText(label);
  }
  await expect(debug).toContainText(/Inference\s+\d+ Hz/);

  // Direction check in the current (mirrored) preview, then unmirrored.
  const mirror = page.getByRole('button', { name: 'Mirror preview' });
  await expect(mirror).toHaveAttribute('aria-pressed', 'true');
  await checkDirections(page);
  await expect(page.getByRole('button', { name: 'Done' })).toBeDisabled();
  await mirror.click();
  await expect(mirror).toHaveAttribute('aria-pressed', 'false');
  await checkDirections(page);
  await page.getByRole('button', { name: 'Done' }).click();

  expect((await state(page)).camera.calibrated).toBe(true);

  // Keyboard flight stays available during camera setup (camera flight is enabled in US3).
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).simTime).toBeGreaterThan(0.2);
  const before = (await state(page)).flight!.yaw;
  await hold(page, 'KeyD', 600);
  expect((await state(page)).flight!.yaw).toBeLessThan(before - 0.05);

  expect(pageErrors(page)).toEqual([]);
});
