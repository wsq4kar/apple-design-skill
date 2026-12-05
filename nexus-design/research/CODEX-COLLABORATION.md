# Claude ↔ Codex collaboration log (2026-12-04)

Codex CLI 0.170.0 was called through an MCP server (`codex_run` / `codex_result`) from Claude Code.
Every Codex result below is summarized from its actual output; nothing was written on its behalf.
Codex reported **no network access** in its sandbox (DNS failures for github.com and npm), so its
research work was limited to the local clones; network verification was done by Claude.
Codex **could view PNG images** and did so in every visual round.

## Division of work

| Phase | Claude | Codex |
|---|---|---|
| Research | Apple HIG/API extraction (DocC JSON), WWDC lists, Telegram/Electron/Meta/Unity docs, npm/GitHub license checks, skill-install docs | Source-level analysis of liquid-glass-lab, LiquidGlassUI, UnityRefractionURP (optics, defaults, defects, porting formulas); agentskills spec + validator; Axiom / apple-skills / apple-design-skills (API inventory, unverifiable claims); haze, AndroidLiquidGlass, liquid-glass-react, shuding/liquid-glass, window-vibrancy, tma.js (real API names, min API levels, gotchas) |
| Build | Skill architecture, tokens, scripts, shaders, components, examples, docs | — |
| Technical review | — | Review of shader, runtime, CSS, spring/token scripts |
| Visual review | Screenshot matrix capture, audits, fixes | Five rounds of scored review on the PNGs |

## Technical review findings (all fixed)

Context loss left `_raf` set → rendering frozen after restore · pointer/context listeners leaked on
`remove()`/`destroy()` · host resizes didn't update glass silhouettes · CSS specificity made the
no-WebGL fallback transparent · white on Blue #0088FF = 3.5:1 · rim hairline lit from the wrong side
(`dot(-g, light)`) · frosting LOD ignored source texel density · spring settle-time could return success
at the horizon for undamped springs · token build skipped IC dark under explicit `data-theme="dark"` ·
extractor accepted color rows with missing swatches · spring Euler substeps not sized for stability.
Codex also verified as correct: SDF, smooth-min, gradient, squircle slope, refract direction, Fresnel,
NPOT mip legality in WebGL2, Apple spring example values.

## Visual review rounds

| Round | Maps | Settings | Key defects found by Codex |
|---|---|---|---|
| 1 | 81.1 | 80.0 | Increase Contrast had no visible effect on WebGL glass; light panel too saturated; ferry shown as rail glyph; hit targets < 44; tab bar covering content; destructive menu text 3.39:1 |
| 2 | 82.2 | 84.4 | Light glass still tinted; shoreline slivers; fade too tall; many items "unverified" (focus, large text, keyboard) |
| 3 | 88.9 | **95.6 PASS** | Labels under controls; chip scroll cue; heavy rim/shadow; no 200%/forced-colors evidence for Maps; Cancel focus ring invisible. Adjudicated the dense-menu disagreement in favour of measured contrast |
| 4 | 87.8 (critical) | unchanged | **Critical: canvas map label 2.93:1** — invisible to the DOM audit; double outlines in forced colors; bright dark-mode specular |
| 5 | **92.2 PASS** | 95.6 PASS (unchanged) | Verified the fix by sampling pixels (café label 5.43:1); zero criticals; minor: badge glyph contrast, chip sliver at 320 px, broad light shadow |

Between rounds Claude also found and fixed defects Codex had not raised (chips colliding at 320 px —
which led to new `text-overflows-box` / `overlapping-targets` audit checks — missing list separators,
stale map repaint on panel resize, oversized empty state), and fixed audit false positives
(floating layers, CSS zoom, scroll-clipped text) while proving the stricter audit still catches the
original regressions.

## What the collaboration changed in the skill

- Workflow step 9 (independent review) is mandatory, not optional.
- Canvas/WebGL text must be palette-tested (`MapPaletteTests` pattern) — the DOM audit is blind to it.
- Interaction evidence (`tests/test_interaction.mjs`) is required to score focus/keyboard/reflow.

## Liquid Glass engine (optics v2)

| Step | Result |
|---|---|
| Source research | Codex read 13 open renderers at source level (formulas, defaults, licences) → research/OPTICAL-RESEARCH.md |
| Audit 1 | WebGL 6/10, DOM 4/10: folded rim (non-monotonic sampling), blur-after-displace in DOM, frost ring units, normal from the wrong `max()` branch, threshold variant switch, unwired `lift` |
| Fixes | monotonic rim cap, finite-slope lens, unit fixes, continuous variants, DOM blur-then-displace, percentage radii, lift wiring |
| Audit 2 | WebGL 7/10, DOM 6/10; remaining: lift dispersion, clear dim over uniform water, DOM map resolution |
| Fixes | lift fringe 0.004 S capped 0.5 px with soft fade; dim gated by footprint luminance AND local contrast; DOM maps supersampled at device pixels |
| Verification | pixel test: rim samples equal the model prediction exactly in WebGL and DOM (DPR 1/2) |

| Audit 3 | WebGL 7/10, DOM 6/10. Round-2 fixes verified in source. Top reasons it does not read as Apple: (1) face fixed to the page theme, no content adaptation; (2) regular rim reads as a cutout with a sharp duplicate; (3) pressed lens fringes read as a magnifier; (4) long fixed sheen on flat edges; (5) one optical profile for every size. Backend drift: Unity kept the wrong-branch normal and 0.85 rim share, AGSL had a hard inner normal switch |
| Fixes | all five applied (content-adaptive tone + dark-face range, regular rim curve, faint lens fringe + DOM centre zoom, 4 px / 0.25 sheen + 3-tap reflection, size response); HLSL normal branch, Unity/AGSL presets and AGSL inner normal aligned; tokens mirrored |
| Not done | DOM engine cannot measure the backdrop (browser limit) — follows theme or caller `tone`; Unity/Android not run on device |

## SF Symbols renderer (round 1)

Codex: 6/10 — raw innerHTML of fetched SVG, non-atomic weight interpolation (27 path pairs in 11 real
templates), getBBox under display:none, aria-label not observed, fallback race, layer order, mask ids,
advance vs ink. All fixed and covered by tests (synthetic template; no Apple artwork in the repo). Codex
independently re-measured the small/large scale medians on 8,640 glyphs: 0.791961 / 1.276961.

## Liquid Glass round 4 + device check (2026-12-04)

| Step | Result |
|---|---|
| Audit 4 | WebGL 7.5/10, DOM 6.5/10. Open: stale tone after a single move inside the stats window; dark range misses 4.5:1 on saturated backdrops (luma heuristic); foreground switches before the face finishes; CSS specificity of tone vs theme rules; anisotropic stats blur; tainted sources; three-way merge order; DOM fallback keeps old tone |
| Device check (user, iPhone Safari) | maps dark looked like a bright blue slab. A/B showed rounds 3-4 were not the cause; the dark face was. Measured on a native iOS 27 capture: dark face lift 0.157, gain 0.55, curve 0; outline flank -18 % light / -32 % dark. Saturation 0.6 preset (was Glass HQ 1.2) |
| Fixed now | dark face + hairlines (measured), tone CSS specificity, stale-tone wake-up |
| Still open | dark range on saturated colour (needs linear RGB contrast), foreground/face sync, stats kernel isotropy, tainted-source recovery, merge order |
