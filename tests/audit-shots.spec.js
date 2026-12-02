// Not a regression test: screenshots of every screen for a visual audit. Run with AUDIT=<dir>.
const { test } = require('@playwright/test');
const { tapAction, drawSpread, KEY } = require('./helpers');
test.skip(!process.env.AUDIT, 'screenshots only on request');

test('every screen', async ({ page }, info) => {
  const shot = name => page.screenshot({ path: `${process.env.AUDIT}/${info.project.name}-${name}.png` });
  await page.goto('/');
  await shot('00-launch');
  await tapAction(page, 'open-game');
  await shot('01-names');
  await page.locator('[data-name-index="0"]').fill('דנה');
  await page.locator('[data-name-index="1"]').fill('רוני');
  await page.locator('#setup-form button[type=submit]').tap();
  await page.locator('[data-agreement="0"]').check();
  await shot('02-agreement');
  for (let i = 1; i < 3; i++) await page.locator(`[data-agreement="${i}"]`).check();
  await page.locator('#setup-form button[type=submit]').tap();
  await shot('02b-pace');
  await page.locator('#setup-form button[type=submit]').tap();
  await shot('03-gate');
  await page.locator('.chapter-more summary').tap();
  await shot('03b-gate-more');
  await drawSpread(page);
  await shot('04-draw');
  await page.locator('button[data-action="reveal"][data-id="c1_s1"]').tap();
  await page.waitForTimeout(400);
  await shot('05-card-spectrum');
  await tapAction(page, 'hint');
  await shot('05b-card-spectrum-hint-open');
  await page.locator('#spectrum').fill('80');
  await tapAction(page, 'turn');
  await page.waitForTimeout(300);
  await shot('05c-card-second-speaker');
  await tapAction(page, 'complete');
  await page.waitForTimeout(450);
  await page.locator('button[data-action="reveal"]:visible').first().tap();
  await page.waitForTimeout(400);
  await shot('06-card-2');
  await page.locator('[data-inline-depth-choice="0"]').check();
  await page.locator('[data-inline-depth-choice="1"]').check();
  await shot('06a-card-consent');
  for (const [name, action] of [['06b-dialog-note', 'note'], ['06c-dialog-pause', 'pause']]) {
    await tapAction(page, action);
    await page.waitForTimeout(250);
    await shot(name);
    await page.keyboard.press('Escape');
  }
  await tapAction(page, 'rail');
  await page.waitForTimeout(300);
  await shot('07-menu');
  await tapAction(page, 'jump-ask', '[data-index="2"]');
  await page.waitForTimeout(250);
  await shot('07b-dialog-jump');
  await page.keyboard.press('Escape');
  // A dialog closes the menu (V2.1, one layer at a time).
  await tapAction(page, 'rail');
  await tapAction(page, 'finish-ask');
  await page.waitForTimeout(300);
  await shot('08-finish-sheet');
  await tapAction(page, 'finish');
  await page.waitForTimeout(200);
  await shot('09-summary');
  await tapAction(page, 'rail');
  await tapAction(page, 'reset-ask');
  await page.waitForTimeout(250);
  await shot('10-dialog-reset');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await tapAction(page, 'resume-game');
  await shot('11-resumed');
  await page.goBack();
  await shot('12-launch-resume');
});

// Each card type, seeded straight into an open card.
const cards = [
  ['question', 0, 'c1_1'],
  ['mirror', 0, 'c1_2'],
  ['wordpick', 0, 'c1_4'],
  ['imagery', 1, 'c2_img1'],
  ['relief', 3, 'c4_b1', { depth: 'full' }],
  ['deep', 3, 'c4_1', { depth: 'full' }],
  ['soft', 3, 'c4_1', { depth: 'soft', soften: true }],
];
const sizes = [null, { width: 820, height: 1180 }, { width: 1366, height: 1024 }];

for (const size of sizes) {
  test(`card types ${size ? `${size.width}x${size.height}` : 'project size'}`, async ({ page }, info) => {
    if (size && info.project.name !== 'ipad-landscape') test.skip();
    if (size) await page.setViewportSize(size);
    const prefix = size ? `${size.width}x${size.height}` : info.project.name;
    await page.goto('/');
    for (const [kind, act, id, extra = {}] of cards) {
      const state = {
        names: ['דנה', 'רוני'], agreed: [true, true, true], pace: 5, address: 'f', screen: 'game', step: 3,
        act, phase: 'card', current: id, seen: [id], ...extra,
      };
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
      await page.goto('/?play=1');
      await page.waitForTimeout(350);
      await page.screenshot({ path: `${process.env.AUDIT}/${prefix}-card-${kind}.png` });
    }
    const seed = async state => {
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
      await page.goto('/?play=1');
      await page.waitForTimeout(300);
    };
    await seed({ names: ['דנה', 'רוני'], agreed: [true, true, true], screen: 'game', step: 3, act: 3, phase: 'intro' });
    await tapAction(page, 'depth-ask');
    await page.screenshot({ path: `${process.env.AUDIT}/${prefix}-dialog-depth.png` });
    await seed({
      names: ['דנה', 'רוני'], agreed: [true, true, true], screen: 'summary', step: 3, act: 4,
      picks: [{ key: 'c1_s1:choice', theme: 'calm', label: 'תנועה והתחדשות' }, { key: 'c1_4:choice', theme: 'curiosity', label: 'סקרנות' }],
      notes: ['להמשיך לדבר על הקצב של השבוע', 'רגע קטן שכדאי לזכור'],
    });
    await page.screenshot({ path: `${process.env.AUDIT}/${prefix}-summary-full.png` });
    if (size) {
      await seed({ names: ['', ''], screen: 'onboard', step: 1 });
      await page.screenshot({ path: `${process.env.AUDIT}/${prefix}-names.png` });
      const state = { names: ['דנה', 'רוני'], agreed: [true, true, true], screen: 'game', step: 3, act: 0, phase: 'intro' };
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state })]);
      await page.goto('/?play=1');
      await page.screenshot({ path: `${process.env.AUDIT}/${prefix}-gate.png` });
      await drawSpread(page);
      await page.screenshot({ path: `${process.env.AUDIT}/${prefix}-draw.png` });
    }
  });
}
