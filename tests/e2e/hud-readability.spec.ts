import { expect, test } from '@playwright/test';
import { openGame, state } from '../support/game';

interface Box { name: string; x: number; y: number; w: number; h: number }

// Ring Hunt has the tallest top-right block (cruise, score, time left, gems, street, township).
for (const size of [{ width: 1280, height: 720 }, { width: 1920, height: 1080 }]) for (const mode of ['Race', 'Ring Hunt'] as const) {
  test(`HUD is readable in ${mode} at ${size.width}×${size.height}: text ≥ 16 px, contrast ≥ 4.5:1, no overlap (FR-016)`, async ({ page }) => {
    await page.setViewportSize(size);
    await openGame(page, 'rings=2');
    await page.getByRole('button', { name: mode }).click();
    const hud = page.getByLabel('Flight display');
    if (mode === 'Race') {
      await expect.poll(async () => (await state(page)).race?.phase, { timeout: 30_000 }).toBe('running');
      await expect(hud).toContainText('Next ring');
    } else {
      await expect(hud).toContainText('Time left', { timeout: 30_000 });
      await expect(hud).toContainText('Ring +', { timeout: 30_000 });
    }
    await expect(hud).toContainText('Township');

    const report = await page.evaluate(() => {
      const lum = (c: number[]): number => {
        const [r, g, b] = c.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const rgba = (s: string): number[] => (s.match(/[\d.]+/g) ?? []).map(Number);
      const results: { text: string; size: number; contrast: number }[] = [];
      // Always measure a warning too (missed ring, weak tracking, loading map), not only when one happens to show.
      const warning = document.querySelector<HTMLElement>('.hud-center')!;
      if (!warning.textContent) warning.textContent = 'Missed ring – turn back';
      // Worst case behind a translucent HUD block: a white sky.
      const blocks = [...document.querySelectorAll<HTMLElement>('.hud-block')].filter((b) => b.offsetParent !== null && b.textContent);
      for (const block of blocks) {
        const [br, bg, bb, ba = 1] = rgba(getComputedStyle(block).backgroundColor);
        const behind = [br!, bg!, bb!].map((v) => v * ba + 255 * (1 - ba));
        const nodes = [block, ...block.querySelectorAll<HTMLElement>('*')].filter((n) => [...n.childNodes].some((c) => c.nodeType === 3 && c.textContent?.trim()));
        for (const n of nodes) {
          const cs = getComputedStyle(n);
          const L1 = lum(rgba(cs.color)), L2 = lum(behind);
          results.push({ text: n.textContent.trim().slice(0, 30), size: parseFloat(cs.fontSize), contrast: (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05) });
        }
      }
      const box = (name: string, e: Element): { name: string; x: number; y: number; w: number; h: number } => {
        const r = e.getBoundingClientRect();
        return { name, x: r.x, y: r.y, w: r.width, h: r.height };
      };
      const hudBoxes = blocks.map((b) => box(b.className, b));
      // Lay the camera preview out in each corner (it is otherwise only shown in camera flight).
      const pip = document.querySelector<HTMLElement>('[data-pip]')!;
      const pipBoxes = ['top-left', 'top-right', 'bottom-left', 'bottom-right'].map((corner) => {
        pip.hidden = false;
        pip.dataset.corner = corner;
        const b = box(`pip ${corner}`, pip);
        pip.hidden = true;
        return b;
      });
      return { results, hudBoxes, pipBoxes, viewport: { w: innerWidth, h: innerHeight } };
    });

    expect(report.results.length).toBeGreaterThan(5);
    for (const r of report.results) {
      expect(r.size, r.text).toBeGreaterThanOrEqual(16);
      expect(r.contrast, r.text).toBeGreaterThanOrEqual(4.5);
    }
    const overlap = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const inside = (a: Box): boolean => a.x >= 0 && a.y >= 0 && a.x + a.w <= report.viewport.w && a.y + a.h <= report.viewport.h;
    for (const [i, a] of report.hudBoxes.entries()) {
      expect(inside(a), a.name).toBe(true);
      for (const b of report.hudBoxes.slice(i + 1)) expect(overlap(a, b), `${a.name} / ${b.name}`).toBe(false);
      for (const p of report.pipBoxes) expect(overlap(a, p), `${a.name} / ${p.name}`).toBe(false);
    }
  });
}
