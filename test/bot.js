// 난이도 검증용 가상 운전자. 반응 지연, 0/1 조향, 부정확한 눈대중으로 사람을 흉내 낸다.
import { rng, step, createGame, doorBox, ORDERS } from '../src/sim.js';
import { makePath } from '../src/world.js';

const paths = [0, 1, 2].map(makePath);
const NONE = { steer: 0, pedal: false, resist: false, skid: false, sprint: false };

export function human(o = {}) {
  const c = { delay: 0.25, every: 0.2, look: 1.8, noise: 0.15, skidAt: 0.75, resAt: 0, sprintHp: 50, chase: 0, dead: 0.3, seed: 1, blindToMotion: false, ...o };
  const r = rng(c.seed * 977 + 5);
  const queue = [];
  const held = [];
  let next = 0;
  let cur = { tx: 3.4, f: 9 };
  return (g) => {
    const b = g.bike;
    const t = g.elapsed;
    if (t >= next) { next = t + c.every * (0.8 + 0.4 * r()); queue.push({ at: t + c.delay * (0.85 + 0.4 * r()), plan: plan(g) }); }
    while (queue.length && queue[0].at <= t) cur = queue.shift().plan;
    const d = cur.tx - (b.x + b.vx * 0.12);
    held.push(Math.abs(d) < c.dead ? 0 : Math.sign(d));
    const steer = held.length > 5 ? held[held.length - 6] : 0;
    if (b.v < 3 && cur.f < 1) return { ...NONE, steer: steer || (cur.tx > b.x ? 1 : -1), pedal: true };
    const skid = c.skidAt > 0 && cur.f < c.skidAt && b.v > 3;
    const resist = !skid && c.resAt > 0 && cur.f < c.resAt && b.v > 5;
    return { steer, pedal: !skid && !resist, skid, resist, sprint: cur.f >= c.look - 0.2 && b.hp > c.sprintHp };
  };

  // 갈 수 있는 자리마다 언제 부딪힐지 어림하고 가장 오래 비는 곳을 고른다
  function plan(g) {
    const b = g.bike;
    const objs = [...g.cars, ...g.cross, ...g.peds, ...g.statics, ...g.parked, ...g.parked.filter((p) => p.opened).map(doorBox)]
      .map((p) => (p.pull > 0.15 ? { ...p, x: 4.65, w: 5.1, len: 2.4 } : p)) // 나오기 시작한 트럭은 끝까지 나온다고 본다
      .filter((p) => p.s > b.s - 5 && p.s < b.s + 55 && !(p.down > 0)).map((p) => ({ p, err: (r() - 0.5) * 2 * c.noise }));
    const free = (tx) => {
      for (let t = 0; t < c.look; t += 0.08) {
        const x = b.x + Math.sign(tx - b.x) * Math.min(Math.abs(tx - b.x), 4.5 * Math.max(0, t - 0.1));
        const s = b.s + b.v * t;
        for (const { p, err } of objs) {
          const os = p.s + (p.dir || 1) * (p.v || 0) * t;
          const ox = p.x + err + ((p.crossing || p.kind === 'ped' || p.blink) && !c.blindToMotion ? p.vx * t : 0);
          if (Math.abs(os - s) < p.len / 2 + 1 && Math.abs(ox - x) < p.w / 2 + 0.5) return t;
        }
      }
      return c.look;
    };
    let best = { tx: b.x, f: 0, v: -9 };
    for (let tx = -6; tx <= 8.4; tx += 0.35) {
      const f = free(tx);
      let v = f - Math.abs(tx - b.x) * 0.06 - Math.max(0, -tx) * 0.12;
      if (c.chase && f >= c.look) for (const { p } of objs) {
        const gap = Math.abs(p.x - tx) - p.w / 2 - 0.32;
        if (!p.parked && p.kind !== 'cone' && p.s > b.s + 4 && p.s < b.s + 45 && gap > 0.3 && gap < 0.9) v += c.chase;
      }
      if (v > best.v) best = { tx, f, v };
    }
    return best;
  }
}

// 앞을 보지 않고 한 줄만 타는 운전자
export const line = (x0, sprint = false) => (g) => {
  const d = x0 - g.bike.x - g.bike.vx * 0.1;
  return { ...NONE, steer: Math.abs(d) < 0.12 ? 0 : Math.sign(d), pedal: true, sprint };
};

export function play(drive, opt = {}) {
  const g = Object.assign(createGame({ env: (s) => paths[ORDERS[opt.order || 0].town].sample(s), ...opt }), { state: 'run', log: [] });
  while (g.state === 'run') {
    step(g, drive(g), 1 / 60);
    for (const e of g.events.splice(0)) if (['crash', 'scrape'].includes(e.type)) g.log.push((e.type === 'scrape' ? '~' : '') + e.kind);
  }
  return g;
}

export const DRIVERS = {
  '초보, W만': { delay: 0.35, every: 0.4, look: 1.1, skidAt: 0, sprintHp: 200, noise: 0.3, blindToMotion: true, dead: 0.45 },
  '초보': { delay: 0.35, every: 0.4, look: 1.2, skidAt: 0.6, sprintHp: 70, noise: 0.3, blindToMotion: true, dead: 0.45 },
  '보통': {},
  '보통, 제동 없음': { skidAt: 0 },
  '보통, 버티기만': { skidAt: 0, resAt: 1 },
  '보통, 댄싱 없음': { sprintHp: 200 },
  '고수': { chase: 0.15, delay: 0.2, look: 2 },
};
