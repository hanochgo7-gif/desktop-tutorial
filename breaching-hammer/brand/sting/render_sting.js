// node render_sting.js out.mp4 [seconds=5.5] [fps=30]  (frames piped to ffmpeg, silent)
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
(async () => {
  const out = process.argv[2], secs = +(process.argv[3] || 5.5), fps = +(process.argv[4] || 30);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  await p.goto('file://' + path.join(__dirname, 'sting.html'));
  await p.waitForFunction('window.READY===true');
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'medium', out]);
  const n = Math.round(secs * fps);
  for (let f = 0; f < n; f++) {
    await p.evaluate(t => window.renderAt(t), f / fps);
    const buf = await p.screenshot({ type: 'png' });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  if (process.argv[5]) {
    for (const t of process.argv[5].split(',')) {
      await p.evaluate(t => window.renderAt(t), +t);
      await p.screenshot({ path: path.join(path.dirname(out), `sting-${t}.jpg`), type: 'jpeg', quality: 80 });
    }
  }
  await b.close();
  console.log('ok', n);
})();
