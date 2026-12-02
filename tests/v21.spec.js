// V2.1 fix round (docs/V2.1-BRIEF.md): QA's must-fixes, bugs, medium findings and the critic's ten improvements.
const { test, expect } = require('@playwright/test');
const { KEY, REVEAL_SETTLE, saved, tapAction, onboard, drawSpread, openCard } = require('./helpers');

const NAMES = ['דנה', 'רוני'];

async function seed(page, extra) {
  const state = { names: NAMES, agreed: [true, true, true], pace: 3, address: 'f', screen: 'game', step: 3, act: 0, phase: 'intro', ...extra };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
  await page.goto('/?play=1');
  await expect(page.locator('#app')).toBeVisible();
}

const seedCard = (page, extra = {}) => seed(page, { phase: 'card', current: 'c1_1', seen: ['c1_1'], ...extra });

// WCAG contrast between two rgb() strings; a translucent background is laid over `under` first.
const contrast = (page, selector, under) => page.locator(selector).evaluate((element, base) => {
  const parse = value => value.match(/[\d.]+/g).map(Number);
  const [r, g, b, a = 1] = parse(getComputedStyle(element.parentElement).backgroundColor);
  const [ur, ug, ub] = parse(base);
  const back = [r * a + ur * (1 - a), g * a + ug * (1 - a), b * a + ub * (1 - a)];
  const fore = parse(getComputedStyle(element).color);
  const lum = ([x, y, z]) => [x, y, z].map(c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; })
    .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
  const [hi, lo] = [lum(fore), lum(back)].sort((x, y) => y - x);
  return (hi + .05) / (lo + .05);
}, under);

const PANEL = 'rgb(242, 231, 215)';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test.describe('A · QA must-fixes', () => {
  // The iPad draws 1.5px lines at 2×; at 1× WebKit rounds them down to 1px.
  test.use({ deviceScaleFactor: 2 });
  for (const size of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    test(`A1 · the menu's head and end stay put while its middle scrolls · ${size.width}×${size.height}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
      await page.setViewportSize(size);
      await seedCard(page, { notes: Array.from({ length: 8 }, (_, i) => `תובנה ארוכה מספר ${i + 1} שכדאי לזכור מהערב הזה`) });
      await tapAction(page, 'rail');
      const drawer = page.locator('#game-rail');
      const scrolls = await drawer.evaluate(element => element.scrollHeight > element.clientHeight);
      expect(scrolls, 'the drawer has more than fits').toBe(true);
      for (const where of ['top', 'bottom']) {
        await drawer.evaluate((element, end) => { element.scrollTop = end === 'top' ? 0 : element.scrollHeight; }, where);
        await page.waitForTimeout(50);
        const close = await drawer.locator('.close-x').boundingBox();
        const finish = await drawer.locator('[data-action="finish-ask"]').boundingBox();
        expect(close.y, `${where} · X at the top`).toBeGreaterThanOrEqual(0);
        expect(close.y, `${where} · X at the top`).toBeLessThan(40);
        expect(finish.y + finish.height, `${where} · finish on screen`).toBeLessThanOrEqual(size.height);
        expect(finish.y, `${where} · finish near the bottom`).toBeGreaterThan(size.height - 140);
        await expect(drawer.locator('#rail-heading')).toBeInViewport();
      }
    });
  }

  test('A2 · a sheet closes the menu, and "להמשיך לשחק" returns to the game', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'rail');
    await tapAction(page, 'finish-ask');
    await expect(page.locator('#app-dialog')).toBeVisible();
    await expect(page.locator('#game-rail')).toBeHidden();
    await page.locator('#app-dialog button', { hasText: 'להמשיך לשחק' }).tap();
    await expect(page.locator('#app-dialog')).toBeHidden();
    await expect(page.locator('#game-rail')).toBeHidden();
    await expect(page.locator('.open-card')).toBeVisible();
    // Nothing behind is left inert.
    expect(await page.evaluate(() => Boolean(document.querySelector('.stage').closest('[inert]')))).toBe(false);
  });

  test('A2 · opening a dialog clears a floating notice', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'turn');
    await expect(page.locator('#announcement')).toHaveClass(/shown/);
    await tapAction(page, 'pause');
    await expect(page.locator('#app-dialog')).toBeVisible();
    await expect(page.locator('#announcement')).not.toHaveClass(/shown/);
    await expect(page.locator('#announcement')).toHaveText('');
  });

  test('A3 · the idle name reads at AA, and the active one is marked without color', async ({ page }) => {
    await seedCard(page);
    const ratio = await contrast(page, '.turn-segment[aria-checked="false"]', PANEL);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    const active = await page.locator('.turn-segment[aria-checked="true"]').evaluate(element => {
      const style = getComputedStyle(element);
      return { border: style.borderTopWidth, borderColor: style.borderTopColor, weight: style.fontWeight, mark: getComputedStyle(element, '::before').content };
    });
    expect(active).toEqual({ border: '1.5px', borderColor: 'rgb(36, 33, 36)', weight: '700', mark: '""' });
    const idle = await page.locator('.turn-segment[aria-checked="false"]').evaluate(element => [getComputedStyle(element).fontWeight, getComputedStyle(element, '::before').content]);
    expect(idle[0]).not.toBe('700');
    expect(idle[1]).toBe('none');
  });

  test('A4 · the address example lives only in step 1, under "כך זה יישמע:"', async ({ page }) => {
    await tapAction(page, 'open-game');
    const example = page.locator('#address-example');
    await expect(example).toHaveText('כך זה יישמע: בחרו קלף שנעים לכן להתחיל איתו.');
    await page.locator('input[name="address"][value="m"]').check();
    await expect(example).toHaveText('כך זה יישמע: בחרו קלף שנעים לכם להתחיל איתו.');
    await seedCard(page);
    await tapAction(page, 'rail');
    await expect(page.locator('#game-rail')).not.toContainText('בחרו קלף');
    await expect(page.locator('#game-rail #address-example')).toHaveCount(0);
  });
});
