# Roadmap

Ordered by value. "Measured" means measured; anything else is a hypothesis to test first.

## Next

1. **Real-device numbers.** Open the Glass Lab with `?hud=1` on an iPhone (Safari) in the `mix` and `native`
   scenes, use "Record 10 s" then "Export JSON" for each profile, and commit the files to `docs/perf/device/`.
   Nothing in `docs/perf/` so far was measured on a phone (see `docs/BENCHMARKS.md`).
2. **Tune Auto on the device data.** Thresholds (`AUTO` in `nexus-glass.js`: window 60 frames, down at p90 >
   1.5 x refresh, up at p90 < 1.15 x refresh, 4 s hold-off doubling after a relapse) are first guesses.
3. **Cheaper mip chain for animated sources** (Balanced / Performance only): upload the source at half
   resolution or build fewer mip levels when the source changes every frame. Must be measured on Safari,
   where canvas-to-texture upload cost is unknown.
4. **`preserveDrawingBuffer: false`** for pages that never read the canvas back: saves a copy per frame on
   tile GPUs, but partial redraws then need a full frame every time. Needs an option and a device measurement.
5. **Tighter reach for merged shapes**: with `merge > 0` every box still gets the blended worst case (the
   native scene pads every control by the tab bar's lifted shadow); a per-cluster bound would cut that.

## Later

- WebGPU backend behind the same `GlassScene` API (same optics, compute-based frost).
- Video and camera sources: upload only on `requestVideoFrameCallback`.
- Remove the v2 baseline engine (`examples/glass-bench/baseline-v2/`) once nobody compares against it.
- Bundle-free npm package of `components/liquid-glass/` with types.

## Done (this round)

- Bounded optics pass, partial redraws, async label readback for lower profiles, statistics cache,
  `texSubImage2D` reuse, offscreen / hidden-tab deferral, context-loss recovery test.
- Quality profiles (Auto, Ultra, High, Balanced, Performance) with an Auto controller on measured frame times.
- Performance HUD in the Glass Lab with JSON export; reproducible benchmark and pixel-diff scripts.
- `glass-embed.js` + portfolio demo; CI workflow.
