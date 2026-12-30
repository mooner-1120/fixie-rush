import test from 'node:test';
import assert from 'node:assert/strict';

const disk = {};
globalThis.localStorage = { getItem: (k) => disk[k] ?? null, setItem: (k, v) => { disk[k] = v; } };
const { buy, load, tuneOf, unlocked } = await import('../src/garage.js');
const from = (raw) => { disk['fixie-rush'] = JSON.stringify(raw); return load(); };

test('처음에는 값이 0원인 프레임만 있고, 돈이 모이면 살 수 있다', () => {
  delete disk['fixie-rush'];
  const s = load();
  assert.equal(s.model, 'feather');
  assert.deepEqual(tuneOf(s), { accel: 1, vmax: 1, turn: 1 });
  assert.equal(buy(s, 'model', 'tipo'), false);
  s.money = 20000;
  assert.equal(buy(s, 'model', 'tipo'), true);
  assert.equal(buy(s, 'model', 'tipo'), false, '두 번 사지 않는다');
  assert.equal(s.money, 5000);
  const again = load();
  assert.deepEqual([again.model, again.money, unlocked(again, 'model', 'tipo'), unlocked(again, 'model', 'look')], ['tipo', 5000, true, false]);
});

test('값이 붙기 전의 저장은 달고 있던 프레임과 열어 둔 휠을 지킨다', () => {
  const s = from({ wins: 3, points: 9000, grade: 'A', model: 'vortex', wheel: 'disc', frame: 'mint' });
  assert.deepEqual([s.model, s.wheel, s.frame], ['vortex', 'disc', 'mint']);
  assert.ok(unlocked(s, 'wheel', 'deep') && !unlocked(s, 'wheel', 'tri'));
});

test('깨진 돈과 소리 크기는 고쳐 읽는다', () => {
  const s = from({ money: -5, owned: 'x', vol: { all: 900, music: 'a' } });
  assert.deepEqual([s.money, s.vol.all, s.vol.music, s.vol.sfx], [0, 100, 60, 80]);
});
