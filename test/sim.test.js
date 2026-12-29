import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, gearStats, GEARS, LEN, multiplier } from '../src/sim.js';
import { bot } from './bot.js';

const DT = 1 / 60;
const idle = { steer: 0, pedal: false, resist: false, skid: false, sprint: false };
const started = (opt) => Object.assign(createGame(opt), { state: 'run' });
const empty = (opt) => Object.assign(started(opt), { cars: [], parked: [], statics: [], jay: [], lights: [] });
const run = (g, input, sec) => { for (let i = 0; i < sec / DT; i++) step(g, { ...idle, ...input }, DT); return g; };

function play(opt, botOpt) {
  const g = started(opt);
  while (g.state === 'run') step(g, bot(g, botOpt), DT);
  return g;
}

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
  Object.assign(g, { combo: 6, comboT: 5, score: 5000 });
  g.peds.push({ kind: 'ped', s: g.bike.s + 3, x: g.bike.x, vx: 0, v: 0, len: 0.5, w: 0.5 });
  run(g, { pedal: true }, 0.5);
  assert.equal(g.combo, 0);
  assert.equal(g.score, 3500);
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
  for (let i = 0; g.state === 'run' && i < 60 * 130; i++) {
    step(g, bot(g), DT);
    if (i % 30) continue;
    for (const a of g.cars) for (const b of g.cars) {
      if (a === b || a.dir !== b.dir || Math.abs(a.x - b.x) > 1.5) continue;
      assert.ok(Math.abs(a.s - b.s) > (a.len + b.len) / 2 - 0.6, `겹침 s=${a.s.toFixed(0)}`);
    }
  }
});

test('모든 기어로 완주할 수 있고, 아무것도 피하지 않으면 실패한다', () => {
  for (const { ratio } of GEARS) {
    const wins = [1, 2, 3, 4, 5, 6].map((seed) => play({ gear: ratio, seed })).filter((g) => g.state === 'won');
    assert.ok(wins.length >= 3, `기어 ${ratio}: ${wins.length}/6`);
  }
  assert.equal(run(started(), { pedal: true }, 200).state, 'lost');
  assert.ok(LEN > 0);
});
