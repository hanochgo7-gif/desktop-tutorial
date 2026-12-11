// node render_book.js out.pdf [previewdir]  -> A4 landscape PDF of brandbook.html (+ page previews)
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const out = process.argv[2], prev = process.argv[3];
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1123, height: 794 } });
  await p.goto('file://' + path.join(__dirname, 'brandbook.html'));
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(1000);
  await p.pdf({ path: out, width: '297mm', height: '210mm', printBackground: true, preferCSSPageSize: true });
  if (prev) {
    const pages = await p.$$('.page');
    for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: path.join(prev, `bb-${String(i + 1).padStart(2, '0')}.jpg`), type: 'jpeg', quality: 70 });
  }
  await b.close();
  console.log('ok');
})();
