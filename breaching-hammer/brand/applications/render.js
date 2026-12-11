// Render each artboard of apps.html to a PNG/JPG: node render.js [outdir]
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const out = process.argv[2] || path.join(__dirname, 'out');
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1700, height: 1200 } });
  await p.goto('file://' + path.join(__dirname, 'apps.html'));
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(800);
  for (const id of ['cards', 'box', 'post1', 'post2', 'post3']) {
    const el = await p.$('#' + id);
    await el.screenshot({ path: path.join(out, id + '.jpg'), type: 'jpeg', quality: 90 });
  }
  await b.close();
  console.log('ok');
})();
