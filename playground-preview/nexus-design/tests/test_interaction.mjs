// Interaction + accessibility behaviour tests for the examples (headless Chromium).
// Verifies with real input events what screenshots alone cannot show, and saves evidence screenshots:
//   settings: focus ring, search + empty state, push navigation, row-label switches, Liquid Glass
//   slider, appearance choice, alert inert/focus/Escape, accessible names, reflow at 320 px and 200%.
//   maps: search focus expands the panel, Escape collapses it, icon-only buttons have names,
//   no horizontal overflow at 320 px.
// Run: node tests/test_interaction.mjs [--evidence DIR]
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evIdx = process.argv.indexOf('--evidence');
const EVIDENCE = evIdx > 0 ? path.resolve(process.argv[evIdx + 1]) : null;
if (EVIDENCE) fs.mkdirSync(EVIDENCE, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
let failures = 0;
const check = (name, cond, detail = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`); if (!cond) failures++; };
const shot = async (page, name) => { if (EVIDENCE) await page.screenshot({ path: path.join(EVIDENCE, `${name}.png`) }); };

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  // ---------------------------------------------------------------- settings
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await page.goto(`${base}/examples/settings/index.html`);
    await page.waitForSelector('html[data-ready="true"]');

    const unnamed = await page.evaluate(() => [...document.querySelectorAll('button, a[href], input')]
      .filter((el) => !(el.getAttribute('aria-label') || el.textContent.trim() || el.labels?.length || el.closest('label')))
      .map((el) => el.outerHTML.slice(0, 80)));
    check('settings: every control has an accessible name', unnamed.length === 0, unnamed.join(' | '));

    await page.keyboard.press('Tab');
    await page.waitForTimeout(150);
    const focused = await page.evaluate(() => { const a = document.activeElement; const cs = getComputedStyle(a); return { tag: a.tagName, outline: cs.outlineStyle, width: parseFloat(cs.outlineWidth) }; });
    check('settings: Tab shows a visible focus ring', focused.outline !== 'none' && focused.width >= 2, JSON.stringify(focused));
    await shot(page, 'settings-keyboard-focus');

    await page.fill('#q', 'wi-fi');
    check('settings: search filters rows', (await page.locator('#groups .nx-row:visible').count()) === 1);
    await page.fill('#q', 'zzzz');
    check('settings: search shows an empty state', await page.isVisible('#none'));
    await shot(page, 'settings-search-empty');
    await page.fill('#q', '');

    await page.click('#to-appearance');
    check('settings: Appearance pushes and focuses Back', (await page.evaluate(() => document.activeElement.hasAttribute('data-back'))) && await page.isVisible('#appearance'));
    const before = await page.isChecked('#bold');
    await page.click('text=Bold Text');
    check('settings: clicking the row label toggles the switch', (await page.isChecked('#bold')) !== before);
    await page.click('text=Bold Text');
    await page.click('[data-go="glass"]');
    check('settings: Liquid Glass row pushes the Liquid Glass page', await page.isVisible('#glass-page'));
    const tint = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--nx-dg-tint-min') + getComputedStyle(document.documentElement).getPropertyValue('--nx-glass-regular-tint'));
    const t0 = await tint();
    await page.fill('#glass', '95');
    check('settings: Liquid Glass slider changes the material', (await tint()) !== t0);
    check('settings: slider value reads Tinted', (await page.textContent('#glass-value')) === 'Tinted');
    await shot(page, 'settings-liquid-glass');
    await page.keyboard.press('Escape');
    check('settings: Escape returns to Appearance', await page.isVisible('#appearance'));
    await page.click('input[name=ap][value=dark]');
    check('settings: choosing Dark switches the appearance', (await page.getAttribute('html', 'data-theme')) === 'dark');

    await page.click('#reset');
    const st = await page.evaluate(() => ({ inert: document.getElementById('appearance').inert, focus: document.activeElement.id }));
    check('settings: alert makes background inert and focuses Cancel', st.inert === true && st.focus === 'cancel', JSON.stringify(st));
    await page.waitForTimeout(300);
    await shot(page, 'settings-alert-focus');
    await page.keyboard.press('Escape');
    const after = await page.evaluate(() => ({ inert: document.getElementById('appearance').inert, focus: document.activeElement.id }));
    check('settings: Escape closes alert and returns focus', after.inert === false && after.focus === 'reset', JSON.stringify(after));
    await page.keyboard.press('Escape');
    check('settings: Escape goes back to the root screen', await page.isVisible('#home'));

    // HIG Materials: a toggle takes on Liquid Glass while it is activated, and only then
    await page.goto(`${base}/examples/settings/index.html?view=appearance`);
    await page.waitForSelector('html[data-ready="true"]', { state: 'attached' });
    let sw = await page.locator('#auto').boundingBox();
    const wasOn = await page.evaluate(() => document.getElementById('auto').checked);
    await page.mouse.move(sw.x + 10, sw.y + sw.height / 2); await page.mouse.down(); await page.waitForTimeout(250);
    const pressed = await page.evaluate(() => ({ on: document.getElementById('auto').classList.contains('nx-live-on'), shown: document.querySelector('.nx-live-glass')?.style.opacity }));
    check('settings: pressed switch shows the glass lens', pressed.on && pressed.shown === '1', JSON.stringify(pressed));
    await page.mouse.move(sw.x + (wasOn ? 4 : sw.width - 4), sw.y + sw.height / 2, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(900);
    const done = await page.evaluate(() => ({ checked: document.getElementById('auto').checked, on: document.getElementById('auto').classList.contains('nx-live-on'), shown: document.querySelector('.nx-live-glass')?.style.opacity }));
    check('settings: dragging the lens across toggles once, then the plain thumb returns', done.checked === !wasOn && !done.on && done.shown === '0', JSON.stringify(done));
    // a plain tap toggles and leaves no lens behind; scrolling during a press drops the lens at once
    for (const tap of [1, 2]) {
      const beforeTap = await page.isChecked('#auto');
      await page.mouse.click(sw.x + sw.width / 2, sw.y + sw.height / 2); await page.waitForTimeout(900);
      const t = await page.evaluate(() => ({ checked: document.getElementById('auto').checked, on: document.getElementById('auto').classList.contains('nx-live-on'), shown: document.querySelector('.nx-live-glass')?.style.opacity }));
      check(`settings: tap ${tap} toggles and the lens is gone`, t.checked === !beforeTap && !t.on && t.shown === '0', JSON.stringify(t));
    }
    // Emulate sparse animation frames without delaying native click or timeout delivery.
    await page.evaluate(() => {
      const pending = new Map();
      let id = 0;
      window.requestAnimationFrame = (callback) => {
        const key = ++id;
        pending.set(key, setTimeout(() => {
          pending.delete(key);
          callback(performance.now());
        }, 200));
        return key;
      };
      window.cancelAnimationFrame = (key) => { clearTimeout(pending.get(key)); pending.delete(key); };
    });
    try {
      const beforeTap = await page.isChecked('#auto');
      await page.mouse.click(sw.x + sw.width / 2, sw.y + sw.height / 2);
      await page.waitForTimeout(900);
      const lensHidden = await page.locator('.nx-live-glass').evaluate((lens) => lens.style.opacity === '0');
      check('settings: slow frames still restore the native switch after a tap',
        (await page.isChecked('#auto')) === !beforeTap &&
        !(await page.locator('#auto').evaluate((el) => el.classList.contains('nx-live-on'))) && lensHidden);
    } finally {
      // The next navigation resets the page and any queued synthetic frames.
      await page.goto(`${base}/examples/settings/index.html?view=appearance`);
      await page.waitForSelector('html[data-ready="true"]', { state: 'attached' });
      sw = await page.locator('#auto').boundingBox();
    }
    await page.mouse.move(sw.x + 10, sw.y + sw.height / 2); await page.mouse.down(); await page.waitForTimeout(150);
    await page.evaluate(() => { document.body.style.minHeight = '3000px'; scrollBy(0, 40); });
    await page.waitForTimeout(100);
    const scrolled = await page.evaluate(() => ({ on: document.getElementById('auto').classList.contains('nx-live-on'), shown: document.querySelector('.nx-live-glass')?.style.opacity }));
    await page.mouse.up(); await page.evaluate(() => { scrollTo(0, 0); document.body.style.minHeight = ''; });
    check('settings: scrolling during a press drops the lens', !scrolled.on && scrolled.shown === '0', JSON.stringify(scrolled));
    await page.waitForTimeout(300);
    // glass lab: mobile layout, accessibility names, slider ranges, photo scene, static scenes stay still
    {
      const lab = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
      await lab.goto(`${base}/examples/glass-bench/lab.html?scene=mix`);
      await lab.waitForSelector('html[data-ready="true"]', { state: 'attached' });
      const hit = await lab.evaluate(() => [...document.querySelectorAll('#tabs svg')].map((n) => { const r = n.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && !t.closest('#ctl'); }));
      check('lab: tab icons are not covered by the controls panel at 390 px', hit.every(Boolean), JSON.stringify(hit));
      const ov = await lab.evaluate(() => { const a = document.getElementById('pill').getBoundingClientRect(), b = document.getElementById('lens').getBoundingClientRect(); return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)); });
      check('lab: Clear pill and lens do not overlap at 390 px', ov === 0, `${ov.toFixed(0)} px2`);
      const names = await lab.evaluate(() => ({ selects: [...document.querySelectorAll('#ctl select')].every((x) => x.getAttribute('aria-label')), tabs: [...document.querySelectorAll('#tabs [role=tab]')].length, buttons: [...document.querySelectorAll('.ui [role=button]')].every((x) => x.tabIndex === 0 && x.getAttribute('aria-label')) }));
      check('lab: selects named, tablist has tab children, glass shapes are focusable buttons', names.selects && names.tabs === 4 && names.buttons, JSON.stringify(names));
      const gap = await lab.evaluate(() => { const m = window.__material.optics.gap; const r = [...document.querySelectorAll('#sliders input')].find((i) => i.parentElement.textContent.includes('air gap')); return { gap: m, max: +r.max, shown: +r.value }; });
      check('lab: air gap preset is reachable by its slider', gap.gap <= gap.max && Math.abs(gap.shown - gap.gap) < 0.01, JSON.stringify(gap));
      await lab.close();
      const nat = await browser.newPage({ viewport: { width: 420, height: 460 } });
      await nat.goto(`${base}/examples/glass-bench/lab.html?scene=native&panel=0`);
      await nat.waitForSelector('html[data-ready="true"]', { state: 'attached' });
      const now = await nat.evaluate(() => document.getElementById('panel').getAttribute('aria-valuenow'));
      check('lab: Stepped slider reports aria-valuenow before the first input', now !== null && now !== '', String(now));
      await nat.close();
      const still = await browser.newPage({ viewport: { width: 600, height: 400 } });
      await still.goto(`${base}/examples/glass-bench/lab.html?scene=lines&panel=0`);
      await still.waitForSelector('html[data-ready="true"]', { state: 'attached' });
      await still.evaluate(() => { window.__draws = 0; const gl = window.__scene.gl; const o = gl.drawArrays.bind(gl); gl.drawArrays = (...a) => { window.__draws++; return o(...a); }; });
      await still.waitForTimeout(1000);
      const draws = await still.evaluate(() => window.__draws);
      check('lab: a static scene does not redraw every frame', draws <= 3, `${draws} draws in 1 s`);
      await still.close();
    }
    await page.click('#reset');
    const btn = await page.locator('#confirm').boundingBox();
    await page.mouse.move(btn.x + btn.width / 2, btn.y + btn.height / 2); await page.mouse.down(); await page.waitForTimeout(200);
    const grown = await page.evaluate(() => getComputedStyle(document.getElementById('confirm')).scale);
    await page.mouse.move(4, 4); await page.mouse.up();
    check('settings: alert button grows under the finger', grown !== 'none' && parseFloat(grown) > 1.01, grown);
    await page.keyboard.press('Escape');

    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(300);
    const lastRow = await page.evaluate(() => { const rows = [...document.querySelectorAll('#groups .nx-row')]; return { rowBottom: rows.at(-1).getBoundingClientRect().bottom, searchTop: document.querySelector('.dock .nx-search').getBoundingClientRect().top }; });
    check('settings: last row scrolls fully above the search bar', lastRow.rowBottom <= lastRow.searchTop, JSON.stringify(lastRow));
    await shot(page, 'settings-scrolled-end');
    await page.close();

    for (const [label, vp, zoom] of [['reflow-320', { width: 320, height: 700 }, 1], ['zoom-200', { width: 1280, height: 900 }, 2]]) {
      for (const view of ['', '?view=appearance']) {
        const p2 = await browser.newPage({ viewport: vp, deviceScaleFactor: 2 });
        await p2.goto(`${base}/examples/settings/index.html${view}`);
        await p2.waitForSelector('html[data-ready="true"]');
        await p2.evaluate((z) => { document.documentElement.style.zoom = z; }, zoom);
        await p2.waitForTimeout(200);
        const overflow = await p2.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        const clipped = await p2.evaluate(() => [...document.querySelectorAll('.nx-row__title')].filter((el) => el.offsetParent && el.scrollWidth > el.clientWidth + 1 && !el.closest('.account')).map((el) => el.textContent.trim()));
        const name = `${label}${view ? '-appearance' : ''}`;
        check(`settings ${name}: no horizontal overflow`, !overflow);
        check(`settings ${name}: row titles not truncated`, clipped.length === 0, clipped.join(', '));
        await shot(p2, `settings-${name}`);
        await p2.close();
      }
    }
  }
  // ---------------------------------------------------------------- maps
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await page.goto(`${base}/examples/maps-glass/index.html`);
    await page.waitForSelector('html[data-ready="true"]');
    const unnamed = await page.evaluate(() => [...document.querySelectorAll('button, a[href], input')]
      .filter((el) => !(el.getAttribute('aria-label') || el.textContent.trim() || el.placeholder))
      .map((el) => el.outerHTML.slice(0, 80)));
    check('maps: every control has an accessible name', unnamed.length === 0, unnamed.join(' | '));
    await page.focus('#q');
    check('maps: focusing search expands the panel', (await page.getAttribute('#panel', 'data-expanded')) === 'true');
    await page.waitForFunction(() => document.getElementById('panel').getBoundingClientRect().height > 300, null, { timeout: 4000 });
    await shot(page, 'maps-search-focused');
    await page.keyboard.press('Escape');
    check('maps: Escape collapses the panel', (await page.getAttribute('#panel', 'data-expanded')) === 'false');
    // wait for the spring transition to settle (state-based, not a fixed sleep)
    const collapsed = await page.waitForFunction(() => document.getElementById('panel').getBoundingClientRect().height < 60, null, { timeout: 4000 }).then(() => true, () => false);
    check('maps: panel returned to collapsed geometry', collapsed);
    await page.close();
    const p2 = await browser.newPage({ viewport: { width: 320, height: 640 }, deviceScaleFactor: 2 });
    await p2.goto(`${base}/examples/maps-glass/index.html?expanded=1`);
    await p2.waitForSelector('html[data-ready="true"]');
    await p2.waitForTimeout(900);
    check('maps reflow-320: no horizontal overflow', !(await p2.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)));
    await shot(p2, 'maps-reflow-320-expanded');
    await p2.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(failures ? `\n${failures} interaction check(s) failed` : '\nall interaction checks passed');
process.exit(failures ? 1 : 0);
