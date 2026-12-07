// Nexus Design — <nx-symbol>: SF Symbols from the user's own local files, aligned to text like Apple's.
//
//   <nx-symbol name="magnifyingglass" weight="semibold" scale="medium" mode="monochrome" aria-label="Search">
//   import { defineSymbols } from './sf-symbol.js';
//   await defineSymbols({ svgDir: '/sf-symbols/', map: '/sf-symbols.json' });   // folders YOU serve
//
// Sources, in order (all local to the user's machine, never shipped in the skill):
//   1. `svgDir`: SF Symbols *template* SVGs named <symbol.name>.svg (exported from the SF Symbols app).
//      parseSymbolTemplate(): picks the Weight-Scale variant; weights between masters are interpolated
//      point by point when every path pair is compatible (all-or-nothing, else the nearest master);
//      interpolation is linear in CSS weight 100/400/900 — an APPROXIMATION of Apple's weight axis.
//      Layers are composited in layer-index order using the template's own <style>: fill, opacity and
//      `-sfsymbols-clear-behind` (erases what lies below, done with an SVG mask).
//      Geometry: point size 100 = 1em; baseline from the Baseline-<S|M|L> guide; layout width = the
//      advance between the margin guides (ink may overhang, as in Apple's renderer).
//      Plain SVGs are sanitised and inlined as monochrome.
//   2. `map`: name -> codepoint JSON (scripts/sf_symbols_match.py builds it from named SVG exports and
//      your installed SF Pro, without decrypting anything). Drawn with the SF Pro font: all nine
//      weights are exact; small/large are font-size multiples of the medium glyph (approximation).
//   3. Fallback: Framework7 Icons (MIT, iOS-like) or Lucide from tokens/icon-map.json. Never emoji.
// Apple's terms: SF Symbols are for Apple-platform UI mock-ups/apps; not for app icons, logos, trademarks.

// Symbol scales relative to medium, MEASURED in SF Pro (2026-12-04): glyph height of uniXXXXXX.small /
// .large over .medium; medians 0.792 / 1.277 over 8,640 symbols (re-verified independently by Codex).
export const SCALE = { small: 0.792, medium: 1.0, large: 1.277 };
export const WEIGHT = { ultralight: 100, thin: 200, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, heavy: 800, black: 900 };
// Hierarchical levels: Apple documents "one colour, different opacities" but not the values.
// APPROXIMATION used only when the template gives no opacity for the level.
const LEVEL_OPACITY = { primary: 1, secondary: 0.5, tertiary: 0.25 };
const SCALE_LETTER = { small: 'S', medium: 'M', large: 'L' };
const LETTER_SCALE = { S: 'small', M: 'medium', L: 'large' };
const MODES = new Set(['monochrome', 'hierarchical', 'multicolor']);
const SVGNS = 'http://www.w3.org/2000/svg';
const PREFIX = `nxs${Math.random().toString(36).slice(2, 8)}`;

let symbols = null;
let fallbackMap = null;
let sfAvailable = null;
const cache = new Map();   // url -> Promise<string|null>
let uid = 0;

function hasSF() {
  if (sfAvailable !== null) return sfAvailable;
  const ctx = document.createElement('canvas').getContext('2d');
  const w = (f) => { ctx.font = `40px ${f}`; return ctx.measureText('\u{100000}\u{100001}').width; };
  sfAvailable = w('"SF Pro", monospace') !== w('monospace');
  return sfAvailable;
}

// 404 is remembered; network errors are not (they may be transient)
function fetchText(url) {
  const key = String(url);
  if (!cache.has(key)) {
    const p = fetch(url).then((r) => (r.ok ? r.text() : (r.status === 404 ? null : Promise.reject(new Error(r.status)))))
      .catch(() => { cache.delete(key); return null; });
    cache.set(key, p);
  }
  return cache.get(key);
}

// ---------- path parsing / interpolation
const TOKEN = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/gi;
function tokenize(d) {
  const out = [];
  for (const m of d.matchAll(TOKEN)) out.push(m[1] ? m[1] : parseFloat(m[2]));
  return out;
}
const fmt = (v) => String(+v.toFixed(3));
function compatible(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if ((typeof a[i] === 'string') !== (typeof b[i] === 'string') || (typeof a[i] === 'string' && a[i] !== b[i])) return false;
  return true;
}
function lerpTokens(a, b, t) {
  return a.map((v, i) => (typeof v === 'string' ? v : fmt(v + (b[i] - v) * t))).join(' ');
}

function styleRules(doc) {
  const rules = {};
  const css = [...doc.querySelectorAll('style')].map((s) => s.textContent).join('\n');
  for (const m of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const decl = {};
    for (const part of m[2].split(';')) {
      const i = part.indexOf(':');
      if (i > 0) decl[part.slice(0, i).trim()] = part.slice(i + 1).trim();
    }
    for (const sel of m[1].split(',')) {
      const s = sel.trim();
      if (s.startsWith('.')) rules[s.slice(1).replace(/\\/g, '')] = { ...(rules[s.slice(1)] || {}), ...decl };   // merge repeats
    }
  }
  return rules;
}

function num(el, attr) {
  const v = el ? parseFloat(el.getAttribute(attr)) : NaN;
  return Number.isFinite(v) ? v : null;
}

function translateOf(g) {
  const m = /matrix\(\s*1\s+0\s+0\s+1\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\)/.exec(g.getAttribute('transform') || '');
  return m ? [parseFloat(m[1]), parseFloat(m[2])] : [0, 0];
}

/**
 * Parse an SF Symbols template SVG.
 * Returns { layers: [{clear, paint:[{d, fill, opacity}]}], advance, originShift, baselineShift, scaleFactor, source }
 * or null when the text is not a template.
 */
export function parseSymbolTemplate(text, { weight = 400, scale = 'medium', mode = 'monochrome' } = {}) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (doc.querySelector('parsererror')) return null;
  const groupsRoot = doc.getElementById('Symbols');
  if (!groupsRoot) return null;
  const variants = {};
  for (const g of groupsRoot.querySelectorAll(':scope > g[id]')) {
    const m = /^(\w+)-([SML])$/.exec(g.id);
    const w = m && WEIGHT[m[1].toLowerCase()];
    if (w) (variants[m[2]] ||= []).push({ w, g, name: m[1] });
  }
  const letters = Object.keys(variants);
  if (!letters.length) return null;
  const want = SCALE_LETTER[scale] || 'M';
  const letter = variants[want] ? want : (variants.M ? 'M' : letters.includes('S') ? 'S' : letters[0]);
  const masters = variants[letter].sort((x, y) => x.w - y.w);
  let lo = masters[0], hi = masters[masters.length - 1];
  for (const m of masters) { if (m.w <= weight) lo = m; }
  for (const m of [...masters].reverse()) { if (m.w >= weight) hi = m; }
  if (weight <= masters[0].w) hi = lo = masters[0];
  if (weight >= masters[masters.length - 1].w) hi = lo = masters[masters.length - 1];
  let t = hi.w === lo.w ? 0 : (weight - lo.w) / (hi.w - lo.w);

  // geometry of a master: advance and left sidebearing origin, baseline offset (template units)
  const baseline = num(doc.getElementById(`Baseline-${letter}`), 'y1');
  const geo = (m) => {
    const [tx, ty] = translateOf(m.g);
    const l = num(doc.getElementById(`left-margin-${m.name}-${letter}`), 'x1');
    const r = num(doc.getElementById(`right-margin-${m.name}-${letter}`), 'x1');
    return { advance: l !== null && r !== null ? r - l : null, origin: l !== null ? l - tx : null, base: baseline !== null ? ty - baseline : 0 };
  };

  const lp = [...lo.g.querySelectorAll('path')], hp = [...hi.g.querySelectorAll('path')];
  let interpolated = t > 0 && t < 1;
  let toks = null;
  if (interpolated) {
    toks = lp.map((p, i) => [tokenize(p.getAttribute('d') || ''), hp[i] ? tokenize(hp[i].getAttribute('d') || '') : null]);
    if (lp.length !== hp.length || !toks.every(([a, b]) => b && compatible(a, b))) {
      interpolated = false;                     // all-or-nothing: snap the whole symbol to the nearest master
      if (t >= 0.5) { lo = hi; } t = 0;
    }
  }
  const srcPaths = interpolated ? lp : [...lo.g.querySelectorAll('path')];
  const gLo = geo(lo), gHi = geo(hi);
  const mix = (a, b) => (a === null || b === null ? (a ?? b) : a + (b - a) * (interpolated ? t : 0));

  const rules = styleRules(doc);
  const layers = new Map();
  srcPaths.forEach((p, i) => {
    const cls = (p.getAttribute('class') || '').split(/\s+/);
    const layerCls = cls.find((c) => c.startsWith(`${mode}-`)) || cls.find((c) => c.startsWith('monochrome-'));
    const idx = layerCls ? parseInt(layerCls.split('-')[1], 10) : i;
    const rule = (layerCls && rules[layerCls]) || {};
    const role = layerCls && layerCls.includes(':') ? layerCls.split(':')[1] : null;
    const d = interpolated ? lerpTokens(toks[i][0], toks[i][1], t) : p.getAttribute('d');
    let opacity = rule.opacity !== undefined ? parseFloat(rule.opacity) : 1;
    if (mode === 'hierarchical' && rule.opacity === undefined && role in LEVEL_OPACITY) opacity = LEVEL_OPACITY[role];
    const fill = mode === 'multicolor' && role && role !== 'tintColor' && rule.fill ? rule.fill : 'currentColor';
    const L = layers.get(idx) || { idx, clear: false, paint: [] };
    L.clear ||= rule['-sfsymbols-clear-behind'] === 'true';
    L.paint.push({ d, fill, opacity: Number.isFinite(opacity) ? opacity : 1 });
    layers.set(idx, L);
  });
  return {
    layers: [...layers.values()].sort((a, b) => a.idx - b.idx),
    advance: mix(gLo.advance, gHi.advance),
    originShift: mix(gLo.origin, gHi.origin),
    baselineShift: mix(gLo.base, gHi.base),
    scaleFactor: (SCALE[scale] || 1) / SCALE[LETTER_SCALE[letter]],
    source: { lo: lo.g.id, hi: hi.g.id, t: +t.toFixed(3), interpolated },
  };
}

// a rendered, invisible measuring box: getBBox works even if the host is inside display:none
let measureRoot = null;
function measure(nodes) {
  if (!measureRoot || !measureRoot.isConnected) {
    measureRoot = document.createElementNS(SVGNS, 'svg');
    measureRoot.setAttribute('aria-hidden', 'true');
    Object.assign(measureRoot.style, { position: 'absolute', width: '0', height: '0', overflow: 'hidden', visibility: 'hidden', pointerEvents: 'none', left: '0', top: '0' });
    document.documentElement.append(measureRoot);
  }
  const g = document.createElementNS(SVGNS, 'g');
  for (const d of nodes) { const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', d); g.append(p); }
  measureRoot.append(g);
  const b = g.getBBox();
  g.remove();
  return { x: b.x, y: b.y, width: b.width, height: b.height };
}

// Build an inline <svg> sized in em: 100 template units = 1em; baseline on the text baseline.
export function buildSymbolSVG(parsed) {
  const all = parsed.layers.flatMap((L) => L.paint.filter((p) => p.opacity > 0 || L.clear).map((p) => p.d));
  const ink = measure(all);
  const pad = 2;
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.style.overflow = 'visible';
  const defs = document.createElementNS(SVGNS, 'defs');
  svg.append(defs);
  let stack = document.createElementNS(SVGNS, 'g');
  const id = `${PREFIX}-${uid++}`;
  let n = 0;
  for (const L of parsed.layers) {
    if (L.clear) {
      const mask = document.createElementNS(SVGNS, 'mask');
      mask.id = `${id}-m${n++}`;
      mask.setAttribute('maskUnits', 'userSpaceOnUse');
      const box = { x: ink.x - pad, y: ink.y - pad, width: ink.width + 2 * pad, height: ink.height + 2 * pad };
      for (const [k, v] of Object.entries(box)) mask.setAttribute(k, String(v));
      const bg = document.createElementNS(SVGNS, 'rect');
      for (const [k, v] of Object.entries(box)) bg.setAttribute(k, String(v));
      bg.setAttribute('fill', 'white');
      mask.append(bg);
      for (const p of L.paint) { const cut = document.createElementNS(SVGNS, 'path'); cut.setAttribute('d', p.d); cut.setAttribute('fill', 'black'); mask.append(cut); }
      defs.append(mask);
      const wrap = document.createElementNS(SVGNS, 'g');
      wrap.setAttribute('mask', `url(#${mask.id})`);
      wrap.append(stack);
      stack = document.createElementNS(SVGNS, 'g');
      stack.append(wrap);
    }
    for (const p of L.paint) {
      if (p.opacity <= 0) continue;
      const el = document.createElementNS(SVGNS, 'path');
      el.setAttribute('d', p.d);
      el.setAttribute('fill', p.fill);
      if (p.opacity < 1) el.setAttribute('fill-opacity', String(p.opacity));
      stack.append(el);
    }
  }
  svg.append(stack);
  // layout box: advance between the margin guides (ink may overhang); vertical: ink, relative to baseline
  const shift = parsed.baselineShift || 0;
  const x0 = parsed.advance !== null && parsed.originShift !== null ? parsed.originShift : ink.x;
  const w = parsed.advance !== null && parsed.originShift !== null ? parsed.advance : ink.width;
  const top = ink.y + shift, bottom = ink.y + ink.height + shift;
  const k = parsed.scaleFactor / 100;
  if (shift) stack.setAttribute('transform', `translate(0 ${shift})`);
  svg.setAttribute('viewBox', `${x0} ${top} ${w} ${bottom - top}`);
  svg.style.width = `${w * k}em`;
  svg.style.height = `${(bottom - top) * k}em`;
  svg.style.verticalAlign = `${-bottom * k}em`;
  svg.style.display = 'inline-block';
  return { svg, metrics: { advance: w, height: bottom - top, bottom } };
}

// strip anything active from a plain SVG before inlining it
function sanitizeSVG(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const svg = doc.documentElement;
  if (doc.querySelector('parsererror') || svg.localName !== 'svg' || svg.namespaceURI !== SVGNS) return null;
  svg.querySelectorAll('script, foreignObject, iframe, use[href^="http"], use[*|href^="http"]').forEach((n) => n.remove());
  for (const el of [svg, ...svg.querySelectorAll('*')]) {
    for (const a of [...el.attributes]) {
      const v = a.value.trim().toLowerCase();
      if (a.name.toLowerCase().startsWith('on') || ((a.localName === 'href') && (v.startsWith('javascript:') || v.startsWith('data:text/html')))) el.removeAttribute(a.name);
    }
  }
  return document.importNode(svg, true);
}

export async function defineSymbols({ svgDir = null, map = null, iconMap = new URL('../tokens/icon-map.json', import.meta.url), fallbackBase = new URL('../assets/icons/', import.meta.url) } = {}) {
  if (map) { try { symbols = (await (await fetch(map)).json()).symbols; } catch { symbols = null; } }
  try { fallbackMap = Object.fromEntries((await (await fetch(iconMap)).json()).icons.map((i) => [i.sf, i])); } catch { fallbackMap = {}; }
  const dir = svgDir ? new URL(svgDir, document.baseURI) : null;
  if (customElements.get('nx-symbol')) return;
  customElements.define('nx-symbol', class extends HTMLElement {
    static get observedAttributes() { return ['name', 'weight', 'scale', 'mode', 'aria-label']; }
    connectedCallback() { this.render(); }
    attributeChangedCallback(attr) {
      if (attr === 'aria-label') { this.syncA11y(); return; }
      if (this.isConnected) this.render();
    }
    syncA11y() {
      if (this.getAttribute('aria-label')) { this.setAttribute('role', 'img'); this.removeAttribute('aria-hidden'); }
      else { if (this.getAttribute('role') === 'img') this.removeAttribute('role'); this.setAttribute('aria-hidden', 'true'); }
    }
    commit(children, source, extra = {}) {
      this.replaceChildren(...children);
      this.dataset.source = source;
      if (extra.variant) this.dataset.variant = extra.variant; else delete this.dataset.variant;
      this.style.fontFamily = extra.font || '';
      this.style.fontWeight = extra.weight || '';
      this.style.fontSize = extra.size || '';
    }
    async render() {
      const ticket = (this._ticket = (this._ticket || 0) + 1);
      const name = this.getAttribute('name') || '';
      const weight = WEIGHT[this.getAttribute('weight') || 'regular'] || 400;
      const scale = SCALE[this.getAttribute('scale')] ? this.getAttribute('scale') : 'medium';
      const mode = MODES.has(this.getAttribute('mode')) ? this.getAttribute('mode') : 'monochrome';
      const k = SCALE[scale];
      this.syncA11y();
      this.style.display = 'inline-block';
      this.style.lineHeight = '1';
      if (dir && name && /^[a-z0-9.]+$/i.test(name)) {
        const text = await fetchText(new URL(`${name}.svg`, dir));
        if (ticket !== this._ticket) return;
        if (text) {
          const parsed = parseSymbolTemplate(text, { weight, scale, mode });
          if (parsed) {
            const { svg, metrics } = buildSymbolSVG(parsed);
            this.metrics = metrics;
            const s = parsed.source;
            this.commit([svg], 'sf-symbols-template', { variant: s.interpolated ? `${s.lo}~${s.hi}@${s.t}` : s.lo });
            return;
          }
          const svg = sanitizeSVG(text);
          if (svg) {
            svg.removeAttribute('width'); svg.removeAttribute('height');
            svg.setAttribute('aria-hidden', 'true');
            svg.style.height = `${k * 1.15}em`; svg.style.width = 'auto'; svg.style.verticalAlign = '-0.2em';
            svg.querySelectorAll('[fill]:not([fill="none"])').forEach((n) => n.setAttribute('fill', 'currentColor'));
            this.commit([svg], 'sf-symbols-svg');
            return;
          }
        }
      }
      const cp = symbols?.[name];
      if (cp && hasSF()) {
        this.commit([document.createTextNode(String.fromCodePoint(parseInt(cp.slice(2), 16)))], 'sf-symbols',
          { font: '"SF Pro", "SF Pro Text", -apple-system', weight: String(weight), size: `${k}em` });
        return;
      }
      // fallback: licensed glyph with similar construction (never an emoji)
      const fb = fallbackMap?.[name];
      const f7 = { magnifyingglass: 'search', 'chevron.right': 'chevron_right', 'chevron.left': 'chevron_left', 'mic.fill': 'mic_fill', wifi: 'wifi', airplane: 'airplane', 'bell.fill': 'bell_fill', 'gearshape.fill': 'gear_alt_fill', 'moon.fill': 'moon_fill', 'sun.max.fill': 'sun_max_fill' }[name];
      if (!fb && !f7) { this.commit([], 'missing'); return; }
      const text = await fetchText(new URL(f7 ? `f7/${f7}.svg` : `lucide/${fb.lucide}.svg`, fallbackBase));
      if (ticket !== this._ticket) return;
      const svg = text && sanitizeSVG(text);
      if (!svg) { this.commit([], 'missing'); return; }
      svg.setAttribute('width', `${k * 1.15}em`); svg.setAttribute('height', `${k * 1.15}em`);
      svg.setAttribute('aria-hidden', 'true');
      svg.style.verticalAlign = '-0.18em';
      svg.setAttribute('stroke-width', String(1.3 + (weight - 100) / 400));   // map SF weight to stroke
      this.commit([svg], f7 ? 'framework7' : 'lucide');
    }
  });
}
