// V2.1 fix round (docs/V2.1-BRIEF.md): QA's must-fixes, bugs, medium findings and the critic's ten improvements.
const { test, expect } = require('@playwright/test');
const { KEY, REVEAL_SETTLE, saved, tapAction, onboard, drawSpread, openCard } = require('./helpers');

const NAMES = ['דנה', 'רוני'];

async function seed(page, extra) {
  const state = { names: NAMES, agreed: [true, true, true], pace: 3, address: 'f', screen: 'game', step: 3, act: 0, phase: 'intro', ...extra };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
  await page.goto('/?play=1');
  await expect(page.locator('#app')).toBeVisible();
}

const seedCard = (page, extra = {}) => seed(page, { phase: 'card', current: 'c1_1', seen: ['c1_1'], ...extra });

// WCAG contrast between two rgb() strings; a translucent background is laid over `under` first.
const contrast = (page, selector, under) => page.locator(selector).evaluate((element, base) => {
  const parse = value => value.match(/[\d.]+/g).map(Number);
  const [r, g, b, a = 1] = parse(getComputedStyle(element.parentElement).backgroundColor);
  const [ur, ug, ub] = parse(base);
  const back = [r * a + ur * (1 - a), g * a + ug * (1 - a), b * a + ub * (1 - a)];
  const fore = parse(getComputedStyle(element).color);
  const lum = ([x, y, z]) => [x, y, z].map(c => { c /= 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; })
    .reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
  const [hi, lo] = [lum(fore), lum(back)].sort((x, y) => y - x);
  return (hi + .05) / (lo + .05);
}, under);

const PANEL = 'rgb(242, 231, 215)';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test.describe('A · QA must-fixes', () => {
  // The iPad draws 1.5px lines at 2×; at 1× WebKit rounds them down to 1px.
  test.use({ deviceScaleFactor: 2 });
  for (const size of [{ width: 1024, height: 768 }, { width: 768, height: 1024 }]) {
    test(`A1 · the menu's head and end stay put while its middle scrolls · ${size.width}×${size.height}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
      await page.setViewportSize(size);
      await seedCard(page, { notes: Array.from({ length: 8 }, (_, i) => `תובנה ארוכה מספר ${i + 1} שכדאי לזכור מהערב הזה`) });
      await tapAction(page, 'rail');
      const drawer = page.locator('#game-rail');
      const scrolls = await drawer.evaluate(element => element.scrollHeight > element.clientHeight);
      expect(scrolls, 'the drawer has more than fits').toBe(true);
      for (const where of ['top', 'bottom']) {
        await drawer.evaluate((element, end) => { element.scrollTop = end === 'top' ? 0 : element.scrollHeight; }, where);
        await page.waitForTimeout(50);
        const close = await drawer.locator('.close-x').boundingBox();
        const finish = await drawer.locator('[data-action="finish-ask"]').boundingBox();
        expect(close.y, `${where} · X at the top`).toBeGreaterThanOrEqual(0);
        expect(close.y, `${where} · X at the top`).toBeLessThan(40);
        expect(finish.y + finish.height, `${where} · finish on screen`).toBeLessThanOrEqual(size.height);
        expect(finish.y, `${where} · finish near the bottom`).toBeGreaterThan(size.height - 140);
        await expect(drawer.locator('#rail-heading')).toBeInViewport();
      }
    });
  }

  test('A2 · a sheet closes the menu, and "להמשיך לשחק" returns to the game', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'rail');
    await tapAction(page, 'finish-ask');
    await expect(page.locator('#app-dialog')).toBeVisible();
    await expect(page.locator('#game-rail')).toBeHidden();
    await page.locator('#app-dialog button', { hasText: 'להמשיך לשחק' }).tap();
    await expect(page.locator('#app-dialog')).toBeHidden();
    await expect(page.locator('#game-rail')).toBeHidden();
    await expect(page.locator('.open-card')).toBeVisible();
    // Nothing behind is left inert.
    expect(await page.evaluate(() => Boolean(document.querySelector('.stage').closest('[inert]')))).toBe(false);
  });

  test('A2 · opening a dialog clears a floating notice', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'turn');
    await expect(page.locator('#announcement')).toHaveClass(/shown/);
    await tapAction(page, 'pause');
    await expect(page.locator('#app-dialog')).toBeVisible();
    await expect(page.locator('#announcement')).not.toHaveClass(/shown/);
    await expect(page.locator('#announcement')).toHaveText('');
  });

  test('A3 · the idle name reads at AA, and the active one is marked without color', async ({ page }) => {
    await seedCard(page);
    const ratio = await contrast(page, '.turn-segment[aria-checked="false"]', PANEL);
    expect(ratio).toBeGreaterThanOrEqual(4.5);
    const active = await page.locator('.turn-segment[aria-checked="true"]').evaluate(element => {
      const style = getComputedStyle(element);
      return { border: style.borderTopWidth, borderColor: style.borderTopColor, weight: style.fontWeight, mark: getComputedStyle(element, '::before').content };
    });
    expect(active).toEqual({ border: '1.5px', borderColor: 'rgb(36, 33, 36)', weight: '700', mark: '""' });
    const idle = await page.locator('.turn-segment[aria-checked="false"]').evaluate(element => [getComputedStyle(element).fontWeight, getComputedStyle(element, '::before').content]);
    expect(idle[0]).not.toBe('700');
    expect(idle[1]).toBe('none');
  });

  test('A4 · the address example lives only in step 1, under "כך זה יישמע:"', async ({ page }) => {
    await tapAction(page, 'open-game');
    const example = page.locator('#address-example');
    await expect(example).toHaveText('כך זה יישמע: בחרו קלף שנעים לכן להתחיל איתו.');
    await page.locator('input[name="address"][value="m"]').check();
    await expect(example).toHaveText('כך זה יישמע: בחרו קלף שנעים לכם להתחיל איתו.');
    await seedCard(page);
    await tapAction(page, 'rail');
    await expect(page.locator('#game-rail')).not.toContainText('בחרו קלף');
    await expect(page.locator('#game-rail #address-example')).toHaveCount(0);
  });
});

test.describe('B · bugs', () => {
  const invite = page => page.locator('.stage-actions .turn-hint');

  test('B1 · the turn invitation waits for a first answer, and leaves when the turn passes', async ({ page }) => {
    await seedCard(page, { current: 'c1_s1', seen: ['c1_s1'] });
    await expect(invite(page)).toBeHidden();
    await expect(invite(page)).toHaveText('');
    // A choice on the screen is a first answer.
    await page.locator('#spectrum').fill('80');
    await expect(invite(page)).toHaveText('גם רוני רוצה לענות? נגעו בשם שלה.');
    await tapAction(page, 'turn');
    await expect(invite(page)).toBeHidden();
  });

  test('B1 · on a talking card, a while of talking counts as the first answer', async ({ page }) => {
    await page.clock.install();
    await seedCard(page);
    await expect(invite(page)).toBeHidden();
    await page.clock.fastForward(10000);
    await expect(invite(page)).toBeHidden();
    await page.clock.fastForward(11000);
    await expect(invite(page)).toHaveText('גם רוני רוצה לענות? נגעו בשם שלה.');
  });

  test('B2 · the depth dialog shows with its backdrop, never a dimmed table alone', async ({ page }) => {
    await seed(page, { act: 3, phase: 'intro' });
    await tapAction(page, 'depth-ask');
    const dialog = page.locator('#app-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('h2')).toHaveText('מתאים לפתוח שאלות עומק?');
    // Dialog and backdrop share one short fade; once it ends the dialog is fully there.
    const fades = await dialog.evaluate(element => [getComputedStyle(element).animationDuration, getComputedStyle(element, '::backdrop').animationDuration]);
    expect(fades[0]).toBe(fades[1]);
    await expect.poll(() => dialog.evaluate(element => getComputedStyle(element).opacity)).toBe('1');
    const box = await dialog.boundingBox();
    expect(box.width).toBeGreaterThan(200);
    expect(box.y).toBeGreaterThanOrEqual(0);
  });

  test('B3 · Escape on the summary goes back to the game', async ({ page }) => {
    await seedCard(page, { screen: 'summary' });
    await expect(page.locator('.summary-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.open-card')).toBeVisible();
    expect((await saved(page)).screen).toBe('game');
  });

  test('B4 · a damaged save does not block the summary', async ({ page }) => {
    await seed(page, {
      screen: 'summary', act: 17, notes: 'not a list', completed: null, seen: 'c1_1', turn: 'x',
      picks: [null, 7, { key: 5, label: 'x' }, { key: 'c1_s1:choice', label: 3 }, { key: 'c1_4:choice', theme: 'curiosity', label: 'סקרנות' }],
    });
    await expect(page.locator('.summary-panel h1')).toHaveText('הערב שלנו');
    await expect(page.locator('.summary-choices li')).toHaveText(['מה חסר לי · סקרנות']);
    await tapAction(page, 'copy');
    await expect(page.locator('#announcement')).toContainText('הסיכום');
    await tapAction(page, 'resume-game');
    await expect(page.locator('.chapter-card, .open-card, .draw-area, .chapter-intro').first()).toBeVisible();
    const state = await saved(page);
    expect(state.act).toBe(0);
    expect(state.notes).toEqual([]);
  });

  test('B5 · the card head is 96 high and its symbol is whole', async ({ page }) => {
    await seedCard(page);
    const head = await page.locator('.card-head').boundingBox();
    const symbol = await page.locator('.card-head-symbol').boundingBox();
    expect(Math.round(head.height)).toBe(96);
    expect(symbol.y).toBeGreaterThanOrEqual(head.y);
    expect(symbol.y + symbol.height).toBeLessThanOrEqual(head.y + head.height);
    expect(symbol.x).toBeGreaterThanOrEqual(head.x);
    expect(symbol.x + symbol.width).toBeLessThanOrEqual(head.x + head.width);
  });
});

test.describe('C · medium findings', () => {
  test.use({ deviceScaleFactor: 2 });

  test('C1 · a chosen tile is accent with an ink line, bold and a check, never the ink fill', async ({ page }) => {
    await seedCard(page, { current: 'c1_4', seen: ['c1_4'] });
    const tile = page.locator('.widget-options [data-action="pick"]').first();
    await tile.tap();
    await expect(tile).toHaveAttribute('aria-pressed', 'true');
    // Let the color transition end.
    await expect(tile).toHaveCSS('background-color', 'rgb(225, 234, 179)');
    const look = await tile.evaluate(element => {
      const style = getComputedStyle(element);
      return { fill: style.backgroundColor, line: style.boxShadow, weight: style.fontWeight, mark: getComputedStyle(element, '::before').content };
    });
    expect(look.fill).toBe('rgb(225, 234, 179)');
    expect(look.fill).not.toBe('rgb(36, 33, 36)');
    expect(look.line).toContain('rgb(36, 33, 36)');
    expect(look.line).toContain('1.5px');
    expect(look.weight).toBe('700');
    expect(look.mark).toBe('""');
  });

  test('C2 · "מה זה אומר?" is a 44px touch target', async ({ page }) => {
    await seedCard(page);
    const box = await page.locator('.consent-more > summary').boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('D · the critic\'s improvements', () => {
  for (const size of [{ width: 768, height: 1024 }, { width: 1024, height: 1366 }]) {
    test(`D1 · portrait ${size.width}×${size.height}: the stage on top, the aids as a two-column bottom sheet, the night on top at launch`, async ({ page }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
      await page.setViewportSize(size);
      await page.goto('/');
      const art = await page.locator('.lead-art').boundingBox();
      const copy = await page.locator('.launch-main').boundingBox();
      expect(art.y).toBe(0);
      expect(art.y + art.height).toBeLessThanOrEqual(copy.y);
      expect(Math.round(art.width)).toBe(size.width);
      // V2.2 (A1·2): the logo moved from the night to the top of the light half, above the copy.
      const logo = await page.locator('.launch-logo').boundingBox();
      expect(logo.y).toBeGreaterThanOrEqual(art.y + art.height);
      expect(logo.y + logo.height).toBeLessThanOrEqual(copy.y);
      await seedCard(page);
      const stage = await page.locator('.stage').boundingBox();
      const sheet = await page.locator('.table-aids').boundingBox();
      expect(sheet.y).toBeGreaterThanOrEqual(stage.y + stage.height - 1);
      expect(Math.round(sheet.y + sheet.height)).toBe(size.height);
      expect(sheet.width).toBeGreaterThan(size.width - 40);
      // V2.2 (A3, Figma): the right column holds the turn and the thread; the left one the listener, then consent.
      const turn = await page.locator('.table-aids .turn-block').boundingBox();
      const listener = await page.locator('.table-aids .listener').boundingBox();
      const consent = await page.locator('.table-aids .inline-depth').boundingBox();
      expect(Math.abs(turn.y - listener.y)).toBeLessThan(40);
      expect(consent.y).toBeGreaterThan(listener.y + listener.height - 1);
      expect(turn.x).toBeGreaterThan(consent.x + consent.width);
      await expect(page.locator('button[data-action="complete"]')).toBeInViewport({ ratio: 1 });
      // A tall card scrolls in the stage, and its action stays on screen above the sheet.
      await seedCard(page, { current: 'c1_4', seen: ['c1_4'] });
      await page.locator('.widget-options [data-action="pick"]').first().tap();
      const primary = await page.locator('button[data-action="complete"]').boundingBox();
      const sheetNow = await page.locator('.table-aids').boundingBox();
      expect(primary.y + primary.height).toBeLessThanOrEqual(sheetNow.y + 1);
    });
  }

  test('D2 · the card and its action are one unit: "לקלף הבא" 16px under the card, the invitation a pill beside it that never moves it', async ({ page }) => {
    // A talking card, so only the pill changes on the screen when the invitation arrives.
    await page.clock.install();
    await seedCard(page);
    const card = await page.locator('.open-card').boundingBox();
    const before = await page.locator('button[data-action="complete"]').boundingBox();
    const { width, height } = page.viewportSize();
    if (width > height) expect(Math.round(before.y - (card.y + card.height))).toBe(16);
    await page.clock.fastForward(21000);
    const pill = page.locator('.stage-actions .turn-hint');
    await expect(pill).toBeVisible();
    expect(await pill.evaluate(element => getComputedStyle(element).borderRadius)).toBe('999px');
    const after = await page.locator('button[data-action="complete"]').boundingBox();
    expect(after).toEqual(before);
    const pillBox = await pill.boundingBox();
    expect(Math.abs((pillBox.y + pillBox.height / 2) - (after.y + after.height / 2))).toBeLessThan(6);
    // The pill reads after the button, on its end side.
    expect(pillBox.x + pillBox.width).toBeLessThanOrEqual(after.x);
  });

  test('D10 · the table is #F3E6D3 with a vignette, and the aids panel floats', async ({ page }) => {
    await seedCard(page);
    const table = await page.locator('.game-layout').evaluate(element => [getComputedStyle(element).backgroundColor, getComputedStyle(element).backgroundImage]);
    expect(table[0]).toBe('rgb(243, 230, 211)');
    expect(table[1]).toContain('radial-gradient');
    const panel = await page.locator('.table-aids').evaluate(element => {
      const style = getComputedStyle(element);
      return { radius: style.borderTopLeftRadius, shadow: style.boxShadow };
    });
    expect(panel.radius).toBe('20px');
    expect(panel.shadow.split('rgba').length).toBeGreaterThanOrEqual(3);
  });

  test('D3 · the chapter card is one container, radius 20 with a shadow, and rises in over 280–400ms', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    // Arriving at the act from the last opening step.
    await onboard(page);
    const card = page.locator('.chapter-card');
    const look = await card.evaluate(element => {
      const style = getComputedStyle(element);
      return { radius: style.borderTopLeftRadius, shadow: style.boxShadow, fill: style.backgroundColor, name: style.animationName, duration: parseFloat(style.animationDuration) };
    });
    expect(look.radius).toBe('20px');
    expect(look.shadow).not.toBe('none');
    expect(look.fill).toBe('rgb(255, 253, 248)');
    expect(look.name).toBe('chapter-in');
    expect(look.duration).toBeGreaterThanOrEqual(0.28);
    expect(look.duration).toBeLessThanOrEqual(0.4);
    await expect(card.locator('.chapter-info')).toHaveCount(1);
    await expect(card.locator('.chapter-art')).toHaveCount(1);
    expect(await card.locator('.chapter-art').evaluate(element => getComputedStyle(element).boxShadow)).toBe('none');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, { screen: 'onboard', step: 3 });
    await page.locator('#setup-form button[type=submit]').tap();
    expect(await page.locator('.chapter-card').evaluate(element => parseFloat(getComputedStyle(element).animationDuration))).toBeLessThan(0.01);
  });

  test.describe('D4 · D7', () => {
    test.use({ deviceScaleFactor: 2 });

    // Visible elements filled with the accent that lack an ink line or bold text.
    const lonelyAccent = page => page.evaluate(() => [...document.querySelectorAll('body *')].filter(element => {
      if (!element.getClientRects().length || element.closest('[hidden], .lead-art')) return false;
      const style = getComputedStyle(element);
      if (style.backgroundColor !== 'rgb(225, 234, 179)' || style.visibility === 'hidden') return false;
      const line = (parseFloat(style.borderTopWidth) >= 1.5 && style.borderTopColor === 'rgb(36, 33, 36)')
        || /rgb\(36, 33, 36\) 0px 0px 0px 1\.5px inset/.test(style.boxShadow);
      const bold = [element, ...element.querySelectorAll('*')].some(node => Number(getComputedStyle(node).fontWeight) >= 700);
      // V2.2 (A3): a mark without text (the current act in the header step) cannot be bold; it still needs the ink line.
      if (!element.textContent.trim()) return !line;
      return !(line && bold);
    }).map(element => element.className || element.tagName));

    test('D4 · every accent state also has an ink line and bold text', async ({ page }) => {
      await seedCard(page, { current: 'c1_4', seen: ['c1_4'] });
      await page.locator('.widget-options [data-action="pick"]').first().tap();
      await tapAction(page, 'hint');
      await tapAction(page, 'starter', '[data-index="0"]');
      await page.waitForTimeout(300);
      expect(await lonelyAccent(page), 'card').toEqual([]);
      await tapAction(page, 'rail');
      await page.waitForTimeout(300);
      expect(await lonelyAccent(page), 'menu').toEqual([]);
      await seed(page, { screen: 'onboard', step: 3 });
      expect(await lonelyAccent(page), 'onboarding').toEqual([]);
      expect(await page.locator('.stepper li[aria-current="step"]').evaluate(element => getComputedStyle(element).fontWeight)).toBe('700');
      expect(await page.locator('.choice:has(input:checked) strong').evaluate(element => getComputedStyle(element).fontWeight)).toBe('700');
    });

    test('D7 · every primary has ←, and in a row with other actions it is the leftmost', async ({ page }) => {
      const arrow = selector => page.locator(selector).evaluate(element => getComputedStyle(element, '::after').webkitMaskImage || getComputedStyle(element, '::after').maskImage);
      const leftmost = async (row, name) => {
        const boxes = await page.locator(`${row} > button:visible`).evaluateAll(buttons => buttons.map(button => ({ primary: button.matches('.primary'), x: button.getBoundingClientRect().x })));
        expect(boxes.length, name).toBeGreaterThan(1);
        const primary = boxes.find(box => box.primary);
        expect(primary, name).toBeTruthy();
        for (const box of boxes) if (!box.primary) expect(primary.x, name).toBeLessThan(box.x);
      };
      expect(await arrow('.launch-start')).toContain('svg');
      await seedCard(page);
      expect(await arrow('button[data-action="complete"]')).toContain('svg');
      await tapAction(page, 'rail');
      await tapAction(page, 'finish-ask');
      await leftmost('#app-dialog .dialog-actions', 'finish sheet');
      expect(await arrow('#app-dialog .primary')).toContain('svg');
      await page.keyboard.press('Escape');
      await tapAction(page, 'rail');
      await tapAction(page, 'jump-ask', '[data-index="2"]');
      await leftmost('#app-dialog .dialog-actions', 'jump');
      await page.keyboard.press('Escape');
      await seed(page, { phase: 'checkpoint', seen: ['c1_1'], count: 3 });
      await leftmost('.chapter-intro .actions', 'checkpoint');
      await seed(page, { act: 3, phase: 'intro', depth: 'full' });
      await leftmost('.chapter-info .actions', 'depth gate');
      await seed(page, { screen: 'summary' });
      await leftmost('.summary-panel > .actions', 'summary');
      // A single primary keeps its text column's start edge. V2.2 (A3): the column now carries the card's padding.
      await seed(page, {});
      const info = await page.locator('.chapter-info').boundingBox();
      const pad = await page.locator('.chapter-info').evaluate(element => parseFloat(getComputedStyle(element).paddingRight));
      const primary = await page.locator('.chapter-info .primary').boundingBox();
      expect(Math.abs(primary.x + primary.width - (info.x + info.width - pad))).toBeLessThanOrEqual(1);
    });
  });

  test('D5 · the launch sells the game: a fan with a real question face up, the meta line, and ← on the primary', async ({ page }) => {
    await expect(page.locator('.card-fan .fan-card')).toHaveCount(3);
    const face = page.locator('.card-fan .fan-face');
    await expect(face).toBeVisible();
    // A real act 1 question from deck.js, in the neutral wording.
    const question = await face.locator('.fan-question').textContent();
    const fromDeck = await page.evaluate(() => window.GAME_DECK.chapters[0].cards.filter(card => card.kind === 'question').map(card => window.GAME_TEXT(card.q, 'x')));
    expect(fromDeck).toContain(question);
    const z = await page.locator('.card-fan .fan-card').evaluateAll(cards => cards.map(card => Number(getComputedStyle(card).zIndex) || 0));
    expect(Math.max(...z)).toBe(z[1]);
    await expect(page.locator('.launch-meta')).toHaveText('שניים · מסך אחד · כ־45 דקות');
    await expect(page.locator('.launch-description')).toHaveText('משחק קלפים לשיחה זוגית.');
    const order = await page.evaluate(() => ['#launch-title', '.launch-meta', '.launch-description'].map(selector => document.querySelector(selector).getBoundingClientRect().y));
    expect(order[0]).toBeLessThan(order[1]);
    expect(order[1]).toBeLessThan(order[2]);
    await expect(page.locator('.launch-start')).toHaveText('להתחיל יחד');
    expect(await page.locator('.launch-start').evaluate(element => getComputedStyle(element, '::after').webkitMaskImage)).toContain('svg');
  });

  test('D6 · consent: both switches on one line; when both agree the frame turns ink, pulses once, and the way on appears, still as its own tap', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await seedCard(page);
    const rows = await page.locator('.inline-depth .agreement').evaluateAll(labels => labels.map(label => label.getBoundingClientRect().y));
    expect(rows).toHaveLength(2);
    expect(Math.abs(rows[0] - rows[1])).toBeLessThan(2);
    const frame = page.locator('.inline-depth');
    const go = page.locator('button[data-action="inline-depth-full"]');
    await page.locator('[data-inline-depth-choice="0"]').tap();
    await expect(frame).not.toHaveClass(/is-agreed/);
    await expect(go).toBeHidden();
    await page.locator('[data-inline-depth-choice="1"]').tap();
    await expect(frame).toHaveClass(/is-agreed/);
    expect(await frame.evaluate(element => getComputedStyle(element).animationName)).toBe('consent-pulse');
    await expect(frame).toHaveCSS('border-top-color', 'rgb(36, 33, 36)');
    await expect(go).toBeVisible();
    // The pulse plays once; a redraw (passing the turn) keeps the ink frame but does not pulse again.
    await expect(frame).not.toHaveClass(/is-pulsing/, { timeout: 2000 });
    await tapAction(page, 'turn');
    await expect(page.locator('.inline-depth')).toHaveClass(/is-agreed/);
    expect(await page.locator('.inline-depth').evaluate(element => getComputedStyle(element).animationName)).toBe('none');
    expect((await saved(page)).act).toBe(0);
    await go.tap();
    expect((await saved(page)).act).toBe(3);
  });

  test('D8 · the menu: full act names, and the address as a segmented control that applies at once', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'rail');
    const drawer = page.locator('#game-rail');
    const names = await page.evaluate(() => window.GAME_DECK.chapters.map(chapter => window.GAME_TEXT(chapter.title, 'f')));
    await expect(drawer.locator('.chapter-meta strong')).toHaveText(names);
    const segments = drawer.locator('.segmented .segment');
    await expect(segments).toHaveText(['נקבה', 'זכר', 'מעורב']);
    const ys = await segments.evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().y)));
    expect(new Set(ys).size).toBe(1);
    const active = drawer.locator('.segment:has(input:checked)');
    await expect(active).toHaveText('נקבה');
    await expect(active).toHaveCSS('font-weight', '700');
    await segments.nth(1).tap();
    expect((await saved(page)).address).toBe('m');
    await expect(page.locator('#announcement')).toHaveText('לשון הפנייה עודכנה.');
    await expect(page.locator('#game-rail')).toBeVisible();
    await expect(page.locator('#game-rail .segment:has(input:checked)')).toHaveText('זכר');
  });

  test('D9 · a moon for the pause, » for the skip, and the backs askew at ±2.5° that lift on touch', async ({ page }) => {
    await seedCard(page);
    expect(await page.locator('#site-header [data-action="pause"] svg path').getAttribute('d')).toMatch(/^M20 14\.5A8 8/);
    const skip = await page.locator('.card-actions [data-action="skip"] svg path').evaluateAll(paths => paths.map(path => path.getAttribute('d')));
    expect(skip).toEqual(['M5 6l6 6-6 6', 'M12 6l6 6-6 6']);
    await seed(page, {});
    await drawSpread(page);
    const tilt = await page.locator('.card-back .back-design').evaluateAll(backs => backs.map(back => getComputedStyle(back).rotate));
    expect(tilt).toEqual(['2.5deg', '-2.5deg']);
    // The lift is a touch (:active) rule, not a hover one.
    const lift = await page.evaluate(() => [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
      .filter(rule => rule.selectorText === '.card-back:active .back-design').map(rule => rule.style.transform));
    expect(lift.join(' ')).toContain('translateY(-12px)');
  });

  test('D10 · motion on arriving, on the turn, on the step and on a fold, and none under reduced motion', async ({ page }) => {
    const animation = (selector, pseudo) => page.locator(selector).first().evaluate(element => getComputedStyle(element).animationName);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await seed(page, {});
    await drawSpread(page);
    expect(await animation('.draw-area')).toBe('screen-in');
    expect(await animation('#site-header .act-segment[data-status="current"]')).toBe('step-in');
    await seedCard(page);
    // A redraw that is not a new screen or a passed turn plays nothing.
    expect(await animation('.turn-segment[aria-checked="true"]')).toBe('none');
    await tapAction(page, 'turn');
    expect(await animation('.turn-segment[aria-checked="true"]')).toBe('segment-in');
    await page.locator('.consent-more > summary').tap();
    expect(await animation('.consent-more[open] > p')).toBe('fold-in');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, {});
    await drawSpread(page);
    const still = await page.locator('.draw-area').evaluate(element => parseFloat(getComputedStyle(element).animationDuration));
    expect(still).toBeLessThan(0.01);
  });
});
