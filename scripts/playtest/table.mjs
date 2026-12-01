// The "table" for simulated playtests: a real WebKit iPad session of dist/ that an agent
// drives step by step. Each snap() writes a screenshot and a plain-text reading of the screen.
// Usage (from a scene script):
//   import { openTable } from '/Users/muze/code/bein-kosot/scripts/playtest/table.mjs';
//   const t = await openTable({ dir: '/path/to/couple', port: 8801 });
//   console.log(await t.snap('01-launch'));
//   await t.tap('להתחיל יחד');            // a visible button or label by its text
//   await t.tap({ action: 'draw' });       // or by data-action
//   await t.fill('[data-name-index="0"]', 'נועה');
//   await t.close();                       // saves localStorage for the next scene script
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { createRequire } from 'node:module';

const root = new URL('../../', import.meta.url).pathname;
const { webkit } = createRequire(join(root, 'package.json'))('@playwright/test');
const dist = join(root, 'dist');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.png': 'image/png', '.txt': 'text/plain' };
const sizes = { landscape: { width: 1024, height: 768 }, portrait: { width: 1024, height: 1366 } };

function serve(port) {
  const server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^\/+/, '') || 'index.html';
    try {
      const body = await readFile(join(dist, path));
      res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  return new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', () => resolve(server)));
}

export async function openTable({ dir, port, orientation = 'landscape', fresh = false, atLaunch = false }) {
  await mkdir(dir, { recursive: true });
  const statePath = join(dir, 'state.json');
  const server = await serve(port);
  const browser = await webkit.launch();
  let hasState = !fresh;
  try { await access(statePath); } catch { hasState = false; }
  const context = await browser.newContext({ viewport: sizes[orientation], hasTouch: true, locale: 'he-IL', ...(hasState ? { storageState: statePath } : {}) });
  let page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  // A new scene script is a new browser process. With a saved game it re-enters the table directly
  // (the app's ?play=1 entry), so the harness itself does not add a trip through the launch screen.
  // Pass atLaunch: true for a deliberate "we closed it and reopened" moment.
  await page.goto(`http://127.0.0.1:${port}/${hasState && !atLaunch ? '?play=1' : ''}`);
  await page.waitForTimeout(300);

  const settle = () => page.waitForTimeout(450);
  const visible = loc => loc.filter({ visible: true }).first();

  async function read() {
    return page.evaluate(() => {
      const shown = el => { if (!el || el.offsetParent === null || getComputedStyle(el).visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && r.bottom > -2000 && r.right > 0 && r.left < innerWidth; };
      const clean = s => (s || '').replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      const dialog = document.querySelector('#app-dialog[open]');
      const launch = document.querySelector('#launch');
      const parts = [];
      parts.push(`SCREEN: ${document.body.dataset.screen}${dialog ? ' + DIALOG' : ''}`);
      if (!launch.hidden) parts.push('--- LAUNCH ---\n' + clean(launch.innerText));
      const header = document.querySelector('#site-header');
      if (header && !header.hidden) parts.push('--- HEADER ---\n' + clean(header.innerText));
      const app = document.querySelector('#app');
      if (app && !app.hidden) parts.push('--- TABLE ---\n' + clean(app.innerText));
      if (dialog) parts.push('--- DIALOG ---\n' + clean(dialog.innerText));
      const note = document.querySelector('#announcement.shown');
      if (note) parts.push('--- NOTICE ---\n' + clean(note.textContent));
      const scope = dialog || document;
      const controls = [...scope.querySelectorAll('button, input, textarea, select, a[href]')].filter(el => shown(el) && !el.closest('[inert]'));
      parts.push('--- CONTROLS ---\n' + controls.map(el => {
        const label = el.getAttribute('aria-label') || el.innerText?.trim() || el.closest('label')?.innerText?.trim() || el.placeholder || el.name || '';
        const bits = [el.tagName.toLowerCase()];
        if (el.dataset.action) bits.push(`action=${el.dataset.action}`);
        if (el.dataset.id) bits.push(`id=${el.dataset.id}`);
        if (el.type === 'checkbox' || el.type === 'radio') bits.push(el.checked ? 'checked' : 'unchecked');
        if (el.type === 'range') bits.push(`value=${el.value}`);
        if ((el.tagName === 'TEXTAREA' || el.type === 'text') && el.value) bits.push(`value="${el.value.slice(0, 40)}"`);
        if (el.disabled) bits.push('disabled');
        if (el.classList.contains('primary')) bits.push('PRIMARY');
        return `[${bits.join(' ')}] ${label.replace(/\s+/g, ' ').slice(0, 90)}`;
      }).join('\n'));
      return parts.join('\n\n');
    });
  }

  const t = {
    page,
    errors,
    async snap(label) {
      await page.screenshot({ path: join(dir, `${label}.png`) });
      const text = await read();
      await writeFile(join(dir, `${label}.txt`), text);
      return `== ${label} ==\n${text}`;
    },
    async tap(target) {
      let loc;
      if (typeof target === 'string') {
        const button = visible(page.getByRole('button', { name: target }));
        loc = (await button.count()) ? button : visible(page.getByText(target, { exact: false }));
      } else if (target.action) {
        loc = visible(page.locator(`[data-action="${target.action}"]${target.id ? `[data-id="${target.id}"]` : ''}${target.index !== undefined ? `[data-index="${target.index}"]` : ''}`));
      } else loc = visible(page.locator(target.selector));
      await loc.tap();
      await settle();
    },
    async fill(selector, value) { await page.locator(selector).fill(value); await settle(); },
    async check(selector) { await page.locator(selector).tap(); await settle(); },
    async slide(value) { await page.locator('#spectrum').fill(String(value)); await settle(); },
    async rotate(to) { await page.setViewportSize(sizes[to]); await settle(); },
    async back() { await page.goBack(); await settle(); },
    async reload() { await page.reload(); await settle(); },
    async key(name) { await page.keyboard.press(name); await settle(); },
    async state() { return page.evaluate(() => JSON.parse(localStorage.getItem('bein-kosot-table-v3'))?.state); },
    async close() {
      await context.storageState({ path: statePath });
      await browser.close();
      await new Promise(r => server.close(r));
      if (errors.length) console.log('PAGE ERRORS:', errors.join(' | '));
    },
  };
  return t;
}
