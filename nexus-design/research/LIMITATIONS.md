# Limitations — what is not verified

Be explicit about these when using the skill.

## Environment

- Built on Linux without Xcode, Android tooling, Unity or a Quest headset. Therefore:
  - `components/swiftui/*.swift`, `components/compose/*.kt`, `shaders/unity/NexusLiquidGlass.shader`,
    `shaders/android/liquid_glass.agsl` are **untested** (the HLSL optics core compiles to SPIR-V via
    glslang; the AGSL file is only syntax-checked through a GLSL shim).
  - No comparison against real Apple renders on device. The web glass is a **look-alike** tuned on
    screenshots of our own demos, not a validated reproduction of Apple's renderer.
- Browser verification ran in headless Chromium 159 with SwiftShader (software GL). Safari, Firefox,
  mobile GPUs and real-time frame timing were **not** measured.

## Apple data

- Apple does not publish Liquid Glass renderer parameters; all optics numbers are presets.
- UIKit semantic color RGB values come from runtime dumps documented by community sources (two agree);
  the HIG prints no numbers for them.
- iOS 27 glass appearance changes are known from press coverage and Apple's statement that system
  components adopt them; no API-level description was found.
- SF Symbol names in `tokens/icon-map.json` are not machine-verified (macOS-only app).
- WWDC session content was not watched; only titles/URLs verified.
- Quest 3 display resolution/refresh rates and Meta's numeric text-size guidance were not found on the
  pages read; quest presets are ours.

## Tooling limits

- `visual_audit.mjs` measures contrast with a conservative ring sampler around text boxes; on busy
  backgrounds it can under-estimate (p10). It cannot judge taste, motion quality or hierarchy.
- Text rendered into canvas/WebGL is not seen by the DOM contrast check. This gap let a 2.93:1 map label
  through the automated audit; the independent reviewer caught it. Canvas palettes now need a unit test.
- `prefers-reduced-transparency` is emulated through Chrome DevTools Protocol; real browser support
  varies (Chromium supports it; others may not).
- `slop_scan.py` is regex-based: false positives are expected; use `nexus-allow` with a reason.
- Codex reviewer had no network in its sandbox, so its research was limited to local clones; its
  visual review relies on the screenshots passed to it.
