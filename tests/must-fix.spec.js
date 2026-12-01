// Regression tests for the five must-fix items in docs/REVIEW-2026-11-30.md.
const { test, expect } = require('@playwright/test');

const { PASS_SETTLE, saved, tapAction, onboard, openCard, jumpToAct, giveConsent, doubleTap } = require('./helpers');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('1 · Heebo stays the font inside the Artifact skeleton', async ({ page }) => {
  // The Artifact tool puts this reset before the page's own styles.
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const reset = document.createElement('style');
      reset.textContent = 'body{margin:0;font:14px system-ui}';
      document.head.prepend(reset);
    });
  });
  await page.goto('/');
  // Poll: under load the stylesheets can land a moment after the first read.
  const font = () => page.evaluate(() => {
    const style = getComputedStyle(document.querySelector('.launch-description'));
    return `${style.fontFamily.split(',')[0]} ${getComputedStyle(document.body).fontSize}`;
  });
  await expect.poll(font).toBe('Heebo 16px');
});

test('2 · "סיימתי לדבר" is on screen on the scale card', async ({ page }) => {
  await onboard(page);
  await openCard(page, 'c1_s1');
  const box = await page.locator('button[data-action="complete"]:visible').boundingBox();
  const height = page.viewportSize().height;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
});

test('3 · a double tap on "לבחירת קלף" does not open a card', async ({ page }) => {
  await onboard(page);
  await doubleTap(page, page.locator('[data-action="draw"]:visible'));
  const state = await saved(page);
  expect(state.phase).toBe('draw');
  expect(state.current ?? null).toBeNull();
});

test('3 · a double tap on "סיימתי לדבר" does not open the next card', async ({ page }) => {
  await onboard(page);
  await openCard(page, 'c1_s1');
  // The first press passes the turn; the press that closes the card is the one double-tapped here.
  await tapAction(page, 'complete');
  await page.waitForTimeout(PASS_SETTLE);
  await doubleTap(page, page.locator('[data-action="complete"]:visible'));
  const state = await saved(page);
  expect(state.phase).toBe('draw');
  expect(state.seen).toEqual(['c1_s1']);
});

test('4 · consent from a card keeps an open card in the depth act', async ({ page }) => {
  await onboard(page);
  await openCard(page, 'c1_s1');
  await giveConsent(page, 0, 1);
  await tapAction(page, 'inline-depth-full');
  const depthCard = await openCard(page);
  const depthAct = (await saved(page)).act;
  expect(depthCard).toBeTruthy();

  await jumpToAct(page, 0);
  expect((await saved(page)).current).toBe('c1_s1');

  await giveConsent(page, 0, 1);
  await tapAction(page, 'inline-depth-full');
  const state = await saved(page);
  expect(state.act).toBe(depthAct);
  expect(state.phase).toBe('card');
  expect(state.current).toBe(depthCard);
});

test('5 · the game opens when the History API throws', async ({ page }) => {
  await page.addInitScript(() => {
    const blocked = () => { throw new DOMException('blocked', 'SecurityError'); };
    history.pushState = blocked;
    history.replaceState = blocked;
  });
  await page.goto('/?play=1');
  await expect(page.locator('#app')).toBeVisible();
  await page.goto('/');
  await tapAction(page, 'open-game');
  await expect(page.locator('#app')).toBeVisible();
  await expect(page.locator('#launch')).toBeHidden();
});
