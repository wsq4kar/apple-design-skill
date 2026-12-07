# Liquid Glass optics v3 (WebGL2) — lab report, 2026-12-05 (calibrated on a native iOS 27 twin)

Scope: the WebGL2 engine only (`nexus-design/shaders/liquid-glass.frag.glsl`,
`components/liquid-glass/{nexus-glass.js,glass-material.js}`). DOM, Unity HLSL and Android AGSL still run
optics v2 and were not changed. Nothing here is an Apple algorithm; Apple publishes the behaviour of
Liquid Glass, not its renderer.

## Why v2 read as frosted plastic (analysis)

| Symptom | Cause in v2 |
|---|---|
| weak edge refraction | displacement `A(1-t)^2.5`, hard-capped at ~0.34 of the bezel; strongest stretch exactly on the silhouette |
| sharp ghost at the rim | a sharp and a blurred copy of the backdrop were mixed at the same point |
| uniform highlight | constant additive gleam/sheen, independent of what is behind the glass |
| over-blurred middle | frost sigma 8-12 px on every control |
| diagonal fold on panels (found in v3 testing) | the inside distance field creases along the diagonals |

Evidence from the native iOS 27 capture (SwiftUI column of sdegenaar/liquid_glass_widgets
`ios27_parity_dark.webp`): the top rim light of a small button is flat along the straight edge (99) and
rolls off at the corners; along a long tab bar it varies 57-100 **with the content under it**. So the rim
light is largely content-driven, not a constant. Kyant0's capture of Apple's private glass filter
(`inputInnerRefractionAmount`, `inputInnerRefractionHeight`) shows an edge band of strong lensing that can
even fold at extreme settings.

## Model v3

- **Surface:** convex bezel `h(x) = 1 - (1 - x)^3`, width 16-24 CSS px by size, height `tau = 1.2` bezels,
  floating `gap = 0.5` bezels above the content. 3D normal from the profile slope.
- **Refraction:** Snell (ior 1.5) at the top surface; displacement = (gap + local height) x tan(deviation).
  Result: a thin compressed sliver at the silhouette, then a magnified band, then the flat middle —
  the look of a lens edge. Approximation: the in-glass ray slope is used across the air gap too.
- **Fold guard:** one amplitude scale per material keeps `d(sample)/d(position) >= 0.12` for every lift
  state (checked numerically: minimum 0.149, also at ior 2 / gap 1.5 / power 1.5).
- **Frost:** one image with continuously varying blur, tied to local thickness (0.3 x sigma on the rim,
  6-10 px in the middle). No sharp/blurred double image.
- **Light:** Schlick Fresnel (f0 = 0) on the outer 3 px, mixing the content just beyond the edge, lit from
  the light axis, plus a weaker glow on the far rim. Content-driven, so it varies along long edges.
- **Corners:** smooth-min interior distance, continuous at every branch join.
- **Pressed lens:** the bezel widens to a dome over the whole control (0.5 S), no dispersion.
- **Dispersion:** clear glass only, 0.03 of the shift, capped at 0.5 CSS px.

Tried and rejected (measured): Blinn-Phong point light (highlight lands mid-bezel as a line inside the
glass); less milky thin rim (`rimFace` 0.35: dark rim darkens, profile error 7.4 -> 12.6); physical
f0 = 0.04 (lifts the whole dark body by ~8 luma, not in the native capture); dispersion on the pressed dome
(fringes every line).

## Measurements (`docs/glass-lab/after/metrics.json`, same frozen frame for both engines)

Native profile, Regular capsule over #1C1C1E (luma 0-255):

| | interior | top rim | bottom rim | outside flank | mean error |
|---|---|---|---|---|---|
| native iOS 27 | 58 | 99 | 85 | 19 | — |
| v2 | 61.6 | 106.1 | 76.1 | 27.1 | 6.9 |
| **v3** | 61.6 | **99.1** | **84.1** | 27.1 | **3.2** |

Local contrast of fine content in the middle of the Search capsule (lines / text): v2 0.7 / 0.8,
v3 1.3 / 1.3 — less over-blurred. Large panels unchanged (0.3 / 0.4).

Frame cost (SwiftShader CPU, `perf.json`): v3 = 1.05 x v2. Texture lookups per regular-glass pixel went
from 13 to 7 (Fresnel lookup only on the outer 3 px, clear-glass dimming only on clear glass); the extra
cost is arithmetic (Snell). Not measured on a GPU or on Quest 3.

Pixel test: the shader matches the JS Snell model exactly at DPR 1 and 2 (`tests/test_browser.mjs`).

Independent review (Codex, before the last round of fixes): WebGL optics v2 6.3/10, v3 6.8/10. Its five
defects (fold guard, branch seam, hidden lens in the lab, wide rim halo, v2 materials crashing) are fixed
in commit 8aec988; it has not re-scored since.


## Round 2: calibration on a native iOS 27 twin scene

`lab.html?scene=native` rebuilds the SwiftUI column of the native capture (same pt geometry): a Regular
capsule button, two slider thumbs over a 7 pt track, a tab bar over list text with a selection lens, in dark
and light. `metrics.py` compares 20 column-profile numbers (outline above, top rim, body, bottom rim, outline
below for the capsule and the thumb, both appearances) with values sampled from the capture.

What the capture showed, and what changed (all values are presets fitted to it, not Apple parameters):

| Native observation | Change |
|---|---|
| list text behind the tab bar stays readable (stroke analysis: ~1.4 pt blur) | regular frost 2-3.5 px (was 6-10) |
| slider track straight inside a 36 pt thumb, bulging ~30 % only within ~3 pt of its ends | bezel = 0.16 x shorter side, profile power 4, gap 1.5 (bulge +28 %) |
| tab bar over #000 = 31, capsule over #1C1C1E = 58 | dark face: lift 0.125, gain 0.97 |
| clear thumb: card 28 -> 46, white stays white, blue track stays saturated | clear glass = screen lift 0.08, built up with thickness |
| outline on the silhouette darkens content under it (track -35 % dark) | outline also applied to the outermost inside pixel, side-weighted |
| clear thumbs light both rims equally (75 / 76); capsule bottom weaker (84 vs 99) | per-variant rim light and far-rim glow; narrow (cos^3) lobes, 2 px band |
| a selection lens sits on top of the tab bar, rainbow only on its rim | lifted shapes win the union; dispersion on the lifted rim only |
| no dimming on thumbs over a white card | clear dimming only for photo-like busy content |

Result: profile error over the 20 numbers **v2 9.1 -> v3 3.7**. Dark capsule: native 26/99/58/84/25,
v3 26/98/59/85/25. Dark thumb: native 21/75/46/76/17, v3 26/75/46/75/25. One cell is left unfitted on purpose:
the light thumb's upper body is darker (238) than its lower half (254) in the capture, and no physical
model here explains that asymmetry; v3 renders it 255.

## Blind A/B test (Codex, images only, no file access)

Four pairs per round (thumb and capsule, dark and light), native capture vs v3 at the same scale, random
sides; the key stayed with the experimenter.

| Round | Native identified | Reviewer's material match |
|---|---|---|
| 1 (first calibration) | 4 / 4, 80-99 % confident | 6.8 / 10 |
| 2 | 4 / 4, 82-97 % | 7.4 / 10 |
| 3 | 2 / 4 — both capsules: v3 taken for native | 7.0 / 10 |
| 4 (final) | **0 / 4 — v3 taken for native in every pair**, 73-94 % confident | 7.3 / 10 |

**How to read this — it is not proof of parity.**

- Getting 0 of 4 is not the same as guessing at chance (2 of 4). The reviewer saw consistent differences and
  attributed them the wrong way round (for example it took our narrower rim highlight for Apple's).
- The capsule pairs were confounded: the native button reads "Regular Glass", ours "Search" with an icon,
  so those two pairs were not blind to content.
- In the thumb pairs the difference is visible by eye: the native track flares more sharply at the rim and the
  light thumb has a grey upper body and a contact shadow that ours does not reproduce.
- The similarity score is the more useful number and stayed roughly flat: 6.8, 7.4, 7.0, 7.3 / 10.
- n = 4, one AI reviewer, still images, small controls at rest, parameters fitted to this same capture.
  Motion, morphing, large panels, light-mode content under a bar and real devices are not covered.

The native crops are not committed (Apple screenshots stay out of this repo); `native_side_by_side.py`
rebuilds the comparison from the public capture.


## Round 3: fair blind test and column fitting

The first blind rounds were not fair (the native button read "Regular Glass", ours "Search" with an icon).
From here the twin uses the same label, every round has 8 pairs (two independent shuffles of the four
comparisons), the answer keys never sit in the reviewer's folder, and Codex sees only the images.

Changes in this round, all checked against rim column profiles at the capture's own scale
(`column_fit.py`, 1.425 px/pt): a sharp 1.3 px rim peak plus a soft 7 px tail (native 99 -> 70 -> 63 -> 62);
clear glass lit through both rims with a darker upper-middle band (observed on the native thumbs, not
explained); light-mode outline kept outside the silhouette; a thin mirrored sliver allowed at the very rim
(Apple's private filter folds at high amounts, Kyant0 capture); an elevation-scaled contact shadow for floating
controls (slider thumbs). Column RMS over the four controls: 8.2 -> 5.5.

| Fair round | Native identified | Confidence | Reviewer's similarity |
|---|---|---|---|
| 1 | 8 / 8 | 75-90 % | 8 / 10 |
| 2 | 0 / 8 (consistently inverted) | 60-75 % | 8 / 10 |
| 3 | 8 / 8 | 55-65 % | 8 / 10 |
| 4 | 8 / 8 | 55-75 % (capsules 55-60 %) | 9 / 10 |
| 5 | 8 / 8 | 60-78 % | 8 / 10 |

**Verdict: close, not identical.** In side-by-side stills an attentive reviewer still finds small, consistent
differences and attributes them correctly, although it reports low confidence and says it cannot reliably tell
which side is Apple's. The capsules are the closest (55-60 % confidence); the slider thumbs remain the tell:
the native track bends a little more sharply at the rim and the native shadow below the thumb spreads further.
Same limits as before: one capture, small controls at rest, parameters fitted to that capture, no motion.

## Still open

- The light thumb's asymmetric body tint (see round 2); the thumbs' own contact shadow (a control property).
- Rim-light variation along a long edge is content-driven, but the lab's native scene has no content under
  the tab bar's rim, so the CV metric (0.015 vs 0.15) is not comparable there.
- Light mode: Regular glass is still milky over text by design of the light face; no native light-mode
  capture over content to tune it against.
- No photograph in the committed lab (no licensed photo available); drop one on `lab.html` to test.
- Port v3 to DOM / HLSL / AGSL; run on a real GPU and on Quest 3.

## Reproduce

```bash
cd nexus-design && npm install && cd ..
node docs/glass-lab/compare.mjs /tmp/glass-run
python3 docs/glass-lab/metrics.py /tmp/glass-run --compose /tmp/glass-run/cmp
node docs/glass-lab/perf.mjs
```
Interactive: `nexus-design/examples/glass-bench/lab.html?engine=v3&scene=mix` (sliders; `engine=v2` for the
frozen baseline).
