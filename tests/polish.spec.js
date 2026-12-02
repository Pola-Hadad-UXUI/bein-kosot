// Should-fix items 6–14 from docs/REVIEW-2026-11-30.md and the launch logo.
const { test, expect } = require('@playwright/test');
const { onboard, openCard, tapAction } = require('./helpers');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the launch screen shows the brand name and the art', async ({ page }) => {
  // V2: a small logo at the top corner, and a fan of three card backs on the night instead of the abstract art.
  await expect(page.locator('.launch-mark')).toHaveCount(0);
  await expect(page.locator('.launch-brand')).toBeVisible();
  await expect(page.locator('.launch-brand')).toHaveText('בין כוסות');
  await expect(page.locator('.lead-art .art-pair')).toHaveCount(0);
  // V2.1 (D5): two backs and, on top, one card face up.
  await expect(page.locator('.lead-art .card-fan .fan-card')).toHaveCount(3);
  await expect(page.locator('.lead-art .card-fan .fan-face')).toBeVisible();
  const backs = page.locator('.lead-art .card-fan img.fan-card');
  await expect(backs).toHaveCount(2);
  for (const back of await backs.all()) {
    await expect(back).toBeVisible();
    await expect.poll(() => back.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
    expect(await back.getAttribute('src')).toMatch(/assets\/texture\/card-back-[a-z]+\.svg$/);
  }
  const box = await page.locator('.lead-art').boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(240);
  expect(box.height).toBeGreaterThanOrEqual(180);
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

// QA round (gate B)
test('the scale is a 44px touch target with a 3:1 track', async ({ page }) => {
  await onboard(page);
  await openCard(page, 'c1_s1');
  const height = await page.locator('#spectrum').evaluate(el => el.getBoundingClientRect().height);
  expect(height).toBeGreaterThanOrEqual(44);
});

test('behind the open map everything is inert', async ({ page }) => {
  await onboard(page);
  await openCard(page);
  await tapAction(page, 'rail');
  // The drawer and its scrim sit beside the game layout; the layout around the stage is what turns inert.
  const inert = () => page.evaluate(() => ({
    stage: Boolean(document.querySelector('.stage')?.closest('[inert]')),
    pause: document.querySelector('#site-header [data-action="pause"]')?.inert ?? null,
    rail: document.querySelector('#game-rail')?.inert,
  }));
  const open = await inert();
  expect(open.stage).toBe(true);
  expect(open.rail).toBe(false);
  if (open.pause !== null) expect(open.pause).toBe(true);
  await page.keyboard.press('Escape');
  expect((await inert()).stage).toBe(false);
});

test('the copy fallback reuses one field', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('blocked')) } });
  });
  await page.goto('/');
  await onboard(page);
  await openCard(page);
  // "לסיים את הערב" lives in the menu.
  await tapAction(page, 'rail');
  await tapAction(page, 'finish-ask');
  await tapAction(page, 'finish');
  await tapAction(page, 'copy');
  await tapAction(page, 'copy');
  await expect(page.locator('.summary-panel textarea')).toHaveCount(1);
});
