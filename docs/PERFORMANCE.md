# Performance of the WebGL2 Liquid Glass engine

Scope: `nexus-design/components/liquid-glass/nexus-glass.js` and `shaders/liquid-glass.frag.glsl` (optics v3).
Method and commands: [`BENCHMARKS.md`](BENCHMARKS.md). Raw data: [`perf/`](perf/).

> **Not measured on a phone.** Every number below comes from headless Chromium rendering WebGL through
> SwiftShader (a CPU rasteriser) on a desktop. It proves which work was removed and that Ultra's pixels did not
> change; it does not say how fast an iPhone is. Device numbers come from the lab HUD (`?hud=1`, Export JSON)
> and are still to be collected (`ROADMAP.md`, item 1).

## Where the time went (before)

One frame of the previous engine:

1. **One full-screen fragment pass.** Every pixel of the canvas ran the glass shader: the smooth-union field of
   all shapes (continuous-corner distance with `atan`, up to 8 shapes) and, for every pixel outside the glass,
   a second full field evaluation for the shifted shadow. At DPR 2 on a 393 x 852 pt phone that is 1.34 M
   pixels x 2 field passes, although the glass covers a fraction of the screen.
2. **Source upload.** Every changed source frame: `texImage2D` (reallocates storage) + `generateMipmap`.
   The lab's `mix` scene repainted its whole source canvas each frame (text layout with `measureText` of every
   word, checkerboard, lines, map copy) to move six dots.
3. **Synchronous label readback.** On statistics frames (every 100 ms while frames run) and during tone
   transitions: five `readPixels` rows per regular shape, a full GPU pipeline stall.
4. **CPU statistics.** On the same frames, per shape: a blurred 2D `drawImage` of the source and a
   `getImageData` (another readback, on the 2D canvas), also for clear glass that ignores the result.
5. Small per-frame costs: five `Float32Array` allocations, `getComputedStyle` per shape.

## What changed

| Change | Where | Pixels |
|---|---|---|
| **Bounded optics pass.** A full frame first draws the backdrop with the same program and `u_count = 0` (one texture tap per pixel), then the optics only inside each glass box padded by its reach: shadow offset + 5.5 sigma of the current lift (the shader's erf approximation leaves < 1e-6 there), hairline. Without merging (`merge: 0`) each box gets its own reach (a pixel takes the shadow parameters of its nearest shape); with merging every box gets the blended worst case (largest size / elevation / lift, plus merge / 4 per shape). Boxes are merged; if they cover > 60 % of the canvas one full pass is drawn instead. | `_frame` | identical |
| **Shader early-out** (`u_reachS`): a pixel beyond the reach of every shape's box returns the backdrop before both field evaluations. Helps the single-pass case (most of the canvas covered). | frag shader | identical |
| **Partial redraws.** When the source did not change (interaction, springs, scroll), only the union of the previous and the current boxes is redrawn (`preserveDrawingBuffer` was already on). | `_frame` | identical |
| **`texSubImage2D`** into the existing storage when the source size is unchanged. | `_upload` | identical |
| **Statistics cache**: same source version + same box = same statistics; clear glass skips them. | `_stats` | identical |
| **Async label readback** for High and below: the same rows go into a pixel-pack buffer behind a fence and are applied when the GPU is done (1-3 frames later); stale batches (shape moved) are discarded and re-read. Ultra keeps the synchronous same-frame decision. | `_labelShapes`, `_pollLabels` | canvas identical; label colour may lag by a few frames below Ultra |
| Typed arrays reused, computed radius cached (refreshed on host resize and every statistics pass), rows buffer reused. | `_frame` | identical |
| **Offscreen / hidden**: no frames while the canvas is out of view (IntersectionObserver) or the tab is hidden; one full frame on return. | `requestFrame` | identical |
| **Context loss**: programs, texture, pixel-pack buffer, pending fence and timer queries reset; restore redraws. | `_init`, `_onLost` | identical |
| **Lab**: the static part of animated scenes is drawn once into a cached layer and copied 1:1 each frame; only the moving dots are painted. | `lab.html` | identical |

## Quality profiles

`new GlassScene(canvas, { quality })`, `scene.quality = '...'`, `scene.setQuality('...')`, `scene.profile`
(the profile in effect), event `glassprofilechange` on the canvas.

| Profile | Drawing buffer | Frost taps | Lens dispersion | Label decision | Statistics | Optics |
|---|---|---|---|---|---|---|
| `ultra` | DPR (capped at 2, as before) | 6 ring + centre x2 | 5 positions | synchronous, same frame | every 100 ms | reference model, pixel-identical to before |
| `high` | same | same | same | async (no stall) | every 200 ms | identical canvas pixels |
| `balanced` | 0.8 x DPR | 4 ring + centre x2 | 3 positions | async | every 200 ms | same refraction model, coarser frost |
| `performance` | 0.6 x DPR | 3 ring + centre x2 | 3 positions | async | every 400 ms | same refraction model, coarser frost |
| `auto` (default) | starts at `ultra` | | | | | steps between the four |

The drawing buffer never drops below 1 device pixel per CSS pixel (`max(min(1, dpr), dpr x scale)`), so at
DPR 1 the lower profiles only reduce taps and readbacks. All profiles are real refraction in WebGL2; none
falls back to CSS `backdrop-filter`. Reduce Transparency (solid glass), Reduce Motion and Increase Contrast
behave the same in every profile. The DOM labels stay crisp in every profile (they are DOM text).

**Auto** samples the interval between consecutive frames of a continuous animation (a frame requested while
the previous one ran, or in time for the next refresh after it; idle gaps, timers and one-off frames are not
samples). It never looks at the user agent. Every 60 samples it takes the p90:

- down one profile after two windows with p90 > 1.5 x refresh (one window if p90 > 3 x refresh);
- up one profile after four windows with p90 < 1.15 x refresh, and only if the last step down was more than
  the hold-off ago (4 s, doubled each time an upgrade had to be taken back within 10 s, up to 120 s);
- refresh is the fastest interval seen since Auto started, snapped to 120 / 90 / 60 / 30 Hz. A page that has
  never beaten 30 Hz (iOS Low Power Mode caps requestAnimationFrame there) is not stepped down for it. Once
  60 Hz was seen, a steady 30 Hz counts as slow, because on a phone that is what missing every 60 Hz deadline
  looks like; switching Low Power Mode on mid-session therefore steps the profile down (lower cost, which is
  what that mode asks for). Limitation: a device that never reaches 60 Hz at Ultra from the very first frame
  is read as a 30 Hz display and stays on Ultra; the HUD shows it (refresh 30 Hz) and a fixed profile fixes it.
- async label batches whose shape moved before the GPU answered are discarded and read again; a failing
  fence switches that context to synchronous label reads.

Tested in `tests/test_performance.mjs`: steady 60 Hz and a moderate 22 ms load stay on Ultra with zero
changes; 40 ms frames step down; recovery waits for the hold-off; a relapse doubles it; a fixed profile never
moves. Thresholds are first guesses until device data exists.

## Measured (headless Chromium + SwiftShader, NOT a phone)

Environment: chromium 159.0.8154.6, AMD Ryzen 7 7800X3D 8-Core Processor (16 threads), linux 7.3.6-3-cachyos. CSS viewport 393 x 852, 60 frames per row, frozen lab content, fixed 60 Hz clock. `total` = CPU submit + wait for the GPU (SwiftShader). Profile: default (`auto` = Ultra here).

| Scene | DPR | Workload | Buffer | total p50 before → after (ms) | total p95 before → after (ms) | ratio p50 | uploads / readPixels / getImageData / draws per frame, before → after |
|---|---|---|---|---|---|---|---|
| mix | 1 | static | 393x852 | 65.7 → 35.6 | 73.3 → 42.0 | 0.54 | 0 / 3.333 / 1 / 1 → 0 / 3.333 / 0 / 3 |
| mix | 1 | animated | 393x852 | 69.1 → 62.4 | 75.7 → 66.3 | 0.90 | 1 / 0 / 0 / 1 → 1 / 0 / 0 / 4 |
| mix | 2 | static | 786x1704 | 268.6 → 151.3 | 289.7 → 164.8 | 0.56 | 0 / 3.333 / 1 / 1 → 0 / 3.333 / 0 / 3 |
| mix | 2 | animated | 786x1704 | 274.8 → 247.0 | 296.6 → 262.7 | 0.90 | 1 / 0 / 0 / 1 → 1 / 0 / 0 / 4 |
| mix | 3 | static | 786x1704 | 268.2 → 147.9 | 313.2 → 167.7 | 0.55 | 0 / 3.333 / 1 / 1 → 0 / 3.333 / 0 / 3 |
| mix | 3 | animated | 786x1704 | 279.9 → 248.4 | 303.6 → 258.7 | 0.89 | 1 / 0 / 0 / 1 → 1 / 0 / 0 / 4 |
| native | 1 | static | 393x852 | 66.0 → 52.1 | 73.4 → 67.7 | 0.79 | 0 / 3.333 / 1 / 1 → 0 / 3.333 / 0 / 1 |
| native | 1 | animated | 393x852 | 70.1 → 61.6 | 77.1 → 68.7 | 0.88 | 1 / 0 / 0 / 1 → 1 / 0 / 0 / 1.417 |
| native | 2 | static | 786x1704 | 268.4 → 223.5 | 287.5 → 269.7 | 0.83 | 0 / 3.333 / 1 / 1 → 0 / 3.333 / 0 / 1 |
| native | 2 | animated | 786x1704 | 283.2 → 247.3 | 306.7 → 274.4 | 0.87 | 1 / 0 / 0 / 1 → 1 / 0 / 0 / 1.417 |
| native | 3 | static | 786x1704 | 279.9 → 194.3 | 303.0 → 253.2 | 0.69 | 0 / 3.333 / 1 / 1 → 0 / 3.333 / 0 / 1 |
| native | 3 | animated | 786x1704 | 288.1 → 252.3 | 316.9 → 274.2 | 0.88 | 1 / 0 / 0 / 1 → 1 / 0 / 0 / 1.417 |

`balanced` profile, DPR 3 (same harness):

| Scene | Workload | Buffer | total p50 (ms) | p95 (ms) |
|---|---|---|---|---|
| mix | static | 629x1363 | 94.2 | 105.4 |
| mix | animated | 629x1363 | 155.7 | 163.2 |
| native | static | 629x1363 | 129.8 | 162.3 |
| native | animated | 629x1363 | 159.3 | 183.5 |

`performance` profile, DPR 3 (same harness):

| Scene | Workload | Buffer | total p50 (ms) | p95 (ms) |
|---|---|---|---|---|
| mix | static | 472x1022 | 51.9 | 55.7 |
| mix | animated | 472x1022 | 93.9 | 98.0 |
| native | static | 472x1022 | 68.5 | 93.4 |
| native | animated | 472x1022 | 97.3 | 103.8 |


Reading: static (interaction) frames get ~1.8x faster in `mix` because only the glass boxes are shaded; animated frames ~10 % (the padded boxes cover most of a phone-sized canvas, so one pass with the early-out is drawn). `getImageData` per frame drops to 0 (statistics cache, clear glass skipped). Ultra keeps 3.3 synchronous `readPixels` per frame on statistics frames by design (same-frame label contrast).

## Pixel regression

`pixel-diff-ultra.json`: 60 cases (5 scenes x light/dark x lens lift 0/0.25/1 x phone 393x852@2 and desktop 1000x620@1), Ultra vs BEFORE: **60/60 identical, max channel difference 0**, label tones identical. This full run was made before the last change (per-shape reach for `merge: 0`); a re-run after it was stopped after 9 cases (phone mix and lines: all identical), and `tests/test_performance.mjs` compares the bounded pass with an unbounded full-screen pass on every run (native, mix, two merged-bar cases, a merge-0 near-shadow case): identical. Re-run the full diff before release (command in BENCHMARKS.md). High / Balanced / Performance pixel diffs and review screenshots were NOT produced (stopped for time); Balanced / Performance differ by design (render scale, taps).

## Not verified

- Any timing on an iPhone, iPad, Mac Safari or an Android GPU. SwiftShader is a CPU rasteriser: fragment cost
  dominates there in a way it may not on a tile GPU, where bandwidth (texture upload, mip generation,
  `preserveDrawingBuffer` copies) can matter more.
- Whether Safari's canvas-to-texture upload and `generateMipmap` are the bottleneck of animated scenes on the
  phone (the HUD's uploads/s and glass CPU time will show it).
- Auto thresholds on real hardware; the async label path on WebKit (uses WebGL2 `fenceSync` /
  `getBufferSubData`, both part of WebGL2, not tested in Safari here).
