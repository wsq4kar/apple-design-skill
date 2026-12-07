import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../../nexus-design/package.json', import.meta.url));
const { chromium } = require('playwright');
const out = new URL('./shots/', import.meta.url);
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const results = [];
try {
  for (const [mode, width, height] of [['desktop', 1280, 900], ['mobile', 390, 844]]) {
    const views = [];
    for (const variant of ['a', 'b']) {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
      const errors = [];
      page.on('pageerror', (err) => errors.push(String(err)));
      const url = new URL('./dashboard.html', import.meta.url);
      url.searchParams.set('variant', variant);
      await page.goto(url.href);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: fileURLToPath(new URL(`${variant}-${mode}.png`, out)) });

      const result = await page.evaluate(() => {
        const bounds = (selector) => {
          const rect = document.querySelector(selector).getBoundingClientRect();
          return [Math.round(rect.top), Math.round(rect.bottom)];
        };
        return {
          order: [...document.querySelectorAll('#composition h2')].map((el) => el.textContent),
          balance: bounds('.balance'),
          shortfall: bounds('.risk strong'),
          link: bounds('.risk a'),
          firstPayment: bounds('#deposit'),
          horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
          content: [...document.querySelectorAll('h1,h2,.summary .balance,.risk,.schedule li,figcaption,.sr-only li')]
            .map((el) => el.textContent.trim()).sort(),
        };
      });
      assert.equal(result.horizontalOverflow, false);
      assert.match(await page.locator('.risk strong').innerText(), /€3,480 short on 11 December/);
      await page.keyboard.press('Tab');
      assert.equal(await page.locator(':focus').getAttribute('href'), '#deposit');
      await page.keyboard.press('Enter');
      await page.waitForURL('**#deposit');
      assert.ok(await page.locator('#deposit').evaluate((el) => el.matches(':target') && document.activeElement === el));
      await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.deepEqual(errors, []);
      views.push(result.content);
      delete result.content;
      results.push({ mode, variant, width, height, ...result, keyboardPaymentLink: true, largeTextReflow: true });
      await page.close();
    }
    assert.deepEqual(views[0], views[1]);
  }
} finally {
  await browser.close();
}
fs.writeFileSync(new URL('./measurements.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
console.log(JSON.stringify(results, null, 2));
