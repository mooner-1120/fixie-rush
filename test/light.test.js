import test from 'node:test';
import assert from 'node:assert/strict';

test('빛 효과: 저장된 적 없으면 모두 켜고, 끈 것만 꺼 두고, 모르는 이름은 버린다', async () => {
  let saved = null;
  globalThis.localStorage = { getItem: () => saved, setItem() {} };
  const { load, LIGHTS } = await import('../src/garage.js');
  assert.equal(Object.keys(LIGHTS).length, 10);
  assert.ok(Object.values(load().lights).every((v) => v === true));
  saved = JSON.stringify({ lights: { bloom: false, fog: true, gone: false } });
  assert.deepEqual(Object.entries(load().lights).filter(([, v]) => !v), [['bloom', false]]);
  saved = JSON.stringify({ lights: null });
  assert.ok(load().lights.shadow);
});
