import { expect, test, type Locator, type Page } from '@playwright/test';
import { openGame, pageErrors, state, storedSettings } from '../support/game';

async function expectNamed(controls: Locator): Promise<void> {
  const n = await controls.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) await expect(controls.nth(i)).toHaveAccessibleName(/\S/);
}

/** Presses Tab until focus wraps, returning the tab stops inside `scope` (radio groups count once). */
async function tabStops(page: Page, scope: string): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const id = await page.evaluate((sel) => {
      const a = document.activeElement as HTMLInputElement | null;
      if (!a || !a.closest(sel)) return null;
      if (a.type === 'radio') return `group:${a.name}`;
      return `${a.tagName.toLowerCase()}:${a.getAttribute('aria-label') ?? a.labels?.[0]?.textContent ?? a.textContent ?? ''}`.trim();
    }, scope);
    if (id === null) continue;
    if (seen.includes(id)) break;
    seen.push(id);
  }
  return seen;
}

test('menus, every setting and the Controls screen work with Tab, arrows, Enter and Esc, and every control is named', async ({ page }) => {
  await openGame(page);
  const menu = page.getByRole('navigation', { name: 'Main menu' });
  await expectNamed(menu.getByRole('button'));

  // Main menu: arrows move between entries, Enter opens one.
  await expect(page.getByRole('button', { name: 'Play' })).toBeFocused();
  // Play, Free Flight, Race, Time Trial, Ring Hunt, Settings, Controls, Calibration.
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Settings' })).toBeFocused();
  await page.keyboard.press('Enter');
  const settings = page.getByRole('region', { name: 'Settings' });
  await expect(settings).toBeVisible();

  // Every setting has a name and a tab stop.
  await expectNamed(settings.locator('button, input, select'));
  const stops = await tabStops(page, '[data-screen="settings"]');
  const groups = await settings.getByRole('radiogroup').count();
  const others = await settings.locator('input:not([type="radio"]), select, button').count();
  expect(stops.length).toBe(groups + others);

  // Operable: arrows change a radio group and a slider, Space toggles a checkbox.
  await group(page, 'Cruise speed').getByRole('radio', { name: 'Normal' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(group(page, 'Cruise speed').getByRole('radio', { name: 'Fast' })).toBeChecked();
  const volume = settings.getByRole('slider', { name: 'Master volume' });
  const before = Number(await volume.inputValue());
  await volume.focus();
  await page.keyboard.press('ArrowLeft');
  expect(Number(await volume.inputValue())).toBeLessThan(before);
  await settings.getByRole('checkbox', { name: 'Reduced motion' }).focus();
  await page.keyboard.press('Space');
  await expect(settings.getByRole('checkbox', { name: 'Reduced motion' })).toBeChecked();
  await expect.poll(async () => (await storedSettings(page))?.cruisePreset).toBe('fast');

  // Esc goes back to the menu.
  await page.keyboard.press('Escape');
  await expect(menu).toBeVisible();
  await expect(settings).toBeHidden();

  // Controls screen: reachable by keyboard, explains keys, camera gestures and seated safety; Esc returns.
  await expect(page.getByRole('button', { name: 'Play' })).toBeFocused();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Controls' })).toBeFocused();
  await page.keyboard.press('Enter');
  const controls = page.getByRole('region', { name: 'Controls' });
  await expect(controls).toBeVisible();
  for (const text of ['Steer', 'Climb', 'Boost', 'Brake', 'Pause', 'Lean', 'hands', 'seated', '© OpenStreetMap contributors', 'ODbL']) await expect(controls).toContainText(text);
  await expectNamed(controls.getByRole('button'));
  await page.keyboard.press('Escape');
  await expect(menu).toBeVisible();

  // Pause menu during flight: Esc pauses, arrows move, Enter selects Menu.
  await page.getByRole('button', { name: 'Play' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await state(page)).mode).toBe('play');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Resume' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Restart' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Menu' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();

  expect(pageErrors(page)).toEqual([]);
});

function group(page: Page, name: string): Locator {
  return page.getByRole('region', { name: 'Settings' }).getByRole('radiogroup', { name });
}
