// Layout and type rules from docs/DESIGN-BRIEF.md ("קבלה"), checked on the core loop.
const { test, expect } = require('@playwright/test');
const { KEY, tapAction, drawSpread } = require('./helpers');

// Every card type, seeded straight into an open card: [type, act index, card id, extra state].
const CARDS = [
  ['spectrum', 0, 'c1_s1'],
  ['question', 0, 'c1_1'],
  ['guess', 0, 'c1_2'],
  ['wordpick', 0, 'c1_4'],
  ['imagery', 1, 'c2_img1'],
  ['relief', 3, 'c4_b1', { depth: 'full' }],
  ['deep', 3, 'c4_1', { depth: 'full' }],
  ['soft', 3, 'c4_1', { depth: 'soft', soften: true }],
];
const SIZES = [
  { width: 1024, height: 768 },
  { width: 1024, height: 1366 },
  { width: 820, height: 1180 },
  { width: 1366, height: 1024 },
];
// The primary action's color, `color/action`.
const ACTION = 'rgb(225, 234, 179)';

async function seedGame(page, extra) {
  const state = {
    names: ['דנה', 'רוני'], agreed: [true, true, true], pace: 5, address: 'f', screen: 'game', step: 3,
    act: 0, phase: 'intro', ...extra,
  };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
  await page.goto('/?play=1');
  await expect(page.locator('#app')).toBeVisible();
}

const seedCard = (page, [, act, id, extra = {}]) => seedGame(page, { act, phase: 'card', current: id, seen: [id], ...extra });

const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

// Visible elements that carry the primary style.
const primaries = page => page.evaluate(action => [...document.querySelectorAll('body *')].filter(element => {
  if (!element.getClientRects().length) return false;
  const style = getComputedStyle(element);
  return style.visibility !== 'hidden' && style.backgroundColor === action;
}).map(element => element.textContent.trim()), ACTION);

// Visible text set smaller than 14px or heavier than Bold 700.
const typeViolations = page => page.evaluate(() => {
  const found = [];
  let checked = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent.trim();
    const element = walker.currentNode.parentElement;
    if (!text || !element) continue;
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    if (box.width <= 1 || box.height <= 1 || style.visibility === 'hidden' || !element.getClientRects().length) continue;
    if (element.closest('[hidden], .sr-only, .skip-link, noscript')) continue;
    checked++;
    const size = parseFloat(style.fontSize);
    const weight = Number(style.fontWeight);
    if (size < 14 || weight > 700) found.push(`${text.slice(0, 30)} · ${size}px · ${weight}`);
  }
  // An empty screen would pass vacuously.
  if (checked < 3) found.push(`only ${checked} visible text nodes`);
  return found;
});

test.describe('no horizontal scroll', () => {
  for (const size of SIZES) {
    test(`${size.width}×${size.height} · gate, draw and every card`, async ({ page }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
      await page.setViewportSize(size);
      await page.goto('/');
      await seedGame(page, {});
      expect(await overflow(page), 'gate').toBeLessThanOrEqual(0);
      await drawSpread(page);
      expect(await overflow(page), 'draw').toBeLessThanOrEqual(0);
      for (const card of CARDS) {
        await seedCard(page, card);
        expect(await overflow(page), card[0]).toBeLessThanOrEqual(0);
      }
    });
  }
});

test('the primary action is fully on screen at 1024×768 on every card type', async ({ page }, info) => {
  test.skip(info.project.name !== 'ipad-landscape', 'a landscape rule');
  await page.goto('/');
  for (const card of CARDS) {
    await seedCard(page, card);
    const box = await page.locator('button[data-action="complete"]:visible').boundingBox();
    expect(box, card[0]).not.toBeNull();
    expect(box.y, card[0]).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, card[0]).toBeLessThanOrEqual(768);
    expect(box.x, card[0]).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, card[0]).toBeLessThanOrEqual(1024);
  }
});

test('no visible text under 14px or above Bold 700', async ({ page }) => {
  await page.goto('/');
  expect(await typeViolations(page), 'launch').toEqual([]);
  await seedGame(page, {});
  expect(await typeViolations(page), 'gate').toEqual([]);
  await drawSpread(page);
  expect(await typeViolations(page), 'draw').toEqual([]);
  for (const card of CARDS) {
    await seedCard(page, card);
    expect(await typeViolations(page), card[0]).toEqual([]);
  }
  await seedCard(page, CARDS[0]);
  await tapAction(page, 'hint');
  await tapAction(page, 'starter', '[data-index="0"]');
  await page.locator('#spectrum').fill('90');
  expect(await typeViolations(page), 'card with starters and a choice').toEqual([]);
  await tapAction(page, 'rail');
  expect(await typeViolations(page), 'map').toEqual([]);
});

test.describe('one primary action per screen', () => {
  test('gate, card types, checkpoint and bridge show exactly one', async ({ page }) => {
    await page.goto('/');
    const screens = [
      ['gate', { phase: 'intro' }],
      ['depth gate', { act: 3, phase: 'intro' }],
      ['depth gate after consent', { act: 3, phase: 'intro', depth: 'full' }],
      ['checkpoint', { phase: 'checkpoint', seen: ['c1_s1'] }],
      ['bridge', { act: 3, phase: 'bridge', depth: 'full', seen: ['c4_1'] }],
    ];
    for (const [name, extra] of screens) {
      await seedGame(page, extra);
      expect(await primaries(page), name).toHaveLength(1);
    }
    for (const card of CARDS) {
      await seedCard(page, card);
      expect(await primaries(page), card[0]).toEqual(['סיימתי לדבר']);
    }
  });

  test('the draw has no competing primary: the card backs are the choice', async ({ page }) => {
    await page.goto('/');
    await seedGame(page, {});
    await drawSpread(page);
    expect((await primaries(page)).length).toBeLessThanOrEqual(1);
    await expect(page.locator('button[data-action="reveal"]:visible')).toHaveCount(2);
  });
});

test('the map opens over the table at every size and closes again', async ({ page }) => {
  await page.goto('/');
  await seedCard(page, CARDS[0]);
  const rail = page.locator('#game-rail');
  await expect(rail).toBeHidden();
  const toggle = page.locator('#site-header button[data-action="rail"]');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.tap();
  await expect(rail).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const box = await rail.boundingBox();
  const width = page.viewportSize().width;
  expect(box.width).toBeLessThanOrEqual(320);
  // RTL: the start side is the right edge.
  expect(Math.round(box.x + box.width)).toBe(width);
  await page.keyboard.press('Escape');
  await expect(rail).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('at 1024×768 every card fits above the action row, answer area included', async ({ page }, info) => {
  test.skip(info.project.name !== 'ipad-landscape', 'a short landscape rule');
  await page.goto('/');
  for (const card of CARDS) {
    await seedCard(page, card);
    const name = card[0];
    expect(await page.evaluate(() => scrollY), name).toBe(0);
    const cardBox = await page.locator('.open-card').boundingBox();
    const actions = await page.locator('.stage-actions').boundingBox();
    expect(cardBox.y, name).toBeGreaterThanOrEqual(0);
    expect(cardBox.y + cardBox.height, name).toBeLessThanOrEqual(actions.y);
    expect(actions.y + actions.height, name).toBeLessThanOrEqual(768);
    if (await page.locator('.open-card .widget').count()) {
      const answer = await page.locator('.open-card :is(#spectrum, .widget-options)').boundingBox();
      expect(answer.y, name).toBeGreaterThanOrEqual(cardBox.y);
      expect(answer.y + answer.height, name).toBeLessThanOrEqual(actions.y);
    }
  }
});

// Phase 2 screens: the opening steps, the summary, the dialogs and the map.
async function seedOnboard(page, step) {
  const state = { names: ['דנה', 'רוני'], agreed: [step > 2, step > 2, step > 2], screen: 'onboard', step };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
  await page.goto('/?play=1');
  await expect(page.locator('#setup-form')).toBeVisible();
}

const seedSummary = page => seedGame(page, {
  screen: 'summary', act: 4, seen: ['c1_s1', 'c1_4'],
  picks: [{ key: 'c1_s1:choice', theme: 'calm', label: 'תנועה והתחדשות' }, { key: 'c1_4:choice', theme: 'curiosity', label: 'סקרנות' }],
  notes: ['להמשיך לדבר על הקצב של השבוע', 'רגע קטן שכדאי לזכור'],
});

// Visible elements with the primary style inside the open dialog.
const inDialog = page => page.evaluate(action => [...document.querySelectorAll('#app-dialog *')].filter(element =>
  element.getClientRects().length && getComputedStyle(element).backgroundColor === action).length, ACTION);

// Opens each dialog from the table and runs a check on it. Escape closes it again.
async function eachDialog(page, check) {
  const openers = [
    ['pause', () => tapAction(page, 'pause')],
    ['note', () => tapAction(page, 'note')],
    ['language', async () => { await tapAction(page, 'rail'); await tapAction(page, 'language'); }],
    ['notes', async () => { await tapAction(page, 'rail'); await tapAction(page, 'notes'); }],
    ['finish', async () => { await tapAction(page, 'rail'); await tapAction(page, 'finish-ask'); }],
    ['jump', async () => { await tapAction(page, 'rail'); await tapAction(page, 'jump-ask', '[data-index="2"]'); }],
    ['depth', async () => { await seedGame(page, { act: 3, phase: 'intro' }); await tapAction(page, 'depth-ask'); }],
    ['reset', async () => { await seedSummary(page); await tapAction(page, 'reset-ask'); }],
  ];
  for (const [name, open] of openers) {
    await seedCard(page, CARDS[0]);
    await open();
    await expect(page.locator('#app-dialog'), name).toBeVisible();
    await check(name);
    await page.keyboard.press('Escape');
    await expect(page.locator('#app-dialog'), name).toBeHidden();
  }
}

test.describe('phase 2 screens', () => {
  for (const size of SIZES) {
    test(`${size.width}×${size.height} · no horizontal scroll on the opening, summary, map and dialogs`, async ({ page }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
      await page.setViewportSize(size);
      await page.goto('/');
      for (const step of [1, 2, 3]) {
        await seedOnboard(page, step);
        expect(await overflow(page), `step ${step}`).toBeLessThanOrEqual(0);
      }
      await seedSummary(page);
      expect(await overflow(page), 'summary').toBeLessThanOrEqual(0);
      await seedCard(page, CARDS[0]);
      await tapAction(page, 'rail');
      expect(await overflow(page), 'map').toBeLessThanOrEqual(0);
      await eachDialog(page, async name => {
        expect(await overflow(page), name).toBeLessThanOrEqual(0);
        const box = await page.locator('#app-dialog').boundingBox();
        expect(box.x, name).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width, name).toBeLessThanOrEqual(size.width);
        expect(box.width, name).toBeLessThanOrEqual(480);
      });
    });
  }

  test('no visible text under 14px or above Bold 700', async ({ page }) => {
    await page.goto('/');
    for (const step of [1, 2, 3]) {
      await seedOnboard(page, step);
      expect(await typeViolations(page), `step ${step}`).toEqual([]);
    }
    await seedSummary(page);
    expect(await typeViolations(page), 'summary').toEqual([]);
    await seedGame(page, { act: 2, phase: 'card', current: 'c3_1', seen: ['c3_1'], completed: ['ch1', 'ch2'] });
    await tapAction(page, 'rail');
    expect(await typeViolations(page), 'map').toEqual([]);
    await eachDialog(page, async name => expect(await typeViolations(page), name).toEqual([]));
  });

  test('one primary action on each opening step, the summary and each dialog', async ({ page }) => {
    await page.goto('/');
    for (const step of [1, 2, 3]) {
      await seedOnboard(page, step);
      expect(await primaries(page), `step ${step}`).toHaveLength(1);
    }
    await seedSummary(page);
    expect(await primaries(page), 'summary').toEqual(['להעתיק את הסיכום']);
    await eachDialog(page, async name => expect(await inDialog(page), name).toBe(1));
  });

  test('the map marks the current act and the completed ones', async ({ page }) => {
    await page.goto('/');
    await seedGame(page, { act: 2, phase: 'card', current: 'c3_1', seen: ['c3_1'], completed: ['ch1'] });
    await tapAction(page, 'rail');
    const current = page.locator('#game-rail .chapter-item[aria-current="step"]');
    await expect(current).toHaveCount(1);
    await expect(current).toContainText('המערכה הנוכחית');
    await expect(page.locator('#game-rail .chapter-item[data-status="done"]')).toContainText('הסתיימה');
  });
});
