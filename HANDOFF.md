# Handoff

State of the repository for the next developer or agent (ChatGPT / Codex / Claude). Rules: `AGENTS.md`.

## What this repository is

An Agent Skill (`nexus-design/`) for Apple-grade interfaces, with a real WebGL2 Liquid Glass engine, a DOM
glass variant, Unity / Android shader ports, a slop scanner and a visual quality gate. GitHub Pages serves the
playground (`index.html`) and every demo. The owner tests on an iPhone 17 Pro (Safari).

## Architecture of the glass engine (web)

```
content source (canvas / image / video)
        │  _upload: texImage2D first, texSubImage2D after, generateMipmap      (only when the source changed)
        ▼
GlassScene._frame(now)
  springs (press, glow, morph) ─ DOM style.translate / scale on interactive hosts
  per shape: rect, cached radius, tone statistics (_stats, cached) ─ uniforms (5 x vec4 x 8, reused arrays)
  reach per shape (shadow + hairline; merged scenes: blended worst case) ─ padded boxes
  draw: full frame  = backdrop pass (u_count = 0) + scissored optics in the boxes
        partial frame = optics over old ∪ new boxes only (preserveDrawingBuffer)
        shader early-out (u_reachS) skips the field outside every box's reach
  labels: Ultra = sync readPixels of 5 rows per regular shape (same frame)
          High and below = PBO + fence, applied 1-3 frames later (_pollLabels)
  Auto: _sampleAuto on consecutive animation frames → _setLevel → _resize (render scale) + shader variant
```

Files: `nexus-glass.js` (engine), `glass-material.js` (presets, optics functions mirrored by the shader),
`glass-optics.js`, `shaders/liquid-glass.frag.glsl` → `shaders.generated.js` (`embed_shaders.py`),
`glass-hud.js` (diagnostics HUD), `glass-embed.js` (`mountGlass`), `live-controls.js` (transient glass on
switches and sliders, overlay mode), `dom-glass.js` (SVG filter glass, Chromium only).

## Decisions (and why)

- **Ultra = the reference optics, pixel-identical.** Optimisations that keep pixels (bounding, partial redraw,
  caching, upload reuse) are on in every profile; anything that changes pixels lives in lower profiles only.
- **Bounded pass with the same program** (`u_count = 0` for the backdrop) instead of a separate blit shader:
  the backdrop pixels then come from exactly the same code as before.
- **Shadow reach = 5.5 sigma** of the lift-dependent shadow, plus a conservative bound for merged shapes
  (Codex found that two thin merged bars blend into a wider shadow than either; the test `bars` case covers it).
- **Async labels only below Ultra**: the contrast test demands >= 4.5:1 on every frame including transitions,
  which a frame of latency cannot guarantee.
- **Auto on frame intervals, not the user agent**; 30 Hz is a legal refresh (iOS Low Power Mode).
- **DPR cap 2 kept** (as before): an iPhone at DPR 3 renders at 2.
- **`preserveDrawingBuffer: true` kept**: partial redraws depend on it, and tests read the canvas back.

## Run and test

```sh
cd nexus-design
npm ci && npx playwright install chromium
python3 scripts/embed_shaders.py --check
python3 scripts/slop_scan.py components examples ../index.html --fail-on minor
timeout 900 npm test
node scripts/bench_glass.mjs --out /tmp/bench.json                 # headless timing (not phone numbers)
node scripts/glass_pixel_diff.mjs --a <old checkout> --b .. --qb ultra --fail-on-diff
python3 scripts/serve_lan.py                                       # phone on the LAN, then lab.html?hud=1
```

CI: `.github/workflows/ci.yml` runs all of the above except the benchmark and the BEFORE/AFTER diff (which
needs an old checkout) on every push and pull request.

## Recent changes (uncommitted at handoff time; the owner reviews and pushes)

- Engine: quality profiles + Auto, bounded and partial redraws, shader early-out, async label readback,
  statistics / radius caches, `texSubImage2D`, offscreen and hidden-tab deferral, context-loss cleanup,
  `metrics` counters, optional GPU timer, `glassprofilechange` event.
- Shader: `FROST_TAPS` / `LENS_TAPS` variants (defaults = the full model), `u_reach` / `u_reachS` early-out.
- Glass Lab: `?quality=`, `?hud=1`, a Performance HUD button in Controls, cached static layer for animated
  scenes. Existing parameters unchanged.
- New: `glass-hud.js`, `glass-embed.js`, `examples/portfolio/`, `scripts/bench_glass.mjs`,
  `scripts/glass_pixel_diff.mjs`, `tests/test_performance.mjs` (in `npm test`), shader variant compile test,
  CI workflow, `AGENTS.md`, `CLAUDE.md`, `ROADMAP.md`, `docs/PERFORMANCE.md`, `docs/BENCHMARKS.md`,
  `docs/EMBED.md`, `docs/perf/*.json`. Playground links the portfolio demo and the lab with the HUD.
- `tests/test_interaction.mjs`: "a static scene does not redraw every frame" now counts rendered frames
  (`scene.metrics.frames`), since one frame may now issue several scissored draw calls.

## Open tasks

0. **Interrupted at handoff (usage limit):** the full Ultra pixel diff after the last engine change (per-shape
   reach) was stopped at 9/60 cases (all identical); re-run
   `node scripts/glass_pixel_diff.mjs --a <git archive of b779dc1> --b .. --qb ultra --out ../docs/perf/pixel-diff-ultra.json --fail-on-diff`.
   Not done: pixel diffs / screenshots for high, balanced, performance (`--qb <p> --views phone --shots <dir>`),
   a final full `npm test` run after the last change (only `tests/test_performance.mjs` and the shader
   compile tests were run on the final code; the full suite passed earlier except a flaky components test).

1. Collect iPhone numbers with the HUD for every profile (method in `docs/BENCHMARKS.md`), put them in
   `docs/perf/device/`, then tune `AUTO` thresholds and profile contents on that data.
2. If animated scenes are still slow on the phone: try a half-resolution source upload / shorter mip chain
   for Balanced and Performance, and `preserveDrawingBuffer: false` as an opt-in (see `ROADMAP.md`).
3. Tighter reach for merged shapes (`merge > 0` uses the blended worst case for every box).

## Known issues

- `tests/test_components.mjs` alert checks ("alert is an alertdialog with focus on Cancel", "Escape cancels
  alert") failed once under heavy machine load and pass when re-run, before and after this change; the
  components page does not use the glass engine. Timing-sensitive test, not fixed here.
- Auto reads a device that never reaches 60 Hz from the first frame as a 30 Hz display and stays on Ultra;
  after 60 Hz was seen, switching Low Power Mode on steps it down (by design, see `docs/PERFORMANCE.md`).
- The async label path (`fenceSync`, `getBufferSubData`) is standard WebGL2 but was only run in Chromium.
- Chromium logs "READ-usage buffer was written, then fenced, but written again before being read back" for the
  async label buffer (High and below). The order is write, fence, wait, read, write (checked by tracing the
  calls); Chromium's readback shadow copy is apparently not used for these small row reads. A performance
  hint about Chromium's fast path, not a correctness problem; not investigated further.
- HUD GPU time needs `EXT_disjoint_timer_query_webgl2`, which Safari does not expose: the HUD says "n/a".
- Over plain-HTTP LAN the clipboard API is unavailable; the HUD then shows the JSON selected in a text box.

## Next steps

Measure on the iPhone first. Everything in `docs/perf/` is desktop SwiftShader data; do not quote it as
phone performance.

## Blocker found at hand-over (2026-12-07)

`node nexus-design/tests/test_contrast.mjs` FAILS on the final code (it passed before this pass):
the label is wrong on the FIRST frame after a backdrop change (white label on white, 1.00:1; 3.77:1 on black,
both themes). Likely cause: the new asynchronous label readback (PBO + fence, one frame of latency) is used
under the default `quality: 'auto'`, which picks a profile below Ultra on the slow SwiftShader runner. Fix
before any push: keep the synchronous readback for the first decision after a source change (or for Auto
until it has settled), then re-run `npm test` in nexus-design. Do not push this work until it is green.
