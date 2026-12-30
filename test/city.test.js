import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame } from '../src/sim.js';
import { light, makeCity, place, ride, SPOTS, STEP, walkLight } from '../src/city.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../assets/seoul/${name}.json`, import.meta.url)));
const city = makeCity(read('index'), async (i, j) => read(`${i}_${j}`));
const DT = 1 / 60;
const idle = { steer: 0, pedal: false, resist: false, skid: false, sprint: false };
const start = async (spot = SPOTS[0], traffic = false) => { await city.open(...spot.at); const g = createGame({ mode: 'seoul', order: 0, seed: 3 }); Object.assign(g, { city, traffic, state: 'run' }); place(g.bike, city, spot); return g; };
const go = (g, input, sec, each) => { for (let t = 0; t < sec; t += DT) { ride(g, typeof input === 'function' ? input(g) : input, DT); each?.(g); } return g; };

test('서울: 출발 자리는 모두 길 위의 빈 곳이다', async () => {
  for (const s of SPOTS) {
    const { bike: b } = await start(s);
    assert.ok(!city.touch(b.px, b.pz, 1.2), `${s.name} 막힘`);
    const r = city.road(b.px, b.pz);
    assert.ok(Math.hypot(r.x - b.px, r.z - b.pz) < r.road.half, `${s.name} 길 밖`);
  }
});

test('서울: 핸들을 꺾고 있으면 한 바퀴를 돌고, 빠를수록 크게 돈다', async () => {
  const turn = async (v) => {
    const g = await start();
    Object.assign(g.bike, { px: -1147, pz: -620, h: 0 });
    g.city = { ...city, touch: () => null, level: () => 0 }; // 빈 땅
    let spun = 0;
    let far = 0;
    go(g, { ...idle, steer: 1 }, 0.5, () => { g.bike.v = v; });
    const from = { ...g.bike };
    go(g, { ...idle, steer: 1 }, 30, () => { g.bike.v = v; if (g.bike.h - from.h < Math.PI * 2) { spun = g.bike.h - from.h; far = Math.max(far, Math.hypot(g.bike.px - from.px, g.bike.pz - from.pz)); } });
    assert.ok(spun > 6, `${v}m/s ${spun}`);
    return far;
  };
  const [slow, fast] = [await turn(4), await turn(13)];
  assert.ok(slow < 9 && fast > slow * 3, `${slow} ${fast}`);
});

test('서울: 보도 턱은 뛰거나 천천히 가야 넘고, 횡단보도 앞은 그냥 지나간다', async () => {
  await city.open(...SPOTS[0].at);
  // 곧은 큰길 한가운데에서 오른쪽 턱을 찾는다
  const e = [...city.sectors.values()].flatMap((q) => q.edges || []).find((o) => {
    if (!o.walk || o.len < 80 || o.pts.length > 2 || o.half < 5) return false;
    const [a, b] = o.pts; const at = (off) => [(a[0] + b[0]) / 2 - ((b[1] - a[1]) / o.len) * off, (a[1] + b[1]) / 2 + ((b[0] - a[0]) / o.len) * off];
    return [0.6, 1.6].every((d) => city.raised(...at(o.half + d))) && !city.raised(...at(o.half - 0.6)) && !city.touch(...at(o.half + 1), 1.5);
  });
  const [a, b] = e.pts;
  const h = Math.atan2(b[0] - a[0], -(b[1] - a[1])) + Math.PI / 2; // 길을 가로질러 오른쪽으로
  const run = (v, back, input, sec) => {
    const g = Object.assign(createGame({ mode: 'seoul' }), { city, traffic: false, state: 'run' });
    const off = e.half - back;
    Object.assign(g.bike, { px: (a[0] + b[0]) / 2 + Math.sin(h) * off, pz: (a[1] + b[1]) / 2 - Math.cos(h) * off, h, w: 0, v, floor: 0, lift: 0 });
    let jump = 0; let y = 0; let top = 0;
    go(g, input, sec, () => { const o = g.bike; const now = o.floor + o.hopY + o.lift; jump = Math.max(jump, Math.abs(now - y)); y = now; top = Math.max(top, o.floor); });
    return { g, jump, top };
  };
  const blocked = run(5, 2.5, idle, 0.8);
  assert.ok(blocked.top === 0 && blocked.g.curbed && !blocked.g.crashes, '그냥 가면 막힌다');
  assert.equal(run(9, 2.5, idle, 0.5).g.crashes, 1, '빠르게 정면으로 박으면 넘어진다');
  const hop = run(6, 2.5, (g) => ({ ...idle, hop: g.elapsed < 0.1 }), 0.55);
  assert.ok(hop.top === STEP && hop.g.mounted && !hop.g.crashes, '뛰면 올라탄다');
  assert.ok(hop.jump < 0.09, `높이가 튄다 ${hop.jump}`);
  const slow = run(1.8, 0.7, idle, 1.2);
  assert.ok(slow.top === STEP && !slow.g.curbed && slow.jump < 0.09, `걷는 속도로 넘는다 ${slow.jump}`);
  // 신호 있는 횡단보도의 양 끝은 턱이 낮다
  let [low, all] = [0, 0];
  for (const o of city.local('edges', ...SPOTS[0].at, 500)) if (o.zebra[0] && o.walk) {
    const [p, q] = o.pts; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < o.cut[0] + 4) continue;
    const d = o.cut[0] + 2.2;
    for (const s of [-1, 1]) { all++; if (!city.raised(p[0] + ((q[0] - p[0]) / l) * d - ((q[1] - p[1]) / l) * s * (o.half + 0.8), p[1] + ((q[1] - p[1]) / l) * d + ((q[0] - p[0]) / l) * s * (o.half + 0.8))) low++; }
  }
  assert.ok(all > 20 && low / all > 0.97, `${low}/${all}`);
});

test('비가 오면 서울에서는 더 넓게 돌고, 모든 자유 코스에서 스키드로 멈추는 거리가 길다', async () => {
  const run = async (wet, input, sec) => {
    const g = Object.assign(await start(), createGame({ mode: 'seoul', wet }), { city: { ...city, touch: () => null, level: () => 0 }, traffic: false, state: 'run' });
    Object.assign(g.bike, { px: 0, pz: 0, h: 0, w: 0, v: 12 });
    return go(g, { ...idle, ...input }, sec).bike;
  };
  const [dry, rain] = [await run(false, { steer: 1 }, 1.2), await run(true, { steer: 1 }, 1.2)];
  assert.ok(rain.h > 0.2 && rain.h < dry.h * 0.75 && rain.px < dry.px * 0.75, `${dry.h} ${rain.h} ${dry.px} ${rain.px}`);
  const [stop, slide] = [await run(false, { skid: true }, 8), await run(true, { skid: true }, 8)];
  assert.ok(-slide.pz > -stop.pz * 1.4, `${stop.pz} ${slide.pz}`);
  for (const mode of ['cruise', 'downhill']) assert.ok(createGame({ mode, wet: true }).stats.skid < createGame({ mode }).stats.skid * 0.7, mode);
});

test('서울: 멈춰 선 채 벽을 보고 있어도 핸들을 꺾으면 빠져나온다. 어디를 달려도 건물 안으로 들어가지 않는다', async () => {
  for (const [i, s] of SPOTS.entries()) {
    const g = await start(s);
    let still = 0;
    let far = 0;
    const from = [g.bike.px, g.bike.pz];
    go(g, (q) => ({ ...idle, pedal: true, steer: q.bike.v < 2 ? 1 : Math.sin(q.elapsed * 0.7 + i) }), 60, () => {
      still = g.bike.v < 1 && !g.bike.stun ? still + DT : 0;
      far = Math.max(far, Math.hypot(g.bike.px - from[0], g.bike.pz - from[1]));
      assert.ok(still < 6, `${s.name}에서 갇힘`);
      assert.ok((city.touch(g.bike.px, g.bike.pz, 0.42)?.deep || 0) < 0.3, `${s.name} 벽 속`);
    });
    assert.ok(far > 15, `${s.name} ${far}`); // 앞을 보지 않는 운전자라 보도 턱에 자주 막힌다
  }
});

test('서울: 차들은 길을 따라 움직이고, 서로 크게 겹치지 않는다', async () => {
  const g = await start(SPOTS[0], true);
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

test('서울: 차는 빨간불에 서고, 사람은 차가 선 뒤 횡단보도로 건너며 인도로 돌아온다', async () => {
  for (let t = 0; t < 80; t += 0.1) for (const s of [0, 1, 6, 7]) if (walkLight(s, t)) assert.equal(light(s, t).color, 'red');
  for (let t = 0; t < 80; t += 0.1) assert.ok(light(4, t).color === 'red' || light(5, t).color === 'red'); // 가로지르는 두 길이 함께 열리지 않는다
  const g = await start(SPOTS.find((s) => s.id === 'gangnam'), true);
  let [waited, ran, crossed, lost, n] = [0, 0, 0, 0, 0];
  const before = new Map();
  go(g, idle, 75, () => {
    for (const c of g.cars) {
      const end = c.way > 0 ? 1 : 0;
      const past = c.d > c.e.len - c.e.cut[end];
      if (c.red) waited++;
      const o = before.get(c);
      if (o && o.e === c.e && !o.past && past && c.e.sig[end] >= 0 && light(c.e.sig[end], g.elapsed).color === 'red' && light(c.e.sig[end], g.elapsed).since > 1.5) ran++;
      before.set(c, { e: c.e, past });
    }
    for (const p of g.peds) { if (p.cross) { crossed++; continue; } n++; const r = city.road(p.px, p.pz, 60, (o) => o.kind <= 2 && o.half > 3.3); /* 우회전 길 입구는 걸어서 건넌다 */ if (r && Math.hypot(r.x - p.px, r.z - p.pz) < r.road.half - 1.2) lost++; }
  });
  assert.ok(waited > 200 && ran < 4, `기다림 ${waited} 위반 ${ran}`);
  assert.ok(g.peds.length > 25 && crossed > 200 && lost / n < 0.04, `${g.peds.length}명 건넘 ${crossed} 차도 ${lost / n}`);
});

test('서울: 반포대교로 한강을 건너는 동안 물에 빠지지 않고, 섹터는 다가가면 들어오고 멀어지면 나간다', async () => {
  const c = makeCity(read('index'), async (i, j) => read(`${i}_${j}`));
  const s = SPOTS.find((o) => o.id === 'banpo');
  await c.open(...s.at);
  const g = createGame({ mode: 'seoul', order: 0, seed: 3 });
  Object.assign(g, { city: c, traffic: false, state: 'run' });
  place(g.bike, c, s);
  const b = g.bike;
  let wet = 0;
  for (let k = 0; k < 240 * 60; k++) {
    if (k % 30 === 0) { c.around(b.px, b.pz); await null; await new Promise(setImmediate); c.work(); }
    const r = c.road(b.px, b.pz, 40, (o) => /반포대로|반포대교|녹사평대로/.test(o.name));
    let steer = 0;
    if (r) { const h = Math.cos(r.h - b.h) >= 0 ? r.h : r.h + Math.PI; const off = (b.px - r.x) * Math.cos(h) + (b.pz - r.z) * Math.sin(h) - (r.road.half - 2.5); const e = h - b.h - off * 0.08; steer = Math.max(-1, Math.min(1, Math.atan2(Math.sin(e), Math.cos(e)) * 3)); }
    ride(g, { ...idle, pedal: true, steer }, DT);
    if (c.level(b.px, b.pz) - c.height(b.px, b.pz) > 2) wet++;
    if (b.pz > 6600) break;
  }
  assert.ok(b.pz > 6600 && wet > 300, `${b.px} ${b.pz} 물 위 ${wet}`);
  const many = c.sectors.size;
  assert.ok(many < 30);
  await c.open(...SPOTS[0].at); c.around(...SPOTS[0].at); c.around(...SPOTS[0].at);
  assert.ok(![...c.sectors.values()].some((q) => q.z > 5000), '먼 섹터가 남음');
});
