// Label contrast on Liquid Glass, measured on rendered pixels for EVERY frame (steady state and tone
// transitions) over white, black, grey and saturated backdrops. Run: node tests/test_contrast.mjs
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let failures = 0;
const check = (name, cond, detail = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!cond) failures++; };
try {
  for (const colorScheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 400, height: 240 }, colorScheme });
    await page.goto(`http://127.0.0.1:${server.address().port}/tests/fixtures/contrast-test.html`);
    await page.waitForSelector('html[data-ready="true"]', { state: 'attached' });
    const frames = await page.evaluate(() => window.run());
    const worst = frames.reduce((a, b) => (b.contrast < a.contrast ? b : a));
    const bad = frames.filter((f) => f.contrast < 4.5);
    check(`${colorScheme}: label >= 4.5:1 on all ${frames.length} frames`, bad.length === 0,
      `worst ${worst.contrast.toFixed(2)} on ${worst.bg} frame ${worst.i}; ${bad.length} below${bad.length ? ' ' + JSON.stringify(bad.slice(0, 6).map((f) => [f.bg, f.i, +f.contrast.toFixed(2), f.tone])) : ''}`);
    const moved = await page.evaluate(() => window.runMotion());
    check(`${colorScheme}: moving control stays >= 4.5:1 once it stops over light or dark`, moved.every((m) => m.contrast >= 4.5),
      moved.map((m) => `${m.left}:${m.contrast.toFixed(1)} ${m.tone}`).join(', '));
    const busy = await page.evaluate(() => window.runBusy());
    check(`${colorScheme}: label across a white/black boundary >= 4.5:1`, busy.measured >= 4.5, `measured ${busy.measured.toFixed(2)}, engine ${busy.reported?.toFixed(2)}`);
    check(`${colorScheme}: an unreachable ratio is flagged and haloed`, busy.low && busy.halo !== 'none');
    await page.close();
  }
} finally { await browser.close(); server.close(); }
if (failures) process.exit(1);
console.log('all contrast checks passed');
