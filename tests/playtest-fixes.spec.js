// Fixes from the simulated playtest (four couples, full evenings): docs/PLAYTEST-STORY.md.
const { test, expect } = require('@playwright/test');
const { KEY, REVEAL_SETTLE, saved, tapAction, onboard, openCard, finishCard, giveConsent, doubleTap } = require('./helpers');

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

// V2 replaces the two-press flow: one press of "לקלף הבא" closes the card, and the turn toggle lets the partner answer.
const invite = page => page.locator('.stage-actions .turn-hint');

test.describe('F1 · both partners answer each card', () => {
  test('the hint invites the partner, and tapping their name passes the turn on the same card', async ({ page }) => {
    await onboard(page);
    const card = await openCard(page);
    await expect(speaker(page)).toHaveText('דנה');
    await expect(complete(page)).toHaveText('לקלף הבא');
    // V2.1: the invitation waits for a first answer, here a sentence starter chosen on the screen.
    await expect(invite(page)).toBeHidden();
    await tapAction(page, 'hint');
    await tapAction(page, 'starter', '[data-index="0"]');
    await expect(invite(page)).toHaveText('גם רוני רוצה לענות? נגעו בשם שלה.');
    await tapAction(page, 'turn');
    const state = await saved(page);
    expect(state.phase).toBe('card');
    expect(state.current).toBe(card);
    expect(state.turn).toBe(1);
    expect(state.spoke).toBe(1);
    expect(state.count).toBe(0);
    await expect(speaker(page)).toHaveText('רוני');
    await expect(invite(page)).toBeHidden();
    await expect(complete(page)).toHaveText('לקלף הבא');
    await expect(page.locator('#announcement')).toHaveText('התור של רוני');
    await expect(page.locator('#announcement')).toHaveAttribute('role', 'status');
  });

  test('one press closes the card, and the openers alternate between cards', async ({ page }) => {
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
    await expect(invite(page)).toBeHidden();
    await tapAction(page, 'hint');
    await tapAction(page, 'starter', '[data-index="0"]');
    await expect(invite(page)).toHaveText('גם דנה רוצה לענות? נגעו בשם שלה.');
    await finishCard(page);
    await page.locator('button[data-action="reveal"]:visible').first().tap();
    await expect(speaker(page)).toHaveText('דנה');
    state = await saved(page);
    expect(state.count).toBe(2);
  });

  test('the next card goes to the partner who did not open this one, whoever answered last', async ({ page }) => {
    await seedCard(page);
    // Dana opened; Roni takes the turn on the same card, and the card closes while it is Roni's.
    await tapAction(page, 'turn');
    expect((await saved(page)).turn).toBe(1);
    await page.waitForTimeout(REVEAL_SETTLE);
    await complete(page).tap();
    const state = await saved(page);
    expect(state.phase).toBe('draw');
    expect(state.count).toBe(1);
    expect(state.turn).toBe(1);
  });

  test('a press right after the reveal does not close the card', async ({ page }) => {
    await onboard(page);
    const card = await openCard(page, 'c1_s1');
    await complete(page).tap();
    let state = await saved(page);
    expect(state.phase).toBe('card');
    expect(state.current).toBe(card);
    expect(state.count).toBe(0);
    // Once the guard has passed, one press closes it.
    await page.waitForTimeout(REVEAL_SETTLE);
    await complete(page).tap();
    state = await saved(page);
    expect(state.phase).toBe('draw');
    expect(state.count).toBe(1);
  });

  test('taking the turn back does not bring the invitation back', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'turn');
    let state = await saved(page);
    expect(state.turn).toBe(1);
    expect(state.spoke).toBe(1);
    await tapAction(page, 'turn');
    state = await saved(page);
    expect(state.turn).toBe(0);
    expect(state.spoke).toBe(1);
    await expect(invite(page)).toBeHidden();
    await expect(complete(page)).toHaveText('לקלף הבא');
  });

  test('the second speaker is still up after a reload', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'turn');
    await page.reload();
    await expect(page.locator('.open-card')).toHaveCount(1);
    await expect(speaker(page)).toHaveText('רוני');
    await expect(invite(page)).toBeHidden();
    await expect(page.locator('.turn-toggle [aria-checked="true"]')).toHaveText(/רוני/);
  });

  test('a save from the two-press version keeps its turn and its opener', async ({ page }) => {
    // v6 saved spoke: 1 after the opener (Dana) passed the turn to Roni.
    await seedCard(page, { turn: 1, spoke: 1 });
    await expect(speaker(page)).toHaveText('רוני');
    await expect(invite(page)).toBeHidden();
    await page.waitForTimeout(REVEAL_SETTLE);
    await complete(page).tap();
    // Dana opened that card, so Roni opens the next one.
    expect((await saved(page)).turn).toBe(1);
  });

  test('a skip after the turn passed starts the next card fresh', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'turn');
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
    // The explanation waits in "מה זה אומר?", folded by default.
    const more = page.locator('.inline-depth details.consent-more');
    await expect(more).not.toHaveAttribute('open', '');
    await expect(more.locator('summary')).toHaveText('מה זה אומר?');
    await more.locator('summary').tap();
    await expect(more.locator('p'))
      .toHaveText('שכבת העומק היא מערכה נפרדת, עם שאלות אישיות יותר. עוברים אליה רק אם שני הצדדים מסמנים, ואפשר לחזור לכאן מהתפריט.');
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
