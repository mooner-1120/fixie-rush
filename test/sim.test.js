import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, dailyOrder, mateSpeeds, nextGrade, ORDERS, step, stepBike, gearStats, GEARS, multiplier } from '../src/sim.js';
import { readPad, padNames } from '../src/pad.js';
import { load, record, orderOpen } from '../src/garage.js';
import { DRIVERS, human, line, play } from './bot.js';

const DT = 1 / 60;
const idle = { steer: 0, pedal: false, resist: false, skid: false, sprint: false };
const started = (opt) => Object.assign(createGame(opt), { state: 'run' });
const empty = (opt) => Object.assign(started(opt), { cars: [], parked: [], statics: [], jay: [], crowds: [], lights: [] });
const run = (g, input, sec) => { for (let i = 0; i < sec / DT; i++) step(g, { ...idle, ...input }, DT); return g; };

test('빈 도로에서 스키드가 버티기보다, 버티기가 관성보다 빨리 멈춘다', () => {
  const stop = (input) => { const g = run(empty(), { pedal: true }, 8); const s = g.bike.s; run(g, input, 1.2); return g.bike.s - s; };
  assert.ok(stop({ skid: true }) < stop({ resist: true }));
  assert.ok(stop({ resist: true }) < stop({}));
});

test('스키드 중에는 페달이 잠기고, 평소에는 바퀴와 함께 돈다', () => {
  const g = run(empty(), { pedal: true }, 5);
  const c = g.bike.crank;
  run(g, {}, 0.5);
  assert.ok(g.bike.crank > c);
  const c2 = g.bike.crank;
  run(g, { skid: true }, 0.5);
  assert.equal(g.bike.crank, c2);
});

test('기어비가 크면 최고속도는 오르고 가속과 감속은 둔해진다', () => {
  const s = GEARS.map((x) => gearStats(x.ratio));
  for (let i = 1; i < s.length; i++) {
    assert.ok(s[i].vmax > s[i - 1].vmax);
    assert.ok(s[i].accel < s[i - 1].accel && s[i].skid < s[i - 1].skid && s[i].resist < s[i - 1].resist);
  }
});

test('댄싱은 체력을 쓰고 더 빠르다', () => {
  const a = run(empty(), { pedal: true }, 5);
  const b = run(empty(), { pedal: true, sprint: true }, 5);
  assert.ok(b.bike.v > a.bike.v && b.bike.hp < a.bike.hp);
});

test('충돌하면 콤보가 초기화되고 보행자 충돌은 크게 감점된다', () => {
  const g = run(empty(), { pedal: true }, 4);
  Object.assign(g, { combo: 6, comboT: 5, score: 8000 });
  g.peds.push({ kind: 'ped', s: g.bike.s + 3, x: g.bike.x, vx: 0, v: 0, len: 0.5, w: 0.5 });
  run(g, { pedal: true }, 0.5);
  assert.equal(g.combo, 0);
  assert.equal(g.score, 6500);
  assert.ok(g.bike.hp < 100);
});

test('근접 통과는 콤보와 점수를 올린다', () => {
  const g = run(empty(), { pedal: true }, 4);
  g.statics.push({ kind: 'barrier', s: g.bike.s + 5, x: g.bike.x + 1.2, len: 1, w: 1 });
  run(g, { pedal: true }, 1);
  assert.equal(g.combo, 1);
  assert.ok(g.score > 0);
  assert.equal(multiplier(100), 8);
});

test('시간 초과와 체력 소진은 실패', () => {
  const t = run(empty(), {}, 200);
  assert.equal(t.state, 'lost');
  const h = run(empty(), { pedal: true }, 3);
  h.bike.hp = 5;
  h.statics.push({ kind: 'barrier', s: h.bike.s + 4, x: h.bike.x, len: 1, w: 4 });
  run(h, { pedal: true }, 1);
  assert.equal(h.state, 'lost');
});

test('같은 방향 차량끼리 겹치지 않는다', () => {
  const g = started();
  const drive = human();
  for (let i = 0; g.state === 'run' && i < 60 * 130; i++) {
    step(g, drive(g), DT);
    if (i % 30) continue;
    for (const a of g.cars) for (const b of g.cars) {
      if (a === b || a.dir !== b.dir || Math.abs(a.x - b.x) > 1.5) continue;
      assert.ok(Math.abs(a.s - b.s) > (a.len + b.len) / 2 - 0.6, `겹침 s=${a.s.toFixed(0)}`);
    }
  }
});

test('자유 주행과 다운힐은 점수, 시간, 체력 없이 계속된다', () => {
  for (const mode of ['cruise', 'downhill']) {
    const g = Object.assign(createGame({ mode }), { state: 'run' });
    const drive = human();
    for (let i = 0; i < 60 * 240; i++) step(g, drive(g), DT);
    assert.equal(g.state, 'run', mode);
    assert.equal(g.score, 0);
    assert.equal(g.bike.hp, 100);
    assert.ok(g.bike.s > 2200, `${mode}: ${g.bike.s}`);
    assert.ok(g.cars.some((c) => c.s > g.bike.s), '차가 앞쪽에 계속 나타난다');
  }
});

test('산길 급커브: 최고 속도로 버티면 밀리고, 스키드로 돌면 버틴다', () => {
  const run = (skid) => {
    const g = Object.assign(createGame({ mode: 'downhill', env: () => ({ curv: 1 / 30, slope: -0.1 }) }), { state: 'run' });
    g.cars = [{ kind: 'car', dir: -1, lane: 0, s: 1e9, fresh: true }];
    g.bike.v = 21; g.bike.x = 0;
    for (let i = 0; i < 60; i++) step(g, { steer: 1, pedal: !skid, resist: false, skid, sprint: false }, DT);
    return g.bike.x;
  };
  assert.ok(run(false) < -2, `${run(false)}`);
  assert.ok(run(true) > run(false) + 2, `${run(true)}`);
});

test('게임패드: 스틱 유격은 무시하고 기운 만큼 꺾으며, 단추 이름은 기종을 따른다', () => {
  const pad = (axes, ...held) => readPad({ axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: false, value: held.includes(i) ? 1 : 0 })) });
  assert.deepEqual(pad([0.1, 0, 0, 0]).drive, { ...idle, long: false, hop: false, wheelie: false, back: false, hands: false });
  const half = pad([0.5, 0, 0, 0]).drive.steer;
  assert.ok(half > 0.2 && half < 0.6);
  assert.equal(pad([-1, 0, 0, 0]).drive.steer, -1);
  assert.deepEqual(pad([0, 0, 0, 0], 7, 5).drive, { ...idle, long: false, hop: false, wheelie: false, back: false, hands: false, pedal: true, sprint: true });
  assert.ok(pad([0, 0, 0, 0], 2).drive.long);
  const t = pad([0, 0, 0, 0], 4, 13).drive;
  assert.deepEqual([t.wheelie, t.back, t.hands], [true, true, false]);
  const r = pad([0, 0, 1, -1]);
  assert.deepEqual([r.look, r.tilt], [1, -1]); // 오른쪽 스틱으로 둘러본다
  assert.equal(pad([0, 0, 0.1, 0.1]).look, 0);
  assert.equal(readPad({ axes: [], buttons: [] }).drive.steer, 0); // 단추가 모자란 패드도 죽지 않는다
  assert.equal(padNames('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)').pedal, 'R2');
  assert.equal(padNames('Xbox 360 Controller (XInput STANDARD GAMEPAD)').pedal, 'RT');
});

test('물웅덩이를 밟으면 잠깐 방향이 거의 안 먹는다', () => {
  const turn = (wet) => {
    const g = run(empty(), { pedal: true }, 4);
    g.bike.vx = 0;
    if (wet) g.statics.push({ kind: 'puddle', s: g.bike.s, x: g.bike.x, len: 5, w: 2.6 });
    const x = g.bike.x;
    run(g, { steer: 1 }, 0.4);
    assert.equal(g.hits, 0);
    return g.bike.x - x;
  };
  assert.ok(turn(true) < turn(false) * 0.4);
});

test('주문마다 위험의 자리가 다르고, 교차로와 공사장에는 겹쳐 놓지 않는다', () => {
  for (let order = 0; order < ORDERS.length; order++) {
    const sets = [1, 2, 3].map((seed) => createGame({ order, seed }));
    assert.notDeepEqual(sets[0].jay, sets[1].jay);
    for (const g of sets) for (const s of [...g.jay, ...g.crowds, ...g.parked.filter((c) => c.pull === 0).map((c) => c.s)]) {
      assert.ok(g.job.crossings.every((c) => Math.abs(c.s - s) > 24) && g.job.zones.every(([a, b]) => s < a - 24 || s > b + 24), `${g.job.id} ${s}`);
    }
  }
});

test('결과표는 다음 등급까지 모자란 것을 알려 준다', () => {
  assert.equal(nextGrade({ grade: 'B', score: 12000, elapsed: 100, crashes: 5, job: ORDERS[0] }), 'A등급까지: 점수 1,000 더, 충돌 2번 줄이기');
  assert.equal(nextGrade({ grade: 'S', score: 30000, elapsed: 100, crashes: 0, job: ORDERS[0] }), '');
});

test('70% 넘게 가서 두 번 실패하면 다음 주문이 열린다', () => {
  const s = load();
  const fail = (at) => record(s, Object.assign(createGame(), { state: 'lost', grade: '-', bike: { s: at } }));
  fail(600); fail(1500);
  assert.ok(!orderOpen(s, 1));
  assert.equal(fail(1500).order, ORDERS[1]);
  assert.ok(!orderOpen(s, 2));
});

test('스키드를 톡톡 끊어 누르는 것은 페달만 밟는 것보다 느리고, 회피 보상도 없다', () => {
  const go = (tap) => {
    const g = run(empty(), { pedal: true }, 5);
    const s = g.bike.s;
    for (let i = 0; i < 60 * 20; i++) step(g, { ...idle, pedal: true, skid: tap && i % 78 < 17 }, DT);
    return g.bike.s - s;
  };
  assert.ok(go(true) < go(false));
  const g = run(empty(), { pedal: true }, 4);
  g.statics.push({ kind: 'barrier', s: g.bike.s + 5, x: g.bike.x + 1.2, len: 1, w: 1 });
  run(g, { skid: true }, 0.05);
  run(g, { pedal: true }, 1);
  assert.equal(g.slides, 0);
  assert.equal(g.combo, 1);
});

test('옆으로 미끄러져 피하면 들어올 때보다 빨라지고 점수를 더 받는다', () => {
  const g = run(empty(), { pedal: true }, 5);
  const v = g.bike.v;
  g.statics.push({ kind: 'barrier', s: g.bike.s + 4.8, x: g.bike.x - 0.7, len: 1, w: 1 });
  run(g, { skid: true, steer: -1 }, 0.55);
  let top = 0;
  for (let i = 0; i < 120; i++) { step(g, { ...idle, pedal: true }, DT); top = Math.max(top, g.bike.v); }
  assert.equal(g.crashes, 0);
  assert.equal(g.slides, 1);
  assert.ok(top > v, `${top} > ${v}`);
});

test('한 줄로만 달리며 거듭 부딪히면 피해가 줄지 않는다', () => {
  const g = run(empty(), { pedal: true }, 3);
  const loss = [];
  for (let i = 0; i < 4; i++) {
    g.bike.hp = 100; g.bike.x = 3.4; g.bike.ghost = 0; g.bike.stun = 0; g.bike.v = 10;
    g.statics = [{ kind: 'barrier', s: g.bike.s + 2, x: 3.4, len: 1, w: 1 }];
    for (let k = 0; k < 30 && g.crashes === i; k++) step(g, idle, DT);
    loss.push(100 - g.bike.hp);
  }
  assert.ok(loss[1] < loss[0] && loss[3] >= 26, loss.join());
});

test('오늘의 배달은 날짜마다 다르고 같은 날에는 같다', () => {
  assert.deepEqual(dailyOrder(20270101), dailyOrder(20270101));
  assert.notDeepEqual(dailyOrder(20270101), dailyOrder(20270102));
});

test('사람이 건너는 자리에는 주차된 차가 없다', () => {
  for (const order of [0, 1, 2]) for (let seed = 1; seed < 6; seed++) {
    const g = createGame({ order, seed });
    for (const c of g.parked.filter((p) => p.type !== 'bus' && p.pull === undefined)) {
      assert.ok(g.jay.every((s) => Math.abs(s - c.s) >= 5) && g.crowds.every((s) => Math.abs(s - c.s) >= 7), `${order} ${seed} ${c.s}`);
    }
  }
});

test('중앙선을 넘어온 차가 마주 가는 차를 뚫고 지나가지 않는다', () => {
  for (const order of [0, 1, 2]) {
    const g = createGame({ seed: 3, order });
    g.state = 'run';
    const drive = human({ ...DRIVERS['초보'], seed: 3 });
    while (g.state === 'run' && g.elapsed < 60) {
      step(g, drive(g), 1 / 60);
      const near = g.cars.filter((c) => Math.abs(c.s - g.bike.s) < 90);
      for (const a of near) for (const c of near) if (a.dir > c.dir) assert.ok(Math.abs(a.s - c.s) > (a.len + c.len) / 2 - 0.1 || Math.abs(a.x - c.x) > (a.w + c.w) / 2 - 0.12, `${order}번 주문 ${g.elapsed.toFixed(1)}초 ${a.type}, ${c.type}`);
    }
  }
});

test('넘어진 몸은 옆 차가 있는 쪽으로 눕지 않는다', () => {
  const g = empty();
  const car = (s, x, dir, v) => ({ kind: 'car', type: 'sedan', len: 4.4, w: 1.9, s, x, dir, lane: 0, off: 0, v, v0: v, vx: 0, tint: 0, door: 0, blink: 0 });
  Object.assign(g.bike, { s: 100, x: 1.2, v: 14 });
  g.cars = [car(104, 1.7, 1, 2), car(112, -1.7, -1, 9)];
  for (let i = 0; i < 30 && !g.bike.stun; i++) step(g, idle, DT);
  assert.ok(g.bike.stun > 0);
  assert.ok(g.bike.pushX > 2.5 && g.bike.fallSide === 1, `${g.bike.pushX}, ${g.bike.fallSide}`);
});

test('가로지르는 차에 부딪히면 그 차가 지나는 길 밖으로 물러난다', () => {
  const g = empty();
  Object.assign(g.bike, { s: 100, x: 3.4, v: 12 });
  g.cross = [{ kind: 'car', crossing: true, type: 'sedan', len: 1.9, w: 4.4, s: 104, x: 2, v: 0, vx: 4, dir: 1, tint: 0, door: 0 }];
  for (let i = 0; i < 60 && !g.bike.stun; i++) step(g, idle, DT);
  run(g, {}, 0.5);
  assert.ok(g.bike.stun > 0 && g.bike.s < 104 - 0.95 - 0.9, `${g.bike.s}`);
});

test('함께 달리는 자전거는 서로 겹치거나 눈앞에 나타나지 않는다', () => {
  for (const x of [3.4, 6.6]) {
    const mates = [0, 1, 2].map(() => ({ x: 6.6 }));
    const b = { s: 0, x, v: 0 };
    let time = 0;
    for (let i = 0; i < 60 * 300; i++) {
      b.v = i % 3000 < 400 ? 3 : i % 3000 < 700 ? 22 : i % 3000 < 800 ? 0 : 15.5;
      b.s += b.v * DT;
      time += DT;
      const old = mates.map((m) => m.s);
      const was = mates.map((m) => m.v);
      mateSpeeds(mates, b, time, DT);
      if (x === 3.4 && i > 1) assert.ok(Math.abs(mates[2].v - was[2]) < 1, `${time.toFixed(1)}초에 급정지`);
      if (i) mates.forEach((m, k) => assert.ok(Math.abs(m.s - old[k]) < 1 || m.s < b.s - 20, `${time.toFixed(1)}초에 순간이동`));
      for (const k of [0, 1]) assert.ok(mates[k + 1].s - mates[k].s > 3.5, `${time.toFixed(1)}초 간격 ${mates[k + 1].s - mates[k].s}`);
      if (x === 6.6) for (const m of mates) assert.ok(Math.abs(m.s - b.s) > 1.8, `${time.toFixed(1)}초에 나와 겹침`);
    }
  }
});

test('안 보고 핸들만 톡톡 건드려서는 배달을 끝내지 못한다', () => {
  let wins = 0;
  for (let seed = 101; seed < 107; seed++) wins += play((g) => ({ ...idle, pedal: true, steer: g.elapsed % 2 < 0.1 ? (g.elapsed % 4 < 2 ? 1 : -1) : 0 }), { seed, order: 1 }).state === 'won';
  assert.ok(wins <= 1, `6판 중 ${wins}판 완주`);
});

test('짧게 끊어 누르며 조향하는 사람은 안 보고 달리는 것으로 치지 않는다', () => {
  let wins = 0;
  for (let seed = 1; seed < 9; seed++) {
    const drive = human({ ...DRIVERS['초보'], seed });
    wins += play((g) => { const i = drive(g); return { ...i, steer: g.elapsed % 0.3 < 0.19 ? i.steer : 0 }; }, { seed, order: 0 }).state === 'won';
  }
  assert.ok(wins >= 3, `8판 중 ${wins}판 완주`);
});

test('롱 스키드는 짧은 스키드보다 훨씬 덜 느려지고, 페달은 똑같이 잠긴다', () => {
  const left = (input) => { const b = { ...empty().bike, v: 12, crank: 0 }; for (let i = 0; i < 60; i++) stepBike(b, { ...idle, ...input }, DT, gearStats(2.82)); return b; };
  const [long, short] = [left({ long: true }), left({ skid: true })];
  assert.ok(12 - long.v < (12 - short.v) / 5, `${long.v} ${short.v}`);
  assert.equal(long.crank, 0);
  const g = empty();
  g.bike.v = 14; g.state = 'run';
  run(g, { long: true }, 3); run(g, {}, 0.1);
  assert.ok(g.events.some((e) => e.type === 'long' && e.m > 30));
});

test('바니홉: 한 번 누르면 한 번 뛰고, 고깔은 넘지만 차는 넘지 못한다', () => {
  const g = started({ mode: 'cruise', order: 0, seed: 1 });
  g.cars = []; g.bike.v = 10;
  let [top, jumps, was] = [0, 0, false];
  for (let t = 0; t < 2; t += 1 / 60) { stepBike(g.bike, { ...idle, hop: true }, 1 / 60, g.stats); const up = g.bike.hopY > 0; if (up && !was) jumps++; was = up; top = Math.max(top, g.bike.hopY); }
  assert.ok(jumps === 1 && top > 0.5 && top < 0.7 && g.bike.hopY === 0, `${jumps}번 ${top}m`);
  const run = (kind, hop) => {
    const q = started({ mode: 'cruise', order: 0, seed: 1 });
    const o = { kind, s: q.bike.s + 6, x: q.bike.x, len: 0.4, w: 0.5, v: 0, vx: 0 };
    Object.assign(q, { cars: [], parked: [], statics: [o] });
    q.bike.v = 10;
    for (let t = 0; t < 1.2; t += 1 / 60) step(q, { ...idle, hop: hop && q.bike.s > o.s - 3.4 }, 1 / 60);
    return !!o.down || q.crashes > 0;
  };
  assert.deepEqual([run('cone', false), run('cone', true), run('barrier', true)], [true, false, true]);
});

test('트릭: 누르는 동안 이어지고, 끝나면 거리를 알리고, 넘어지면 치지 않는다', () => {
  const g = empty({ mode: 'cruise', seed: 1 });
  const said = () => g.events.splice(0).filter((e) => e.type === 'trick').map((e) => e.kind);
  run(g, { pedal: true }, 5);
  run(g, { pedal: true, wheelie: true }, 3);
  assert.equal(g.bike.wheel, 1);
  assert.equal(g.bike.sprinting, false);
  run(g, { pedal: true }, 1);
  assert.deepEqual(said(), ['wheelie']);
  const at = g.bike.s; // 백 라이딩: 한 번 누르면 돌고, 느려지지만 가던 길로 계속 간다
  run(g, { pedal: true, back: true }, 6);
  assert.ok(g.bike.back && g.bike.v < 8 && g.bike.v > 4 && g.bike.s > at, `${g.bike.v}`);
  run(g, { pedal: true }, 0.1);
  run(g, { pedal: true, back: true }, 0.1);
  assert.equal(g.bike.back, false);
  assert.deepEqual(said(), ['back']);
  run(g, { pedal: true, hands: true }, 3);
  run(g, { resist: true }, 12);
  run(g, { pedal: true }, 1);
  assert.deepEqual(said(), ['hands', 'stand']);
  run(g, { pedal: true, wheelie: true }, 4);
  g.bike.stun = 1;
  run(g, {}, 0.1);
  assert.deepEqual(said(), []);
});
