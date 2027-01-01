// 게임 규칙과 물리. 렌더링을 모르는 순수 로직이라 node에서 그대로 테스트한다.
// 좌표: s = 도로를 따라간 거리(m), x = 중앙선 기준 좌우(m, 오른쪽 +). 우측통행.

export const LEN = 1800;
export const LANES = [1.7, 5.1];
export const PARK_X = 8.05;
export const CURB = 9.2;
// 배달은 규칙이 있는 본 게임, 나머지 둘은 점수도 시간도 체력도 없이 끝없이 달린다.
export const MODES = {
  delivery: { lanes: LANES, curb: CURB },
  cruise: { free: true, lanes: LANES, curb: CURB, same: 13, oncoming: 10, reach: 330 },
  seoul: { free: true, lanes: LANES, curb: 1e9, same: 0, oncoming: 0, reach: 330 }, // 길과 조향은 city.js가 맡는다
  courier: { free: true, lanes: LANES, curb: 1e9, same: 0, oncoming: 0, reach: 330 }, // 서울에서 하는 배달. 주문은 courier.js가 맡는다
  downhill: { free: true, lanes: [1.85], curb: 4.3, same: 1, oncoming: 3, reach: 480, skid: 0.62, vmax: 1.12, pull: 1, rush: 0.034 },
};
MODES.trial = { ...MODES.downhill, same: 0, oncoming: 0 }; // 시간을 재는 산길. 차가 없어 늘 같은 조건이다

export const SPLITS = 3; // 타임어택에서 시간을 재는 구간 수
export const TRIAL = { id: 'trial-1', seed: 271, len: 2400 }; // 늘 같은 산길. 길을 바꾸면 id도 바꿔야 옛 기록과 섞이지 않는다
// 배달 주문. 앞 주문을 끝내면 다음 주문이 열린다. busy는 차 간격, grip은 접지력 배율이다.
// town은 달리는 거리(world.js의 TOWNS), crossings 교차로, crowds 양쪽 단체 횡단, seams 차선 보수.
// zones 공사 구간, jay 무단횡단, pulls 트럭 출차, stops 정류장에 선 버스, puddles 물웅덩이. 구간 말고는 판마다 자리가 조금씩 바뀐다.
export const ORDERS = [
  { id: 'noon', name: '점심', item: '을지 냉면 2, 만두 1', note: '출차 트럭이 많습니다', combo: 10, time: 160, busy: 1.12, grip: 1, dusk: 0, grades: { S: [18000, 0.81, 1], A: [13000, 1, 3], B: [8000, 1, 6] },
    town: 0, crossings: [{ s: 330, cars: 0, peds: 5 }, { s: 700, cars: 2.6, peds: 4 }, { s: 1110, cars: 2.2, peds: 6 }, { s: 1520, cars: 1.9, peds: 6 }], crowds: [860], seams: [250, 1230],
    zones: [[1290, 1350]], jay: [500, 780, 1210, 1590], pulls: [420, 580, 930, 1030, 1430, 1680], stops: [], puddles: [] },
  { id: 'evening', name: '퇴근길', item: '김치찜 3, 공깃밥 4', note: '버스 앞에서 사람이 뛰어나옵니다', combo: 10, time: 168, busy: 0.95, grip: 1, dusk: 0.9, grades: { S: [18000, 0.81, 2], A: [13000, 1, 4], B: [8000, 1, 7] },
    town: 1, crossings: [{ s: 290, cars: 0, peds: 5 }, { s: 620, cars: 2.4, peds: 5 }, { s: 1060, cars: 0, peds: 6 }, { s: 1500, cars: 1.9, peds: 6 }], crowds: [700, 1420], seams: [380, 1160],
    zones: [[840, 890]], jay: [540, 1410], pulls: [1230, 1690], stops: [440, 770, 990, 1340, 1610], puddles: [] },
  { id: 'rain', name: '빗길', item: '파전 2, 막걸리잔 4', note: '물웅덩이를 밟으면 방향이 안 먹습니다', combo: 7, time: 168, busy: 1.08, grip: 0.72, dusk: 0.3, rain: true, grades: { S: [14000, 0.83, 3], A: [10000, 1, 5], B: [6000, 1, 8] },
    town: 2, crossings: [{ s: 360, cars: 0, peds: 5 }, { s: 820, cars: 2.4, peds: 4 }, { s: 1120, cars: 0, peds: 6 }, { s: 1560, cars: 2.2, peds: 5 }], crowds: [700, 1460], seams: [230, 960],
    zones: [[480, 540], [1290, 1350]], jay: [750, 1000, 1650], pulls: [620, 1210, 1440], stops: [890], puddles: [260, 400, 590, 750, 830, 960, 1050, 1180, 1250, 1400, 1470, 1580, 1660, 1720] },
];
// 오늘의 배달: 날짜로 정해지고 그날은 몇 번을 달려도 똑같은 길이다. day는 20261229 같은 수.
export function dailyOrder(day) {
  const r = rng(day);
  const some = (list, p) => list.filter(() => r() < p);
  const rain = r() < 0.35;
  const { town, crossings, zones } = ORDERS[Math.floor(r() * 3)];
  return {
    id: 'daily', name: '오늘의 배달', day, seed: day, town, crossings, zones,
    item: ['떡볶이 2, 튀김 1', '비빔밥 3', '칼국수 2, 겉절이', '제육 4, 계란말이', '설렁탕 2, 깍두기'][Math.floor(r() * 5)],
    note: '오늘만 나오는 길입니다', combo: 10, time: 168, busy: 0.95 + r() * 0.12, grip: rain ? 0.72 : 1, dusk: rain ? 0.3 : r() < 0.5 ? 0.9 : 0, rain,
    grades: { S: [18000, 0.81, 2], A: [13000, 1, 4], B: [8000, 1, 7] },
    crowds: [560, 860, 1230, 1440], seams: [250, 1180],
    jay: some([470, 780, 1230, 1620], 0.6), pulls: some([420, 580, 930, 1030, 1430, 1680], 0.6), stops: some([440, 770, 990, 1340, 1610], 0.5),
    puddles: rain ? some([260, 400, 590, 750, 960, 1050, 1180, 1400, 1580, 1660], 0.8) : [],
  };
}
// 주문마다 하나씩 받는 도장
export const GOALS = [
  { id: 'clean', name: '충돌 1번 이하', ok: (g) => g.crashes <= 1 },
  { id: 'combo', name: '콤보', ok: (g) => g.maxCombo >= g.job.combo },
  { id: 'slide', name: '스키드 회피 2번', ok: (g) => g.slides >= 2 },
];
export const SPRINT_FLOOR = 8;

export const GEARS = [
  { id: 'g46', label: '46×18', ratio: 2.56 },
  { id: 'g48', label: '48×17', ratio: 2.82 },
  { id: 'g49', label: '49×15', ratio: 3.27 },
  { id: 'g52', label: '52×14', ratio: 3.71 },
];

export function gearStats(ratio) {
  const k = ratio / 2.82;
  return { ratio, vmax: 16 * k ** 0.48, accel: 5.4 / k ** 1.3, resist: 4.2 / k, skid: 8.5 / k ** 0.9 };
}

export const CARS = {
  sedan: { len: 4.5, w: 1.8 },
  taxi: { len: 4.5, w: 1.8 },
  suv: { len: 4.6, w: 1.9 },
  truck: { len: 5.1, w: 1.8 },
  bus: { len: 10.8, w: 2.5 },
};

export function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const approach = (v, t, d) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
export const multiplier = (combo) => Math.min(8, 1 + Math.floor(combo / 2));

const WET = 0.6; // 점수 없는 코스에서 비가 올 때의 접지력. 배달의 빗길(0.72)보다 더 미끄럽다
export const LONG_SKID = 0.9; // m/s², 짧은 스키드의 10분의 1쯤

const HOP = 3.5; // 뛰어오르는 속도(m/s). 0.6m쯤 떠서 0.7초 뒤에 내려앉는다
const LOW = { cone: 0.3, puddle: 0 };
export function stepBike(b, input, dt, st, env = {}) {
  const stunned = b.stun > 0;
  // 바니홉: 누를 때마다 한 번. 떠 있는 동안은 밟지도, 미끄러지지도, 꺾지도 못한다
  if (input.hop && !b.hopHeld && !stunned && b.hopY === 0 && b.v > 1.5) b.hopV = HOP;
  b.hopHeld = !!input.hop;
  if (b.hopV || b.hopY) {
    b.hopV -= 9.8 * dt;
    b.hopY += b.hopV * dt;
    if (b.hopY <= 0) b.hopY = b.hopV = 0;
  }
  const air = b.hopY > 0;
  const steer = stunned ? 0 : input.steer;
  // 롱 스키드: 몸을 앞으로 실어 뒷바퀴를 가볍게 잠근다. 거의 느려지지 않는 대신 옆으로 크게 흐르지도 않는다.
  const long = !stunned && !air && !!input.long && !input.skid && b.v > (b.long ? 2 : 4);
  if (long !== !!b.long) b.skidTime = 0;
  b.long = long;
  b.skidding = long || (!stunned && !air && input.skid && b.v > 1.5);
  // 트릭. 백 라이딩은 누를 때마다 뒤로 돌거나 되돌아오고, 윌리와 노핸드는 누르는 동안만 한다
  const calm = !stunned && !air && !b.skidding;
  if (input.back && !b.backHeld && calm && (b.back || b.v > 1.5)) b.back = !b.back;
  b.backHeld = !!input.back;
  if (!calm || input.sprint) b.back = false;
  b.wheel = approach(b.wheel || 0, calm && !b.back && input.wheelie && b.v > (b.wheel ? 1.5 : 3) ? 1 : 0, dt * 2.4); // 앞바퀴를 든 정도 0~1
  b.hands = calm && !b.back && !b.wheel && !!input.hands && b.v > 2;
  b.loose = b.hands ? 0.4 : 1 - 0.5 * b.wheel; // 핸들이 듣는 정도
  b.sprinting = calm && !b.back && !b.wheel && input.sprint && input.pedal && !input.resist && b.hp > SPRINT_FLOOR;
  const vmax = st.vmax * (b.sprinting ? 1.28 : b.back ? 0.42 : b.wheel ? 0.8 : b.hands ? 0.9 : 1);

  let a = 0;
  if (air) a = -0.2;
  else if (b.long) a = -LONG_SKID * (st.grip || 1);
  else if (b.skidding) a = -st.skid;
  else if (stunned) a = -1;
  else if (input.resist) a = -st.resist * Number(input.resist) * (1 - 0.5 * clamp(b.v / 22, 0, 1)); // 빠를수록 다리로 못 버틴다
  else if (input.pedal) {
    a = st.accel * (b.sprinting ? 1.7 : 1) * (1 - b.v / vmax);
    if (b.boost > 0 && b.v < b.skidFrom) a = Math.max(a, 0) + b.boostBy; // 스키드로 잃은 만큼까지만 돌려받는다
    a = Math.max(a, b.back ? -3 : -1.6);
  } else a = -0.35 - 0.0025 * b.v * b.v;
  if (!air) a -= 9.8 * (env.pull || 0.45) * (env.slope || 0);
  b.boost = Math.max(0, b.boost - dt);
  b.v = Math.max(0, b.v + a * dt);
  b.acc = a;

  // 스키드 중에는 옆으로 더 크게 흐르고, 고속에서는 조향이 둔해진다.
  // 멈춰 서도 1.4m/s로는 옆걸음칠 수 있어야 정체 뒤에 갇히지 않는다.
  const latMax = b.skidding && !b.long ? Math.min(9, b.v * 0.95) : clamp(b.v * 0.6, 1.4, 5.6 * (st.turn || 1));
  const resp = (b.skidding && !b.long ? 34 : 28 - 13 * clamp(b.v / 20, 0, 1)) * (st.grip || 1) * (st.turn || 1) * (b.slip > 0 ? 0.12 : 1) * b.loose; // 젖은 길에서는 방향이 늦게 바뀌고 물웅덩이에서는 거의 안 먹는다
  if (!air) b.vx = approach(b.vx, steer * latMax, resp * dt);
  b.x += (b.vx - (env.curv || 0) * b.v * b.v * (0.35 + (env.rush || 0) * Math.max(0, b.v - 15))) * dt;

  b.skidTime = b.skidding ? b.skidTime + dt : 0;
  // 고정기어: 바퀴가 도는 만큼 페달이 돈다. 스키드 때만 둘 다 잠긴다.
  if (!b.skidding) b.crank += (b.back ? -1 : 1) * (b.v / (0.34 * st.ratio)) * dt;
  b.s += b.v * dt;
}

function buildCourse(rand, job) {
  const parked = [];
  const statics = [];
  const used = [];
  const nearCross = (s, m) => job.crossings.some((c) => Math.abs(c.s - s) < m);
  const nearZone = (s, m) => job.zones.some(([s0, s1]) => s > s0 - m && s < s1 + m);
  // 정해 둔 자리에서 앞뒤로 흔들되 교차로, 공사장, 다른 위험과는 떨어뜨린다
  const jitter = (list, apart) => list.map((s) => {
    for (let i = 0; i < 9; i++) {
      const at = s + (rand() - 0.5) * 70;
      if (nearCross(at, 32) || nearZone(at, 34) || used.some((u) => Math.abs(u - at) < apart)) continue;
      used.push(at);
      return at;
    }
    return null;
  }).filter(Boolean).sort((a, b) => a - b);
  const crowds = jitter(job.crowds, 45);
  const pulls = jitter(job.pulls, 45);
  const stops = jitter(job.stops, 45);
  const jay = jitter(job.jay, 45);
  const nearJay = (s) => jay.some((j) => Math.abs(j - s) < 5) || pulls.some((j) => Math.abs(j - s) < 9) || stops.some((j) => Math.abs(j - s) < 16);
  // 사람이 길을 다 건널 때까지 주차된 차를 뚫고 지나가지 않게 양쪽을 비운다
  const onWay = (s) => [...jay, ...stops.map((j) => j + 7.4)].some((j) => Math.abs(j - s) < 5) || crowds.some((j) => Math.abs(j - s) < 7);
  for (const side of [1, -1]) {
    for (let s = 30; s < LEN - 30; s += 6.6 + rand() * 1.2) {
      if (nearCross(s, 24) || onWay(s) || (side > 0 && (nearZone(s, 14) || nearJay(s))) || rand() < 0.32) continue;
      const type = ['sedan', 'taxi', 'suv', 'truck', 'sedan'][Math.floor(rand() * 5)];
      const c = { kind: 'car', parked: true, type, ...CARS[type], s, x: side * PARK_X, v: 0, vx: 0, dir: side, tint: Math.floor(rand() * 8), door: 0 };
      if (s > 170 && rand() < 0.2) c.opens = 1.5 + rand() * 0.5;
      parked.push(c);
    }
  }
  for (const s of pulls) parked.push({ kind: 'car', parked: true, pull: 0, type: 'truck', ...CARS.truck, s, x: PARK_X, v: 0, vx: 0, dir: 1, tint: Math.floor(rand() * 8), door: 0, yaw: 0 });
  for (const s of stops) {
    parked.push({ kind: 'car', parked: true, type: 'bus', ...CARS.bus, s, x: 7.9, v: 0, vx: 0, dir: 1, tint: rand() < 0.5 ? 2 : 5, door: 0, braking: true }); // 달리는 파란 버스와 한 덩어리로 보이지 않게 초록이나 빨강으로
    jay.push(s + 7.4); // 버스 앞머리에 가려 있다가 나온다
  }
  jay.sort((a, b) => a - b);
  // 차선을 따라 놓인 고깔: 두 차로 사이만 타고 가는 길을 막는다
  for (const s of jitter(job.seams, 30)) for (let i = 0; i < 4; i++) statics.push({ kind: 'cone', s: s + i * 3, x: 3.4 + (rand() - 0.5) * 0.2, len: 0.5, w: 0.5 });
  for (const s of jitter(job.puddles, 14)) statics.push({ kind: 'puddle', s, x: [1.7, 5.1, 3.4, 5.1, -1.7][Math.floor(rand() * 5)] + (rand() - 0.5), len: 5, w: 2.6 });
  for (const [s0, s1] of job.zones) {
    for (let i = 0; i < 7; i++) statics.push({ kind: 'cone', s: s0 - 24 + i * 4, x: 8.6 - i * 0.8, len: 0.5, w: 0.5 });
    for (let s = s0 + 5; s < s1; s += 5) statics.push({ kind: 'cone', s, x: 3.6, len: 0.5, w: 0.5 });
    statics.push({ kind: 'barrier', s: s0 + 2, x: 6.3, len: 0.7, w: 4.6 });
    statics.push({ kind: 'digger', s: (s0 + s1) / 2 + 4, x: 6.6, len: 6, w: 3 });
    statics.push({ kind: 'barrier', s: s1, x: 6.3, len: 0.7, w: 4.6 });
  }
  return { parked, statics, jay, crowds };
}

function buildTraffic(rand, busy) {
  const cars = [];
  const pick = () => {
    const r = rand();
    return r < 0.36 ? 'sedan' : r < 0.58 ? 'taxi' : r < 0.76 ? 'suv' : r < 0.91 ? 'truck' : 'bus';
  };
  const add = (lane, dir, s, v0) => {
    const type = pick();
    // 안쪽 차로에는 중앙선에 바짝 붙거나 넘어오는 차가 섞여 있다
    let off = (rand() - 0.5) * 0.5;
    const over = dir < 0 && lane === 0 && rand() < 0.3 && type !== 'bus';
    // 반대편 차는 차로 안에서 제각각 치우쳐 달린다. 차 사이의 한 줄만 타고 역주행하지 못하게 한다.
    if (dir < 0) off = (lane ? rand() * 1.75 - 0.9 : rand() - 0.7);
    if (type === 'bus') off = 0;
    cars.push({ kind: 'car', type, ...CARS[type], s, x: dir * LANES[lane] + off, off, over, lane, dir, v: v0, v0, vx: 0, tint: Math.floor(rand() * 8), door: 0, blink: 0, swerve: dir > 0 && type !== 'bus' && rand() < 0.3 });
    return CARS[type].len;
  };
  for (const lane of [0, 1]) {
    for (let s = 60 + lane * 30; s < LEN + 300; s += ((s < 260 ? 44 : 27) + rand() * 28) * busy) s += add(lane, 1, s, (7.2 + rand() * 2.4 + (lane ? 0 : 0.8)) * (s < 140 ? 0.6 : 1)); // 첫 차는 느려서 금방 따라잡는다
    for (let s = 90 + lane * 30; s < LEN + 1600; s += ((s < 420 ? 56 : 30) + rand() * 42) * busy) s += add(lane, -1, s, 9 + rand() * 2.5);
  }
  return cars;
}

// 끝없는 모드의 차: 뒤로 사라지면 앞쪽 빈자리에 다시 놓는다
function recycleTraffic(g) {
  const b = g.bike;
  const { mode } = g;
  if (!g.cars.length) for (let i = 0; i < mode.same + mode.oncoming; i++) {
    const dir = i < mode.same ? 1 : -1;
    g.cars.push({ kind: 'car', dir, lane: i % mode.lanes.length, s: -999, fresh: true });
  }
  for (const c of g.cars) {
    if (c.s > b.s - 70 && c.s < b.s + mode.reach + 60) continue;
    const s = b.s + (c.fresh ? 60 + g.rand() * (mode.reach - 60) : mode.reach - g.rand() * 60);
    if (g.cars.some((o) => o !== c && o.dir === c.dir && o.lane === c.lane && Math.abs(o.s - s) < 26)) continue;
    const type = ['sedan', 'taxi', 'suv', 'truck', 'sedan', mode.lanes.length > 1 ? 'bus' : 'suv'][Math.floor(g.rand() * 6)];
    const v0 = (c.dir > 0 ? 7.5 : 9.5) + g.rand() * 2.5;
    Object.assign(c, { type, ...CARS[type], s, x: c.dir * mode.lanes[c.lane], off: 0, v: v0, v0, vx: 0, tint: Math.floor(g.rand() * 8), door: 0, blink: 0, ahead: true, touched: false, grace: 0, fresh: false, swerve: c.dir > 0 && mode.lanes.length > 1 && g.rand() < 0.4 });
  }
}

// 자유 주행의 다른 자전거들: 나를 천천히 앞질렀다 뒤처졌다 하며 함께 달린다. 갑자기 나타나지 않고 서로 5m는 떨어진다.
export function mateSpeeds(mates, b, time, dt) {
  let prev;
  return mates.map((m, i) => {
    const want = 8 + i * 11 + 15 * Math.sin(time * 0.05) + 4 * Math.sin(time * 0.11 + i * 2);
    if (time <= dt) m.s = b.s + want;
    if (m.s < b.s - 60) m.s = b.s - 45 + i * 6; // 뒤로 멀리 처지면 안 보이는 곳에서 다시 따라온다
    const gap = m.s - b.s;
    let v = Math.min(24, Math.max(0, b.v + Math.max(-3, Math.min(3, (want - gap) * 0.25))));
    if (Math.abs(b.x - m.x) < 1 && Math.abs(gap) < 6) v = gap > 0 ? Math.max(v, b.v) : Math.min(v, b.v * 0.98);
    if (Math.abs(b.x - m.x) < 1 && Math.abs(gap) < 2.2) v = gap > 0 ? b.v + 5 : Math.max(0, b.v - 5); // 내가 옆에서 파고들면 얼른 비켜 준다
    // 내가 넘어져도 갑자기 멈추지 않고 천천히 속도를 맞춘다. 바로 옆에 붙었을 때만 예외다.
    if (time > dt && !(Math.abs(b.x - m.x) < 1 && Math.abs(gap) < 6)) v = approach(m.v ?? v, v, 9 * dt);
    if (prev && m.s - prev.s < 5) v = Math.max(v, prev.v);
    m.v = v;
    m.s += v * dt;
    prev = { s: m.s, v };
    return v;
  });
}

function cruiseParked(rand, job) {
  return buildCourse(rand, job).parked.filter((c) => c.pull === undefined && c.type !== 'bus').map((c) => ({ ...c, opens: 0 }));
}

export function createGame({ gear = GEARS[1].ratio, seed = 7, env = () => ({}), mode = 'delivery', order = 0, run = null, wet = false, tune = {} } = {}) {
  const job = mode === 'delivery' ? ORDERS[order] : { ...ORDERS[order], grip: wet ? WET : 1 };
  const rand = rng(seed);
  const rules = MODES[mode];
  const course = rules.free ? { parked: mode === 'cruise' ? cruiseParked(rand, job) : [], statics: [], jay: [], crowds: [] } : buildCourse(rand, job);
  const { parked, statics } = course;
  const stats = gearStats(gear);
  stats.grip = job.grip;
  stats.skid *= (rules.skid || 1) * job.grip;
  stats.vmax *= (rules.vmax || 1) * (tune.vmax || 1);
  stats.accel *= tune.accel || 1;
  stats.turn = tune.turn || 1;
  return {
    rand, env, stats, mode: rules, job, free: !!rules.free, run, splits: [], rails: 0,
    bike: { s: 0, x: mode === 'downhill' || mode === 'trial' ? 1.85 : 3.4, v: 0, vx: 0, hp: 100, crank: 0, stun: 0, ghost: 0, boost: 0, skidTime: 0, hopY: 0, hopV: 0, skidding: false, sprinting: false, acc: 0 },
    cars: rules.free ? [] : buildTraffic(rand, job.busy), parked, statics, peds: [], cross: [],
    lights: job.crossings.map((c) => ({ ...c, state: 'green', t: 0, next: [0, 1] })),
    jay: course.jay, crowds: course.crowds,
    time: job.time, elapsed: 0, state: 'ready', reason: '',
    score: 0, stale: 0, nearX: 99, combo: 0, comboT: 0, maxCombo: 0, near: 0, hits: 0, crashes: 0, slides: 0, skidBest: 0, topSpeed: 0,
    events: [],
  };
}

export const emit = (g, type, data = {}) => g.events.push({ type, ...data });

function gain(g, base, label, big) {
  if (g.free) return;
  const pts = Math.round(base * multiplier(g.combo));
  g.score += pts;
  emit(g, 'gain', { pts, label, big, combo: g.combo });
}
function addCombo(g) {
  if (g.free) return;
  g.combo++;
  g.comboT = 5;
  g.maxCombo = Math.max(g.maxCombo, g.combo);
}
function breakCombo(g) {
  if (g.combo > 1) emit(g, 'comboLost', { combo: g.combo });
  g.combo = 0;
  g.comboT = 0;
}

function stepTraffic(g, dt) {
  const b = g.bike;
  const byLane = {};
  for (const c of g.cars) (byLane[c.dir * (c.lane + 1)] ||= []).push(c);
  const walkers = [...g.peds.filter((p) => Math.abs(p.x) < 7.5), ...g.parked.filter((c) => c.pull > 0.2)];

  const merging = g.cars.filter((c) => c.blink);

  for (const key in byLane) {
    const list = byLane[key].sort((p, q) => q.dir * q.s - p.dir * p.s); // 앞차부터
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const front = c.dir * c.s + c.len / 2;
      let gap = 1e9;
      let lead = 0;
      const block = (g2, v = 0) => { if (g2 < gap) { gap = g2; lead = v; } };
      if (i > 0) block(list[i - 1].dir * list[i - 1].s - list[i - 1].len / 2 - front, list[i - 1].v);
      // 차선을 바꾸는 동안에는 두 차로의 앞차를 모두 본다
      for (const m of c.blink ? g.cars : merging) {
        const d = m.dir * m.s - m.len / 2 - front;
        if (m !== c && m.dir === c.dir && Math.abs(m.x - c.x) < 2.2 && d > -m.len / 2 && d < 60) block(d, m.v);
      }
      for (const l of g.lights) {
        const stop = c.dir * l.s - 13 - front;
        if (l.state === 'red' && stop > -2) block(stop);
      }
      for (const p of walkers) {
        const d = c.dir * p.s - front;
        if (d > 0 && d < 30 && Math.abs(p.x - c.x) < (p.pull ? 3.4 : 2.4)) block(d - (p.pull ? 3 : 1));
      }
      if (c.dir > 0) {
        const d = b.s - 1 - front;
        if (d > -0.5 && d < 40 && Math.abs(b.x - c.x) < c.w / 2 + (b.stun > 0 ? 1.6 : 0.4)) {
          block(d - 4, b.v); // 뒤차는 자전거와 거리를 둔다
          if (d < 9 && b.v < 4 && !(c.honk > 0)) { c.honk = 4; emit(g, 'honk', { car: c }); }
        }
        if (c.lane === 1 && !g.free) for (const [s0] of g.job.zones) {
          const d2 = s0 - 28 - front;
          if (d2 > -3 && d2 < 90) {
            block(d2);
            tryMerge(g, c, 0, byLane[1], 1);
          }
        }
        // 뒤에서 자전거가 다가올 때 깜빡이를 켜고 끼어드는 차
        const ahead = c.s - b.s;
        if (c.swerve && ahead > 14 && ahead < 34 && c.v > 5 && !nearClosed(g, c.s)) {
          c.swerve = false;
          tryMerge(g, c, 1 - c.lane, byLane[2 - c.lane], 1.1);
        }
      } else if (b.stun > 0 && c.s - b.s > 0 && c.s - b.s < 26 && Math.abs(b.x + b.fallSide * 0.7 - c.x) < c.w / 2 + 1.3) {
        block(-b.s - 3 - front); // 넘어진 사람 앞에서는 마주 오던 차도 선다
      } else if (c.over && c.s - b.s < 80 && c.s - b.s > 20) {
        c.over = false;
        c.home = c.off; // 중앙선을 밟고 달려온다
        c.flash = 3;
        if (Math.abs(b.x) < 2) emit(g, 'warn', { text: '중앙선 넘어오는 차' });
      } else if (Math.abs(b.x - c.x) < 1.5 && c.s - b.s > 0 && c.s - b.s < 38 && !(c.honk > 0)) {
        c.honk = 6;
        emit(g, 'honk', { car: c });
      }
      // 마주 오는 차가 가까우면 제 차로로 돌아가 서로 뚫고 지나가지 않게 한다
      if (c.home !== undefined) c.off = g.cars.some((o) => o.dir > 0 && o.x < 3.4 && c.s - o.s > -(c.len + o.len) / 2 && c.s - o.s < 32) ? c.home : 1.45;
      c.flash = Math.max(0, (c.flash || 0) - dt);
      c.honk = Math.max(0, (c.honk || 0) - dt);
      const safe = Math.max(0, lead) + Math.sqrt(9 * Math.max(0, gap - 2.2)) * 0.8;
      const target = gap < 2.2 ? 0 : Math.min(c.v0, safe);
      c.braking = target < c.v - 0.3;
      c.v = approach(c.v, target, (target > c.v ? 2.6 : 8) * dt);
    }
  }
  for (const c of g.cars) {
    if (c.wait > 0) c.wait -= dt;
    else {
      const goal = c.dir * g.mode.lanes[c.lane] + c.off;
      const x = approach(c.x, goal, (c.v > 0.5 ? 2.1 : 0) * dt);
      c.vx = (x - c.x) / dt;
      c.x = x;
      if (x === goal) c.blink = 0;
    }
    c.s += c.dir * c.v * dt;
  }
}
const nearClosed = (g, s) => !g.free && (g.job.zones.some(([s0, s1]) => s > s0 - 110 && s < s1 + 10) || g.job.crossings.some((c) => Math.abs(c.s - s) < 30));

function tryMerge(g, c, lane, list = [], wait = 0) {
  const b = g.bike;
  if (Math.abs(b.s - c.s) < c.len / 2 + 4 && Math.abs(b.x - LANES[lane]) < 2.4) return;
  if (c.wait > 0 || c.lane === lane) return;
  if (list.some((o) => Math.abs(o.s - c.s) < (o.len + c.len) / 2 + 3)) return;
  c.lane = lane;
  c.blink = Math.sign(LANES[lane] - c.x);
  c.wait = wait;
}

function stepLights(g, dt) {
  if (g.free) return;
  const b = g.bike;
  for (const l of g.lights) {
    const d = l.s - b.s;
    if (l.state === 'green' && d < 125 && d > 0 && !l.done) {
      l.state = 'yellow';
      l.t = 1.6;
    } else if (l.state === 'yellow' && (l.t -= dt) <= 0) {
      l.state = 'red';
      l.t = 0;
      l.done = true;
      for (let i = 0; i < l.peds; i++) {
        const dir = i % 2 ? 1 : -1;
        const near = i % 3 !== 2;
        g.peds.push({ ...ped(g, l.s + (near ? -9.5 : 9.5) + g.rand() * 1.6, -dir * (9.8 + Math.floor(i / 2) * 1.1 + g.rand() * 0.6), dir * (1.3 + g.rand() * 0.7)), tint: (Math.round(l.s) + i) % 12 });
      }
    } else if (l.state === 'red') {
      l.t += dt;
      if (d < -25 || l.t > 16) l.state = 'green';
      if (l.cars && d > 0) for (const i of [0, 1]) {
        l.next[i] -= dt;
        if (l.next[i] <= 0) {
          l.next[i] = l.cars * (0.9 + g.rand() * 0.7);
          const dir = i ? 1 : -1;
          const type = ['sedan', 'taxi', 'suv', 'truck'][Math.floor(g.rand() * 4)];
          const dim = CARS[type];
          g.cross.push({ kind: 'car', crossing: true, type, len: dim.w, w: dim.len, s: l.s + dir * 2.4, x: -dir * 62, v: 0, vx: dir * 9.5, dir, tint: Math.floor(g.rand() * 8), door: 0 });
        }
      }
    }
  }
  for (const c of g.cross) {
    // 넘어진 사람이 가는 길에 있으면 선다
    const d = (b.x - c.x) * c.dir - c.w / 2;
    const stop = b.stun > 0 && Math.abs(c.s - b.s) < c.len / 2 + 1.5 && d > -0.5 && d < 14;
    c.vx = c.dir * approach(Math.abs(c.vx), stop ? 0 : 9.5, (stop ? 14 : 5) * dt);
    c.x += c.vx * dt;
  }
  g.cross = g.cross.filter((c) => Math.abs(c.x) < 70);
}
const ped = (g, s, x, vx, runner = false) => ({ kind: 'ped', s, x, vx, v: 0, len: 0.5, w: 0.5, runner, tint: Math.floor(g.rand() * 12), id: g.rand() });

function stepPeds(g, dt) {
  const b = g.bike;
  while (g.jay.length && g.jay[0] - b.s < Math.max(22, b.v * 2.5)) {
    const s = g.jay.shift();
    g.peds.push(ped(g, s, 10.2, -2.7, true));
    emit(g, 'warn', { text: g.parked.some((c) => c.type === 'bus' && Math.abs(c.s + 7.4 - s) < 1) ? '버스 앞에서 무단횡단' : '오른쪽에서 무단횡단' });
  }
  // 양쪽에서 네 명씩 마주 걸어온다. 가운데 틈이 닫히기 전에 지나거나, 스키드로 세우고 기다린다.
  while (g.crowds.length && g.crowds[0] - b.s < Math.max(34, b.v * 3)) {
    const s = g.crowds.shift();
    for (const d of [-1, 1]) for (let i = 0; i < 4; i++) g.peds.push({ ...ped(g, s + (g.rand() - 0.5) * 1.6 + d * 0.8, d * (9.9 + i * 1.35), -d * 2.5, i === 0), tint: (Math.round(s) + i * 2 + (d > 0 ? 1 : 0)) % 12 }); // 같은 사람이 둘 나오지 않게
    emit(g, 'warn', { text: '양쪽에서 단체 횡단' });
  }
  for (const p of g.peds) {
    if (p.down > 0) p.down -= dt;
    else if (!g.cars.some((c) => Math.abs(c.s - p.s) < c.len / 2 + 0.5 && Math.abs(c.x - p.x) < c.w / 2 + 0.6 && (c.x - p.x) * p.vx > 0)) p.x += p.vx * dt; // 앞을 막은 차가 지나가길 기다린다
  }
  g.peds = g.peds.filter((p) => Math.abs(p.x) < 17 && p.s > b.s - 40);
  let left = false;
  for (const c of g.parked) {
    const d = c.s - b.s;
    c.alert = Math.abs(c.x - b.x) < 5 && c.opens && !c.opened && d > 0 && d < Math.max(20, b.v * (c.opens + 0.9));
    if (c.pull !== undefined && (c.pull > 0 || (d > -2 && d < Math.max(24, b.v * 2.1)))) {
      if (!c.pull) emit(g, 'warn', { text: '오른쪽에서 트럭 출차' });
      c.pull = Math.min(1, c.pull + dt / 1.5);
      const clear = c.hold > 2.6 || !g.cars.some((o) => o.dir > 0 && o.x > 3 && o.s > c.s - 5 && o.s < c.s + 9); // 옆에 차가 있으면 기다린다
      if (c.pull === 1) c.hold = clear ? (c.hold || 0) + dt : Math.min(2.6, (c.hold || 0) + dt);
      const e = Math.max(0, c.pull - 0.25) / 0.75; // 처음 0.4초는 깜빡이만 켠다
      const go = clamp(((c.hold || 0) - 2.6) / 1.3, 0, 1); // 잠시 막고 섰다가 차로로 들어가 떠난다
      c.x = PARK_X - 2.7 * e * e * (3 - 2 * e) + (LANES[1] - PARK_X + 2.7) * go;
      c.yaw = Math.sin(Math.min(1, e * 1.4) * Math.PI / 2) * (1 - go);
      c.w = 1.8 + 3.3 * c.yaw;
      c.len = 5.1 - 3.3 * c.yaw;
    }
    if (c.hold > 3.9) {
      g.cars.push(Object.assign(c, { parked: false, pull: undefined, hold: 0, yaw: 0, off: 0, lane: 1, v0: 8, blink: 0 }));
      left = true;
    }
    if (!c.opens) continue;
    if (!c.opened && d > 0 && d < Math.max(12, b.v * c.opens)) {
      c.opened = true;
      if (Math.abs(c.x - b.x) < 5) emit(g, 'door', { car: c }); // 건너편 차 문은 알리지 않는다
    }
    if (c.opened) c.door = Math.min(1, c.door + dt * 2.6);
  }
  if (left) g.parked = g.parked.filter((c) => c.parked);
}

export const STUN = 0.95;
const HALF_W = 0.32;
const HALF_L = 0.75;
// 문은 앞좌석 옆에서 차도 쪽으로 1m 튀어나온 별도 충돌체
export const doorBox = (c) => ({ kind: 'door', s: c.s + 0.5 * c.dir, x: c.x - c.dir * (c.w / 2 + 0.62 * c.door), len: 0.9, w: 1.25 * c.door, v: 0, vx: 0 });

function hit(g, o, edge) {
  const b = g.bike;
  if (o.kind === 'puddle') {
    b.slip = 0.55;
    b.v *= 0.93;
    o.down = 1;
    emit(g, 'splash');
    return;
  }
  if (o.kind === 'cone') {
    o.down = 1;
    b.v *= 0.82;
    b.hp -= 3;
    breakCombo(g);
    emit(g, 'cone');
    return;
  }
  const along = (o.dir || 1) * (o.v || 0);
  const rel = Math.abs(b.v - along) + Math.abs(o.vx || 0) * 0.4;
  const side = Math.sign(b.x - o.x) || 1;
  g.hits++;
  b.hurt = 1.5; // 부딪힌 뒤 1.5초는 체력이 차지 않는다
  breakCombo(g);
  if (edge < 0.28 && o.kind !== 'ped') {
    b.hp -= 4 + Math.max(0, g.hits - 9) * 2.6; // 막 긁고 다니는 주행은 버티지 못한다
    b.v *= 0.8;
    b.vx = side * 3;
    b.ghost = 0.5;
    o.grace = g.elapsed + 1.6; // 같은 차에 연달아 긁히지 않게 한다
    emit(g, 'scrape', { kind: o.kind });
  } else {
    let dmg = o.kind === 'ped' ? 12 : o.kind === 'door' ? 15 : clamp(8 + rel * 0.6, 10, 24);
    dmg *= 1 - Math.min(0.4, g.crashes * 0.06); // 거듭 넘어진 초보가 체력으로 끝나지 않게 한다
    const braking = b.skidding && !b.long;
    if (braking) dmg *= 0.6; // 늦었더라도 스키드로 줄이던 중이면 덜 다친다
    // 한 줄로만, 또는 핸들을 안 건드리고 달리며 네 번 내리 부딪히면 봐주지 않는다. 열두 번째 충돌부터도 그렇다. 앞을 안 보는 편이 유리해지지 않게 한다.
    // 지난 두 충돌 사이에 한 번이라도 0.2초 넘게 꺾었으면 조향한 것으로 본다. 톡톡 건드리기만 하는 것은 치지 않는다.
    const steered = Math.max(g.steerT || 0, g.steerOld || 0) > 0.2;
    g.steerOld = g.steerT;
    g.sameLine = !steered || Math.abs(b.x - (g.crashX ?? 99)) < 0.6 ? (g.sameLine || 0) + 1 : 0;
    g.crashX = b.x;
    g.steerT = 0;
    if (g.sameLine > 2 || g.crashes >= 11) dmg = Math.max(dmg, 27);
    b.hp -= dmg;
    b.stun = b.stunFor = braking ? 0.6 : STUN; // 늦게라도 스키드로 줄이면 금방 일어나 덜 느려진다
    g.crashes++;
    b.ghost = 1.9;
    b.v = braking ? Math.min(b.v * 0.6, 7) : Math.min(b.v * 0.25, 3.5);
    b.vx = 0;
    // 가까운 쪽 빈 공간으로 밀어내 장애물 안에 끼지 않게 한다
    const edgeX = (sd) => o.x + sd * (o.w / 2 + HALF_W + 0.25);
    // 다른 차가 있거나 곧 지나갈 자리, 반대편 차로는 피하고 가까운 자리를 고른다
    const near = [...g.cars, ...g.parked, ...g.statics].filter((c) => c !== o && c.kind !== 'puddle' && Math.abs(c.s - b.s) < c.len / 2 + (c.dir < 0 && !c.parked ? 20 : c.parked ? 2 : 5));
    // 넘어진 몸은 쓰러진 쪽으로 1.7m쯤 뻗는다. 그 자리까지 비어 있는 곳과 방향을 고른다.
    const bad = ({ x, fall }) => (Math.abs(x) >= g.mode.curb - 0.4 ? 9 : 0) + (x < -0.2 && b.x > 0 ? 1 : 0) + Math.abs(x - b.x) * 0.7
      + near.reduce((n, c) => { const d = (c.x - x) * fall; return n + (d > -c.w / 2 - 0.5 && d < c.w / 2 + 1.8 ? 4 : 0); }, 0)
      + ((o.x - x) * fall > 0 ? 0.8 : 0);
    const spots = [0, 0.8, 1.6, 2.4].flatMap((k) => [edgeX(side) + side * k, edgeX(-side) - side * k]).flatMap((x) => [1, -1].map((fall) => ({ x, fall })));
    const spot = spots.reduce((p, q) => (bad(q) < bad(p) ? q : p));
    b.pushX = spot.x;
    b.fallSide = spot.fall;
    b.pushS = o.crossing || o.kind === 'ped' ? Math.min(b.s, o.s - o.len / 2 - 1.3) : null; // 옆으로 움직이는 것 앞에서는 그 길 밖으로 물러난다
    if (bad(spot) >= 4) b.fallSide = -Math.sign(near.reduce((p, c) => (Math.abs(c.x - spot.x) < Math.abs(p.x - spot.x) ? c : p), o).x - spot.x) || spot.fall; // 가장 가까운 차 반대쪽으로 기운다
    b.fallBy = bad(spot) < 4 && !((o.x - spot.x) * spot.fall > 0 && o.dir) ? 1 : 0.4; // 누울 자리가 없으면 비틀거리기만 한다
    if (o.kind === 'ped') {
      o.down = 3;
      const cut = Math.min(1500, Math.round(g.score / 400) * 100); // 점수가 적을 때는 4분의 1까지만 깎는다
      g.score -= cut;
      emit(g, 'penalty', { pts: -cut, label: '보행자 충돌' });
    }
    emit(g, 'crash', { kind: o.kind, dmg });
  }
}

function collide(g) {
  const b = g.bike;
  const check = (o) => {
    const ds = o.s - b.s;
    if (Math.abs(ds) > 14) { o.ahead = ds > 0; return; }
    const gapX = Math.abs(o.x - b.x) - o.w / 2 - HALF_W;
    const gapS = Math.abs(ds) - o.len / 2 - HALF_L;
    const over = b.hopY > LOW[o.kind]; // 낮은 것은 뛰어넘는다
    if (gapX < 0 && gapS < 0 && !over && b.ghost <= 0 && !(o.down > 0) && !(o.grace > g.elapsed)) {
      o.touched = true;
      hit(g, o, -gapX);
    }
    // 스쳐 지나간 순간 근접 판정. 주차된 차는 문이 열릴 때만 인정한다.
    if (o.ahead && ds <= 0 && !o.touched && (!o.parked || o.pull > 0) && o.kind !== 'cone' && o.kind !== 'puddle' && gapX > 0 && gapX < (g.elapsed < (g.slideTill || 0) ? 2.2 : 1.1) && b.v > 6 && b.ghost <= 0) { // 스키드는 옆으로 크게 밀리므로 더 넓게 인정한다
      const tight = gapX < 0.5;
      // 한 줄만 타고 가면 세 번째부터 콤보도 점수도 없다. 좌우로 파고들어야 한다.
      if (Math.abs(b.x - g.nearX) > 0.9) { g.stale = 0; g.nearX = b.x; } else g.stale++;
      const fresh = g.stale < 2;
      // 위험 앞에서 0.3초 넘게, 옆으로 0.8m 넘게 미끄러지며 피하면 3초에 한 번까지 콤보가 하나 더 붙고 300점을 더 준다
      const slide = fresh && g.elapsed < (g.slideTill || 0);
      if (slide) { g.slideTill = 0; g.slideNext = g.elapsed + 3; b.slideUsed = true; g.slides++; addCombo(g);
        // 제대로 미끄러져 피하면 들어올 때보다 빠르게 튀어 나가고 체력도 조금 돌아온다
        b.skidFrom += 3;
        b.hp = Math.min(100, b.hp + 8);
        gain(g, 300, '스키드 회피', true);
        if (!b.skidding) { b.boost = 1; b.boostBy = (Math.max(0, b.skidFrom - b.v) / 0.9) * 1.6; }
      }
      if (fresh) addCombo(g); else g.comboT = Math.max(g.comboT, 2.5);
      if (fresh) g.near++;
      if (tight && fresh) b.hp = Math.min(100, b.hp + 1);
      const head = o.kind === 'car' && o.dir < 0 && !o.crossing && b.x < -0.4;
      if (fresh) gain(g, (tight ? 200 : 100) * (head ? 1.5 : 1) , o.pull ? '트럭 회피' : o.kind === 'door' ? '문 회피' : o.kind === 'ped' ? '보행자 회피' : head ? '역주행 근접' : tight ? '초근접' : '근접', tight);
      emit(g, 'near', { side: Math.sign(o.x - b.x), tight, combo: g.combo });
    }
    o.ahead = ds > 0;
  };
  g.cars.forEach(check);
  g.cross.forEach(check);
  g.peds.forEach(check);
  g.statics.forEach(check);
  for (const c of g.parked) {
    check(c);
    if (c.door > 0.15) {
      const d = doorBox(c);
      d.ahead = c.doorAhead;
      d.touched = c.touched;
      check(d);
      c.doorAhead = d.ahead;
      c.touched = d.touched;
    }
  }
}

// 친구와 부딪힘. 저마다 자기 자전거만 움직인다. 내가 보는 쪽을 기준으로
// along, side, up: 친구까지 앞, 오른쪽, 위 거리. v: 친구가 내 앞쪽으로 가는 속도, drift: 오른쪽으로 가는 속도
export function jostle(g, { along, side, up, v, drift }) {
  const b = g.bike;
  const deep = HALF_W * 2 - Math.abs(side);
  if (g.state !== 'run' || b.stun > 0 || b.ghost > 0 || deep <= 0 || Math.abs(along) > HALF_L * 2 || Math.abs(up) > 0.45) return; // 바니홉으로 뛰어넘을 수 있다
  const away = -Math.sign(side) || 1;
  const rel = b.v - v;
  if (along > 0 && rel > 5 && deep > 0.25) { // 빠르게 뒤에서 들이받은 쪽이 넘어진다
    breakCombo(g);
    b.hp -= 8;
    b.hurt = 1.5;
    b.stun = b.stunFor = STUN;
    b.ghost = 1.9;
    b.v = Math.max(0, Math.min(b.v * 0.25, 3.5));
    b.vx = b.w = 0;
    b.pushX = g.city ? 0 : b.x + away * 0.5;
    b.pushS = null;
    b.fallSide = away;
    b.fallBy = 1;
    g.crashes++;
    emit(g, 'crash', { kind: 'friend' });
    return;
  }
  const shove = clamp(1.4 + Math.max(0, away * drift) * 0.8, 1.4, 5); // 세게 밀어붙일수록 많이 밀린다
  const move = away * deep * 0.25; // 겹친 만큼을 둘이 몇 프레임에 나눠 벌린다
  if (g.city) { b.px += Math.cos(b.h) * move; b.pz += Math.sin(b.h) * move; b.w += away * shove * 0.1; } else { b.x += move; b.vx = away * Math.max(shove, away * b.vx); }
  const fresh = g.elapsed >= (g.jostleNext || 0);
  if (fresh) { g.jostleNext = g.elapsed + 0.5; emit(g, 'jostle', { side: -away, hard: Math.min(1, (shove - 1.4) / 3.6) }); }
  if (along > 0 && rel > 0) b.v = v; // 앞바퀴가 닿으면 앞사람보다 빨리 갈 수 없다
  else if (along < 0 && rel < -3 && fresh) b.v += Math.min(2, -rel * 0.25); // 뒤에서 받히면 앞으로 튕긴다
}

// 등급 기준: 점수는 이상, 제한시간 비율과 충돌은 이하. 긁힘은 세지 않는다.
const grades = (g) => Object.entries(g.job.grades).map(([id, [pts, t, crashes]]) => ({ id, pts, sec: g.job.time * t, crashes }));
const gradeOf = (g) => grades(g).find((k) => g.score >= k.pts && g.elapsed <= k.sec && g.crashes <= k.crashes)?.id || 'C';
// 달리는 중에 아직 노려 볼 수 있는 가장 높은 등급
export const targetGrade = (g) => grades(g).find((k) => g.elapsed <= k.sec && g.crashes <= k.crashes);
// 한 등급 위까지 모자란 것
export function nextGrade(g) {
  const list = grades(g);
  const i = list.findIndex((k) => k.id === g.grade);
  const up = list[i < 0 ? list.length - 1 : i - 1];
  if (!up) return '';
  const lack = [];
  if (g.score < up.pts) lack.push(`점수 ${(up.pts - g.score).toLocaleString()} 더`);
  if (g.elapsed > up.sec) lack.push(`${Math.ceil(g.elapsed - up.sec)}초 빨리`);
  if (g.crashes > up.crashes) lack.push(`충돌 ${g.crashes - up.crashes}번 줄이기`);
  return `${up.id}등급까지: ${lack.join(', ')}`;
}

function finish(g, win, reason) {
  g.state = win ? 'won' : 'lost';
  g.reason = reason;
  g.bonus = { time: 0, hp: 0 };
  if (win) {
    g.bonus = { time: Math.round(g.time * 100), hp: Math.round(Math.max(0, g.bike.hp) * 20) };
    g.score += g.bonus.time + g.bonus.hp;
  }
  g.grade = win ? gradeOf(g) : '-';
  emit(g, win ? 'win' : 'lose', { reason });
}

// 스키드 점수는 앞에 피할 것이 있을 때만 준다
function hazardAhead(g) {
  const b = g.bike;
  const near = (o) => o.s > b.s && o.s - b.s < 22 && Math.abs(o.x - b.x) < o.w / 2 + 1.5;
  return [g.cars, g.cross, g.peds, g.statics].some((l) => l.some(near)) || g.parked.some((c) => (c.pull > 0 || c.opened) && near(c));
}

// 롱 스키드로 미끄러진 거리를 재서 끝날 때 알려 준다
// 뛰어오르고 내려앉는 순간을 소리와 화면에 알린다
export function hopEvents(g) {
  const { bike: b } = g;
  if (b.hopY > 0 !== !!g.airborne) { g.airborne = b.hopY > 0; if (!g.airborne) emit(g, 'land'); else if (b.hopV > 0) emit(g, 'hop'); }
}
export function longSkid(g) {
  const b = g.bike;
  if (b.long) b.longFrom ??= b.s;
  else if (b.longFrom !== undefined) {
    if (b.s - b.longFrom > 10) emit(g, 'long', { m: Math.round(b.s - b.longFrom) });
    b.longFrom = undefined;
  }
}

// 트릭을 이어 간 거리(트랙 스탠드는 초)를 재서 끝날 때 알려 준다. 넘어지면 치지 않는다
export function tricks(g, dt) {
  const b = g.bike;
  b.still = b.v < 0.3 ? (b.still || 0) + dt : 0;
  const kind = b.stun > 0 ? '' : b.back ? 'back' : b.wheel > 0.3 ? 'wheelie' : b.hands ? 'hands' : b.still > 0.8 ? 'stand' : '';
  if (!!b.back !== !!g.turned) { g.turned = !!b.back; emit(g, 'flip'); }
  if (g.trick && g.trick.kind !== kind) {
    if (!b.stun && g.trick.n >= (g.trick.kind === 'stand' ? 3 : 10)) emit(g, 'trick', { kind: g.trick.kind, n: Math.round(g.trick.n) });
    g.trick = null;
  }
  if (!kind) return;
  g.trick ||= { kind, n: 0 };
  g.trick.n += (kind === 'stand' ? 1 : b.v) * dt;
}

export function step(g, input, dt) {
  const b = g.bike;
  if (g.state !== 'run') return;
  g.elapsed += dt;
  if (!g.free) g.time -= dt;
  // 짧게 끊어 누르며 방향을 잡는 사람도 있으니 0.15초까지 뗀 것은 이어서 누른 것으로 본다
  g.rest = input.steer ? 0 : (g.rest || 0) + dt;
  if (b.stun || g.rest > 0.15) g.hold = 0;
  else if (input.steer) g.hold = (g.hold || 0) + dt;
  g.steerT = Math.max(g.steerT || 0, g.hold);
  const wasSkid = b.long ? 0 : b.skidTime;
  // 산길: 경사가 제대로 끌어당기고(pull), 15m/s를 넘으면 커브에서 훨씬 세게 밀린다(rush)
  stepBike(b, input, dt, g.stats, { ...g.env(b.s), pull: g.mode.pull, rush: g.mode.rush });
  g.topSpeed = Math.max(g.topSpeed, b.v);

  if (b.stun > 0) {
    b.stun = Math.max(0, b.stun - dt);
    b.x += (b.pushX - b.x) * Math.min(1, dt * 12);
    if (b.pushS) b.s += (b.pushS - b.s) * Math.min(1, dt * 7);
  }
  b.ghost = Math.max(0, b.ghost - dt);
  if (Math.abs(b.x) > g.mode.curb - 0.45) {
    b.x = Math.sign(b.x) * (g.mode.curb - 0.45);
    b.vx = 0;
    if (g.mode.rush && b.v > 6) { b.vx = -Math.sign(b.x) * 2.4; if (g.elapsed > (g.railNext || 0)) { g.railNext = g.elapsed + 0.6; b.v *= 0.72; g.rails++; } } // 가드레일에 튕기며 크게 느려진다
    if (b.v > 6) { b.v -= 7 * dt; emit(g, 'curb'); }
  }

  longSkid(g);
  hopEvents(g);
  tricks(g, dt);
  if (b.skidTime > 0 && !b.long) {
    if (b.skidTime < 0.05) { b.skidPays = b.slideUsed = false; b.skidFrom = b.v; b.skidX = b.x; }
    b.skidPays ||= hazardAhead(g);
    if (b.skidPays && b.skidTime >= 0.3 && !b.slideUsed && Math.abs(b.x - b.skidX) > 0.8 && g.elapsed > (g.slideNext || 0)) g.slideTill = g.elapsed + 0.9;
    // 되풀이해서 버는 요령을 막으려고 6초에 한 번만 준다
    if (b.skidPays && wasSkid < 0.7 && b.skidTime >= 0.7 && g.elapsed > (g.skidPaid || 0)) {
      g.skidPaid = g.elapsed + 6;
      if (g.combo) g.comboT = 5;
      gain(g, 150, '위기 스키드', true);
    }
    g.skidBest = Math.max(g.skidBest, b.skidTime);
  } else if (wasSkid > 0.25) {
    // 스키드를 풀면 잠깐 치고 나간다. 위험을 피한 스키드는 잃은 속도를 다 돌려주고, 괜한 스키드는 천천히 돌려준다.
    b.boost = 0.9;
    b.boostBy = (Math.max(0, b.skidFrom - b.v) / 0.9) * (g.free || b.skidPays ? 1.6 : 1.1);
    emit(g, 'boost');
  }

  b.slip = Math.max(0, (b.slip || 0) - dt);
  b.hurt = Math.max(0, (b.hurt || 0) - dt);
  b.hp = b.sprinting ? Math.max(SPRINT_FLOOR, b.hp - 8 * dt) : b.hurt > 0 ? b.hp : Math.min(100, b.hp + (b.v > 5 && !b.stun ? 1.5 + 4.5 * Number(input.resist) : 1.5) * dt);
  // 버티기는 숨을 고르는 동작: 체력이 빨리 차고 콤보가 천천히 줄어든다
  if (g.comboT > 0 && (g.comboT -= dt * (1 - 0.6 * Number(input.resist))) <= 0) breakCombo(g);

  stepLights(g, dt);
  stepPeds(g, dt);
  if (g.free) {
    recycleTraffic(g);
    for (const c of g.parked) if (c.s < b.s - 60) { c.s += LEN; c.touched = false; }
  }
  stepTraffic(g, dt);
  collide(g);
  if (g.free) {
    b.hp = 100;
    // 구간과 결승선을 지난 시각은 프레임 사이를 나눠 잰다
    if (g.run && b.s >= (g.run.len * (g.splits.length + 1)) / SPLITS) {
      const at = (g.run.len * (g.splits.length + 1)) / SPLITS;
      g.splits.push(g.elapsed - Math.min(dt, (b.s - at) / Math.max(1, b.v)));
      if (g.splits.length === SPLITS) { g.elapsed = g.splits.at(-1); g.state = 'won'; emit(g, 'finish'); } else emit(g, 'split');
    }
    return;
  }

  if (b.hp <= 0) { b.hp = 0; finish(g, false, '체력이 바닥났습니다'); }
  else if (b.s >= LEN) finish(g, true, '');
  else if (g.time <= 0) { g.time = 0; finish(g, false, '제한시간이 지났습니다'); }
}
