# Repositories studied (cloned 2026-12-04, shallow)

All were cloned and their **source** read (by Claude and/or Codex), not only READMEs.

| Repository | HEAD | License | What it is | Verdict for nexus-design |
|---|---|---|---|---|
| [agentskills/agentskills](https://github.com/agentskills/agentskills) | 83021e2 (2026-11-04) | Apache-2.0 (root, skills-ref); docs CC BY 4.0 | Agent Skills spec + `skills-ref` validator | Frontmatter fields/constraints, progressive disclosure; our `validate_skill.py` implements the same checks without the dependency |
| [CharlesWiltgen/Axiom](https://github.com/CharlesWiltgen/Axiom) | d77408d (2026-12-02) | MIT | Large Apple-development skill suite (Claude/Codex/Cursor), Liquid Glass guide + audit skill | Strongest Apple-native depth; SDK×runtime migration notes; API names consistent with Apple docs. Referenced, not copied |
| [al1h3n/apple-skills](https://github.com/al1h3n/apple-skills) | fd891f3 (2026-11-29) | **no license** | Apple UI / iOS / Liquid Glass skills, WGSL shaders, provenance tags | Good provenance practice; values are observations tied to versions. Not redistributable → reference only |
| [s1gmamale1/apple-design-skills](https://github.com/s1gmamale1/apple-design-skills) | 8a3fbea (2026-05-25) | MIT | Nine design skills (foundations, materials, motion, web, OS) | Restraint guidance and web recipes useful; one description exceeds the 1024-char spec limit; `glassEffect(…isEnabled:)` overload not in Apple docs |
| [TheTechBot/liquid-glass-lab](https://github.com/TheTechBot/liquid-glass-lab) | 8be7f74 (2026-11-18) | MIT | WebGL2 + SVG Liquid Glass, React wrapper, validation harness | Best web reference; informed our shader (independent implementation). Known issues found by Codex: bevel inflation near corners, up to 65 reads/pixel, no context-restore handler |
| [hiunlink/LiquidGlassUI](https://github.com/hiunlink/LiquidGlassUI) | 192c5a2 (2026-02-11) | **no license** | Unity URP UI glass: per-layer UI capture, SDF refraction, separable Gaussian | Shows the correct capture architecture for UI-over-UI glass; corner seam (normalize(p) normal), artistic IOR exponents. Reference only |
| [jiaozi158/UnityRefractionURP](https://github.com/jiaozi158/UnityRefractionURP) | c254dc6 (2023-08-08) | MIT | Shader Graph screen-space refraction for meshes | Confirms `_CameraOpaqueTexture` excludes transparents; Codex flagged suspect probe-proxy math. Useful for 3D glass objects |
| [rdev/liquid-glass-react](https://github.com/rdev/liquid-glass-react) | ac48eab (2025-06-13) | MIT | React component, SVG displacement + backdrop blur | Defaults: displacementScale 70, blurAmount 0.0625, saturation 140, aberration 2; Safari/Firefox: no displacement; reads `navigator.userAgent` at render (SSR guard) |
| [shuding/liquid-glass](https://github.com/shuding/liquid-glass) | a2d2e84 (2026-03-25) | MIT | CPU-generated displacement map → `feImage` + `feDisplacementMap` in backdrop-filter | Demo-grade; listeners leak on destroy; 1× map resolution |
| [Kyant0/AndroidLiquidGlass](https://github.com/Kyant0/AndroidLiquidGlass) | e09a0cb (2026-12-02) | Apache-2.0 | Compose "backdrop" library: blur, vibrancy, lens (AGSL) | Recommended for Android; API 31 for blur, 33 for lens |
| [chrisbanes/haze](https://github.com/chrisbanes/haze) | 6c4c137 (2026-12-03) | Apache-2.0 | Compose blur materials | Recommended for Android blur; API renamed (`hazeSource`/`hazeEffect`) |
| [tauri-apps/window-vibrancy](https://github.com/tauri-apps/window-vibrancy) | c93f682 (2026-10-15) | Apache-2.0 OR MIT | Native window materials for Tauri/winit | Includes `apply_liquid_glass` (macOS 26+) |
| [Telegram-Mini-Apps/tma.js](https://github.com/Telegram-Mini-Apps/tma.js) | 3248d42 (2026-11-30) | MIT | Mini Apps SDK monorepo | CSS variable names differ from the official script (`--tg-viewport-safe-area-inset-*`) |

Not cloned but verified on npm/GitHub API (2026-12-04): lucide-static 1.87.0 (ISC), @tabler/icons 3.55.0
(MIT), @phosphor-icons/core 2.1.1 (MIT), @material-symbols/svg-400 0.50.0 (Apache-2.0), heroicons 2.2.0
(MIT), @fontsource-variable/inter 5.3.0 (OFL-1.1), geist 1.9.2 (OFL), motion 14.14.0 (MIT),
@react-spring/web 10.1.2 (MIT), culori 4.0.2 (MIT), apca-w3 0.1.9 (Limited W3 License), playwright 1.65.2
(Apache-2.0), @axe-core/playwright 4.14.1 (MPL-2.0), @telegram-apps/sdk 3.11.8 (MIT), @tma.js/sdk 3.3.0 (MIT),
three 0.187.0 (MIT). Emoji sets: googlefonts/noto-emoji (OFL-1.1 font / Apache-2.0 tools),
jdecked/twemoji (MIT code, CC-BY 4.0 graphics), microsoft/fluentui-emoji (MIT), hfg-gmuend/openmoji (CC-BY-SA 4.0).
