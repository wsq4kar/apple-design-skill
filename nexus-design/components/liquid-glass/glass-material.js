// Nexus Design — Liquid Glass material presets (optics v2). Single source of truth for every
// renderer: WebGL (nexus-glass.js), DOM/SVG (dom-glass.js), and the values mirrored into
// tokens/nexus.tokens.json -> glassOptics for Unity/HLSL, Android/AGSL, Qt.
//
// Provenance: numbers come from open-source renderers read at source level
// (research/OPTICAL-RESEARCH.md); none of them is an Apple parameter.
//   rim: Glass HQ material.ts RIM = { bezel: 15, pull: 1/3, falloff: 2.5, dispersion: 0.22 }
//   face: Glass HQ material.ts light { lift 151/255, gain .4, curve 0, sat .9 } dark { 40/255, .85, .34, 1.2 }
//   frost sigma 10 css px (regular), clear 0 at rest
//   lens on press: 0.10 S band, 0.155 S pull, magnify 1.05, fringes 0.03 S (Glass HQ lens)
//   reflection gate: liquid-dom (18 px outward lookup)
//   lighting: 1.2 px bevel gleam, 6 px sheen, 0.85 px outer hairline (Glass HQ)

export const GLASS = {
  rim: { bezel: 15, pull: 1 / 3, falloff: 2.5, dispersion: 0.06 },
  // regular frost: sigma 8..10 CSS px (Glass HQ default 10); text under Apple's resting Search capsule is
  // not legible in the iOS 27 guide screenshot. The rim keeps a sharp share so the bend still reads.
  // sharpRim: clear glass keeps sharpRim * rimness of the unblurred backdrop at the rim. Regular keeps
  // less and only near the silhouette (regularRim), so the frosted face is not cut by a sharp duplicate
  // (Codex audit round 3: "edge reads as a cutout with a sharp duplicate").
  frost: { regularSigmaPerSize: 0.12, regularSigmaMin: 8.0, regularSigmaMax: 10, clearSigma: 0.25, sharpMiddle: 0.0, sharpRim: 0.6,
    regularRim: { amount: 0.35, from: 0.15, to: 0.8 } },
  // size response (preset, from the Codex round-3 audit; Apple: larger surfaces respond differently,
  // values are ours): k = smoothstep(from, to, shorter side in CSS px)
  // sigma floor stays 8: text under Apple's resting 52 px Search capsule is not legible (measured)
  size: { from: 44, to: 160, bezel: [10, 18], sigma: [8, 12], shadowSigma: [2, 5] },
  // content adaptation of Regular (Apple: tint, dynamic range and light/dark appearance adapt to what is
  // behind). Thresholds on backdrop luma with hysteresis; tau = smoothing time constant (s). Preset values.
  adapt: { dark: 0.40, light: 0.60, tau: 0.1, minContrast: 4.5 },
  face: {
    // light (Glass HQ material): content under a regular capsule is fully frosted and lifted. Measured on
    // Apple's iOS 27 guide screenshot: background #E8E4DF -> capsule interior #F4F2EF (+0.05 luma),
    // which this face reproduces (0.90 -> 0.95)
    light: { lift: 151 / 255, gain: 0.4, curve: 0.0, saturation: 0.9 },
    // dark: measured on a native iOS 27 capture (SwiftUI reference column of
    // sdegenaar/liquid_glass_widgets docs/assets/ios27_parity_dark.webp): glass over #000 -> luma 0.12-0.17,
    // over #1C1C1E (0.11) -> #363538 (0.21)  =>  lift 0.157, gain 0.55, curve 0. Saturation 0.6 is a preset:
    // native dark glass reads neutral grey; Glass HQ's 1.2 turned dark water into a bright blue slab.
    // refit 2026-12-05 on the same capture: tab bar over #000 -> 31, capsule over #1C1C1E -> 58  =>
    // lift 0.125, gain 0.97 (an additive lift, no contrast compression)
    dark: { lift: 0.125, gain: 0.97, curve: 0.0, saturation: 0.6 },
  },
  lighting: {
    // shade 0.045: measured ~5% darker band just inside the lit (top) edge of Apple's capsule
    // hairline: outer 1 px outline, full on the flanks, 0.35 at top/bottom. Measured on the same native
    // captures: flank -18 % (light, over white), -32 % (dark, over #1C1C1E)
    // shade: inner band along the side arcs (native thumb: track -13 % dark / -3 % light over ~5 pt);
    // the top band of the old v2 measurement is not in the cleaner parity capture
    light: { gleam: 0.55, sheen: 0.22, shade: 0.03, hairline: 0.45 },
    dark: { gleam: 0.32, sheen: 0.12, shade: 0.12, hairline: 0.32 },
    // sheen carried 4 CSS px inside the edge; the edge facing away from the light gets 0.25 of it
    sheenBand: 4, sheenExit: 0.25,
  },
  reflect: 0.55,
  reflectDark: 0.25,
  clearDim: 0.35,               // HIG Materials: dark dimming layer 35% under clear glass over bright media
  shadowRest: { y: 1, sigma: 3, alpha: 0.08 }, // contact shadow at rest (CSS px); grows with lift
  lightAxis: [0, -1],           // light from straight above (screen y down); specular follows pointer when interactive
  press: { duration: 0.35, bounce: 0.12 },
  // optics v3 (WebGL2 reference). A convex bezel h(x) = 1 - (1 - x)^power of width `bezel` and
  // height tau * bezel floats `gap * bezel` above the content; the view ray refracts through the bezel
  // (Snell, ior) and travels down the air gap + local glass height to the content plane. Amplitude is scaled once per material so the content map never folds.
  // Frost varies continuously: rimFrost * sigma at the silhouette -> sigma in the flat middle (one sample
  // set, no sharp/blurred double image). Light: Fresnel (Schlick) reflection of the content just outside
  // the edge lit from the light axis, a weaker glow at the far rim. (A Blinn-Phong point light was
  // tried and rejected: its highlight lands mid-bezel as a thin line inside the glass, not on the rim.)
  // All values are presets tuned on examples/glass-bench/lab.html; none is an Apple parameter.
  optics: {
    ior: 1.5, tau: 1.2, gap: 2.5, power: 4, minSlope: -0.7,   // < 0: a mirrored sliver at the very rim, as in Apple's private filter at high amounts (Kyant0 capture); -0.45 -> -0.7 fitted by eye to a native iOS 26 tab bar, where text at the bar edge shows mirrored
    // frost: native iOS 27 tab bar shows the list text behind it with ~1.4 pt of blur (stroke contrast
    // analysis on the reference capture), so the middle is frosted lightly; the face does the dimming
    // bezel = refraction band: a share of the shorter side (native iOS 27 slider thumb, 36 pt: the track is
    // straight inside and only bulges within ~4 pt of the ends)
    // bezelShare 0.17 -> 0.21: a wider bent band at the bar edge, fitted by eye to a native iOS 26 tab bar
    size: { from: 44, to: 160, bezelShare: 0.21, bezelMin: 3, bezelMax: 24, sigma: [2.0, 3.5] },
    // rimFace < 1 (less milk on the thin rim) was tested and rejected: on the native iOS 27 capture the
    // dark rim does not darken inside the silhouette (glass-lab metrics: profile error 7.4 -> 12.6)
    rimFrost: 0.3, rimFace: 1.0,      // frost / milky face at the silhouette, share of the thick middle
    // pressed / selected lens: a dome over the outer 0.3 S with a gentler slope and a flat, slightly magnified
    // middle (band 0.5 -> 0.3, magnify 1.03 -> 1.08: fitted by eye to a native iOS 26 tab-bar capture, where
    // the text inside the lens stays sharp and readable and only the rim bends)
    lift: { band: 0.3, tau: 0.9, magnify: 1.08 },
    // f0 = 0: a UI has no lit environment to reflect at normal incidence; with the physical 0.04 the whole
    // body lifts by ~8 luma on dark content, which the native capture does not show (interior = face only)
    // rim light weight: regular capsule +41 over its body, clear slider thumb +29 (native captures)
    // clear glass lights both rims almost equally (thumb top 75, bottom 76)
    fresnel: { f0: 0.0, env: 1.15, envClear: 1.0, sky: 1.0, glow: 0.7, glowClear: 1.4 },
    dispersion: 0.03,
    lensDispersion: { gain: 0.3, band: 7, cap: 3 },   // selected-tab lens: fitted by eye to a native iOS 26 capture (rainbow band ~10 px, split 2-3 px)
  },
  lab: [
    { label: 'IOR', path: ['optics', 'ior'], min: 1.0, max: 2.0, step: 0.01 },
    { label: 'thickness', path: ['optics', 'tau'], min: 0, max: 1.5, step: 0.01 },
    { label: 'lens fringe', path: ['optics', 'lensDispersion', 'gain'], min: 0, max: 0.6, step: 0.01 },
    { label: 'lens fringe band', path: ['optics', 'lensDispersion', 'band'], min: 2, max: 24, step: 0.5 },
    { label: 'rim frost', path: ['optics', 'rimFrost'], min: 0, max: 1, step: 0.01 },
    { label: 'rim face', path: ['optics', 'rimFace'], min: 0, max: 1, step: 0.01 },
    { label: 'fresnel env', path: ['optics', 'fresnel', 'env'], min: 0, max: 1.5, step: 0.01 },
    { label: 'sky', path: ['optics', 'fresnel', 'sky'], min: 0, max: 1, step: 0.01 },
    { label: 'far glow', path: ['optics', 'fresnel', 'glow'], min: 0, max: 1, step: 0.01 },
    { label: 'air gap', path: ['optics', 'gap'], min: 0, max: 1.5, step: 0.01 },
    { label: 'profile pow', path: ['optics', 'power'], min: 2, max: 5, step: 0.1 },
  ],
  solid: { light: [0.965, 0.965, 0.972], dark: [0.118, 0.118, 0.125] },
};

const ss = (a, b, v) => { const t = Math.min(Math.max((v - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

/** Size-dependent rim band, frost sigma and rest shadow sigma (all CSS px) for a shape whose shorter side is S. */
export function sizeTuned(M, S) {
  const z = M.size;
  if (!z) return { bezel: M.rim.bezel, sigma: Math.min(M.frost.regularSigmaMax, Math.max(M.frost.regularSigmaMin, M.frost.regularSigmaPerSize * S)), shadowSigma: M.shadowRest.sigma };
  const k = ss(z.from, z.to, S);
  const mix = ([a, b]) => a + (b - a) * k;
  return { bezel: mix(z.bezel), sigma: mix(z.sigma), shadowSigma: mix(z.shadowSigma) };
}

/** Sharp (unblurred) share of the backdrop at a given rimness for a variant, before lift. */
export function sharpShare(M, rimness, clear) {
  if (clear) return Math.min(Math.max(M.frost.sharpMiddle + M.frost.sharpRim * rimness, 0), 1);
  const r = M.frost.regularRim;
  if (!r) return Math.min(Math.max(M.frost.sharpMiddle + M.frost.sharpRim * rimness, 0), 1);
  return Math.min(Math.max(M.frost.sharpMiddle + r.amount * ss(r.from, r.to, rimness), 0), 1);
}

/** Luma after the face tone (same formula as the shaders), for contrast prediction. */
export function faceLuma(y, F) {
  return Math.min(Math.max(F.lift + y * (F.gain - F.curve * y), 0), 1);
}

/** Gaussian sigma (CSS px) -> mip LOD for a source sampled at `texelsPerCssPx`. */
export function sigmaToLod(sigmaCss, texelsPerCssPx) {
  if (sigmaCss <= 0.05) return 0;
  // a box-filtered mip level L averages 2^L texels, which matches a Gaussian of sigma ~ 0.4 * 2^L
  return Math.max(0, Math.log2((sigmaCss * texelsPerCssPx) / 0.4));
}

// ---- optics v3 helpers (mirrored by shaders/liquid-glass.frag.glsl) ------------------------------
/** Unscaled inward displacement / bezel at x = within / bezel (Snell through a 1-(1-x)^power bezel). */
export function bezelShift(x, tau, ior, gap = 0, power = 3) {
  if (x >= 1) return 0;
  const g = tau * power * Math.pow(1 - x, power - 1);                  // surface slope dz/dd
  const nz = 1 / Math.sqrt(1 + g * g), nxy = g * nz;                   // normal (outward xy, up z)
  const eta = 1 / ior;
  const k = 1 - eta * eta * (1 - nz * nz);
  if (k < 0) return 0;
  const f = eta * nz - Math.sqrt(k);                                   // R = eta*V + f*N, V = (0,0,-1)
  const rxy = f * nxy, rz = -eta + f * nz;                             // rxy < 0: inward
  return (gap + tau * (1 - Math.pow(1 - x, power))) * (-rxy / Math.max(-rz, 1e-3));
}

/** Amplitude scale that keeps the content map monotonic for every thickness between the rest and the
 *  lifted value: d(within / magnify + shift)/d within >= minSlope (magnify grows from 1.03 at rest, kept
 *  conservative, to the lifted magnify along with the thickness). */
export function bezelScale(tau, ior, minSlope = 0.12, gap = 0, power = 3, tauLift = tau, magnifyLift = GLASS.optics.lift.magnify ?? 1.03) {
  const pw = Math.max(power, 2);                     // power < 2 has an infinite slope at the plateau
  let scale = 1; const N = 400;
  for (let j = 0; j <= 8; j++) {
    const t = tau + (tauLift - tau) * (j / 8);
    let worst = 0;
    for (let i = 1; i <= N; i++) {
      const x0 = (i - 1) / N, x1 = i / N;
      worst = Math.max(worst, -(bezelShift(x1, t, ior, gap, pw) - bezelShift(x0, t, ior, gap, pw)) * N);
    }
    const room = 1 / Math.max(1.03, 1 + (magnifyLift - 1) * (j / 8)) - minSlope;
    if (worst > room) scale = Math.min(scale, room / worst);
  }
  return scale;
}

/** Size response for optics v3 (CSS px): bezel width and middle frost sigma. */
export function sizeTunedV3(M, S) {
  const z = (M.optics || GLASS.optics).size;
  const k = ss(z.from, z.to, S);
  const bezel = z.bezel ? z.bezel[0] + (z.bezel[1] - z.bezel[0]) * k : Math.min(Math.max(z.bezelShare * S, z.bezelMin), z.bezelMax);
  return { bezel, sigma: z.sigma[0] + (z.sigma[1] - z.sigma[0]) * k };
}
