// Regression tests for the five must-fix items in docs/REVIEW-2026-11-30.md.
const { test, expect } = require('@playwright/test');

const KEY = 'bein-kosot-table-v3';
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key))?.state, KEY);

async function tapAction(page, action, extra = '') {
  await page.locator(`button[data-action="${action}"]${extra}:visible`).first().tap();
}

async function onboard(page) {
  await tapAction(page, 'open-game');
  await page.locator('[data-name-index="0"]').fill('דנה');
  await page.locator('[data-name-index="1"]').fill('רוני');
  await page.locator('#setup-form button[type=submit]').tap();
  for (let i = 0; i < 3; i++) await page.locator(`[data-agreement="${i}"]`).check();
  await page.locator('#setup-form button[type=submit]').tap();
  await page.locator('input[name=pace][value="5"]').check();
  await page.locator('#setup-form button[type=submit]').tap();
}

async function openCard(page, id) {
  await tapAction(page, 'draw');
  await page.waitForTimeout(400);
  await tapAction(page, 'reveal', `[data-id="${id}"]`);
  await expect(page.locator('.open-card')).toHaveCount(1);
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

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('1 · Heebo stays the font inside the Artifact skeleton', async ({ page }) => {
  // The Artifact tool puts this reset before the page's own styles.
  await page.route('**/', async route => {
    const response = await route.fetch();
    const body = (await response.text()).replace('<head>', '<head><style>body{margin:0;font:14px system-ui}</style>');
    await route.fulfill({ response, body });
  });
  await page.goto('/');
  const font = await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector('.launch-description'));
    return { family: style.fontFamily, body: getComputedStyle(document.body).fontSize };
  });
  expect(font.family).toContain('Heebo');
  expect(font.body).toBe('16px');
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
  await doubleTap(page, page.locator('[data-action="complete"]:visible'));
  const state = await saved(page);
  expect(state.phase).toBe('draw');
  expect(state.seen).toEqual(['c1_s1']);
});

test('4 · consent from a card keeps an open card in the depth act', async ({ page }) => {
  await onboard(page);
  await openCard(page, 'c1_s1');
  await page.locator('[data-inline-depth-choice="0"]').tap();
  await page.locator('[data-inline-depth-choice="1"]').tap();
  await tapAction(page, 'inline-depth-full');
  await tapAction(page, 'draw');
  await page.waitForTimeout(400);
  await page.locator('button[data-action="reveal"]:visible').first().tap();
  const depthCard = (await saved(page)).current;
  const depthAct = (await saved(page)).act;
  expect(depthCard).toBeTruthy();

  // The act map is a side rail in landscape and a toggle in portrait.
  const jumpToFirst = page.locator('button[data-action="jump-ask"][data-index="0"]:visible');
  if (!(await jumpToFirst.count())) await tapAction(page, 'rail');
  await tapAction(page, 'jump-ask', '[data-index="0"]');
  await tapAction(page, 'jump');
  expect((await saved(page)).current).toBe('c1_s1');

  await page.locator('[data-inline-depth-choice="0"]').tap();
  await page.locator('[data-inline-depth-choice="1"]').tap();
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
