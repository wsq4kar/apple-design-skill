// Nexus Design — Liquid Glass runtime for the web (WebGL2).
// Status: EXPERIMENTAL reference implementation. Tested in headless Chromium (SwiftShader)
// by tests/test_shaders_browser.mjs; not yet measured on mobile GPUs or Safari/Firefox.
//
// What it does: draws a content-layer source (image, video or canvas) into a WebGL2 canvas and
// renders up to 8 glass shapes on top of it in the same pass, positioned under DOM elements.
// DOM elements keep their own crisp text/icons; the canvas supplies the optical material.
// Browsers cannot expose arbitrary DOM pixels to WebGL, so the refracted content must be a
// drawable source you control (map canvas, hero image, video). For glass over arbitrary DOM
// use the CSS material in components/nexus-components.css (.nx-glass) instead.
//
// Usage:
//   import { GlassScene } from './nexus-glass.js';
//   const scene = new GlassScene(canvas, { source: mapCanvas, quality: 'auto' });
//   scene.add(document.querySelector('#search'), { variant: 'regular', interactive: true });
//   scene.invalidate();          // after the source canvas changed
//   scene.destroy();
//   scene.quality = 'balanced'; // or setQuality(): 'auto' | 'ultra' | 'high' | 'balanced' | 'performance'
//
// Performance architecture (docs/PERFORMANCE.md): the optics pass runs only inside the bounding boxes of the
// glass (plus their shadow, merge and anti-aliasing margin, scissored); the rest of the canvas is a one-tap
// backdrop copy drawn by the same program with u_count = 0, so pixels are identical to a full-screen pass.
// Frames whose source did not change redraw only the old and new glass boxes (preserveDrawingBuffer).
// Ultra keeps the exact optical model and the synchronous same-frame label decision; lower profiles reduce
// render scale, frost and dispersion taps and read label pixels asynchronously (PBO + fence).

import { VERT, FRAG } from './shaders.generated.js';
import { GLASS, sigmaToLod, sizeTuned, sizeTunedV3, bezelScale, faceLuma } from './glass-material.js';

const MAX_SHAPES = 8;

// Quality profiles. scale multiplies the (<= 2) device pixel ratio of the drawing buffer (never below 1 CSS px
// per pixel); frostTaps / lensTaps pick the shader variant; readback 'sync' decides the label colour from the
// pixels of the same frame, 'async' one or two frames later without stalling the GPU; statsEvery stretches
// the content-statistics throttle (adapt.tau). Ultra is the reference optical model, unchanged.
export const QUALITY_PROFILES = Object.freeze({
  ultra:       Object.freeze({ scale: 1,    frostTaps: 6, lensTaps: 5, readback: 'sync',  statsEvery: 1 }),
  high:        Object.freeze({ scale: 1,    frostTaps: 6, lensTaps: 5, readback: 'async', statsEvery: 2 }),
  balanced:    Object.freeze({ scale: 0.8,  frostTaps: 4, lensTaps: 3, readback: 'async', statsEvery: 2 }),
  performance: Object.freeze({ scale: 0.6,  frostTaps: 3, lensTaps: 3, readback: 'async', statsEvery: 4 }),
});
const LADDER = ['ultra', 'high', 'balanced', 'performance'];
const QUALITIES = ['auto', ...LADDER];
const LABEL_ROWS = [-0.36, -0.18, 0, 0.18, 0.36];

// Auto profile: steps on the measured interval between consecutive frames of a continuous animation
// (never on the user agent). Down after two bad 60-frame windows (p90 > 1.5 x refresh) or one very bad one;
// up after four good windows and a hold-off that doubles every time an upgrade had to be taken back.
const AUTO = { window: 60, bad: 1.5, severe: 3, good: 1.15, upHold: 4000, upHoldMax: 120000 };

function mergeRects(list, gap) {
  const r = list.map((x) => x.slice());
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < r.length && !merged; i++) for (let j = i + 1; j < r.length; j++) {
      const a = r[i], b = r[j];
      if (a[0] <= b[2] + gap && b[0] <= a[2] + gap && a[1] <= b[3] + gap && b[1] <= a[3] + gap) {
        a[0] = Math.min(a[0], b[0]); a[1] = Math.min(a[1], b[1]); a[2] = Math.max(a[2], b[2]); a[3] = Math.max(a[3], b[3]);
        r.splice(j, 1); merged = true; break;
      }
    }
  }
  return r;
}
const pct = (a, p) => { const s = Float64Array.from(a).sort(); return s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))]; };
const LINEAR = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const relativeLuminance = (r, g, b) => 0.2126 * LINEAR[r] + 0.7152 * LINEAR[g] + 0.0722 * LINEAR[b];

// Spring integrator; parameters as SwiftUI Spring(duration:bounce:) (see scripts/nexus_spring.py)
function springCoeffs(duration, bounce) {
  const w0 = (2 * Math.PI) / duration;
  return { k: w0 * w0, c: 4 * Math.PI * (1 - bounce) / duration };
}

const DEFAULTS = {
  merge: 14,             // CSS px, smooth-union radius between shapes (container spacing)
  material: GLASS,       // optics v2 presets (glass-material.js)
  tint: [1, 1, 1, 0],    // optional prominence tint (straight rgba)
  followPointer: true,   // specular light axis follows the pointer over interactive glass
  morph: true,           // interactive glass grows under a press and stretches towards a dragging finger
  overlay: false,        // transparent canvas: draw only the glass (and its shadow) over live page content
  quality: 'auto',       // 'auto' | 'ultra' | 'high' | 'balanced' | 'performance' (QUALITY_PROFILES)
  // legacy knobs kept for callers of v1 (ignored by optics v2)
  tintLight: null, tintDark: null,
};

export class GlassScene {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.opts = { ...DEFAULTS, ...options };
    this.shapes = [];
    this.source = options.source || null;
    this._raf = 0;
    this._dirtySource = true;
    this._full = true;            // next frame redraws the whole canvas (else only the old + new glass boxes)
    this._srcVersion = 0;
    this._rects = null;           // padded glass boxes of the last drawn frame (device px, top-left origin)
    this._arr = Array.from({ length: 5 }, () => new Float32Array(MAX_SHAPES * 4));
    this._row = new Uint8Array(0);
    this.metrics = { frames: 0, cpuMs: 0, uploads: 0, mips: 0, readbacks: 0, asyncReadbacks: 0, statReads: 0, draws: 0, fullFrames: 0, partialFrames: 0, gpuMs: null, profileChanges: 0 };
    this._auto = { samples: [], bad: 0, good: 0, minIv: Infinity, lastDown: -1e9, lastUp: -1e9, upHold: AUTO.upHold, log: [] };
    const q = QUALITIES.includes(options.quality) ? options.quality : 'auto';
    this._quality = q;
    this._level = q === 'auto' ? 0 : LADDER.indexOf(q);
    this._mq = {
      dark: matchMedia('(prefers-color-scheme: dark)'),
      rt: matchMedia('(prefers-reduced-transparency: reduce)'),
      rm: matchMedia('(prefers-reduced-motion: reduce)'),
      contrast: matchMedia('(prefers-contrast: more)'),
    };
    this._onChange = () => this.invalidate();
    this._radiusStale = new Set();
    Object.values(this._mq).forEach((m) => m.addEventListener('change', this._onChange));
    // canvas AND every host are observed: a host resize must move its glass silhouette
    this._ro = new ResizeObserver((entries) => {
      for (const e of entries) this._radiusStale.add(e.target);
      if (entries.some((e) => e.target === canvas)) this._resize(); else this.requestFrame();
    });
    this._ro.observe(canvas);
    this._onScroll = () => this.requestFrame();
    addEventListener('scroll', this._onScroll, { passive: true, capture: true });
    this._watchDpr();
    this._onLost = (e) => { e.preventDefault(); this._lost = true; cancelAnimationFrame(this._raf); this._raf = 0; this._pending = null; this._gpuQ = []; clearTimeout(this._pollT); };
    this._onRestored = () => {
      if (this._destroyed) return;
      this._lost = false;
      this.supported = this._init();
      if (this.supported) { this._lastVideoTime = -1; this.invalidate(); }
    };
    // nothing to draw while the page is hidden or the canvas is scrolled away; catch up in one full frame
    this._onVis = () => { if (!document.hidden && this._deferred) { this._deferred = false; this._full = true; this.requestFrame(); } };
    document.addEventListener('visibilitychange', this._onVis);
    if (typeof IntersectionObserver !== 'undefined') {
      this._io = new IntersectionObserver((es) => {
        this._offscreen = !es[es.length - 1].isIntersecting;
        if (!this._offscreen && this._deferred) { this._deferred = false; this._full = true; this.requestFrame(); }
      });
      this._io.observe(canvas);
    }
    canvas.addEventListener('webglcontextlost', this._onLost);
    canvas.addEventListener('webglcontextrestored', this._onRestored);
    this.supported = this._init();
    if (!this.supported) document.documentElement.classList.add('nx-no-webgl-glass');
    this._resize();
  }

  /** Force a specific appearance regardless of the media query ('light' | 'dark' | null). */
  setAppearance(mode) { this.appearance = mode; this.invalidate(); }
  setReducedTransparency(flag) { this.forceRT = flag; this.invalidate(); }
  setSource(source) { this.source = source; this._lastVideoTime = -1; this._relabel = true; this.invalidate(); }

  /** Requested quality: 'auto' or a fixed profile name. */
  get quality() { return this._quality; }
  set quality(q) { this.setQuality(q); }
  /** Profile in effect now (Auto resolves to one of the fixed profiles). */
  get profile() { return LADDER[this._level]; }
  setQuality(q) {
    if (!QUALITIES.includes(q)) throw new Error(`quality must be one of ${QUALITIES.join(', ')}`);
    this._quality = q;
    const a = this._auto; a.samples.length = 0; a.bad = a.good = 0; a.upHold = AUTO.upHold; a.minIv = Infinity; a.refresh = 0;
    this._setLevel(q === 'auto' ? 0 : LADDER.indexOf(q), 'set');
  }
  /** Measure GPU time per frame when EXT_disjoint_timer_query_webgl2 exists (diagnostics; off by default). */
  enableGpuTimer(on = true) { this._gpuTimer = !!on && !!this._timerExt; return this._gpuTimer; }

  add(el, { variant = 'regular', interactive = false, radius = 'auto', lift = 0, elevation = 1, stretch = true, lens = false } = {}) {
    if (this.shapes.length >= MAX_SHAPES) throw new Error(`GlassScene supports ${MAX_SHAPES} shapes (performance budget)`);
    const base = Math.max(0, Math.min(1, lift));
    const shape = {
      el, variant, interactive, radius, stretch, lens, lift: base, press: base, vel: 0, target: base, listeners: [], tone: null, toneTarget: null, range: 1, rangeTarget: 1, elevation,
      // interaction state is per shape: its own light axis, touch point and glow; nothing here is shared
      light: null, touch: [-1e4, -1e4], glow: 0, glowV: 0, glowT: 0, down: null,
      // morph springs: grow, offset x/y, stretch x/y (CSS individual transforms, so host transforms survive)
      m: { g: [0, 0, 0], ox: [0, 0, 0], oy: [0, 0, 0], sx: [0, 0, 0], sy: [0, 0, 0] },
    };
    if (interactive) {
      const on = (type, fn) => { el.addEventListener(type, fn); shape.listeners.push([type, fn]); };
      on('pointerenter', (e) => { if (e.pointerType === 'mouse') { shape.glowT = Math.max(shape.glowT, 0.35); this._setPointer(e, shape); this.requestFrame(); } });
      on('pointerdown', (e) => {
        if (e.button > 0) return;
        shape.target = 1; shape.glowT = 1;
        shape.down = { x: e.clientX, y: e.clientY, id: e.pointerId };
        try { el.setPointerCapture(e.pointerId); } catch {}
        this._setPointer(e, shape); this._drag(shape, e); this.requestFrame();
      });
      on('pointermove', (e) => { this._setPointer(e, shape); if (shape.down) this._drag(shape, e); this.requestFrame(); });
      const up = (e) => {
        if (shape.down && e.pointerId === shape.down.id) {
          shape.down = null; shape.target = shape.lift;
          shape.m.g[2] = 0; shape.m.ox[2] = 0; shape.m.oy[2] = 0; shape.m.sx[2] = 0; shape.m.sy[2] = 0;
        }
        const over = e.type !== 'pointercancel' && e.pointerType === 'mouse' && el.matches(':hover');
        shape.glowT = over ? 0.35 : 0;
        if (!over && !shape.down) shape.light = null;
        this.requestFrame();
      };
      ['pointerup', 'pointercancel'].forEach((t) => on(t, up));
      // keyboard: a focusable glass control answers Enter / Space like a press (same spring as the pointer)
      on('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && el.tabIndex >= 0) { shape.target = 1; shape.glowT = 0.6; this.requestFrame(); } });
      on('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') { shape.target = shape.lift; shape.glowT = 0; this.requestFrame(); } });
      on('blur', () => { shape.target = shape.lift; shape.glowT = 0; this.requestFrame(); });
      on('pointerleave', (e) => { if (!shape.down) { shape.glowT = 0; shape.light = null; this.requestFrame(); } });
    }
    el.classList.add('nx-glass-host');
    this._statsAt = 0;
    this._ro.observe(el);
    this.shapes.push(shape);
    this.requestFrame();
    return shape;
  }

  remove(el) {
    for (const s of this.shapes.filter((x) => x.el === el)) {
      s.listeners.forEach(([t, fn]) => el.removeEventListener(t, fn));
      this._ro.unobserve(el);
      el.classList.remove('nx-glass-host');
      el.style.translate = ''; el.style.scale = '';
      delete el.dataset.glassTone; delete el.dataset.glassContrast;
    }
    this.shapes = this.shapes.filter((s) => s.el !== el);
    this.requestFrame();
  }

  invalidate() { this._dirtySource = true; this._full = true; this.requestFrame(); }

  requestFrame() {
    if (this._raf || this._lost || this._destroyed) return;
    if (this._offscreen || document.hidden) { this._deferred = true; return; }
    this._reqAt = performance.now();
    this._raf = requestAnimationFrame((t) => { this._raf = 0; this._frame(t); });
  }

  destroy() {
    [...this.shapes].forEach((s) => this.remove(s.el));
    this._destroyed = true;
    cancelAnimationFrame(this._raf); this._raf = 0;
    clearTimeout(this._statsWake);
    this._cancelPending();
    this._ro.disconnect();
    this._io?.disconnect();
    document.removeEventListener('visibilitychange', this._onVis);
    this._dprMq?.removeEventListener('change', this._onDpr);
    removeEventListener('scroll', this._onScroll, { capture: true });
    Object.values(this._mq).forEach((m) => m.removeEventListener('change', this._onChange));
    this.canvas.removeEventListener('webglcontextlost', this._onLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
    const gl = this.gl;
    if (gl && !gl.isContextLost()) {
      gl.deleteTexture(this.tex); gl.deleteVertexArray(this.vao);
      for (const v of Object.values(this._progs || {})) gl.deleteProgram(v.prog);
      if (this._pbo) gl.deleteBuffer(this._pbo);
      for (const q of this._gpuQ || []) gl.deleteQuery(q);
      this._gpuQ = [];
    }
  }

  // ---------------------------------------------------------------- internals
  _watchDpr() {
    this._dprMq?.removeEventListener('change', this._onDpr);
    this._onDpr = () => { this._resize(); this._watchDpr(); };
    this._dprMq = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    this._dprMq.addEventListener('change', this._onDpr);
  }

  _setPointer(e, shape) {
    const r = this.canvas.getBoundingClientRect();
    const dpr = this.dpr || 1;
    shape.touch = [(e.clientX - r.left) * dpr, (e.clientY - r.top) * dpr];
    if (this.opts.followPointer && !this._mq.rm.matches) {
      // light axis = from this shape's centre towards the pointer (specular slides around its rim only)
      const b = shape.el.getBoundingClientRect();
      const dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2);
      const l = Math.hypot(dx, dy);
      if (l > 4) shape.light = [dx / l, dy / l];
    }
  }

  // Drag morph (iOS 26 interactive glass): the control follows the finger with rubber-band resistance and
  // stretches along the drag while thinning across it, then springs back with a little overshoot on release.
  _drag(shape, e) {
    if (!this.opts.morph || this._mq.rm.matches) return;
    const r = shape.el.getBoundingClientRect();
    const w = r.width / (1 + shape.m.sx[0] + shape.m.g[0]), h = r.height / (1 + shape.m.sy[0] + shape.m.g[0]);
    const size = Math.max(24, Math.min(w, h));
    const band = (d, lim) => (lim * d) / (Math.abs(d) + lim * 2.2);          // rubber band, |out| < lim / 2.2 * ...
    const r0 = shape.m.g;
    if (!shape.stretch) { r0[2] = Math.min(0.16, 14 / Math.max(r.width, r.height) + 0.02); return; }   // thumbs, lenses: grow only
    const dx = e.clientX - shape.down.x, dy = e.clientY - shape.down.y;
    const lim = Math.min(26, 0.35 * size + 8);
    shape.m.ox[2] = band(dx, lim);
    shape.m.oy[2] = band(dy, lim);
    const st = (d, extent) => Math.min(0.22, Math.abs(d) / (extent * 3 + 160));
    const ax = st(dx, w), ay = st(dy, h);
    shape.m.sx[2] = ax - 0.5 * ay;   // volume-ish preserving: thinner across the drag
    shape.m.sy[2] = ay - 0.5 * ax;
    shape.m.g[2] = Math.min(0.16, 14 / Math.max(w, h) + 0.02);   // grow: big on small buttons, subtle on panels
  }

  _init() {
    const gl = this.canvas.getContext('webgl2', { alpha: !!this.opts.overlay, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true });
    if (!gl) return false;
    this.gl = gl;
    this._progs = {};
    this._program(LADDER[this._level]);   // compile errors surface here, as before
    this._timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this._gpuQ = [];
    this._pbo = null; this._noFence = false; this._pboSize = 0; this._pbuf = null; this._pending = null; this._pendingAgain = false;
    this._texSize = null; this._rects = null; this._full = true;
    this.vao = gl.createVertexArray();
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return true;
  }

  // One linked program per shader variant; Ultra is the unmodified source (its defines default to the full model).
  _program(profile) {
    const P = QUALITY_PROFILES[profile];
    const key = `${P.frostTaps}/${P.lensTaps}`;
    if (this._progs[key]) return this._progs[key];
    const gl = this.gl;
    const frag = key === '6/5' ? FRAG : FRAG.replace('#version 300 es\n', `#version 300 es\n#define FROST_TAPS ${P.frostTaps}\n#define LENS_TAPS ${P.lensTaps}\n`);
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const p = gl.createProgram();
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, frag);
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    gl.detachShader(p, vs); gl.detachShader(p, fs); gl.deleteShader(vs); gl.deleteShader(fs);
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      const name = info.name.replace(/\[0\]$/, '');
      u[name] = gl.getUniformLocation(p, name);
    }
    this._progs[key] = { prog: p, u };
    if (profile === LADDER[this._level]) { this.prog = p; this.u = u; }
    return this._progs[key];
  }

  _setLevel(level, why) {
    level = Math.max(0, Math.min(LADDER.length - 1, level));
    if (level === this._level && why !== 'set') return;
    const from = LADDER[this._level];
    this._level = level;
    this.metrics.profileChanges++;
    this._auto.log.push({ t: Math.round(performance.now()), from, to: LADDER[level], why });
    if (this._auto.log.length > 50) this._auto.log.shift();
    if (this.supported && this.gl) {
      if (QUALITY_PROFILES[LADDER[level]].readback === 'sync') this._cancelPending();
      this._resize();
    }
    this.canvas.dispatchEvent(new CustomEvent('glassprofilechange', { detail: { profile: LADDER[level], from, quality: this._quality, reason: why } }));
  }

  // Auto: one sample per frame that directly continues an animation (requested during or right after the
  // previous frame); idle gaps, timers and one-off frames are not samples.
  _sampleAuto(now) {
    const last = this._lastFrameAt, endPrev = this._lastFrameEnd;
    this._lastFrameAt = now;
    if (this._quality !== 'auto' || last == null || this._reqAt == null) return;
    // continuous: requested while the previous frame ran (or right after it), or early enough to make the next
    // display refresh after it; a frame requested later is idle time, not a slow frame
    const refreshGuess = this._auto.refresh || 16.67;
    if (this._reqAt - endPrev > 4 && this._reqAt - last > refreshGuess) return;
    const iv = now - last;
    if (!(iv > 0) || iv > 1000) return;
    const A = this._auto;
    A.minIv = Math.min(A.minIv, iv);
    A.samples.push(iv);
    if (A.samples.length < AUTO.window) return;
    // refresh interval: the fastest frame seen since Auto (re)started, snapped to a common rate. A page that has
    // never beaten 30 Hz (iOS Low Power Mode caps requestAnimationFrame there) is not stepped down for it. Once
    // 60 Hz was seen, a steady 30 Hz counts as slow: on a phone that is what a missed 60 Hz deadline looks like
    // (and switching Low Power Mode on mid-session then lowers the cost, which is what it asks for).
    const refresh = [8.33, 11.11, 16.67, 33.33].filter((r) => r <= A.minIv * 1.05).pop() ?? 33.33;
    const p90 = pct(A.samples, 0.9);
    A.samples.length = 0;
    A.lastP90 = p90; A.refresh = refresh;
    if (p90 > refresh * AUTO.bad) { A.bad += p90 > refresh * AUTO.severe ? 2 : 1; A.good = 0; }
    else if (p90 < refresh * AUTO.good) { A.good++; A.bad = 0; }
    else { A.good = 0; A.bad = 0; }
    if (A.bad >= 2 && this._level < LADDER.length - 1) {
      if (now - A.lastUp < 10000) A.upHold = Math.min(A.upHold * 2, AUTO.upHoldMax);   // the last upgrade did not hold
      A.lastDown = now; A.bad = 0; A.good = 0;
      this._setLevel(this._level + 1, `p90 ${p90.toFixed(1)} ms > ${(refresh * AUTO.bad).toFixed(1)} ms`);
    } else if (A.good >= 4 && this._level > 0 && now - A.lastDown > A.upHold) {
      A.lastUp = now; A.good = 0;
      this._setLevel(this._level - 1, `p90 ${p90.toFixed(1)} ms < ${(refresh * AUTO.good).toFixed(1)} ms`);
    }
  }

  _resize() {
    const base = Math.min(window.devicePixelRatio || 1, 2);
    const dpr = Math.max(Math.min(1, base), base * QUALITY_PROFILES[LADDER[this._level]].scale);
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width * dpr));
    const h = Math.max(1, Math.round(r.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.dpr = dpr;
    this.invalidate();
  }

  _isDark() {
    if (this.appearance) return this.appearance === 'dark';
    const attr = document.documentElement.dataset.theme;
    if (attr) return attr === 'dark';
    return this._mq.dark.matches;
  }

  _upload() {
    const gl = this.gl;
    const src = this.source;
    if (!src) { this.srcSize = null; return; }
    const w = src.videoWidth || src.naturalWidth || src.width;
    const h = src.videoHeight || src.naturalHeight || src.height;
    if (!w || !h) return;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    // same size as the last upload: update the existing storage instead of reallocating it
    if (this._texSize && this._texSize[0] === w && this._texSize[1] === h) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); this._texSize = [w, h]; }
    gl.generateMipmap(gl.TEXTURE_2D);
    this.metrics.uploads++; this.metrics.mips++;
    this._srcVersion++;
    this.srcSize = [w, h];
  }

  // ---- content adaptation: luma statistics of the backdrop under each shape (12 x 12 grid)
  _stats(shape, rect, crect, cover) {
    const src = this.source;
    if (!src || !this.srcSize) return null;
    if (!this._statCtx) {
      const c = document.createElement('canvas'); c.width = 12; c.height = 12;
      this._statCtx = c.getContext('2d', { willReadFrequently: true });
      const m = document.createElement('canvas'); m.width = 48; m.height = 48;
      this._statMid = m.getContext('2d', { willReadFrequently: true });
    }
    const { bx, by, bw, bh, dpr } = cover;
    const [sw, sh] = this.srcSize;
    // same source pixels under the same box: the statistics cannot have changed
    const key = `${this._srcVersion}|${rect.left}|${rect.top}|${rect.width}|${rect.height}|${crect.left}|${crect.top}|${bx}|${by}|${bw}|${bh}|${dpr}|${this.opts.material.frost?.regularSigmaMax}`;
    if (shape._statKey === key) return shape._stat;
    const sx = ((rect.left - crect.left) * dpr - bx) * sw / bw, sy = ((rect.top - crect.top) * dpr - by) * sh / bh;
    const w = rect.width * dpr * sw / bw, h = rect.height * dpr * sh / bh;
    try {
      // the label sees the FROSTED backdrop: blur with the frost sigma before taking statistics
      // (a plain drawImage downscale point-samples and would report raw text strokes)
      const sigmaCss = sizeTuned(this.opts.material, Math.min(rect.width, rect.height)).sigma;
      const mid = this._statMid;
      mid.filter = `blur(${Math.max(0.5, sigmaCss * 48 / Math.max(rect.width, rect.height)).toFixed(2)}px)`;
      mid.clearRect(0, 0, 48, 48);
      mid.drawImage(src, sx, sy, w, h, 0, 0, 48, 48);
      const ctx = this._statCtx;
      ctx.imageSmoothingQuality = 'high';
      ctx.clearRect(0, 0, 12, 12);
      ctx.drawImage(mid.canvas, 0, 0, 48, 48, 0, 0, 12, 12);
      const d = ctx.getImageData(0, 0, 12, 12).data;
      let sum = 0, lo = 1, hi = 0;
      for (let i = 0; i < d.length; i += 4) {
        const y = (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
        sum += y; lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
      this.metrics.statReads++;
      shape._statKey = key;
      return (shape._stat = { mean: sum / 144, lo, hi });
    } catch { return null; }   // tainted (cross-origin) source: keep the theme face
  }

  // tone: light or dark face from the mean backdrop luma, with hysteresis (no flicker at the threshold).
  // range: for the dark face, a luma multiplier so the brightest frosted patch still leaves the white
  // label >= minContrast (Apple: Regular adapts its dynamic range to the content). Light face: the black
  // label always passes because the face lifts luma to >= 0.59.
  // Label colour from the FINAL pixels under the label area (after refraction, frost, face and any
  // half-finished tone transition): black or white, whichever keeps the better worst-case WCAG contrast.
  // Reads five one-pixel rows per shape, only on restat / transition frames.
  // Ultra decides synchronously, on the pixels of this very frame (a GPU sync point, only on restat /
  // transition frames). Lower profiles queue the same reads into a pixel-pack buffer behind a fence and apply
  // the decision when the GPU is done, without stalling the frame.
  _labelShapes(list, cw, ch) {
    const gl = this.gl;
    const sync = QUALITY_PROFILES[LADDER[this._level]].readback === 'sync';
    const jobs = [];
    for (const { s, cx, cy, hw, hh, rad } of list) {
      if (s.variant === 'clear') {   // clear glass keeps the theme foreground (its legibility is the dimming layer)
        const t = s.toneTarget > 0.5 ? 'dark' : 'light';
        if (s.el.dataset.glassTone !== t) s.el.dataset.glassTone = t;
        continue;
      }
      const x0 = Math.max(0, Math.floor(cx - hw + Math.max(rad * 0.6, hw * 0.12)));
      const x1 = Math.min(cw, Math.ceil(cx + hw - Math.max(rad * 0.6, hw * 0.12)));
      if (x1 - x0 < 1) continue;
      const rows = [];
      for (const f of LABEL_ROWS) {
        const y = Math.round(ch - (cy + f * hh));
        if (y >= 0 && y < ch) rows.push(y);
      }
      if (rows.length) jobs.push({ s, x0, w: x1 - x0, rows, geo: s._geo, src: this._srcVersion });
    }
    if (!jobs.length) return;
    if (sync || this._noFence) { this._readLabelsSync(jobs); return; }
    if (this._pending) { this._pendingAgain = true; return; }   // one batch in flight; the newest frame wins next
    let size = 0;
    for (const j of jobs) { j.off = size; size += j.w * 4 * j.rows.length; }
    if (!this._pbo) this._pbo = gl.createBuffer();
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this._pbo);
    if ((this._pboSize || 0) < size) { gl.bufferData(gl.PIXEL_PACK_BUFFER, size, gl.STREAM_READ); this._pboSize = size; }
    for (const j of jobs) j.rows.forEach((y, k) => gl.readPixels(j.x0, y, j.w, 1, gl.RGBA, gl.UNSIGNED_BYTE, j.off + k * j.w * 4));
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) { this._readLabelsSync(jobs); return; }   // no fence: decide on this frame's pixels, synchronously
    gl.flush();
    this.metrics.asyncReadbacks++;
    this._pending = { fence, jobs, size };
    clearTimeout(this._pollT);
    this._pollT = setTimeout(() => this._pollLabels(), 2);
  }

  _readLabelsSync(jobs) {
    const gl = this.gl;
    for (const j of jobs) {
      if (this._row.length < j.w * 4) this._row = new Uint8Array(j.w * 4);
      const row = this._row.subarray(0, j.w * 4);
      const lum = [];
      for (const y of j.rows) {
        gl.readPixels(j.x0, y, j.w, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
        this.metrics.readbacks++;
        for (let i = 0; i < row.length; i += 8) lum.push(relativeLuminance(row[i], row[i + 1], row[i + 2]));
      }
      this._decideLabel(j.s, lum);
    }
  }

  _pollLabels() {
    const p = this._pending, gl = this.gl;
    if (!p || this._lost || this._destroyed) return;
    const st = gl.clientWaitSync(p.fence, 0, 0);
    // a failing fence: stop using them on this context and take the next decision synchronously
    if (st === gl.WAIT_FAILED) { this._cancelPending(); this._noFence = true; this._relabel = true; this.requestFrame(); return; }
    if (st === gl.TIMEOUT_EXPIRED) { this._pollT = setTimeout(() => this._pollLabels(), 4); return; }
    gl.deleteSync(p.fence);
    this._pending = null;
    // read the whole buffer: a partial read leaves WebGL's readback shadow copy unused (Chromium warns)
    if (!this._pbuf || this._pbuf.length !== this._pboSize) this._pbuf = new Uint8Array(this._pboSize);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this._pbo);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this._pbuf, 0, this._pboSize);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    let stale = false;
    for (const j of p.jobs) {
      if (!this.shapes.includes(j.s)) continue;
      // the shape moved or resized since these pixels were read: decide on fresh ones
      if (j.s._geo !== j.geo) { stale = true; continue; }
      // the backdrop changed since: use these pixels (the best there is), and re-read if nothing else will
      if (j.src !== this._srcVersion && !this._raf) stale = true;
      const lum = [];
      for (let k = 0; k < j.rows.length; k++) {
        const o = j.off + k * j.w * 4;
        for (let i = 0; i < j.w * 4; i += 8) lum.push(relativeLuminance(this._pbuf[o + i], this._pbuf[o + i + 1], this._pbuf[o + i + 2]));
      }
      this._decideLabel(j.s, lum);
    }
    if (this._pendingAgain || stale) { this._pendingAgain = false; this._relabel = true; this.requestFrame(); }
  }

  _cancelPending() {
    clearTimeout(this._pollT);
    const p = this._pending;
    this._pending = null; this._pendingAgain = false;
    if (p && this.gl && !this.gl.isContextLost()) this.gl.deleteSync(p.fence);
  }

  _decideLabel(s, lum) {
    if (!lum.length) return;
    lum.sort((a, b) => a - b);
    const white = 1.05 / (lum[Math.floor((lum.length - 1) * 0.95)] + 0.05);   // worst case: brightest pixels
    const black = (lum[Math.floor((lum.length - 1) * 0.05)] + 0.05) / 0.05;   // worst case: darkest pixels
    const now = s.el.dataset.glassTone === 'dark' ? white : black;
    const other = s.el.dataset.glassTone === 'dark' ? black : white;
    const min = this.opts.material.adapt?.minContrast ?? 4.5;
    if ((now < min && other > now) || other > now * 1.6) s.el.dataset.glassTone = s.el.dataset.glassTone === 'dark' ? 'light' : 'dark';
    s.labelContrast = s.el.dataset.glassTone === 'dark' ? white : black;
    const low = s.labelContrast < min;
    if (low !== (s.el.dataset.glassContrast === 'low')) { if (low) s.el.dataset.glassContrast = 'low'; else delete s.el.dataset.glassContrast; }
  }

  _chooseTone(shape, st, dark) {
    const A = this.opts.material.adapt;
    if (!A || !st || shape.variant === 'clear') return { tone: dark ? 1 : 0, range: 1 };
    let t = shape.toneTarget ?? (st.mean < 0.5 ? 1 : 0);
    if (st.mean < A.dark) t = 1; else if (st.mean > A.light) t = 0;
    let range = 1;
    if (t === 1) {
      // white on L: (1.05) / (L + 0.05) >= c  ->  L <= 1.05 / c - 0.05 (linear) -> sRGB-encoded luma
      const Llin = 1.05 / A.minContrast - 0.05;
      const Lmax = Llin <= 0.0031308 ? Llin * 12.92 : 1.055 * Math.pow(Llin, 1 / 2.4) - 0.055;
      const peak = faceLuma(st.hi, this.opts.material.face.dark);
      range = Math.min(1, Lmax / Math.max(peak, 1e-3));
    }
    return { tone: t, range };
  }

  _frame(now) {
    if (!this.supported) return;
    if (this._offscreen || document.hidden) { this._deferred = true; return; }
    const tStart = performance.now();
    this._sampleAuto(now);
    const P = QUALITY_PROFILES[LADDER[this._level]];
    const gl = this.gl;
    this._gpuPoll();
    const video = typeof HTMLVideoElement !== 'undefined' && this.source instanceof HTMLVideoElement ? this.source : null;
    if (video && video.readyState >= 2 && video.currentTime !== this._lastVideoTime) { this._lastVideoTime = video.currentTime; this._dirtySource = true; this._full = true; }
    if (this._dirtySource) { this._upload(); this._dirtySource = false; }
    const o = this.opts;
    const dpr = this.dpr;
    const cw = this.canvas.width, ch = this.canvas.height;
    const crect = this.canvas.getBoundingClientRect();

    // springs
    const dt = Math.min(0.05, this._last ? (now - this._last) / 1000 : 1 / 60);
    this._last = now;
    const reduceMotion = this._mq.rm.matches;
    const { k, c } = springCoeffs(o.material.press.duration, o.material.press.bounce);
    let animating = false;
    for (const s of this.shapes) {
      if (reduceMotion) { s.press = s.target; s.vel = 0; continue; }
      const steps = Math.max(1, Math.ceil(dt / Math.min(1 / 120, 1.6 / (c + Math.sqrt(k)))));
      for (let i = 0; i < steps; i++) {
        const h = dt / steps;
        const a = -k * (s.press - s.target) - c * s.vel;
        s.vel += a * h; s.press += s.vel * h;
      }
      if (Math.abs(s.press - s.target) > 1e-3 || Math.abs(s.vel) > 1e-3) animating = true;
      else { s.press = s.target; s.vel = 0; }
    }
    // touch glow (critically damped) and morph springs (bouncier: the glass jiggles back into shape)
    const mo = springCoeffs(0.42, 0.32);
    const gl0 = springCoeffs(0.25, 0);
    const step = (v, kc) => {
      const n = Math.max(1, Math.ceil(dt / (1 / 240)));
      for (let i = 0; i < n; i++) { const hh = dt / n; const a = -kc.k * (v[0] - v[2]) - kc.c * v[1]; v[1] += a * hh; v[0] += v[1] * hh; }
      if (Math.abs(v[0] - v[2]) < 1e-4 && Math.abs(v[1]) < 1e-3) { v[0] = v[2]; v[1] = 0; return false; }
      return true;
    };
    for (const s of this.shapes) {
      if (!s.interactive) continue;
      const gv = [s.glow, s.glowV, s.glowT];
      if (reduceMotion) { gv[0] = gv[2]; gv[1] = 0; } else if (step(gv, gl0)) animating = true;
      s.glow = gv[0]; s.glowV = gv[1];
      const m = s.m;
      let moving = false;
      for (const key of ['g', 'ox', 'oy', 'sx', 'sy']) {
        if (reduceMotion || !o.morph) { m[key][0] = 0; m[key][1] = 0; continue; }
        if (step(m[key], mo)) moving = true;
      }
      if (moving) animating = true;
      const tx = m.ox[0], ty = m.oy[0], sx = 1 + m.g[0] + m.sx[0], sy = 1 + m.g[0] + m.sy[0];
      const tr = Math.abs(tx) + Math.abs(ty) < 0.01 ? '' : `${tx.toFixed(2)}px ${ty.toFixed(2)}px`;
      const sc = Math.abs(sx - 1) + Math.abs(sy - 1) < 1e-4 ? '' : `${sx.toFixed(4)} ${sy.toFixed(4)}`;
      if (s.el.style.translate !== tr) s.el.style.translate = tr;
      if (s.el.style.scale !== sc) s.el.style.scale = sc;
    }

    // cover-fit the source
    let bx = 0, by = 0, bw = cw, bh = ch;
    if (this.srcSize) {
      const [sw, sh] = this.srcSize;
      const scale = Math.max(cw / sw, ch / sh);
      bw = sw * scale; bh = sh * scale; bx = (cw - bw) / 2; by = (ch - bh) / 2;
    }
    const dark = this._isDark();
    const M = o.material;
    const tau = M.adapt?.tau ?? 0.1;
    const statTau = tau * P.statsEvery;
    const restat = now - (this._statsAt || 0) >= statTau * 1000;
    if (restat) this._statsAt = now;
    else if (M.adapt && !this._statsWake) {
      // a single frame inside the throttle window must not leave a stale tone: come back when it opens
      this._statsWake = setTimeout(() => { this._statsWake = 0; this.requestFrame(); }, Math.max(0, statTau * 1000 - (now - this._statsAt)) + 1);
    }

    const [shapeA, shapeB, shapeC, shapeD, shapeE] = this._arr;
    for (const a of this._arr) a.fill(0);
    let count = 0;
    const labels = [];
    const boxes = [];
    const reachS = this._reachS || (this._reachS = new Float32Array(MAX_SHAPES));
    reachS.fill(0);
    let marginMax = 0, mergeSum = 0, restSigmaMax = 0, elevMax = 0, liftMax = 0, halfMax = 0;
    for (const s of this.shapes) {
      const r = s.el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const cx = (r.left - crect.left + r.width / 2) * dpr;
      const cy = (r.top - crect.top + r.height / 2) * dpr;
      let rad = s.radius;
      if (rad === 'auto') {
        // computed radius cached per host; refreshed when the host resizes and on every statistics pass
        if (s._radCss === undefined || restat || this._radiusStale.has(s.el)) { s._radCss = getComputedStyle(s.el).borderTopLeftRadius; this._radiusStale.delete(s.el); }
        const cs = s._radCss;
        rad = cs.endsWith('%') ? Math.min(r.width, r.height) * parseFloat(cs) / 100 : parseFloat(cs) || 0;
      }
      rad = Math.min(rad, r.width / 2, r.height / 2);
      shapeA.set([cx, cy, (r.width / 2) * dpr, (r.height / 2) * dpr], count * 4);
      shapeB.set([rad * dpr, s.variant === 'clear' ? 1 : 0, Math.max(0, Math.min(1, s.press)), o.merge * dpr], count * 4);
      // content adaptation (tone) + size response
      if (restat || s.toneTarget === null) {
        // clear glass ignores the statistics (_chooseTone): skip the CPU readback for it
        const st = s.variant === 'clear' || !M.adapt ? null : this._stats(s, r, crect, { bx, by, bw, bh, dpr });
        const c = this._chooseTone(s, st, dark);
        s.toneTarget = c.tone; s.rangeTarget = c.range;
      }
      if (s.tone === null || reduceMotion) { s.tone = s.toneTarget; s.range = s.rangeTarget; }
      else {
        const a = 1 - Math.exp(-dt / Math.max(tau, 1e-3));
        s.tone += (s.toneTarget - s.tone) * a;
        s.range += (s.rangeTarget - s.range) * a;
        if (Math.abs(s.toneTarget - s.tone) > 2e-3 || Math.abs(s.rangeTarget - s.range) > 2e-3) animating = true;
        else { s.tone = s.toneTarget; s.range = s.rangeTarget; }
      }
      // foreground: first guess from the target face; after the draw, final pixels decide (_labelShapes)
      if (!s.el.dataset.glassTone) s.el.dataset.glassTone = s.toneTarget > 0.5 ? 'dark' : 'light';
      const moving = s.tone !== s.toneTarget || s.range !== s.rangeTarget;
      if (restat || moving || this._relabel || s.wasMoving) {
        labels.push({ s, cx, cy, hw: (r.width / 2) * dpr, hh: (r.height / 2) * dpr, rad: rad * dpr });
      }
      s.wasMoving = moving;
      s._geo = `${cx}|${cy}|${r.width}|${r.height}|${dpr}`;   // geometry an async label batch was read for
      const tuned = sizeTuned(M, Math.min(r.width, r.height));
      const t3 = sizeTunedV3(M, Math.min(r.width, r.height));
      shapeC.set([s.tone, t3.bezel * dpr, t3.sigma, tuned.shadowSigma * dpr], count * 4);
      const la = s.light || M.lightAxis;
      shapeD.set([s.range ?? 1, s.elevation ?? 1, la[0], la[1]], count * 4);
      shapeE.set([s.touch[0], s.touch[1], Math.max(0, Math.min(1, s.glow)), s.lens ? 1 : 0], count * 4);
      // reach of this shape's pixels outside its box: the shader's shadow at the current lift (offset + 5.5
      // sigma: the shader's erf approximation leaves alpha * 0.5 / t^4 < 1e-6 there, far below half an 8-bit
      // level) and the 1 px hairline / anti-aliasing
      {
        const elev = s.elevation ?? 1, lift = Math.max(0, Math.min(1, s.press));
        const S = 2 * Math.max(Math.min(r.width, r.height) / 2 * dpr, 1);
        const fit = Math.max(0.25, Math.min(1.5, S / (84 * dpr)));
        const mixL = (a, b) => a + (b - a) * lift;
        const sigma = mixL(tuned.shadowSigma * dpr * elev * elev, 9 * fit * dpr * 1.6);
        const yoff = Math.abs(mixL(M.shadowRest.y * dpr * elev, 6 * fit * dpr));
        const own = yoff + 5.5 * Math.max(sigma, 1) + 4 * dpr;
        marginMax = Math.max(marginMax, own);
        reachS[count] = Math.ceil(1.25 * own);
        mergeSum += o.merge * dpr / 4;
        restSigmaMax = Math.max(restSigmaMax, tuned.shadowSigma * dpr); elevMax = Math.max(elevMax, elev);
        liftMax = Math.max(liftMax, lift); halfMax = Math.max(halfMax, Math.max(r.width, r.height) / 2 * dpr);
        boxes.push([cx - r.width / 2 * dpr, cy - r.height / 2 * dpr, cx + r.width / 2 * dpr, cy + r.height / 2 * dpr]);
      }
      count++;
    }
    // merged shapes (merge > 0): the shader blends size, elevation and lift of neighbouring shapes, so the
    // shadow there can be wider than any single shape's (two thin bars blend into a square). Bound it with the
    // largest half size, elevation and lift: mix(a, b, l) <= aMax + lMax * bMax for every blend weight.
    if (o.merge > 0 && count > 1) {
      const fitB = Math.max(0.25, Math.min(1.5, 2 * halfMax / (84 * dpr)));
      const sigmaB = restSigmaMax * elevMax * elevMax + liftMax * 9 * fitB * dpr * 1.6;
      const yoffB = Math.abs(M.shadowRest.y) * dpr * elevMax + liftMax * 6 * fitB * dpr;
      marginMax = Math.max(marginMax, yoffB + 5.5 * Math.max(sigmaB, 1) + 4 * dpr);
    }
    // the smooth union can pull the field outwards by up to merge / 4 per joined shape; 25 % extra for the
    // continuous-corner distance, which is not an exact Euclidean distance outside the corners
    // Without merging (merge = 0) every pixel takes the shadow parameters of its nearest shape, and the cast
    // distance is at least that shape's distance minus its own offset, so each box needs only its own reach.
    // With merging, every box gets the blended worst case.
    const pad = Math.ceil(1.25 * (marginMax + mergeSum) + o.merge * dpr);
    if (o.merge > 0) reachS.fill(pad, 0, count);
    const rects = boxes.map((b, i) => [Math.max(0, Math.floor(b[0] - reachS[i])), Math.max(0, Math.floor(b[1] - reachS[i])), Math.min(cw, Math.ceil(b[2] + reachS[i])), Math.min(ch, Math.ceil(b[3] + reachS[i]))])
      .filter((b) => b[2] > b[0] && b[3] > b[1]);

    const rt = this.forceRT ?? this._mq.rt.matches;
    gl.viewport(0, 0, cw, ch);
    const pr = this._program(LADDER[this._level]);
    this.prog = pr.prog; this.u = pr.u;
    gl.useProgram(this.prog);
    gl.bindVertexArray(this.vao);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    const U = this.u;
    const texelsPerCssPx = (this.srcSize ? this.srcSize[0] / bw : 1) * dpr;
    gl.uniform1i(U.u_backdrop, 0);
    gl.uniform2f(U.u_resolution, cw, ch);
    gl.uniform4f(U.u_backdropRect, bx, by, bw, bh);
    gl.uniform1f(U.u_dpr, dpr);
    gl.uniform1i(U.u_count, count);
    gl.uniform4fv(U.u_shape, shapeA);
    gl.uniform4fv(U.u_shapeB, shapeB);
    gl.uniform4fv(U.u_shapeC, shapeC);
    gl.uniform4fv(U.u_shapeD, shapeD);
    gl.uniform4fv(U.u_shapeE, shapeE);
    gl.uniform1f(U.u_bezel, M.rim.bezel * dpr);
    gl.uniform1f(U.u_pull, M.rim.pull);
    gl.uniform1f(U.u_falloff, M.rim.falloff);
    gl.uniform1f(U.u_dispersion, (M.optics || GLASS.optics).dispersion);
    const LD2 = (M.optics || GLASS.optics).lensDispersion || GLASS.optics.lensDispersion;
    gl.uniform4f(U.u_lensDisp, LD2.gain, LD2.band, LD2.cap, (M.optics || GLASS.optics).lift.magnify ?? 1.03);
    gl.uniform2f(U.u_frostLod, sigmaToLod(M.frost.regularSigmaMax, texelsPerCssPx), sigmaToLod(M.frost.clearSigma, texelsPerCssPx));
    gl.uniform1f(U.u_texelsPerCss, texelsPerCssPx);
    gl.uniform2f(U.u_sharp, M.frost.sharpMiddle, M.frost.sharpRim);
    const RR = M.frost.regularRim || { amount: M.frost.sharpRim, from: 0, to: 1 };
    gl.uniform3f(U.u_sharpReg, RR.amount, RR.from, RR.to);
    const FL = M.face.light, FD = M.face.dark, LL = M.lighting.light, LD = M.lighting.dark;
    gl.uniform4f(U.u_faceL, FL.lift, FL.gain, FL.curve, FL.saturation);
    gl.uniform4f(U.u_faceD, FD.lift, FD.gain, FD.curve, FD.saturation);
    gl.uniform4fv(U.u_tint, o.tint);
    gl.uniform2fv(U.u_light, M.lightAxis);
    gl.uniform4f(U.u_lightingL, LL.gleam, LL.sheen, LL.shade, LL.hairline);
    gl.uniform4f(U.u_lightingD, LD.gleam, LD.sheen, LD.shade, LD.hairline);
    gl.uniform2f(U.u_sheen, M.lighting.sheenBand ?? 6, M.lighting.sheenExit ?? 0.5);
    gl.uniform2f(U.u_reflect, M.reflect, M.reflectDark ?? M.reflect);
    const O = M.optics || GLASS.optics;          // v2-style custom materials fall back to the default optics
    const key = `${O.tau}|${O.ior}|${O.gap}|${O.power}|${O.minSlope}|${O.lift.tau}|${O.lift.magnify}`;
    if (this._scaleKey !== key) {
      this._scaleKey = key;
      const sc = bezelScale(O.tau, O.ior, O.minSlope, O.gap, O.power, O.lift.tau, O.lift.magnify ?? 1.03);   // valid for every lift
      this._scale = [sc, sc];
    }
    gl.uniform4f(U.u_opt, O.ior, O.tau, O.gap, Math.max(O.power, 2));
    gl.uniform4f(U.u_opt2, O.rimFrost, O.lift.band, O.lift.tau, O.rimFace ?? 1);
    gl.uniform2f(U.u_scale, this._scale[0], this._scale[1]);
    gl.uniform4f(U.u_fres, O.fresnel.f0, O.fresnel.env, O.fresnel.sky, O.fresnel.glow);
    gl.uniform2f(U.u_fresClear, O.fresnel.envClear ?? O.fresnel.env, O.fresnel.glowClear ?? O.fresnel.glow);
    gl.uniform1f(U.u_dim, M.clearDim);
    gl.uniform4f(U.u_shadowRest, M.shadowRest.y * dpr, M.shadowRest.sigma * dpr, M.shadowRest.alpha, 0);
    gl.uniform1f(U.u_reduceTransparency, rt ? 1 : 0);
    gl.uniform1f(U.u_overlay, this.opts.overlay ? 1 : 0);
    gl.uniform3fv(U.u_solid, dark ? M.solid.dark : M.solid.light);
    gl.uniform1f(U.u_dark, dark ? 1 : 0);
    gl.uniform1f(U.u_contrast, this._mq.contrast.matches ? 1 : 0);
    gl.uniform1f(U.u_reach, this._unbounded ? 0 : 1);   // _unbounded: reference path for tests (one full pass)
    gl.uniform1fv(U.u_reachS, reachS);

    // Draw. Full frame: the backdrop everywhere (same program, u_count = 0: one texture tap per pixel), then
    // the optics only inside the padded glass boxes. Otherwise only the old and new boxes are redrawn: outside
    // them the previous frame is still valid (preserveDrawingBuffer) because the source did not change.
    const q = this._gpuBegin();
    const full = this._full || !this._rects;
    const area = cw * ch;
    let dirty = mergeRects(full ? rects : rects.concat(this._rects), 8 * dpr);
    const covered = dirty.reduce((a, b) => a + (b[2] - b[0]) * (b[3] - b[1]), 0);
    if (this._unbounded || covered > 0.6 * area || (full && count === 0)) {
      gl.drawArrays(gl.TRIANGLES, 0, 3); this.metrics.draws++;   // most of the canvas is glass: one pass
      dirty = [];
    } else if (full) {
      gl.uniform1i(U.u_count, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3); this.metrics.draws++;
      gl.uniform1i(U.u_count, count);
    }
    if (dirty.length) {
      gl.enable(gl.SCISSOR_TEST);
      for (const d of dirty) { gl.scissor(d[0], ch - d[3], d[2] - d[0], d[3] - d[1]); gl.drawArrays(gl.TRIANGLES, 0, 3); this.metrics.draws++; }
      gl.disable(gl.SCISSOR_TEST);
    }
    this._gpuEnd(q);
    if (full) this.metrics.fullFrames++; else this.metrics.partialFrames++;
    this._rects = rects;
    this._full = false;
    this._relabel = false;
    this._labelShapes(labels, cw, ch);

    if (animating || (video && !video.paused && !video.ended)) this.requestFrame();
    this.metrics.frames++;
    this._lastFrameEnd = performance.now();
    this.metrics.cpuMs = this._lastFrameEnd - tStart;
  }

  // GPU time (EXT_disjoint_timer_query_webgl2, when present and enabled): results arrive frames later
  _gpuBegin() {
    if (!this._gpuTimer || this._gpuQ.length > 4) return null;
    const gl = this.gl, q = gl.createQuery();
    gl.beginQuery(this._timerExt.TIME_ELAPSED_EXT, q);
    return q;
  }
  _gpuEnd(q) { if (q) { this.gl.endQuery(this._timerExt.TIME_ELAPSED_EXT); this._gpuQ.push(q); } }
  _gpuPoll() {
    const gl = this.gl;
    while (this._gpuQ?.length) {
      const q = this._gpuQ[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const disjoint = gl.getParameter(this._timerExt.GPU_DISJOINT_EXT);
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      if (!disjoint) this.metrics.gpuMs = ns / 1e6;
      gl.deleteQuery(q); this._gpuQ.shift();
    }
  }
}
