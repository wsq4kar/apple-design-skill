# Liquid Glass optics — source-level research (2026-12-04)

Apple publishes the behaviour and API of Liquid Glass, not its renderer. This file records what open
implementations actually compute (read in their shader/renderer source by Codex, cross-checked by
Claude) and what Nexus optics v2 adopted. Labels: **source** = read in code; **measured** = sampled from
Apple iOS 27 User Guide screenshots; **preset** = our choice.

## Repositories read (HEAD at clone time)

| Repo | License | Backdrop source | Notes |
|---|---|---|---|
| Glass-HQ/liquid-glass | MIT | own DOM rasteriser → WebGL | continuous corners, rim pull, lifted lens, luma face, lighting rims, lift-tied shadow |
| AndrewPrifer/liquid-dom | MIT | HTML-in-canvas → WebGPU | convex height h = sqrt(1-(1-t)^4), slope blurred 6 px before Snell, luminance-gated rim reflection |
| 0kzh/glisse | MIT | SVG lens / WebGL | superellipse via nearest-point iterations, quarter-circle pull, spring stretch |
| iyinchao/liquid-glass-studio | MIT | image/video texture | Snell-like tangent offset, sharp/blur rim mixing, LCH glare |
| sdegenaar/liquid_glass_widgets | MIT | Flutter BackdropFilter | circular height + refract, IOR 1.2, offset capped at S/2 |
| naughtyduk/liquidGL | MIT | own DOM rasteriser | edge amplitude .01e + .08e^10 |
| samasante/liquid-glass | MIT | SVG backdrop / WebGL | spherical-cap dome |
| bilalgursen/liquid-glass | MIT | Canvas2D reconstruction | rounder bend field to avoid diagonal seams, sharp LOD towards rim |
| archisvaze/liquid-glass | MIT | Three.js image | squircle height + Snell |
| skydoves/Cloudy | Apache-2.0 | Compose layer | quarter-circle pull, cubic dispersion |
| Kyant0/AndroidLiquidGlass | Apache-2.0 | Compose GraphicsLayer | quarter-circle pull, AGSL lens |
| TheTechBot/liquid-glass-lab, shuding/liquid-glass, rdev/liquid-glass-react | MIT | WebGL / SVG | see research/REPOSITORIES.md |

## Why v1 read as "plastic with bevel & emboss" (audited by Codex)

1. A wide, smooth bevel instead of a bend concentrated at the silhouette.
2. A white overlay + saturation 1.6 (candy) instead of a luma-based milky face with saturation < 1.
3. Uniform frost: the rim was as blurry as the middle, so the bend never read.
4. A thick white rim and a constant drop shadow.
5. (v2 iteration) a rim pull large enough to FOLD the sampling map: strokes duplicated at the rim.

## Nexus optics v2 (shared by WebGL, DOM/SVG, HLSL, AGSL)

| Term | Formula / value | Provenance |
|---|---|---|
| Shape | continuous corners, squircle smoothing 0.8125 (polar Hermite transition) | source: Glass HQ (ported, MIT) |
| Rim pull at rest | `A (1 - t)^2.5`, `t = within / min(15, r)`, `A = min(r/3, 0.85 band / 2.5)` | source Glass HQ (r/3, 2.5, 15) + **monotonic cap** (ours, from Codex audit) |
| Lifted lens | `min(0.155 S, 0.45 band) (1 - t)^2` over `0.18 S`, magnify 1.05 | source Glass HQ lens (0.155 S) with finite-slope profile (ours) |
| Frost | sigma `clamp(0.12 S, 8, 10)` CSS px regular, 0.6 clear, fades to 0 when lifted | source (sigma 10) + measured (text under Apple's resting capsule is not legible) |
| Rim sharpness | clear: `0.6 * rimness`; regular: `0.35 * smoothstep(0.15, 0.8, rimness)` | source idea (Glass HQ / bilalgursen); regular curve from Codex round 3 (preset) |
| Face tone | `c + lift + l (gain - curve l) - l`, light (0.592, 0.4, 0, 0.9), dark (0.157, 0.85, 0.34, 1.2) | source Glass HQ; light verified: Apple capsule #E8E4DF → #F4F2EF (+0.05) |
| Lighting | 1.2 px two-sided specular bevel (`max(n·L,0)^3`), 4 px sheen (far side 0.25), flank shade 0.045 | source Glass HQ; shade **measured** (~5 % darker band under the lit edge of Apple's capsule) |
| Outer hairline | 0.85 px, stronger on the flanks | source Glass HQ |
| Shadow | rest: y 1, sigma 3, alpha 0.10 (contact); lifted: y 6f, sigma 9f·1.6, alpha 0.14 | source Glass HQ (lift-tied) + preset rest values |
| Rim reflection | mean of 6/12/18 px outward samples, gate `ss(.2,.85,Lr)(1-ss(.35,.85,Lt))`, 0.55 light / 0.25 dark | source liquid-dom |
| Dispersion | clear only, `0.06 · pull`, capped 0.5 CSS px with a soft fade; lens fringe `0.0015 S`, capped 0.2 CSS px | source idea (Glass HQ), reduced after audit |
| Size response | `k = smoothstep(44, 160, S)`: rim band 10→18, regular sigma 8→12, rest shadow sigma 2→5 (CSS px) | preset (Codex round 3); sigma floor 8 measured |
| Content adaptation | regular picks the light/dark face from the frosted backdrop luma (hysteresis 0.40/0.60, 100 ms); dark face compresses luma so a white label keeps 4.5:1 over the brightest patch; label colour follows (`data-glass-tone`) | behaviour: Apple WWDC25 *Meet Liquid Glass*; values preset; WebGL measures the backdrop, DOM takes theme/caller tone |
| Clear dim | up to 35 % only over bright AND busy content (footprint luminance × local contrast) | Apple HIG Materials (35 %) |

## Verification

- Pixel test (tests/test_browser.mjs): with a neutral material, the rim sample equals the model's
  prediction exactly in WebGL and DOM at DPR 1 and 2 (e.g. 1.5 px inside the edge: model 67, measured 67).
- Profile comparison with Apple's resting Search capsule (iOS 27 User Guide): top hairline → darker band
  → gradual brightening → bright bottom rim; ours follows the same profile (see examples/glass-bench).
- Codex audits: round 1 WebGL 6/10, DOM 4/10; round 2 7/10, 6/10; round 3 7/10, 6/10 with a ranked top-5 (all five applied, not re-scored yet); details in research/CODEX-COLLABORATION.md.

## Platform limits (honest)

- Web DOM refraction requires SVG filters in `backdrop-filter` (Chromium). Elsewhere the DOM engine
  falls back to an opaque material. WebGL refraction needs a drawable source (canvas, image, video) or a
  DOM rasteriser such as Glass HQ's.
- Apple platforms: use the system material (`glassEffect`), never these shaders.
- Quest: apps cannot sample passthrough, so no refraction of the real world is possible.
