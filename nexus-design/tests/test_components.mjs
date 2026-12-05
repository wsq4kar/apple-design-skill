// Behaviour of the iOS 27 components in examples/components (keyboard, focus, dialogs, live regions).
import { chromium } from 'playwright';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => { const f = path.join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const d = fs.readFileSync(f); s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); s.end(d); } catch { s.writeHead(404); s.end(); } });
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
let failures = 0;
const check = (n, c, d = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${n}${d ? ' — ' + d : ''}`); if (!c) failures++; };
const b = await chromium.launch();
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(`http://127.0.0.1:${srv.address().port}/examples/components/index.html`);
  await p.waitForSelector('html[data-ready]', { state: 'attached' });
  const ev = (f) => p.evaluate(f);
  // sheet
  await p.focus('#open-sheet'); await p.keyboard.press('Enter');
  check('sheet opens modal', await ev(() => document.getElementById('sheet').open && document.getElementById('sheet').matches(':modal')));
  await p.focus('.nx-sheet__grabber'); await p.keyboard.press('ArrowUp');
  check('grabber ArrowUp -> large detent', await ev(() => document.getElementById('sheet').dataset.detent) === 'large');
  await p.keyboard.press('Escape');
  check('Escape closes sheet and focus returns to opener', await ev(() => !document.getElementById('sheet').open && document.activeElement.id === 'open-sheet'));
  // alert
  await p.focus('#open-alert'); await p.keyboard.press('Enter');
  check('alert is an alertdialog with focus on Cancel', await ev(() => document.getElementById('alert').getAttribute('role') === 'alertdialog' && document.activeElement.dataset.value === 'cancel'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(50);
  check('Escape cancels alert', await ev(() => document.getElementById('alert-result').textContent) === 'Cancelled');
  // menu
  await p.focus('#more'); await p.keyboard.press('ArrowDown');
  check('menu opens on ArrowDown, focus on first item, aria-expanded', await ev(() => document.getElementById('more-menu').matches(':popover-open') && document.activeElement.dataset.value === 'name' && document.getElementById('more').getAttribute('aria-expanded') === 'true'));
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
  check('Enter selects radio item, closes, returns focus', await ev(() => document.querySelector('[data-value="date"]').getAttribute('aria-checked') === 'true' && !document.getElementById('more-menu').matches(':popover-open') && document.activeElement.id === 'more'));
  // stepper
  const st = '.nx-stepper';
  for (let i = 0; i < 15; i++) await p.click(`${st} button:last-of-type`, { force: true }).catch(() => {});
  check('stepper clamps at max and disables +', await ev(() => { const s = document.querySelector('.nx-stepper'); return s.dataset.value === '12' && s.querySelectorAll('button')[1].disabled; }));
  // page control
  await p.focus('.nx-page-control button[aria-current="true"]'); await p.keyboard.press('ArrowRight');
  check('page control ArrowRight moves page', await ev(() => document.getElementById('page').textContent) === 'Page 2');
  // nav bar collapse
  await ev(() => scrollTo(0, 400)); await p.waitForTimeout(200);
  check('large title collapses into the nav bar on scroll', await ev(() => document.querySelector('.nx-navbar').dataset.collapsed) === 'true');
  // toast
  await ev(() => scrollTo(0, 0)); await p.click('#open-toast'); await p.waitForTimeout(100);
  check('banner is announced (role=status, polite)', await ev(() => { const h = document.querySelector('.nx-toast-host'); return h && h.getAttribute('role') === 'status' && h.textContent.includes('Workout saved'); }));
  // field clear + validation
  await p.click('#email'); await p.keyboard.type('example.com');
  check('valid email clears the error', await ev(() => document.getElementById('email').getAttribute('aria-invalid') === 'false' && document.getElementById('email-err').hidden));
  check('no page errors', errs.length === 0, errs.join('; '));
} finally { await b.close(); srv.close(); }
console.log(failures ? `\n${failures} check(s) failed` : '\nall component checks passed');
process.exit(failures ? 1 : 0);
