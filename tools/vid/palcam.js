// node palcam.js <seconds> <out.webm>: Pal Cam TV (assets/video/pal-cam-tv.mp4, what a TV without the live cam plays):
// the live pal cam's own picture, recorded in real time from its canvas (picture only, as the TV fallback has no sound)
const { chromium } = require('playwright'); const fs = require('fs');
const [SECS, OUT] = [Number(process.argv[2]), process.argv[3]];
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('PAGEERROR', e.message));
  await p.goto('http://127.0.0.1:8697/pal-cam-tv.html', { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction(() => window.TOLPalsCam && window.TOLPups, null, { timeout: 60000 });
  await p.evaluate(() => Promise.all([document.fonts.ready, window.TOLPups.ready || 0]));
  await p.click('#tv-go'); await p.waitForTimeout(4000);
  await p.evaluate(secs => new Promise(res => {
    const cv = document.querySelector('.pc-cv'), st = cv.captureStream(24), chunks = [];
    const rec = new MediaRecorder(st, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 8e6 });
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => { const r = new FileReader(); r.onload = () => { window.__done = r.result; res(); }; r.readAsDataURL(new Blob(chunks, { type: 'video/webm' })); };
    rec.start(1000); setTimeout(() => rec.stop(), secs * 1000);
  }), SECS);
  const d = await p.evaluate(() => window.__done);
  fs.writeFileSync(OUT, Buffer.from(d.split(',')[1], 'base64')); console.log('saved', OUT, fs.statSync(OUT).size); await b.close();
})();
