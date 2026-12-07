# AGENTS.md

Instructions for any coding agent (Codex, ChatGPT, Claude Code, others) working in this repository.
Read this file, then `HANDOFF.md` (current state and open work). `nexus-design/AGENTS.md` covers how to
*use* the skill in other projects; this file covers working *on* this repository.

## Layout

| Path | What it is |
|---|---|
| `nexus-design/` | The Agent Skill: `SKILL.md`, references, tokens, components, shaders, scripts, tests |
| `nexus-design/components/liquid-glass/` | WebGL2 Liquid Glass engine (`nexus-glass.js`), material presets (`glass-material.js`), optics mirror (`glass-optics.js`), transient control glass (`live-controls.js`), DOM/SVG glass (`dom-glass.js`), performance HUD (`glass-hud.js`), drop-in embed (`glass-embed.js`), generated shaders (`shaders.generated.js`) |
| `nexus-design/shaders/` | GLSL sources (`liquid-glass.frag.glsl`, `fullscreen.vert.glsl`), plus Unity / Android ports |
| `nexus-design/examples/` | Demos: `glass-bench/lab.html` (Glass Lab), `glass-bench/index.html`, `maps-glass`, `settings`, `components`, `portfolio` |
| `nexus-design/scripts/` | Python and Node tooling: `embed_shaders.py`, `slop_scan.py`, `bench_glass.mjs`, `glass_pixel_diff.mjs`, `serve_lan.py`, `visual_audit.mjs`, `vqs.py` |
| `nexus-design/tests/` | Python unit tests and headless Chromium tests (`test_*.mjs`) |
| `index.html` | Playground served by GitHub Pages (links every demo) |
| `docs/` | `PERFORMANCE.md`, `BENCHMARKS.md`, `EMBED.md`, raw benchmark JSON in `docs/perf/`, README media |

## Commands (run from `nexus-design/`)

```sh
npm ci && npx playwright install chromium      # once
python3 scripts/embed_shaders.py               # after ANY edit to shaders/*.glsl
python3 scripts/embed_shaders.py --check       # CI fails when shaders.generated.js is stale
python3 scripts/slop_scan.py components examples ../index.html --fail-on minor   # must report 0 findings
timeout 580 npm test                           # Python + all browser tests (SwiftShader), about 5-8 minutes
node scripts/bench_glass.mjs --out ../docs/perf/after.json                       # frame benchmark
node scripts/glass_pixel_diff.mjs --a <before checkout> --b .. --qb ultra        # pixel regression
python3 scripts/serve_lan.py                   # serve to a phone on the LAN
```

Headless tests use Chromium with `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`.
SwiftShader is a CPU rasteriser: its timings are only good for BEFORE/AFTER ratios, never phone claims.

## Rules

1. **Never add `Co-Authored-By`, "Generated with ...", or any other AI attribution to commits, PR titles or PR
   descriptions.** Do not commit or push unless the owner asks; the owner approves pushes himself.
2. **No Apple assets in the repository**: no SF Pro / SF Symbols files, no Apple screenshots, icons or
   wallpapers. `serve_lan.py` serves locally installed fonts to your own devices only, never from the repo.
3. **Ultra must keep the optical model.** The `ultra` quality profile renders the reference model unchanged;
   any optimisation must be proven pixel-identical in the fixed lab scenes (`glass_pixel_diff.mjs`, report in
   `docs/perf/`). Lower profiles may reduce render scale, taps and readback cadence, but must stay real
   refraction in WebGL2: never replace them with CSS `backdrop-filter`.
4. **The rainbow lens look is only for slider thumbs and the selected-tab lens** (shape option `lens: true`).
   Regular and clear glass elsewhere never get the lens rim, dispersion fringe or contour ring.
5. `shaders.generated.js`, `tokens/nexus.css`, `tokens/apple-hig.json` are generated; never edit by hand.
6. No new runtime dependencies. The engine and embed are plain ES modules; Playwright is a dev dependency.
7. Public API stays compatible: `GlassScene(canvas, options)`, `add`, `remove`, `invalidate`, `requestFrame`,
   `setSource`, `setAppearance`, `setReducedTransparency`, `destroy`, `supported`; new: `quality`,
   `setQuality`, `profile`, `metrics`, `enableGpuTimer`, the `glassprofilechange` event.
8. Evidence over assumptions: measure before and after, label the environment, never invent device numbers.
   Anything not measured on a phone is written as "not measured on a phone".
9. Keep label contrast behaviour: `tests/test_contrast.mjs` must pass (every frame >= 4.5:1 on Ultra).
10. Accessibility: Reduce Motion, Reduce Transparency and Increase Contrast keep working in every profile.
11. Existing URLs and query parameters of the Glass Lab (`engine`, `scene`, `bg`, `t`, `photo`, `panel`,
    `press`) keep working; new ones: `quality`, `hud`.

## Before you hand back

`embed_shaders.py --check`, slop scan 0 findings, `npm test` green, pixel diff for Ultra identical if you
touched the engine or shader, and an updated `HANDOFF.md` (what changed, what is open, what is unverified).
