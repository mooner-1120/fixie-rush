import test from 'node:test';
import assert from 'node:assert/strict';
import { GEARS } from '../src/sim.js';
import { human, play } from './bot.js';

test('모든 기어로 완주할 수 있다', () => {
  for (const { ratio } of GEARS) {
    const wins = [1, 2, 3, 4, 5, 6].filter((seed) => play(human({ seed }), { gear: ratio, seed }).state === 'won');
    assert.ok(wins.length >= 3, `기어 ${ratio}: ${wins.length}/6`);
  }
});
