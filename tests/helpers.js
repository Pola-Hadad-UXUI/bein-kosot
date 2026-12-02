// Shared steps for the WebKit tests. Taps go through touch, as on the iPad.
const { expect } = require('@playwright/test');

const KEY = 'bein-kosot-table-v3';
// A tap guard ignores reveals for 350ms after a spread is drawn.
const DRAW_SETTLE = 450;
// "לקלף הבא" ignores taps for 600ms after a card is revealed, so the reveal's second tap cannot close it.
const REVEAL_SETTLE = 650;

const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key))?.state, KEY);

async function tapAction(page, action, extra = '') {
  await page.locator(`button[data-action="${action}"]${extra}:visible`).first().tap();
}

async function onboard(page, { names = ['דנה', 'רוני'], pace = 3 } = {}) {
  await tapAction(page, 'open-game');
  await page.locator('[data-name-index="0"]').fill(names[0]);
  await page.locator('[data-name-index="1"]').fill(names[1]);
  await page.locator('#setup-form button[type=submit]').tap();
  for (let i = 0; i < 3; i++) await page.locator(`[data-agreement="${i}"]`).check();
  await page.locator('#setup-form button[type=submit]').tap();
  await page.locator(`input[name=pace][value="${pace}"]`).check();
  await page.locator('#setup-form button[type=submit]').tap();
}

async function drawSpread(page) {
  await tapAction(page, 'draw');
  await page.waitForTimeout(DRAW_SETTLE);
}

// Opens a card by id, or the first offered card when no id is given. Returns its id.
async function openCard(page, id) {
  await drawSpread(page);
  const card = id ? page.locator(`button[data-action="reveal"][data-id="${id}"]`) : page.locator('button[data-action="reveal"]:visible').first();
  const cardId = await card.getAttribute('data-id');
  await card.tap();
  await expect(page.locator('.open-card')).toHaveCount(1);
  return cardId;
}

// One press of "לקלף הבא" closes the card, once the reveal guard has passed.
async function finishCard(page) {
  await page.waitForTimeout(REVEAL_SETTLE);
  await tapAction(page, 'complete');
  await page.waitForTimeout(DRAW_SETTLE);
}

async function jumpToAct(page, index) {
  // The acts are listed in the menu drawer.
  const target = page.locator(`button[data-action="jump-ask"][data-index="${index}"]:visible`);
  if (!(await target.count())) await tapAction(page, 'rail');
  await tapAction(page, 'jump-ask', `[data-index="${index}"]`);
  await tapAction(page, 'jump');
}

async function giveConsent(page, ...sides) {
  for (const side of sides) await page.locator(`[data-inline-depth-choice="${side}"]`).tap();
}

async function doubleTap(page, locator) {
  const box = await locator.boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(120);
  await page.touchscreen.tap(x, y);
  await page.waitForTimeout(100);
}

async function seed(page, value) {
  await page.evaluate(([key, stored]) => localStorage.setItem(key, stored), [KEY, value]);
  await page.reload();
}

module.exports = { KEY, REVEAL_SETTLE, saved, tapAction, onboard, drawSpread, openCard, finishCard, jumpToAct, giveConsent, doubleTap, seed };
