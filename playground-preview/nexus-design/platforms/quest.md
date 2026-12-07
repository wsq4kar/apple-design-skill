# Meta Quest 3 — spatial UI, passthrough, compositor layers, performance

Facts below come from Meta's Horizon developer docs (fetched 2026-12-04, URLs inline). Items Meta does
not state on those pages are marked *not found*; don't fill them from memory.

## Rendering facts

- **Compositor layers** (`OVROverlay`): shapes Quad, Cylinder, Cubemap, Equirect, Offcenter Cubemap,
  Fisheye. Quad is "most commonly used as a panel to display text". Up to **15 OVROverlay layers per
  scene**, at most one cylinder and one cubemap; the OS page says Quest supports **16 compositor layers per
  frame** (layers beyond are not rendered). Cylinder: camera inside the inscribed sphere, arc < 180°.
  Overlays should almost always be world-locked. For a UI canvas use **`OVROverlayCanvas`** (opacity
  modes Opaque, OpaqueWithClip, Transparent, AlphaToMask).
  https://developers.meta.com/horizon/documentation/unity/unity-ovroverlay/
- Why: the compositor samples layer textures once (no double resampling through the eye buffer) →
  "textures appear sharper"; text and UI on layers stay legible at smaller sizes. Each extra layer costs
  GPU time (~0.1 ms per layer measured on Quest 2) plus coverage; 0-alpha layers still cost.
  https://developers.meta.com/horizon/documentation/unity/os-compositor-layers/
- **Fixed Foveated Rendering** reduces peripheral resolution (Off/Low/Medium/High; ~25% gain for
  pixel-heavy apps); place high-contrast items such as text in the center; **compositor layers are not
  affected by FFR**. https://developers.meta.com/horizon/documentation/unity/os-fixed-foveated-rendering/
- **Application SpaceWarp** (ASW): render at half rate and synthesize frames (up to ~70% more compute in
  Meta's testing); requires Vulkan, Meta's URP fork and a motion-vector pass for custom shaders; UI with
  alpha should use alpha-clip in the motion-vector pass.
  https://developers.meta.com/horizon/documentation/unity/unity-asw/
- **Passthrough**: rendered by a system service into a separate layer; apps cannot access camera images;
  styling: colorize, edge highlight, contrast/posterize.
  https://developers.meta.com/horizon/documentation/unity/unity-passthrough/
- Quest 3 per-eye resolution and supported refresh rates: *not found* on the pages above — read them
  from `OVRManager.display.displayFrequenciesAvailable` at runtime rather than hard-coding.
- Meta's numeric minimum text size for VR: *not found* on the pages read. Use the angular sizing rule below
  as a nexus preset and validate on device.

## Stereo shader requirements (Unity)

Single-pass instanced (Unity manual, Single-pass instancing): add `UNITY_VERTEX_INPUT_INSTANCE_ID` to
vertex input, `UNITY_VERTEX_OUTPUT_STEREO` to the output, call `UNITY_SETUP_INSTANCE_ID(v)`,
`UNITY_INITIALIZE_OUTPUT(v2f, o)`, `UNITY_INITIALIZE_VERTEX_OUTPUT_STEREO(o)` in the vertex shader and
`UNITY_SETUP_STEREO_EYE_INDEX_POST_VERTEX(i)` in the fragment if you use the eye index. Screen-space
textures are texture arrays in stereo: in URP use `TEXTURE2D_X` / `SAMPLE_TEXTURE2D_X` (URP core
macros; `shaders/unity/NexusLiquidGlass.shader` does this).
https://docs.unity.com/en-us/engine/current/manual/xr/graphics/stereo-rendering/single-pass-instancing

## Design rules (nexus presets for Quest)

1. **Angular sizing**: body text ≥ ~1.0–1.3° of visual angle (≈ 22–28 mm cap-to-descender at 1.25 m);
   targets ≥ ~2.5–3° (≈ 55–65 mm at 1.25 m). Validate in headset; these are presets, not Meta specs.
2. Panels world-locked at 1–1.5 m, top edge slightly below eye level, tilted toward the user; curve
   wide panels (cylinder layer).
3. **Glass in passthrough**: a real-time blurred refraction of passthrough is not possible (apps can't read
   camera images). Use a translucent tinted panel (60–80% opacity, neutral tint), a 1 px light rim and a
   soft shadow; let passthrough show around panels, not through text.
4. Put text on `OVROverlayCanvas` layers for sharpness; keep ≤ 4–6 layers.
5. Interaction: ray + pinch / controller trigger; hover state on every interactive element (scale 1.02 +
   rim brighten), press = slight push-in (depth, 2–4 mm), haptic tick on controllers.
6. Motion: no head-locked UI, no world rotation, short fades for relocation, avoid peripheral motion.
7. Typography: Inter SDF, no thin weights, white/near-white on dark translucent panels in passthrough.

## Libraries

- Meta XR Core SDK (OVRManager, OVROverlay, OVRPassthroughLayer) + Meta XR Interaction SDK (ray/poke/grab).
- Unity XR Interaction Toolkit 3.x + OpenXR plug-in (vendor-neutral alternative).
- Unity XR Composition Layers package (`com.unity.xr.compositionlayers`, docs at @2.6 at the time of
  writing; page content not readable during research → verify features before relying on it).

## Performance checklist

Fixed 72/90/120 Hz target chosen at runtime; GPU time budget measured with OVR Metrics Tool; FFR on;
MSAA 4× for eye buffers; UI on layers; ≤ 3 transparent overdraw layers per pixel; no full-screen blur;
ASW only with motion vectors validated.
