// 난이도 확인: node test/balance.js [판 수] [주문 0~2]
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { DRIVERS, human, line, play } from './bot.js';

const seeds = Array.from({ length: +process.argv[2] || 12 }, (_, i) => i + 1);
const med = (a) => a.sort((x, y) => x - y)[a.length >> 1];
const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const count = (a) => Object.entries(a.reduce((o, k) => ({ ...o, [k]: (o[k] || 0) + 1 }), {})).map(([k, n]) => `${k}${n}`).join(' ');
function row(name, make) {
  const gs = seeds.map((seed) => play(make(seed), { seed, order: +process.argv[3] || 0 }));
  const won = gs.filter((g) => g.state === 'won');
  console.log(`${name.padEnd(12)} 완주 ${won.length}/${gs.length} ${mean(won.map((g) => g.elapsed)).toFixed(0)}초 점수 ${med(gs.map((g) => g.score))} 충돌 ${mean(gs.map((g) => g.hits)).toFixed(1)} 등급 ${count(gs.map((g) => g.grade))} | ${count(gs.flatMap((g) => g.log))} | 실패 ${gs.filter((g) => g.state === 'lost').map((g) => g.reason[0] + Math.round(g.bike.s)).join(' ')}`);
}

const rows = Object.entries(DRIVERS).map(([name, opt]) => [name, (seed) => human({ ...opt, seed })]);
for (const x of [0, 3.4, 6.5]) for (const sprint of [false, true]) rows.push([`눈 감고 x=${x}${sprint ? ' 댄싱' : ''}`, () => line(x, sprint)]);
if (isMainThread) {
  let next = 0;
  const run = () => next < rows.length && new Worker(new URL(import.meta.url), { workerData: next++, argv: process.argv.slice(2) }).on('exit', run);
  for (let i = 0; i < availableParallelism(); i++) run();
} else row(...rows[workerData]);
