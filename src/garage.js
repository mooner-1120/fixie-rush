// 저장 데이터와 해금 조건
import { GEARS, GOALS, LEN, MODES, ORDERS, dailyOrder } from './sim.js';
import { PARTS } from './bike.js';
import { SPOTS } from './city.js';
import { VOLUMES } from './audio.js';

const now = new Date();
const dayOf = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
ORDERS.push(dailyOrder(dayOf(now)));
const yesterday = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

const KEY = 'fixie-rush';
const RANK = { S: 4, A: 3, B: 2, C: 1 };
// 점수 없는 코스의 시간과 날씨. dusk가 없으면 달린 거리에 따라 해가 지고 뜬다
export const SKIES = { flow: { name: '달리며 바뀜' }, day: { name: '낮', dusk: 0 }, sunset: { name: '노을', dusk: 0.8 }, night: { name: '밤', dusk: 1, night: 1 }, rain: { name: '비', dusk: 0.3, rain: true }, snow: { name: '눈', dusk: 0.3, snow: true } };
// 하나씩 켜고 끄는 빛 효과
export const LIGHTS = { shadow: '그림자', rim: '가장자리 빛', rays: '빛줄기', bloom: '번지는 빛', fog: '안개', particles: '빛 입자', vignette: '비네트', grading: '색 보정', mirror: '빗길 반사', beam: '전조등 빛줄기' };
const fresh = () => ({ points: 0, best: null, bestScore: 0, grade: '', wins: 0, orders: {}, close: {}, stamps: {}, streak: { day: 0, n: 0 }, order: 0, mode: 'delivery', spot: 'gwanghwamun', first: false, tricks: {}, sky: 'flow', hints: {}, lights: {}, model: 'feather', frame: 'yellow', wheel: 'spoke', rim: 'silver', tire: 'black', bar: 'drop', seat: 'brown', rider: 'female_b', helmet: 'red', bag: 'blue', scarf: 'yellow', gear: 'g48', muted: false, vol: { all: 80, music: 60, sfx: 80, amb: 60 }, money: 0, trips: 0, owned: [] });

export function load() {
  const s = fresh();
  let raw;
  try {
    raw = JSON.parse(localStorage.getItem(KEY));
    // 형이 다른 값은 버린다
    for (const k in s) if (raw?.[k] !== undefined && (s[k] === null || typeof raw[k] === typeof s[k])) s[k] = raw[k];
  } catch { /* 저장소를 못 쓰거나 값이 깨졌으면 새로 시작 */ }
  if (!(s.best > 0)) s.best = null;
  s.vol = Object.fromEntries(Object.keys(VOLUMES).map((k) => [k, Number.isFinite(s.vol?.[k]) ? Math.max(0, Math.min(100, s.vol[k])) : fresh().vol[k]]));
  for (const k of ['money', 'trips']) if (!(s[k] >= 0)) s[k] = 0;
  if (!Array.isArray(raw?.owned)) s.owned = had(raw, s); // 부품에 값이 붙기 전의 저장
  // 주문 기록은 시간과 점수가 모두 숫자일 때만 믿는다
  s.orders = Object.fromEntries(Object.entries(s.orders || {}).filter(([, r]) => r?.time > 0 && Number.isFinite(r.time) && Number.isFinite(r.score)));
  if (s.orders.daily?.day !== ORDERS.at(-1).day) delete s.orders.daily; // 어제의 기록은 오늘 길과 상관없다
  if (!Number.isFinite(s.streak?.n) || !Number.isFinite(s.streak.day)) s.streak = { day: 0, n: 0 };
  if (!s.stamps || Array.isArray(s.stamps)) s.stamps = {};
  if (s.wins && s.best && !s.orders.noon) s.orders.noon = { time: s.best, score: s.bestScore }; // 주문이 하나뿐이던 때의 기록
  s.tricks = Object.fromEntries(Object.entries(s.tricks || {}).filter(([, n]) => n > 0));
  if (!s.close || Array.isArray(s.close)) s.close = {};
  s.lights = Object.fromEntries(Object.keys(LIGHTS).map((k) => [k, s.lights?.[k] !== false])); // 따로 끄지 않은 것은 켠다
  if (!ORDERS[s.order] || !orderOpen(s, s.order)) s.order = 0;
  if (!Object.hasOwn(MODES, s.mode)) s.mode = 'delivery';
  if (!SPOTS.some((o) => o.id === s.spot)) s.spot = SPOTS[0].id;
  if (!Object.hasOwn(SKIES, s.sky)) s.sky = 'flow';
  for (const kind in ITEMS) if (!Object.hasOwn(ITEMS[kind], s[kind]) || !unlocked(s, kind, s[kind])) s[kind] = fresh()[kind];
  return s;
}
export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장 불가 환경에서도 게임은 계속 */ }
}

export const orderOpen = (s, i) => i === 0 || !!s.orders[ORDERS[i - 1].id] || s.close[ORDERS[i - 1].id] >= 2; // 거의 다 가서 두 번 실패해도 다음 주문을 열어 준다

// 예전에는 프레임을 모두 거저 골랐고 휠은 점수로 열었다. 달고 있던 프레임과 열어 둔 휠은 그대로 갖는다
const had = (raw, s) => (!raw ? [] : [`model:${raw.model || 'vigorelli'}`, s.points >= 8000 && 'wheel:deep', s.points >= 40000 && 'wheel:tri', (RANK[s.grade] || 0) >= RANK.A && 'wheel:disc'].filter(Boolean));
export const cash = (n) => `${Math.round(n).toLocaleString()}원`;
const wins = (n) => ({ need: n === 1 ? '첫 배달 완료' : `배달 ${n}번 완료`, ok: (s) => s.wins >= n });
const stamps = (n) => ({ need: `도장 ${n}개`, ok: (s) => Object.keys(s.stamps).length >= n });
const RULES = {
  frame: { chrome: stamps(2), plated: stamps(5), neon: stamps(9) },
  gear: { g49: wins(1), g52: wins(3) },
};
for (const kind of ['model', 'wheel']) RULES[kind] = Object.fromEntries(Object.entries(PARTS[kind]).filter(([, o]) => o.price).map(([id, { price }]) => [id, { need: cash(price), price, ok: (s) => s.owned.includes(`${kind}:${id}`) }]));
export const ITEMS = { ...PARTS, gear: Object.fromEntries(GEARS.map((g) => [g.id, { ...g, name: g.label }])) };
export const rule = (kind, id) => RULES[kind][id];
export const unlocked = (s, kind, id) => !RULES[kind]?.[id] || RULES[kind][id].ok(s);

// 돈을 내고 부품을 갖는다. 모자라면 아무것도 바꾸지 않는다
export function buy(s, kind, id) {
  const price = rule(kind, id)?.price;
  if (!price || unlocked(s, kind, id) || s.money < price) return false;
  s.money -= price;
  s.owned.push(`${kind}:${id}`);
  s[kind] = id;
  save(s);
  return true;
}
// 지금 단 부품이 바꾸는 성능
export function tuneOf(look) {
  const all = [PARTS.model[look.model], PARTS.wheel[look.wheel]].map((o) => o.ride || {});
  return Object.fromEntries(['accel', 'vmax', 'turn'].map((k) => [k, all.reduce((v, r) => v * (r[k] || 1), 1)]));
}

// 결과를 기록하고 새로 열린 항목을 돌려준다
export function record(s, g) {
  const locked = Object.entries(RULES).flatMap(([kind, r]) => Object.keys(r).filter((id) => !unlocked(s, kind, id)).map((id) => [kind, id]));
  const out = { newTime: false, newScore: false };
  const next = ORDERS.indexOf(g.job) + 1;
  const wasOpen = !ORDERS[next] || orderOpen(s, next);
  out.money = g.state === 'won' ? Math.round(g.score / 200) * 100 : 0; // 1점에 0.5원
  s.money += out.money;
  s.points += Math.round(g.state === 'won' ? g.score : g.score / 4);
  if (g.state === 'lost' && g.bike.s > LEN * 0.7) s.close[g.job.id] = (s.close[g.job.id] || 0) + 1;
  if (g.state === 'won') {
    s.wins++;
    s.best = Math.min(s.best || Infinity, g.elapsed);
    s.bestScore = Math.max(s.bestScore, g.score);
    const old = s.orders[g.job.id];
    out.newTime = !(old?.time <= g.elapsed);
    out.newScore = !(old?.score >= g.score);
    s.orders[g.job.id] = { time: out.newTime ? g.elapsed : old.time, score: out.newScore ? g.score : old.score, grade: (RANK[old?.grade] || 0) >= RANK[g.grade] ? old.grade : g.grade };
    if (g.job.day) {
      s.orders.daily.day = g.job.day;
      if (s.streak.day !== g.job.day) s.streak = { day: g.job.day, n: s.streak.day === yesterday ? s.streak.n + 1 : 1 };
    }
    else out.stamps = GOALS.filter((k) => k.ok(g) && !s.stamps[`${g.job.id}-${k.id}`]);
    for (const k of out.stamps || []) s.stamps[`${g.job.id}-${k.id}`] = 1;
    if ((RANK[g.grade] || 0) > (RANK[s.grade] || 0)) s.grade = g.grade;
  }
  save(s);
  if (!wasOpen && orderOpen(s, next)) out.order = ORDERS[next];
  out.unlocks = locked.filter(([kind, id]) => unlocked(s, kind, id)).map(([kind, id]) => ({ kind, id, name: ITEMS[kind][id].name }));
  return out;
}

// 최고 기록의 발자취: 5m마다 지난 시각과 좌우 위치
const GHOST = 'fixie-ghost';
function ghosts() {
  try { return JSON.parse(localStorage.getItem(GHOST)) || {}; } catch { return {}; }
}
export function loadGhost(job) {
  const t = ghosts()[job.id];
  return t && t.day === job.day && Array.isArray(t.at) && t.at.length > 10 && t.at.every((p) => Number.isFinite(p?.[0]) && Number.isFinite(p[1])) ? t.at : null;
}
export function saveGhost(job, at) {
  try { localStorage.setItem(GHOST, JSON.stringify({ ...ghosts(), [job.id]: { day: job.day, at } })); } catch { /* 저장 불가 환경에서는 유령 없이 달린다 */ }
}
