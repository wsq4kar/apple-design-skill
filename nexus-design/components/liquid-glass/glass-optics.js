// Nexus Design — Liquid Glass optics v2 in plain JS. Mirrors shaders/liquid-glass.frag.glsl so CPU
// renderers (dom-glass.js SVG filter maps, tests, Canvas2D) produce the same geometry and light.
// Continuous-corner distance ported from Glass HQ (MIT, (c) 2026 Glass HQ). See glass-material.js.

import { sizeTuned } from './glass-material.js';
const HALF_PI = Math.PI / 2;
const SQUIRCLE = 0.8125;

function transition(s, psi) {
  const pa = HALF_PI - 0.7853982 * s;
  const span = HALF_PI + Math.atan(s) - pa;
  if (s < 1e-3 || psi <= pa) return [1, 0];
  const u = Math.min(Math.max((psi - pa) / span, 0), 1);
  const root = Math.sqrt(1 + s * s);
  const m1 = s * root * span;
  const s2 = s * s;
  const k1 = s2 * (-0.76417 + s * (0.00658 + s * (1.63745 - 0.77474 * s)));
  const k2 = s2 * (0.29963 + s * (-0.15395 + s * (0.60184 + 0.57503 * s)));
  const u2 = u * u, v = 1 - u;
  const hermite = (2 * u2 * u - 3 * u2 + 1) + (3 * u2 - 2 * u2 * u) * root + (u2 * u - u2) * m1;
  const dHermite = (6 * u2 - 6 * u) + (6 * u - 6 * u2) * root + (3 * u2 - 2 * u) * m1;
  const bump = u2 * v * v;
  const dBump = 2 * u * v * v - 2 * u2 * v;
  return [hermite + k1 * bump + k2 * bump * u, (dHermite + k1 * dBump + k2 * (dBump * u + bump)) / span];
}

/** Signed distance (< 0 inside) and outward unit normal of a continuous-corner rectangle. */
export function shapeDistance(rx, ry, hx, hy, rIn, bezel = 15) {
  const sx = rx < 0 ? -1 : 1, sy = ry < 0 ? -1 : 1;
  const r = Math.min(rIn, hx, hy);
  const sTop = r > 1e-3 ? Math.min(Math.max(hx / r - 1, 0), SQUIRCLE) : 0;
  const sSide = r > 1e-3 ? Math.min(Math.max(hy / r - 1, 0), SQUIRCLE) : 0;
  const qx = rx * sx - (hx - r), qy = ry * sy - (hy - r);
  const edge = Math.max(qx, qy) - r;
  const span = Math.hypot(qx, qy);
  const phi = Math.atan2(qy, qx);
  if (r > 1e-3 && span > 1e-4 && phi >= -Math.atan(sSide) && phi <= HALF_PI + Math.atan(sTop)) {
    const ux = qx / span, uy = qy / span;
    let sh = phi > 0.7853982 ? transition(sTop, phi) : transition(sSide, HALF_PI - phi);
    if (!(phi > 0.7853982)) sh = [sh[0], -sh[1]];
    const slope = sh[1] / sh[0];
    const stretch = Math.sqrt(1 + slope * slope);
    const curved = (span - r * sh[0]) / stretch;
    if (curved >= edge) return { d: curved, nx: (ux + slope * uy) / stretch * sx, ny: (uy - slope * ux) / stretch * sy };
    return qx > qy ? { d: edge, nx: sx, ny: 0 } : { d: edge, nx: 0, ny: sy };
  }
  if (Math.max(qx, qy) > 0) return qx > qy ? { d: edge, nx: sx, ny: 0 } : { d: edge, nx: 0, ny: sy };
  const m = Math.max(qx, qy), k = Math.max(bezel * 0.35, 1);
  let wx = Math.exp((qx - m) / k) * sx, wy = Math.exp((qy - m) / k) * sy;
  const l = Math.hypot(wx, wy); wx /= l; wy /= l;
  return { d: edge, nx: wx, ny: wy };
}

/**
 * Per-pixel optics for a w x h shape (CSS px), same formulas as the shader at rest (lift 0).
 * Returns typed arrays: offset (x, y) inward pull, rimness 0..1, and light terms (shade multiplier,
 * additive light) for the given light axis.
 */
export function opticsMaps(w, h, radius, material, { lightAxis = [0, -1], dark = false, lift = 0, px = 1 } = {}) {
  // px = device pixels per CSS px: maps are generated at device resolution, lengths stay in CSS px
  const W = Math.max(2, Math.round(w)), H = Math.max(2, Math.round(h));
  const hx = W / 2, hy = H / 2;
  const rad = Math.max(Math.min(radius, hx, hy), 1);
  const M = material, L = dark ? M.lighting.dark : M.lighting.light;
  const S = 2 * Math.min(hx, hy);
  const bezel = (sizeTuned(M, S / px).bezel) * px;   // size response (glass-material.js)
  const band = Math.min(Math.max(bezel, 1), rad);
  const zoom = 1 / (1 + 0.05 * lift) - 1;             // pressed lens magnifies the middle (as the shader)
  const sheenBand = (M.lighting.sheenBand ?? 6) * px, sheenExit = M.lighting.sheenExit ?? 0.5;
  const off = new Float32Array(W * H * 2), rim = new Float32Array(W * H);
  const shade = new Float32Array(W * H), add = new Float32Array(W * H);
  const [lx, ly] = lightAxis;
  let peakPull = 1e-3;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const relx = x + 0.5 - hx, rely = y + 0.5 - hy;
      const f = shapeDistance(relx, rely, hx, hy, rad, M.rim.bezel * px);
      if (f.d >= 0.5 * px) { shade[i] = 1; continue; }
      const within = Math.max(-f.d, 0);
      const tb = Math.min(within / band, 1);
      const amp = Math.min(rad * M.rim.pull, 0.85 * band / M.rim.falloff);     // monotonic cap
      const pullBody = amp * Math.pow(1 - tb, M.rim.falloff);
      const lensBand = Math.max(0.18 * S, 1);
      const tl = Math.min(within / lensBand, 1);
      const lens = (1 - tl) * (1 - tl);
      const pull = Math.min(pullBody * (1 - lift) + Math.min(0.155 * S, 0.45 * lensBand) * lens * lift, 0.45 * S);
      off[i * 2] = -f.nx * pull + relx * zoom; off[i * 2 + 1] = -f.ny * pull + rely * zoom;
      peakPull = Math.max(peakPull, Math.abs(off[i * 2]), Math.abs(off[i * 2 + 1]));
      rim[i] = pull;
      // lighting (finish() in the shader)
      const facing = f.nx * lx + f.ny * ly;
      const entry = Math.pow(Math.max(facing, 0), 3), exit = Math.pow(Math.max(-facing, 0), 3);
      const flank = 1 - Math.abs(facing);
      const ss = (a, b, v) => { const t = Math.min(Math.max((v - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
      const bump = ss(0, 7 * px, within) * (1 - ss(7 * px, 18 * px, within));
      const flankBand = 1 - ss(5 * px, 17 * px, within);
      shade[i] = 1 - Math.min(L.shade * (Math.max(facing, 0) * bump + flank * flankBand), 1);
      const tilt = (1 - Math.min(within / (1.2 * px), 1)) * HALF_PI;
      const sxn = f.nx * Math.sin(tilt), syn = f.ny * Math.sin(tilt);
      const gleam = L.gleam * (Math.pow(Math.max(sxn * lx + syn * ly, 0), 3) + 0.6 * Math.pow(Math.max(-(sxn * lx + syn * ly), 0), 3));
      const carried = 1 - Math.min(within / sheenBand, 1);
      add[i] = Math.min(gleam + L.sheen * (entry + sheenExit * exit) * carried, 1);   // screen-blended by the renderer
    }
  }
  const ampPeak = Math.min(rad * M.rim.pull, 0.85 * band / M.rim.falloff) || 1;
  for (let i = 0; i < rim.length; i++) rim[i] = Math.min(rim[i] / ampPeak, 1);
  return { W, H, off, rim, shade, add, peakPull };
}
