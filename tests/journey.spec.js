// The evening as a couple plays it: product decisions from docs/REVIEW-2026-11-30.md.
const { test, expect } = require('@playwright/test');
const { KEY, saved, tapAction, onboard, drawSpread, openCard, jumpToAct, giveConsent, seed } = require('./helpers');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test.describe('opening', () => {
  test('a first visit leads to the names step', async ({ page }) => {
    await expect(page.locator('.launch-start')).toHaveText('להתחיל יחד');
    await expect(page.locator('.launch-new')).toBeHidden();
    await tapAction(page, 'open-game');
    await expect(page.locator('[data-name-index="0"]')).toBeVisible();
  });

  test('an empty opening save counts as a new game', async ({ page }) => {
    await seed(page, JSON.stringify({ version: 1, state: { screen: 'onboard', step: 1, names: ['', ''], address: 'f', agreed: [false, false, false], pace: 5 } }));
    await expect(page.locator('.launch-start')).toHaveText('להתחיל יחד');
    await expect(page.locator('.launch-new')).toBeHidden();
  });

  test('a save from step 0 continues at the names step', async ({ page }) => {
    await seed(page, JSON.stringify({ version: 1, state: { screen: 'onboard', step: 0, names: ['דנה', ''], address: 'f' } }));
    await expect(page.locator('.launch-start')).toHaveText('להמשיך במשחק');
    await tapAction(page, 'open-game');
    await expect(page.locator('[data-name-index="0"]')).toHaveValue('דנה');
  });

  test('a corrupt save does not lock the launch screen', async ({ page }) => {
    await seed(page, '{not json');
    await expect(page.locator('.launch-start')).toBeEnabled();
    await tapAction(page, 'open-game');
    await expect(page.locator('[data-name-index="0"]')).toBeVisible();
  });

  test('a long Hebrew name without spaces does not overflow', async ({ page }) => {
    const long = 'אלכסנדרהמלכהשלהשולחןהגדולביותר';
    await onboard(page, { names: [long, long] });
    await openCard(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

test.describe('gate and draw', () => {
  test('each act opens at its gate, and drawing takes a separate tap', async ({ page }) => {
    await onboard(page);
    expect((await saved(page)).phase).toBe('intro');
    await expect(page.locator('button[data-action="reveal"]')).toHaveCount(0);
    await drawSpread(page);
    const state = await saved(page);
    expect(state.phase).toBe('draw');
    expect(state.offered).toHaveLength(2);
    expect(state.offered.some(id => state.seen.includes(id))).toBe(false);
  });

  test('a card that was seen is not offered again', async ({ page }) => {
    await onboard(page);
    const first = await openCard(page);
    await tapAction(page, 'complete');
    await page.waitForTimeout(450);
    const state = await saved(page);
    expect(state.offered).not.toContain(first);
  });
});

test.describe('returning to a saved card', () => {
  test('an open card survives a reload, the launch screen and the map', async ({ page }) => {
    await onboard(page);
    const card = await openCard(page);

    await page.reload();
    await expect(page.locator('.open-card')).toHaveCount(1);
    expect((await saved(page)).current).toBe(card);

    await page.goBack();
    await expect(page.locator('#launch')).toBeVisible();
    await expect(page.locator('.launch-start')).toHaveText('להמשיך במשחק');
    await tapAction(page, 'open-game');
    await expect(page.locator('.open-card')).toHaveCount(1);
    expect((await saved(page)).current).toBe(card);

    await jumpToAct(page, 1);
    expect((await saved(page)).act).toBe(1);
    await jumpToAct(page, 0);
    await expect(page.locator('.open-card')).toHaveCount(1);
    expect((await saved(page)).current).toBe(card);
  });
});

test.describe('double consent for depth', () => {
  test('needs both sides, locks again, and moves only on a separate tap', async ({ page }) => {
    await onboard(page);
    await openCard(page);
    const go = page.locator('button[data-action="inline-depth-full"]');
    await expect(go).toBeDisabled();
    await giveConsent(page, 0);
    await expect(go).toBeDisabled();
    await giveConsent(page, 1);
    await expect(go).toBeEnabled();
    await giveConsent(page, 0);
    await expect(go).toBeDisabled();
    await giveConsent(page, 0);
    expect((await saved(page)).act).toBe(0);
    await go.tap();
    const state = await saved(page);
    expect(state.depth).toBe('full');
    expect(state.phase).toBe('intro');
  });

  test('a consent draft belongs to its card', async ({ page }) => {
    await onboard(page);
    await openCard(page);
    await giveConsent(page, 0);
    await tapAction(page, 'complete');
    // Finishing a card lays out the next spread directly.
    await page.waitForTimeout(450);
    await page.locator('button[data-action="reveal"]:visible').first().tap();
    await expect(page.locator('.open-card')).toHaveCount(1);
    await expect(page.locator('[data-inline-depth-choice="0"]')).not.toBeChecked();
  });

  test('an agreed depth survives a reload', async ({ page }) => {
    await onboard(page);
    await openCard(page);
    await giveConsent(page, 0, 1);
    await tapAction(page, 'inline-depth-full');
    await page.reload();
    expect((await saved(page)).depth).toBe('full');
    await expect(page.locator('button[data-action="draw"]:visible')).toHaveCount(1);
  });
});

test.describe('pace, skip and reset', () => {
  test('the pace sets the stop, and a skip is not counted', async ({ page }) => {
    await onboard(page, { pace: 3 });
    await openCard(page);
    await tapAction(page, 'skip');
    await page.waitForTimeout(450);
    expect((await saved(page)).count).toBe(0);
    for (let i = 0; i < 3; i++) {
      if ((await saved(page)).phase !== 'card') {
        await page.locator('button[data-action="reveal"]:visible').first().tap();
      }
      await tapAction(page, 'complete');
      await page.waitForTimeout(450);
    }
    const state = await saved(page);
    expect(state.count).toBe(3);
    expect(state.phase).toBe('checkpoint');
  });

  test('a new game from the launch screen clears everything', async ({ page }) => {
    await onboard(page);
    await openCard(page);
    await page.goBack();
    await tapAction(page, 'reset-ask');
    await tapAction(page, 'reset');
    await expect(page.locator('[data-name-index="0"]')).toHaveValue('');
    const state = await saved(page);
    expect(state.seen ?? []).toEqual([]);
    expect(state.current ?? null).toBeNull();
  });
});
