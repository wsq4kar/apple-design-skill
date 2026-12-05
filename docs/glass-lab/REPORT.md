# Liquid Glass optics v3 (WebGL2) — lab report, 2026-12-05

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

Frame cost (SwiftShader CPU, `perf.json`): v3 = 1.06 x v2. Texture lookups per regular-glass pixel went
from 13 to 7 (Fresnel lookup only on the outer 3 px, clear-glass dimming only on clear glass); the extra
cost is arithmetic (Snell). Not measured on a GPU or on Quest 3.

Pixel test: the shader matches the JS Snell model exactly at DPR 1 and 2 (`tests/test_browser.mjs`).

Independent review (Codex, before the last round of fixes): WebGL optics v2 6.3/10, v3 6.8/10. Its five
defects (fold guard, branch seam, hidden lens in the lab, wide rim halo, v2 materials crashing) are fixed
in commit 8aec988; it has not re-scored since.

## Still open

- Dark body 61.6 vs 58 and the outer flank outline 27 vs 19 (outline code is still v2).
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
