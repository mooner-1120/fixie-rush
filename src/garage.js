// 저장 데이터와 해금 조건
import { GEARS, MODES, ORDERS } from './sim.js';
import { FRAMES, WHEELS } from './bike.js';

const KEY = 'fixie-rush';
const RANK = { S: 4, A: 3, B: 2, C: 1 };
const fresh = () => ({ points: 0, best: null, bestScore: 0, grade: '', wins: 0, orders: {}, order: 0, mode: 'delivery', frame: 'yellow', wheel: 'spoke', gear: 'g48', muted: false });

export function load() {
  const s = fresh();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    // 형이 다른 값은 버린다
    for (const k in s) if (raw?.[k] !== undefined && (s[k] === null || typeof raw[k] === typeof s[k])) s[k] = raw[k];
  } catch { /* 저장소를 못 쓰거나 값이 깨졌으면 새로 시작 */ }
  if (!(s.best > 0)) s.best = null;
  if (!s.orders || Array.isArray(s.orders)) s.orders = {};
  if (s.wins && !s.orders.noon) s.orders.noon = { time: s.best, score: s.bestScore }; // 주문이 하나뿐이던 때의 기록
  if (!ORDERS[s.order] || !orderOpen(s, s.order)) s.order = 0;
  if (!Object.hasOwn(MODES, s.mode)) s.mode = 'delivery';
  for (const kind in ITEMS) if (!Object.hasOwn(ITEMS[kind], s[kind]) || !unlocked(s, kind, s[kind])) s[kind] = fresh()[kind];
  return s;
}
export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장 불가 환경에서도 게임은 계속 */ }
}

export const orderOpen = (s, i) => i === 0 || !!s.orders[ORDERS[i - 1].id];

const points = (n) => ({ need: `누적 ${n.toLocaleString()}점`, ok: (s) => s.points >= n });
const grade = (g) => ({ need: `${g}등급 배달`, ok: (s) => (RANK[s.grade] || 0) >= RANK[g] });
const time = (t) => ({ need: `${t}초 안에 배달`, ok: (s) => !!s.best && s.best <= t });
const wins = (n) => ({ need: n === 1 ? '첫 배달 완료' : `배달 ${n}번 완료`, ok: (s) => s.wins >= n });
const RULES = {
  frame: { red: points(8000), blue: points(40000), mint: grade('A'), black: grade('S') },
  wheel: { deep: points(20000), tri: time(122), disc: points(90000) },
  gear: { g49: wins(1), g52: wins(3) },
};
export const ITEMS = { frame: FRAMES, wheel: WHEELS, gear: Object.fromEntries(GEARS.map((g) => [g.id, { ...g, name: g.label }])) };
export const rule = (kind, id) => RULES[kind][id];
export const unlocked = (s, kind, id) => !RULES[kind][id] || RULES[kind][id].ok(s);

// 결과를 기록하고 새로 열린 항목을 돌려준다
export function record(s, g) {
  const locked = Object.entries(RULES).flatMap(([kind, r]) => Object.keys(r).filter((id) => !unlocked(s, kind, id)).map((id) => [kind, id]));
  const out = { newTime: false, newScore: false };
  const next = ORDERS.indexOf(g.job) + 1;
  const wasOpen = !ORDERS[next] || orderOpen(s, next);
  s.points += Math.round(g.state === 'won' ? g.score : g.score / 4);
  if (g.state === 'won') {
    s.wins++;
    s.best = Math.min(s.best || Infinity, g.elapsed);
    s.bestScore = Math.max(s.bestScore, g.score);
    const old = s.orders[g.job.id];
    out.newTime = !(old?.time <= g.elapsed);
    out.newScore = !(old?.score >= g.score);
    s.orders[g.job.id] = { time: out.newTime ? g.elapsed : old.time, score: out.newScore ? g.score : old.score };
    if ((RANK[g.grade] || 0) > (RANK[s.grade] || 0)) s.grade = g.grade;
  }
  save(s);
  if (!wasOpen && orderOpen(s, next)) out.order = ORDERS[next];
  out.unlocks = locked.filter(([kind, id]) => unlocked(s, kind, id)).map(([kind, id]) => ({ kind, id, name: ITEMS[kind][id].name }));
  return out;
}
