<h1 align="center">Apple Design Skill</h1>

<h3 align="center">Stop generating AI slop.<br>Start building Apple-quality interfaces.</h3>

<p align="center">
  An Agent Skill that makes Claude Code and Codex design like Apple —<br>
  HIG-grounded rules, a real Liquid Glass engine, and a gate that rejects AI slop.
</p>

<p align="center">
  <img src="docs/images/hero.webp" width="960" alt="A search capsule glides over large type and a checkerboard while a lifted lens hops between tabs of a glass tab bar over a map and colour bars. Every frame is rendered by the WebGL engine in this repo.">
</p>
<p align="center"><sub>Every frame above is rendered by the engine in this repository (<code>docs/media/render.mjs</code>). Nothing is mocked up by hand.</sub></p>

---

## What it is

`nexus-design/` is an [Agent Skill](https://agentskills.io/specification): a `SKILL.md` plus references,
tokens, components, shaders and scripts. Drop it into Claude Code or Codex and ask for an interface that
looks like iOS 26/27, macOS or visionOS — on the web, SwiftUI, Compose, Unity, Quest, Electron/Tauri/Qt or
Telegram Mini Apps. The agent then has to **prove** the result: screenshots of every state, measured
contrast, a slop scan, and a 0–100 Visual Quality Score that fails below 90.

<p align="center">
  <img src="docs/images/screens.png" width="960" alt="Four phone screens: Maps in dark and light mode with glass search and map controls, and an iOS-style Settings list in light and dark mode.">
</p>
<p align="center"><sub>The two reference examples, <code>examples/maps-glass</code> and <code>examples/settings</code>, in both appearances.</sub></p>

## Liquid Glass, built like optics

[Open the playground](https://wsq4kar.github.io/apple-design-skill/) to try every demo: components, Settings, Maps, the glass lab and test bench, and the with/without-skill pages.

[Open the interactive Liquid Glass lab](https://wsq4kar.github.io/apple-design-skill/nexus-design/examples/glass-bench/lab.html?engine=v3&scene=mix) to compare WebGL2 optics v3 with the v2 baseline, switch between light and dark scenes, and adjust the glass parameters.

Most "glassmorphism" is a blur plus a white border. This engine models the material instead: the backdrop
is **bent** at the rim, **frosted** in the middle, lit by a thin specular edge that follows the light, and
toned on luminance, not painted over. One optical model is shared by every backend.

<p align="center">
  <img src="docs/images/bench-light.png" width="49%" alt="Glass test bench, light: capsules and a panel over a checkerboard, text, a map and colour bars.">
  <img src="docs/images/bench-dark.png" width="49%" alt="The same test bench in dark mode; controls over dark content switch to the dark face with white labels.">
</p>
<p align="center"><sub><code>examples/glass-bench</code>: every shape sits across content that makes the optics measurable — checkerboard, text, map, colour bars, moving objects.</sub></p>

| | |
|---|---|
| **Continuous corners** | squircle silhouette (polar Hermite transition, ported from Glass HQ, MIT) |
| **Rim refraction** | `A·(1−t)^2.5` pull along the edge normal, amplitude capped so strokes never fold |
| **Frost** | sigma 8–12 px by size; the rim keeps a sharp share so the bend reads |
| **Lifted lens** | pressed controls magnify and clear up, then settle with a SwiftUI-equivalent spring |
| **Content-adaptive** | Regular glass measures what is behind it and picks a light or dark face, keeping labels ≥ 4.5:1 |
| **Accessibility** | Reduce Transparency → solid material, Increase Contrast → outlined edge, Reduce Motion → no springs |

Every constant is labelled **measured** (sampled from Apple captures), **source** (read in an open
renderer) or **preset** (our choice) in [`research/OPTICAL-RESEARCH.md`](nexus-design/research/OPTICAL-RESEARCH.md).
Apple publishes the behaviour of Liquid Glass, not its renderer, and this repo does not pretend otherwise.

| Backend | File | Status |
|---|---|---|
| WebGL2 (canvas, image, video, map sources) | `components/liquid-glass/nexus-glass.js` | optics v3; rendered and pixel-tested in Chromium; v2 checked on iPhone Safari |
| DOM (refracts the real page) | `components/liquid-glass/dom-glass.js` | optics v2; Chromium only (SVG filters in `backdrop-filter`); other engines get a solid material |
| Unity URP / HLSL | `shaders/unity/` | compiles to SPIR-V; not yet run inside Unity |
| Android AGSL | `shaders/android/liquid_glass.agsl` | syntax-checked; not run on a device |
| SwiftUI / UIKit | — | use the system `glassEffect` / `UIGlassEffect`; never a shader |

### Performance, quality profiles, embedding

The WebGL2 engine shades the optics only inside the glass and its shadow, redraws only what moved, and
offers quality profiles (`new GlassScene(canvas, { quality: 'auto' | 'ultra' | 'high' | 'balanced' |
'performance' })`). Ultra is the reference model, proven pixel-identical to the previous engine in the fixed
lab scenes; Auto steps down only on measured frame times. Open the lab with `?hud=1` to see frame times on
your own device and export them as JSON. Architecture and numbers (headless Chromium; no phone measurements
yet): [`docs/PERFORMANCE.md`](docs/PERFORMANCE.md), method: [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md).
To put a glass hero on your own site: [`docs/EMBED.md`](docs/EMBED.md).

## Does it help? A blind A/B

Same agent, same prompt, three screens built with and without the skill; a separate reviewer saw only
anonymised pairs. It picked the with-skill version to ship in **3 of 3**, scored it 7.7 vs 6.0 for "looks native
iOS" and 3.3 vs 6.3 for "looks AI-generated"; the slop scanner found 0 vs 8 issues. One run per screen, so a
first signal, not a benchmark: [`docs/skill-eval/RESULTS.md`](docs/skill-eval/RESULTS.md).

<p align="center"><img src="docs/images/skill-ab.png" width="720" alt="Three iPhone screens built with the skill (top row) and without it (bottom row): settings, paywall, fitness home."></p>

## A gate against AI slop

<p align="center">
  <img src="docs/images/slop-scan.png" width="880" alt="Terminal output of slop_scan.py: 14 findings on a deliberately sloppy fixture, including a bundled SF font file, an emoji used as an icon, purple gradients, gradient text, glow shadows and an opaque panel posing as glass.">
</p>

`scripts/slop_scan.py` flags the tells of generated UI — purple gradients, gradient text, coloured glows,
emoji as icons, uniform 16 px radii, "glass" that is just an opaque panel, endless pulsing, bundled Apple
fonts. `scripts/visual_audit.mjs` renders the page in every state (light, dark, reduced transparency,
increased contrast, forced colours, 200 % zoom) and measures contrast in pixels, hit targets, overlaps and
text overflow. `scripts/vqs.py` turns the evidence into a score; any critical defect fails it.

## Install

```bash
git clone https://github.com/wsq4kar/apple-design-skill.git
```

**Claude Code** (all projects):

```bash
ln -s "$(pwd)/apple-design-skill/nexus-design" ~/.claude/skills/nexus-design
```

**Codex CLI** (all projects):

```bash
ln -s "$(pwd)/apple-design-skill/nexus-design" ~/.agents/skills/nexus-design
```

Then just ask: *"make this settings screen look like iOS 27"*, *"add Liquid Glass to the map controls"*,
*"review this dashboard for AI slop"*, or call it directly with `/nexus-design` (Claude Code) or
`$nexus-design` (Codex). The tools need Python 3.10+; the visual audit and tests need Node 18+:

```bash
cd apple-design-skill/nexus-design && npm install && npm test
```

## What's inside

| Path | |
|---|---|
| `SKILL.md` | rules, the 12-step workflow, router to everything else |
| `references/` | HIG map with a verified API registry, Liquid Glass, typography, SF Symbols, colour, geometry, layout, motion, components, accessibility, visionOS, anti-slop, visual review |
| `platforms/` | web, Swift, Android, Unity, Quest 3, desktop, Telegram |
| `tokens/` | values extracted from Apple's HIG, DTCG tokens with provenance, generated CSS, icon map |
| `components/`, `shaders/` | web components, the glass engines, GLSL / HLSL / AGSL |
| `examples/` | maps, settings, glass bench |
| `scripts/`, `tests/` | scanners, audit, VQS, token builders, Python + headless-Chromium tests |
| `research/` | sources, studied repositories, licences, Claude ↔ Codex audit log |

## Fonts, symbols and Apple's assets

Nothing of Apple's is bundled: no SF fonts, no SF Symbols, no Apple screenshots. On a machine where you
installed SF Pro yourself (from [developer.apple.com/fonts](https://developer.apple.com/fonts/)), the
examples and `<nx-symbol>` use it; everywhere else they fall back to Inter (OFL) and Framework7 / Lucide
icons (MIT / ISC). The screenshots in this README were rendered on such a machine. Apple's licences limit
SF fonts and symbols to mock-ups of software for Apple platforms — the skill's scanner flags SF files
bundled into a project.

## Roadmap

An independent review of the v2 hero scored it **8.5 / 10** against Apple's material and listed what gave
it away: a Search capsule like frosted plastic, a uniform top highlight, an over-blurred middle, weak
refraction at the edge. **Optics v3** (WebGL2) answers those with Snell refraction through a convex
floating bezel, frost tied to glass thickness and a content-driven Fresnel rim. On a native iOS 27 capture
20 profile numbers on a native iOS 27 twin scene went from an error of 9.1 to 3.7 luma levels. The
presets were fitted to that same capture, and the render can still be told apart from native: a blind image
review rated the material match 8-9 / 10: the reviewer still told them apart in side-by-side stills, with
55-78 % confidence. Measurements, rejected ideas and BEFORE / AFTER
renders: [`docs/glass-lab/REPORT.md`](docs/glass-lab/REPORT.md).

<p align="center">
  <img src="docs/glass-lab/after/compare-mix-dark.png" width="960" alt="BEFORE (optics v2) and AFTER (optics v3) of the same frozen frame in the glass lab, dark mode.">
</p>

Open: v3 in the DOM, Unity and Android backends, GPU and Quest 3 measurements, DOM refraction outside
Chromium, and the items in [`research/CODEX-COLLABORATION.md`](nexus-design/research/CODEX-COLLABORATION.md).
Issues and pull requests with measured evidence are welcome.

## License

[MIT](LICENSE). Third-party code and assets keep their own licences, listed in
[`THIRD_PARTY_NOTICES.md`](nexus-design/THIRD_PARTY_NOTICES.md).

Not affiliated with or endorsed by Apple Inc. Apple, iOS, macOS, visionOS, Liquid Glass, SF Pro and
SF Symbols are trademarks of Apple Inc., used here only to describe compatibility.
