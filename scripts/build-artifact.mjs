// Builds build/artifact/ from dist/ for publishing as a Claude Artifact.
// The Artifact tool wraps the page in its own <!doctype><html><head><body> skeleton,
// so the page keeps its <title>, styles, scripts and body markup, and restores
// the <html lang/dir> and <body data-screen> attributes with a tiny inline script.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const out = join(root, 'build', 'artifact');

const html = readFileSync(join(dist, 'index.html'), 'utf8');
const head = html.match(/<head>([\s\S]*?)<\/head>/)[1];
const bodyOpen = html.match(/<body([^>]*)>/);
const body = html.match(/<body[^>]*>([\s\S]*?)<\/body>/)[1];
const htmlAttrs = html.match(/<html([^>]*)>/)[1];
const lang = htmlAttrs.match(/lang="([^"]+)"/)?.[1] ?? 'he';
const dir = htmlAttrs.match(/dir="([^"]+)"/)?.[1] ?? 'rtl';
const screen = bodyOpen[1].match(/data-screen="([^"]+)"/)?.[1] ?? 'launch';

// Drop tags the skeleton already provides or the frame ignores.
const headKept = head
  .split('\n')
  .filter(line => !/<meta charset|<meta name="viewport"|<link rel="icon"/.test(line))
  .join('\n');

const page = `<title>בין כוסות</title>
${headKept.trim()}
<script>document.documentElement.lang=${JSON.stringify(lang)};document.documentElement.dir=${JSON.stringify(dir)};document.body.dataset.screen=${JSON.stringify(screen)};</script>
${body.trim()}
`.replace(/<title>בין כוסות · [^<]*<\/title>\n?/, '');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), page);
for (const f of ['app.js', 'deck.js', 'starters.js', 'game.css', 'launch.css']) cpSync(join(dist, f), join(out, f));
// The launch and card-back art only; the other textures are unused archive pieces.
const unused = /assets\/texture\/(apricot-cobalt|blue-rounded-yellow)/;
cpSync(join(dist, 'assets'), join(out, 'assets'), { recursive: true, filter: src => !unused.test(src) });
console.log('built', out);
