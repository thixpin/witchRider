import type { Page } from '@playwright/test';
import type { PoseLandmarks } from '../../src/tracking/pose-mapping';

/**
 * Wraps getUserMedia before the app loads so tests can see every stream the app opened,
 * and optionally make it fail like a real browser would.
 */
export async function instrumentCamera(page: Page, failWith?: 'NotAllowedError' | 'NotFoundError'): Promise<void> {
  await page.addInitScript((fail) => {
    const w = window as unknown as { __streams: MediaStream[]; __gumCalls: number };
    w.__streams = [];
    w.__gumCalls = 0;
    const md = navigator.mediaDevices;
    const original = md.getUserMedia.bind(md);
    md.getUserMedia = async (c?: MediaStreamConstraints) => {
      w.__gumCalls++;
      if (fail) throw new DOMException('Simulated', fail);
      const s = await original(c);
      w.__streams.push(s);
      return s;
    };
  }, failWith ?? null);
}

export async function gumCalls(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __gumCalls: number }).__gumCalls);
}

export async function liveTracks(page: Page): Promise<number> {
  return page.evaluate(() =>
    (window as unknown as { __streams: MediaStream[] }).__streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length,
  );
}

/** Simulates the camera being unplugged: the browser fires `ended` on the track. */
export async function unplugCamera(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const s of (window as unknown as { __streams: MediaStream[] }).__streams) for (const t of s.getTracks()) t.dispatchEvent(new Event('ended'));
  });
}

/** Feeds the e2e-only pose stub (`?pose=stub`); null means nobody in frame. */
export async function setPose(page: Page, landmarks: PoseLandmarks | null): Promise<void> {
  await page.evaluate((lm) => {
    (window as unknown as { __poseStubValue: unknown }).__poseStubValue = lm;
  }, landmarks);
}

export async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true });
    Object.defineProperty(document, 'hidden', { value: h, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

/** Consent + full calibration + direction checks in both preview modes, using the pose stub. Ends on the main menu. */
export async function calibrateCamera(page: Page): Promise<void> {
  const { pose } = await import('../fixtures/poses');
  await page.getByRole('button', { name: 'Calibration' }).click();
  await page.getByRole('button', { name: 'Turn on camera' }).click();
  const capture = async (label: string, lm: PoseLandmarks) => {
    await setPose(page, lm);
    await page.waitForTimeout(300);
    await page.getByRole('button', { name: label }).click();
  };
  await capture('Capture neutral pose', pose());
  await capture('Capture lean left', pose({ leanDeg: -10 }));
  await capture('Capture lean right', pose({ leanDeg: 10 }));
  await capture('Capture hands up', pose({ lift: 0.6 }));
  await capture('Capture hands down', pose({ lift: 0.05 }));
  for (let pass = 0; pass < 2; pass++) {
    for (const [lm, name] of [
      [pose({ leanDeg: 10 }), 'Right'],
      [pose({ leanDeg: -10 }), 'Left'],
      [pose({ lift: 0.6 }), 'Climb'],
      [pose({ lift: 0.05 }), 'Dive'],
    ] as const) {
      await setPose(page, lm);
      await page.getByRole('listitem').filter({ hasText: name }).and(page.locator('[data-done="true"]')).waitFor();
    }
    await setPose(page, pose());
    if (pass === 0) await page.getByRole('button', { name: 'Mirror preview' }).click();
  }
  await page.getByRole('button', { name: 'Done' }).click();
}
