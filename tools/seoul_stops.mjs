// 서울 배달이 음식을 받고 건넬 자리를 지도에서 고른다: node tools/seoul_stops.mjs
// 이름 있는 좁은 길 위, 벽에서 떨어진 곳을 160m 넘게 띄워 뽑고, 가까운 출발지와 오갈 수 있는 곳만 남긴다.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { readFileSync, writeFileSync } from 'node:fs';
import { makeCity, SPOTS } from '../src/city.js';
import { makeRouter } from '../src/route.js';

const dir = new URL('../assets/seoul/', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, dir)));
const index = read('index');
const N = Math.min(index.nsx, availableParallelism());
const close = (list, x, z) => list.some((o) => Math.hypot(o[0] - x, o[1] - z) < 160);

if (isMainThread) {
  const parts = await Promise.all(Array.from({ length: N }, (_, i) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: i }).on('message', ok).on('error', no))));
  const all = [];
  for (const o of parts.flat().sort((a, b) => a[0] - b[0] || a[1] - b[1])) if (!close(all, o[0], o[1])) all.push(o);
  writeFileSync(new URL('stops.json', dir), JSON.stringify(all));
  console.log(all.length, '곳');
} else {
  const city = makeCity(index, async (i, j) => read(`${i}_${j}`));
  const find = makeRouter(read('route'));
  const [x0, z0] = city.box;
  const out = [];
  for (let i = workerData; i < index.nsx; i += N) for (let j = 0; j < index.nsz; j++) {
    await city.open(x0 + (i + 0.5) * city.side, z0 + (j + 0.5) * city.side);
    const q = city.sectors.get(i * 100 + j);
    let n = 0;
    // 긴 길부터 보되, 섹터마다 열 곳까지만
    for (const r of q.roads.filter((o) => (o.kind === 2 || o.kind === 3) && /(로|길)$/.test(o.name || '') && !o.deck && o.pts.length > 1).sort((a, b) => b.pts.length - a.pts.length)) {
      const [a, b] = [r.pts[(r.pts.length >> 1) - 1], r.pts[r.pts.length >> 1]];
      const [x, z] = [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)];
      if (city.touch(x, z, 1.4) || city.raised(x, z) || close(out, x, z)) continue;
      const from = SPOTS.reduce((m, o) => (Math.hypot(o.at[0] - x, o.at[1] - z) < Math.hypot(m.at[0] - x, m.at[1] - z) ? o : m)).at;
      const there = find(...from, 0, x, z);
      const back = there && find(x, z, 0, ...from);
      if (!there || !back || Math.hypot(there.pts.at(-1)[0] - x, there.pts.at(-1)[1] - z) > 5) continue; // 안내 끝이 그 자리여야 한다
      out.push([x, z, r.name]);
      if (++n === 10) break;
    }
  }
  parentPort.postMessage(out);
}
