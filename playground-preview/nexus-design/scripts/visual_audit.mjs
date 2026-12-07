#!/usr/bin/env node
// Nexus Design — visual audit of a running web UI.
//
// Captures REAL screenshots across a state matrix and measures what can be measured:
//   viewports × color schemes × accessibility states (reduced motion, reduced transparency,
//   increased contrast, forced colors), then per screenshot:
//   - text contrast measured against the ACTUAL rendered pixels behind each text element
//     (works over glass, images and canvases), WCAG 2 ratio vs HIG/WCAG AA thresholds
//   - interactive hit targets vs 44x44 (iOS default) / 28x28 (minimum) CSS px
//   - smallest font size vs 11 px (iOS minimum), number of font families/sizes/weights
//   - spacing values on a 4 px grid, corner-radius variety, concentric nested corners
//   - glass surfaces (backdrop-filter) count, opaque "glass" impostors
//   - AI-slop DOM signals: emoji used as icons, gradient text, saturated glows, infinite animations
//   - horizontal overflow, console errors, failed requests
// It does NOT judge taste. Use the report + screenshots for the Visual Quality Score
// (references/visual-review.md, scripts/vqs.py) and an independent reviewer (Codex).
//
// Usage:
//   node scripts/visual_audit.mjs <url | file.html | dir> [options]
//   --out DIR                 output directory (default ./nexus-audit)
//   --root DIR                static server root for local files (default: cwd)
//   --viewports LIST          mobile,tablet,desktop or WxH (default mobile,desktop)
//   --schemes LIST            light,dark (default light,dark)
//   --states LIST             default,reduced-motion,reduced-transparency,increased-contrast,forced-colors
//                             (default default,reduced-transparency,increased-contrast)
//   --ready SELECTOR          wait for selector (default: html[data-ready="true"] if present within 3s)
//   --full                    full-page screenshots
//   --dpr N                   device scale factor (default 2)
//   --query STR               query string appended to the page URL (e.g. "menu=1&theme=dark")
//   --label STR               prefix for screenshot names (default none)
//   --zoom N                  CSS zoom applied to the page (2 = 200% text/page zoom evidence, WCAG 1.4.4)
// Exit code: 0 when no critical finding, 2 when critical findings exist, 1 on tool error.

import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
if (!args.length || args.includes('--help')) {
  console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
  process.exit(args.length ? 0 : 1);
}
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const flag = (name) => args.includes(`--${name}`);
const target = args[0];
const outDir = path.resolve(opt('out', 'nexus-audit'));
const root = path.resolve(opt('root', process.cwd()));
const VIEWPORTS = { mobile: [390, 844], tablet: [820, 1180], desktop: [1440, 900] };
const viewports = opt('viewports', 'mobile,desktop').split(',').map((v) => (VIEWPORTS[v] ? [v, ...VIEWPORTS[v]] : [v, ...v.split('x').map(Number)]));
const schemes = opt('schemes', 'light,dark').split(',');
const states = opt('states', 'default,reduced-transparency,increased-contrast').split(',');
const dpr = Number(opt('dpr', 2));
fs.mkdirSync(outDir, { recursive: true });

// ---------------------------------------------------------------- static server
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.json': 'application/json', '.glsl': 'text/plain' };
async function serve(dir) {
  const server = http.createServer((req, res) => {
    const p = path.normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    let f = path.join(dir, p);
    if (!f.startsWith(dir)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return server;
}

// ---------------------------------------------------------------- minimal PNG decoder (RGBA/RGB 8-bit)
function decodePNG(buf) {
  let pos = 8; let w, h, ct; const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos); const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8) throw new Error('only 8-bit PNG'); }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : (() => { throw new Error(`PNG color type ${ct} unsupported`); })();
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * bpp; const out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]; const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      line[i] = v & 255;
    }
    for (let x = 0; x < w; x++) { const s = x * bpp, d = (y * w + x) * 4; out[d] = line[s]; out[d + 1] = line[s + 1]; out[d + 2] = line[s + 2]; out[d + 3] = bpp === 4 ? line[s + 3] : 255; }
    prev = line;
  }
  return { w, h, data: out };
}

const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

// background = pixels along a 2px ring just outside/inside the text box; text color = computed color
// blended over that background. Returns the WORST ratio over ring samples (conservative).
function pixelContrast(img, box, fg, scale) {
  const x0 = Math.max(0, Math.floor(box.x * scale) - 2), y0 = Math.max(0, Math.floor(box.y * scale) - 2);
  const x1 = Math.min(img.w - 1, Math.ceil((box.x + box.width) * scale) + 2), y1 = Math.min(img.h - 1, Math.ceil((box.y + box.height) * scale) + 2);
  const samples = [];
  const px = (x, y) => { const i = (y * img.w + x) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
  for (let x = x0; x <= x1; x += 2) { samples.push(px(x, y0), px(x, y1)); }
  for (let y = y0; y <= y1; y += 2) { samples.push(px(x0, y), px(x1, y)); }
  if (!samples.length) return null;
  const ratios = samples.map((bg) => { const a = fg[3]; const c = [0, 1, 2].map((k) => fg[k] * a + bg[k] * (1 - a)); return ratio(c, bg); }).sort((a, b) => a - b);
  return { worst: ratios[0], p10: ratios[Math.floor(ratios.length * 0.1)], median: ratios[Math.floor(ratios.length / 2)] };
}

// ---------------------------------------------------------------- in-page measurements
function measure(flagFullPage) {
  // Which family in the stack actually renders? Compare glyph widths against generic fallbacks.
  const cvs = document.createElement('canvas').getContext('2d');
  const cache = {};
  const generic = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded', '-apple-system', 'blinkmacsystemfont']);
  function resolveFont(stack, weight) {
    const key = stack + weight; if (cache[key]) return cache[key];
    const probe = 'mmmmmmmmmmlli1WQgy@#';
    const widthOf = (f) => { cvs.font = `${weight} 32px ${f}`; return cvs.measureText(probe).width; };
    const families = stack.split(',').map((f) => f.trim().replace(/^["']|["']$/g, ''));
    for (const f of families) {
      if (generic.has(f.toLowerCase())) {
        if (['-apple-system', 'blinkmacsystemfont'].includes(f.toLowerCase())) { if (widthOf(`"${f}", monospace`) !== widthOf('monospace') && widthOf(`"${f}", serif`) !== widthOf('serif')) return (cache[key] = `${f} (system)`); continue; }
        return (cache[key] = `${f} (generic)`);
      }
      const q = `"${f}"`;
      if (widthOf(`${q}, monospace`) !== widthOf('monospace') || widthOf(`${q}, serif`) !== widthOf('serif')) return (cache[key] = f);
    }
    return (cache[key] = 'unresolved');
  }
  const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'];
  const paintsSurface = (cs) => cs.backgroundColor !== 'rgba(0, 0, 0, 0)' ||
    cs.backgroundImage !== 'none' || cs.backdropFilter !== 'none' ||
    ['Top', 'Right', 'Bottom', 'Left'].some((side) =>
      parseFloat(cs[`border${side}Width`]) > 0 && cs[`border${side}Color`] !== 'rgba(0, 0, 0, 0)');
  function cornerRadii(cs, el, box) {
    const w = el.offsetWidth || box.width, h = el.offsetHeight || box.height;
    const length = (value, size) => parseFloat(value) * (value.endsWith('%') ? size / 100 : 1);
    const radii = CORNERS.map((corner) => {
      const [x, y = x] = cs.getPropertyValue(`border-${corner}-radius`).split(/\s+/);
      return [length(x, w), length(y, h)];
    });
    const [tl, tr, br, bl] = radii;
    // CSS proportionally reduces all radii when any adjacent pair overlaps.
    const scale = Math.min(1, w / (tl[0] + tr[0]), w / (bl[0] + br[0]),
      h / (tl[1] + bl[1]), h / (tr[1] + br[1]));
    return radii.map(([x, y]) => [x * scale * box.width / w, y * scale * box.height / h]);
  }
  const out = { texts: [], targets: [], fonts: {}, sizes: {}, weights: {}, prominent: [], spacing: [], radii: [], radiusNesting: [], glass: [], fakeGlass: [], slop: [], overflowX: false };
  const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth; };
  const parseColor = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const desc = (el) => (el.id ? `#${el.id}` : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : ''));
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{1F000}-\u{1F2FF}]/u;
  const all = [...document.querySelectorAll('body *')].filter((el) => !['SCRIPT', 'STYLE', 'svg', 'SVG', 'path', 'use', 'symbol'].includes(el.tagName));
  for (const el of all) {
    if (!vis(el) || el.closest('[inert], [aria-hidden="true"]')) continue;
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    const ownText = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    if (ownText) {
      const fam = resolveFont(cs.fontFamily, cs.fontWeight);
      out.fonts[fam] = (out.fonts[fam] || 0) + 1;
      out.sizes[cs.fontSize] = (out.sizes[cs.fontSize] || 0) + 1;
      out.weights[cs.fontWeight] = (out.weights[cs.fontWeight] || 0) + 1;
      const range = document.createRange(); range.selectNodeContents(el); let tb = range.getBoundingClientRect();
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const ncs = getComputedStyle(n);
        if (ncs.overflowX !== 'visible' || ncs.overflowY !== 'visible') {
          const c = n.getBoundingClientRect();
          const x0 = Math.max(tb.left, c.left), y0 = Math.max(tb.top, c.top), x1 = Math.min(tb.right, c.right), y1 = Math.min(tb.bottom, c.bottom);
          const vis = Math.max(0, x1 - x0) * Math.max(0, y1 - y0) / Math.max(1, tb.width * tb.height);
          if (vis < 0.999) { tb = { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0), left: x0, top: y0, right: x1, bottom: y1, partial: true }; }
        }
      }
      if (tb.partial) continue; // text scrolled/clipped out of view: not a contrast sample
      if (!flagFullPage && (tb.bottom > innerHeight + 1 || tb.right > innerWidth + 1 || tb.top < -1)) continue; // cut by the viewport edge
      const cx = Math.min(innerWidth - 1, Math.max(0, tb.x + tb.width / 2)), cy = Math.min(innerHeight - 1, Math.max(0, tb.y + tb.height / 2));
      const top = document.elementFromPoint(cx, cy);
      const occluded = !!top && top !== el && !el.contains(top) && !top.contains(el);
      out.texts.push({ occluded, el: desc(el), text: ownText.slice(0, 40), size: parseFloat(cs.fontSize), weight: Number(cs.fontWeight), color: parseColor(cs.color), box: { x: tb.x, y: tb.y, width: tb.width, height: tb.height } });
      if (emoji.test(ownText) && el.closest('button, a, [role=button], [role=tab], nav, label, li')) out.slop.push({ kind: 'emoji-as-icon', el: desc(el), text: ownText.slice(0, 20) });
      if ((cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') && cs.backgroundImage.includes('gradient')) out.slop.push({ kind: 'gradient-text', el: desc(el) });
    }
    if (el.matches('input[placeholder], textarea[placeholder]') && !el.value) {
      const pcs = getComputedStyle(el, '::placeholder');
      const z = el.offsetWidth ? r.width / el.offsetWidth : 1;   // CSS zoom / transforms
      const fs = parseFloat(pcs.fontSize) * z, padL = parseFloat(cs.paddingLeft) * z;
      out.texts.push({ occluded: false, el: desc(el) + '::placeholder', text: el.placeholder.slice(0, 40), size: parseFloat(pcs.fontSize), weight: Number(pcs.fontWeight), color: parseColor(pcs.color), box: { x: r.x + padL, y: r.y + r.height / 2 - fs * 0.6, width: Math.min(r.width - padL, el.placeholder.length * fs * 0.5), height: fs * 1.2 } });
    }
    const interactive = el.matches('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [role=switch], [role=tab], [role=menuitem], [tabindex]:not([tabindex="-1"])');
    if (interactive) {
      let w = r.width, h = r.height;
      const labels = el.matches('input, select, textarea') ? [el.closest('label'), ...(el.id ? document.querySelectorAll(`label[for="${CSS.escape(el.id)}"]`) : [])].filter(Boolean) : [];
      // a control is easy to hit if its row/label is tappable: use the union of control + labels
      for (const label of labels) { const lr = label.getBoundingClientRect(); const u = { l: Math.min(r.left, lr.left), t: Math.min(r.top, lr.top), r: Math.max(r.right, lr.right), b: Math.max(r.bottom, lr.bottom) }; w = Math.max(w, u.r - u.l); h = Math.max(h, u.b - u.t); }
      out.targets.push({ el: desc(el), w: Math.round(w), h: Math.round(h) });
    }
    for (const p of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'marginTop', 'marginBottom', 'rowGap', 'columnGap']) {
      const v = parseFloat(cs[p]); if (v > 0 && Number.isFinite(v)) out.spacing.push(v);
    }
    if (paintsSurface(cs)) {
      const corners = cornerRadii(cs, el, r);
      if (corners[0][0] > 0) out.radii.push(Math.round(corners[0][0]));
      const half = Math.min(r.width, r.height) / 2;
      const capsule = corners.every(([x, y]) => Math.min(x, y) >= half - 0.5);
      if (!capsule) {
        for (let parent = el.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
          const ps = getComputedStyle(parent);
          if (!paintsSurface(ps)) continue;
          const pb = parent.getBoundingClientRect();
          const outer = cornerRadii(ps, parent, pb);
          const left = r.left - pb.left, right = pb.right - r.right;
          const top = r.top - pb.top, bottom = pb.bottom - r.bottom;
          if (Math.min(left, right, top, bottom) < -0.5 || outer.every(([x, y]) => !x || !y)) break;
          const insets = [[left, top], [right, top], [right, bottom], [left, bottom]];
          for (const [i, [dx, dy]] of insets.entries()) {
            const [ox, oy] = outer[i];
            if (ox <= 0 || oy <= 0 || Math.abs(dx - dy) > 1 || dx >= ox || dy >= oy) continue;
            const expected = [Math.max(4, ox - dx), Math.max(4, oy - dy)];
            const inner = corners[i];
            if (inner.some((value, axis) => Math.abs(value - expected[axis]) > 1)) {
              out.radiusNesting.push({ el: desc(el), corner: CORNERS[i], inner, outer: outer[i], inset: [dx, dy], expected });
            }
          }
          break;
        }
      }
    }
    // minimalism: count filled, saturated actions (prominent buttons) — Apple keeps one per screen
    if (el.matches('button, a[href], [role=button], input[type=submit]') && r.width >= 32 && r.height >= 24) {
      const bgc = parseColor(cs.backgroundColor);
      if (bgc && bgc[3] > 0.8) {
        const mx = Math.max(bgc[0], bgc[1], bgc[2]), mn = Math.min(bgc[0], bgc[1], bgc[2]);
        if (mx && (mx - mn) / mx > 0.45) out.prominent.push(desc(el));
      }
    }
    if (cs.backdropFilter && cs.backdropFilter !== 'none') out.glass.push({ el: desc(el), filter: cs.backdropFilter, bg: cs.backgroundColor });
    else if (/glass/i.test(el.className?.toString?.() || '') && !el.classList.contains('nx-glass-host')) {
      const bg = parseColor(cs.backgroundColor); if (bg && bg[3] > 0.9) out.fakeGlass.push({ el: desc(el), bg: cs.backgroundColor });
    }
    if (cs.boxShadow && cs.boxShadow !== 'none') {
      for (const m of cs.boxShadow.matchAll(/rgba?\(([^)]+)\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/g)) {
        const [rr, gg, bb, aa = 1] = m[1].split(/[ ,/]+/).map(Number); const blur = Number(m[4]);
        const mx = Math.max(rr, gg, bb), mn = Math.min(rr, gg, bb); const sat = mx ? (mx - mn) / mx : 0;
        if (sat > 0.45 && blur >= 12 && aa > 0.2) out.slop.push({ kind: 'colored-glow', el: desc(el), shadow: m[0] });
      }
    }
    if (cs.animationIterationCount === 'infinite' && cs.animationName !== 'none') out.slop.push({ kind: 'infinite-animation', el: desc(el), name: cs.animationName });
  }
  // overlapping interactive targets (siblings that steal each other's taps)
  const tgt = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), [role=button], [role=tab], [role=menuitem]')]
    .filter((el) => vis(el) && !el.closest('[inert], [aria-hidden="true"]')).map((el) => ({ el, r: el.getBoundingClientRect() }));
  out.overlaps = [];
  // floating layers (fixed/absolute/sticky ancestors, dialogs, menus) intentionally cover content
  const layerOf = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'absolute' || p === 'sticky' || n.matches('dialog, [role=menu], [role=dialog], [role=alertdialog]')) return n; } return document.body; };
  for (let i = 0; i < tgt.length; i++) for (let j = i + 1; j < tgt.length; j++) {
    const a = tgt[i], b = tgt[j];
    if (layerOf(a.el) !== layerOf(b.el)) continue;
    if (a.el.contains(b.el) || b.el.contains(a.el) || a.el.closest('label')?.contains(b.el) || b.el.closest('label')?.contains(a.el)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 1 && h > 1) out.overlaps.push({ a: desc(a.el), b: desc(b.el), area: Math.round(w * h) });
  }
  // text that does not fit its own box (clipped or spilling), excluding intentional ellipsis
  out.textOverflow = [];
  for (const el of all) {
    if (!vis(el) || el.closest('[inert], [aria-hidden="true"]')) continue;
    const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === 'ellipsis') continue;
    if (el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') out.textOverflow.push({ el: desc(el), text: el.textContent.trim().slice(0, 30) });
  }
  out.overflowX = document.documentElement.scrollWidth > innerWidth + 1;
  return out;
}

// ---------------------------------------------------------------- run
const isUrl = /^https?:\/\//.test(target);
let server = null; let url = target;
if (!isUrl) {
  const abs = path.resolve(target);
  if (!abs.startsWith(root)) { console.error(`target ${abs} must be inside --root ${root}`); process.exit(1); }
  server = await serve(root);
  url = `http://127.0.0.1:${server.address().port}/${path.relative(root, abs).split(path.sep).join('/')}`;
}
if (opt('query', null)) url += (url.includes('?') ? '&' : '?') + opt('query');

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = { target, url, date: new Date().toISOString(), tool: 'nexus-design/scripts/visual_audit.mjs', viewports: viewports.map(([, width, height]) => [width, height]), runs: [], critical: [], summary: {} };

for (const [vname, vw, vh] of viewports) {
  for (const scheme of schemes) {
    for (const state of states) {
      const ctxOpts = { viewport: { width: vw, height: vh }, deviceScaleFactor: dpr, colorScheme: scheme, reducedMotion: state === 'reduced-motion' ? 'reduce' : 'no-preference' };
      if (state === 'increased-contrast') ctxOpts.contrast = 'more';
      if (state === 'forced-colors') ctxOpts.forcedColors = 'active';
      const ctx = await browser.newContext(ctxOpts);
      const page = await ctx.newPage();
      const consoleErrors = []; const failed = [];
      page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
      page.on('pageerror', (e) => consoleErrors.push(String(e)));
      page.on('requestfailed', (r) => failed.push(r.url()));
      page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
      if (state === 'reduced-transparency') {
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }, { name: 'prefers-color-scheme', value: scheme }] });
      }
      await page.goto(url, { waitUntil: 'load' });
      const ready = opt('ready', null);
      if (ready) await page.waitForSelector(ready, { timeout: 15000 });
      else await page.waitForSelector('html[data-ready="true"]', { timeout: 3000 }).catch(() => {});
      if (opt('zoom', null)) await page.evaluate((z) => { document.documentElement.style.zoom = z; }, opt('zoom'));
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(700);
      const name = `${opt('label', '') ? opt('label') + '-' : ''}${vname}-${scheme}-${state}`;
      const shotPath = path.join(outDir, `${name}.png`);
      const png = await page.screenshot({ path: shotPath, fullPage: flag('full') });
      const m = await page.evaluate(measure, flag('full'));
      const img = decodePNG(png);
      const scrollY = await page.evaluate(() => scrollY);
      const findings = [];
      const contrast = [];
      for (const t of m.texts) {
        if (!t.color || t.box.width < 1 || t.occluded) continue;
        const box = { ...t.box, y: t.box.y + (flag('full') ? scrollY : 0) };
        const c = pixelContrast(img, box, t.color, dpr);
        if (!c) continue;
        const large = t.size >= 24 || (t.weight >= 700 && t.size >= 14 * 4 / 3);
        const need = large ? 3 : 4.5;
        contrast.push({ ...t, ...c, need });
        if (c.p10 < need) findings.push({ severity: c.p10 < need * 0.66 ? 'critical' : 'major', kind: 'contrast', el: t.el, text: t.text, measured: +c.p10.toFixed(2), required: need });
      }
      const minTarget = state === 'default' && vname !== 'desktop' ? 44 : 28;
      for (const t of m.targets) {
        if (t.w < 28 || t.h < 28) findings.push({ severity: 'critical', kind: 'hit-target-below-minimum', ...t, required: '28x28' });
        else if (vname !== 'desktop' && (t.w < 44 || t.h < 44)) findings.push({ severity: 'minor', kind: 'hit-target-below-default', ...t, required: '44x44' });
      }
      void minTarget;
      const minSize = Math.min(...m.texts.map((t) => t.size));
      if (minSize < 11) findings.push({ severity: 'major', kind: 'text-too-small', size: minSize, required: 11 });
      const fam = Object.keys(m.fonts);
      if (fam.length > 2) findings.push({ severity: 'major', kind: 'too-many-font-families', families: fam });
      // Report candidates for review against the budgets in references/minimalism.md.
      const used = Object.keys;
      if (used(m.sizes).length > 4) findings.push({ severity: 'minor', kind: 'too-many-font-sizes-minimal', sizes: used(m.sizes), budget: 4 });
      if (used(m.weights).length > 3) findings.push({ severity: 'minor', kind: 'too-many-font-weights', weights: used(m.weights), budget: 3 });
      if (m.prominent.length > 1) findings.push({ severity: 'minor', kind: 'multiple-prominent-actions', count: m.prominent.length, els: m.prominent.slice(0, 6), budget: 1 });
      const onGrid = m.spacing.filter((v) => Math.abs(v / 2 - Math.round(v / 2)) < 0.01).length / Math.max(1, m.spacing.length);
      if (onGrid < 0.85) findings.push({ severity: 'minor', kind: 'spacing-off-grid', onTwoPxGrid: +onGrid.toFixed(2) });
      const radiusCounts = m.radii.reduce((a, r) => ((a[r] = (a[r] || 0) + 1), a), {});
      const top = Math.max(0, ...Object.values(radiusCounts));
      if (m.radii.length >= 8 && top / m.radii.length > 0.8) findings.push({ severity: 'major', kind: 'uniform-corner-radius', radii: radiusCounts });
      for (const n of m.radiusNesting) findings.push({ severity: 'major', kind: 'nonconcentric-corner', ...n });
      if (m.glass.length > 6) findings.push({ severity: 'major', kind: 'glass-overuse', count: m.glass.length });
      if (state !== 'reduced-transparency' && state !== 'forced-colors') for (const f of m.fakeGlass) findings.push({ severity: 'major', kind: 'opaque-fake-glass', ...f });
      for (const s of m.slop) findings.push({ severity: s.kind === 'emoji-as-icon' ? 'critical' : 'major', ...s });
      if (m.overflowX) findings.push({ severity: 'critical', kind: 'horizontal-overflow' });
      for (const o of m.overlaps) findings.push({ severity: 'major', kind: 'overlapping-targets', ...o });
      for (const t of m.textOverflow) findings.push({ severity: 'major', kind: 'text-overflows-box', ...t });
      for (const e of consoleErrors) findings.push({ severity: 'critical', kind: 'console-error', message: e.slice(0, 300) });
      for (const f of failed) findings.push({ severity: 'major', kind: 'failed-request', url: f });
      const run = { name, screenshot: path.relative(outDir, shotPath), viewport: [vw, vh], scheme, state, metrics: { fonts: m.fonts, fontSizes: m.sizes, fontWeights: m.weights, minFontPx: minSize, targets: m.targets.length, glassSurfaces: m.glass.length, radii: radiusCounts, spacingOnGrid: +onGrid.toFixed(2), textsMeasured: contrast.length, worstContrast: contrast.length ? +Math.min(...contrast.map((c) => c.p10)).toFixed(2) : null }, findings };
      report.runs.push(run);
      for (const f of findings) if (f.severity === 'critical') report.critical.push({ run: name, ...f });
      await ctx.close();
      process.stdout.write(`${name}: ${findings.length} findings (${findings.filter((f) => f.severity === 'critical').length} critical)\n`);
    }
  }
}
await browser.close();
server?.close();

report.summary = { runs: report.runs.length, critical: report.critical.length, major: report.runs.flatMap((r) => r.findings).filter((f) => f.severity === 'major').length, minor: report.runs.flatMap((r) => r.findings).filter((f) => f.severity === 'minor').length };
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
const md = [`# Visual audit — ${target}`, '', `Date: ${report.date}  `, `Runs: ${report.summary.runs} · critical ${report.summary.critical} · major ${report.summary.major} · minor ${report.summary.minor}`, '',
  '| Run | Screenshot | Worst text contrast (p10) | Min font | Glass | Findings |', '|---|---|---|---|---|---|',
  ...report.runs.map((r) => `| ${r.name} | ${path.basename(r.screenshot)} | ${r.metrics.worstContrast ?? '-'} | ${r.metrics.minFontPx}px | ${r.metrics.glassSurfaces} | ${r.findings.map((f) => `${f.severity}:${f.kind}`).join(', ') || 'none'} |`),
  '', 'Automated checks cover measurable defects only. Score the screenshots with references/visual-review.md before calling the UI done.'];
fs.writeFileSync(path.join(outDir, 'report.md'), md.join('\n') + '\n');
console.log(`report: ${path.relative(process.cwd(), path.join(outDir, 'report.md'))}`);
void pathToFileURL;
process.exit(report.critical.length ? 2 : 0);
