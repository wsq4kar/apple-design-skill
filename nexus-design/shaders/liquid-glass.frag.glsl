#version 300 es
// Nexus Design — Liquid Glass optics v2, WebGL2 / GLSL ES 3.00.
//
// One pass: the backdrop texture plus up to MAX_SHAPES glass shapes (smooth-unioned). The model is
// a synthesis of open-source renderers studied at source level (see research/OPTICAL-RESEARCH.md):
//   * continuous (squircle) corners: polar Hermite transition from Glass HQ (MIT, (c) 2026 Glass HQ,
//     github.com/Glass-HQ/liquid-glass, render/shaders/glass.frag.glsl) — ported, attribution kept
//   * resting rim pull  r * pull * (1 - t)^falloff  inward along the edge normal (Glass HQ body)
//   * lifted lens pull  0.155 S * (1 - sqrt(t(2 - t)))  over a 0.10 S band (Glass HQ lens; same
//     quarter-circle curve in glisse, Kyant0/AndroidLiquidGlass, skydoves/Cloudy)
//   * frost that stays SHARPER at the rim so the bend reads; luma-based face tone (milky lift of
//     darks, gain, saturation < 1 on light glass) instead of a white overlay (Glass HQ material)
//   * a reflection of real backdrop colour at the rim, gated by luminance (AndrewPrifer/liquid-dom)
//   * thin two-sided specular on a 1.2 px bevel, 6 px inner sheen, 0.85 px outer dark hairline,
//     shadow tied to lift (Glass HQ)
// NOT Apple's renderer: Apple publishes no parameters. Every constant here is a measured/tuned preset.
// Status: experimental; compiled by glslang, rendered and pixel-tested in headless Chromium.

precision highp float;

#define MAX_SHAPES 8
// Quality profiles (nexus-glass.js) compile variants by prepending defines. The defaults ARE the full model
// (Ultra): 6 ring taps + a doubled centre tap for frost, 5-position lens dispersion.
#ifndef FROST_TAPS
#define FROST_TAPS 6
#endif
#ifndef LENS_TAPS
#define LENS_TAPS 5
#endif

uniform sampler2D u_backdrop;       // content layer, mipmapped
uniform vec2  u_resolution;         // canvas size (device px)
uniform vec4  u_backdropRect;       // where the backdrop image sits (device px)
uniform float u_dpr;
uniform int   u_count;
uniform vec4  u_shape[MAX_SHAPES];  // center.xy, half size.xy (device px)
uniform vec4  u_shapeB[MAX_SHAPES]; // corner radius (device px), variant (0 regular / 1 clear), lift 0..1, merge radius
uniform vec4  u_shapeD[MAX_SHAPES]; // dark-face luma range (1 = none), elevation (shadow scale), own light axis xy (0,0 = u_light)
uniform vec4  u_shapeE[MAX_SHAPES]; // touch point xy (device px), touch glow 0..1, lens flag (slider thumb / selected-tab lens)
uniform vec4  u_opt;                // optics v3: ior, bezel height tau, air gap (share of bezel), profile power
uniform vec4  u_opt2;               // rim frost share, lifted band (share of S), lifted tau, rim face share
uniform vec2  u_scale;              // fold guard amplitude (rest, lifted), from glass-material.js bezelScale()
uniform vec4  u_fres;               // Schlick F0, environment weight, lit-sky weight, far-rim glow
uniform vec2  u_fresClear;          // clear glass: environment weight, far-rim glow
uniform vec4  u_shapeC[MAX_SHAPES]; // tone (0 light face .. 1 dark face), rim band (device px), frost sigma (CSS px), rest shadow sigma (device px)
uniform float u_bezel;              // rim band at rest (device px), capped by the corner radius
uniform float u_pull;               // rim pull as a share of the corner radius
uniform float u_falloff;            // rim pull falloff power
uniform float u_dispersion;         // clear glass colour split, share of the pull
uniform vec4  u_lensDisp;           // lifted lens: dispersion gain (share of the pull), rim band (CSS px), split cap (CSS px), magnify
uniform vec2  u_frostLod;           // mip LOD: (regular maximum, clear)
uniform float u_texelsPerCss;       // backdrop texels per CSS px
uniform vec2  u_sharp;              // share of the sharp backdrop: (middle, extra at the rim) — clear glass
uniform vec3  u_sharpReg;           // regular rim: amount * smoothstep(from, to, rimness)
uniform vec4  u_faceL;              // light face, tone on luma: lift, gain, curve, saturation
uniform vec4  u_faceD;              // dark face
uniform vec4  u_tint;               // straight rgba
uniform vec2  u_light;              // light axis on screen (unit, y down)
uniform vec4  u_lightingL;          // gleam, sheen, shade, hairline (light face)
uniform vec4  u_lightingD;          // (dark face)
uniform vec2  u_sheen;              // sheen band (CSS px), weight of the edge facing away
uniform vec2  u_reflect;            // rim reflection strength (light face, dark face)
uniform float u_dim;                // dimming under clear glass (HIG: 35% over bright media)
uniform vec4  u_shadowRest;         // y, sigma, alpha, unused (device px)
uniform float u_reduceTransparency;
uniform float u_overlay;             // 1: transparent canvas over live DOM (only glass + its shadow are drawn)
uniform vec3  u_solid;
uniform float u_dark;
uniform float u_contrast;
uniform float u_reach;               // > 0: early-out enabled (0: off, the unbounded reference path)
uniform float u_reachS[MAX_SHAPES];  // per shape: device px beyond its box where its shadow / hairline can still reach

out vec4 outColor;

const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float HALF_PI = 1.5707963;
const float SQUIRCLE = 0.8125;

// ---- continuous corners (ported from Glass HQ, MIT) ----------------------------------------------
vec2 transition(float s, float psi) {
  float pa = HALF_PI - 0.7853982 * s;
  float span = HALF_PI + atan(s) - pa;
  if (s < 1e-3 || psi <= pa) return vec2(1.0, 0.0);
  float u = clamp((psi - pa) / span, 0.0, 1.0);
  float root = sqrt(1.0 + s * s);
  float m1 = s * root * span;
  float s2 = s * s;
  float k1 = s2 * (-0.76417 + s * (0.00658 + s * (1.63745 - 0.77474 * s)));
  float k2 = s2 * (0.29963 + s * (-0.15395 + s * (0.60184 + 0.57503 * s)));
  float u2 = u * u;
  float v = 1.0 - u;
  float hermite = (2.0 * u2 * u - 3.0 * u2 + 1.0) + (3.0 * u2 - 2.0 * u2 * u) * root + (u2 * u - u2) * m1;
  float dHermite = (6.0 * u2 - 6.0 * u) + (6.0 * u - 6.0 * u2) * root + (3.0 * u2 - 2.0 * u) * m1;
  float bump = u2 * v * v;
  float dBump = 2.0 * u * v * v - 2.0 * u2 * v;
  return vec2(hermite + k1 * bump + k2 * bump * u, (dHermite + k1 * dBump + k2 * (dBump * u + bump)) / span);
}

// signed distance (device px, < 0 inside) and outward normal of a continuous-corner rectangle
float shapeDistance(vec2 rel, vec2 h, float rIn, out vec2 normal) {
  vec2 side = vec2(rel.x < 0.0 ? -1.0 : 1.0, rel.y < 0.0 ? -1.0 : 1.0);
  float r = min(rIn, min(h.x, h.y));
  float sTop = r > 1e-3 ? clamp(h.x / r - 1.0, 0.0, SQUIRCLE) : 0.0;
  float sSide = r > 1e-3 ? clamp(h.y / r - 1.0, 0.0, SQUIRCLE) : 0.0;
  vec2 q = rel * side - (h - r);
  float edge = max(q.x, q.y) - r;
  float span = length(q);
  float phi = atan(q.y, q.x);
  if (r > 1e-3 && span > 1e-4 && phi >= -atan(sSide) && phi <= HALF_PI + atan(sTop)) {
    vec2 u = q / span;
    vec2 sh = phi > 0.7853982 ? transition(sTop, phi) : transition(sSide, HALF_PI - phi) * vec2(1.0, -1.0);
    float slope = sh.y / sh.x;
    float stretch = sqrt(1.0 + slope * slope);
    float curved = (span - r * sh.x) / stretch;
    if (curved >= edge) { normal = (u - slope * vec2(-u.y, u.x)) / stretch * side; return curved; }
    normal = (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * side;   // the flat edge wins: use its normal
    return edge;
  }
  if (max(q.x, q.y) > 0.0) {
    normal = (q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0)) * side;
    return edge;
  }
  // inside the straight part: the box distance creases along the diagonals, and a crease in the
  // distance becomes a visible fold in the refraction. Round it with a polynomial smooth-min whose
  // width grows from 0 at the silhouette (exact there) to the bezel width deeper inside.
  float u = r - q.x, v = r - q.y;                       // distance to the two nearest edges (>= r - 0)
  float m = min(u, v);
  // width -> 0 at the silhouette AND at the inner-rectangle boundary, where this branch meets the flat
  // and corner branches: the distance stays continuous across every join
  float k = max(u_bezel, 1.0) * smoothstep(0.0, max(u_bezel, 1.0), min(m, -max(q.x, q.y)));
  float hk = k > 1e-3 ? max(k - abs(u - v), 0.0) / k : 0.0;
  float within = m - hk * hk * k * 0.25;
  float wx = k > 1e-3 ? clamp(0.5 + 0.5 * (v - u) / k, 0.0, 1.0) : (u < v ? 1.0 : 0.0);
  normal = normalize(vec2(wx, 1.0 - wx) * side);
  return -within;
}

struct Field { float d; vec2 n; vec2 c; vec2 h; float r; float variant; float lift; vec4 opt; float range; float elev; vec2 light; vec3 touch; float lens; };

// light axis of the shape being shaded: each control keeps its own, so hovering one never relights the others
vec2 g_light;

Field field(vec2 p) {
  Field a; a.d = 1e6; a.n = vec2(0.0, -1.0); a.c = vec2(0.0); a.h = vec2(1.0); a.r = 1.0; a.variant = 0.0; a.lift = 0.0; a.opt = vec4(0.0, 1.0, 0.0, 1.0); a.range = 1.0; a.elev = 1.0; a.light = vec2(0.0); a.touch = vec3(-1e4, -1e4, 0.0); a.lens = 0.0;
  for (int i = 0; i < MAX_SHAPES; i++) {
    if (i >= u_count) break;
    vec4 s = u_shape[i]; vec4 b = u_shapeB[i]; vec4 o = u_shapeC[i]; float rg = u_shapeD[i].x; float ev = u_shapeD[i].y; vec2 la = u_shapeD[i].zw; vec3 tc = u_shapeE[i].xyz; float ln = u_shapeE[i].w;
    vec2 n;
    float d = shapeDistance(p - s.xy, s.zw, b.x, n);
    if (i == 0) { a.d = d; a.n = n; a.c = s.xy; a.h = s.zw; a.r = b.x; a.variant = b.y; a.lift = b.z; a.opt = o; a.range = rg; a.elev = ev; a.light = la; a.touch = tc; a.lens = ln; continue; }
    float k = b.w;
    float sh = k > 1e-3 ? clamp(0.5 + 0.5 * (d - a.d) / k, 0.0, 1.0) : (a.d <= d ? 1.0 : 0.0);
    // a lifted shape (selection lens) is a separate glass layer on top: inside it, it wins outright
    if (b.z > 0.01 && d < 0.0) sh = 0.0;
    a.d = mix(d, a.d, sh) - k * sh * (1.0 - sh);
    a.n = mix(n, a.n, sh); a.c = mix(s.xy, a.c, sh); a.h = mix(s.zw, a.h, sh);
    a.r = mix(b.x, a.r, sh); a.variant = mix(b.y, a.variant, sh); a.lift = mix(b.z, a.lift, sh); a.opt = mix(o, a.opt, sh); a.range = mix(rg, a.range, sh); a.elev = mix(ev, a.elev, sh);
    a.light = mix(la, a.light, sh); if (sh < 0.5) a.touch = tc; a.lens = mix(ln, a.lens, sh);
  }
  a.light = dot(a.light, a.light) > 0.25 ? normalize(a.light) : u_light;
  float l2 = dot(a.n, a.n);
  a.n = l2 > 1e-8 ? a.n * inversesqrt(l2) : vec2(0.0, -1.0);
  return a;
}

float fieldDistance(vec2 p) { return field(p).d; }

// ---- sampling ------------------------------------------------------------------------------------
vec2 uvOf(vec2 px) { return (px - u_backdropRect.xy) / u_backdropRect.zw; }
vec3 sharpAt(vec2 px) { return textureLod(u_backdrop, uvOf(px), 0.0).rgb; }
vec3 frostAt(vec2 px, float lod) {
  if (lod <= 0.05) return sharpAt(px);
  float r = exp2(lod) * 0.6 / max(u_texelsPerCss / u_dpr, 1e-3);   // texels -> device px
  vec3 acc = textureLod(u_backdrop, uvOf(px), lod).rgb * 2.0;
#if FROST_TAPS == 6
  for (int k = 0; k < 6; k++) {
    float a = float(k) * 1.0471976 + 0.5236;
    acc += textureLod(u_backdrop, uvOf(px + vec2(cos(a), sin(a)) * r), lod).rgb;
  }
  return acc / 8.0;
#else
  // reduced profiles: fewer ring taps, still centred on the refracted position and still mip-filtered
  for (int k = 0; k < FROST_TAPS; k++) {
    float a = float(k) * (6.2831853 / float(FROST_TAPS)) + 0.5236;
    acc += textureLod(u_backdrop, uvOf(px + vec2(cos(a), sin(a)) * r), lod).rgb;
  }
  return acc / float(FROST_TAPS + 2);
#endif
}

float gaussianEdge(float x) {
  float a = abs(x) * 0.70710678;
  float t = 1.0 + a * (0.278393 + a * (0.230389 + a * (0.000972 + a * 0.078108)));
  float e = 1.0 - 1.0 / (t * t * t * t);
  return 0.5 * (1.0 + sign(x) * e);
}

// tone on luma: milky lift of darks, gain, curve, saturation (identity = 0, 1, 0, 1)
vec3 face(vec3 c, vec4 F) {
  float l = dot(c, LUMA);
  vec3 toned = c + F.x + l * (F.y - F.z * l) - l;
  float tl = dot(toned, LUMA);
  return clamp(vec3(tl) + (toned - vec3(tl)) * F.w, 0.0, 1.0);
}

// ---- optics v3: Snell through a convex bezel h(x) = 1 - (1 - x)^pw floating gap * B above content -----
// returns inward displacement / bezel width (same function as glass-material.js bezelShift)
float bezelShift(float x, float tau, float gap, float pw, float ior) {
  if (x >= 1.0) return 0.0;
  float g = tau * pw * pow(1.0 - x, pw - 1.0);
  float nz = inversesqrt(1.0 + g * g), nxy = g * nz;
  float eta = 1.0 / ior;
  float k = 1.0 - eta * eta * (1.0 - nz * nz);
  float fr = eta * nz - sqrt(max(k, 0.0));
  float rxy = fr * nxy, rz = -eta + fr * nz;
  return (gap + tau * (1.0 - pow(1.0 - x, pw))) * (-rxy / max(-rz, 1e-3));
}

// thin specular rims on a 1.2 px bevel, sheen inside the lit and opposite edges, faint flank shade
vec3 finish(vec3 seen, vec2 n, float within, vec4 L) {
  float px = u_dpr;
  float facing = dot(n, g_light);
  float entry = pow(max(facing, 0.0), 3.0);
  float exit = pow(max(-facing, 0.0), 3.0);
  float flank = 1.0 - abs(facing);
  float bump = smoothstep(0.0, 7.0 * px, within) * (1.0 - smoothstep(7.0 * px, 18.0 * px, within));
  float flankBand = 1.0 - smoothstep(5.0 * px, 17.0 * px, within);
  seen *= 1.0 - clamp(L.z * (max(facing, 0.0) * bump + flank * flankBand), 0.0, 1.0);
  float tilt = (1.0 - clamp(within / (1.2 * px), 0.0, 1.0)) * HALF_PI;
  vec3 surface = vec3(n * sin(tilt), cos(tilt));
  float gleam = L.x * (pow(max(dot(surface, vec3(g_light, 0.0)), 0.0), 3.0)
                              + 0.6 * pow(max(dot(surface, vec3(-g_light, 0.0)), 0.0), 3.0));
  float carried = 1.0 - clamp(within / (u_sheen.x * px), 0.0, 1.0);
  float sheen = L.y * (entry + u_sheen.y * exit) * carried;
  seen += (1.0 - seen) * clamp(sheen + gleam, 0.0, 1.0);
  return seen;
}

// overlay mode: straight-alpha composite of the glass (coverage) over its own shadow (black, alpha = dark)
vec4 overlayOut(vec3 c, float cover, float dark) {
  float a = cover + (1.0 - cover) * dark;
  return vec4(a > 0.0 ? c * cover / a : vec3(0.0), a);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
  vec3 under = sharpAt(p);
  if (u_count == 0) { outColor = u_overlay > 0.5 ? vec4(0.0) : vec4(under, 1.0); return; }
  // beyond every shape's reach (box distance > u_reachS[i] for all i): nothing of the glass, its shadow or its
  // hairline lands here (nexus-glass.js sizes the reach so the shadow's Gaussian tail is below 1e-6), so skip
  // both field passes
  if (u_reach > 0.0) {
    bool far = true;
    for (int i = 0; i < MAX_SHAPES; i++) {
      if (i >= u_count) break;
      vec2 q = abs(p - u_shape[i].xy) - u_shape[i].zw;
      if (length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) <= u_reachS[i]) { far = false; break; }
    }
    if (far) { outColor = u_overlay > 0.5 ? vec4(0.0) : vec4(under, 1.0); return; }
  }

  Field f = field(p);
  g_light = f.light;
  float cover = clamp(0.5 - f.d / max(u_dpr, 1.0), 0.0, 1.0);
  float minHalf = max(min(f.h.x, f.h.y), 1.0);
  float S = 2.0 * minHalf;
  float lift = clamp(f.lift, 0.0, 1.0);
  float tone = clamp(f.opt.x, 0.0, 1.0);
  vec4 L = mix(u_lightingL, u_lightingD, tone);

  // ---- outside: shadow tied to lift + 0.85 px dark hairline on the flanks -----------------------
  float dark = 0.0;
  if (cover < 1.0) {
    float fit = clamp(S / (84.0 * u_dpr), 0.25, 1.5);
    float sigma = mix(f.opt.w * f.elev * f.elev, 9.0 * fit * u_dpr * 1.6, lift);   // a floating control casts a wider shadow
    float yoff = mix(u_shadowRest.x * f.elev, 6.0 * fit * u_dpr, lift);
    // elevation: a control that floats above its track (slider thumb) casts a deeper contact shadow
    float alpha = mix(u_shadowRest.z * f.elev, 0.14, lift);
    float castD = fieldDistance(p - vec2(0.0, yoff));
    dark = alpha * (1.0 - gaussianEdge(castD / max(sigma, 1.0)));
    float flank = 1.0 - abs(dot(f.n, vec2(0.0, -1.0)));
    float band = (1.0 - cover) * (1.0 - smoothstep(0.2 * u_dpr, 1.0 * u_dpr, f.d));   // a fine 1 px line
    // outline strongest on the side arcs (native light capsule: flank -47, top -16)
    dark = 1.0 - (1.0 - dark) * (1.0 - L.w * mix(0.25, 1.0, flank) * band);
  }
  vec3 outside = under * (1.0 - dark);
  if (cover <= 0.0) { outColor = u_overlay > 0.5 ? vec4(0.0, 0.0, 0.0, dark) : vec4(outside, 1.0); return; }

  if (u_reduceTransparency > 0.5) {
    vec3 solid = u_solid;
    float edge = 1.0 - smoothstep(0.0, 1.0 * u_dpr, -f.d);
    solid = mix(solid, u_dark > 0.5 ? solid + 0.12 : solid - 0.14, edge * 0.6);
    outColor = u_overlay > 0.5 ? overlayOut(solid, cover, dark) : vec4(mix(outside, solid, cover), 1.0);
    return;
  }

  // ---- refraction (optics v3) ------------------------------------------------------------------
  float within = max(-f.d, 0.0);
  float radius = max(min(f.r, minHalf), 1.0);
  float clearV = clamp(f.variant, 0.0, 1.0);
  // pressed: the bezel widens into a dome over the whole control (lens) with a gentler slope
  float B = mix(clamp(f.opt.y, 1.0, radius), max(u_opt2.y * S, 1.0), lift);
  float tau = mix(u_opt.y, u_opt2.z, lift);
  float pw = u_opt.w;
  float x = clamp(within / B, 0.0, 1.0);
  float g = tau * pw * pow(1.0 - x, pw - 1.0);
  vec3 N = normalize(vec3(f.n * g, 1.0));                       // surface normal (screen xy, z to viewer)
  float D = B * bezelShift(x, tau, u_opt.z, pw, u_opt.x) * mix(u_scale.x, u_scale.y, lift);
  float lensOn = smoothstep(0.0, 0.25, lift) * f.lens;     // only slider thumbs and the selected-tab lens get the lens look
  float magnify = 1.0 + 0.03 * lift + max(u_lensDisp.w - 1.03, 0.0) * lensOn;   // lifted lens: a flat, slightly magnified middle
  vec2 at = f.c + (p - f.c) / magnify - f.n * D;

  // one image, continuously varying frost: sharper at the silhouette, sigma in the flat middle
  // scattering grows with the local glass thickness (Beer-Lambert): the thin rim is clearer and less milky
  float thick = 1.0 - pow(1.0 - x, pw);
  // frost reaches the full sigma only past the bezel: the refraction band at the rim stays legible (native
  // iOS 26 tab bar: text bent at the bar edge stays sharp; fitted by eye)
  float sigma = f.opt.z * mix(u_opt2.x, 1.0, smoothstep(0.1, 0.7, x));
  float lodReg = sigma <= 0.05 ? 0.0 : clamp(log2(sigma * u_texelsPerCss / 0.4), 0.0, u_frostLod.x + 0.6);
  // a lifted lens is nearly clear: the text under the selected tab stays readable (native iOS 26 capture)
  float lod = mix(lodReg, u_frostLod.y, clearV) * (1.0 - 0.85 * lift) * (1.0 - 0.8 * lensOn);
  vec3 seen = frostAt(at, lod);
  // dispersion: clear glass, and the outer 3 px of a lifted lens (native tab selection shows a rainbow
  // rim; across the whole dome it fringed every line and was rejected), <= 0.75 CSS px
  // a lifted lens (the selected tab) disperses over a wide rim band, strongest where the pull is strongest
  // (native iOS tab selection: rainbow fringe ~10 px wide, 2-3 px split); clear glass keeps its own term
  float rimF = (1.0 - smoothstep(0.0, u_lensDisp.y * u_dpr, within)) * lensOn;
  float lensSplit = min(u_lensDisp.x * (D + 0.15 * S) * rimF, u_lensDisp.z * u_dpr);   // + a share of the size: a flat dome still fringes
  float split = min(u_dispersion * D * clearV, 0.75 * u_dpr);
  if (lensSplit > 0.05 * u_dpr) {
    // split along the normal tilted towards the radius from the centre: on the long top and bottom arcs the
    // split is then diagonal and colours vertical strokes too, not only horizontal ones
    vec2 rad = (p - f.c) / max(f.h, vec2(1.0));
    vec2 sp = normalize(f.n + 0.8 * rad * inversesqrt(max(dot(rad, rad), 1e-4))) * lensSplit;   // five taps: a smooth fringe
#if LENS_TAPS == 5
    vec3 c0 = frostAt(at - sp, lod), c1 = frostAt(at - 0.5 * sp, lod), c3 = frostAt(at + 0.5 * sp, lod), c4 = frostAt(at + sp, lod);
    seen = vec3(0.5 * (c0.r + c1.r), seen.g * 0.5 + 0.25 * (c1.g + c3.g), 0.5 * (c3.b + c4.b));
#else
    // reduced profiles: three positions (red, centre, blue) at the mid split; same direction and cap
    seen = vec3(frostAt(at - 0.75 * sp, lod).r, seen.g, frostAt(at + 0.75 * sp, lod).b);
#endif
  } else if (split > 0.05 * u_dpr) {
    vec2 sp = f.n * split;
    seen = vec3(frostAt(at - sp, lod).r, seen.g, frostAt(at + sp, lod).b);
  }

  // adaptive dim for clear glass over bright content (HIG: dark dimming layer up to 35%)
  float lodFoot = max(0.0, log2(S * (u_texelsPerCss / u_dpr) * 0.5));   // footprint of the shape
  // dim only bright AND busy content under clear glass (photos, video); uniform areas stay clear
  if (clearV > 0.0 && u_dim > 0.0) {                    // regular glass never dims: skip 5 lookups
    float bright = dot(textureLod(u_backdrop, uvOf(f.c), lodFoot).rgb, LUMA);
    float lodLocal = max(0.0, lodFoot - 2.0);
    vec2 hh = f.h * 0.5;
    float l1 = dot(textureLod(u_backdrop, uvOf(f.c + vec2(-hh.x, -hh.y)), lodLocal).rgb, LUMA);
    float l2 = dot(textureLod(u_backdrop, uvOf(f.c + vec2(hh.x, -hh.y)), lodLocal).rgb, LUMA);
    float l3 = dot(textureLod(u_backdrop, uvOf(f.c + vec2(-hh.x, hh.y)), lodLocal).rgb, LUMA);
    float l4 = dot(textureLod(u_backdrop, uvOf(f.c + vec2(hh.x, hh.y)), lodLocal).rgb, LUMA);
    float busy = max(max(abs(l1 - bright), abs(l2 - bright)), max(abs(l3 - bright), abs(l4 - bright)));
    // busy = photo-like; a slider track on a white card is not (native thumbs are not dimmed)
    float dim = clearV * u_dim * smoothstep(0.65, 0.9, bright) * smoothstep(0.18, 0.35, busy);
    seen *= 1.0 - dim;
  }

  vec4 F = mix(u_faceL, u_faceD, tone);
  // clear glass: a faint screen lift (native iOS 27 slider thumb: card #1C1C1E 28 -> 46, white stays white,
  // the blue track inside stays (14, 152, 251)); it builds up with thickness, the thin rim stays untinted
  vec3 clearFace = seen + (1.0 - seen) * (0.06 * thick);
  seen = mix(seen, mix(face(seen, F), clearFace, clearV), mix(u_opt2.w, 1.0, thick));
  // clear glass (fitted to the native slider thumbs, both appearances): light enters through both rims and
  // fades towards the middle, and the upper-middle of the body is darker (dark: rim 54 / middle 41 / below
  // the middle 51; light: 251 / 234 / 254). The darker band is observed, not explained.
  if (clearV > 0.0) {
    // the body band is fixed to the scene light (top), never to the pointer: along a capsule's length it
    // turned the whole body into a white-to-dark ramp; only the rim specular follows the finger
    float v = dot(p - f.c, u_light) / max(abs(dot(f.h, u_light)), 1.0);          // +1 top rim .. -1 bottom rim
    seen *= 1.0 - clearV * thick * mix(0.075, 0.10, tone) * exp(-pow((v - mix(0.55, 0.3, tone)) / mix(0.5, 0.28, tone), 2.0));
    float sheen = mix(0.25, 1.0, tone) * exp(-(1.0 - v) * 0.5 / 0.13) + mix(0.0, 1.6, tone) * exp(-(1.0 + v) * 0.5 / 0.3);
    seen += (1.0 - seen) * clearV * 0.06 * sheen;
  }
  seen *= mix(1.0, clamp(f.range, 0.0, 1.0), tone * (1.0 - clearV));   // dark face: keep the white label legible
  if (u_tint.a > 0.0) {
    float l = dot(seen, LUMA);
    seen = mix(seen, clamp(u_tint.rgb * (0.75 + 0.5 * l), 0.0, 1.0), u_tint.a);
  }

  // lifted lens: a dark contour ring just inside the silhouette, strongest on the top and bottom arcs
  // (fitted by eye to a native iOS 26 tab-bar capture; it reads as the thick rim seen edge-on)
  if (lensOn > 0.0) {
    float ring = smoothstep(1.0 * u_dpr, 2.5 * u_dpr, within) * (1.0 - smoothstep(4.0 * u_dpr, 8.0 * u_dpr, within));
    seen *= 1.0 - lensOn * ring * mix(0.1, 0.7, f.n.y * f.n.y);
  }

  // ---- light (optics v3) ------------------------------------------------------------------------
  float facing = dot(f.n, g_light);
  // the outline sits ON the silhouette: it darkens whatever lies under the outermost pixel (native thumb:
  // track -35 %, body -18 % in dark), strongest on the side arcs, before the rim light is added
  float inBand = 1.0 - smoothstep(0.0, 0.8 * u_dpr, within);
  // light mode keeps the line outside (native: 231 outside, 247-254 on the first inside pixel)
  seen *= 1.0 - clamp(L.w * 1.2 * mix(0.25, 1.0, 1.0 - abs(facing)) * inBand * mix(0.15, 1.0, tone), 0.0, 1.0);
  // inner shade along the side arcs only (native thumb: blue track -13 % over ~5 pt in dark)
  float flankBand = 1.0 - smoothstep(2.0 * u_dpr, 8.0 * u_dpr, within);
  seen *= 1.0 - clamp(L.z * (1.0 - abs(facing)) * flankBand, 0.0, 1.0);
  // Fresnel (Schlick): grazing rim reflects what lies just outside the silhouette, lit from g_light;
  // the rim facing away from the light carries a weaker glow (light leaving the far edge)
  float fresnel = u_fres.x + (1.0 - u_fres.x) * pow(1.0 - N.z, 5.0);
  // the reflection stays on the outer 2 px (measured: Apple's rim light is 1-2 pt wide)
  // a sharp 1.3 px peak, plus a soft tail into the face (native top rim: 99 -> 70 -> 63 -> 62 -> body 59)
  float reflK = clamp(fresnel * mix(u_fres.y, u_fresClear.x, clearV), 0.0, 1.0) * (1.0 - smoothstep(0.0, 1.3 * u_dpr, within))
              + 0.04 * (1.0 - smoothstep(0.0, 7.0 * u_dpr, within));
  if (within < 7.0 * u_dpr) {
    // the content just beyond the silhouette, blurred by a fixed 1.2 CSS px whatever the source density
    float lodEnv = max(0.0, log2(1.2 * u_texelsPerCss / 0.4));
    vec3 env = textureLod(u_backdrop, uvOf(p + f.n * (within + 3.0 * u_dpr)), lodEnv).rgb;
    // narrow lobes: the native glint fades around the rounded ends (blind test, pair 2)
    float sky = pow(max(facing, 0.0), 6.0) + mix(u_fres.w, u_fresClear.y, clearV) * pow(max(-facing, 0.0), 6.0);
    vec3 envLit = env + (1.0 - env) * clamp(u_fres.z * sky, 0.0, 1.0);
    seen = mix(seen, envLit, reflK);
  }
  // a thin light line along the whole silhouette, scaled by the gleam of the face (fitted by eye to native
  // iOS 26 captures: a bright glass pill over a photo and the tab bar both show a continuous rim light)
  seen += (1.0 - seen) * clamp(L.x * mix(0.6, 0.15, tone) * (1.0 - smoothstep(0.5 * u_dpr, 2.0 * u_dpr, within)), 0.0, 1.0);
  // interactive: light gathers under the finger of the control being touched (only that control)
  float pd = length(p - f.touch.xy) / (0.6 * S + 24.0 * u_dpr);
  seen += (1.0 - seen) * f.touch.z * 0.16 * exp(-pd * pd);

  // lifted lens: thin-film colour on the outer rim, patchy along the edge, strongest on the arcs, plus a
  // bright 1.5 px silhouette (fitted by eye to a native iOS 26 tab-bar capture; there the lens also refracts
  // the bar and its labels, which this single pass cannot see, so the colour is added here instead)
  if (lensOn > 0.0 && u_contrast < 0.5) {
    float ang = atan(p.y - f.c.y, (p.x - f.c.x) * f.h.y / max(f.h.x, 1.0));
    float film = smoothstep(0.0, 0.8 * u_dpr, within) * (1.0 - smoothstep(1.0 * u_dpr, u_lensDisp.y * u_dpr, within));
    float patchy = smoothstep(0.3, 0.95, 0.5 + 0.5 * sin(ang * 5.0 + 1.3) * cos(ang * 3.0 - 0.4));
    float hue = fract(ang * 0.477 + within / (u_lensDisp.y * u_dpr) * 0.6);
    vec3 rainbow = clamp(abs(fract(hue + vec3(0.0, 0.6667, 0.3333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    float arcs = mix(0.55, 1.0, f.n.x * f.n.x);
    seen = mix(seen, rainbow * mix(0.55, 0.9, dot(seen, LUMA) + 0.3), lensOn * film * patchy * arcs * 0.75);
    seen += (1.0 - seen) * lensOn * 0.35 * (1.0 - smoothstep(0.0, 1.5 * u_dpr, within));
  }

  if (u_contrast > 0.5) {
    float e = 1.0 - smoothstep(0.75 * u_dpr, 1.5 * u_dpr, within);
    seen = mix(seen, tone > 0.5 ? vec3(1.0) : vec3(0.0), e * 0.85);
  }
  outColor = u_overlay > 0.5 ? overlayOut(seen, cover, dark) : vec4(mix(outside, seen, cover), 1.0);
}
