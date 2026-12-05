// Renders examples/glass-bench/lab.html with the frozen v2 engine and the current engine, scene by scene,
// writes BEFORE | AFTER pairs and the element rects used by metrics.py.
//   node docs/glass-lab/compare.mjs [outDir]      (playwright from nexus-design/node_modules)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(ROOT, 'nexus-design', 'package.json'));
const { chromium } = require('playwright');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'docs', 'glass-lab', 'run'));
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/nexus-design/examples/glass-bench/lab.html`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const scenes = [
  ['mix-light', 'scene=mix&bg=light', { width: 1000, height: 620 }],
  ['mix-dark', 'scene=mix&bg=dark', { width: 1000, height: 620 }],
  ['lines', 'scene=lines&bg=light', { width: 1000, height: 620 }],
  ['text', 'scene=text&bg=light', { width: 1000, height: 620 }],
  ['map-dark', 'scene=map&bg=dark', { width: 1000, height: 620 }],
  ['native', 'scene=native&bg=dark', { width: 393, height: 420 }],
  ['native-light', 'scene=native&bg=light', { width: 393, height: 420 }],
];
const only = process.argv.slice(3);
const meta = {};
try {
  for (const [name, qs, vp] of scenes) {
    if (only.length && !only.includes(name)) continue;
    for (const engine of ['v2', 'v3']) {
      const p = await browser.newPage({ viewport: vp, deviceScaleFactor: 2 });
      const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
      await p.goto(`${base}?${qs}&engine=${engine}&t=4000&panel=0`);
      await p.waitForSelector('html[data-ready]', { state: 'attached', timeout: 20000 });
      await p.waitForTimeout(600);
      const rects = await p.evaluate(() => Object.fromEntries(['search', 'round', 'panel', 'pill', 'tabs', 'lens'].map((id) => {
        const r = document.getElementById(id).getBoundingClientRect(); return [id, [r.left, r.top, r.width, r.height]];
      })));
      await p.screenshot({ path: path.join(OUT, `${name}-${engine}.png`) });
      meta[`${name}-${engine}`] = { rects, dpr: 2, errors: errs };
      if (errs.length) console.warn(name, engine, errs);
      await p.close();
    }
  }
} finally { await browser.close(); srv.close(); }
const metaPath = path.join(OUT, 'meta.json');
const prev = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {};
fs.writeFileSync(metaPath, JSON.stringify({ ...prev, ...meta }, null, 1));
console.log(OUT);
