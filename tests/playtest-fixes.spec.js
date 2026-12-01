// Fixes from the simulated playtest (four couples, full evenings): docs/PLAYTEST-STORY.md.
const { test, expect } = require('@playwright/test');
const { KEY, PASS_SETTLE, saved, tapAction, onboard, openCard, finishCard, giveConsent, doubleTap } = require('./helpers');

const complete = page => page.locator('button[data-action="complete"]:visible');
const speaker = page => page.locator('.role-speaker bdi');

async function seedCard(page, extra = {}) {
  const state = {
    names: ['דנה', 'רוני'], agreed: [true, true, true], pace: 5, address: 'f', screen: 'game', step: 3,
    act: 0, phase: 'card', current: 'c1_1', seen: ['c1_1'], ...extra,
  };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
  await page.goto('/?play=1');
  await expect(page.locator('.open-card')).toHaveCount(1);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test.describe('F1 · both partners answer each card', () => {
  test('the first press passes the turn on the same card', async ({ page }) => {
    await onboard(page);
    const card = await openCard(page);
    await expect(speaker(page)).toHaveText('דנה');
    await expect(complete(page)).toHaveText('סיימתי לדבר');
    await complete(page).tap();
    const state = await saved(page);
    expect(state.phase).toBe('card');
    expect(state.current).toBe(card);
    expect(state.turn).toBe(1);
    expect(state.spoke).toBe(1);
    expect(state.count).toBe(0);
    await expect(speaker(page)).toHaveText('רוני');
    await expect(complete(page)).toHaveText('סיימנו · לקלף הבא');
    await expect(page.locator('#announcement')).toHaveText('התור של רוני');
    await expect(page.locator('#announcement')).toHaveAttribute('role', 'status');
  });

  test('the second press closes the card, and the openers alternate between cards', async ({ page }) => {
    await onboard(page);
    const first = await openCard(page);
    await finishCard(page);
    let state = await saved(page);
    expect(state.phase).toBe('draw');
    expect(state.count).toBe(1);
    expect(state.seen).toContain(first);
    expect(state.spoke).toBe(0);
    // Dana opened the first card, so Roni opens the second.
    await page.locator('button[data-action="reveal"]:visible').first().tap();
    await expect(speaker(page)).toHaveText('רוני');
    await expect(complete(page)).toHaveText('סיימתי לדבר');
    await finishCard(page);
    await page.locator('button[data-action="reveal"]:visible').first().tap();
    await expect(speaker(page)).toHaveText('דנה');
    state = await saved(page);
    expect(state.count).toBe(2);
  });

  test('a double tap on the first press does not close the card', async ({ page }) => {
    await onboard(page);
    const card = await openCard(page, 'c1_s1');
    await doubleTap(page, complete(page));
    const state = await saved(page);
    expect(state.phase).toBe('card');
    expect(state.current).toBe(card);
    expect(state.spoke).toBe(1);
    expect(state.count).toBe(0);
    // Once the guard has passed, the next press closes it.
    await page.waitForTimeout(PASS_SETTLE);
    await complete(page).tap();
    expect((await saved(page)).phase).toBe('draw');
  });

  test('"להחליף תור" flips the turn without counting as speaking', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'turn');
    let state = await saved(page);
    expect(state.turn).toBe(1);
    expect(state.spoke).toBe(0);
    await expect(complete(page)).toHaveText('סיימתי לדבר');
    await complete(page).tap();
    state = await saved(page);
    expect(state.spoke).toBe(1);
    expect(state.turn).toBe(0);
    await tapAction(page, 'turn');
    expect((await saved(page)).spoke).toBe(1);
    await expect(complete(page)).toHaveText('סיימנו · לקלף הבא');
  });

  test('the second speaker is still up after a reload', async ({ page }) => {
    await seedCard(page);
    await complete(page).tap();
    await page.reload();
    await expect(page.locator('.open-card')).toHaveCount(1);
    await expect(complete(page)).toHaveText('סיימנו · לקלף הבא');
    await expect(speaker(page)).toHaveText('רוני');
  });

  test('a skip after the turn passed starts the next card fresh', async ({ page }) => {
    await seedCard(page);
    await complete(page).tap();
    await tapAction(page, 'skip');
    await page.waitForTimeout(450);
    const state = await saved(page);
    expect(state.spoke).toBe(0);
    expect(state.count).toBe(0);
  });
});

test.describe('F2 · depth consent says where it leads', () => {
  test('the explanation names the separate act, and two checks announce the way on', async ({ page }) => {
    await seedCard(page);
    await expect(page.locator('.inline-depth > p').first())
      .toHaveText('שכבת העומק היא מערכה נפרדת, עם שאלות אישיות יותר. עוברים אליה רק אם שני הצדדים מסמנים, ואפשר לחזור לכאן מהמפה.');
    await giveConsent(page, 0, 1);
    await expect(page.locator('#announcement')).toHaveText('שני הצדדים מסכימים. אפשר לעבור לשכבת העומק.');
    const link = page.locator('button[data-action="inline-depth-full"]');
    await expect(link).toBeEnabled();
    await expect(link).toBeInViewport();
    // Still a separate tap: nothing has moved yet.
    expect((await saved(page)).act).toBe(0);
  });
});

test.describe('F3 · the deck count respects the pace', () => {
  test('counts only the cards left before the checkpoint, and hides at none', async ({ page }) => {
    await seedCard(page, { pace: 3, count: 0 });
    // The deck is hidden in portrait; its count is still checked as text.
    const count = page.locator('.deck-count');
    await expect(count).toHaveText('עוד 2 קלפים במערכה');
    await seedCard(page, { pace: 3, count: 1 });
    await expect(count).toHaveText('עוד קלף אחד במערכה');
    await seedCard(page, { pace: 3, count: 2 });
    await expect(count).toHaveCount(0);
  });
});

test('F4 · the pause says the evening is saved', async ({ page }) => {
  await seedCard(page);
  await tapAction(page, 'pause');
  await expect(page.locator('#app-dialog')).toContainText('אפשר גם לסגור את המסך. הכול נשמר בדפדפן הזה, וממשיכים בדיוק מאותו קלף.');
});

test('F5 · consent rows under the card stay on one line', async ({ page }) => {
  const long = 'Alexandra-Konstantinopoulou';
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state: {
    names: [long, 'אלכסנדרהמלכהשלהשולחןהגדול'], agreed: [true, true, true], screen: 'game', step: 3,
    act: 0, phase: 'card', current: 'c1_1', seen: ['c1_1'],
  } })]);
  await page.goto('/?play=1');
  const rows = page.locator('.inline-depth .agreement');
  await expect(rows).toHaveCount(2);
  for (const row of await rows.all()) {
    const box = await row.boundingBox();
    expect(box.height).toBeLessThanOrEqual(48);
    await expect(row.locator('.sr-only')).toHaveText(' · מתאים לי להעמיק');
  }
  const name = rows.first().locator('.consent-name');
  expect(await name.evaluate(element => getComputedStyle(element).textOverflow)).toBe('ellipsis');
  await expect(rows.first().locator('input')).toHaveAccessibleName(`${long} · מתאים לי להעמיק`);
});

test('F6 · a notice never covers the action row', async ({ page }) => {
  await seedCard(page, { current: 'c1_s1', seen: ['c1_s1'] });
  await tapAction(page, 'turn');
  const notice = page.locator('#announcement');
  await expect(notice).toHaveClass(/shown/);
  await expect(notice).toHaveAttribute('role', 'status');
  const a = await notice.boundingBox();
  const b = await page.locator('.stage-actions').boundingBox();
  const overlaps = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
  expect(overlaps).toBe(false);
});
