// Should-fix items 6–14 from docs/REVIEW-2026-11-30.md and the launch logo.
const { test, expect } = require('@playwright/test');
const { onboard, openCard, tapAction } = require('./helpers');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the launch screen shows the stacked lockup from sheet 05ג', async ({ page }) => {
  const mark = page.locator('.launch-mark');
  await expect(mark).toBeVisible();
  await expect(mark).toHaveAttribute('alt', '');
  const markBox = await mark.boundingBox();
  const nameBox = await page.locator('.launch-brand span').boundingBox();
  expect(markBox.width).toBeGreaterThanOrEqual(20);
  expect(markBox.y + markBox.height).toBeLessThanOrEqual(nameBox.y);
});

test('the speaker stands out from the listener', async ({ page }) => {
  await onboard(page);
  await openCard(page);
  const [speaker, listener] = await page.locator('.role-chip:visible').evaluateAll(chips =>
    chips.map(chip => ({ weight: Number(getComputedStyle(chip).fontWeight), color: getComputedStyle(chip).color })));
  expect(speaker.weight).toBeGreaterThan(listener.weight);
  expect(speaker.color).not.toBe(listener.color);
});

test('"לשמור תובנה" appears once', async ({ page }) => {
  await onboard(page);
  await openCard(page);
  await expect(page.locator('button[data-action="note"]:visible')).toHaveCount(1);
});

test('the scale speaks in words, and its feedback is announced', async ({ page }) => {
  await onboard(page);
  await openCard(page, 'c1_s1');
  const range = page.locator('#spectrum');
  await expect(range).toHaveAttribute('aria-valuetext', 'באמצע הסקאלה');
  await range.fill('95');
  await expect(range).toHaveAttribute('aria-valuetext', /^נוטה לצד ״/);
  await expect(page.locator('#widget-feedback')).toHaveAttribute('aria-live', 'polite');
  await expect(page.locator('#widget-feedback [aria-live]')).toHaveCount(0);
});

test('a gentle notice when saving is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException('blocked', 'QuotaExceededError'); };
  });
  await page.goto('/');
  await tapAction(page, 'open-game');
  await page.locator('[data-name-index="0"]').fill('דנה');
  await expect(page.locator('#announcement')).toContainText('השמירה לא זמינה כאן');
});

test('the screen stays on during a game and is released on the launch screen', async ({ page }) => {
  await page.addInitScript(() => {
    window.wakeLog = [];
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        async request() {
          window.wakeLog.push('request');
          return { addEventListener() {}, async release() { window.wakeLog.push('release'); } };
        },
      },
    });
  });
  await page.goto('/');
  await tapAction(page, 'open-game');
  await expect.poll(() => page.evaluate(() => window.wakeLog)).toEqual(['request']);
  await page.goBack();
  await expect.poll(() => page.evaluate(() => window.wakeLog)).toEqual(['request', 'release']);
});

test('hover colors apply only with a mouse', async ({ page }) => {
  const sheets = await page.evaluate(() => [...document.styleSheets].flatMap(sheet => {
    const loose = [];
    for (const rule of sheet.cssRules) {
      if (rule.selectorText?.includes(':hover')) loose.push(rule.selectorText);
    }
    return loose;
  }));
  expect(sheets).toEqual([]);
});
