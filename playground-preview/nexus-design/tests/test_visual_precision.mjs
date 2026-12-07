import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const root = new URL('../', import.meta.url);
const route = '/examples/visual-precision/index.html';
const contentTypes = new Map([
  [route, 'text/html'],
  ['/examples/visual-precision/lab.css', 'text/css'],
  ['/tokens/nexus.css', 'text/css'],
  ['/assets/fonts/inter/inter-latin-opsz-normal.woff2', 'font/woff2'],
]);
const server = createServer(async (req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname;
  const type = contentTypes.get(name);
  if (!type) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': type }).end(await readFile(new URL(name.slice(1), root)));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

const evidence = process.argv[2] ? path.resolve(process.argv[2]) : null;
const url = `http://127.0.0.1:${server.address().port}${route}`;
const report = {};
let browser;
try {
  assert.match(await readFile(new URL('../index.html', root), 'utf8'), /href="nexus-design\/examples\/visual-precision\/index\.html"/);
  if (evidence) await mkdir(evidence, { recursive: true });
  browser = await chromium.launch();

  for (const [name, width, height, theme] of [
    ['desktop', 1280, 900, 'light'], ['mobile', 390, 844, 'light'], ['dark', 1280, 900, 'dark'],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', (response) => { if (!response.ok()) errors.push(`${response.status()} ${response.url()}`); });
    await page.goto(`${url}?theme=${theme}`);
    await page.evaluate(() => document.fonts.ready);
    const metrics = await page.evaluate(() => {
      const by = (selector) => document.querySelector(selector);
      const rect = (selector) => by(selector).getBoundingClientRect();
      const prop = (selector, property) => getComputedStyle(by(selector))[property];
      const px = (selector, property) => parseFloat(prop(selector, property));
      const gap = (a, b) => rect(b).top - rect(a).bottom;
      // The area centroid of the deliberately simple triangle is one third of the width.
      const inkOffset = (side) => {
        const frame = rect(`.alignment .${side} .icon-frame`);
        const icon = rect(`.alignment .${side} .play-icon`);
        return icon.left + icon.width / 3 - (frame.left + frame.width / 2);
      };
      const valueEdges = [...document.querySelectorAll('.density .refined time')]
        .map((el) => el.getBoundingClientRect().right);
      const metadataEdges = [...document.querySelectorAll('.density .refined .data-row span')]
        .map((el) => el.getBoundingClientRect().left);
      const aligned = (edges) => Math.max(...edges) - Math.min(...edges) <= 0.5;
      const context = document.createElement('canvas').getContext('2d');
      context.font = '32px "Inter Variable"';
      context.fontKerning = 'none';
      const unkerned = context.measureText('AV').width;
      context.fontKerning = 'normal';
      const kerned = context.measureText('AV').width;
      return {
        theme: getComputedStyle(document.documentElement).colorScheme,
        fontLoaded: [...document.fonts].some((font) => font.family === 'Inter Variable' && font.status === 'loaded'),
        typography: {
          baselineKerning: prop('.type .baseline .type-title', 'fontKerning'),
          refinedKerning: prop('.type .refined .type-title', 'fontKerning'),
          baselineOpticalSizing: prop('.type .baseline .type-title', 'fontOpticalSizing'),
          refinedOpticalSizing: prop('.type .refined .type-title', 'fontOpticalSizing'),
          renderedPairAdvance: { kerned, unkerned },
          baselineLeading: px('.type .baseline .type-body', 'lineHeight'),
          refinedLeading: px('.type .refined .type-body', 'lineHeight'),
          baselineTracking: px('.type .baseline .type-title', 'letterSpacing'),
          refinedTracking: px('.type .refined .type-title', 'letterSpacing'),
        },
        alignment: {
          baselineInkOffset: inkOffset('baseline'),
          refinedInkOffset: inkOffset('refined'),
          leftEdgeDelta: rect('.alignment .refined .track-name').left - rect('.alignment .refined .description').left,
        },
        proportion: Object.fromEntries(['baseline', 'refined'].map((side) => [
          side, px(`.proportion .${side} .recording-name`, 'fontSize') / px(`.proportion .${side} .duration`, 'fontSize'),
        ])),
        corners: {
          outer: px('.refined .shell', 'borderTopLeftRadius'),
          inset: px('.refined .shell', 'paddingLeft'),
          inner: px('.refined .inset', 'borderTopLeftRadius'),
          baselineInner: px('.baseline .inset', 'borderTopLeftRadius'),
          capsuleHeight: rect('.refined .capsule').height,
          capsuleRadius: px('.refined .capsule', 'borderTopLeftRadius'),
          squircle: CSS.supports('corner-shape: squircle'),
        },
        rhythm: Object.fromEntries(['baseline', 'refined'].map((side) => {
          const sel = `.rhythm .${side} .group`;
          return [side, [gap(`${sel} .track-name`, `${sel} .muted`), gap(`${sel}:first-child`, `${sel}:last-child`)]];
        })),
        density: {
          type: px('.density .refined .data-row', 'fontSize'),
          metadataBelow: rect('.density .refined .data-row span').top >= rect('.density .refined .data-row b').bottom,
          valuesAligned: aligned(valueEdges),
          metadataAligned: aligned(metadataEdges),
        },
        continuity: {
          matchingRoles: ['color', 'backgroundColor', 'fontWeight', 'borderTopLeftRadius'].every((p) =>
            prop('.refined .list .selected', p) === prop('.refined .detail .selected', p)),
          baselineDrift: prop('.baseline .list .selected', 'color') !== prop('.baseline .detail .selected', 'color'),
          dividerWidths: ['list', 'detail'].map((screen) => px(`.refined .${screen} .another`, 'borderTopWidth')),
          backdrop: prop('.refined .screen', 'backdropFilter'),
        },
      };
    });

    assert.equal(metrics.theme, theme);
    assert.ok(metrics.fontLoaded, 'Inter must actually load');
    assert.equal(metrics.typography.baselineKerning, 'none');
    assert.equal(metrics.typography.refinedKerning, 'normal');
    assert.equal(metrics.typography.baselineOpticalSizing, 'none');
    assert.equal(metrics.typography.refinedOpticalSizing, 'auto');
    assert.ok(metrics.typography.renderedPairAdvance.kerned < metrics.typography.renderedPairAdvance.unkerned);
    assert.ok(metrics.typography.refinedLeading > metrics.typography.baselineLeading);
    assert.ok(metrics.typography.baselineTracking > 0 && metrics.typography.refinedTracking < 0);
    assert.deepEqual(metrics.alignment, { baselineInkOffset: -2, refinedInkOffset: 0, leftEdgeDelta: 0 });
    assert.ok(metrics.proportion.baseline < 1 && metrics.proportion.refined > 1);
    assert.equal(metrics.corners.inner, metrics.corners.outer - metrics.corners.inset);
    assert.equal(metrics.corners.baselineInner, metrics.corners.outer);
    assert.ok(metrics.corners.capsuleRadius >= metrics.corners.capsuleHeight / 2);
    assert.ok(metrics.rhythm.baseline[0] > metrics.rhythm.baseline[1]);
    assert.ok(metrics.rhythm.refined[0] < metrics.rhythm.refined[1]);
    assert.equal(metrics.density.metadataBelow, name === 'mobile');
    assert.ok(metrics.density.valuesAligned && metrics.density.metadataAligned);
    assert.equal(metrics.density.type, 14);
    assert.deepEqual(metrics.continuity, { matchingRoles: true, baselineDrift: true, dividerWidths: [1, 1], backdrop: 'none' });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);

    if (evidence) await page.screenshot({ path: path.join(evidence, `${name}.png`), fullPage: true });

    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert.equal(await page.locator(':focus').getAttribute('href'), '#type');
    await page.keyboard.press('Enter');
    await page.waitForURL('**#type');
    await page.setViewportSize({ width: 320, height: 700 });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true,
      `${name}: no horizontal overflow at 320 CSS px and 200% root text size`);
    assert.deepEqual(errors, []);
    report[name] = metrics;
    await page.close();
  }
} finally {
  await browser?.close();
  server.close();
}

if (evidence) await writeFile(path.join(evidence, 'measurements.json'), JSON.stringify(report, null, 2) + '\n');
console.log('Visual Precision Lab: seven comparisons verified in desktop, mobile and dark modes');
