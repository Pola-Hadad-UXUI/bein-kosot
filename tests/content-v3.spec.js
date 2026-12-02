// The content round from docs/RETHINK-2026-12-02.md, part A: back to the first day's need.
// "No right or wrong" holds for not knowing too, the guesses became a mirror and open questions,
// act 3 touches the path, act 5 gives a direction, and the depth act says it is a conversation, not therapy.
const { test, expect } = require('@playwright/test');
const { KEY, tapAction } = require('./helpers');

async function seed(page, extra) {
  const state = { names: ['דנה', 'רוני'], agreed: [true, true, true], pace: 3, address: 'f', screen: 'game', step: 3, act: 0, phase: 'intro', ...extra };
  await page.goto('/');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
  await page.goto('/?play=1');
  await expect(page.locator('#app')).toBeVisible();
}
const seedCard = (page, act, id, extra = {}) => seed(page, { act, phase: 'card', current: id, seen: [id], ...extra });
const SAFETY = 'המשחק הוא שיחה, לא טיפול. אם עלה משהו גדול, מותר לעצור כאן ולתת לו מקום גם אחר כך: לבד, יחד, או עם מישהו שיודע ללוות.';

test.describe('content · the first day\'s need', () => {
  test('no card asks for a guess, and every card has sentence starters', async ({ page }) => {
    await page.goto('/');
    const deck = await page.evaluate(() => window.GAME_DECK.chapters.flatMap(chapter => chapter.cards.map(card => ({ id: card.id, kind: card.kind, starters: (window.CARD_STARTERS[card.id] || []).length }))));
    expect(deck.filter(card => card.kind === 'guess')).toEqual([]);
    expect(deck.filter(card => card.starters < 3).map(card => card.id)).toEqual([]);
    expect(new Set(deck.map(card => card.id)).size).toBe(deck.length);
    for (const id of ['c3_7', 'c5_8']) expect(deck.map(card => card.id)).toContain(id);
  });

  test('a light evening reaches the path and compass cards', async ({ page }) => {
    // The draw offers the first two unseen cards in deck order, so three draws reach only the first four.
    await page.goto('/');
    const firstFour = await page.evaluate(() => Object.fromEntries(window.GAME_DECK.chapters.map(chapter => [chapter.id, chapter.cards.slice(0, 4).map(card => card.id)])));
    for (const id of ['c1_2']) expect(firstFour.ch1).toContain(id);
    for (const id of ['c2_2']) expect(firstFour.ch2).toContain(id);
    for (const id of ['c3_3', 'c3_7', 'c3_5']) expect(firstFour.ch3).toContain(id);
    for (const id of ['c5_8', 'c5_5', 'c5_4']) expect(firstFour.ch5).toContain(id);
  });

  test('the space agreement says that not knowing is a whole answer', async ({ page }) => {
    await page.goto('/');
    await tapAction(page, 'open-game');
    await page.locator('[data-name-index="0"]').fill('דנה');
    await page.locator('[data-name-index="1"]').fill('רוני');
    await page.locator('#setup-form button[type=submit]').tap();
    await expect(page.locator('#setup-form')).toContainText('יש מקום לכל תשובה');
    await expect(page.locator('#setup-form')).toContainText('גם ״עוד לא יודעת״ היא תשובה שלמה.');
  });

  test('the mirror: a conversation card about what the speaker saw, with no options to get right', async ({ page }) => {
    await seedCard(page, 0, 'c1_2');
    const card = page.locator('.open-card');
    await expect(card).toContainText('ראי');
    await expect(card).toContainText('ספרי לי על רגע מהתקופה האחרונה שבו ראית ניצוץ בעיניים שלי.');
    await expect(card).toContainText('קלף שיחה');
    await expect(card.locator('[data-action="pick"]')).toHaveCount(0);
    await expect(card).not.toContainText('נחש');
  });

  test('the address wording follows the mode on the new cards', async ({ page }) => {
    await seedCard(page, 2, 'c3_7', { address: 'm' });
    await expect(page.locator('.open-card')).toContainText('״אני עוד לא יודע״');
    await seedCard(page, 2, 'c3_7', { address: 'x' });
    await expect(page.locator('.open-card')).toContainText('״עוד אין לי תשובה״');
    await seedCard(page, 4, 'c5_4', { address: 'm' });
    await expect(page.locator('.open-card')).toContainText('מה הייתי יכול לעשות השבוע שיעזור לך, בלי לתקן ובלי לדחוף?');
  });

  test('act 3 opens on the path, and act 5 offers a direction, an experiment and support', async ({ page }) => {
    await seed(page, { act: 2, phase: 'intro' });
    await expect(page.locator('.chapter-card')).toContainText('מה מושך, מה מכבה ומה עוד מותר לא לדעת');
    await expect(page.locator('.chapter-card .tag').last()).toHaveText('שיחה · סקאלה · בחירה');
    for (const [id, text] of [['c5_8', 'מכל מה שעלה הערב, מה מושך אותך, גם אם עוד אין לזה שם?'], ['c5_5', 'ניסוי קטן, של עשרים דקות'], ['c5_4', 'בלי לתקן ובלי לדחוף']]) {
      await seedCard(page, 4, id);
      await expect(page.locator('.open-card')).toContainText(text);
    }
  });

  test('the depth gate and the depth dialog both say it is a conversation, not therapy', async ({ page }) => {
    await seed(page, { act: 3, phase: 'intro' });
    await expect(page.locator('.chapter-card .safety-note')).toHaveText(SAFETY);
    await tapAction(page, 'depth-ask');
    await expect(page.locator('.app-dialog .safety-note')).toHaveText(SAFETY);
  });

  test('a save sitting on a former guess card, with its old pick, still opens and plays on', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await seedCard(page, 0, 'c1_2', { selection: { value: 2 }, picks: [{ key: 'c1_2:choice', theme: 'connection', label: 'משהו שיצרתי' }] });
    await expect(page.locator('.open-card')).toContainText('ראי');
    await page.waitForTimeout(650);
    await tapAction(page, 'complete');
    await expect(page.locator('.open-card')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
