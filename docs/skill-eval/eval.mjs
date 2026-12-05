// Skill A/B evaluation: screenshots of the screens built WITH and WITHOUT the nexus-design skill,
// the slop scanner and the visual audit on both, and anonymised blind pairs for an independent reviewer.
//   node docs/skill-eval/eval.mjs OUT_DIR [seed]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(path.join(ROOT, 'nexus-design', 'package.json'))('playwright');
const OUT = path.resolve(process.argv[2] || '/tmp/skill-eval');
let seed = Number(process.argv[3] || 7);
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'blind'), { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/docs/skill-eval/runs`;
const screens = ['settings', 'paywall', 'home'];
const arms = ['with', 'without'];
const report = { screens: {}, key: {} };
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  for (const sc of screens) {
    report.screens[sc] = {};
    for (const arm of arms) {
      const file = path.join(ROOT, 'docs/skill-eval/runs', arm, `${sc}.html`);
      if (!fs.existsSync(file)) { report.screens[sc][arm] = { missing: true }; continue; }
      const p = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'light' });
      const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
      const external = []; p.on('request', (r) => { if (!r.url().startsWith('http://127.0.0.1') && !r.url().startsWith('data:')) external.push(r.url()); });
      await p.goto(`${base}/${arm}/${sc}.html`); await p.waitForTimeout(1200);
      await p.screenshot({ path: path.join(OUT, 'shots', `${sc}-${arm}.png`) });
      await p.close();
      let slop = '';
      try { slop = execFileSync('python3', [path.join(ROOT, 'nexus-design/scripts/slop_scan.py'), file], { encoding: 'utf8' }); } catch (e) { slop = e.stdout || ''; }
      const m = /(\d+) findings: critical (\d+), major (\d+), minor (\d+)/.exec(slop);
      report.screens[sc][arm] = { errors, external, slop: m ? { total: +m[1], critical: +m[2], major: +m[3], minor: +m[4] } : null };
    }
  }
} finally { await browser.close(); srv.close(); }

// blind pairs: same screen, sides shuffled, no labels
const { createCanvas } = await (async () => ({ createCanvas: null }))();
for (const sc of screens) {
  const a = path.join(OUT, 'shots', `${sc}-with.png`), b = path.join(OUT, 'shots', `${sc}-without.png`);
  if (!fs.existsSync(a) || !fs.existsSync(b)) continue;
  const withLeft = rnd() < 0.5;
  report.key[sc] = withLeft ? 'A=with' : 'A=without';
  execFileSync('python3', ['-c', `
import sys
from PIL import Image
l, r, out = sys.argv[1:4]
L, R = Image.open(l).convert('RGB'), Image.open(r).convert('RGB')
im = Image.new('RGB', (L.width + R.width + 40, max(L.height, R.height)), (128, 128, 128))
im.paste(L, (0, 0)); im.paste(R, (L.width + 40, 0)); im.save(out)`, withLeft ? a : b, withLeft ? b : a, path.join(OUT, 'blind', `${sc}.png`)]);
}
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.screens, null, 1));
