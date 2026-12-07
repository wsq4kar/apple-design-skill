// BEFORE/AFTER pixel comparison of the WebGL2 glass canvas over the fixed Glass Lab scenes.
//
//   node scripts/glass_pixel_diff.mjs --a <root A> --b <root B> [--qa ultra] [--qb ultra] [--out report.json]
//        [--la before] [--lb after] [--shots dir] [--views phone,desktop] [--scenes mix,lines,text,map,native] [--fail-on-diff]
//
// Each root is a repository checkout (e.g. `git archive HEAD` extracted to a temp dir for BEFORE, the working
// tree for AFTER). For every scene (mix, lines, text, map, native) x background (light, dark) x selection-lens
// lift (0, 0.25, 1) x viewport, both roots render one frame with frozen time (?t=4000) and the full drawing
// buffer is read back with readPixels. The report lists, per case, the number of differing pixels, the maximum
// channel difference and a histogram of differences. --qa / --qb pass ?quality= to the lab (ignored by an
// engine without profiles). --shots writes page screenshots of root B (visual review of the other profiles).
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const A = path.resolve(arg('a', path.join(HERE, '..', '..'))), B = path.resolve(arg('b', path.join(HERE, '..', '..')));
const QA = arg('qa', null), QB = arg('qb', null);
const OUT = arg('out', null), SHOTS = arg('shots', null);
const VIEWS = { phone: { width: 393, height: 852, dpr: 2 }, desktop: { width: 1000, height: 620, dpr: 1 } };
const views = arg('views', 'phone,desktop').split(',');
const SCENES = arg('scenes', 'mix,lines,text,map,native').split(',');
const LIFTS = [0, 0.25, 1];

const { chromium } = createRequire(path.join(HERE, '..', 'package.json'))('playwright');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };
const serve = (root) => new Promise((res) => {
  const s = http.createServer((q, r) => {
    const f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
    if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  s.listen(0, '127.0.0.1', () => res(s));
});
const sa = await serve(A), sb = await serve(B);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

async function capture(srv, view, scene, bg, quality, shot) {
  const page = await browser.newPage({ viewport: { width: view.width, height: view.height }, deviceScaleFactor: view.dpr });
  const q = `engine=v3&scene=${scene}&bg=${bg}&t=4000&panel=0${quality ? `&quality=${quality}` : ''}`;
  await page.goto(`http://127.0.0.1:${srv.address().port}/nexus-design/examples/glass-bench/lab.html?${q}`);
  await page.waitForSelector('html[data-ready]', { state: 'attached', timeout: 30000 });
  await page.waitForTimeout(300);
  const out = {};
  for (const lift of LIFTS) {
    const r = await page.evaluate((lift) => {
      const s = window.__scene, gl = s.gl;
      const lens = s.shapes.find((x) => x.el.id === 'lens');
      lens.press = lens.target = lift; lens.vel = 0;
      cancelAnimationFrame(s._raf); s._raf = 0;
      // settle springs, tone and label decisions on a fixed clock, then read the final frame
      let t = 200000;
      for (let i = 0; i < 40; i++) { t += 1000 / 60; s.invalidate(); cancelAnimationFrame(s._raf); s._raf = 0; s._frame(t); }
      cancelAnimationFrame(s._raf); s._raf = 0;
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let bin = ''; for (let i = 0; i < px.length; i += 0x8000) bin += String.fromCharCode.apply(null, px.subarray(i, i + 0x8000));
      return { w, h, b64: btoa(bin), tones: s.shapes.map((x) => x.el.dataset.glassTone || '') };
    }, lift);
    out[lift] = { w: r.w, h: r.h, px: Buffer.from(r.b64, 'base64'), tones: r.tones };
    if (shot && lift === 0.25) await page.screenshot({ path: shot });
  }
  await page.close();
  return out;
}

const cases = [];
try {
  for (const vn of views) for (const scene of SCENES) for (const bg of ['light', 'dark']) {
    const view = VIEWS[vn];
    const shot = SHOTS ? path.join(SHOTS, `${QB || 'default'}-${vn}-${scene}-${bg}.png`) : null;
    if (shot) fs.mkdirSync(SHOTS, { recursive: true });
    const a = await capture(sa, view, scene, bg, QA, null), b = await capture(sb, view, scene, bg, QB, shot);
    for (const lift of LIFTS) {
      const pa = a[lift], pb = b[lift];
      const rec = { view: vn, scene, bg, lift, size: [pa.w, pa.h], sizeB: [pb.w, pb.h], tonesEqual: pa.tones.join() === pb.tones.join() };
      if (pa.w !== pb.w || pa.h !== pb.h) { rec.comparable = false; cases.push(rec); console.log(`${vn} ${scene} ${bg} lift ${lift}: different size ${pa.w}x${pa.h} vs ${pb.w}x${pb.h}`); continue; }
      let diff = 0, max = 0; const hist = {};
      for (let i = 0; i < pa.px.length; i += 4) {
        const d = Math.max(Math.abs(pa.px[i] - pb.px[i]), Math.abs(pa.px[i + 1] - pb.px[i + 1]), Math.abs(pa.px[i + 2] - pb.px[i + 2]), Math.abs(pa.px[i + 3] - pb.px[i + 3]));
        if (d) { diff++; max = Math.max(max, d); const k = d <= 2 ? String(d) : d <= 8 ? '3-8' : d <= 32 ? '9-32' : '>32'; hist[k] = (hist[k] || 0) + 1; }
      }
      Object.assign(rec, { comparable: true, pixels: pa.w * pa.h, differing: diff, maxDiff: max, histogram: hist });
      cases.push(rec);
      console.log(`${vn.padEnd(7)} ${scene.padEnd(6)} ${bg.padEnd(5)} lift ${String(lift).padEnd(4)} differing ${diff} / ${pa.w * pa.h}  max ${max}${rec.tonesEqual ? '' : '  LABEL TONES DIFFER'}`);
    }
  }
} finally { await browser.close(); sa.close(); sb.close(); }
const identical = cases.filter((c) => c.comparable && c.differing === 0).length;
const report = { a: arg('la', 'before'), b: arg('lb', 'after'), qa: QA || 'default', qb: QB || 'default', environment: 'headless Chromium + SwiftShader', cases, identical, total: cases.length,
  maxDiff: Math.max(0, ...cases.filter((c) => c.comparable).map((c) => c.maxDiff)) };
console.log(`identical ${identical}/${cases.length}, max channel difference ${report.maxDiff}`);
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(report, null, 1)); }
// --fail-on-diff: exit 1 when any case differs or cannot be compared (use it for the Ultra regression gate)
if (process.argv.includes('--fail-on-diff') && (identical !== cases.length)) process.exit(1);
