# Liquid Glass — behaviour, optics, implementation

Apple publishes the *behaviour* and the *API* of Liquid Glass, not its renderer. Everything in the
"Optics" section is a physically motivated approximation used by this skill's shaders. Do not present
any number here as Apple's.

## 1. What Apple specifies (HIG Materials, Applying Liquid Glass to custom views)

- Liquid Glass is a **functional layer** for controls and navigation (tab bars, toolbars, sidebars,
  floating buttons) that floats above content. Content scrolls and peeks through underneath.
- **Not in the content layer.** Backgrounds, cards and lists use standard materials or solid colors.
  Exception: sliders and toggles take on glass while being touched.
- **Sparingly.** Limit custom glass to the most important functional elements; "limit the use of
  Liquid Glass effects onscreen at the same time" (performance and focus).
- **Variants.** `regular` blurs and adjusts luminosity for legibility (use for text-heavy components:
  alerts, sidebars, popovers). `clear` is highly translucent, for components over photos/video; add a
  **dark dimming layer at 35% opacity** behind clear glass when the media is bright.
- **Shape.** Default shape for `glassEffect` is a `Capsule`; use rounded rectangles for larger
  components. Nested shapes are concentric (`ConcentricRectangle`, `containerShape`).
- **Tint** suggests prominence (primary action); not decoration.
- **Interactive** glass reacts to touch/pointer (`Glass.interactive()`), more emphatic on touch than on
  trackpad (HIG Motion).
- **Grouping/morphing.** `GlassEffectContainer(spacing:)`: shapes closer than `spacing` blend; views
  morph with `glassEffectID` + `withAnimation`. `glassEffectUnion` merges shapes at rest.
  Transitions: `.matchedGeometry` (within spacing), `.materialize` (farther apart).
- **System settings** change it: Reduce Transparency, Increase Contrast, and a user-chosen preferred look
  for Liquid Glass in device settings (HIG Materials). Your custom glass must respond to the first two.

## 2. Decision table

| Situation | Use |
|---|---|
| Apple platform, iOS/macOS 26+ | Native API (`glassEffect`, `.glass` button styles, `UIGlassEffect`, `NSGlassEffectView`) |
| Apple platform, older OS | `Material` / `UIBlurEffect` / `NSVisualEffectView` — do not fake refraction |
| Web, glass over arbitrary DOM | CSS material (`.nx-glass`: backdrop blur + saturation + tint + rim) |
| Web, glass over media/map/canvas you control | `components/liquid-glass` WebGL2 (real refraction) |
| Web, Chromium-only refraction over DOM | SVG `feDisplacementMap` in `backdrop-filter` (see `platforms/web.md`), with fallback |
| Android 13+ | AndroidLiquidGlass / Backdrop (Kyant0, Apache-2.0) or Haze for blur |
| Unity URP | `shaders/unity/` + a pre-glass color capture; see `platforms/unity.md` |
| Quest 3 | Prefer opaque/translucent panels on compositor layers; glass only as small accents (`platforms/quest.md`) |

## 3. Optics model v2 (all renderers)

One model, four implementations: WebGL (`shaders/liquid-glass.frag.glsl` + `components/liquid-glass/nexus-glass.js`),
DOM/SVG (`components/liquid-glass/dom-glass.js`), Unity HLSL (`shaders/unity/`), Android AGSL (`shaders/android/`).
Parameters: `components/liquid-glass/glass-material.js` = `tokens/nexus.tokens.json → glassOptics`.
Full provenance table: `research/OPTICAL-RESEARCH.md`.

What makes it read as a lens (and what v1 got wrong):
1. **Bend concentrated at the silhouette**: `A (1 - t)^2.5` over a 15 pt band, `A = min(r/3, 0.85·band/2.5)`.
   The cap keeps `within + pull` monotonic — larger values FOLD the sampling map and duplicate strokes.
2. **Rim sharper than the middle**: frost sigma 8–10 pt in the middle, 60 % sharp backdrop at the rim.
3. **Luma face tone**, not a white overlay: `c + lift + l(gain − curve·l) − l`, saturation 0.9 on light glass.
   Verified against Apple's resting Search capsule (background #E8E4DF → glass #F4F2EF).
4. **Thin light**: 1.2 pt two-sided specular bevel, 6 pt sheen, ~5 % shade under the lit edge (measured), 0.85 pt
   outer hairline. Never a thick white border or inset box-shadow.
5. **Contact shadow at rest**, larger shadow only when lifted.
6. **Pressed = lens**: frost fades out, magnify 1.05, finite-slope `(1 − t)^2` bend over 0.18 S, faint fringes.
7. **Real reflection** of backdrop colour at the rim, gated by luminance (dimmer in dark mode).
8. **Continuous corners** (squircle 0.8125) in the optics, not just the CSS radius.

Verification: `examples/glass-bench/` (checkerboard, text, map, colour bars, moving objects; `?engine=dom`
for the DOM engine) and the pixel test that compares rim samples with the model's prediction.

Forbidden as "glass": `backdrop-filter: blur()` alone, inset box-shadows, white borders, decorative or conic
gradients, opaque panels. These are what the audit flags as fake glass.

## 4. Parameters

See `tokens/nexus.tokens.json → glassOptics` (platform-independent, in pt) and `research/OPTICAL-RESEARCH.md`.
None of them is an Apple value except the 35 % clear-glass dim (HIG Materials).

## 5. Accessibility of glass (mandatory)

- **Reduce Transparency** → replace glass with an opaque material (`--nx-glass-solid`, 97% opaque),
  keep the shape and a 1 px edge. WebGL path: `u_reduceTransparency`.
- **Increase Contrast** → add a visible 1 px border in label color; use Increased Contrast colors.
- Text on glass must meet 4.5:1 measured on **rendered pixels** (`visual_audit.mjs` does this).
  Over unpredictable media, use regular variant or dim layer.
- Reduce Motion → no wobble/stretch on press; keep a simple highlight.

## 6. Common failures (treat as defects)

- Opaque panel with a white border called "glass" (no backdrop visible).
- Glass on content cards, list rows or whole page backgrounds.
- Heavy blur (≥30 px) and no tint → grey fog; or no blur and no tint → unreadable.
- Rainbow edges (dispersion too high), neon rim colors, glow outside the shape.
- Glass over glass over glass (nested materials) — use one container, children are plain.
- Inner radius larger than the outer shape's radius minus inset.
- Glass shape not following the DOM element during animation (stale geometry).
- Over 6 glass surfaces in a view; animated glass on every scroll frame on low-end GPUs.

## 7. Existing implementations (studied, see research/REPOSITORIES.md)

| Repo | License | Technique | Use |
|---|---|---|---|
| TheTechBot/liquid-glass-lab | MIT | WebGL2 SDF + Snell + Schlick + dispersion; SVG displacement fallback; validation harness | Reference for web; our shader is an independent re-implementation informed by it |
| rdev/liquid-glass-react | MIT | React wrapper; SVG displacement + backdrop blur; Chromium-centric | Quick React prototypes, check Safari/Firefox fallback |
| shuding/liquid-glass | MIT | SVG displacement map demo | Small demos |
| Kyant0/AndroidLiquidGlass | Apache-2.0 | Compose backdrop + AGSL lens | Android 13+ |
| chrisbanes/haze | Apache-2.0 | Compose blur (RenderEffect) | Android blur/material |
| hiunlink/LiquidGlassUI | **no license** | Unity URP UI capture + SDF refraction | Read-only reference; do not copy |
| jiaozi158/UnityRefractionURP | MIT | Shader Graph mesh refraction | 3D glass objects in URP |
| al1h3n/apple-skills | **no license** | WGSL glass shaders, anatomy notes | Read-only reference |
