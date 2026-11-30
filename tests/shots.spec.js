// Not a regression test: writes screenshots for a visual check. Run with SHOTS=1.
const { test } = require('@playwright/test');
test.skip(!process.env.SHOTS, 'screenshots only on request');
test('landscape card screenshots', async ({ page }, info) => {
  await page.goto('/');
  await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-launch.png` });
  await page.locator('[data-action="open-game"]').tap();
  await page.locator('[data-name-index="0"]').fill('דנה');
  await page.locator('[data-name-index="1"]').fill('רוני');
  await page.locator('#setup-form button[type=submit]').tap();
  for (let i = 0; i < 3; i++) await page.locator(`[data-agreement="${i}"]`).check();
  await page.locator('#setup-form button[type=submit]').tap();
  await page.locator('#setup-form button[type=submit]').tap();
  await page.locator('[data-action="draw"]:visible').tap();
  await page.waitForTimeout(400);
  await page.locator('[data-action="reveal"][data-id="c1_s1"]').tap();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-spectrum.png` });
  await page.mouse.wheel(0, 2000);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${process.env.SHOTS}/${info.project.name}-spectrum-end.png` });
});
