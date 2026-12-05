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

uniform sampler2D u_backdrop;       // content layer, mipmapped
uniform vec2  u_resolution;         // canvas size (device px)
uniform vec4  u_backdropRect;       // where the backdrop image sits (device px)
uniform float u_dpr;
uniform int   u_count;
uniform vec4  u_shape[MAX_SHAPES];  // center.xy, half size.xy (device px)
uniform vec4  u_shapeB[MAX_SHAPES]; // corner radius (device px), variant (0 regular / 1 clear), lift 0..1, merge radius
uniform vec4  u_shapeD[MAX_SHAPES]; // dark-face luma range (1 = none), unused
uniform vec4  u_shapeC[MAX_SHAPES]; // tone (0 light face .. 1 dark face), rim band (device px), frost sigma (CSS px), rest shadow sigma (device px)
uniform float u_bezel;              // rim band at rest (device px), capped by the corner radius
uniform float u_pull;               // rim pull as a share of the corner radius
uniform float u_falloff;            // rim pull falloff power
uniform float u_dispersion;         // clear glass colour split, share of the pull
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
uniform vec2  u_pointer;            // device px
uniform float u_reduceTransparency;
uniform vec3  u_solid;
uniform float u_dark;
uniform float u_contrast;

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
  } else {
    // lean towards every nearly-as-close edge so the bend turns smoothly (no diagonal seam)
    vec2 w = exp((q - max(q.x, q.y)) / max(u_bezel * 0.35, 1.0));
    normal = normalize(w * side);
  }
  return edge;
}

struct Field { float d; vec2 n; vec2 c; vec2 h; float r; float variant; float lift; vec4 opt; float range; };

Field field(vec2 p) {
  Field a; a.d = 1e6; a.n = vec2(0.0, -1.0); a.c = vec2(0.0); a.h = vec2(1.0); a.r = 1.0; a.variant = 0.0; a.lift = 0.0; a.opt = vec4(0.0, 1.0, 0.0, 1.0); a.range = 1.0;
  for (int i = 0; i < MAX_SHAPES; i++) {
    if (i >= u_count) break;
    vec4 s = u_shape[i]; vec4 b = u_shapeB[i]; vec4 o = u_shapeC[i]; float rg = u_shapeD[i].x;
    vec2 n;
    float d = shapeDistance(p - s.xy, s.zw, b.x, n);
    if (i == 0) { a.d = d; a.n = n; a.c = s.xy; a.h = s.zw; a.r = b.x; a.variant = b.y; a.lift = b.z; a.opt = o; a.range = rg; continue; }
    float k = b.w;
    float sh = k > 1e-3 ? clamp(0.5 + 0.5 * (d - a.d) / k, 0.0, 1.0) : (a.d <= d ? 1.0 : 0.0);
    a.d = mix(d, a.d, sh) - k * sh * (1.0 - sh);
    a.n = mix(n, a.n, sh); a.c = mix(s.xy, a.c, sh); a.h = mix(s.zw, a.h, sh);
    a.r = mix(b.x, a.r, sh); a.variant = mix(b.y, a.variant, sh); a.lift = mix(b.z, a.lift, sh); a.opt = mix(o, a.opt, sh); a.range = mix(rg, a.range, sh);
  }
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
  for (int k = 0; k < 6; k++) {
    float a = float(k) * 1.0471976 + 0.5236;
    acc += textureLod(u_backdrop, uvOf(px + vec2(cos(a), sin(a)) * r), lod).rgb;
  }
  return acc / 8.0;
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

// thin specular rims on a 1.2 px bevel, sheen inside the lit and opposite edges, faint flank shade
vec3 finish(vec3 seen, vec2 n, float within, vec4 L) {
  float px = u_dpr;
  float facing = dot(n, u_light);
  float entry = pow(max(facing, 0.0), 3.0);
  float exit = pow(max(-facing, 0.0), 3.0);
  float flank = 1.0 - abs(facing);
  float bump = smoothstep(0.0, 7.0 * px, within) * (1.0 - smoothstep(7.0 * px, 18.0 * px, within));
  float flankBand = 1.0 - smoothstep(5.0 * px, 17.0 * px, within);
  seen *= 1.0 - clamp(L.z * (max(facing, 0.0) * bump + flank * flankBand), 0.0, 1.0);
  float tilt = (1.0 - clamp(within / (1.2 * px), 0.0, 1.0)) * HALF_PI;
  vec3 surface = vec3(n * sin(tilt), cos(tilt));
  float gleam = L.x * (pow(max(dot(surface, vec3(u_light, 0.0)), 0.0), 3.0)
                              + 0.6 * pow(max(dot(surface, vec3(-u_light, 0.0)), 0.0), 3.0));
  float carried = 1.0 - clamp(within / (u_sheen.x * px), 0.0, 1.0);
  float sheen = L.y * (entry + u_sheen.y * exit) * carried;
  seen += (1.0 - seen) * clamp(sheen + gleam, 0.0, 1.0);
  return seen;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y);
  vec3 under = sharpAt(p);
  if (u_count == 0) { outColor = vec4(under, 1.0); return; }

  Field f = field(p);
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
    float sigma = mix(f.opt.w, 9.0 * fit * u_dpr * 1.6, lift);
    float yoff = mix(u_shadowRest.x, 6.0 * fit * u_dpr, lift);
    float alpha = mix(u_shadowRest.z, 0.14, lift);
    float castD = fieldDistance(p - vec2(0.0, yoff));
    dark = alpha * (1.0 - gaussianEdge(castD / max(sigma, 1.0)));
    float flank = 1.0 - abs(dot(f.n, vec2(0.0, -1.0)));
    float band = clamp(f.d / u_dpr + 0.5, 0.0, 1.0) * (1.0 - smoothstep(0.0, 0.85 * u_dpr, f.d));
    dark = 1.0 - (1.0 - dark) * (1.0 - L.w * mix(0.35, 1.0, flank) * band);
  }
  vec3 outside = under * (1.0 - dark);
  if (cover <= 0.0) { outColor = vec4(outside, 1.0); return; }

  if (u_reduceTransparency > 0.5) {
    vec3 solid = u_solid;
    float edge = 1.0 - smoothstep(0.0, 1.0 * u_dpr, -f.d);
    solid = mix(solid, u_dark > 0.5 ? solid + 0.12 : solid - 0.14, edge * 0.6);
    outColor = vec4(mix(outside, solid, cover), 1.0);
    return;
  }

  // ---- refraction --------------------------------------------------------------------------------
  float within = max(-f.d, 0.0);
  float radius = max(min(f.r, minHalf), 1.0);
  float band = clamp(f.opt.y, 1.0, radius);
  float tb = clamp(within / band, 0.0, 1.0);
  // amplitude capped so the sampling coordinate within + pull stays monotonic (no folded strokes):
  // max slope of A (1 - t)^f is A f / band  ->  A <= 0.85 band / f
  float ampBody = min(radius * u_pull, 0.85 * band / u_falloff);
  float pullBody = ampBody * pow(1.0 - tb, u_falloff);
  // lifted lens: quarter-circle look with a finite-slope profile (1 - t)^2 over 0.18 S, same cap
  float lensBand = max(0.18 * S, 1.0);
  float tl = clamp(within / lensBand, 0.0, 1.0);
  float lensCurve = (1.0 - tl) * (1.0 - tl);
  float pullLens = min(0.155 * S, 0.9 * lensBand / 2.0) * lensCurve;
  float pull = min(mix(pullBody, pullLens, lift), 0.45 * S);
  vec2 shift = -f.n * pull;
  float magnify = 1.0 + 0.05 * lift;
  vec2 at = f.c + (p - f.c) / magnify + shift;

  float clearV = clamp(f.variant, 0.0, 1.0);
  float peak = max(mix(ampBody, min(0.155 * S, 0.45 * lensBand), lift), 1e-3);
  float rimness = clamp(pull / peak, 0.0, 1.0);
  // per-channel separation, capped at 0.5 CSS px and faded in continuously (no sampling threshold)
  // lens fringe on press kept faint (0.0015 S, <= 0.2 CSS px): a pressed control must not read as a magnifier
  float split = min(clearV * u_dispersion * pullBody * (1.0 - tb), 0.5 * u_dpr) + min(0.0015 * S * lensCurve * lift, 0.2 * u_dpr);
  float sigmaReg = f.opt.z;
  float lodReg = min(u_frostLod.x, max(0.0, log2(sigmaReg * u_texelsPerCss / 0.4)));
  // a lifted (pressed) lens is clear inside: frost fades out, the sharp share goes to 1
  float lod = mix(lodReg, u_frostLod.y, clearV) * (1.0 - lift);
  float shareClear = clamp(u_sharp.x + u_sharp.y * rimness, 0.0, 1.0);
  float shareReg = clamp(u_sharp.x + u_sharpReg.x * smoothstep(u_sharpReg.y, u_sharpReg.z, rimness), 0.0, 1.0);
  float share = mix(mix(shareReg, shareClear, clearV), 1.0, lift);

  vec3 frost, sharp;
  frost = frostAt(at, lod);
  sharp = sharpAt(at);
  if (split > 0.01) {
    vec2 sp = f.n * split;
    float k = smoothstep(0.0, 0.3 * u_dpr, split);
    vec3 frostS = vec3(frostAt(at - sp, lod).r, frost.g, frostAt(at + sp, lod).b);
    vec3 sharpS = vec3(sharpAt(at - sp).r, sharp.g, sharpAt(at + sp).b);
    frost = mix(frost, frostS, k);
    sharp = mix(sharp, sharpS, k);
  }
  vec3 seen = mix(frost, sharp, share);

  // adaptive dim for clear glass over bright content (HIG: dark dimming layer up to 35%)
  float lodFoot = max(0.0, log2(S * (u_texelsPerCss / u_dpr) * 0.5));   // footprint of the shape
  // dim only bright AND busy content under clear glass (photos, video); uniform areas stay clear
  float bright = dot(textureLod(u_backdrop, uvOf(f.c), lodFoot).rgb, LUMA);
  float lodLocal = max(0.0, lodFoot - 2.0);
  vec2 hh = f.h * 0.5;
  float l1 = dot(textureLod(u_backdrop, uvOf(f.c + vec2(-hh.x, -hh.y)), lodLocal).rgb, LUMA);
  float l2 = dot(textureLod(u_backdrop, uvOf(f.c + vec2(hh.x, -hh.y)), lodLocal).rgb, LUMA);
  float l3 = dot(textureLod(u_backdrop, uvOf(f.c + vec2(-hh.x, hh.y)), lodLocal).rgb, LUMA);
  float l4 = dot(textureLod(u_backdrop, uvOf(f.c + vec2(hh.x, hh.y)), lodLocal).rgb, LUMA);
  float busy = max(max(abs(l1 - bright), abs(l2 - bright)), max(abs(l3 - bright), abs(l4 - bright)));
  float dim = clearV * u_dim * smoothstep(0.65, 0.9, bright) * smoothstep(0.06, 0.2, busy);
  seen *= 1.0 - dim;

  vec4 F = mix(u_faceL, u_faceD, tone);
  seen = mix(face(seen, F), mix(seen, face(seen, F), 0.25), clearV);
  seen *= mix(1.0, clamp(f.range, 0.0, 1.0), tone * (1.0 - clearV));   // dark face: keep the white label legible
  if (u_tint.a > 0.0) {
    float l = dot(seen, LUMA);
    seen = mix(seen, clamp(u_tint.rgb * (0.75 + 0.5 * l), 0.0, 1.0), u_tint.a);
  }

  // ---- reflection of real colour at the rim (luminance gated) ------------------------------------
  float rimBand = 1.0 - smoothstep(0.0, 2.0 * u_dpr, within);
  float reflectK = mix(u_reflect.x, u_reflect.y, tone);
  if (reflectK > 0.0 && rimBand > 0.0) {
    // what lies just outside the silhouette, gathered over a 6-18 px band
    vec3 refl = (frostAt(p + f.n * 6.0 * u_dpr, 1.0) + frostAt(p + f.n * 12.0 * u_dpr, 1.5) + frostAt(p + f.n * 18.0 * u_dpr, 1.5)) / 3.0;
    float lr = dot(refl, LUMA), lt = dot(seen, LUMA);
    float w = smoothstep(0.2, 0.85, lr) * (1.0 - smoothstep(0.35, 0.85, lt));
    seen = mix(seen, max(seen, refl), clamp(reflectK * w * rimBand, 0.0, 1.0));
  }

  // interactive: light gathers under a pressed finger
  float pd = length(p - u_pointer) / (60.0 * u_dpr);
  seen += (1.0 - seen) * lift * 0.10 * exp(-pd * pd);

  seen = finish(seen, f.n, within, L);

  if (u_contrast > 0.5) {
    float e = 1.0 - smoothstep(0.75 * u_dpr, 1.5 * u_dpr, within);
    seen = mix(seen, tone > 0.5 ? vec3(1.0) : vec3(0.0), e * 0.85);
  }
  outColor = vec4(mix(outside, seen, cover), 1.0);
}
