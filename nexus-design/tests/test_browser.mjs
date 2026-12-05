// Browser tests (headless Chromium via Playwright, software GL through SwiftShader).
//  1. WebGL2 glass shader: compiles, renders, refracts INWARD at the rim, leaves the center and the
//     outside untouched, and switches to a solid fill under Reduce Transparency.
//  2. Examples: visual_audit.mjs runs on both demos with zero critical findings and zero console errors.
// Run: node tests/test_browser.mjs   (after `npm install && npx playwright install chromium`)
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

function decodePNG(buf) {
  let pos = 8, w, h, ct; const idat = [];
  while (pos < buf.length) { const len = buf.readUInt32BE(pos); const type = buf.toString('ascii', pos + 4, pos + 8); const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; } else if (type === 'IDAT') idat.push(data); else if (type === 'IEND') break; pos += 12 + len; }
  const bpp = ct === 6 ? 4 : 3; const raw = zlib.inflateSync(Buffer.concat(idat)); const stride = w * bpp; const out = Buffer.alloc(w * h * 4); let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) { const f = raw[y * (stride + 1)]; const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) { const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0; let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; } line[i] = v & 255; }
    for (let x = 0; x < w; x++) { const s = x * bpp, d = (y * w + x) * 4; out[d] = line[s]; out[d + 1] = line[s + 1]; out[d + 2] = line[s + 2]; out[d + 3] = 255; } prev = line; }
  return { w, h, data: out };
}

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

let failures = 0;
// optics model prediction (glass-material.js rim: bezel 15, pull 1/3, falloff 2.5; fixture radius 30 CSS px):
// pixel x samples the backdrop at x + pull(within), within measured from the left edge at x = 100
const RIM = { bezel: 15, pull: 1 / 3, falloff: 2.5 };
// optics v3 (WebGL2): Snell through the convex bezel, same functions as the shader mirror in glass-material.js
const { GLASS, bezelShift, bezelScale } = await import('../components/liquid-glass/glass-material.js');
function expectedSampleV3(x, edge, dir, radius = 30) {
  const O = GLASS.optics, B = Math.min(15, radius);
  const within = dir > 0 ? (x + 0.5) - edge : edge - (x + 0.5);
  const D = B * bezelShift(Math.min(within / B, 1), O.tau, O.ior, O.gap, O.power) * bezelScale(O.tau, O.ior, O.minSlope, O.gap, O.power, O.lift.tau);
  return x + dir * D;
}
function expectedSample(x, edge, dir, radius = 30) {
  const within = dir > 0 ? (x + 0.5) - edge : edge - (x + 0.5);
  const band = Math.min(Math.max(RIM.bezel, 1), radius);
  const amp = Math.min(radius * RIM.pull, 0.85 * band / RIM.falloff);
  const pull = amp * Math.pow(1 - Math.min(within / band, 1), RIM.falloff);
  return x + dir * pull;
}
const check = (name, cond, detail = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!cond) failures++; };

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  // ---- 1. shader behaviour
  for (const dpr of [1, 2]) {
    const page = await browser.newPage({ viewport: { width: 400, height: 200 }, deviceScaleFactor: dpr });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${base}/tests/fixtures/shader-test.html`);
    await page.waitForSelector('html[data-ready="true"]', { timeout: 15000 });
    await page.waitForTimeout(300);
    check(`[dpr ${dpr}] WebGL2 scene supported`, await page.evaluate(() => window.sceneSupported));
    check(`[dpr ${dpr}] no page errors`, errors.length === 0, errors.join(' | '));
    const ramp = (x) => Math.round((x / 399) * 255);
    const px = (x, y) => page.evaluate(([a, b]) => window.readPixel(a, b), [x, y]);
    const outside = await px(50, 100);
    check(`[dpr ${dpr}] outside glass = source`, Math.abs(outside[0] - ramp(50)) <= 3, `r=${outside[0]} expected≈${ramp(50)}`);
    const center = await px(200, 100);
    check(`[dpr ${dpr}] flat top not displaced`, Math.abs(center[0] - ramp(200)) <= 4, `r=${center[0]} expected≈${ramp(200)}`);
    const leftRim = await px(101, 100);
    const rightRim = await px(298, 100);
    const eL = ramp(expectedSampleV3(101, 100, +1)), eR = ramp(expectedSampleV3(298, 300, -1));
    check(`[dpr ${dpr}] left rim pulls inward as the optics model predicts`, leftRim[0] > ramp(101) && Math.abs(leftRim[0] - eL) <= 1, `r=${leftRim[0]} model=${eL} unrefracted=${ramp(101)}`);
    check(`[dpr ${dpr}] right rim pulls inward as the optics model predicts`, rightRim[0] < ramp(298) && Math.abs(rightRim[0] - eR) <= 1, `r=${rightRim[0]} model=${eR} unrefracted=${ramp(298)}`);
    await page.close();
  }
  // DOM engine: refraction through backdrop-filter, measured on a real screenshot
  {
    const page = await browser.newPage({ viewport: { width: 400, height: 200 }, deviceScaleFactor: 1 });
    await page.goto(`${base}/tests/fixtures/shader-test.html?engine=dom`);
    await page.waitForSelector('html[data-ready="true"]');
    await page.waitForTimeout(400);
    const png = await page.screenshot();
    const img = decodePNG(png);
    const r = (x, y) => img.data[(y * img.w + x) * 4];
    const ramp = (x) => Math.round((x / 399) * 255);
    check('[dom] outside glass = source', Math.abs(r(50, 100) - ramp(50)) <= 3, `r=${r(50, 100)}`);
    check('[dom] flat top not displaced', Math.abs(r(200, 100) - ramp(200)) <= 4, `r=${r(200, 100)} expected≈${ramp(200)}`);
    const eL = ramp(expectedSample(101, 100, +1)), eR = ramp(expectedSample(298, 300, -1));
    check('[dom] left rim pulls inward as the optics model predicts', r(101, 100) > ramp(101) && Math.abs(r(101, 100) - eL) <= 1, `r=${r(101, 100)} model=${eL}`);
    check('[dom] right rim pulls inward as the optics model predicts', r(298, 100) < ramp(298) && Math.abs(r(298, 100) - eR) <= 1, `r=${r(298, 100)} model=${eR}`);
    await page.close();
  }
  {
    const page = await browser.newPage({ viewport: { width: 400, height: 200 }, deviceScaleFactor: 1 });
    await page.goto(`${base}/tests/fixtures/shader-test.html?rt=1`);
    await page.waitForSelector('html[data-ready="true"]');
    await page.waitForTimeout(300);
    const a = await page.evaluate(() => window.readPixel(150, 100));
    const b = await page.evaluate(() => window.readPixel(250, 100));
    check('reduce transparency → solid fill (no backdrop visible)', Math.abs(a[0] - b[0]) <= 2 && a[0] > 230, `r150=${a[0]} r250=${b[0]}`);
    await page.close();
  }

  // ---- SF Symbols template renderer (synthetic template, no Apple artwork)
  {
    const page = await browser.newPage({ viewport: { width: 900, height: 200 } });
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${base}/tests/fixtures/symbol-test.html`);
    await page.waitForSelector('html[data-ready="true"]', { state: 'attached', timeout: 15000 });
    const r = await page.evaluate(() => {
      const box = (id) => { const e = document.querySelector(`#${id} svg`) || document.getElementById(id); const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, bottom: b.bottom }; };
      return { reg: box('reg'), semi: box('semi'), blk: box('blk'), lg: box('lg'), src: [...document.querySelectorAll('nx-symbol')].map((e) => e.dataset.source),
        variant: document.getElementById('semi').dataset.variant, parsedD: window.parsed.layers[0].paint[0].d,
        mixed: window.parsedMixed.source, mixedD: window.parsedMixed.layers[1].paint[0].d, pwned: window.pwned || 0,
        plain: document.querySelector('#plain svg')?.outerHTML || '', mixSrc: document.getElementById('mix').dataset.variant,
        fill: document.querySelector('#mc svg > g path').getAttribute('fill'), baseline: document.getElementById('bl').getBoundingClientRect().bottom,
        hole: !!document.querySelector('#reg g[mask] path') && !!document.querySelector('#reg mask path[fill="black"]') };
    });
    check('symbol: template source used, fallback for unknown file', r.src.slice(0, 5).every((s) => s === 'sf-symbols-template') && r.src[5] === 'framework7', r.src.join(','));
    check('symbol: Regular-S is 100x70 units -> 1.0em x 0.7em at 100px (scale medium from S: x1/0.792)', Math.abs(r.reg.w - 100 / 0.792) < 1 && Math.abs(r.reg.h - 70 / 0.792) < 1, JSON.stringify(r.reg));
    check('symbol: semibold interpolated Regular~Black at t=0.4', r.variant === 'Regular-S~Black-S@0.4', r.variant);
    check('symbol: weight 650 outline = midpoint of Regular and Black masters', r.parsedD === 'M 10 5 L 100 5 L 100 -70 L 10 -70 Z', r.parsedD);
    check('symbol: outline bottom (y=0 units) sits on the text baseline', Math.abs(r.reg.bottom - r.baseline) <= 0.5, `${r.reg.bottom} vs ${r.baseline}`);
    check('symbol: black master taller than regular (descends 10 units)', r.blk.h > r.reg.h && r.blk.bottom > r.reg.bottom, `${r.blk.h} vs ${r.reg.h}`);
    check('symbol: large = medium x 1.277', Math.abs(r.lg.h / r.reg.h - 1.277) < 0.01, (r.lg.h / r.reg.h).toFixed(3));
    check('symbol: multicolor takes the template colour; clear-behind becomes a mask', r.fill === '#28CD41' && r.hole, r.fill);
    check('symbol: incompatible masters snap the WHOLE symbol to the nearest master', !r.mixed.interpolated && r.mixed.lo === 'Black-S' && r.mixedD === 'M50-20L70-20L70-40L50-40Z', JSON.stringify(r.mixed) + ' ' + r.mixedD);
    check('symbol: plain SVG sanitised (no script/on*/javascript:)', r.pwned === 0 && !/script|onload|javascript:/i.test(r.plain) && /currentColor/.test(r.plain), r.plain.slice(0, 160));
    const hid = await page.evaluate(async () => { document.getElementById('hidden').style.display = 'block'; await new Promise((q) => requestAnimationFrame(q)); const b = document.querySelector('#hid svg').getBoundingClientRect(); return { w: b.width, h: b.height, vb: document.querySelector('#hid svg').getAttribute('viewBox') }; });
    check('symbol: rendered inside display:none gets real geometry when shown', Math.abs(hid.w - r.reg.w) < 0.5 && Math.abs(hid.h - r.reg.h) < 0.5, JSON.stringify(hid));
    const a11y = await page.evaluate(async () => { const e = document.getElementById('lab'); const before = [e.getAttribute('role'), e.getAttribute('aria-hidden')]; e.setAttribute('aria-label', 'Stop'); const mid = [e.getAttribute('role'), e.getAttribute('aria-hidden')]; e.removeAttribute('aria-label'); return { before, mid, after: [e.getAttribute('role'), e.getAttribute('aria-hidden')] }; });
    check('symbol: aria-label toggles role=img / aria-hidden both ways', JSON.stringify(a11y) === JSON.stringify({ before: [null, 'true'], mid: ['img', null], after: [null, 'true'] }), JSON.stringify(a11y));
    check('symbol: no page errors', errors.length === 0, errors.join('; '));
    await page.close();
  }

  // ---- 2. examples pass the visual audit without critical findings
  for (const ex of ['examples/maps-glass/index.html', 'examples/settings/index.html', 'examples/components/index.html']) {
    const out = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TMPDIR || '/tmp'), 'nexus-audit-'));
    let code = 0;
    try {
      execFileSync('node', [path.join(ROOT, 'scripts', 'visual_audit.mjs'), path.join(ROOT, ex), '--root', ROOT, '--out', out, '--viewports', 'mobile', '--states', 'default,reduced-transparency,increased-contrast'], { stdio: 'pipe' });
    } catch (e) { code = e.status; }
    const report = JSON.parse(fs.readFileSync(path.join(out, 'report.json'), 'utf8'));
    const majors = report.runs.flatMap((r) => r.findings.filter((f) => f.severity === 'major').map((f) => `${r.name}:${f.kind}`));
    check(`${ex}: audit exit 0 and no critical findings`, code === 0 && report.critical.length === 0, JSON.stringify(report.critical).slice(0, 300));
    check(`${ex}: no major findings`, majors.length === 0, majors.join(', '));
    check(`${ex}: screenshots written`, report.runs.every((r) => fs.existsSync(path.resolve(r.screenshot)) || fs.existsSync(path.join(out, path.basename(r.screenshot)))));
    fs.rmSync(out, { recursive: true, force: true });
  }
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nall browser checks passed');
process.exit(failures ? 1 : 0);
