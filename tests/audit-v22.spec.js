// Not a regression test: V2.2 screenshots of every main screen at the four iPad sizes. Run with AUDIT22=<dir>.
const { test } = require('@playwright/test');
const { tapAction, drawSpread, KEY } = require('./helpers');
test.skip(!process.env.AUDIT22, 'screenshots only on request');

const SIZES = [{ width: 1024, height: 768 }, { width: 1366, height: 1024 }, { width: 768, height: 1024 }, { width: 1024, height: 1366 }];

for (const size of SIZES) {
  test(`main screens ${size.width}x${size.height}`, async ({ page }, info) => {
    test.skip(info.project.name !== 'ipad-landscape', 'each size sets its own viewport');
    test.setTimeout(90000);
    await page.setViewportSize(size);
    const shot = async name => {
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${process.env.AUDIT22}/${size.width}x${size.height}-${name}.jpg`, type: 'jpeg', quality: 82 });
    };
    const base = { names: ['דנה', 'רוני'], agreed: [true, true, true], pace: 3, address: 'f', screen: 'game', step: 3, act: 0 };
    const seed = async extra => {
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify({ version: 1, state: { ...base, ...extra } })]);
      await page.goto('/?play=1');
    };
    await page.goto('/');
    await shot('01-launch');
    await tapAction(page, 'open-game');
    await shot('02-names');
    await page.locator('[data-name-index="0"]').fill('דנה');
    await page.locator('[data-name-index="1"]').fill('רוני');
    await page.locator('#setup-form button[type=submit]').tap();
    await page.locator('[data-agreement="0"]').check();
    await shot('03-agreement');
    await seed({ screen: 'onboard', step: 3 });
    await shot('04-pace');
    await seed({ phase: 'intro' });
    await shot('05-gate');
    await seed({ act: 3, phase: 'intro' });
    await shot('06-gate-depth');
    await seed({ phase: 'intro' });
    await drawSpread(page);
    await shot('07-draw');
    await seed({ phase: 'card', current: 'c1_1', seen: ['c1_1'] });
    await shot('08-card-question');
    await seed({ phase: 'card', current: 'c1_s1', seen: ['c1_s1'] });
    await page.locator('#spectrum').fill('80');
    await shot('09-card-spectrum-answered');
    await seed({ phase: 'card', current: 'c1_4', seen: ['c1_4'] });
    await page.locator('.widget-options [data-action="pick"]').nth(1).tap();
    await page.locator('[data-inline-depth-choice="0"]').check();
    await page.locator('[data-inline-depth-choice="1"]').check();
    await shot('10-card-wordpick-consent');
    await seed({ act: 1, phase: 'card', current: 'c2_img1', seen: ['c2_img1'] });
    await tapAction(page, 'hint');
    await shot('11-card-imagery-starters');
    await tapAction(page, 'rail');
    await shot('12-menu');
    await tapAction(page, 'finish-ask');
    await shot('13-finish-sheet');
    await seed({ act: 3, phase: 'intro' });
    await tapAction(page, 'depth-ask');
    await shot('14-dialog-depth');
    await seed({ phase: 'checkpoint', seen: ['c1_1', 'c1_2', 'c1_s1'], count: 3 });
    await shot('15-checkpoint');
    await seed({
      screen: 'summary', act: 4, seen: ['c1_s1', 'c1_4'],
      picks: [{ key: 'c1_s1:choice', theme: 'calm', label: 'תנועה והתחדשות' }, { key: 'c1_4:choice', theme: 'curiosity', label: 'סקרנות' }],
      notes: ['להמשיך לדבר על הקצב של השבוע'],
    });
    await shot('16-summary');
    // QA V2.1 findings 1 and 2: a tall card after a choice and consent, with the notice up.
    await seed({ phase: 'card', current: 'c1_s1', seen: ['c1_s1'] });
    await page.locator('#spectrum').fill('80');
    await page.locator('#spectrum').dispatchEvent('change');
    await page.locator('[data-inline-depth-choice="0"]').check();
    await page.locator('[data-inline-depth-choice="1"]').check();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${process.env.AUDIT22}/${size.width}x${size.height}-17-tall-card-notice.jpg`, type: 'jpeg', quality: 82 });
    await seed({ act: 3, phase: 'intro', depth: 'full' });
    await shot('18-gate-depth-agreed');
  });
}
