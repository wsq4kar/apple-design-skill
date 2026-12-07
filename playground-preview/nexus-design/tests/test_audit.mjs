import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexus-audit-regression-'));
try {
  const page = path.join(tmp, 'index.html');
  fs.writeFileSync(page, `<!doctype html><html data-ready="true"><meta charset="utf-8">
    <style>
      body { background: white; font-family: sans-serif; margin: 20px; }
      p { color: #888; margin: 16px 0; }
      .outer { width: 200px; padding: 16px; border-radius: 24px; background: #ddd; margin: 8px 0; }
      .inner { height: 56px; border-radius: 8px; background: white; }
      #wide { border-bottom-right-radius: 20px; }
      #tight { border-top-left-radius: 2px; }
      #capsule { border-radius: 9999px; }
    </style>
    <p style="font-size:20px">ordinary small</p>
    <p style="font-size:24px">ordinary large</p>
    <p style="font-size:16px;font-weight:700">bold small</p>
    <p style="font-size:19px;font-weight:700">bold large</p>
    <div class="outer"><div class="inner" id="good"></div></div>
    <div class="outer"><div class="inner" id="wide"></div></div>
    <div class="outer"><div class="inner" id="tight"></div></div>
    <div class="outer"><div class="inner" id="capsule"></div></div>
  `);
  execFileSync(process.execPath, ['scripts/visual_audit.mjs', page, '--root', tmp, '--out', tmp,
    '--viewports', 'mobile', '--schemes', 'light', '--states', 'default', '--dpr', '1'], { stdio: 'inherit' });
  const { runs } = JSON.parse(fs.readFileSync(path.join(tmp, 'report.json')));
  const findings = runs[0].findings;
  const contrast = findings.filter(({ kind }) => kind === 'contrast');
  assert.deepEqual(contrast.map(({ text, required }) => [text, required]), [
    ['ordinary small', 4.5], ['bold small', 4.5],
  ]);
  assert.deepEqual(findings.filter(({ kind }) => kind === 'nonconcentric-corner')
    .map(({ el, corner, expected }) => [el, corner, expected]), [
    ['#wide', 'bottom-right', [8, 8]], ['#tight', 'top-left', [8, 8]],
  ]);
  console.log('audit contrast thresholds and nested corners passed');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
