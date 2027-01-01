// 저장 데이터와 차고에서 고르는 것
import { GEARS, GOALS, LEN, MODES, ORDERS, SPLITS, TRIAL, dailyOrder } from './sim.js';
import { PARTS } from './bike.js';
import { EFFECTS } from './effects.js';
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
const fresh = () => ({ points: 0, best: null, bestScore: 0, grade: '', wins: 0, orders: {}, close: {}, stamps: {}, streak: { day: 0, n: 0 }, order: 0, mode: 'delivery', spot: 'gwanghwamun', first: false, tricks: {}, trial: null, nick: '', sky: 'flow', hints: {}, lights: {}, model: 'feather', frame: 'yellow', wheel: 'spoke', rim: 'silver', tire: 'black', wheelF: 'spoke', rimF: 'silver', tireF: 'black', bar: 'drop', seat: 'brown', rider: 'female_b', helmet: 'red', bag: 'blue', scarf: 'yellow', trail: 'none', smoke: 'white', burst: 'none', gear: 'g48', muted: false, vol: { all: 80, music: 60, sfx: 80, amb: 60 }, money: 0, trips: 0, owned: [] });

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
  s.owned = Array.isArray(s.owned) ? [...new Set(s.owned)] : [];
  for (const id of s.owned) s.money += SOLD[id] || 0;
  s.owned = s.owned.filter((id) => !SOLD[id]);
  for (const k of ['wheel', 'rim', 'tire']) if (raw?.[k] && !raw[`${k}F`]) s[`${k}F`] = raw[k] === 'disc' ? 'deep' : raw[k]; // 앞뒤를 함께 고르던 때의 저장. 디스크는 뒤에만 달렸다
  // 주문 기록은 시간과 점수가 모두 숫자일 때만 믿는다
  s.orders = Object.fromEntries(Object.entries(s.orders || {}).filter(([, r]) => r?.time > 0 && Number.isFinite(r.time) && Number.isFinite(r.score)));
  if (s.orders.daily?.day !== ORDERS.at(-1).day) delete s.orders.daily; // 어제의 기록은 오늘 길과 상관없다
  if (!Number.isFinite(s.streak?.n) || !Number.isFinite(s.streak.day)) s.streak = { day: 0, n: 0 };
  if (!s.stamps || Array.isArray(s.stamps)) s.stamps = {};
  if (s.wins && s.best && !s.orders.noon) s.orders.noon = { time: s.best, score: s.bestScore }; // 주문이 하나뿐이던 때의 기록
  s.tricks = Object.fromEntries(Object.entries(s.tricks || {}).filter(([, n]) => n > 0));
  if (!(s.trial?.time > 0) || !Array.isArray(s.trial.splits) || s.trial.splits.length !== SPLITS || !s.trial.splits.every(Number.isFinite) || s.trial.id !== TRIAL.id) s.trial = null;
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

// 프레임과 휠을 돈으로 팔던 때의 값. 그때 산 것은 값을 돌려준다
const SOLD = { 'model:vigorelli': 72000, 'model:tipo': 15000, 'model:bianchi': 20000, 'model:vortex': 110000, 'model:precursa': 56000, 'model:lopro': 28000, 'model:kissena': 48000, 'model:look': 90000, 'model:langster': 36000, 'model:classic': 16000, 'wheel:deep': 12000, 'wheel:tri': 38000, 'wheel:disc': 60000 };
export const cash = (n) => `${Math.round(n).toLocaleString()}원`;
export const ITEMS = { ...PARTS, ...EFFECTS, gear: Object.fromEntries(GEARS.map((g) => [g.id, { ...g, name: g.label }])) };
export const unlocked = (s, kind, id) => !ITEMS[kind][id].price || s.owned.includes(`${kind}:${id}`); // 값이 붙은 것은 효과뿐이다

// 돈을 내고 효과를 갖는다. 모자라면 아무것도 바꾸지 않는다
export function buy(s, kind, id) {
  const { price } = ITEMS[kind][id];
  if (unlocked(s, kind, id) || s.money < price) return false;
  s.money -= price;
  s.owned.push(`${kind}:${id}`);
  s[kind] = id;
  save(s);
  return true;
}
// 지금 단 부품이 바꾸는 성능
export function tuneOf(look) {
  const half = (id) => Object.fromEntries(Object.entries(PARTS.wheel[id].ride || {}).map(([k, v]) => [k, Math.sqrt(v)])); // 앞뒤가 반씩 맡는다
  const all = [PARTS.model[look.model].ride, half(look.wheel), half(look.wheelF)];
  return Object.fromEntries(['accel', 'vmax', 'turn'].map((k) => [k, all.reduce((v, r) => v * (r[k] || 1), 1)]));
}

// 결과를 기록하고 새로 열린 주문을 돌려준다
export function record(s, g) {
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
  return out;
}

// 타임어택 기록. 더 빨랐을 때만 바꾸고, 견줄 수 있게 앞선 기록을 돌려준다
export function recordTrial(s, g) {
  const old = s.trial;
  const newTime = !(old?.time <= g.elapsed);
  if (newTime) { s.trial = { id: g.run.id, time: g.elapsed, splits: g.splits }; save(s); }
  return { old, newTime };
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
