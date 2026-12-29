// 난이도 검증용 자동 주행. 사람보다 조금 둔하게 앞을 내다보고 빈 길로 간다.
import { doorBox, CURB } from '../src/sim.js';

export function bot(g, opt) {
  // 0.1초마다만 판단한다. 사람 반응에 가깝고 계산도 가볍다.
  if (!g.botNext || g.elapsed >= g.botNext) {
    g.botNext = g.elapsed + 0.1;
    g.botInput = decide(g, opt);
  }
  return g.botInput;
}

function decide(g, { sprint = true, look = 2.2 } = {}) {
  const b = g.bike;
  const objs = [...g.cars, ...g.cross, ...g.peds, ...g.statics, ...g.parked, ...g.parked.filter((c) => c.opened).map(doorBox)]
    .filter((o) => o.s > b.s - 6 && o.s < b.s + 60 && !(o.down > 0));
  // 후보 위치로 옮겨 가는 동안 언제 부딪히는지 계산한다
  const free = (tx) => {
    for (let t = 0; t < look; t += 0.08) {
      const x = b.x + Math.sign(tx - b.x) * Math.min(Math.abs(tx - b.x), 5 * t);
      const s = b.s + b.v * t;
      for (const o of objs) {
        const os = o.s + (o.dir || 1) * (o.v || 0) * t;
        const ox = o.x + (o.crossing || o.kind === 'ped' ? o.vx * t : 0);
        if (Math.abs(os - s) < o.len / 2 + 1 && Math.abs(ox - x) < o.w / 2 + 0.5) return t;
      }
    }
    return look;
  };
  let best = b.x;
  let bestV = -1;
  for (let tx = -6.5; tx <= CURB - 0.8; tx += 0.35) {
    const v = free(tx) - Math.abs(tx - b.x) * 0.04 - Math.max(0, -tx) * 0.12;
    if (v > bestV) { bestV = v; best = tx; }
  }
  const f = free(best);
  const d = best - b.x;
  return {
    steer: Math.abs(d) < 0.12 ? 0 : Math.sign(d) * Math.min(1, Math.abs(d) * 1.6),
    pedal: f > 1.1 || b.v < 2.5,
    resist: f <= 1.1 && f > 0.7 && b.v >= 2.5,
    skid: f <= 0.7 && b.v >= 2.5,
    sprint: sprint && f >= look - 0.4 && b.hp > 55,
  };
}
