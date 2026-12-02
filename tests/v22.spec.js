// V2.2 round (docs/V2.2-BRIEF.md, part A): the critic's five improvements, the QA findings and the Figma alignment.
const { test, expect } = require('@playwright/test');
const { KEY, tapAction, drawSpread } = require('./helpers');

const NAMES = ['דנה', 'רוני'];
const INK = 'rgb(36, 33, 36)';
const PAPER = 'rgb(255, 253, 248)';
const PANEL = 'rgb(242, 231, 215)';
const ACCENT = 'rgb(225, 234, 179)';

async function seed(page, extra) {
  const state = { names: NAMES, agreed: [true, true, true], pace: 3, address: 'f', screen: 'game', step: 3, act: 0, phase: 'intro', ...extra };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
  await page.goto('/?play=1');
  await expect(page.locator('#app')).toBeVisible();
}

const seedCard = (page, extra = {}) => seed(page, { phase: 'card', current: 'c1_1', seen: ['c1_1'], ...extra });
const seedSummary = page => seed(page, {
  screen: 'summary', act: 4, seen: ['c1_s1', 'c1_4'],
  picks: [{ key: 'c1_s1:choice', theme: 'calm', label: 'תנועה והתחדשות' }, { key: 'c1_4:choice', theme: 'curiosity', label: 'סקרנות' }],
  notes: ['להמשיך לדבר על הקצב של השבוע'],
});

const style = (locator, ...props) => locator.evaluate((element, names) => {
  const computed = getComputedStyle(element);
  return Object.fromEntries(names.map(name => [name, computed[name]]));
}, props);

// The rotation of a transform matrix, in whole degrees.
const angle = locator => locator.evaluate(element => {
  const matrix = new DOMMatrix(getComputedStyle(element).transform);
  return Math.round(Math.atan2(matrix.b, matrix.a) * 180 / Math.PI);
});

const SIZES = [{ width: 1024, height: 768 }, { width: 1366, height: 1024 }, { width: 768, height: 1024 }, { width: 1024, height: 1366 }];

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test.describe('A1·1 · the opening steps as a game screen', () => {
  // The iPad draws 1.5px lines at 2×; at 1× WebKit rounds them down to 1px.
  test.use({ deviceScaleFactor: 2 });

  test('a panel card on the table: #F2E7D7, radius 20, padding 40, a 640 column, centered, with the button row inside', async ({ page }) => {
    await tapAction(page, 'open-game');
    const card = page.locator('.onboard-stage');
    expect(await style(card, 'backgroundColor', 'borderTopLeftRadius', 'paddingTop', 'paddingRight')).toEqual({
      backgroundColor: PANEL, borderTopLeftRadius: '20px', paddingTop: '40px', paddingRight: '40px',
    });
    const box = await card.boundingBox();
    expect(Math.round(box.width - 80)).toBe(640);
    // Centered on the table, under the header.
    const app = await page.locator('#app').boundingBox();
    expect(Math.abs((box.y - app.y) - (app.y + app.height - box.y - box.height))).toBeLessThanOrEqual(2);
    expect(await page.locator('#app').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgb(243, 230, 211)');
    const next = await page.locator('.onboard-next').boundingBox();
    expect(next.y + next.height).toBeLessThanOrEqual(box.y + box.height - 39);
    expect(next.x).toBeGreaterThanOrEqual(box.x + 39);
    await expect(card.locator('.onboard-footer')).toHaveCount(1);
  });

  test('choice tiles: paper, radius 12, at least 80 high; chosen is accent with an ink line, bold and a ✓ square', async ({ page }) => {
    await tapAction(page, 'open-game');
    const tiles = page.locator('.address-choices .choice');
    await expect(tiles).toHaveCount(3);
    const ys = await tiles.evaluateAll(items => items.map(item => Math.round(item.getBoundingClientRect().y)));
    expect(new Set(ys).size, 'the address is three tiles in one row').toBe(1);
    const idle = tiles.nth(1);
    expect(await style(idle, 'backgroundColor', 'borderTopLeftRadius')).toEqual({ backgroundColor: PAPER, borderTopLeftRadius: '12px' });
    expect((await idle.boundingBox()).height).toBeGreaterThanOrEqual(80);
    await idle.tap();
    await expect(idle).toHaveCSS('background-color', ACCENT);
    expect(await style(idle, 'borderTopWidth', 'borderTopColor')).toEqual({ borderTopWidth: '1.5px', borderTopColor: INK });
    expect(await idle.locator('strong').evaluate(element => getComputedStyle(element).fontWeight)).toBe('700');
    const square = idle.locator('input');
    const look = await square.evaluate(element => ({
      width: element.offsetWidth, radius: getComputedStyle(element).borderTopLeftRadius,
      fill: getComputedStyle(element).backgroundColor, mark: getComputedStyle(element, '::before').content,
    }));
    expect(look).toEqual({ width: 24, radius: '6px', fill: INK, mark: '""' });
    // The agreement and the pace are tiles too.
    await page.locator('[data-name-index="0"]').fill('דנה');
    await page.locator('#setup-form button[type=submit]').tap();
    for (const tile of await page.locator('.agreement-list .agreement').all()) expect((await tile.boundingBox()).height).toBeGreaterThanOrEqual(80);
    for (let i = 0; i < 3; i++) await page.locator(`[data-agreement="${i}"]`).check();
    await page.locator('#setup-form button[type=submit]').tap();
    const pace = page.locator('.pace-choices .choice:has(input:checked)');
    await expect(pace).toHaveCSS('background-color', ACCENT);
    expect((await pace.boundingBox()).height).toBeGreaterThanOrEqual(80);
  });

  test('the step: 24px circles; the current one accent with an ink line, a finished one ink with a check; a title-size heading; "חזרה" with →', async ({ page }) => {
    await seed(page, { screen: 'onboard', step: 2, agreed: [false, false, false] });
    const circles = page.locator('.stepper .step-number');
    for (const circle of await circles.all()) {
      const box = await circle.boundingBox();
      expect([Math.round(box.width), Math.round(box.height)]).toEqual([24, 24]);
    }
    expect(await style(circles.nth(1), 'backgroundColor', 'borderTopColor', 'borderTopWidth', 'borderTopLeftRadius')).toEqual({
      backgroundColor: ACCENT, borderTopColor: INK, borderTopWidth: '1.5px', borderTopLeftRadius: '50%',
    });
    expect(await style(circles.nth(0), 'backgroundColor')).toEqual({ backgroundColor: INK });
    expect(await circles.nth(0).evaluate(element => getComputedStyle(element, '::before').content)).toBe('""');
    expect(await style(page.locator('#setup-title'), 'fontSize', 'fontWeight')).toEqual({ fontSize: '20px', fontWeight: '700' });
    const back = page.locator('.onboard-back');
    expect(await back.evaluate(element => getComputedStyle(element, '::before').webkitMaskImage)).toContain('svg');
  });
});

test.describe('A1·2 · the launch fan', () => {
  test.use({ deviceScaleFactor: 2 });

  test('a full card face at 0.6: meta, c1_5 with its hint, the foot; about 360 wide over two backs with a paper line at −6° and +8°', async ({ page }) => {
    const card = await page.evaluate(() => window.GAME_DECK.chapters[0].cards.find(item => item.id === 'c1_5'));
    const face = page.locator('.fan-face');
    await expect(face.locator('.fan-question')).toHaveText(await page.evaluate(q => window.GAME_TEXT(q, 'x'), card.q));
    await expect(face.locator('.fan-hint')).toHaveText(await page.evaluate(q => window.GAME_TEXT(q, 'x'), card.sub));
    await expect(face.locator('.fan-face-meta')).toContainText(card.cue);
    await expect(face.locator('.fan-face-actions')).toContainText('לשמור תובנה');
    await expect(face.locator('.fan-face-actions')).toContainText('לדלג בלי להסביר');
    const scale = await face.locator('.fan-face-card').evaluate(element => new DOMMatrix(getComputedStyle(element).transform).a);
    expect(scale).toBeCloseTo(0.6, 2);
    const box = await face.locator('.fan-face-card').boundingBox();
    expect(Math.round(box.width)).toBe(360);
    const backs = page.locator('.card-fan img.fan-card');
    expect(await angle(backs.nth(0))).toBe(-6);
    expect(await angle(backs.nth(1))).toBe(8);
    for (const back of await backs.all()) {
      expect(await style(back, 'borderTopWidth', 'borderTopColor')).toEqual({ borderTopWidth: '1.5px', borderTopColor: PAPER });
    }
  });

  test('in portrait the logo sits on the light half', async ({ page }, info) => {
    test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
    for (const size of [{ width: 768, height: 1024 }, { width: 1024, height: 1366 }]) {
      await page.setViewportSize(size);
      await page.goto('/');
      const art = await page.locator('.lead-art').boundingBox();
      const logo = await page.locator('.launch-logo').boundingBox();
      expect(logo.y).toBeGreaterThanOrEqual(art.y + art.height);
      // The whole fan face is inside the night.
      const face = await page.locator('.fan-face-card').boundingBox();
      expect(face.y).toBeGreaterThanOrEqual(art.y);
      expect(face.y + face.height).toBeLessThanOrEqual(art.y + art.height);
    }
  });
});

// Visible buttons drawn as underlined links.
const underlined = page => page.evaluate(() => [...document.querySelectorAll('button')].filter(element =>
  element.getClientRects().length && !element.closest('[hidden], [inert]') && getComputedStyle(element).textDecorationLine.includes('underline'))
  .map(element => element.textContent.trim()));

test.describe('A1·3 · no underlined links as actions', () => {
  test('no action anywhere is an underlined link; quiet buttons are Bold 17 and 44 high', async ({ page }) => {
    await seedCard(page);
    await page.goBack();
    await expect(page.locator('.launch-new')).toBeVisible();
    expect(await underlined(page), 'launch').toEqual([]);
    expect(await style(page.locator('.launch-new'), 'fontSize', 'fontWeight')).toEqual({ fontSize: '17px', fontWeight: '700' });
    const screens = [
      ['depth gate', { act: 3, phase: 'intro' }],
      ['depth gate after consent', { act: 3, phase: 'intro', depth: 'full' }],
      ['checkpoint', { phase: 'checkpoint', seen: ['c1_1'], count: 3 }],
      ['bridge', { act: 3, phase: 'bridge', depth: 'full', seen: ['c4_1'] }],
      ['scale', { phase: 'card', current: 'c1_s1', seen: ['c1_s1'] }],
    ];
    for (const [name, extra] of screens) {
      await seed(page, extra);
      expect(await underlined(page), name).toEqual([]);
    }
    const confirm = page.locator('[data-action="range-confirm"]');
    expect(await style(confirm, 'fontSize', 'fontWeight')).toEqual({ fontSize: '17px', fontWeight: '700' });
    expect((await confirm.boundingBox()).height).toBeGreaterThanOrEqual(44);
    await tapAction(page, 'rail');
    expect(await underlined(page), 'menu').toEqual([]);
    for (const action of ['finish-ask', 'reset-ask']) {
      const control = page.locator(`#game-rail [data-action="${action}"]`);
      expect(await style(control, 'fontSize', 'fontWeight')).toEqual({ fontSize: '17px', fontWeight: '700' });
      expect((await control.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }
    await seedSummary(page);
    expect(await underlined(page), 'summary').toEqual([]);
    await seed(page, { act: 3, phase: 'intro' });
    await tapAction(page, 'depth-ask');
    expect(await underlined(page), 'depth dialog').toEqual([]);
  });

  test('a secondary is outlined: 52 high with a 1.5px ink line', async ({ page }) => {
    await seed(page, { phase: 'checkpoint', seen: ['c1_1'], count: 1 });
    const more = page.locator('.chapter-intro [data-action="draw"]');
    await expect(more).toHaveClass(/secondary/);
    expect(Math.round((await more.boundingBox()).height)).toBe(52);
  });

  for (const size of SIZES) {
    test(`the depth gate: one row, the soft path primary at the left and the check secondary at the right, "למערכה הבאה" quiet under it · ${size.width}×${size.height}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
      await page.setViewportSize(size);
      await seed(page, { act: 3, phase: 'intro' });
      const primary = await page.locator('.depth-row .primary').boundingBox();
      const check = await page.locator('.depth-row [data-action="depth-ask"]').boundingBox();
      await expect(page.locator('.depth-row .primary')).toHaveText('להמשיך בשאלות רכות');
      await expect(page.locator('.depth-row [data-action="depth-ask"]')).toHaveClass(/secondary/);
      expect(Math.abs((primary.y + primary.height / 2) - (check.y + check.height / 2)), 'one row').toBeLessThan(4);
      expect(primary.x + primary.width).toBeLessThan(check.x);
      const pass = page.locator('.depth-paths [data-action="depth-pass"]');
      await expect(pass).toHaveClass(/quiet-link/);
      expect((await pass.boundingBox()).y).toBeGreaterThan(primary.y + primary.height);
      await expect(page.locator('#soft-note')).toHaveText('נשארים במערכה, בניסוח עדין יותר.');
      // Landscape: the art tile is 300 wide, flush to the card's edges, in an 880 card.
      const card = await page.locator('.chapter-card').boundingBox();
      const art = await page.locator('.chapter-art').boundingBox();
      if (size.width > size.height) {
        expect(Math.round(card.width)).toBe(880);
        expect(Math.round(art.width)).toBe(300);
        expect(Math.round(art.x)).toBe(Math.round(card.x));
        expect(Math.round(art.height)).toBe(Math.round(card.height));
      } else {
        // Portrait: a column, the art on top, flush.
        expect(Math.round(art.y)).toBe(Math.round(card.y));
        expect(Math.round(art.width)).toBe(Math.round(card.width));
      }
    });
  }

  test('the depth dialog: "לפתוח קלפי עומק" primary at the left, the soft path secondary at the right, "למערכה הבאה" quiet under them', async ({ page }) => {
    await seed(page, { act: 3, phase: 'intro' });
    await tapAction(page, 'depth-ask');
    const row = page.locator('#app-dialog .dialog-actions');
    const primary = row.locator('.primary');
    const soft = row.locator('[data-action="depth-soft"]');
    await expect(primary).toHaveText('לפתוח קלפי עומק');
    await expect(primary).toBeDisabled();
    await expect(soft).toHaveClass(/secondary/);
    const [p, s] = [await primary.boundingBox(), await soft.boundingBox()];
    expect(Math.abs(p.y - s.y)).toBeLessThan(4);
    expect(p.x + p.width).toBeLessThan(s.x);
    const pass = page.locator('#app-dialog .dialog-more [data-action="depth-pass"]');
    await expect(pass).toHaveClass(/quiet-link/);
    expect((await pass.boundingBox()).y).toBeGreaterThan(p.y + p.height);
  });
});

test.describe('A1·4 · space and stability', () => {
  for (const size of SIZES) {
    test(`the card width and the question size · ${size.width}×${size.height}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
      await page.setViewportSize(size);
      await seedCard(page);
      const width = (await page.locator('.open-card').boundingBox()).width;
      const landscape = size.width > size.height;
      expect(Math.round(width)).toBe(landscape ? Math.min(600, Math.max(520, Math.round(size.width * 0.44))) : 600);
      const question = await style(page.locator('.card-title'), 'fontSize', 'lineHeight');
      if (size.width >= 1280 && size.height > 820) expect(question).toEqual({ fontSize: '30px', lineHeight: '40px' });
    });
  }

  test('the draw backs are 254×346', async ({ page }) => {
    await seed(page, {});
    await drawSpread(page);
    const back = await page.locator('.back-design').first().evaluate(element => [element.offsetWidth, element.offsetHeight]);
    expect(back).toEqual([254, 346]);
  });

  for (const size of [{ width: 768, height: 1024 }, { width: 1024, height: 1366 }]) {
    test(`portrait ${size.width}×${size.height}: a fixed 40dvh sheet with a 36×4 handle; the starters never move the card`, async ({ page }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
      await page.setViewportSize(size);
      await seedCard(page, { current: 'c2_img1', seen: ['c2_img1'], act: 1 });
      const sheet = page.locator('.table-aids');
      const before = await sheet.boundingBox();
      expect(Math.abs(before.height - size.height * 0.4)).toBeLessThanOrEqual(1);
      expect(await sheet.evaluate(element => getComputedStyle(element).paddingBottom)).toBe('24px');
      const handle = await sheet.evaluate(element => {
        const mark = getComputedStyle(element, '::before');
        return [mark.width, mark.height];
      });
      expect(handle).toEqual(['36px', '4px']);
      const card = await page.locator('.open-card').boundingBox();
      await tapAction(page, 'hint');
      await expect(page.locator('#hint-options [data-action="starter"]').first()).toBeAttached();
      expect(await sheet.boundingBox()).toEqual(before);
      expect(await page.locator('.open-card').boundingBox()).toEqual(card);
    });
  }
});

test.describe('A1·5 · the summary on the table, and switches by the spec', () => {
  test.use({ deviceScaleFactor: 2 });

  test('a panel card of 680 with radius 20, themes as tags, X in a filled 44 circle, → on "לחזור למשחק", no step and no menu above', async ({ page }) => {
    await seedSummary(page);
    const panel = page.locator('.summary-panel');
    expect(await style(panel, 'backgroundColor', 'borderTopLeftRadius')).toEqual({ backgroundColor: PANEL, borderTopLeftRadius: '20px' });
    expect(Math.round((await panel.boundingBox()).width)).toBe(680);
    await expect(page.locator('.summary-themes .tag')).toHaveCount(2);
    const close = page.locator('.summary-head .close-x');
    const box = await close.boundingBox();
    expect([Math.round(box.width), Math.round(box.height)]).toEqual([44, 44]);
    expect(await style(close, 'backgroundColor', 'borderTopLeftRadius')).toEqual({ backgroundColor: PAPER, borderTopLeftRadius: '50%' });
    expect(await page.locator('[data-action="resume-game"].secondary').evaluate(element => getComputedStyle(element, '::before').webkitMaskImage)).toContain('svg');
    await expect(page.locator('#site-header .act-progress')).toHaveCount(0);
    await expect(page.locator('#site-header [data-action="rail"]')).toHaveCount(0);
    await expect(page.locator('#game-rail')).toHaveCount(0);
    // A new evening is still one quiet tap away, and asks first.
    await tapAction(page, 'reset-ask');
    await expect(page.locator('#app-dialog h2')).toHaveText('להתחיל ערב חדש?');
    await expect(page.locator('#app-dialog')).toContainText('כדאי להעתיק את הסיכום לפני כן.');
  });

  test('a switch off is a light track with an ink line and an ink knob, never a grey fill; on is an accent track with an ink knob', async ({ page }) => {
    await seedCard(page);
    const box = page.locator('[data-inline-depth-choice="0"]');
    const look = () => box.evaluate(element => {
      const track = getComputedStyle(element);
      const knob = getComputedStyle(element, '::before');
      return { track: track.backgroundColor, line: `${track.borderTopWidth} ${track.borderTopColor}`, knob: knob.backgroundColor };
    });
    expect(await look()).toEqual({ track: PAPER, line: `1.5px ${INK}`, knob: INK });
    await box.tap();
    await expect(box).toHaveCSS('background-color', ACCENT);
    expect(await look()).toEqual({ track: ACCENT, line: `1.5px ${INK}`, knob: INK });
  });
});

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test.describe('A2 · QA findings', () => {
  for (const size of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
    test(`A2·1 · a notice never covers the card, even a tall one · ${size.width}×${size.height}`, async ({ page }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
      await page.setViewportSize(size);
      await seedCard(page, { current: 'c1_s1', seen: ['c1_s1'] });
      await page.locator('#spectrum').fill('80');
      await page.locator('[data-inline-depth-choice="0"]').tap();
      await page.locator('[data-inline-depth-choice="1"]').tap();
      const notice = page.locator('#announcement');
      await expect(notice).toHaveText('שני הצדדים מסכימים. אפשר לעבור לשכבת העומק.');
      await expect(notice).toHaveClass(/shown/);
      const box = await notice.boundingBox();
      const card = await page.locator('.open-card').boundingBox();
      expect(box.y + box.height, 'above the card').toBeLessThanOrEqual(card.y);
      expect(overlap(box, card)).toBe(false);
      expect(overlap(box, await page.locator('.stage-actions').boundingBox())).toBe(false);
    });
  }

  test('A2·1 · with the menu open, a notice sits beside the drawer, not over it', async ({ page }, info) => {
    test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
    await page.setViewportSize({ width: 768, height: 1024 });
    await seedCard(page);
    await tapAction(page, 'rail');
    await page.locator('#game-rail .segment').nth(1).tap();
    const notice = page.locator('#announcement');
    await expect(notice).toHaveText('לשון הפנייה עודכנה.');
    expect(overlap(await notice.boundingBox(), await page.locator('#game-rail').boundingBox())).toBe(false);
  });

  for (const id of ['c1_s1', 'c1_4']) {
    test(`A2·2 · at 768×1024 a tall card (${id}) keeps its foot visible: "לקלף הבא" never covers it`, async ({ page }, info) => {
      test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
      await page.setViewportSize({ width: 768, height: 1024 });
      await seedCard(page, { current: id, seen: [id] });
      if (id === 'c1_s1') await page.locator('#spectrum').fill('80');
      else await page.locator('.widget-options [data-action="pick"]').first().tap();
      await page.locator('[data-inline-depth-choice="0"]').tap();
      await page.locator('[data-inline-depth-choice="1"]').tap();
      const row = await page.locator('.stage-actions').boundingBox();
      const sheet = await page.locator('.table-aids').boundingBox();
      for (const action of ['note', 'skip']) {
        const control = page.locator(`.card-actions [data-action="${action}"]`);
        await expect(control, action).toBeInViewport({ ratio: 1 });
        const box = await control.boundingBox();
        expect(overlap(box, row), `${action} under the row`).toBe(false);
        expect(box.y + box.height, `${action} above the sheet`).toBeLessThanOrEqual(sheet.y);
      }
      await expect(page.locator('button[data-action="complete"]')).toBeInViewport({ ratio: 1 });
      // The stage itself does not scroll; only the card's middle does.
      expect(await page.locator('.stage').evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(1);
      // The answer is in view inside the card.
      await expect(page.locator('.card-content .widget-response p').first()).toBeInViewport();
      // A fade says where more of the card is: at the top once scrolled down, at the bottom while more is below.
      const content = page.locator('.card-content');
      await content.evaluate(element => { element.scrollTop = 0; element.dispatchEvent(new Event('scroll')); });
      await expect(content).not.toHaveClass(/has-less/);
      if (await content.evaluate(element => element.scrollHeight > element.clientHeight + 2)) await expect(content).toHaveClass(/has-more/);
      await content.evaluate(element => { element.scrollTop = element.scrollHeight; element.dispatchEvent(new Event('scroll')); });
      if (await content.evaluate(element => element.scrollTop > 2)) await expect(content).toHaveClass(/has-less/);
      // A tap still works on the foot.
      await page.locator('.card-actions [data-action="note"]').tap();
      await expect(page.locator('#app-dialog h2')).toHaveText('מה כדאי לשמור מהשיחה?');
    });
  }

  test('A2·3 · with the menu open the step in the header is dimmed like the rest of it, not a light pill', async ({ page }) => {
    await seedCard(page);
    await tapAction(page, 'rail');
    const step = page.locator('#site-header .act-progress');
    await expect(step).toHaveAttribute('aria-expanded', 'true');
    expect(await step.evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    expect(await page.locator('#site-header .header-menu').evaluate(element => getComputedStyle(element).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    // The scrim covers the whole header.
    const scrim = await page.locator('.rail-scrim').boundingBox();
    expect(scrim.y).toBe(0);
  });

  test('A2·4 · the scale shows a focus ring from the keyboard only, never after a touch', async ({ page }) => {
    await seedCard(page, { current: 'c1_s1', seen: ['c1_s1'] });
    const range = page.locator('#spectrum');
    // A tap on "זה המקום שלי כרגע" moves focus to the scale in code; after a touch that draws no ring.
    await page.locator('[data-action="range-confirm"]').tap();
    await expect(range).toBeFocused();
    expect(await range.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('none');
    // A touch on the track itself draws none either.
    const box = await range.boundingBox();
    await page.touchscreen.tap(box.x + box.width * 0.8, box.y + box.height / 2);
    expect(await range.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('none');
    // From the keyboard the ring is there.
    await seedCard(page, { current: 'c1_s1', seen: ['c1_s1'] });
    await page.locator('.card-title').focus();
    // WebKit moves through every control with Option+Tab, as Safari does.
    await page.keyboard.press('Alt+Tab');
    await expect(range).toBeFocused();
    expect(await range.evaluate(element => getComputedStyle(element).outlineStyle)).toBe('solid');
    // No rule outside :focus-visible draws a ring on the scale.
    const rules = await page.evaluate(() => [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
      .flatMap(rule => rule.cssRules ? [...rule.cssRules] : [rule])
      .filter(rule => rule.selectorText && /range|spectrum/.test(rule.selectorText) && /:focus(?!-visible)/.test(rule.selectorText.replace(/:focus:not\(:focus-visible\)/g, '')))
      .map(rule => rule.selectorText));
    expect(rules).toEqual([]);
  });
});

test.describe('A3 · Figma alignment', () => {
  test.use({ deviceScaleFactor: 2 });

  test('the header step: finished acts in ink, the current one accent with an ink line', async ({ page }) => {
    await seedCard(page, { act: 2, current: 'c3_1', seen: ['c3_1'], completed: ['ch1', 'ch2'] });
    const segments = page.locator('#site-header .act-segment');
    expect(await segments.evaluateAll(items => items.map(item => getComputedStyle(item).backgroundColor)))
      .toEqual([INK, INK, ACCENT, 'rgba(36, 33, 36, 0.12)', 'rgba(36, 33, 36, 0.12)']);
    expect(await segments.nth(2).evaluate(element => getComputedStyle(element).boxShadow)).toContain('1.5px inset');
  });

  test('the scale is ink up to the thumb, and the confirm reads "✓ זה המקום שלי כרגע"', async ({ page }) => {
    await seedCard(page, { current: 'c1_s1', seen: ['c1_s1'] });
    const confirm = page.locator('[data-action="range-confirm"]');
    await expect(confirm).toHaveText('זה המקום שלי כרגע');
    expect(await confirm.evaluate(element => getComputedStyle(element, '::before').content)).toBe('""');
    const range = page.locator('#spectrum');
    expect(await range.evaluate(element => element.style.getPropertyValue('--fill'))).toBe('50%');
    await range.fill('80');
    expect(await range.evaluate(element => element.style.getPropertyValue('--fill'))).toBe('80%');
    const track = await page.evaluate(() => [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
      .find(rule => rule.selectorText?.includes('::-webkit-slider-runnable-track'))?.style.background);
    expect(track).toContain('var(--fill');
  });

  test('the panel: "קצה חוט" Bold 20, a symbol in the consent title, the turn toggle a full pill', async ({ page }) => {
    await seedCard(page);
    expect(await style(page.locator('.hint-panel .aids-title'), 'fontSize', 'fontWeight', 'color')).toEqual({ fontSize: '20px', fontWeight: '700', color: INK });
    await expect(page.locator('#inline-depth-title svg')).toHaveCount(1);
    await expect(page.locator('#inline-depth-title')).toHaveText('להעמיק יחד?');
    expect(await page.locator('.turn-toggle').evaluate(element => getComputedStyle(element).borderTopLeftRadius)).toBe('999px');
  });

  test('the menu: the current act a white row with a "כאן עכשיו" tag, the X in a filled circle', async ({ page }) => {
    await seedCard(page, { act: 1, current: 'c2_img1', seen: ['c2_img1'], completed: ['ch1'] });
    await tapAction(page, 'rail');
    const current = page.locator('#game-rail .chapter-item[aria-current="step"]');
    expect(await style(current, 'backgroundColor')).toEqual({ backgroundColor: PAPER });
    await expect(current.locator('.here-tag')).toHaveText('כאן עכשיו');
    expect(await current.locator('strong').evaluate(element => getComputedStyle(element).fontWeight)).toBe('700');
    const close = page.locator('#game-rail .close-x');
    expect(await style(close, 'backgroundColor', 'borderTopLeftRadius')).toEqual({ backgroundColor: PAPER, borderTopLeftRadius: '50%' });
  });

  test('the draw heading is title size', async ({ page }) => {
    await seed(page, {});
    await drawSpread(page);
    expect(await style(page.locator('.draw-area h1'), 'fontSize', 'fontWeight')).toEqual({ fontSize: '20px', fontWeight: '700' });
  });
});
