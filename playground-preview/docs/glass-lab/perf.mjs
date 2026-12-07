// Relative frame cost of the v2 baseline and the current engine on the lab's mix scene.
// SwiftShader is a CPU rasteriser: compare the ratio, not the milliseconds.   node docs/glass-lab/perf.mjs
import { createRequire } from 'node:module'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(path.join(ROOT, 'nexus-design', 'package.json'))('playwright');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const d = fs.readFileSync(f); s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); s.end(d); } catch { s.writeHead(404); s.end(); } });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const res = { v2: [], v3: [] };
for (const engine of ['v2', 'v3', 'v2', 'v3']) {
  const p = await b.newPage({ viewport: { width: 1000, height: 620 }, deviceScaleFactor: 1 });
  await p.goto(`http://127.0.0.1:${srv.address().port}/nexus-design/examples/glass-bench/lab.html?engine=${engine}&scene=mix&t=4000&panel=0`);
  await p.waitForSelector('html[data-ready]', { state: 'attached' }); await p.waitForTimeout(500);
  res[engine].push(await p.evaluate(() => { const s = window.__scene, gl = s.gl, px = new Uint8Array(4), N = 30; const t = performance.now();
    for (let i = 0; i < N; i++) { s._dirtySource = false; s._frame(performance.now()); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
    return (performance.now() - t) / N; }));
  await p.close();
}
await b.close(); srv.close();
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
console.log(JSON.stringify({ v2_ms: +avg(res.v2).toFixed(1), v3_ms: +avg(res.v3).toFixed(1), ratio: +(avg(res.v3) / avg(res.v2)).toFixed(3) }));
