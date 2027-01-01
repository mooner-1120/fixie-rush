import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three.js';
import { FRAMES, sweep, R, layout, frameTubes, postTubes, fit } from '../src/frames.js';

const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * 1000;
test('프레임은 표에 적힌 길이와 각도대로 풀린다', () => {
  for (const [id, f] of Object.entries(FRAMES)) {
    const L = layout(f);
    assert.ok(Math.abs(L.rear[0] - R) < 1e-9 && Math.abs(L.front[0] - R) < 1e-9, `${id} 두 바퀴가 땅에 닿는다`);
    assert.ok(Math.abs(gap(L.bb, L.rear) - f.cs) < 0.01, `${id} 체인스테이`);
    assert.ok(Math.abs(gap(L.crown, L.front) - 367) < 0.5, `${id} 포크 길이`);
    const hta = Math.atan2(L.headTop[0] - L.crown[0], L.headTop[1] - L.crown[1]) * 180 / Math.PI;
    assert.ok(Math.abs(hta - f.hta) < 0.01, `${id} 헤드각 ${hta}`);
    assert.ok(L.ht > 75 && L.ht < 175, `${id} 헤드튜브 ${L.ht}`);
  }
});
test('표에 휠베이스가 함께 있는 프레임은 그 값과 1.5cm 안에서 맞는다', () => {
  for (const [id, base] of [['tipo', 969], ['bianchi', 959], ['vortex', 971], ['histogram', 945], ['tk2', 938], ['needle', 989], ['allez', 969], ['t1', 961], ['bigblock', 974], ['steamroller', 966.5]]) { const L = layout(FRAMES[id]); const w = gap(L.front, L.rear); assert.ok(Math.abs(w - base) < 15, `${id} ${w}`); }
});
test('차고가 색 견본으로 착각할 값이 없다', () => { for (const f of Object.values(FRAMES)) assert.ok(!f.color && !f.img && f.name); });
test('모든 관에 깨진 점이 없다', () => {
  for (const [id, f] of Object.entries(FRAMES)) { const { frame, fork, metal, forkMetal, label } = frameTubes(f); for (const g of [...Object.values(frame), ...Object.values(fork), metal, forkMetal, label].flat()) assert.ok(g.attributes.position.array.every(Number.isFinite), id); }
});
test('싯포스트는 프레임마다 다르고, 시트튜브 끝에서 안장까지 이어진다', () => {
  const list = Object.entries(FRAMES);
  assert.equal(new Set(list.map(([, f]) => JSON.stringify(f.post))).size, list.length);
  for (const [id, f] of list) for (const d of [0.06, 0.25]) {
    const { L, post } = frameTubes(f);
    const to = [post[0] + L.seat[0] * d, post[1] + L.seat[1] * d + (f.post.back || 0) / 1000];
    const ys = Object.values(postTubes(f, L, post, to)).flat().flatMap((g) => { const a = [...g.attributes.position.array]; assert.ok(a.every(Number.isFinite), id); return a.filter((_, i) => i % 3 === 1); });
    assert.ok(Math.min(...ys) < post[0] && Math.max(...ys) > to[0], id);
  }
});
test('라이더에 맞춰 프레임을 줄여도 바퀴 자리와 각도는 그대로다', () => {
  for (const [id, f] of Object.entries(FRAMES)) {
    const [a, b] = [layout(f), layout(fit(f, 0.55))];
    assert.ok(Math.abs(gap(a.front, a.rear) - gap(b.front, b.rear)) < 0.01, `${id} 휠베이스`);
    assert.ok(b.ht >= 81.9 && b.ht < a.ht, `${id} 헤드튜브 ${b.ht}`);
    const big = layout(fit(f, 0.9)); // 다리가 길면 그대로 탄다
    assert.ok(Math.abs(big.ht - a.ht) < 0.01 && gap(big.ttSeat, a.ttSeat) < 0.01, id);
  }
});
test('관의 면은 바깥을 본다', () => {
  for (const to of [[0, 1, 0], [0, 0.6, -0.8], [1, 0, 0]]) {
    const { position: p } = sweep([new THREE.Vector3(), new THREE.Vector3(...to)], () => [100, 100]).attributes;
    const { index } = sweep([new THREE.Vector3(), new THREE.Vector3(...to)], () => [100, 100]);
    const at = (i) => new THREE.Vector3().fromBufferAttribute(p, index.getX(i));
    // 면마다 원점까지의 부피를 더하면, 모두 바깥을 볼 때만 관의 부피가 나온다
    let v = 0;
    for (let i = 0; i < index.count; i += 3) v += at(i).dot(at(i + 1).cross(at(i + 2))) / 6;
    assert.ok(Math.abs(v - Math.PI * 0.05 ** 2) < 0.0003, `${to} ${v}`);
  }
});
