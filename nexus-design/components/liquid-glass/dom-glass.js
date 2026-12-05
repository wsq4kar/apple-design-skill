// Nexus Design — Liquid Glass for DOM elements (optics v2). Refracts the REAL page behind the element.
//
// The whole material is one SVG filter referenced from `backdrop-filter`, built from the same optics as
// shaders/liquid-glass.frag.glsl (glass-optics.js computes the maps):
//   1. feDisplacementMap   rim pull  r * pull * (1 - t)^falloff  along the continuous-corner normal
//   2. feGaussianBlur      frost, sigma 8-10 CSS px (regular) / 0.6 (clear)
//   3. rim mask mix        the rim keeps a sharp share of the bent backdrop so the bend reads
//   4. feColorMatrix       face tone on luma (lift, gain) + saturation — no white overlay
//   5. light maps          multiplicative shade inside the lit edge, screen-blended sheen and a
//                          1.2 px two-sided specular bevel, computed for the current light axis
// Outside the element: a contact shadow and the 0.5 px hairline (CSS box-shadow; these are shadows,
// not a glass imitation). There are no CSS gradients or inset shadows pretending to be glass.
//
// Engine support: SVG filters in backdrop-filter work in Chromium. Other engines get a solid-ish
// material without refraction (documented limitation, references/liquid-glass.md).
// Approximations vs the shader: dark face curve linearised (gain - curve/2); sheen uses screen blend.
// Content adaptation: the DOM engine cannot read the backdrop pixels (browsers do not expose them), so the
// face follows the theme or an explicit `tone: 'light' | 'dark'` from the caller (e.g. the map style).
// The WebGL engine measures the backdrop and adapts by itself.
// Status: EXPERIMENTAL. Not Apple's renderer.

import { GLASS, sizeTuned, sharpShare } from './glass-material.js';
import { opticsMaps } from './glass-optics.js';

const NS = 'http://www.w3.org/2000/svg';
let defs = null;
let uid = 0;

export function supportsRefraction() {
  try {
    const brands = navigator.userAgentData?.brands || [];
    return CSS.supports('backdrop-filter', 'url(#a)') && brands.some((b) => /Chromium|Chrome/.test(b.brand));
  } catch { return false; }
}

function ensureDefs() {
  if (defs?.isConnected) return defs;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
  defs = document.createElementNS(NS, 'defs');
  svg.appendChild(defs);
  document.body.appendChild(svg);
  return defs;
}

const el$ = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v)); return n; };

function toDataURL(W, H, fill) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); const img = ctx.createImageData(W, H);
  fill(img.data); ctx.putImageData(img, 0, 0);
  return c.toDataURL();
}

function faceMatrix(face, mixAmount) {
  // c' = c + lift + (gain_eff - 1) * l, l = 0.2126 R + 0.7152 G + 0.0722 B ; blended with identity
  const g = (face.gain - face.curve * 0.5) - 1;
  const Lr = 0.2126 * g, Lg = 0.7152 * g, Lb = 0.0722 * g;
  const m = mixAmount;
  const row = (i) => [i === 0 ? 1 + Lr * m : Lr * m, i === 1 ? 1 + Lg * m : Lg * m, i === 2 ? 1 + Lb * m : Lb * m, 0, face.lift * m];
  return [...row(0), ...row(1), ...row(2), 0, 0, 0, 1, 0].map((v) => +v.toFixed(5)).join(' ');
}

export function glass(el, opts = {}) {
  const M = opts.material || GLASS;
  const variant = opts.variant || 'regular';
  const id = `nx-dg-${++uid}`;
  const filter = el$('filter', { id, 'color-interpolation-filters': 'sRGB', filterUnits: 'userSpaceOnUse', x: 0, y: 0 });
  ensureDefs().appendChild(filter);
  el.dataset.nxGlass = variant;
  el.classList.add('nx-dom-glass');
  const refractOK = supportsRefraction();
  const mq = {
    rt: matchMedia('(prefers-reduced-transparency: reduce)'),
    fc: matchMedia('(forced-colors: active)'),
    rm: matchMedia('(prefers-reduced-motion: reduce)'),
    dark: matchMedia('(prefers-color-scheme: dark)'),
  };
  let lightAxis = M.lightAxis.slice();
  const isDark = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : mq.dark.matches; };

  let geom = null;
  const build = () => {
    // layout size, not the transformed box: a host that scales in (alert, menu) must get the full-size filter
    const r = { width: el.offsetWidth, height: el.offsetHeight };
    if (r.width < 4 || r.height < 4) return;
    const off = mq.rt.matches || mq.fc.matches || document.documentElement.dataset.reduceTransparency === 'true';
    el.classList.toggle('nx-dom-glass--fallback', !refractOK || off);
    if (!refractOK || off) { el.style.setProperty('--nx-dg-filter', 'none'); el.style.backdropFilter = ''; el.style.webkitBackdropFilter = ''; return; }
    const rawR = getComputedStyle(el).borderTopLeftRadius;
    const radius = Math.min(rawR.endsWith('%') ? Math.min(r.width, r.height) * parseFloat(rawR) / 100 : parseFloat(rawR) || 0, r.width / 2, r.height / 2);
    const tone = opts.tone === 'light' || opts.tone === 'dark' ? opts.tone : (isDark() ? 'dark' : 'light');
    const dark = tone === 'dark';
    el.dataset.glassTone = tone;
    const px = Math.min(Math.max(window.devicePixelRatio || 1, 1), 3);   // supersample maps at device resolution
    const lift = Math.max(0, Math.min(1, opts.lift || 0));
    const maps = opticsMaps(r.width * px, r.height * px, radius * px, M, { lightAxis, dark, lift, px });
    const { W, H } = maps;
    const scale = Math.max((maps.peakPull / px) * 2, 1);   // displacement scale is in CSS px (filter units)
    const dispURL = toDataURL(W, H, (d) => {
      for (let i = 0; i < W * H; i++) {
        d[i * 4] = Math.round(255 * (0.5 + maps.off[i * 2] / px / scale));
        d[i * 4 + 1] = Math.round(255 * (0.5 + maps.off[i * 2 + 1] / px / scale));
        d[i * 4 + 2] = 128; d[i * 4 + 3] = 255;
      }
    });
    const share = (v) => sharpShare(M, v, variant === 'clear') * (1 - lift) + lift;
    const lightURL = toDataURL(W, H, (d) => {
      for (let i = 0; i < W * H; i++) {
        d[i * 4] = Math.round(255 * maps.shade[i]);          // R: shade multiplier
        d[i * 4 + 1] = Math.round(255 * maps.add[i]);        // G: additive light (screen)
        d[i * 4 + 2] = Math.round(255 * share(maps.rim[i])); // B: sharp share
        d[i * 4 + 3] = 255;
      }
    });
    const S = Math.min(r.width, r.height);
    const sigma = (variant === 'clear' ? M.frost.clearSigma : sizeTuned(M, S).sigma) * (1 - lift);
    const face = dark ? M.face.dark : M.face.light;
    const Wc = r.width, Hc = r.height;   // filter region in CSS px; images are W x H device px
    filter.setAttribute('width', Wc); filter.setAttribute('height', Hc);
    filter.replaceChildren(
      el$('feImage', { href: dispURL, x: 0, y: 0, width: Wc, height: Hc, preserveAspectRatio: 'none', result: 'map' }),
      el$('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale: scale.toFixed(2), xChannelSelector: 'R', yChannelSelector: 'G', result: 'bent' }),
      // blur THEN displace (the WebGL renderer samples the blurred backdrop at the bent coordinate)
      el$('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: sigma.toFixed(2), edgeMode: 'duplicate', result: 'blurred' }),
      el$('feDisplacementMap', { in: 'blurred', in2: 'map', scale: scale.toFixed(2), xChannelSelector: 'R', yChannelSelector: 'G', result: 'frost' }),
      el$('feImage', { href: lightURL, x: 0, y: 0, width: Wc, height: Hc, preserveAspectRatio: 'none', result: 'lightmap' }),
      el$('feColorMatrix', { in: 'lightmap', type: 'matrix', values: '0 0 1 0 0  0 0 1 0 0  0 0 1 0 0  0 0 0 0 1', result: 'mask' }),
      el$('feComposite', { in: 'bent', in2: 'mask', operator: 'arithmetic', k1: 1, k2: 0, k3: 0, k4: 0, result: 'sharpPart' }),
      el$('feComposite', { in: 'frost', in2: 'mask', operator: 'arithmetic', k1: -1, k2: 1, k3: 0, k4: 0, result: 'frostPart' }),
      el$('feComposite', { in: 'sharpPart', in2: 'frostPart', operator: 'arithmetic', k1: 0, k2: 1, k3: 1, k4: 0, result: 'mixed' }),
      el$('feColorMatrix', { in: 'mixed', type: 'matrix', values: faceMatrix(face, variant === 'clear' ? 0.25 : 1), result: 'toned' }),
      el$('feColorMatrix', { in: 'toned', type: 'saturate', values: (variant === 'clear' ? 1 + (face.saturation - 1) * 0.25 : face.saturation).toFixed(3), result: 'faced' }),
      el$('feColorMatrix', { in: 'lightmap', type: 'matrix', values: '1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1', result: 'shade' }),
      el$('feComposite', { in: 'faced', in2: 'shade', operator: 'arithmetic', k1: 1, k2: 0, k3: 0, k4: 0, result: 'shaded' }),
      el$('feColorMatrix', { in: 'lightmap', type: 'matrix', values: '0 1 0 0 0  0 1 0 0 0  0 1 0 0 0  0 0 0 0 1', result: 'add' }),
      el$('feComposite', { in: 'shaded', in2: 'add', operator: 'arithmetic', k1: -1, k2: 1, k3: 1, k4: 0 }),
    );
    el.style.setProperty('--nx-dg-filter', `url(#${id})`);
    // the engine owns the material: set it inline so it works without nexus-components.css
    el.style.backdropFilter = `url(#${id})`;
    el.style.webkitBackdropFilter = `url(#${id})`;
    geom = { w: r.width, h: r.height, dark };
  };

  let raf = 0;
  const queue = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; build(); }); };
  const onPointer = (e) => {
    if (mq.rm.matches || opts.followPointer === false) return;
    const r = el.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    if (Math.hypot(dx, dy) > Math.max(r.width, r.height) * 1.2) return; // only near the element
    const l = Math.hypot(dx, dy) || 1;
    lightAxis = [dx / l, dy / l];
    queue();
  };
  const onLeave = () => { lightAxis = M.lightAxis.slice(); queue(); };
  const ro = new ResizeObserver(() => { if (!geom || Math.abs(geom.w - el.offsetWidth) > 0.5 || Math.abs(geom.h - el.offsetHeight) > 0.5) queue(); });
  ro.observe(el);
  addEventListener('pointermove', onPointer, { passive: true });
  el.addEventListener('pointerleave', onLeave);
  const themeObs = new MutationObserver(queue);
  themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-reduce-transparency'] });
  Object.values(mq).forEach((m) => m.addEventListener('change', queue));
  build();

  return {
    rebuild: build,
    destroy() {
      ro.disconnect(); themeObs.disconnect();
      removeEventListener('pointermove', onPointer);
      el.removeEventListener('pointerleave', onLeave);
      Object.values(mq).forEach((m) => m.removeEventListener('change', queue));
      cancelAnimationFrame(raf);
      filter.remove();
      el.style.backdropFilter = ''; el.style.webkitBackdropFilter = '';
      el.classList.remove('nx-dom-glass', 'nx-dom-glass--fallback');
      delete el.dataset.nxGlass; delete el.dataset.glassTone;
    },
  };
}
