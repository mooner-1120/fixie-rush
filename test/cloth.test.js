import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCloth } from '../src/cloth.js';

const run = (wind, push, sec = 4) => {
  const c = makeCloth(4, 13, 0.17, 0.95);
  const pins = [0, 1, 2, 3].map((i) => [i * 0.056, 1.5, 0]);
  for (let t = 0; t < sec; t += 1 / 60) c.step(1 / 60, pins, (i, k) => wind[k], push);
  return { c, tip: [...c.p.slice(-3)] };
};
test('천: 바람이 없으면 늘어지고, 맞바람에는 뒤로 날리고, 늘어나거나 터지지 않는다', () => {
  const still = run([0, 0, 0]);
  assert.ok(still.tip[1] < 0.65 && Math.abs(still.tip[2]) < 0.1, `${still.tip}`);
  for (const v of [8, 16, 30]) {
    const { c, tip } = run([0, 0, v]);
    assert.ok(tip[2] > 0.6, `${v}m/s ${tip}`);
    for (let r = 1; r < 13; r++) { const [a, b] = [(r - 1) * 12, r * 12]; const d = Math.hypot(...[0, 1, 2].map((k) => c.p[b + k] - c.p[a + k])); assert.ok(d < 0.095 && d > 0.05, `${v}m/s ${r}번째 줄 ${d}`); }
  }
});
test('천: 몸 안으로 들어가지 않는다', () => {
  const { c } = run([0, 0, -3], (p, a) => { if (p[a + 2] < 0.05) p[a + 2] = 0.05; });
  for (let i = 4; i < c.n; i++) assert.ok(c.p[i * 3 + 2] > 0.03);
});
