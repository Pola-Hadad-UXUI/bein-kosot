// V2 · a light, full-screen app (docs/DESIGN-BRIEF-V2.md, docs/FEEDBACK-2026-12-01.md, docs/COPY-V2.md).
// Both projects run every test, so each rule holds at 1024×768 and at 1024×1366.
const { test, expect } = require('@playwright/test');
const { KEY, REVEAL_SETTLE, saved, tapAction, onboard, drawSpread, openCard } = require('./helpers');

const NAMES = ['דנה', 'רוני'];

async function seed(page, extra) {
  const state = { names: NAMES, agreed: [true, true, true], pace: 3, address: 'f', screen: 'game', step: 3, act: 0, phase: 'intro', ...extra };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
  await page.goto('/?play=1');
  await expect(page.locator('#app')).toBeVisible();
}

const seedCard = (page, extra = {}) => seed(page, { phase: 'card', current: 'c1_s1', seen: ['c1_s1'], ...extra });
const seedSummary = page => seed(page, {
  screen: 'summary', act: 4, seen: ['c1_s1', 'c1_4'], completed: ['ch1', 'ch2', 'ch3', 'ch4', 'ch5'],
  picks: [{ key: 'c1_s1:choice', theme: 'calm', label: 'תנועה והתחדשות' }],
  notes: ['להמשיך לדבר על הקצב של השבוע'],
});

// G1 · G5: the page itself never scrolls, in either direction.
const pageScroll = page => page.evaluate(() => ({
  down: document.documentElement.scrollHeight - innerHeight,
  across: document.documentElement.scrollWidth - innerWidth,
  body: document.body.scrollHeight - innerHeight,
}));

async function expectNoPageScroll(page, name) {
  const scroll = await pageScroll(page);
  expect(scroll.down, `${name} · page height`).toBeLessThanOrEqual(0);
  expect(scroll.body, `${name} · body height`).toBeLessThanOrEqual(0);
  expect(scroll.across, `${name} · page width`).toBeLessThanOrEqual(0);
}

// The primary style: an ink-filled control. A pressed answer tile or the active turn is a selection, not an action.
const primaries = (page, scope = 'body') => page.evaluate(selector => [...document.querySelectorAll(`${selector} button`)].filter(element => {
  if (!element.getClientRects().length || element.closest('[inert]')) return false;
  if (element.matches('[aria-pressed="true"], [aria-checked="true"]')) return false;
  const style = getComputedStyle(element);
  return style.visibility !== 'hidden' && (element.matches('.primary, .launch-start') || style.backgroundColor === 'rgb(36, 33, 36)');
}).map(element => element.textContent.trim()), scope);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test.describe('the app shell', () => {
  test('no page scroll on launch, onboarding, gate, draw, card and summary', async ({ page }) => {
    await expectNoPageScroll(page, 'launch');
    await tapAction(page, 'open-game');
    await expectNoPageScroll(page, 'step 1');
    await page.locator('[data-name-index="0"]').fill(NAMES[0]);
    await page.locator('[data-name-index="1"]').fill(NAMES[1]);
    await page.locator('#setup-form button[type=submit]').tap();
    await expectNoPageScroll(page, 'step 2');
    for (let i = 0; i < 3; i++) await page.locator(`[data-agreement="${i}"]`).check();
    await page.locator('#setup-form button[type=submit]').tap();
    await expectNoPageScroll(page, 'step 3');
    await page.locator('#setup-form button[type=submit]').tap();
    await expectNoPageScroll(page, 'gate');
    await page.locator('.chapter-more summary').tap();
    await expectNoPageScroll(page, 'gate with more open');
    await drawSpread(page);
    await expectNoPageScroll(page, 'draw');
    for (const id of ['c1_s1', 'c1_4', 'c1_1']) {
      await seedCard(page, { current: id, seen: [id] });
      await expectNoPageScroll(page, `card ${id}`);
    }
    await tapAction(page, 'hint');
    await expectNoPageScroll(page, 'card with starters open');
    await seedSummary(page);
    await page.locator('.summary-panel details summary').nth(1).tap();
    await page.locator('.summary-panel details summary').nth(2).tap();
    await expectNoPageScroll(page, 'summary, all open');
  });

  test('the header: mark and name at the right, the step in the middle, pause and menu at the left', async ({ page }) => {
    await seedCard(page);
    const header = await page.locator('#site-header').boundingBox();
    expect(Math.round(header.height)).toBe(56);
    const brand = await page.locator('#site-header .brand').boundingBox();
    const step = await page.locator('#site-header .act-progress').boundingBox();
    const menu = await page.locator('#site-header .header-menu').boundingBox();
    const pause = await page.locator('#site-header [data-action="pause"]').boundingBox();
    const width = page.viewportSize().width;
    expect(brand.x + brand.width).toBeGreaterThan(width - 80);
    expect(Math.abs(step.x + step.width / 2 - width / 2)).toBeLessThanOrEqual(24);
    expect(menu.x).toBeLessThan(80);
    expect(pause.x).toBeLessThan(step.x);
    await expect(page.locator('#site-header .header-menu')).toHaveText('תפריט');
    await expect(page.locator('#site-header [data-action="pause"]')).toHaveText('רגע של שקט');
    await expect(page.locator('#site-header .act-label')).toHaveText('מערכה 1 מתוך 5 · מבט חדש');
    // M1: no second list of acts in the header.
    await expect(page.locator('#site-header .chapter-list, #site-header [data-action="jump-ask"]')).toHaveCount(0);
  });
});

test.describe('launch', () => {
  test('logo at the top right, the promise and three promises, a fan of three backs on the night', async ({ page }) => {
    const logo = await page.locator('.launch-logo').boundingBox();
    const { width: viewWidth, height: viewHeight } = page.viewportSize();
    // V2.2 (A1·2): in portrait the logo moved from the night to the top of the light half.
    if (viewWidth > viewHeight) expect(logo.y).toBeLessThan(60);
    else expect(logo.y).toBeGreaterThanOrEqual((await page.locator('.lead-art').boundingBox()).height);
    expect(logo.x + logo.width).toBeGreaterThan(page.viewportSize().width / 2);
    await expect(page.locator('.launch-promises li')).toHaveText(['חמש מערכות, מהקל אל העמוק', 'מעמיקים רק כששני הצדדים בוחרים', 'בלי הקלטה, הכול נשאר במכשיר']);
    const art = await page.locator('.lead-art').boundingBox();
    if (viewWidth > viewHeight) expect(art.x).toBeLessThan(logo.x);
    expect(await page.locator('.lead-art').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(36, 33, 36)');
    await expect(page.locator('.lead-art .card-fan .fan-card')).toHaveCount(3);
    await expect(page.locator('img[src*="two-reds"]')).toHaveCount(0);
  });

  test('a saved game says where it stopped', async ({ page }) => {
    await seedCard(page);
    await page.goBack();
    await expect(page.locator('.launch-start')).toHaveText('להמשיך במשחק');
    await expect(page.locator('.launch-resume')).toHaveText('עצרתן ב״מזג אוויר פנימי״, בתור של דנה.');
  });
});

test.describe('onboarding', () => {
  test('the default pace is the light evening, 3 cards', async ({ page }) => {
    await tapAction(page, 'open-game');
    await page.locator('#setup-form button[type=submit]').tap();
    for (let i = 0; i < 3; i++) await page.locator(`[data-agreement="${i}"]`).check();
    await page.locator('#setup-form button[type=submit]').tap();
    await expect(page.locator('input[name=pace][value="3"]')).toBeChecked();
    await expect(page.locator('input[name=pace][value="5"]')).not.toBeChecked();
    await page.locator('#setup-form button[type=submit]').tap();
    expect((await saved(page)).pace).toBe(3);
    await expect(page.locator('.chapter-card .tag').first()).toHaveText('3 קלפים במערכה');
  });

  test('the footer stays put across steps: "הבא" at the left, "חזרה" at the right from step 2', async ({ page }) => {
    await tapAction(page, 'open-game');
    const next = page.locator('#setup-form button[type=submit]');
    const back = page.locator('#setup-form button[data-action="back"]');
    await expect(back).toHaveCount(0);
    await expect(next).toHaveText('הבא');
    const first = await next.boundingBox();
    expect(first.x + first.width).toBeLessThan(page.viewportSize().width / 2);
    await next.tap();
    await expect(page.locator('[data-agreement="0"]')).toBeVisible();
    const second = await next.boundingBox();
    const backAt2 = await back.boundingBox();
    await expect(back).toHaveText('חזרה');
    expect(backAt2.x).toBeGreaterThan(second.x + second.width);
    expect(Math.abs(backAt2.height - second.height)).toBeLessThanOrEqual(1);
    for (let i = 0; i < 3; i++) await page.locator(`[data-agreement="${i}"]`).check();
    await next.tap();
    await expect(page.locator('input[name=pace]').first()).toBeVisible();
    const third = await next.boundingBox();
    const backAt3 = await back.boundingBox();
    for (const box of [second, third]) {
      expect(Math.round(box.x)).toBe(Math.round(first.x));
      expect(Math.round(box.y)).toBe(Math.round(first.y));
      expect(Math.round(box.width)).toBe(Math.round(first.width));
    }
    expect(Math.round(backAt3.x)).toBe(Math.round(backAt2.x));
    expect(Math.round(backAt3.y)).toBe(Math.round(backAt2.y));
    // "חזרה" goes back one step; the stepper is only a display.
    await back.tap();
    await expect(page.locator('[data-agreement="0"]')).toBeVisible();
    await expect(page.locator('.stepper button, .stepper a, .stepper [data-action]')).toHaveCount(0);
  });

  test('the agreement says how many items are left, and "הבא" waits for all three', async ({ page }) => {
    await tapAction(page, 'open-game');
    await page.locator('#setup-form button[type=submit]').tap();
    const next = page.locator('#setup-form button[type=submit]');
    const left = page.locator('#setup-remaining');
    await expect(next).toBeDisabled();
    await expect(left).toHaveText('נשארו 3 סעיפים לסמן');
    await page.locator('[data-agreement="0"]').check();
    await expect(left).toHaveText('נשארו 2 סעיפים לסמן');
    await page.locator('[data-agreement="1"]').check();
    await expect(left).toHaveText('נשאר סעיף אחד לסמן');
    // A tap on the waiting "הבא" (aria-disabled, so Playwright would wait) moves focus to the line that says what is left.
    const box = await next.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    expect((await saved(page)).step).toBe(2);
    await expect(left).toBeFocused();
    await page.locator('[data-agreement="2"]').check();
    await expect(next).toBeEnabled();
    await expect(left).toHaveText('');
  });

  test('names are right-aligned, with the label above the field', async ({ page }) => {
    await tapAction(page, 'open-game');
    const field = page.locator('[data-name-index="0"]');
    expect(await field.evaluate(element => getComputedStyle(element).textAlign)).toBe('right');
    const label = await page.locator('.name-label[data-index="0"]').boundingBox();
    const box = await field.boundingBox();
    expect(label.y + label.height).toBeLessThanOrEqual(box.y);
    await expect(page.locator('.name-label')).toHaveText(['צד א׳', 'צד ב׳']);
  });
});

test.describe('gate and draw', () => {
  test('the gate is a chapter card: info at the right, a dark art tile at the left, one primary, "עוד" folded', async ({ page }) => {
    await seed(page, {});
    const info = await page.locator('.chapter-info').boundingBox();
    const art = await page.locator('.chapter-art').boundingBox();
    // V2.2 (A1·4): in portrait the gate is a column, with the art tile on top.
    const { width: viewWidth, height: viewHeight } = page.viewportSize();
    if (viewWidth > viewHeight) expect(art.x + art.width).toBeLessThanOrEqual(info.x + 1);
    else expect(art.y + art.height).toBeLessThanOrEqual(info.y + 1);
    expect(await page.locator('.chapter-art').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(36, 33, 36)');
    await expect(page.locator('.chapter-info .eyebrow')).toHaveText('מערכה 1 מתוך 5');
    await expect(page.locator('.chapter-card .tag')).toHaveText(['3 קלפים במערכה', 'שאלות קלות', 'שיחה · בחירה · ניחוש']);
    expect(await primaries(page, '#app')).toEqual(['לבחירת קלף']);
    const more = page.locator('.chapter-more');
    await expect(more).not.toHaveAttribute('open', '');
    await more.locator('summary').tap();
    await expect(more).toHaveAttribute('open', '');
    await expect(more.locator('.fold-body p').first()).toBeVisible();
  });

  test('the draw explains the backs, and "למערכה הבאה" waits for an opened card', async ({ page }) => {
    await seed(page, {});
    await drawSpread(page);
    await expect(page.locator('.draw-area h1')).toHaveText('בוחרים קלף אחד');
    await expect(page.locator('.draw-area > p')).toHaveText('הרמז אומר על מה הקלף, והתג אומר איך עונים עליו.');
    // The layout size: since V2.1 (D9) the backs lie at ±2.5°, which widens their screen box. V2.2 (A1·4): 254×346, as in Figma.
    const back = await page.locator('.back-design').first().evaluate(element => ({ width: element.offsetWidth, height: element.offsetHeight }));
    expect(back.width).toBe(254);
    expect(back.height).toBe(346);
    await expect(page.locator('button[data-action="next-act"]')).toHaveCount(0);
    await page.locator('button[data-action="reveal"]').first().tap();
    await page.waitForTimeout(REVEAL_SETTLE);
    await tapAction(page, 'complete');
    await page.waitForTimeout(450);
    await expect(page.locator('button[data-action="next-act"]:visible')).toHaveText('למערכה הבאה');
  });
});

test.describe('the open card', () => {
  test('the aids panel is at the right of the card stage in landscape, below it in portrait, and scrolls inside itself', async ({ page }) => {
    await seedCard(page);
    const aids = await page.locator('.table-aids').boundingBox();
    const stage = await page.locator('.stage').boundingBox();
    const { width, height } = page.viewportSize();
    if (width > height) {
      expect(aids.x).toBeGreaterThanOrEqual(stage.x + stage.width - 1);
      expect(Math.round(aids.width)).toBe(300);
      // V2.1 (D10): the panel floats 16px in from the edge.
      expect(Math.round(aids.x + aids.width)).toBe(width - 16);
    } else {
      // V2.1 (D1): a bottom sheet under the stage.
      expect(aids.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
      expect(Math.round(aids.y + aids.height)).toBe(height);
    }
    expect(await page.locator('.table-aids').evaluate(element => getComputedStyle(element).overflowY)).toBe('auto');
    // V2.2 (A1·4): clamp(520px, 44vw, 600px) in landscape, 600 in portrait.
    const card = await page.locator('.open-card').boundingBox();
    expect(Math.round(card.width)).toBe(width > height ? Math.min(600, Math.max(520, Math.round(width * 0.44))) : 600);
    // The turn toggle first: at the top in the side panel, in the right column of the bottom sheet; consent after it.
    const toggle = await page.locator('.turn-toggle').boundingBox();
    const consent = await page.locator('.inline-depth').boundingBox();
    if (width > height) expect(toggle.y).toBeLessThan(consent.y);
    else expect(toggle.x).toBeGreaterThan(consent.x + consent.width);
  });

  test('one primary under the card; the card foot holds the quiet actions', async ({ page }) => {
    await seedCard(page, { current: 'c1_1', seen: ['c1_1'] });
    expect(await primaries(page, '#app')).toEqual(['לקלף הבא']);
    const card = await page.locator('.open-card').boundingBox();
    const primary = await page.locator('button[data-action="complete"]').boundingBox();
    expect(primary.y).toBeGreaterThanOrEqual(card.y + card.height);
    const foot = page.locator('.open-card .card-actions');
    await expect(foot.locator('[data-action="note"]')).toHaveText('לשמור תובנה');
    await expect(foot.locator('[data-action="skip"]')).toHaveText('לדלג בלי להסביר');
  });

  test('the question is 28/38, and 24/32 on a screen up to 820 high', async ({ page }) => {
    await seedCard(page);
    const type = await page.locator('.card-title').evaluate(element => [getComputedStyle(element).fontSize, getComputedStyle(element).lineHeight]);
    expect(type).toEqual(page.viewportSize().height <= 820 ? ['24px', '32px'] : ['28px', '38px']);
  });

  test('consent: two real checkboxes; "לשכבת העומק" appears as a secondary only with both, and still needs its own tap', async ({ page }) => {
    await seedCard(page);
    const go = page.locator('button[data-action="inline-depth-full"]');
    await expect(go).toBeHidden();
    await page.locator('[data-inline-depth-choice="0"]').tap();
    await expect(go).toBeHidden();
    await expect(page.locator('#inline-depth-status')).toHaveText('אפשר בהחלט להישאר עם הקלף הזה.');
    await page.locator('[data-inline-depth-choice="1"]').tap();
    await expect(go).toBeVisible();
    await expect(go).toHaveClass(/secondary/);
    expect(await primaries(page, '#app')).toEqual(['לקלף הבא']);
    expect((await saved(page)).act).toBe(0);
    await go.tap();
    expect((await saved(page)).act).toBe(3);
  });
});

test.describe('way back everywhere', () => {
  test('X closes the menu and every dialog and sheet', async ({ page }) => {
    const overlays = [
      ['menu', () => tapAction(page, 'rail'), page.locator('#game-rail')],
      ['pause', () => tapAction(page, 'pause'), page.locator('#app-dialog')],
      ['note', () => tapAction(page, 'note'), page.locator('#app-dialog')],
      ['jump', async () => { await tapAction(page, 'rail'); await tapAction(page, 'jump-ask', '[data-index="2"]'); }, page.locator('#app-dialog')],
      ['finish sheet', async () => { await tapAction(page, 'rail'); await tapAction(page, 'finish-ask'); }, page.locator('#app-dialog')],
      ['reset', async () => { await tapAction(page, 'rail'); await tapAction(page, 'reset-ask'); }, page.locator('#app-dialog')],
      ['depth', async () => { await seed(page, { act: 3, phase: 'intro' }); await tapAction(page, 'depth-ask'); }, page.locator('#app-dialog')],
    ];
    for (const [name, open, layer] of overlays) {
      await seedCard(page);
      await open();
      await expect(layer, name).toBeVisible();
      const close = layer.locator('.close-x').first();
      await expect(close, name).toHaveAttribute('aria-label', /^לסגור/);
      await close.tap();
      await expect(layer, name).toBeHidden();
      // Whatever the X closed, the card is where it was.
      if (name !== 'depth') expect((await saved(page)).current, name).toBe('c1_s1');
    }
  });

  test('Escape and the backdrop close the menu too', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'rail');
    await expect(page.locator('#game-rail')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#game-rail')).toBeHidden();
    await tapAction(page, 'rail');
    await page.locator('.rail-scrim').tap({ position: { x: page.viewportSize().width - 40, y: 300 } });
    await expect(page.locator('#game-rail')).toBeHidden();
  });

  test('the menu has the acts, the address, our notes (no add button) and the end of the evening', async ({ page }) => {
    await seedCard(page, { notes: ['רגע קטן'] });
    await tapAction(page, 'rail');
    const drawer = page.locator('#game-rail');
    await expect(drawer.locator('.drawer-title')).toHaveText(['המערכות', 'לשון הפנייה', 'התובנות שלנו', 'סיום הערב']);
    await expect(drawer.locator('.notes-list li')).toHaveText(['רגע קטן']);
    await expect(drawer.locator('[data-action="note"]')).toHaveCount(0);
    await expect(drawer.locator('[data-action="finish-ask"]')).toHaveText('לסיים את הערב');
    await expect(drawer.locator('[data-action="reset-ask"]')).toHaveText('להתחיל ערב חדש');
    expect(await drawer.evaluate(element => getComputedStyle(element).overflowY)).toBe('auto');
  });

  test('the finish question is a calm sheet with a primary and a way back to the game', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'rail');
    await tapAction(page, 'finish-ask');
    const sheet = page.locator('#app-dialog');
    await expect(sheet).toHaveClass(/is-sheet/);
    await expect(sheet.locator('h2')).toHaveText('לסיים את הערב?');
    expect(await primaries(page, '#app-dialog')).toEqual(['לסיכום הערב']);
    await sheet.locator('button[data-action="dismiss"]', { hasText: 'להמשיך לשחק' }).tap();
    await expect(sheet).toBeHidden();
    await expect(page.locator('.open-card')).toHaveCount(1);
  });

  test('"לחזור למשחק" from the summary returns to the same card', async ({ page }) => {
    await onboard(page);
    const card = await openCard(page);
    await page.locator('[data-inline-depth-choice="0"]').tap();
    await tapAction(page, 'rail');
    await tapAction(page, 'finish-ask');
    await tapAction(page, 'finish');
    await expect(page.locator('.summary-panel h1')).toHaveText('הערב שלנו');
    expect((await saved(page)).screen).toBe('summary');
    await tapAction(page, 'resume-game');
    await expect(page.locator('.open-card')).toHaveCount(1);
    const state = await saved(page);
    expect(state.screen).toBe('game');
    expect(state.phase).toBe('card');
    expect(state.current).toBe(card);
    // The summary's X does the same.
    await tapAction(page, 'rail');
    await tapAction(page, 'finish-ask');
    await tapAction(page, 'finish');
    await page.locator('.summary-head .close-x').tap();
    await expect(page.locator('.open-card')).toHaveCount(1);
    expect((await saved(page)).current).toBe(card);
  });
});

test.describe('one primary per screen', () => {
  test('launch, each opening step, gate, card, checkpoint and summary show exactly one', async ({ page }) => {
    expect(await primaries(page), 'launch').toEqual(['להתחיל יחד']);
    await tapAction(page, 'open-game');
    expect(await primaries(page, '#app'), 'step 1').toEqual(['הבא']);
    await page.locator('#setup-form button[type=submit]').tap();
    expect(await primaries(page, '#app'), 'step 2').toEqual(['הבא']);
    for (let i = 0; i < 3; i++) await page.locator(`[data-agreement="${i}"]`).check();
    await page.locator('#setup-form button[type=submit]').tap();
    expect(await primaries(page, '#app'), 'step 3').toEqual(['למערכה הראשונה']);
    await seed(page, {});
    expect(await primaries(page, '#app'), 'gate').toEqual(['לבחירת קלף']);
    await seedCard(page);
    expect(await primaries(page, '#app'), 'card').toEqual(['לקלף הבא']);
    await seed(page, { phase: 'checkpoint', seen: ['c1_s1'], count: 3 });
    expect(await primaries(page, '#app'), 'checkpoint').toEqual(['למערכה הבאה']);
    await seedSummary(page);
    expect(await primaries(page, '#app'), 'summary').toEqual(['להעתיק את הסיכום']);
    await expect(page.locator('.summary-panel details > summary')).toHaveText(['מה עלה הערב', /^התובנות שלנו/, 'משהו קטן לשבוע']);
    await expect(page.locator('.summary-panel button[data-action="resume-game"].secondary')).toHaveText('לחזור למשחק');
  });

  test('the draw has no competing primary: the two backs are the choice', async ({ page }) => {
    await seed(page, {});
    await drawSpread(page);
    expect(await primaries(page, '#app')).toEqual([]);
    await expect(page.locator('button[data-action="reveal"]:visible')).toHaveCount(2);
  });
});

test.describe('motion and hover', () => {
  test('hover lives under @media (hover: hover), and reduced motion stops the flip and the slide', async ({ page }) => {
    const loose = await page.evaluate(() => [...document.styleSheets].flatMap(sheet => [...sheet.cssRules]
      .filter(rule => rule.selectorText?.includes(':hover')).map(rule => rule.selectorText)));
    expect(loose).toEqual([]);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seedCard(page);
    await tapAction(page, 'rail');
    const drawer = await page.locator('#game-rail').evaluate(element => parseFloat(getComputedStyle(element).animationDuration));
    expect(drawer).toBeLessThan(0.01);
  });

  test('the card flips in over 320ms, and the drawer slides in over 240ms', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await seed(page, {});
    await drawSpread(page);
    await page.locator('button[data-action="reveal"]').first().tap();
    const flip = await page.locator('.open-card').evaluate(element => [getComputedStyle(element).animationName, getComputedStyle(element).animationDuration]);
    expect(flip).toEqual(['card-flip', '0.32s']);
    await tapAction(page, 'rail');
    const slide = await page.locator('#game-rail').evaluate(element => [getComputedStyle(element).animationName, getComputedStyle(element).animationDuration]);
    expect(slide).toEqual(['drawer-in', '0.24s']);
  });
});
