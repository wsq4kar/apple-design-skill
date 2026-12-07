// Nexus Design — performance HUD for a GlassScene (diagnostics; off unless a page mounts it).
//
//   import { mountGlassHud } from './glass-hud.js';
//   const hud = mountGlassHud(scene, { onQuality: (q) => ... });   // hud.destroy() removes it
//
// Shows page FPS, frame time with P50 / P95 / P99 over the last 600 frames, dropped frames, the glass
// engine's own frames per second and CPU time, render resolution, effective DPR, profile (and what Auto did),
// texture uploads, GL readbacks, draw calls and GPU time when EXT_disjoint_timer_query_webgl2 exists.
// "Export JSON" downloads the numbers and copies them to the clipboard, so a phone can send them on.
// While mounted it runs its own requestAnimationFrame loop to measure the page rate: unmount to stop it.

const CSS = `
.nx-hud { position: fixed; left: max(8px, env(safe-area-inset-left)); top: max(8px, env(safe-area-inset-top)); z-index: 2147483600;
  width: 236px; padding: 8px 10px 10px; border-radius: 12px; background: rgba(16,16,18,.88); color: #F2F2F7;
  font: 11px/1.35 ui-monospace, SFMono-Regular, Menlo, monospace; pointer-events: auto; -webkit-text-size-adjust: 100%; }
.nx-hud b { font-weight: 600; color: #fff; }
.nx-hud .r { display: flex; justify-content: space-between; gap: 8px; }
.nx-hud .k { color: #A1A1A6; }
.nx-hud .bad { color: #FF9F0A; }
.nx-hud hr { border: 0; border-top: 1px solid rgba(255,255,255,.14); margin: 5px 0; }
.nx-hud .act { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 7px; }
.nx-hud button, .nx-hud select { font: 600 11px/1 -apple-system, system-ui, sans-serif; color: #fff; background: rgba(255,255,255,.14);
  border: 0; border-radius: 7px; padding: 7px 9px; min-height: 28px; }
.nx-hud select { padding: 5px 6px; }
.nx-hud .note { color: #A1A1A6; margin-top: 5px; min-height: 1em; }
.nx-hud svg { display: block; width: 100%; height: 34px; margin-top: 4px; }
.nx-hud .min { padding: 2px 8px; min-height: 22px; margin-left: 6px; }
.nx-hud--min [data-k="rows"], .nx-hud--min svg, .nx-hud--min .act, .nx-hud--min .note, .nx-hud--min textarea { display: none; }
.nx-hud--min { width: auto; }
`;

const pctl = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] : NaN);

export function mountGlassHud(scene, { onQuality, title = 'Glass HUD', context = {} } = {}) {
  if (!document.getElementById('nx-hud-style')) {
    const st = document.createElement('style'); st.id = 'nx-hud-style'; st.textContent = CSS; document.head.append(st);
  }
  const box = document.createElement('section');
  box.className = 'nx-hud';
  box.setAttribute('aria-label', 'Performance HUD');
  box.innerHTML = `<div class="r"><b>${title}</b><span><span class="k" data-k="clock"></span><button type="button" class="min" data-k="min" aria-expanded="true" aria-label="Collapse HUD">–</button></span></div><div data-k="rows"></div>
    <svg viewBox="0 0 120 34" preserveAspectRatio="none" aria-hidden="true"><polyline data-k="spark" fill="none" stroke="#64D2FF" stroke-width="1"/><line x1="0" x2="120" data-k="budget" stroke="rgba(255,255,255,.35)" stroke-dasharray="2 2"/></svg>
    <div class="act"><select data-k="q" aria-label="Quality profile">${['auto', 'ultra', 'high', 'balanced', 'performance'].map((q) => `<option>${q}</option>`).join('')}</select>
    <button type="button" data-k="rec">Record 10 s</button><button type="button" data-k="exp">Export JSON</button><button type="button" data-k="reset">Reset</button></div>
    <div class="note" data-k="note" role="status"></div>`;
  document.body.append(box);
  const $ = (k) => box.querySelector(`[data-k="${k}"]`);
  const sel = $('q'); sel.value = scene.quality;
  sel.onchange = () => { scene.setQuality(sel.value); onQuality?.(sel.value); reset(); };

  const gl = scene.gl;
  let renderer = '';
  try { const ext = gl?.getExtension('WEBGL_debug_renderer_info'); renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER); } catch {}
  const gpuTimer = scene.enableGpuTimer?.(true) || false;

  let iv = [], cpu = [], gpu = [], last = 0, raf = 0, startAt = performance.now(), recording = null, frozen = null;
  let m0 = { ...scene.metrics }, t0 = performance.now(), rates = {}, dropped = 0, frames = 0, minIv = Infinity;
  const profileLog = [];
  const onProfile = (e) => { profileLog.push({ t: Math.round(performance.now() - startAt), ...e.detail }); sel.value = scene.quality; };
  scene.canvas.addEventListener('glassprofilechange', onProfile);

  function reset() { iv = []; cpu = []; gpu = []; dropped = 0; frames = 0; startAt = performance.now(); m0 = { ...scene.metrics }; t0 = startAt; frozen = null; minIv = Infinity; }

  // display refresh: the fastest of the last 120 intervals snapped to 120 / 90 / 60 / 30 Hz (30: Low Power Mode)
  function refreshMs() { const m = iv.length ? Math.min(...iv.slice(-120)) : minIv; return [8.33, 11.11, 16.67, 33.33].filter((r) => r <= m * 1.05).pop() ?? 33.33; }

  function snapshot() {
    const s = [...iv].sort((a, b) => a - b), c = [...cpu].sort((a, b) => a - b), g = [...gpu].sort((a, b) => a - b);
    const dur = (performance.now() - startAt) / 1000;
    const M = scene.metrics;
    const per = (k) => +(((M[k] ?? 0) - (m0[k] ?? 0)) / Math.max(dur, 1e-3)).toFixed(2);
    return {
      fps: +(1000 / (iv.slice(-60).reduce((a, b) => a + b, 0) / Math.max(1, iv.slice(-60).length))).toFixed(1),
      frame_ms: { last: +(iv.at(-1) ?? NaN).toFixed(2), p50: +pctl(s, 0.5).toFixed(2), p95: +pctl(s, 0.95).toFixed(2), p99: +pctl(s, 0.99).toFixed(2), samples: s.length },
      refresh_ms: refreshMs(), dropped_frames: dropped, page_frames: frames,
      engine: { frames_per_s: per('frames'), cpu_ms: { p50: +pctl(c, 0.5).toFixed(3), p95: +pctl(c, 0.95).toFixed(3), p99: +pctl(c, 0.99).toFixed(3) },
        gpu_ms: g.length ? { p50: +pctl(g, 0.5).toFixed(3), p95: +pctl(g, 0.95).toFixed(3) } : null,
        uploads_per_s: per('uploads'), readbacks_per_s: per('readbacks'), async_readbacks_per_s: per('asyncReadbacks'), stat_reads_per_s: per('statReads'),
        draws_per_frame: +(((M.draws - m0.draws) / Math.max(1, M.frames - m0.frames))).toFixed(2), full_frames: M.fullFrames - m0.fullFrames, partial_frames: M.partialFrames - m0.partialFrames },
      render: { canvas: [scene.canvas.width, scene.canvas.height], css: [scene.canvas.clientWidth, scene.canvas.clientHeight], effective_dpr: +(scene.dpr || 0).toFixed(3), device_dpr: devicePixelRatio },
      quality: scene.quality, profile: scene.profile, seconds: +dur.toFixed(1),
    };
  }

  function exportJson() {
    const data = {
      kind: 'nexus-glass-hud', version: 1, exported: new Date().toISOString(), url: location.href,
      device: { userAgent: navigator.userAgent, platform: navigator.platform, screen: [screen.width, screen.height], viewport: [innerWidth, innerHeight], dpr: devicePixelRatio,
        hardwareConcurrency: navigator.hardwareConcurrency ?? null, renderer, gpuTimer },
      reduced: { motion: matchMedia('(prefers-reduced-motion: reduce)').matches, transparency: matchMedia('(prefers-reduced-transparency: reduce)').matches },
      context, result: frozen || snapshot(), recorded: !!frozen, profileChanges: profileLog, autoLog: scene._auto?.log ?? [],
      frame_intervals_ms: iv.map((x) => +x.toFixed(2)), engine_cpu_ms: cpu.map((x) => +x.toFixed(3)),
    };
    const text = JSON.stringify(data, null, 1);
    const name = `glass-hud-${(context.scene || 'scene')}-${Date.now()}.json`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    const note = $('note');
    note.textContent = `Download of ${name} started`;
    // the clipboard needs a secure context (https or localhost); over plain-HTTP LAN show the JSON to select
    const showText = () => {
      let ta = box.querySelector('textarea');
      if (!ta) { ta = document.createElement('textarea'); ta.readOnly = true; ta.rows = 6; ta.setAttribute('aria-label', 'Exported JSON'); ta.style.cssText = 'width:100%;margin-top:6px;font:10px/1.3 ui-monospace,monospace;color:#fff;background:#000;border:0;border-radius:6px'; box.append(ta); }
      ta.value = text; ta.focus(); ta.select();
      note.textContent = `Download of ${name} started; clipboard unavailable here: the JSON is selected below`;
    };
    if (navigator.clipboard?.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(() => { note.textContent = `Download of ${name} started; JSON copied to the clipboard`; }, showText);
    } else showText();
    return data;
  }

  $('exp').onclick = exportJson;
  $('min').onclick = () => { const m = box.classList.toggle('nx-hud--min'); $('min').setAttribute('aria-expanded', String(!m)); $('min').textContent = m ? '+' : '–'; };
  $('reset').onclick = () => { reset(); $('note').textContent = 'Reset'; };
  $('rec').onclick = () => {
    reset(); recording = performance.now() + 10000; $('note').textContent = 'Recording 10 s: use the page normally';
  };

  let lastMetricsFrames = scene.metrics.frames, paintAt = 0;
  const loop = (t) => {
    raf = requestAnimationFrame(loop);
    if (last) {
      const d = t - last;
      if (d < 1000) {
        iv.push(d); frames++; minIv = Math.min(minIv, d);
        if (d > refreshMs() * 1.5) dropped += Math.max(1, Math.round(d / refreshMs()) - 1);
        if (iv.length > 600) iv.shift();
      }
    }
    last = t;
    const M = scene.metrics;
    if (M.frames !== lastMetricsFrames) {
      lastMetricsFrames = M.frames;
      cpu.push(M.cpuMs); if (cpu.length > 600) cpu.shift();
      if (M.gpuMs != null) { gpu.push(M.gpuMs); if (gpu.length > 600) gpu.shift(); }
    }
    if (recording && t >= recording) { recording = null; frozen = snapshot(); $('note').textContent = 'Recorded: Export JSON to send it'; }
    if (t - paintAt < 250) return;   // repaint the panel 4x per second: the HUD must not be the load
    paintAt = t;
    const S = frozen || snapshot();
    const bad = (v, lim) => (v > lim ? ' class="bad"' : '');
    const rows = [
      ['FPS', `<b${bad(1000 / Math.max(S.fps, 1), S.refresh_ms * 1.25)}>${S.fps}</b> (refresh ${(1000 / S.refresh_ms).toFixed(0)} Hz)`],
      ['frame', `${S.frame_ms.last} ms`],
      ['P50 P95 P99', `<span${bad(S.frame_ms.p95, S.refresh_ms * 1.5)}>${S.frame_ms.p50} / ${S.frame_ms.p95} / ${S.frame_ms.p99}</span>`],
      ['dropped', `<span${bad(S.dropped_frames, 0)}>${S.dropped_frames}</span> / ${S.page_frames}`],
      ['glass fps', `${S.engine.frames_per_s}`],
      ['glass CPU', `${S.engine.cpu_ms.p50} / ${S.engine.cpu_ms.p95} ms`],
      ['GPU', S.engine.gpu_ms ? `${S.engine.gpu_ms.p50} / ${S.engine.gpu_ms.p95} ms` : (gpuTimer ? 'waiting' : 'n/a (no timer query)')],
      ['render', `${S.render.canvas.join('x')} @ ${S.render.effective_dpr}x (device ${S.render.device_dpr}x)`],
      ['profile', `<b>${S.profile}</b>${S.quality === 'auto' ? ' (auto)' : ''}`],
      ['uploads/s', `${S.engine.uploads_per_s}`],
      ['readbacks/s', `${S.engine.readbacks_per_s} · ${S.engine.async_readbacks_per_s} async · ${S.engine.stat_reads_per_s} 2D`],
      ['draws/frame', `${S.engine.draws_per_frame} (${S.engine.partial_frames} partial)`],
    ];
    $('rows').innerHTML = rows.map(([k, v]) => `<div class="r"><span class="k">${k}</span><span>${v}</span></div>`).join('');
    $('clock').textContent = recording ? `rec ${((recording - t) / 1000).toFixed(0)} s` : box.classList.contains('nx-hud--min') ? `${S.fps} fps · ${S.profile}` : `${S.seconds} s`;
    const tail = iv.slice(-120), max = Math.max(S.refresh_ms * 3, ...tail);
    $('spark').setAttribute('points', tail.map((v, i) => `${(i / 119) * 120},${34 - (v / max) * 34}`).join(' '));
    const by = 34 - (S.refresh_ms * 1.5 / max) * 34; $('budget').setAttribute('y1', by); $('budget').setAttribute('y2', by);
  };
  raf = requestAnimationFrame(loop);

  return {
    el: box, snapshot, exportJson, reset,
    destroy() { cancelAnimationFrame(raf); scene.canvas.removeEventListener('glassprofilechange', onProfile); scene.enableGpuTimer?.(false); box.remove(); },
  };
}
