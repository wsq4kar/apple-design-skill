# Benchmarks: how to measure the glass engine

Two kinds of numbers exist, and they must never be mixed up:

| Kind | Where | What it is good for |
|---|---|---|
| **Desktop, headless** | `nexus-design/scripts/bench_glass.mjs`, Chromium + SwiftShader (CPU rasteriser) | BEFORE / AFTER ratios of the same code paths, call counts (uploads, readbacks, draws). **Not** phone performance. |
| **Device** | Glass Lab with `?hud=1` on the real phone, "Export JSON" | What the owner actually sees: frame times, dropped frames, profile Auto picked. |

`docs/perf/` holds the raw JSON of both kinds. Every file says in its `environment` (or `device`) block
where it was measured. As of this writing **no device numbers exist yet**.

## 1. Headless benchmark (reproducible)

```sh
cd nexus-design
npm ci && npx playwright install chromium

# AFTER: the working tree
node scripts/bench_glass.mjs --label after --out ../docs/perf/after-swiftshader.json

# BEFORE: any other checkout, measured by the same harness
git archive <commit> | tar -x -C /tmp/glass-before
node scripts/bench_glass.mjs --root /tmp/glass-before --label before --out ../docs/perf/before-swiftshader.json
```

Options: `--frames 120` (per workload), `--scenes mix,native`, `--dprs 1,2,3`, `--quality ultra|high|...`
(passed to the lab as `?quality=`; an engine without profiles ignores it).

What the harness does, per scene and device pixel ratio (CSS viewport 393 x 852, the iPhone 17 Pro class):

1. Loads `examples/glass-bench/lab.html?engine=v3&scene=<scene>&t=4000&panel=0`: frozen content, no lab
   animation loop, no controls.
2. Drives `GlassScene._frame(t)` itself with a fixed 60 Hz clock (`t += 16.67`), so springs, the 100 ms
   statistics throttle and the label readback cadence are identical between runs and between engines.
3. Two workloads:
   - `static`: the source does not change; the selection lens lift oscillates (interaction frames).
   - `animated`: the source is re-uploaded every frame (like the lab's `mix` scene or a video).
4. Per frame: `cpu_ms` (performance.now around `_frame`: JS + command submission), `total_ms` (`cpu_ms` plus a
   1x1 `readPixels` that waits for the GPU to finish the frame), `gpu_ms` when
   `EXT_disjoint_timer_query_webgl2` exists (not in SwiftShader).
5. Counts per frame by wrapping the context: texture uploads (`texImage2D` / `texSubImage2D`),
   `generateMipmap`, GL `readPixels` (minus the harness's own sync read), 2D `getImageData`, draw calls.

The engine caps the drawing buffer at DPR 2 (as before), so DPR 2 and DPR 3 render the same number of pixels;
both are kept in the table to show exactly that.

## 2. Pixel regression (Ultra must equal BEFORE)

```sh
node scripts/glass_pixel_diff.mjs --a /tmp/glass-before --b .. --qb ultra --out ../docs/perf/pixel-diff-ultra.json --fail-on-diff
```

Scenes `mix, lines, text, map, native` x backgrounds `light, dark` x selection-lens lift `0, 0.25, 1` x
viewports `phone` (393 x 852 at DPR 2) and `desktop` (1000 x 620 at DPR 1): 60 cases. Each case renders 40
frames on a fixed clock and reads the whole drawing buffer. The report lists differing pixels, the maximum
channel difference, a histogram and whether the label tones match. `--qb balanced --shots <dir>` also writes
page screenshots for visual review of a lower profile.

`tests/test_performance.mjs` (part of `npm test` and CI) additionally checks, on every run, that the bounded
pass equals an unbounded single full-screen pass and that partial redraws equal a full frame.

## 3. On the iPhone (the numbers that matter)

From the Mac or PC on the same Wi-Fi (no Apple fonts are needed for timing; they are optional):

```sh
cd nexus-design
python3 scripts/serve_lan.py            # prints http://<lan-ip>:8080/...
```

On the iPhone, in Safari:

1. Open `http://<lan-ip>:8080/examples/glass-bench/lab.html?scene=mix&hud=1`
   (or the published lab: `https://wsq4kar.github.io/apple-design-skill/nexus-design/examples/glass-bench/lab.html?engine=v3&scene=mix&hud=1`).
2. Wait 5 s, tap **Record 10 s**. For the `native` scene, drag the slider thumbs and the tab lens during
   the 10 s (a static scene renders nothing unless something moves).
3. Tap **Export JSON**. The file downloads (Safari asks where to save it); on HTTPS (GitHub Pages) the JSON is
   also copied to the clipboard. Over plain-HTTP LAN the clipboard is not available, so the HUD shows the
   JSON selected in a text box: use Share or Copy from there.
4. Repeat with the profile selector in the HUD set to `ultra`, `high`, `balanced`, `performance` and `auto`
   (the selector keeps `?quality=` in the URL), and in Low Power Mode if that matters.
5. Send the files or commit them to `docs/perf/device/` with the iOS version in the file name.

What the HUD shows: page FPS and the display refresh it detected, last frame time, P50 / P95 / P99 over the
last 600 frames, dropped frames (intervals longer than 1.5 refresh periods), the engine's own frames per second
and CPU time per frame (includes synchronous label readback stalls on Ultra), GPU time (only where the timer
query extension exists; Safari does not expose it), drawing-buffer size, effective DPR, requested quality and
the profile in effect, texture uploads per second, synchronous / asynchronous readbacks and statistics reads
per second, draw calls per frame and how many frames were partial redraws. The export adds the user agent,
screen, DPR, GPU renderer string, reduced-motion / reduced-transparency state, every Auto profile change with
its reason, and the raw frame intervals.

The HUD runs its own requestAnimationFrame loop to measure the page rate and repaints its panel four times a
second; close it (Controls -> Performance HUD, or drop `hud=1`) for screenshots.
