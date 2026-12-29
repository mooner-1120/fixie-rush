// 브라우저에서 봇이 한 판을 달리며 화면을 찍는다: node test/shots.cjs <출력 폴더> [초,초,...]
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = process.argv[2];
const times = (process.argv[3] || '3,12,22,32,45,55,65,80,95').split(',').map(Number);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((q, r) => {
  const f = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(r);
});
(async () => {
  fs.mkdirSync(out, { recursive: true });
  await new Promise((ok) => server.listen(0, ok));
  const url = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(url);
  await page.waitForFunction(() => window.fixie, null, { timeout: 90000 }).catch(() => {});
  if (errors.length) console.log('ERRORS', errors);
  const shot = (n) => page.screenshot({ path: path.join(out, `${n}.png`) });
  await shot('title');
  await page.evaluate(async () => { const { human } = await import('/test/bot.js'); window.fixie.drive(human()); window.fixie.start(); window.fixie.advance(2); });
  let last = 0;
  for (const t of times) {
    const info = await page.evaluate((d) => { const f = window.fixie; f.advance(d); const g = f.game; return { t: +g.elapsed.toFixed(1), s: Math.round(g.bike.s), v: +g.bike.v.toFixed(1), hp: Math.round(g.bike.hp), combo: g.combo, score: g.score, state: g.state, calls: f.renderer.info.render.calls, tris: f.renderer.info.render.triangles }; }, t - last);
    last = t;
    console.log(t, JSON.stringify(info));
    await shot(`t${String(t).padStart(3, '0')}`);
  }
  await page.evaluate(() => { const f = window.fixie; for (let i = 0; i < 160 && f.screen === 'play'; i++) f.advance(1); });
  await page.waitForTimeout(1300);
  await shot('result');
  console.log('screen', await page.evaluate(() => window.fixie.screen), 'errors', errors.length, errors.slice(0, 5));
  await browser.close();
  server.close();
})();
