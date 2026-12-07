// Reproducible frame benchmark of the WebGL2 Liquid Glass engine (Glass Lab scenes, frozen time).
//
//   node scripts/bench_glass.mjs [--root <repo root>] [--out file.json] [--frames 120]
//        [--scenes mix,native] [--dprs 1,2,3] [--quality ultra] [--label after]
//
// --root lets you run the SAME harness against another checkout (e.g. `git archive HEAD` extracted to a
// temp dir) so BEFORE and AFTER are measured identically. The lab is loaded with ?t=<ms> (frozen content,
// no lab animation loop, controls hidden); the harness then drives GlassScene._frame() itself with a fixed
// 60 Hz clock so springs, the 100 ms statistics throttle and the label readback cadence are deterministic.
//
// Per frame it records:
//   cpu_ms   performance.now() around _frame() (JS + WebGL command submission; no GPU wait)
//   total_ms cpu + a 1x1 readPixels that waits for the GPU to finish the frame
//   gpu_ms   EXT_disjoint_timer_query_webgl2 when the browser exposes it (null otherwise)
// and counts texture uploads (texImage2D / texSubImage2D), mip generations, GL readbacks (readPixels,
// excluding the harness's own sync), 2D getImageData calls and draw calls by wrapping the context methods.
//
// Workloads per scene and DPR:
//   static   the source is unchanged, the selection lens lift oscillates (interaction / spring frames)
//   animated the source is re-uploaded every frame (like the lab's mix scene or a video)
//
// IMPORTANT: headless Chromium renders WebGL with SwiftShader, a CPU rasteriser. These are NOT phone numbers:
// compare BEFORE against AFTER in the same environment only. Real-device numbers come from the lab HUD (?hud=1).
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = path.resolve(arg('root', path.join(HERE, '..', '..')));
const OUT = arg('out', null);
const FRAMES = Number(arg('frames', 120));
const SCENES = arg('scenes', 'mix,native').split(',');
const DPRS = arg('dprs', '1,2,3').split(',').map(Number);
const QUALITY = arg('quality', null);
const LABEL = arg('label', path.basename(ROOT));
const VIEW = { width: 393, height: 852 };   // phone-sized CSS viewport (iPhone 17 Pro class), at several DPRs

const { chromium } = createRequire(path.join(HERE, '..', 'package.json'))('playwright');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const BROWSER = `chromium ${browser.version()}`;

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))] : null; };
const summary = (a) => a.length && a[0] != null ? { mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3), p50: +pct(a, 0.5).toFixed(3), p95: +pct(a, 0.95).toFixed(3), p99: +pct(a, 0.99).toFixed(3) } : null;

const runs = [];
try {
  for (const scene of SCENES) for (const dpr of DPRS) {
    const page = await browser.newPage({ viewport: VIEW, deviceScaleFactor: dpr });
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    const qs = `engine=v3&scene=${scene}&t=4000&panel=0${QUALITY ? `&quality=${QUALITY}` : ''}`;
    await page.goto(`http://127.0.0.1:${srv.address().port}/nexus-design/examples/glass-bench/lab.html?${qs}`);
    await page.waitForSelector('html[data-ready]', { state: 'attached', timeout: 30000 });
    await page.waitForTimeout(400);
    for (const workload of ['static', 'animated']) {
      const r = await page.evaluate(({ N, workload }) => {
        const s = window.__scene, gl = s.gl;
        const count = { upload: 0, mip: 0, readPixels: 0, getImageData: 0, draw: 0 };
        const wrap = (obj, name, key) => { const f = obj[name]; obj[name] = function (...a) { count[key]++; return f.apply(this, a); }; return () => { obj[name] = f; }; };
        const sync = gl.readPixels.bind(gl);
        const undo = [wrap(gl, 'texImage2D', 'upload'), wrap(gl, 'texSubImage2D', 'upload'), wrap(gl, 'generateMipmap', 'mip'),
          wrap(gl, 'readPixels', 'readPixels'), wrap(gl, 'drawArrays', 'draw'), wrap(CanvasRenderingContext2D.prototype, 'getImageData', 'getImageData')];
        const tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
        const px = new Uint8Array(4);
        const lens = s.shapes.find((x) => x.el.id === 'lens');
        cancelAnimationFrame(s._raf); s._raf = 0;
        const cpu = [], total = [], gpu = [];
        let t = 100000;
        const baseCount = { ...count };
        for (let i = 0; i < N; i++) {
          t += 1000 / 60;
          if (lens) { const v = 0.5 + 0.5 * Math.sin(i * 0.2); lens.press = lens.target = v; lens.vel = 0; }
          if (workload === 'animated') s.invalidate();
          cancelAnimationFrame(s._raf); s._raf = 0;
          let q = null; if (tq) { q = gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT, q); }
          const a = performance.now();
          s._frame(t);
          const b = performance.now();
          if (q) gl.endQuery(tq.TIME_ELAPSED_EXT);
          sync(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const c = performance.now();
          cpu.push(b - a); total.push(c - a);
          if (q) { gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) ? gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 : null); gl.deleteQuery(q); }
        }
        cancelAnimationFrame(s._raf); s._raf = 0;
        undo.forEach((u) => u());
        const per = {}; for (const k in count) per[k] = (count[k] - baseCount[k]) / N;
        return { cpu, total, gpu, perFrame: per, canvas: [gl.drawingBufferWidth, gl.drawingBufferHeight], effectiveDpr: s.dpr, profile: s.quality ?? null, timerQuery: !!tq };
      }, { N: FRAMES, workload });
      runs.push({ scene, dpr, workload, canvas: r.canvas, effectiveDpr: r.effectiveDpr, profile: r.profile, timerQuery: r.timerQuery,
        cpu_ms: summary(r.cpu), total_ms: summary(r.total), gpu_ms: r.gpu.length && r.gpu.every((g) => g != null) ? summary(r.gpu) : null,
        per_frame: Object.fromEntries(Object.entries(r.perFrame).map(([k, v]) => [k, +v.toFixed(3)])), errors });
      console.log(`${scene.padEnd(7)} dpr ${dpr} ${workload.padEnd(8)} canvas ${r.canvas.join('x').padEnd(9)} cpu p50 ${summary(r.cpu).p50.toFixed(2)} ms  total p50 ${summary(r.total).p50.toFixed(2)} p95 ${summary(r.total).p95.toFixed(2)} ms  per frame ${JSON.stringify(runs.at(-1).per_frame)}`);
    }
    await page.close();
  }
} finally { await browser.close(); srv.close(); }

const result = {
  label: LABEL, date: new Date().toISOString(), frames: FRAMES, viewport_css: VIEW, quality: QUALITY || 'default',
  environment: { note: 'Headless Chromium + SwiftShader (CPU rasteriser). NOT a phone measurement: compare BEFORE/AFTER ratios only.',
    browser: BROWSER, node: process.version, cpu: os.cpus()[0]?.model, cores: os.cpus().length, platform: `${os.platform()} ${os.release()}` },
  runs,
};
if (OUT) { fs.mkdirSync(path.dirname(path.resolve(OUT)), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(result, null, 1)); console.log(`wrote ${OUT}`); }
