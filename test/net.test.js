import test from 'node:test';
import assert from 'node:assert/strict';
import { codeIn, makeHub, newCode, packPose, readCourse, readLook, readName, readPose, ROOM } from '../src/net.js';
import { load } from '../src/garage.js';
import { createGame, jostle } from '../src/sim.js';

const conn = () => ({ got: [], send(m) { this.got.push(m); } });

test('방: 늦게 온 친구도 누가 있는지와 코스를 알고, 소식은 보낸 사람을 뺀 모두에게 간다', () => {
  const heard = [];
  const hub = makeHub((from, m) => heard.push([from, m.t]));
  hub.send({ t: 'hi', name: '방장' });
  hub.send({ t: 'course', mode: 'trial' });
  const [a, b] = [conn(), conn()];
  const A = hub.join(a);
  A.take({ t: 'hi', name: '가', from: 0 }); // 남인 척해도 자리 번호는 방장이 붙인다
  const B = hub.join(b);
  assert.deepEqual(b.got.map((m) => [m.t, m.from ?? m.slot]), [['you', 2], ['hi', 0], ['course', 0], ['hi', 1]]);
  a.got = []; b.got = [];
  A.take({ t: 'pose' });
  A.take({ t: 'go', mode: 'trial' }); // 출발은 방장만 시킨다
  assert.deepEqual([a.got.length, b.got.map((m) => m.t)], [0, ['pose']]);
  A.leave(); A.leave();
  assert.deepEqual(b.got.at(-1), { t: 'bye', from: 1 });
  assert.deepEqual(heard, [[1, 'hi'], [1, 'pose'], [1, 'bye']]);
  assert.equal(hub.join(conn()).slot, 1); // 빈자리를 다시 쓴다
  for (let i = 3; i < ROOM; i++) assert.ok(hub.join(conn()));
  const late = conn();
  assert.equal(hub.join(late), null);
  assert.equal(late.got[0].t, 'full');
  assert.equal(B.slot, 2);
});

test('친구가 보낸 값은 확인하고 쓴다', () => {
  const root = { position: { toArray: () => [1, 2, 3] }, quaternion: { toArray: () => [0, 0, 0, 1] } };
  const sent = JSON.parse(JSON.stringify(packPose({ v: 12.34567, crank: 900, lean: 0.2, skid: true, rest: 'ready' }, root, 55, 'trial/1')));
  const { pose, at, s, place } = readPose(sent);
  assert.deepEqual([pose.v, pose.crank, pose.skid, pose.rest, pose.flat, at.length, s, place], [12.346, 900, true, 'ready', undefined, 7, 55, 'trial/1']);
  assert.equal(readPose({ ...sent, at: [1, 2, 'x', 0, 0, 0, 1] }), null);
  assert.equal(readPose({ t: 'pose' }), null);
  assert.equal(readPose({ ...sent, n: [1e9] }).pose.v, 60);
  const look = load();
  assert.equal(readLook(look).model, look.model);
  assert.equal(readLook({ ...look, model: 'constructor' }), null);
  assert.equal(readLook(null), null);
  assert.deepEqual([readName('  민수 ', 1), readName({}, 2), readName('', 0), readName('가'.repeat(99), 1).length], ['민수', '친구 2', '방장', 8]);
  const c = { mode: 'seoul', order: 0, spot: look.spot, sky: 'day', stroll: 1, seed: 5 };
  assert.deepEqual(readCourse({ ...c, t: 'go', from: 0 }), c);
  for (const bad of [{ mode: 'toString' }, { order: 99 }, { spot: 'x' }, { stroll: 9 }, { seed: 'a' }]) assert.equal(readCourse({ ...c, ...bad }), null);
  assert.equal(codeIn(`#room=${newCode()}`).length, 8);
  assert.equal(codeIn('#room=<script>'), null);
});

test('친구와 부딪힘: 옆은 밀려나고, 빠르게 들이받은 쪽만 넘어지고, 뛰면 넘어간다', () => {
  const meet = (o, bike = {}, city) => { const g = Object.assign(createGame({ mode: 'downhill' }), { state: 'run', city }); Object.assign(g.bike, { v: 12, x: 0, h: 0, px: 0, pz: 0, w: 0 }, bike); jostle(g, { along: 0, side: 0.4, up: 0, v: 12, drift: 0, ...o }); return g; };
  const right = meet({});
  assert.ok(right.bike.x < 0 && right.bike.vx < 0);
  assert.ok(meet({ side: -0.4 }).bike.vx > 0);
  assert.ok(meet({ drift: -3 }).bike.vx < right.bike.vx, '세게 밀면 더 밀린다');
  assert.ok(meet({}, {}, {}).bike.px < 0, '서울에서도 밀린다');
  const ram = meet({ along: 1, side: 0.1, v: 4 });
  assert.ok(ram.bike.stun > 0 && ram.crashes === 1);
  const rammed = meet({ along: -1, side: 0.1, v: 20 });
  assert.ok(!rammed.bike.stun && rammed.bike.v > 12);
  assert.equal(meet({ along: 1, side: 0.1, v: 10 }).bike.v, 10); // 살짝 닿으면 앞사람 속도에 맞춰진다
  for (const miss of [meet({ side: 0.7 }), meet({ along: 1.6 }), meet({ up: -0.6, along: 1, v: 0 }), meet({}, { ghost: 1 })]) assert.deepEqual([miss.bike.x, miss.bike.v, miss.events.length], [0, 12, 0]);
});
