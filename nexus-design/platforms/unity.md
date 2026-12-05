# Unity — URP, HLSL, Shader Graph, UI Toolkit / uGUI

Goal: game/app UI that reads like Apple's — calm type, real icons, honest materials — instead of the
default Unity look (Arial/LegacyRuntime, grey rounded sprites, default buttons; `slop_scan` flags these).

## UI system

| | uGUI (Canvas) | UI Toolkit (UXML/USS) |
|---|---|---|
| World-space / XR | yes (mature) | world-space panels exist in recent Unity 6 releases — verify for your version |
| Custom shaders per element | material on Image/RawImage | limited (no per-element custom shader in most versions) |
| Styling with tokens | via scripts/ScriptableObjects | USS variables (map `tokens/nexus.css` → USS) |
Recommendation: UI Toolkit for flat 2D screens/menus; uGUI + TextMeshPro for glass panels, world-space
and XR.

## Text and icons

- TextMeshPro with **Inter** (OFL) SDF atlas: sampling point size 90, padding ≥ 9, render mode SDFAA,
  include Latin + Cyrillic. Never import SF fonts (license).
- Sizes: base 17 px on a 1080p reference resolution canvas (Canvas Scaler: Scale With Screen Size,
  match 0.5); map text styles from `tokens/apple-hig.json`.
- Icons: Lucide SVG → import with the Vector Graphics package (`com.unity.vectorgraphics`, preview) or
  pre-rasterize at 2×/3× with mipmaps; one set only.

## Glass in URP: the capture problem

A glass panel must refract what is **behind it**. URP's `_CameraOpaqueTexture` contains only opaque
geometry (transparent objects and earlier UI are missing — noted by UnityRefractionURP's README).
Options:
1. **World glass over the 3D scene** → enable Opaque Texture on the URP asset; sample `_CameraOpaqueTexture`
   (Shader Graph: Scene Color node). Cheapest.
2. **UI glass over other UI** → you need a capture of the UI drawn so far: a Renderer Feature that
   blits the active color target into a texture before the glass pass (hiunlink/LiquidGlassUI does
   this with per-layer capture + Gaussian blur; **no license** — study, don't copy).
3. **Screen Space - Overlay canvas** cannot be sampled by shaders; use Screen Space - Camera or World
   Space canvas for glass.

## Shader

`shaders/unity/NexusLiquidGlass.shader` (URP, HLSL) + `shaders/unity/LiquidGlassCore.hlsl` (pure math,
same optics as the web shader: rounded-box SDF → squircle bezel → `refract` → mip-frosted scene color,
dispersion, Schlick Fresnel, specular). It samples `_CameraOpaqueTexture` (or `_NexusGlassSource` if
you bind your own capture) with `SAMPLE_TEXTURE2D_X_LOD` so it works with single-pass instanced stereo.
Status: core math **compiled** with glslangValidator (HLSL front end); the full Unity shader is
**untested** here (no Unity editor). Import into a URP 14+ project, assign to a UI Image material,
set `_Radius/_Bezel/_Thickness` in pixels.

Opaque Texture is downsampled per URP setting (None/2×/4× bilinear/box) — use it as free blur; mip
sampling requires the texture to have mips (it doesn't by default; use the blur from downsampling or
your own blurred capture).

## Shader Graph route

Rounded-box SDF in a Custom Function node (use `NexusSdRoundBox` from the core HLSL), Scene Color node
with offset UV = screen UV + refraction offset / screen size, Fresnel Effect node for the rim,
Saturation node, Lerp to tint. Same parameters as the HLSL.

## Motion

Springs: implement the SwiftUI mapping (`stiffness = (2π/d)²`, `damping = 4π(1−b)/d`) with semi-implicit
Euler and substeps sized for stability (`k·h² + 2c·h < 4`); see `nexus-glass.js` for reference.
Avoid DOTween `OutElastic`/`OutBounce` for UI (cartoonish).

## Performance budget

Mobile: ≤ 3 glass panels on screen, rim-only refraction where possible, half-res capture, no
per-frame mip generation of full-screen targets. Profile with Frame Debugger + GPU profiler.

## Capture

Game view screenshot or `ScreenCapture.CaptureScreenshot("shot.png", 2)`; for audits capture each theme
and the reduced-transparency setting your game exposes.
