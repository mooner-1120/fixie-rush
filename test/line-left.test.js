import test from 'node:test';
import assert from 'node:assert/strict';
import { line, play } from './bot.js';

test('앞을 보지 않고 한 줄만 타서는 완주하지 못한다: 반대편 차로', () => {
  for (let x = -8.5; x <= -0.5; x += 0.5) {
    const wins = [1, 2, 3].filter((seed) => play(line(x), { seed }).state === 'won');
    assert.ok(wins.length <= 1, `x=${x}: ${wins.length}/3`);
  }
});
