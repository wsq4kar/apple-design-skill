// Renders the README media from the real engine (no hand-made illustrations).
//   cd nexus-design && npm install && cd .. && node docs/media/render.mjs
// Needs ffmpeg with libwebp for the animated hero.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(path.join(ROOT, 'nexus-design', 'package.json'));
const { chromium } = require('playwright');
const OUT = path.join(ROOT, 'docs', 'images');
const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'nexus-media-'));
fs.mkdirSync(OUT, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const only = process.argv.slice(2);
const want = (k) => !only.length || only.includes(k);

async function page(url, viewport, scheme = 'light', dpr = 2) {
  const p = await browser.newPage({ viewport, deviceScaleFactor: dpr, colorScheme: scheme });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(base + url);
  await p.waitForSelector('html[data-ready]', { state: 'attached', timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(900);
  if (errs.length) console.warn(url, errs);
  return p;
}

try {
  if (want('hero')) {
    const p = await page('/docs/media/hero.html', { width: 1280, height: 640 }, 'light', 1);
    const N = 96;
    for (let i = 0; i < N; i++) {
      await p.evaluate((t) => window.frame(t), i / N);
      await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await p.screenshot({ path: path.join(TMP, `f${String(i).padStart(3, '0')}.png`) });
    }
    await p.evaluate((t) => window.frame(t), 0.18);
    await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await p.close();
    const p2 = await page('/docs/media/hero.html', { width: 1280, height: 640 }, 'light', 2);
    await p2.evaluate((t) => window.frame(t), 0.18);
    await p2.waitForTimeout(400);
    await p2.screenshot({ path: path.join(OUT, 'hero.png') });
    await p2.close();
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', path.join(TMP, 'f%03d.png'),
      '-vf', 'scale=960:-1:flags=lanczos', '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', '82', '-loop', '0', path.join(OUT, 'hero.webp')]);
  }
  if (want('bench')) {
    for (const theme of ['light', 'dark']) {
      const p = await page(`/nexus-design/examples/glass-bench/index.html?t=4000&theme=${theme}`, { width: 1100, height: 620 }, theme, 2);
      await p.screenshot({ path: path.join(OUT, `bench-${theme}.png`) });
      await p.close();
    }
  }
  if (want('screens')) {
    const shots = [
      ['/nexus-design/examples/maps-glass/index.html?theme=dark', 'dark', 'maps-dark'],
      ['/nexus-design/examples/maps-glass/index.html?theme=light', 'light', 'maps-light'],
      ['/nexus-design/examples/settings/index.html?theme=light', 'light', 'settings-light'],
      ['/nexus-design/examples/settings/index.html?theme=dark', 'dark', 'settings-dark'],
    ];
    for (const [url, scheme, name] of shots) {
      const p = await page(url, { width: 393, height: 852 }, scheme, 3);
      await p.screenshot({ path: path.join(TMP, `${name}.png`) });
      await p.close();
    }
  }
  if (want('slop')) {
    let out = '';
    try { out = execFileSync('python3', [path.join(ROOT, 'nexus-design/scripts/slop_scan.py'), 'nexus-design/tests/fixtures/slop-bad.html'], { cwd: ROOT, encoding: 'utf8' }); }
    catch (e) { out = e.stdout; }   // non-zero exit = findings
    fs.writeFileSync(path.join(TMP, 'slop.txt'), out);
  }
} finally {
  await browser.close(); srv.close();
}
console.log(TMP);
