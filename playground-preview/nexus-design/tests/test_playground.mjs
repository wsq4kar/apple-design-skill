import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../../', import.meta.url));
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const server = createServer(async (req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  const target = path.resolve(root, `.${name}${name.endsWith('/') ? 'index.html' : ''}`);
  if (!target.startsWith(root)) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(target);
    res.writeHead(200, { 'content-type': types[path.extname(target)] || 'text/plain' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/playground/`;
const evidence = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (evidence) await mkdir(evidence, { recursive: true });
const pages = [
  ['home', '', '#hero[data-glass=true]'], ['precision', 'precision.html', '#topics button'],
  ['motion', 'motion.html', '#spring-line[points]'], ['glass', 'glass.html', '#glass-frame'],
  ['components', 'components.html', '#component-list li'],
  ...['music', 'finance', 'settings', 'workspace'].map((app) => [app, `showcase.html?app=${app}`, '#product-name']),
];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
try {
  const viewports = process.env.NEXUS_PLAYGROUND_TABLET ? [['tablet', 820, 1180]] : [['desktop', 1440, 1000], ['mobile', 390, 844]];
  for (const [mode, width, height] of viewports) {
    if (process.env.NEXUS_PLAYGROUND_VIEW && mode !== process.env.NEXUS_PLAYGROUND_VIEW) continue;
    for (const [name, route, ready] of pages) {
      if (process.env.NEXUS_PLAYGROUND_ROUTE && !process.env.NEXUS_PLAYGROUND_ROUTE.split(',').includes(name)) continue;
      const page = await browser.newPage({ viewport: { width, height }, hasTouch: mode !== 'desktop', deviceScaleFactor: 2 });
      const errors = [];
      page.on('pageerror', (err) => errors.push(String(err)));
      page.on('response', (res) => { if (!res.ok()) errors.push(`${res.status()} ${res.url()}`); });
      await page.goto(url + route);
      await page.locator(ready).first().waitFor();
      await page.getByRole('navigation', { name: 'Playground', exact: true }).waitFor();
      await page.evaluate(() => document.fonts.ready);
      if (name === 'glass') {
        const glass = page.frameLocator('#glass-frame');
        await glass.locator('html[data-ready]').waitFor({ state: 'attached' });
        const dpr = await glass.locator('canvas#glass').evaluate(() => window.__scene.dpr);
        assert.equal(dpr, mode === 'desktop' ? 1.5 : 1);
      }
      if (name === 'components') await page.frameLocator('iframe').getByRole('button', { name: 'More', exact: true }).waitFor();
      if (name === 'home') {
        await page.waitForFunction(() => {
          const gl = document.querySelector('#hero-glass').getContext('webgl2');
          return gl && gl.drawingBufferWidth > 200;
        });
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${name} ${mode} overflow`);
      if (evidence) await page.screenshot({ path: path.join(evidence, `${name}-${mode}.png`), fullPage: true, animations: 'disabled' });
      if (name === 'home') {
        await page.getByRole('button', { name: 'Grid' }).click();
        assert.equal(await page.getByRole('button', { name: 'Grid' }).getAttribute('aria-pressed'), 'false');
        await page.getByRole('button', { name: 'Move the lens between two positions' }).focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => parseFloat(document.querySelector('#hero-lens').style.left) < 22);
      } else if (name === 'precision') {
        for (const label of ['Composition', 'Typography', 'Geometry', 'Spacing', 'Color', 'Iconography', 'Optical Alignment']) {
          await page.getByRole('button', { name: label, exact: true }).click();
          await page.getByRole('button', { name: 'Default', exact: true }).click();
          assert.equal(await page.locator('.sample').getAttribute('data-mode'), 'default');
          await page.getByRole('button', { name: 'Precision', exact: true }).click();
          const control = page.getByRole('slider').first();
          const value = await control.inputValue();
          await control.focus(); await page.keyboard.press('ArrowRight');
          assert.notEqual(await control.inputValue(), value);
        }
        await page.getByRole('button', { name: 'Guides' }).click();
        await page.getByRole('button', { name: 'Mobile' }).click();
        assert.equal(await page.locator('#example').getAttribute('data-guides'), 'true');
        assert.equal(await page.locator('#example').getAttribute('data-device'), 'mobile');
      } else if (name === 'motion') {
        await page.getByRole('button', { name: 'Play', exact: true }).click();
        await page.getByRole('button', { name: 'Play', exact: true }).click();
        await page.getByRole('button', { name: 'Morph' }).click();
        await page.getByLabel('Reduce motion').check();
        await page.getByRole('button', { name: 'Replay' }).click();
        assert.equal(await page.locator('#motion-object').evaluate((el) => el.style.width), '132px');
        await page.getByRole('button', { name: 'Navigation' }).click();
        await page.getByRole('button', { name: 'Play', exact: true }).click();
        assert.equal(await page.locator('#motion-status').textContent(), 'Detail screen');
      } else if (name === 'glass') {
        await page.getByRole('button', { name: 'Economy' }).click();
        await page.waitForFunction(() => document.querySelector('#glass-frame').contentWindow.location.search.includes('quality=economy') &&
          document.querySelector('#glass-frame').contentWindow.__scene?.dpr === 1);
      } else if (name === 'components') {
        await page.getByRole('tab', { name: 'Library' }).focus();
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.getByRole('tab', { name: 'Saved' }).getAttribute('aria-selected'), 'true');
        await page.getByRole('searchbox').fill('harbour');
        assert.equal(await page.locator('#component-list li').textContent(), 'Harbour approach');
        await page.getByRole('button', { name: 'Simulate download' }).click();
        await page.waitForFunction(() => document.querySelector('#download').value === 100);
      } else if (name === 'music') {
        await page.getByRole('button', { name: 'Next track' }).click();
        assert.equal(await page.locator('#product-name').textContent(), 'Soft signals');
        await page.getByRole('button', { name: 'Play', exact: true }).click();
        await page.getByRole('button', { name: 'Pause', exact: true }).waitFor();
        await page.getByRole('button', { name: 'Pause', exact: true }).click();
      } else if (name === 'finance') {
        await page.getByRole('button', { name: '7 days' }).click();
        assert.equal(await page.locator('.finance-item').count(), 2);
        await page.locator('.finance-item summary').first().click();
        assert.equal(await page.locator('.finance-item').first().getAttribute('open'), '');
      } else if (name === 'settings') {
        await page.getByRole('searchbox').fill('digest');
        const toggle = page.getByRole('switch', { name: /Daily digest/ });
        await toggle.check(); await page.reload();
        assert.equal(await page.getByRole('switch', { name: /Daily digest/ }).isChecked(), true);
      } else if (name === 'workspace') {
        await page.getByLabel('Status').selectOption('Late');
        assert.equal(await page.locator('#shipments tr').count(), 2);
        await page.getByRole('button', { name: 'Sample set' }).click();
        await page.getByLabel('Assigned to').selectOption('Mila');
        assert.equal(await page.locator('#shipment-message').textContent(), 'Assigned to Mila.');
      }
      assert.deepEqual(errors, [], `${name} ${mode}`);
      console.log(`${name} ${mode} passed`);
      await page.close();
    }
  }
} finally {
  await browser.close(); server.close();
}
