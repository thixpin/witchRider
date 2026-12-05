import { expect, test, type Page } from '@playwright/test';
import { pose } from '../fixtures/poses';
import { gumCalls, instrumentCamera, setPose } from '../support/camera';
import { lowQuality, pageErrors, state, storedSettings } from '../support/game';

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
  await lowQuality(page);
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
  const progress = page.getByRole('status', { name: 'Direction check progress' });
  await expect(progress).toContainText(/Mirrored [0-4]\/4 · Unmirrored 0\/4/);
  await checkDirections(page);
  await expect(page.getByRole('button', { name: 'Done' })).toBeDisabled();
  // After one full pass the screen says what is left instead of leaving Done greyed out without a reason.
  await expect(progress).toContainText('Mirrored 4/4');
  await expect(progress).toContainText('Unmirrored 0/4');
  await expect(progress).toContainText('press Mirror preview');
  await mirror.click();
  await expect(mirror).toHaveAttribute('aria-pressed', 'false');
  await checkDirections(page);
  await expect(progress).toContainText('All directions checked');
  await page.getByRole('button', { name: 'Done' }).click();

  expect((await state(page)).camera.calibrated).toBe(true);

  // After calibration, Play flies by camera for this session (camera flight itself: camera-flight.spec.ts).
  await setPose(page, pose());
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(async () => (await state(page)).camera.status).toBe('tracking');

  expect(pageErrors(page)).toEqual([]);
});

test('prop markers: the chosen colour pair is saved, and calibration says when pitch falls back to the hands (FR-012)', async ({ page }) => {
  await instrumentCamera(page);
  await lowQuality(page);
  await page.goto('/?test=1&pose=stub');
  // Without markers chosen the wizard shows no marker line.
  await page.getByRole('button', { name: 'Calibration' }).click();
  await page.getByRole('button', { name: 'Turn on camera' }).click();
  await setPose(page, pose());
  await expect(page.getByRole('button', { name: 'Capture neutral pose' })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByLabel('Prop markers', { exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Menu' }).click();

  await page.getByRole('button', { name: 'Settings' }).click();
  const markers = page.getByRole('region', { name: 'Settings' }).getByRole('radiogroup', { name: 'Prop markers (optional)' });
  await expect(markers.getByRole('radio', { name: 'Off' })).toBeChecked();
  await markers.getByRole('radio', { name: 'Blue + orange' }).check();
  await expect.poll(async () => (await storedSettings(page))?.markerColors).toBe('blue-orange');
  await page.keyboard.press('Escape');

  // The fake camera shows a test pattern with no markers: pitch must use the hands.
  await page.getByRole('button', { name: 'Calibration' }).click();
  await expect(page.getByLabel('Prop markers', { exact: true })).toHaveText(/none seen – pitch uses your hands/, { timeout: 30_000 });
  expect(pageErrors(page)).toEqual([]);
});
