// 오프라인: 연결되면 늘 새 파일을 받아 저장해 두고, 연결이 없거나 너무 느리면 저장한 것을 쓴다
const ROOT = self.registration.scope;
const open = () => caches.open('fixie-rush');
const keyOf = (url) => { const u = new URL(url); return u.origin + u.pathname.replace(/\/$/, '/index.html'); };
const WAIT = 4000; // 이만큼 기다려도 답이 없으면 저장한 것으로 연다
let away = 0; // 화면을 저장한 것으로 열었으면 나머지도 저장한 것을 써서 옛 파일과 새 파일이 섞이지 않게 한다

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function answer(e) {
  const cache = await open();
  const key = keyOf(e.request.url);
  const kept = await cache.match(key);
  const page = e.request.mode === 'navigate';
  if (kept && (!navigator.onLine || (!page && Date.now() < away))) return kept;
  const fresh = fetch(e.request).then(async (res) => { if (res.status === 200) await cache.put(key, res.clone()); return res; });
  if (!kept) return fresh;
  e.waitUntil(fresh.catch(() => {}));
  const res = await Promise.race([fresh, new Promise((done) => { setTimeout(done, WAIT); })]).catch(() => null);
  if (page) away = res?.ok ? 0 : Date.now() + 60000;
  return res?.ok ? res : kept;
}
self.addEventListener('fetch', (e) => {
  if (e.request.method === 'GET' && e.request.url.startsWith(ROOT) && !e.request.url.endsWith('/offline.json')) e.respondWith(answer(e));
});

// 아직 열어 보지 않은 것까지 모두 받아 둔다. 무엇을 어느 판으로 받았는지 적어 두고 달라진 것만 다시 받는다
async function keep(light, tell) {
  const cache = await open();
  const files = await (await fetch(`${ROOT}offline.json`, { cache: 'no-cache' })).json();
  const note = `${ROOT}kept`;
  const had = await cache.match(note).then((r) => r?.json()) || {};
  for (const req of await cache.keys()) if (req.url !== note && !files[req.url.slice(ROOT.length)]) await cache.delete(req);
  const kept = {};
  const want = [];
  for (const f in files) if (had[f] === files[f] && await cache.match(ROOT + f)) kept[f] = had[f]; else if (!light || !f.startsWith('assets/seoul/')) want.push(f);
  const all = want.length;
  while (want.length) {
    tell({ left: want.length, all });
    await Promise.all(want.splice(0, 6).map(async (f) => {
      const res = await fetch(ROOT + f, { cache: 'no-cache' });
      if (res.status !== 200) throw new Error(`${f} ${res.status}`);
      await cache.put(ROOT + f, res);
      kept[f] = files[f];
    }));
    await cache.put(note, new Response(JSON.stringify(kept)));
  }
  await cache.put(note, new Response(JSON.stringify({ ...kept, done: true })));
  tell({ left: 0, all });
}
let keeping = null;
self.addEventListener('message', (e) => {
  const tell = async (m) => { for (const c of await self.clients.matchAll()) c.postMessage(m); };
  keeping ||= keep(e.data.light, tell).catch(async () => { // 연결이 끊겼다. 다음에 열 때 이어서 받는다
    const had = await (await open()).match(`${ROOT}kept`).then((r) => r?.json());
    await tell({ failed: true, ready: !!had?.done });
  }).finally(() => { keeping = null; });
  e.waitUntil(keeping);
});
