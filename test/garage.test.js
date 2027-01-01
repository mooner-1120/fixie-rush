import test from 'node:test';
import assert from 'node:assert/strict';

const disk = {};
globalThis.localStorage = { getItem: (k) => disk[k] ?? null, setItem: (k, v) => { disk[k] = v; } };
const { buy, load, save, tuneOf, unlocked, ITEMS } = await import('../src/garage.js');
const { EFFECTS } = await import('../src/effects.js');
const from = (raw) => { disk['fixie-rush'] = JSON.stringify(raw); return load(); };

test('자전거 부품과 기어는 모두 무료이고 효과만 돈으로 산다', () => {
  delete disk['fixie-rush'];
  const s = load();
  for (const kind in ITEMS) for (const id in ITEMS[kind]) assert.equal(unlocked(s, kind, id), !(kind in EFFECTS) || !ITEMS[kind][id].price, `${kind}:${id}`);
  assert.deepEqual(tuneOf(s), { accel: 1, vmax: 1, turn: 1 });
  assert.equal(buy(s, 'trail', 'petal'), false);
  s.money = 20000;
  assert.equal(buy(s, 'trail', 'petal'), true);
  assert.equal(buy(s, 'trail', 'petal'), false, '두 번 사지 않는다');
  const again = load();
  assert.deepEqual([again.trail, again.money, unlocked(again, 'trail', 'petal'), unlocked(again, 'trail', 'flame')], ['petal', 8000, true, false]);
});

test('예전에 산 프레임과 휠은 값을 한 번만 돌려주고, 달고 있던 것은 그대로 둔다', () => {
  const s = from({ model: 'vortex', wheel: 'deep', money: 500, owned: ['model:vortex', 'wheel:deep', 'wheel:deep'] });
  assert.deepEqual([s.model, s.wheel, s.money, s.owned], ['vortex', 'deep', 122500, []]);
  save(s);
  assert.equal(load().money, 122500);
});

test('사지 않은 효과가 저장에 있으면 기본으로 돌린다', () => {
  assert.equal(from({ trail: 'flame', owned: [] }).trail, 'none');
});

test('깨진 돈과 소리 크기는 고쳐 읽는다', () => {
  const s = from({ money: -5, owned: 'x', vol: { all: 900, music: 'a' } });
  assert.deepEqual([s.money, s.vol.all, s.vol.music, s.vol.sfx], [0, 100, 60, 80]);
});
