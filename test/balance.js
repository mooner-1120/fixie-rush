// 난이도 확인용: node test/balance.js
import { createGame, step, GEARS } from '../src/sim.js';
import { bot } from './bot.js';

for (const { label, ratio } of GEARS) for (const seed of [7, 1, 2, 3, 4]) {
  const g = Object.assign(createGame({ gear: ratio, seed }), { state: 'run' });
  const log = [];
  while (g.state === 'run') {
    step(g, bot(g), 1 / 60);
    for (const e of g.events.splice(0)) if (e.type === 'crash' || e.type === 'scrape') log.push(`${e.type === 'crash' ? '' : '~'}${e.kind}${e.dmg ? Math.round(e.dmg) : ''}@${g.bike.s.toFixed(0)}`);
  }
  console.log(label, seed, g.state, `${g.elapsed.toFixed(0)}s hp${g.bike.hp.toFixed(0)} s${g.bike.s.toFixed(0)} score ${g.score} ${g.grade} near ${g.near} combo ${g.maxCombo}`, log.join(' '));
}
