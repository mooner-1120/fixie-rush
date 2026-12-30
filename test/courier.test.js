import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SPOTS } from '../src/city.js';
import { makeRouter } from '../src/route.js';
import { rng } from '../src/sim.js';
import { makeShift } from '../src/courier.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../assets/seoul/${name}.json`, import.meta.url)));
const stops = read('stops');
const find = makeRouter(read('route'));
const at = ([px, pz], v = 0) => ({ px, pz, h: 0, v, stun: 0 });

test('서울 배달: 어느 출발지에서든 갈 수 있는 주문이 나온다', () => {
  for (const s of SPOTS) {
    const list = makeShift(stops, find, rng(5)).offers(at(s.at));
    assert.ok(list.length >= 2, `${s.name} ${list.length}건`);
    for (const o of list) assert.ok(o.pay > 2000 && o.tip > 0 && o.limit > 30 && o.road && o.len < 6200, JSON.stringify(o));
    assert.equal(new Set(list.map((o) => o.shop)).size, list.length);
  }
});

test('서울 배달: 받아서 건네면 돈을 받고, 서지 않으면 지나친다', () => {
  const s = makeShift(stops, find, rng(1));
  const [o] = s.offers(at(SPOTS[0].at));
  s.accept(o);
  assert.equal(s.step(at(o.from, 9), 0.1), null);
  assert.equal(s.step(at(o.to), 0.1), null, '받기 전에는 건넬 수 없다');
  assert.equal(s.spill(), false, '받기 전에 넘어져도 음식은 그대로다');
  assert.equal(s.step(at(o.from), 0.1).type, 'pickup');
  assert.equal(s.goal.at, o.to);
  const e = s.step(at(o.to), 0.1);
  assert.equal(e.pay, o.pay + o.tip);
  assert.deepEqual([s.done, s.earned, s.job], [1, e.pay, null]);
});

test('서울 배달: 늦거나 넘어지면 팁이 줄지만 기본 배달비는 남는다', () => {
  const run = (sec, falls) => {
    const s = makeShift(stops, find, rng(1));
    const [o] = s.offers(at(SPOTS[0].at));
    s.accept(o);
    s.step(at(o.from), 0.1);
    for (let i = 0; i < falls; i++) s.spill();
    s.step(at([9e5, 0]), sec === 'late' ? o.limit + 9 : sec);
    return [s.step(at(o.to), 0).tip, o];
  };
  const [best, o] = run(1, 0);
  assert.equal(best, o.tip);
  assert.ok(run(1, 2)[0] < best && run(1, 2)[0] > 0);
  assert.equal(run('late', 0)[0], 0);
  assert.equal(run(1, 9)[0], 0);
});
