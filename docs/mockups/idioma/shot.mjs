import { chromium } from 'playwright';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const fileUrl = 'file://' + path.join(dir, 'index.html').replace(/\\/g, '/');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
await page.goto(fileUrl, { waitUntil: 'load' });
await page.waitForTimeout(500);

const screens = ['screen-preview', 'screen-form', 'screen-edit', 'screen-table', 'screen-states'];
for (const id of screens) {
  const el = page.locator('#' + id);
  await el.screenshot({ path: path.join(dir, id.replace('screen-', '') + '.png') });
}

await browser.close();
console.log('ok');
