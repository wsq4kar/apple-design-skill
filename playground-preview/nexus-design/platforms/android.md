# Android — Jetpack Compose (and Views)

Decide first: an Apple look on Android is appropriate for brand-consistent cross-platform products,
but system behaviours (back gesture, edge-to-edge, Material accessibility) must stay Android-native.

## Libraries (source-verified 2026-12-04)

| Library | License | Real API (from source) | Requirements |
|---|---|---|---|
| **Kyant0/AndroidLiquidGlass** ("backdrop") | Apache-2.0 | `rememberLayerBackdrop()`, `Modifier.layerBackdrop(backdrop)`, `Modifier.drawBackdrop(backdrop, shape, effects = { … })` with effects `blur(radius)`, `vibrancy()`, `lens(refractionHeight, refractionAmount, depthEffect = false, chromaticAberration = false)`; `highlight`, `shadow`, `innerShadow` params | blur/vibrancy need API 31 (RenderEffect); `lens` needs API 33 (RuntimeShader/AGSL). Below that the effect is skipped → provide a solid/tinted fallback |
| **chrisbanes/haze** | Apache-2.0 | `rememberHazeState()`, `Modifier.hazeSource(state)`, `Modifier.hazeEffect(...)` / `hazeBlur(input, style)`; `HazeMaterials.ultraThin…ultraThick` (24 dp blur, surface container color), `HazeBlurStyle` (blurRadius default 20 dp, noiseFactor 0.15, progressive, mask) | real blur API 31+; below 31 a scrim fallback (`fallbackColorEffect`) |

Pick AndroidLiquidGlass for refraction; Haze for robust blur materials. Pin versions; both evolve fast
(Haze renamed its API — `haze`/`hazeChild` no longer exist in current source).

## Example (AndroidLiquidGlass)

```kotlin
val backdrop = rememberLayerBackdrop()
Box {
    Content(Modifier.layerBackdrop(backdrop))           // what the glass sees
    Box(
        Modifier
            .align(Alignment.BottomCenter)
            .padding(16.dp)
            .height(56.dp).fillMaxWidth()
            .drawBackdrop(
                backdrop = backdrop,
                shape = { RoundedCornerShape(50) },
                effects = {
                    vibrancy()
                    blur(4.dp.toPx())
                    lens(refractionHeight = 16.dp.toPx(), refractionAmount = 24.dp.toPx())
                }
            )
    ) { SearchRow() }
}
```
(Parameter types follow the library source at commit e09a0cb; check the README of the version you pin.)

## Tokens in Compose

- Colors: map `tokens/nexus.tokens.json` roles to a `NexusColors` data class with light/dark/IC; read
  `isSystemInDarkTheme()`; for Increase Contrast use Android's "high contrast text" setting only as a hint
  and provide an in-app toggle.
- Type: Inter Variable bundled (`res/font`), sizes in **sp**: map iOS text styles 1:1 (17 sp body…).
- Icons: Material Symbols Rounded (Apache-2.0) via the variable font or vector drawables;
  `icon_lookup.py --platform android`.
- Springs: `spring(dampingRatio = 1f - bounce, stiffness = (2π/duration)²)` — e.g. responsive
  (0.35 s, 0.12) → `dampingRatio = 0.88f, stiffness = 322f`.
- Shapes: `RoundedCornerShape(percent = 50)` capsules; continuous corners via custom `Shape`
  (superellipse path) where large.
- Touch targets ≥ 48 dp (Android guidance) — larger than iOS 44 pt.

## AGSL shader

`shaders/android/liquid_glass.agsl` is a RuntimeShader port of the web shader for API 33+
(`RenderEffect.createRuntimeShaderEffect(shader, "content")`). Status: **untested** (no Android device
in this environment). Prefer AndroidLiquidGlass, which ships a maintained lens.

## Reference component

`components/compose/NexusGlassBar.kt` (status: **untested**).

## Capture

`adb exec-out screencap -p > shot.png`; dark: `adb shell cmd uimode night yes`; font scale:
`adb shell settings put system font_scale 2.0`; animations off (Reduce Motion analogue):
`adb shell settings put global animator_duration_scale 0`.
