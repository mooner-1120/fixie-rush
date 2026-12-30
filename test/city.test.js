import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../src/sim.js';
import { makeCity, place, ride, SPOTS } from '../src/city.js';

const city = makeCity(JSON.parse(readFileSync(new URL('../assets/seoul/map.json', import.meta.url))));
const DT = 1 / 60;
const idle = { steer: 0, pedal: false, resist: false, skid: false, sprint: false };
const start = (spot = SPOTS[0], traffic = false) => { const g = createGame({ mode: 'seoul', order: 0, seed: 3 }); Object.assign(g, { city, traffic, state: 'run' }); place(g.bike, city, spot); return g; };
const go = (g, input, sec, each) => { for (let t = 0; t < sec; t += DT) { ride(g, typeof input === 'function' ? input(g) : input, DT); each?.(g); } return g; };

test('서울: 출발 자리는 모두 길 위의 빈 곳이다', () => {
  for (const s of SPOTS) {
    const { bike: b } = start(s);
    assert.ok(!city.touch(b.px, b.pz, 1.2), `${s.name} 막힘`);
    const r = city.road(b.px, b.pz);
    assert.ok(Math.hypot(r.x - b.px, r.z - b.pz) < r.road.half, `${s.name} 길 밖`);
  }
});

test('서울: 핸들을 꺾고 있으면 한 바퀴를 돌고, 빠를수록 크게 돈다', () => {
  const turn = (v) => {
    const g = start();
    Object.assign(g.bike, { px: -1147, pz: -620, h: 0 });
    g.city = { ...city, touch: () => null, height: () => 0 }; // 빈 땅
    let spun = 0;
    let far = 0;
    go(g, { ...idle, steer: 1 }, 0.5, () => { g.bike.v = v; });
    const from = { ...g.bike };
    go(g, { ...idle, steer: 1 }, 30, () => { g.bike.v = v; if (g.bike.h - from.h < Math.PI * 2) { spun = g.bike.h - from.h; far = Math.max(far, Math.hypot(g.bike.px - from.px, g.bike.pz - from.pz)); } });
    assert.ok(spun > 6, `${v}m/s ${spun}`);
    return far;
  };
  const [slow, fast] = [turn(4), turn(13)];
  assert.ok(slow < 9 && fast > slow * 3, `${slow} ${fast}`);
});

test('서울: 멈춰 선 채 벽을 보고 있어도 핸들을 꺾으면 빠져나온다. 어디를 달려도 건물 안으로 들어가지 않는다', () => {
  for (const [i, s] of SPOTS.entries()) {
    const g = start(s);
    let still = 0;
    let far = 0;
    const from = [g.bike.px, g.bike.pz];
    go(g, (q) => ({ ...idle, pedal: true, steer: q.bike.v < 2 ? 1 : Math.sin(q.elapsed * 0.7 + i) }), 60, () => {
      still = g.bike.v < 1 && !g.bike.stun ? still + DT : 0;
      far = Math.max(far, Math.hypot(g.bike.px - from[0], g.bike.pz - from[1]));
      assert.ok(still < 6, `${s.name}에서 갇힘`);
      assert.ok((city.touch(g.bike.px, g.bike.pz, 0.42)?.deep || 0) < 0.3, `${s.name} 벽 속`);
    });
    assert.ok(far > 40, `${s.name} ${far}`);
  }
});

test('서울: 차들은 길을 따라 움직이고, 서로 크게 겹치지 않는다', () => {
  const g = start(SPOTS[0], true);
  let moved = 0;
  let off = 0;
  let clash = 0;
  let n = 0;
  go(g, idle, 60, () => {
    if (Math.round(g.elapsed * 60) % 30) return;
    for (const c of g.cars) {
      n++;
      moved += c.v;
      const r = city.road(c.px, c.pz, 60, (o) => o.kind <= 2);
      if (!r || r.d > 3.5) off++;
      if (g.cars.some((o) => o !== c && Math.hypot(o.px - c.px, o.pz - c.pz) < 1.6)) clash++;
    }
  });
  assert.ok(g.cars.length > 30 && moved / n > 3, `${g.cars.length}대 평균 ${moved / n}`);
  assert.ok(off / n < 0.03 && clash / n < 0.03, `길 밖 ${off / n}, 겹침 ${clash / n}`);
});
