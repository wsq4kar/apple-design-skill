// Performance architecture of the WebGL2 glass engine: bounded / partial redraws stay pixel-identical to a
// full frame, quality profiles compile and render, Auto steps with hysteresis (no oscillation), the async label
// path still reaches 4.5:1, context loss recovers, the lab HUD and the portfolio embed work, and the embed
// falls back without WebGL2. Headless Chromium + SwiftShader. Run: node tests/test_performance.mjs
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: ARGS });
let failures = 0;
const check = (name, cond, detail = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!cond) failures++; };
const open = async (url, vp = { width: 420, height: 520 }) => {
  const page = await browser.newPage({ viewport: vp });
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + url);
  await page.waitForSelector('html[data-ready="true"]', { state: 'attached', timeout: 30000 });
  return { page, errors };
};

try {
  // 1. partial redraws (only the old + new glass boxes) leave exactly the pixels of a full frame
  for (const scene of ['native', 'lines']) {
    const { page, errors } = await open(`/examples/glass-bench/lab.html?scene=${scene}&t=4000&panel=0&quality=ultra`);
    const r = await page.evaluate(() => {
      const s = window.__scene, gl = s.gl, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const read = () => { const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
      const stop = () => { cancelAnimationFrame(s._raf); s._raf = 0; };
      const lens = s.shapes.find((x) => x.el.id === 'lens');
      let t = 50000;
      s.invalidate(); stop(); s._frame(t); stop();
      const m0 = { ...s.metrics };
      const el = document.getElementById('lens');
      const left = parseFloat(getComputedStyle(el).left);
      for (let i = 1; i <= 8; i++) {   // the lens slides and lifts: partial frames only
        t += 16.67; el.style.left = `${left + i * 9}px`; lens.press = lens.target = (i % 4) / 4; lens.vel = 0;
        s._frame(t); stop();
      }
      const partial = read();
      s._full = true; s._frame(t); stop();   // same instant (dt = 0): nothing moves, only the draw path differs
      const full = read();
      let diff = 0; for (let i = 0; i < full.length; i++) if (full[i] !== partial[i]) diff++;
      return { diff, partialFrames: s.metrics.partialFrames - m0.partialFrames, draws: s.metrics.draws - m0.draws };
    });
    check(`${scene}: 8 partial frames, then a full frame of the same state: identical pixels`, r.diff === 0 && r.partialFrames === 8, JSON.stringify(r));
    check(`${scene}: no page errors`, errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // 1b. the bounded pass (backdrop + scissored optics + u_reach early-out) equals one unbounded full-screen
  // pass, also for merged shapes whose blended shadow is wider than any single shape's
  for (const [url, setup, vp] of [
    ['/examples/glass-bench/lab.html?scene=native&t=4000&panel=0&quality=ultra', null, 520],
    ['/examples/glass-bench/lab.html?scene=mix&t=4000&panel=0&quality=ultra', null, 520],
    ['/examples/glass-bench/lab.html?scene=lines&t=4000&panel=0&quality=ultra', 'bars', 520],        // one full pass + u_reach
    ['/examples/glass-bench/lab.html?scene=lines&t=4000&panel=0&quality=ultra', 'small-bars', 900],  // scissored boxes
    ['/examples/glass-bench/lab.html?scene=lines&t=4000&panel=0&quality=ultra', 'near', 900],        // per-shape reach (merge 0)
  ]) {
    const { page, errors } = await open(url, { width: vp, height: vp });
    const r = await page.evaluate((setup) => {
      const s = window.__scene, gl = s.gl;
      if (setup === 'near') {   // merge 0: a small resting pill inside the wide shadow of a lifted capsule
        for (const x of [...s.shapes]) s.remove(x.el);
        s.opts.merge = 0;
        const mk = (l, t, w, h) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:${l}px;top:${t}px;width:${w}px;height:${h}px;border-radius:${Math.min(w, h) / 2}px`; document.body.append(d); return d; };
        s.add(mk(200, 200, 220, 70), { lift: 1 }); s.add(mk(250, 300, 60, 28)); s.add(mk(600, 600, 80, 40), { elevation: 1.7 });
      } else if (setup) {   // two thin lifted bars crossing, merged: their blended shadow is wider than either bar's
        for (const x of [...s.shapes]) s.remove(x.el);
        s.opts.merge = 2;
        const L = setup === 'bars' ? 300 : 120, c = setup === 'bars' ? 260 : 300;
        const mk = (w, h) => { const d = document.createElement('div'); d.style.cssText = `position:fixed;left:${c - w / 2}px;top:${c - h / 2}px;width:${w}px;height:${h}px;border-radius:${Math.min(w, h) / 2}px`; document.body.append(d); return d; };
        s.add(mk(L, 10), { lift: 1 }); s.add(mk(10, L), { lift: 1 });
      }
      const stop = () => { cancelAnimationFrame(s._raf); s._raf = 0; };
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const read = () => { const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); return px; };
      let t = 90000; for (let i = 0; i < 30; i++) { t += 16.67; s.invalidate(); stop(); s._frame(t); stop(); }
      const bounded = read(), m = { ...s.metrics };
      s._unbounded = true; s.invalidate(); stop(); s._frame(t); stop(); s._unbounded = false;
      const ref = read();
      let diff = 0, max = 0; for (let i = 0; i < ref.length; i++) { const d = Math.abs(ref[i] - bounded[i]); if (d) { diff++; max = Math.max(max, d); } }
      return { diff, max, draws: m.draws, frames: m.frames };
    }, setup);
    if (setup === 'small-bars' || setup === 'near') check(`${setup}: the scissored path was used (more draws than frames)`, r.draws > r.frames, JSON.stringify(r));
    check(`bounded pass = unbounded reference (${setup || url.match(/scene=(\w+)/)[1]})`, r.diff === 0, JSON.stringify(r));
    check('no page errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // 2. quality profiles: API, render scale, shader variants, event
  {
    const { page, errors } = await open('/examples/glass-bench/lab.html?scene=mix&t=4000&panel=0', { width: 400, height: 500 });
    const r = await page.evaluate(() => {
      const s = window.__scene, out = { start: [s.quality, s.profile], rows: [], events: [] };
      s.canvas.addEventListener('glassprofilechange', (e) => out.events.push(e.detail.profile));
      for (const q of ['ultra', 'high', 'balanced', 'performance', 'auto']) {
        s.quality = q; cancelAnimationFrame(s._raf); s._raf = 0; s._frame(performance.now()); cancelAnimationFrame(s._raf); s._raf = 0;
        out.rows.push({ q, profile: s.profile, w: s.canvas.width, dpr: s.dpr, err: s.gl.getError() });
      }
      try { s.setQuality('potato'); out.bad = 'accepted'; } catch { out.bad = 'rejected'; }
      return out;
    });
    check('quality: default is auto, resolving to ultra', r.start[0] === 'auto' && r.start[1] === 'ultra', r.start.join());
    check('quality: every profile renders without GL errors', r.rows.every((x) => x.err === 0), JSON.stringify(r.rows));
    const w = Object.fromEntries(r.rows.map((x) => [x.q, x.w]));
    check('quality: ultra and high keep the full buffer; dpr 1 never drops below 1 px per CSS px', w.ultra === 400 && w.high === 400 && w.balanced === 400 && w.performance === 400, JSON.stringify(w));
    check('quality: unknown profile rejected; glassprofilechange fired', r.bad === 'rejected' && r.events.includes('performance'), `${r.bad} ${r.events}`);
    check('quality: no page errors', errors.length === 0, errors.join(' | '));
    await page.close();
    const p2 = await browser.newPage({ viewport: { width: 400, height: 500 }, deviceScaleFactor: 2 });
    await p2.goto(`${base}/examples/glass-bench/lab.html?scene=mix&t=4000&panel=0&quality=performance`);
    await p2.waitForSelector('html[data-ready="true"]', { state: 'attached' });
    const sc = await p2.evaluate(() => ({ w: window.__scene.canvas.width, dpr: window.__scene.dpr, p: window.__scene.profile }));
    check('quality: ?quality=performance at DPR 2 renders at 0.6 x (1.2 px per CSS px)', sc.p === 'performance' && sc.w === 480 && Math.abs(sc.dpr - 1.2) < 1e-9, JSON.stringify(sc));
    await p2.close();
  }

  // 3. Auto: steps down on long frames, holds, steps up when frames are short again, no oscillation
  {
    const { page } = await open('/examples/glass-bench/lab.html?scene=lines&t=4000&panel=0');
    const r = await page.evaluate(() => {
      const s = window.__scene; let t = 1e6;
      const feed = (n, ms) => { for (let i = 0; i < n; i++) { s._reqAt = t - 1; s._lastFrameEnd = t; t += ms; s._sampleAuto(t); } return s.profile; };
      cancelAnimationFrame(s._raf); s._raf = 0;
      s._lastFrameAt = t;
      const out = {};
      out.steady = feed(300, 16.67);
      out.middle = feed(600, 22);                 // between the up and down thresholds: no change at all
      out.changesMiddle = s.metrics.profileChanges;
      out.slow = feed(120, 40);                   // two bad windows -> one step down
      out.slower = feed(240, 40);
      out.recover = feed(240, 16.67);             // four good windows, but inside the 4 s hold-off: stays down
      out.later = feed(600, 16.67);
      out.relapse = feed(120, 40);
      out.hold = s._auto.upHold;
      out.log = s._auto.log.map((x) => `${x.from}>${x.to}`);
      s.quality = 'auto'; out.lowPower = feed(600, 33.33);   // iOS Low Power Mode from the start: rAF capped at 30 Hz
      s.quality = 'ultra'; out.fixed = feed(600, 60);   // a fixed profile never adapts
      return out;
    });
    check('auto: stays ultra at the refresh rate and under moderate load', r.steady === 'ultra' && r.middle === 'ultra' && r.changesMiddle === 0, JSON.stringify(r));
    check('auto: steps down one profile per two bad windows', r.slow === 'high' && ['balanced', 'performance'].includes(r.slower), `${r.slow} then ${r.slower}`);
    check('auto: steps back up only after the hold-off, and the hold doubles after a relapse', r.recover !== 'ultra' && r.hold > 4000, JSON.stringify(r.log) + ` hold ${r.hold}`);
    check('auto: a steady 30 Hz cadence (Low Power Mode) is not a reason to step down', r.lowPower === 'ultra', r.lowPower);
    check('auto: a fixed profile ignores frame times', r.fixed === 'ultra');
    await page.close();
  }

  // 4. async label readback (High and below) still reaches 4.5:1 once the colour settles
  for (const colorScheme of ['light', 'dark']) {
    const page = await browser.newPage({ viewport: { width: 400, height: 240 }, colorScheme });
    await page.goto(`${base}/tests/fixtures/contrast-test.html`);
    await page.waitForSelector('html[data-ready="true"]', { state: 'attached' });
    const r = await page.evaluate(async () => {
      const scene = window.__contrastScene; scene.setQuality('high');
      const frames = await window.run();
      const settled = frames.filter((f) => f.i >= 20);
      return { worst: Math.min(...settled.map((f) => f.contrast)), n: settled.length, async: scene.metrics.asyncReadbacks, sync: scene.metrics.readbacks };
    });
    check(`${colorScheme}: high profile labels >= 4.5:1 after 20 frames on every backdrop`, r.worst >= 4.5 && r.async > 0, JSON.stringify(r));
    await page.close();
  }

  // 5. context loss and restore: the scene draws again
  {
    const { page, errors } = await open('/examples/glass-bench/lab.html?scene=lines&t=4000&panel=0');
    const r = await page.evaluate(async () => {
      const s = window.__scene, ext = s.gl.getExtension('WEBGL_lose_context');
      const wait = (ms) => new Promise((q) => setTimeout(q, ms));
      ext.loseContext(); await wait(100);
      const lost = s._lost;
      ext.restoreContext(); await wait(400);
      const f0 = s.metrics.frames; s.invalidate(); await wait(300);
      return { lost, restored: !s._lost && s.supported, drew: s.metrics.frames > f0, err: s.gl.getError() };
    });
    check('context loss: marked lost, restored, draws again', r.lost && r.restored && r.drew && r.err === 0, JSON.stringify(r));
    // High profile: lose the context while an async label batch is in flight, then read labels again
    const a = await page.evaluate(async () => {
      const s = window.__scene, ext = s.gl.getExtension('WEBGL_lose_context');
      const wait = (ms) => new Promise((q) => setTimeout(q, ms));
      s.setQuality('high'); s._relabel = true; s.invalidate(); await wait(60);
      s._relabel = true; s._statsAt = 0; cancelAnimationFrame(s._raf); s._raf = 0; s._frame(performance.now());
      const inFlight = !!s._pending;
      ext.loseContext(); await wait(100); ext.restoreContext(); await wait(400);
      const before = s.metrics.asyncReadbacks;
      s._relabel = true; s._statsAt = 0; s.invalidate(); await wait(400);
      const tones = s.shapes.filter((x) => x.variant !== 'clear').map((x) => x.el.dataset.glassTone);
      return { inFlight, again: s.metrics.asyncReadbacks > before, pending: !!s._pending, tones, err: s.gl.getError() };
    });
    check('context loss with an async label batch in flight: labels are read again after restore', a.inFlight && a.again && !a.pending && a.err === 0 && a.tones.every(Boolean), JSON.stringify(a));
    check('context loss: no page errors', errors.length === 0, errors.join(' | '));
    await page.close();
  }

  // 6. offscreen: no frames are scheduled while the canvas is out of view; one full frame on return
  {
    const { page } = await open('/examples/glass-bench/lab.html?scene=lines&t=4000&panel=0');
    const r = await page.evaluate(async () => {
      const s = window.__scene; const wait = (ms) => new Promise((q) => setTimeout(q, ms));
      await wait(200);
      s._offscreen = true; const f0 = s.metrics.frames; s.invalidate(); await wait(200);
      const idle = s.metrics.frames === f0 && s._deferred;
      s._offscreen = false; s._io.takeRecords(); s._deferred = false; s._full = true; s.requestFrame(); await wait(200);
      return { idle, resumed: s.metrics.frames > f0 };
    });
    check('offscreen: deferred while out of view, resumes', r.idle && r.resumed, JSON.stringify(r));
    await page.close();
  }

  // 7. lab HUD: off by default, on with ?hud=1, exports JSON
  {
    const { page, errors } = await open('/examples/glass-bench/lab.html?scene=native');
    check('hud: absent by default', await page.evaluate(() => !document.querySelector('.nx-hud')));
    await page.close();
    const h = await open('/examples/glass-bench/lab.html?scene=mix&hud=1');
    await h.page.waitForSelector('.nx-hud', { timeout: 10000 });
    await h.page.waitForTimeout(1200);
    const r = await h.page.evaluate(async () => {
      const { mountGlassHud } = await import('/components/liquid-glass/glass-hud.js');
      const hud = mountGlassHud(window.__scene, { context: { scene: 'mix' } });
      await new Promise((q) => setTimeout(q, 600));
      const s = hud.snapshot(); hud.destroy();
      return { keys: Object.keys(s), profile: s.profile, fps: s.fps, canvas: s.render.canvas, rows: document.querySelector('.nx-hud [data-k="rows"]').textContent };
    });
    check('hud: snapshot has fps, percentiles, render, profile', ['fps', 'frame_ms', 'dropped_frames', 'engine', 'render', 'profile'].every((k) => r.keys.includes(k)) && r.fps > 0, JSON.stringify(r).slice(0, 300));
    check('hud: panel shows profile and readbacks', /profile/.test(r.rows) && /readbacks/.test(r.rows), r.rows.slice(0, 200));
    check('hud: no page errors', h.errors.length === 0 && errors.length === 0, [...h.errors, ...errors].join(' | '));
    await h.page.close();
  }

  // 8. portfolio embed: WebGL2 path and the fallback without it
  {
    const { page, errors } = await open('/examples/portfolio/index.html', { width: 900, height: 900 });
    const r = await page.evaluate(() => ({ supported: window.__glass.supported, shapes: window.__glass.scene.shapes.length, h1: document.querySelector('h1').textContent, title: document.querySelector('.nx-embed__title').textContent, desc: !!document.querySelector('meta[name=description]') }));
    check('embed: WebGL2 glass with a card and a lens, real text in the DOM', r.supported && r.shapes === 2 && r.h1 && r.title && r.desc, JSON.stringify(r));
    check('embed: no page errors', errors.length === 0, errors.join(' | '));
    await page.close();
    const nogl = await chromium.launch({ args: [...ARGS, '--disable-webgl2'] });
    const p = await nogl.newPage({ viewport: { width: 600, height: 700 } });
    const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(`${base}/examples/portfolio/index.html`);
    await p.waitForSelector('html[data-ready="true"]', { state: 'attached' });
    const f = await p.evaluate(() => ({ supported: window.__glass.supported, cls: document.getElementById('hero').className, flat: getComputedStyle(document.querySelector('.nx-embed__flat')).display }));
    check('embed: without WebGL2 falls back to the flat canvas and a solid card, no errors', !f.supported && /nx-embed--fallback/.test(f.cls) && f.flat === 'block' && errs.length === 0, JSON.stringify(f) + errs.join(' | '));
    await nogl.close();
  }
} finally { await browser.close(); server.close(); }
console.log(failures ? `\n${failures} check(s) failed` : '\nall performance checks passed');
process.exit(failures ? 1 : 0);
