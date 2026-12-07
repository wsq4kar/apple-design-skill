// Nexus Design — transient Liquid Glass for content-layer controls (HIG Materials: toggles and sliders
// "take on a Liquid Glass appearance to emphasize interactivity when a person activates it").
//
// At rest the control is the plain system control (white thumb). While pressed, its thumb becomes a
// clear glass lens, larger than the track, that refracts the track under it, follows the finger and
// springs back on release. One shared transparent WebGL2 canvas (GlassScene overlay mode) is placed over
// the active control only; the page itself stays live DOM. The backdrop the lens refracts is a painted
// replica of the control's track (track colour, fill, card colour), so it costs nothing at rest.
//
//   import { enhanceLiveGlass, pressMorph } from './liquid-glass/live-controls.js';
//   enhanceLiveGlass();                       // every .nx-switch and input.nx-slider / [data-live-glass]
//   pressMorph(button);                       // grow + rubber-band stretch + light under the finger
//
// Without WebGL2, with Reduce Motion or Reduce Transparency the controls keep their plain behaviour.

import { GlassScene } from './nexus-glass.js';

const PAD = 28;   // CSS px around the control: room for the grown lens and its shadow
const mq = {
  rm: matchMedia('(prefers-reduced-motion: reduce)'),
  rt: matchMedia('(prefers-reduced-transparency: reduce)'),
};

// Critically/under-damped spring on [value, velocity, target]; parameters as SwiftUI Spring(duration:bounce:)
function spring(duration, bounce) {
  const w = (2 * Math.PI) / duration;
  return { k: w * w, c: (4 * Math.PI * (1 - bounce)) / duration };
}
function stepSpring(v, sp, dt) {
  const n = Math.max(1, Math.ceil(dt / (1 / 240)));
  for (let i = 0; i < n; i++) { const h = dt / n; const a = -sp.k * (v[0] - v[2]) - sp.c * v[1]; v[1] += a * h; v[0] += v[1] * h; }
  const done = Math.abs(v[0] - v[2]) < 0.05 && Math.abs(v[1]) < 0.5;
  if (done) { v[0] = v[2]; v[1] = 0; }
  return !done;
}

function opaqueBackground(el) {
  for (let n = el; n; n = n.parentElement) {
    const c = getComputedStyle(n).backgroundColor;
    const m = c.match(/[\d.]+/g);
    if (m && (m.length < 4 || +m[3] > 0.95)) return c;
  }
  return getComputedStyle(document.body).backgroundColor || '#fff';
}

let shared = null;
function overlay() {
  if (shared) return shared;
  const host = document.createElement('div');
  host.className = 'nx-live-glass';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2147483000;opacity:0;transition:opacity 120ms linear;contain:strict';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
  const lens = document.createElement('i');
  lens.style.cssText = 'position:absolute;display:block;pointer-events:none';
  host.append(canvas, lens);
  document.body.append(host);
  const src = document.createElement('canvas');
  let scene;
  try { scene = new GlassScene(canvas, { source: src, overlay: true, merge: 0, followPointer: true, morph: false }); }
  catch { scene = null; }
  if (!scene || !scene.supported) { host.remove(); shared = { ok: false }; return shared; }
  const shape = scene.add(lens, { variant: 'clear', interactive: true, radius: 'auto', elevation: 1.4, lens: true });
  shared = { ok: true, host, canvas, lens, src, scene, shape, owner: null };
  return shared;
}

// One activation of one control. `kind` paints the replica and gives rest / pressed lens geometry.
function activate(el, kind, e) {
  const o = overlay();
  if (!o.ok || mq.rm.matches || mq.rt.matches) return null;
  if (o.owner) o.owner.finish(true);
  const r = el.getBoundingClientRect();
  const W = r.width + PAD * 2, H = r.height + PAD * 2;
  Object.assign(o.host.style, { left: `${r.left - PAD}px`, top: `${r.top - PAD}px`, width: `${W}px`, height: `${H}px`, opacity: '1' });
  const dpr = Math.min(devicePixelRatio || 1, 2);
  o.src.width = Math.round(W * dpr); o.src.height = Math.round(H * dpr);
  const ctx = o.src.getContext('2d');
  const card = opaqueBackground(el.parentElement);
  const paint = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = card; ctx.fillRect(0, 0, W, H);
    ctx.translate(PAD, PAD);
    kind.paint(ctx, el, r);
    o.scene.setSource(o.src);
  };
  const rest = kind.rest(el, r);                        // {cx, cy, w, h} in control-local CSS px
  const s = { cx: [rest.cx, 0, rest.cx], cy: [rest.cy, 0, rest.cy], w: [rest.w, 0, rest.w], h: [rest.h, 0, rest.h] };
  const grow = spring(0.32, 0.28), glide = spring(0.38, 0.22);
  el.classList.add('nx-live-on');
  o.shape.target = 1; o.shape.glowT = 0.9;
  o.scene._setPointer(e, o.shape);
  const big = kind.pressed(el, r, rest);
  s.w[2] = big.w; s.h[2] = big.h;
  let raf = 0, releaseTimer = 0, last = performance.now(), releasing = false, closed = false;
  const place = () => {
    Object.assign(o.lens.style, {
      left: `${PAD + s.cx[0] - s.w[0] / 2}px`, top: `${PAD + s.cy[0] - s.h[0] / 2}px`,
      width: `${s.w[0]}px`, height: `${s.h[0]}px`, borderRadius: `${Math.min(s.w[0], s.h[0]) / 2}px`,
    });
  };
  const tick = (t) => {
    raf = 0;
    const dt = Math.max(0, Math.min(0.05, (t - last) / 1000)); last = t;
    let moving = false;
    for (const k of ['w', 'h']) moving = stepSpring(s[k], grow, dt) || moving;
    for (const k of ['cx', 'cy']) moving = stepSpring(s[k], glide, dt) || moving;
    paint(); place(); o.scene.invalidate();
    if (moving || !releasing) raf = requestAnimationFrame(tick);
    else api.finish(false);
  };
  const api = {
    move(x) { const c = kind.follow(el, r, x, rest); if (c != null) s.cx[2] = c; if (!raf) raf = requestAnimationFrame(tick); },
    release(final) {
      if (closed || releasing) return;
      releasing = true;
      // A slow renderer must still restore the native thumb within the release budget.
      releaseTimer = setTimeout(() => api.finish(false), 700);
      const end = kind.rest(el, el.getBoundingClientRect());
      s.cx[2] = final ?? end.cx; s.cy[2] = end.cy; s.w[2] = end.w; s.h[2] = end.h;
      o.shape.target = 0; o.shape.glowT = 0;
      if (!raf) raf = requestAnimationFrame(tick);
    },
    finish(now) {
      if (closed) return; closed = true;
      cancelAnimationFrame(raf); raf = 0;
      clearTimeout(releaseTimer);
      el.classList.remove('nx-live-on');                // the plain thumb fades back in (CSS)
      o.host.style.transition = now ? 'none' : 'opacity 120ms linear';
      o.host.style.opacity = '0';
      if (o.owner === api) o.owner = null;
    },
  };
  o.owner = api;
  // the overlay is fixed to the viewport: if the page scrolls or the window changes, drop it at once
  const drop = () => api.finish(true);
  addEventListener('scroll', drop, { capture: true, passive: true, once: true });
  addEventListener('resize', drop, { once: true });
  addEventListener('blur', drop, { once: true });
  const unhook = api.finish;
  api.finish = (now) => {
    removeEventListener('scroll', drop, { capture: true }); removeEventListener('resize', drop); removeEventListener('blur', drop);
    unhook(now);
  };
  // safety net: a lens never outlives its gesture (lost pointerup, tab switch, detached element)
  const guard = setInterval(() => { if (closed) clearInterval(guard); else if (!el.isConnected || (releasing && performance.now() - last > 2000)) { clearInterval(guard); api.finish(true); } }, 500);
  paint(); place(); raf = requestAnimationFrame(tick);
  return api;
}

// ---- switch ---------------------------------------------------------------------------------------
const SWITCH = {
  thumb(r) { const h = r.height - 4; return { w: Math.round(h * 1.625), h }; },   // 39 x 24 on a 64 x 28 track
  rest(el, r) {
    const t = SWITCH.thumb(r);
    return { cx: el.checked ? r.width - 2 - t.w / 2 : 2 + t.w / 2, cy: r.height / 2, w: t.w, h: t.h };
  },
  pressed(el, r, rest) { return { w: rest.w * 1.45, h: r.height * 1.42 }; },     // nexus preset: lens outgrows the track
  follow(el, r, x) {
    const t = SWITCH.thumb(r);
    const lo = 2 + t.w / 2, hi = r.width - 2 - t.w / 2;
    return Math.max(lo, Math.min(hi, x - r.left));
  },
  paint(ctx, el, r) {
    ctx.fillStyle = getComputedStyle(el).backgroundColor;
    ctx.beginPath(); ctx.roundRect(0, 0, r.width, r.height, r.height / 2); ctx.fill();
  },
};

function bindSwitch(el) {
  if (el.dataset.liveGlass === 'bound') return;
  el.dataset.liveGlass = 'bound';
  let g = null, start = null, dragged = false, suppressDragClick = false;
  el.addEventListener('click', (e) => {
    if (suppressDragClick && e.detail > 0) {
      suppressDragClick = false;
      e.preventDefault();
    }
  }, { capture: true });
  el.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0 || el.disabled) return;
    suppressDragClick = false;
    start = e.clientX; dragged = false;
    g = activate(el, SWITCH, e);
    if (g) { try { el.setPointerCapture(e.pointerId); } catch {} }
  });
  el.addEventListener('pointermove', (e) => {
    if (start == null || !g) return;
    if (Math.abs(e.clientX - start) > 4) dragged = true;
    if (dragged) g.move(e.clientX);
  });
  const end = (e) => {
    if (start == null) return;
    const r = el.getBoundingClientRect();
    if (dragged && g) {
      const want = e.clientX - r.left > r.width / 2;
      if (want !== el.checked) { el.checked = want; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
      suppressDragClick = true;                       // the drag already decided
      g.release();
    } else if (g) {
      const a = g;                                     // tap: let the native click toggle first, then settle
      setTimeout(() => a.release(), 0);
    }
    start = null; g = null;
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', (e) => { if (g) { g.finish(true); g = null; } start = null; void e; });
  el.addEventListener('lostpointercapture', () => { if (g) { const a = g; g = null; start = null; requestAnimationFrame(() => a.release()); } });
}

// ---- slider ---------------------------------------------------------------------------------------
const SLIDER = {
  size(el) {
    const [w, h] = (el.dataset.thumb || '28x28').split('x').map(Number);
    return { w, h };
  },
  frac(el) { return (el.value - el.min) / ((el.max - el.min) || 1); },
  rest(el, r) {
    const t = SLIDER.size(el);
    return { cx: t.w / 2 + SLIDER.frac(el) * (r.width - t.w), cy: r.height / 2, w: t.w, h: t.h };
  },
  pressed(el, r, rest) { return { w: Math.max(rest.w * 1.6, 44), h: Math.max(rest.h * 1.2, 30) }; },
  follow(el, r) { return SLIDER.rest(el, r).cx; },
  paint(ctx, el, r) {
    const cs = getComputedStyle(el);
    const th = 6, y = r.height / 2 - th / 2;
    const x = SLIDER.rest(el, r).cx;
    ctx.fillStyle = cs.getPropertyValue('--nx-system-fill').trim() || 'rgba(120,120,128,0.2)';
    ctx.beginPath(); ctx.roundRect(0, y, r.width, th, th / 2); ctx.fill();
    ctx.fillStyle = cs.getPropertyValue('--nx-accent').trim() || '#0088FF';
    ctx.beginPath(); ctx.roundRect(0, y, Math.max(th, x), th, th / 2); ctx.fill();
  },
};

function bindSlider(el) {
  if (el.dataset.liveGlass === 'bound') return;
  el.dataset.liveGlass = 'bound';
  let g = null;
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || el.disabled) return;
    g = activate(el, SLIDER, e);
  });
  el.addEventListener('input', () => g?.move());
  const end = () => { const a = g; g = null; if (a) requestAnimationFrame(() => a.release()); };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
  el.addEventListener('change', end);
}

export function enhanceLiveGlass(root = document) {
  root.querySelectorAll('input.nx-switch').forEach(bindSwitch);
  root.querySelectorAll('input.nx-slider, input[data-live-glass]').forEach(bindSlider);
}

// ---- press morph for glass buttons ---------------------------------------------------------------
// The interactive Liquid Glass response without a backdrop sampler: the button grows under the finger,
// follows a drag with rubber-band resistance, stretches along it, and light gathers where it is touched
// (CSS --nx-touch-x/y drive a highlight inside the button, see .nx-press in nexus-components.css).
export function pressMorph(el) {
  if (el.dataset.pressMorph) return;
  el.dataset.pressMorph = '1';
  el.classList.add('nx-press');
  const v = { g: [0, 0, 0], ox: [0, 0, 0], oy: [0, 0, 0], sx: [0, 0, 0], sy: [0, 0, 0] };
  const sp = spring(0.42, 0.32);
  let down = null, raf = 0, last = 0;
  const frame = (t) => {
    raf = 0;
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 1 / 60); last = t;
    let moving = false;
    for (const k in v) {
      const n = Math.max(1, Math.ceil(dt / (1 / 240)));
      for (let i = 0; i < n; i++) { const h = dt / n; const a = -sp.k * (v[k][0] - v[k][2]) - sp.c * v[k][1]; v[k][1] += a * h; v[k][0] += v[k][1] * h; }
      if (Math.abs(v[k][0] - v[k][2]) > 1e-4 || Math.abs(v[k][1]) > 1e-3) moving = true; else { v[k][0] = v[k][2]; v[k][1] = 0; }
    }
    const sx = 1 + v.g[0] + v.sx[0], sy = 1 + v.g[0] + v.sy[0];
    el.style.translate = Math.abs(v.ox[0]) + Math.abs(v.oy[0]) < 0.01 ? '' : `${v.ox[0].toFixed(2)}px ${v.oy[0].toFixed(2)}px`;
    el.style.scale = Math.abs(sx - 1) + Math.abs(sy - 1) < 1e-4 ? '' : `${sx.toFixed(4)} ${sy.toFixed(4)}`;
    if (moving) { raf = requestAnimationFrame(frame); } else last = 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };
  const touch = (e) => {
    const r = el.getBoundingClientRect();
    el.style.setProperty('--nx-touch-x', `${((e.clientX - r.left) / r.width * 100).toFixed(1)}%`);
    el.style.setProperty('--nx-touch-y', `${((e.clientY - r.top) / r.height * 100).toFixed(1)}%`);
  };
  el.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || mq.rm.matches) return;
    const r = el.getBoundingClientRect();
    down = { x: e.clientX, y: e.clientY, w: r.width, h: r.height };
    v.g[2] = Math.min(0.12, 12 / Math.max(r.width, r.height) + 0.03);
    touch(e); el.dataset.pressed = 'true'; kick();
  });
  el.addEventListener('pointermove', (e) => {
    if (!down) return;
    touch(e);
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    const lim = Math.min(22, 0.3 * Math.min(down.w, down.h) + 8);
    const band = (d) => (lim * d) / (Math.abs(d) + lim * 2.2);
    v.ox[2] = band(dx); v.oy[2] = band(dy);
    const ax = Math.min(0.18, Math.abs(dx) / (down.w * 3 + 160)), ay = Math.min(0.18, Math.abs(dy) / (down.h * 3 + 160));
    v.sx[2] = ax - 0.5 * ay; v.sy[2] = ay - 0.5 * ax;
    kick();
  });
  const up = () => { if (!down) return; down = null; for (const k in v) v[k][2] = 0; delete el.dataset.pressed; kick(); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('pointerleave', up);
}
