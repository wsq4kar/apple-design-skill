// Nexus Design — drop-in Liquid Glass for any page (no framework, no build step, no other CSS needed).
//
//   <div id="hero" style="height: 420px"></div>
//   <script type="module">
//     import { mountGlass } from './liquid-glass/glass-embed.js';
//     const glass = mountGlass(document.getElementById('hero'), { title: 'Ada Lovelace', text: 'Engineer' });
//     // glass.setQuality('balanced'); glass.destroy();
//   </script>
//
// What it builds inside `container`: a WebGL2 canvas, a content source painted in 2D (a fine grid, large type
// and a caption, so the glass has something real to refract), a glass card that carries `title` / `text`, and
// a round glass lens that follows the pointer or finger (and drifts slowly on its own when motion is allowed).
// Everything is refracted by the same engine as the Glass Lab (nexus-glass.js, quality profiles included).
//
// Reduced motion: no drift, the lens jumps instead of gliding. Reduced transparency: the engine draws solid
// glass. No WebGL2: the painted content is shown as a plain canvas and the card gets a solid translucent fill
// (class `nx-embed--fallback` on the container); nothing throws.
//
// Options: title, text, kicker (small line above the title), quality ('auto' | 'ultra' | 'high' | 'balanced' |
// 'performance'), motion (true | false; default: follow prefers-reduced-motion), animateContent (false: the
// painted content is static, so only the glass boxes are redrawn while the lens moves; true: the grid and type
// drift too, which re-uploads the content every frame), lens (true: show the pointer lens), palette { paper,
// grid, ink, accent }, words (large background line), caption, font (CSS font family).

import { GlassScene } from './nexus-glass.js';

const PALETTE = { paper: '#F4F9FF', grid: '#CFE3F7', ink: '#0B3A66', accent: '#2F8CFF' };
const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const STYLE_ID = 'nx-embed-style';
const CSS = `
.nx-embed { position: relative; overflow: hidden; isolation: isolate; contain: paint; }
.nx-embed > canvas.nx-embed__glass, .nx-embed > canvas.nx-embed__flat { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.nx-embed > canvas.nx-embed__flat { display: none; }
.nx-embed__card { position: absolute; inset: 0; margin: auto; height: fit-content; box-sizing: border-box; width: min(86%, 420px);
  padding: 22px 26px; border-radius: 30px; color: #0B1F33; font-family: var(--nx-embed-font); text-align: left; }
.nx-embed__card[data-glass-tone="dark"] { color: #fff; }
.nx-embed__kicker { margin: 0 0 6px; font-size: 13px; line-height: 18px; font-weight: 600; letter-spacing: .01em; opacity: .78; }
.nx-embed__title { margin: 0; font-size: clamp(24px, 4.4vw, 34px); line-height: 1.12; font-weight: 700; letter-spacing: -.01em; }
.nx-embed__text { margin: 8px 0 0; font-size: 15px; line-height: 21px; opacity: .86; }
.nx-embed__lens { position: absolute; left: 0; top: 0; width: 76px; height: 76px; border-radius: 50%; pointer-events: none; }
.nx-embed--fallback > canvas.nx-embed__glass { display: none; }
.nx-embed--fallback > canvas.nx-embed__flat { display: block; }
.nx-embed--fallback .nx-embed__card { background: rgba(255,255,255,.82); box-shadow: 0 1px 0 rgba(255,255,255,.9) inset, 0 6px 24px rgba(11,58,102,.12); }
.nx-embed--fallback .nx-embed__lens { display: none; }
`;

function paintSource(ctx, w, h, dpr, o, t) {
  const P = o.palette;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = P.paper; ctx.fillRect(0, 0, w, h);
  // grid: thin lines every 24 CSS px and a stronger one every 4 cells; it drifts slowly when motion is on
  const off = t == null ? 0 : (t * 0.006) % 96;
  ctx.fillStyle = P.grid;
  for (let x = -96 + off; x < w; x += 24) ctx.fillRect(Math.round(x), 0, (Math.round((x - off) / 24) % 4 === 0) ? 2 : 1, h);
  for (let y = -96 + off * 0.5; y < h; y += 24) ctx.fillRect(0, Math.round(y), w, (Math.round((y - off * 0.5) / 24) % 4 === 0) ? 2 : 1);
  // large outlined type behind the card: the strokes bend visibly at the glass rim
  const size = Math.max(48, Math.min(w / 5.2, 150));
  ctx.font = `800 ${size}px ${o.font}`;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = P.accent;
  ctx.globalAlpha = 0.9;
  const words = o.words.split(' ');
  let y = size * 1.05;
  for (let i = 0; i < words.length && y < h + size; i++, y += size * 0.98) ctx.fillText(words[i], 18 - (i % 2) * size * 0.4 + (t == null ? 0 : Math.sin(t * 0.0004 + i) * 10), y);
  ctx.globalAlpha = 1;
  ctx.fillStyle = P.ink;
  ctx.font = `500 13px ${o.font}`;
  ctx.textAlign = 'right';
  for (let yy = y - size * 0.2, i = 1; yy < h; yy += 44, i++) ctx.fillText(`${String(i).padStart(2, '0')}  ${o.caption}`, w - 18, yy);
  ctx.textAlign = 'left';
}

export function mountGlass(container, options = {}) {
  if (!container) throw new Error('mountGlass: container element required');
  const o = {
    title: 'Liquid Glass', text: 'Real refraction in WebGL2, rendered over live content.', kicker: '', quality: 'auto', motion: undefined, animateContent: false, lens: true,
    words: 'LIGHT BENDS HERE', caption: 'refraction · frost · rim light', font: FONT, ...options,
    palette: { ...PALETTE, ...(options.palette || {}) },
  };
  if (!document.getElementById(STYLE_ID)) { const st = document.createElement('style'); st.id = STYLE_ID; st.textContent = CSS; document.head.append(st); }
  container.classList.add('nx-embed');
  container.style.setProperty('--nx-embed-font', o.font);
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';

  const canvas = document.createElement('canvas'); canvas.className = 'nx-embed__glass'; canvas.setAttribute('aria-hidden', 'true');
  const flat = document.createElement('canvas'); flat.className = 'nx-embed__flat'; flat.setAttribute('aria-hidden', 'true');
  const card = document.createElement('div'); card.className = 'nx-embed__card';
  card.innerHTML = `${o.kicker ? '<p class="nx-embed__kicker"></p>' : ''}<p class="nx-embed__title"></p>${o.text ? '<p class="nx-embed__text"></p>' : ''}`;
  if (o.kicker) card.querySelector('.nx-embed__kicker').textContent = o.kicker;
  card.querySelector('.nx-embed__title').textContent = o.title;
  if (o.text) card.querySelector('.nx-embed__text').textContent = o.text;
  const lens = document.createElement('div'); lens.className = 'nx-embed__lens'; lens.setAttribute('aria-hidden', 'true');
  container.prepend(canvas, flat);
  container.append(card);
  if (o.lens) container.append(lens);

  const rm = matchMedia('(prefers-reduced-motion: reduce)');
  const moving = () => (o.motion ?? true) && !rm.matches;
  const src = document.createElement('canvas');
  let W = 0, H = 0, dpr = 1;
  const paint = (t) => {
    const r = container.getBoundingClientRect();
    dpr = Math.min(devicePixelRatio || 1, 2); W = Math.max(1, r.width); H = Math.max(1, r.height);
    const w = Math.round(W * dpr), h = Math.round(H * dpr);
    if (src.width !== w || src.height !== h) { src.width = w; src.height = h; }
    paintSource(src.getContext('2d'), W, H, dpr, o, t);
  };
  paint(null);

  let scene = null;
  try { scene = new GlassScene(canvas, { source: src, quality: o.quality, merge: 0 }); } catch { scene = null; }
  const fallback = !scene || !scene.supported;
  if (fallback) {
    scene?.destroy(); scene = null;
    container.classList.add('nx-embed--fallback');
    const drawFlat = () => { paint(null); flat.width = src.width; flat.height = src.height; flat.getContext('2d').drawImage(src, 0, 0); };
    drawFlat();
    const ro = new ResizeObserver(drawFlat); ro.observe(container);
    return { scene: null, supported: false, setQuality() {}, destroy() { ro.disconnect(); canvas.remove(); flat.remove(); card.remove(); lens.remove(); container.classList.remove('nx-embed', 'nx-embed--fallback'); } };
  }
  scene.add(card, { variant: 'regular', interactive: true });
  // a slight lift makes the lens its own layer: crossing the card it sits on top instead of fusing into it
  if (o.lens) scene.add(lens, { variant: 'clear', interactive: false, stretch: false, lift: 0.12 });

  // lens: follows the pointer with a critically damped glide; drifts on a slow figure-eight when idle
  const pos = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };
  let pointer = null, raf = 0, last = 0, visible = true, idleSince = 0;
  const place = () => { lens.style.translate = `${(pos.x - 38).toFixed(2)}px ${(pos.y - 38).toFixed(2)}px`; scene.requestFrame(); };
  const drift = (t) => ({ x: W * (0.5 + 0.34 * Math.sin(t * 0.00031)), y: H * (0.5 + 0.3 * Math.sin(t * 0.00062 + 0.7)) });
  { const d = drift(0); pos.x = pos.tx = d.x; pos.y = pos.ty = d.y; }
  const tick = (t) => {
    raf = 0;
    if (!visible) return;
    const dt = Math.min(0.05, last ? (t - last) / 1000 : 1 / 60); last = t;
    const animate = moving();
    if (!pointer && animate && t - idleSince > 1200) { const d = drift(t); pos.tx = d.x; pos.ty = d.y; }
    if (!animate) { pos.x = pos.tx; pos.y = pos.ty; pos.vx = pos.vy = 0; }
    else {
      const k = 170, c = 26;   // ~0.48 s, no overshoot
      pos.vx += (-k * (pos.x - pos.tx) - c * pos.vx) * dt; pos.vy += (-k * (pos.y - pos.ty) - c * pos.vy) * dt;
      pos.x += pos.vx * dt; pos.y += pos.vy * dt;
    }
    if (o.lens) place();
    if (animate && o.animateContent) { paint(t); scene.invalidate(); }
    const settled = Math.abs(pos.x - pos.tx) < 0.05 && Math.abs(pos.y - pos.ty) < 0.05 && Math.hypot(pos.vx, pos.vy) < 0.5;
    if (animate || !settled) raf = requestAnimationFrame(tick);
  };
  const wake = () => { if (!raf && visible) { last = 0; raf = requestAnimationFrame(tick); } };
  const onMove = (e) => {
    const r = container.getBoundingClientRect();
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    pos.tx = pointer.x; pos.ty = pointer.y; wake();
  };
  const onLeave = () => { pointer = null; idleSince = performance.now(); wake(); };
  container.addEventListener('pointermove', onMove);
  container.addEventListener('pointerdown', onMove);
  container.addEventListener('pointerleave', onLeave);
  container.addEventListener('pointercancel', onLeave);
  const ro = new ResizeObserver(() => { paint(moving() ? performance.now() : null); scene.invalidate(); if (!pointer) { const d = drift(performance.now()); pos.tx = d.x; pos.ty = d.y; } wake(); });
  ro.observe(container);
  const io = new IntersectionObserver((es) => { visible = es[es.length - 1].isIntersecting; if (visible) wake(); });
  io.observe(container);
  const onRm = () => { paint(moving() ? performance.now() : null); scene.invalidate(); wake(); };
  rm.addEventListener('change', onRm);
  if (o.lens) place();
  wake();

  return {
    scene, supported: true,
    setQuality(q) { scene.setQuality(q); },
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); rm.removeEventListener('change', onRm);
      container.removeEventListener('pointermove', onMove); container.removeEventListener('pointerdown', onMove);
      container.removeEventListener('pointerleave', onLeave); container.removeEventListener('pointercancel', onLeave);
      scene.destroy(); canvas.remove(); flat.remove(); card.remove(); lens.remove();
      container.classList.remove('nx-embed');
    },
  };
}
