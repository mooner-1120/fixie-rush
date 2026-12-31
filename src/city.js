// 서울: 실제 지도 위를 마음대로 달린다. 화면을 모르는 순수 로직이라 node에서도 돈다.
// 좌표는 m, x = 동쪽, z = 남쪽. 방향 h는 북쪽이 0이고 시계 방향이 +, 앞은 (sin h, -cos h), 오른쪽은 (cos h, sin h).
import { stepBike, hopEvents, longSkid, tricks, emit, approach, clamp, CARS } from './sim.js';

export const SPOTS = [
  { id: 'gwanghwamun', name: '광화문', at: [-1119, -640] },
  { id: 'myeongdong', name: '명동', at: [-640, 560] },
  { id: 'dongdaemun', name: '동대문', at: [1400, -672] },
  { id: 'bukchon', name: '북촌', at: [-441, -1650], flip: true },
  { id: 'namsan', name: '남산', at: [-70, 1552] },
  { id: 'hongdae', name: '홍대', at: [-5780, 834] },
  { id: 'yeouido', name: '여의도', at: [-5800, 4338] },
  { id: 'itaewon', name: '이태원', at: [350, 3400] },
  { id: 'banpo', name: '반포대교', at: [315, 4730] },
  { id: 'gangnam', name: '강남', at: [3310, 7350] },
  { id: 'seongsu', name: '성수', at: [5874, 2450] },
  { id: 'banpopark', name: '반포 한강공원', at: [529, 6060], path: true },
  { id: 'ttukseom', name: '뚝섬 한강공원', at: [7015, 3962], path: true },
  { id: 'jamsil', name: '잠실', at: [9408, 5858] },
];

// 첫 점과 그다음 차이(0.1m)로 줄여 둔 선을 [x, z] 점으로 편다
export function unpack(flat, from = 0) {
  let [x, z] = [flat[from], flat[from + 1]];
  const out = [[x / 10, z / 10]];
  for (let i = from + 2; i < flat.length; i += 2) { x += flat[i]; z += flat[i + 1]; out.push([x / 10, z / 10]); }
  return out;
}

// 격자에 나눠 담아 가까운 것만 꺼낸다
function grid(size) {
  const cells = new Map();
  const owned = new Map(); // 섹터마다 담은 칸. 섹터를 내릴 때 그 칸만 치운다
  const key = (i, j) => i * 100003 + j;
  return {
    add(sec, item, x0, z0, x1, z1) {
      item.sec = sec;
      if (!owned.has(sec)) owned.set(sec, new Set());
      const mine = owned.get(sec);
      for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) {
        const k = key(i, j);
        mine.add(k);
        if (cells.has(k)) cells.get(k).push(item); else cells.set(k, [item]);
      }
    },
    drop(sec) {
      for (const k of owned.get(sec) || []) { const left = cells.get(k).filter((o) => o.sec !== sec); if (left.length) cells.set(k, left); else cells.delete(k); }
      owned.delete(sec);
    },
    at: (x, z) => cells.get(key(Math.floor(x / size), Math.floor(z / size))) || [],
    near(x, z, r) {
      const out = new Set();
      for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++) for (let j = Math.floor((z - r) / size); j <= Math.floor((z + r) / size); j++) for (const o of cells.get(key(i, j)) || []) out.add(o);
      return out;
    },
  };
}

const closest = (x, z, [ax, az], [bx, bz]) => {
  const [dx, dz] = [bx - ax, bz - az];
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return [ax + dx * t, az + dz * t, t];
};

// 지도는 1.28km 섹터로 나뉘어 있다. 가까운 섹터만 받아 두고 멀어지면 버린다.
// fetchSector(i, j)는 섹터 자료를 돌려주는 약속이다.
// 출발지 말고도 갈 수 있는 곳
export const DESTS = [...SPOTS,
  { id: 'ddp', name: 'DDP', at: [1640, -330] }, { id: 'station', name: '서울역', at: [-1600, 1143] }, { id: 'assembly', name: '국회의사당', at: [-6397, 4051] },
  { id: 'yeouidopark', name: '여의도 한강공원', at: [-5030, 4051], path: true }, { id: 'forest', name: '서울숲', at: [4170, 2350] },
  { id: 'coex', name: '코엑스', at: [6070, 6000] }, { id: 'lotte', name: '롯데월드타워', at: [9850, 5750] },
];
export const STEP = 0.2; // 보도 턱의 높이(m)
const KERB = 160; // 보도를 나눠 담은 칸의 크기
const LOAD = 900;
const DROP = 2000;
export function makeCity(index, fetchSector) {
  const [x0, z0, x1, z1] = index.box;
  const { cell, sec: SEC, nsx, nsz } = index;
  const side = cell * SEC;
  const sectors = new Map();
  const walls = grid(16);
  const trunks = grid(16);
  const lines = grid(40);
  const kerbs = grid(16);
  const nodes = new Map();
  const listeners = []; // 섹터가 들어오고 나갈 때 화면이 할 일
  const jobs = []; // 조금씩 나눠 할 일. 한 프레임에 몰아서 하면 화면이 끊긴다
  const work = (ms = Infinity) => {
    const till = performance.now() + ms;
    while (jobs.length) { if (jobs[0].next().done) jobs.shift(); if (performance.now() > till) break; }
  };

  const sectorAt = (x, z) => sectors.get(clamp(Math.floor((x - x0) / side), 0, nsx - 1) * 100 + clamp(Math.floor((z - z0) / side), 0, nsz - 1));
  // 화면의 땅과 똑같은 삼각형으로 높이를 구한다: 칸마다 (0,0)-(1,1) 대각선으로 나눈다
  const height = (x, z, deck = false) => {
    const q = sectorAt(x, z);
    if (!q?.height) return 20;
    const H = (deck && q.deck) || q.height;
    const n = SEC + 1;
    const fx = clamp((x - q.x) / cell, 0, SEC - 0.001);
    const fz = clamp((z - q.z) / cell, 0, SEC - 0.001);
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    const [u, v] = [fx - i, fz - j];
    const [a, b, c, d] = [H[j * n + i], H[j * n + i + 1], H[(j + 1) * n + i], H[(j + 1) * n + i + 1]];
    return (u >= v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u) / 10;
  };
  // 한 단 높은 보도 위인가
  function raised(x, z) {
    const q = sectors.get(Math.floor((x - x0) / side) * 100 + Math.floor((z - z0) / side));
    if (!q?.walkways) return false;
    for (const { rings, a, b, c, d } of q.walkways[Math.floor((x - q.x) / KERB) * (side / KERB) + Math.floor((z - q.z) / KERB)]) {
      if (x < a || x > c || z < b || z > d) continue;
      let inside = false;
      for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [p, o] = [r[i], r[j]];
        if (p[1] > z !== o[1] > z && x < ((o[0] - p[0]) * (z - p[1])) / (o[1] - p[1]) + p[0]) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  }
  // 가장 가까운 차도 쪽 턱. n은 차도를 향한다
  function curb(x, z, reach) {
    let best = null;
    for (const [a, b] of kerbs.near(x, z, reach)) {
      const [cx, cz] = closest(x, z, a, b);
      const d = Math.hypot(x - cx, z - cz);
      if (d < reach && (!best || d < best.d)) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; best = { d, nx: (b[1] - a[1]) / l, nz: -(b[0] - a[0]) / l }; }
    }
    return best;
  }
  // 바퀴가 닿는 높이: 물 위에서는 다리 상판, 보도에서는 턱 위
  const level = (x, z) => height(x, z, true) + (raised(x, z) ? STEP : 0);

  const wall = (q, a, b) => walls.add(q, [a, b], Math.min(a[0], b[0]) - 1, Math.min(a[1], b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1);
  const gates = index.gates.map(([name, x, z, a, w, d]) => ({ name, x: x / 10, z: z / 10, a, w: w / 10, d: d / 10 }));
  const span = (pts) => { const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return at; };

  function* add(q, data) {
    q.names = data.names;
    q.deck = data.deck;
    q.buildings = [];
    for (const f of data.buildings) {
      const b = { h: f[0] / 10, type: f[1], pts: unpack(f, 2) };
      q.buildings.push(b);
      b.pts.forEach((p, i) => wall(q, p, b.pts[(i + 1) % b.pts.length]));
      if (q.buildings.length % 100 === 0) yield;
    }
    q.fences = data.fences.map((f) => ({ deck: f[0], pts: unpack(f, 1) }));
    for (const { pts } of q.fences) for (let i = 1; i < pts.length; i++) wall(q, pts[i - 1], pts[i]);
    q.gates = gates.filter((g) => g.x >= q.x && g.x < q.x + side && g.z >= q.z && g.z < q.z + side);
    for (const g of q.gates) { // 성문은 가운데 홍예를 지나갈 수 있다
      const at = (u, v) => [g.x + Math.cos(g.a) * u - Math.sin(g.a) * v, g.z + Math.sin(g.a) * u + Math.cos(g.a) * v];
      for (const s of [-1, 1]) {
        const c = [at(s * 2.6, -g.d / 2), at((s * g.w) / 2, -g.d / 2), at((s * g.w) / 2, g.d / 2), at(s * 2.6, g.d / 2)];
        c.forEach((p, i) => wall(q, p, c[(i + 1) % 4]));
      }
    }
    yield;
    q.trees = [];
    for (let i = 0; i < data.trees.length; i += 3) {
      const t = [data.trees[i] / 10, data.trees[i + 1] / 10, data.trees[i + 2]];
      q.trees.push(t);
      trunks.add(q, t, t[0], t[1], t[0], t[1]);
    }
    yield;
    q.roads = data.roads.map((r) => ({ kind: r[0], way: r[1], half: r[2] / 10, walk: r[3] / 10, name: data.names[r[4]], deck: r[5], pts: unpack(r, 6) }));
    for (const r of q.roads) r.pts.forEach((b, i) => { if (i) { const a = r.pts[i - 1]; const l = [a, b, r]; lines.add(q, l, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])); } });
    yield;
    q.edges = data.edges.map(([u, v, way, half, kind, cut0, cut1, sig0, sig1, zebra, deck, ...flat]) => {
      const pts = unpack(flat);
      const at = span(pts);
      const e = { u, v, way, half: half / 10, kind, cut: [cut0 / 10, cut1 / 10], sig: [sig0, sig1], zebra: [zebra & 1, (zebra >> 1) & 1], walk: zebra >> 2, deck, pts, at, len: at.at(-1), sec: q };
      for (const [n, dir] of way ? [[u, 1]] : [[u, 1], [v, -1]]) { if (!nodes.has(n)) nodes.set(n, []); nodes.get(n).push({ e, dir }); }
      return e;
    });
    // 걷는 길: 보도가 있는 큰길과 골목, 보행자 거리
    q.walks = [...q.edges.filter((e) => e.walk), ...q.roads.filter((r) => r.kind >= 3 && r.kind !== 6).map((r) => { const at = span(r.pts); return { ...r, cut: [0, 0], sig: [-1, -1], zebra: [0, 0], at, len: at.at(-1), sec: q }; })].filter((e) => e.len > 18 && !e.deck);
    q.rides = q.roads.filter((r) => r.kind === 6 && r.pts.length > 1).map((r) => { const at = span(r.pts); return { ...r, at, len: at.at(-1), sec: q }; }).filter((e) => e.len > 8);
    q.walkways = Array.from({ length: (side / KERB) ** 2 }, () => []);
    for (const [k, ...rings] of data.walks) {
      const w = { rings: rings.map((r) => unpack(r)) };
      const [xs, zs] = [0, 1].map((n) => w.rings[0].map((p) => p[n]));
      q.walkways[k].push(Object.assign(w, { a: Math.min(...xs), b: Math.min(...zs), c: Math.max(...xs), d: Math.max(...zs) }));
    }
    for (const f of data.curbs) { const c = unpack(f); for (let i = 1; i < c.length; i++) kerbs.add(q, [c[i - 1], c[i]], Math.min(c[i - 1][0], c[i][0]), Math.min(c[i - 1][1], c[i][1]), Math.max(c[i - 1][0], c[i][0]), Math.max(c[i - 1][1], c[i][1])); }
    q.data = data;
    q.height = data.height; // 여기까지 오면 달릴 수 있다
    yield;
    for (const l of listeners) yield* l.add(q);
    q.data = null;
    q.ready = true;
  }

  const gap = (q, x, z) => Math.hypot(Math.max(q.x - x, 0, x - q.x - side), Math.max(q.z - z, 0, z - q.z - side));
  let pin = [0, 0]; // 출발지 둘레는 버리지 않는다. 다시 시작할 때 바로 달린다
  function around(x, z, reach = LOAD) {
    const wait = [];
    for (let i = 0; i < nsx; i++) for (let j = 0; j < nsz; j++) {
      const k = i * 100 + j;
      let q = sectors.get(k);
      const far = gap(q || { x: x0 + i * side, z: z0 + j * side }, x, z);
      if (!q && far < reach) {
        q = { i, j, x: x0 + i * side, z: z0 + j * side };
        const mine = q;
        q.loading = fetchSector(i, j).then((d) => { if (sectors.get(k) === mine) jobs.push(add(mine, d)); }, (err) => { if (sectors.get(k) === mine) sectors.delete(k); throw err; });
        q.loading.catch(() => {}); // 못 받은 섹터는 다음에 다시 받는다
        sectors.set(k, q);
      }
      if (q && far < reach) wait.push(q);
      if (q?.ready && far > DROP && gap(q, ...pin) > LOAD) {
        sectors.delete(k);
        for (const g of [walls, trunks, lines, kerbs]) g.drop(q);
        for (const e of q.edges) for (const n of [e.u, e.v]) { const left = (nodes.get(n) || []).filter((o) => o.e.sec !== q); if (left.length) nodes.set(n, left); else nodes.delete(n); }
        for (const l of listeners) l.drop(q);
      }
    }
    return wait;
  }
  // 출발하기 전에 둘레 섹터를 모두 편다
  let turn = 0;
  async function open(x, z) {
    const mine = ++turn;
    await Promise.all(around(x, z, 620).map((q) => q.loading));
    if (mine === turn) pin = [x, z];
    work();
  }

  // 가장 가까운 길. 길 폭 안에 있으면 큰길을 먼저 친다.
  function road(x, z, reach = 45, ok = () => true) {
    let best = null;
    for (const [a, b, r] of lines.near(x, z, reach)) {
      if (!ok(r)) continue;
      const [cx, cz] = closest(x, z, a, b);
      const d = Math.max(0, Math.hypot(x - cx, z - cz) - r.half) + r.kind * 0.5;
      if (!best || d < best.d) best = { d, x: cx, z: cz, h: Math.atan2(b[0] - a[0], -(b[1] - a[1])), road: r };
    }
    return best;
  }

  // 반지름 r인 원이 벽이나 나무에 닿으면 밀어낼 방향과 깊이를 돌려준다
  function touch(x, z, r) {
    let best = null;
    const see = (cx, cz, rad) => {
      const d = Math.hypot(x - cx, z - cz);
      if (d < rad && (!best || rad - d > best.deep)) best = { deep: rad - d, nx: (x - cx) / (d || 1), nz: (z - cz) / (d || 1) };
    };
    for (const [a, b] of walls.at(x, z)) { const [cx, cz] = closest(x, z, a, b); see(cx, cz, r); }
    for (const t of trunks.near(x, z, 1)) see(t[0], t[1], r + 0.2);
    return best;
  }

  const local = (key, x, z, reach) => { const out = []; for (const q of sectors.values()) if (q.height && gap(q, x, z) < reach) for (const e of q[key]) if (Math.hypot(e.pts[0][0] - x, e.pts[0][1] - z) < reach) out.push(e); return out; };
  return { index, box: [x0, z0, x1, z1], cell, side, height, level, sectors, listeners, jobs, work, around, open, gates, nodes, road, touch, local, raised, curb };
}

// ---------- 신호등 ----------
// 신호는 시간만으로 정해진다. 마주 보는 길(짝수)과 가로지르는 길(홀수)이 번갈아 열린다.
const CYCLE = 36;
export function light(sig, t) {
  const p = (t + (sig >> 1) * 7.3 + (sig & 1 ? CYCLE / 2 : 0)) % CYCLE;
  return p < 14 ? { color: 'green', left: 14 - p } : p < 17 ? { color: 'yellow', left: 17 - p } : { color: 'red', since: p - 17, left: CYCLE - p };
}
// 보행자는 차가 모두 선 뒤 앞부분에만 건너기 시작한다
export const walkLight = (sig, t) => { const l = light(sig, t); return l.color === 'red' && l.since > 1.2 && l.since < 7; };

// 출발 자리: 가장 가까운 큰길의 오른쪽 차로
export function place(b, city, spot) {
  const r = city.road(...spot.at, spot.path ? 420 : 120, (o) => (spot.path ? o.kind === 6 : o.kind <= 3));
  b.h = r.h + (spot.flip && !r.road.way ? Math.PI : 0);
  const side = Math.max(0.8, r.road.half - 1.9);
  b.px = r.x + Math.cos(b.h) * side;
  b.pz = r.z + Math.sin(b.h) * side;
  b.x = b.vx = b.w = b.lift = 0;
  b.floor = city.raised(b.px, b.pz) ? STEP : 0;
}

const RIDER = 0.42;
const STUN = 1.1;
function crash(g, kind, side) {
  const b = g.bike;
  b.stun = b.stunFor = STUN;
  b.v = Math.min(b.v * 0.2, 2);
  b.w = 0;
  b.pushX = 0;
  b.fallSide = side || 1;
  b.fallBy = 1;
  b.ghost = 1.9;
  g.crashes++;
  emit(g, 'crash', { kind });
}

// 진짜 조향: 핸들은 방향을 바꾸고, 도는 속도는 앞바퀴 각도와 옆으로 버틸 수 있는 힘이 정한다
export function ride(g, input, dt) {
  const { bike: b, city, stats: { grip, turn } } = g;
  if (g.state !== 'run') return;
  g.elapsed += dt;
  const slope = (city.height(b.px + Math.sin(b.h) * 2, b.pz - Math.cos(b.h) * 2, true) - city.height(b.px - Math.sin(b.h) * 2, b.pz + Math.cos(b.h) * 2, true)) / 4;
  stepBike(b, { ...input, steer: 0 }, dt, g.stats, { slope, pull: 0.6 });
  longSkid(g);
  hopEvents(g);
  tricks(g, dt);
  g.topSpeed = Math.max(g.topSpeed, b.v);
  g.skidBest = Math.max(g.skidBest, b.skidTime);
  b.hp = 100;
  b.stun = Math.max(0, b.stun - dt);
  b.ghost = Math.max(0, b.ghost - dt);

  const hold = (b.long ? 4.5 : b.skidding ? 11 : 7) * grip * turn; // 옆으로 버티는 힘(m/s²). 스키드는 뒷바퀴를 흘려 더 급하게 돈다.
  const most = Math.min(2.1, hold / Math.max(1.5, b.v));
  if (b.hopY === 0) b.w = approach(b.w, b.stun > 0 ? 0 : input.steer * most * b.loose, Math.max(0.6, most) * 5 * grip * dt);
  b.h += b.w * dt;
  const go = b.h - b.w * (1 - grip) * (b.skidding ? 1.1 : 0.5); // 젖은 길에서는 몸이 도는 만큼 바로 따라가지 못하고 바깥으로 흐른다
  b.px += Math.sin(go) * b.v * dt;
  b.pz -= Math.cos(go) * b.v * dt;
  b.x = 0;
  b.vx = (b.v * b.w) / 1.3; // 화면에서 몸을 기울이는 데 쓴다

  const [x0, z0, x1, z1] = city.box;
  const [ex, ez] = [clamp(b.px, x0 + 8, x1 - 8), clamp(b.pz, z0 + 8, z1 - 8)];
  if (ex !== b.px || ez !== b.pz) { b.px = ex; b.pz = ez; b.v = Math.min(b.v, 3); if (g.elapsed > (g.edgeNext || 0)) { g.edgeNext = g.elapsed + 4; emit(g, 'edge'); } }

  for (let k = 0; k < 3; k++) { // 모서리에서는 두 벽에 함께 닿는다
    const t = city.touch(b.px, b.pz, RIDER);
    if (!t) break;
    bump(g, t, dt, 'wall');
  }
  stepCurb(g, dt);
  stepPeds(g, dt);
  stepRiders(g, dt);
  stepCars(g, dt);
}

// 보도 턱: 뛰어오르거나, 횡단보도와 골목 어귀의 낮은 곳으로 오르거나, 걷는 속도로 넘는다. 달리다 그냥 부딪히면 막힌다
const CLIMB = 2.2;
function stepCurb(g, dt) {
  const { bike: b, city } = g;
  const nose = [b.px + Math.sin(b.h) * 0.5, b.pz - Math.cos(b.h) * 0.5]; // 앞바퀴
  if (!b.floor && b.hopY < STEP * 0.6 && (b.v > CLIMB || g.elapsed < (b.balk || 0)) && !b.stun && b.ghost <= 0) {
    const at = city.raised(b.px, b.pz) ? [b.px, b.pz] : city.raised(...nose) ? nose : null;
    const c = at && city.curb(...at, 0.9);
    if (c) { g.curbed = true; if (b.v > CLIMB) b.balk = g.elapsed + 0.7; bump(g, { nx: c.nx, nz: c.nz, deep: c.d + 0.02 }, dt, 'curb'); }
  }
  const floor = city.raised(b.px, b.pz) ? STEP : 0;
  const up = floor - (b.floor || 0);
  b.floor = floor;
  // 화면의 높이는 땅(floor) + 뛴 높이(hopY) + lift. 셋을 함께 옮겨 바퀴가 순간이동하지 않게 한다
  if (up > 0) {
    if (b.hopY > 0) { g.mounted = true; b.lift += Math.min(0, b.hopY - up); b.hopY = Math.max(0, b.hopY - up); if (!b.hopY) b.hopV = 0; } else { b.lift -= up; if (city.curb(b.px, b.pz, 0.9)) b.v *= 0.7; }
  } else if (up < 0) {
    if (b.hopY > 0 || (b.v > CLIMB && city.curb(b.px, b.pz, 0.9))) b.hopY -= up; else b.lift -= up;
  }
  b.lift *= Math.exp(-dt * 14);
}

// 벽을 비스듬히 스치면 따라 미끄러지고, 정면으로 빠르게 박으면 넘어진다
function bump(g, t, dt, kind, rel = g.bike.v) {
  const b = g.bike;
  b.px += t.nx * t.deep;
  b.pz += t.nz * t.deep;
  const head = -(Math.sin(b.h) * t.nx - Math.cos(b.h) * t.nz);
  if (head <= 0 || b.stun > 0) return;
  const side = Math.sign(Math.cos(b.h) * t.nx + Math.sin(b.h) * t.nz) || 1; // 벽에서 멀어지는 쪽
  if (head > 0.55 && rel > 6 && b.ghost <= 0) { crash(g, kind, -side); return; }
  b.h += side * head * 3.2 * dt;
  b.v = Math.max(Math.min(b.v, 1.2), b.v * (1 - head * 6 * dt) - head * 4 * dt);
  if (b.v > 4) emit(g, 'curb');
}

// ---------- 다른 차 ----------
const CARS_AROUND = 60;
export const STOP = 5.4; // 갈림점에서 물러난 자리(cut)에서 정지선까지
const lanesOf = (e) => (e.way ? Math.max(1, Math.floor((e.half * 2 - 1) / 3.3)) : Math.max(1, Math.floor((e.half - 0.6) / 3.3)));
const offsetOf = (e, lane) => { const n = lanesOf(e); const i = Math.min(lane, n - 1); return e.way ? (n - 1) * 1.65 - i * 3.3 : Math.min(e.half - 1.1, e.half - 1.9 - i * 3.3); }; // lane 0이 맨 오른쪽
function along(e, dir, d, off) {
  const q = clamp(dir > 0 ? d : e.len - d, 0, e.len);
  let i = 1;
  while (i < e.at.length - 1 && e.at[i] < q) i++;
  const [a, b] = [e.pts[i - 1], e.pts[i]];
  const L = e.at[i] - e.at[i - 1] || 1;
  const t = (q - e.at[i - 1]) / L;
  const [dx, dz] = [((b[0] - a[0]) / L) * dir, ((b[1] - a[1]) / L) * dir];
  return [a[0] + (b[0] - a[0]) * t - dz * off, a[1] + (b[1] - a[1]) * t + dx * off, Math.atan2(dx, -dz)];
}
function nextEdge(g, c) {
  const node = c.dir > 0 ? c.e.v : c.e.u;
  const [, , h] = along(c.e, c.dir, c.e.len, 0);
  const ways = (g.city.nodes.get(node) || []).filter((o) => o.e !== c.e);
  // 똑바로 가는 길을 더 자주 고르고, 되돌아가는 길은 빼 둔다
  const bend = (o) => Math.cos(along(o.e, o.dir, 0, 0)[2] - h);
  const fit = ways.filter((o) => bend(o) > -0.5);
  if (!fit.length) return null;
  const w = fit.map((o) => (bend(o) > 0.8 ? 4 : 1));
  let r = g.rand() * w.reduce((a, b) => a + b);
  return fit[w.findIndex((v) => (r -= v) <= 0)] || fit[0];
}
function spawn(g, near) {
  const { bike: b, rand } = g;
  const local = g.near.edges;
  if (!local.length) return null;
  for (let k = 0; k < 6; k++) {
    const e = local[Math.floor(rand() * local.length)];
    const dir = e.way || rand() < 0.5 ? 1 : -1;
    const d = rand() * e.len;
    const lane = Math.floor(rand() * lanesOf(e));
    const [x, z, h] = along(e, dir, d, offsetOf(e, lane));
    const far = Math.hypot(x - b.px, z - b.pz);
    if (far < near || far > 360 || g.cars.some((c) => Math.hypot(c.px - x, c.pz - z) < 14)) continue;
    const t = rand();
    const type = t < 0.42 ? 'sedan' : t < 0.6 ? 'taxi' : t < 0.76 ? 'suv' : t < 0.88 ? 'truck' : e.kind < 2 && lane === 0 ? 'bus' : 'sedan';
    return { kind: 'car', type, tint: Math.floor(rand() * 8), dir: 1, ...CARS[type], e, way: dir, lane, d, px: x, pz: z, h, v: 8, stuck: 0, pass: 0 };
  }
  return null;
}
function seen(b, o) {
  const [dx, dz] = [o.px - b.px, o.pz - b.pz];
  o.s = b.s + dx * Math.sin(b.h) - dz * Math.cos(b.h);
  o.x = dx * Math.cos(b.h) + dz * Math.sin(b.h);
  o.turn = o.h - b.h;
}
// 가까운 길 목록은 1초에 한 번만 다시 고른다
function nearby(g) {
  const { bike: b, city } = g;
  if (g.near && g.elapsed < g.near.till) return;
  g.near = { till: g.elapsed + 1, edges: city.local('edges', b.px, b.pz, 420).filter((e) => e.len > 25), walks: city.local('walks', b.px, b.pz, 260) };
}
// ---------- 보행자 ----------
const PEDS_AROUND = 46;
const sideOf = (e) => (e.kind >= 3 ? Math.max(0.7, e.half - 0.7) : e.half + 0.9);
const inLane = (city, x, z) => { const r = city.road(x, z, 20, (o) => o.kind <= 2); return r && Math.hypot(r.x - x, r.z - z) < r.road.half - 0.3; };
function newPed(g, near) {
  const { bike: b, rand } = g;
  for (let k = 0; k < 6 && g.near.walks.length; k++) {
    const e = g.near.walks[Math.floor(rand() * g.near.walks.length)];
    const dir = rand() < 0.5 ? 1 : -1;
    const side = e.way && e.kind < 3 ? dir : rand() < 0.5 ? 1 : -1; // 일방 큰길의 왼쪽은 중앙분리대라 오른쪽만 걷는다
    const d = e.cut[dir > 0 ? 0 : 1] + rand() * Math.max(1, e.len - e.cut[0] - e.cut[1]);
    const [x, z, h] = along(e, dir, d, side * sideOf(e));
    const far = Math.hypot(x - b.px, z - b.pz);
    if (far < near || far > 170 || g.city.touch(x, z, 0.3) || inLane(g.city, x, z)) continue;
    return { kind: 'ped', id: rand() * 9, tint: Math.floor(rand() * 12), w: 0.6, len: 0.6, e, way: dir, side, d, px: x, pz: z, h, v: 0, pace: 1.1 + rand() * 0.6, vx: 1 };
  }
  return null;
}
function stepPeds(g, dt) {
  if (!g.traffic) return;
  nearby(g);
  const { bike: b, city, peds, rand } = g;
  for (let i = peds.length - 1; i >= 0; i--) if (peds[i].gone || !peds[i].e.sec.height || Math.hypot(peds[i].px - b.px, peds[i].pz - b.pz) > 190) peds.splice(i, 1);
  if (!g.crowded) { g.crowded = true; for (let i = 0; i < PEDS_AROUND; i++) { const p = newPed(g, 9); if (p) peds.push(p); } }
  if (peds.length < PEDS_AROUND) { const p = newPed(g, 90); if (p) peds.push(p); }
  for (const p of peds) {
    if (p.down > 0) { p.down -= dt; seen(b, p); continue; }
    let go = p.pace;
    if (p.cross) { // 횡단보도를 곧장 건넌다
      go = 1.9;
      p.cross.left -= go * dt;
      p.h = p.cross.h;
      p.px += Math.sin(p.h) * go * dt;
      p.pz -= Math.cos(p.h) * go * dt;
      if (p.cross.left <= 0) { p.cross = null; settle(g, p); }
    } else {
      const end = p.way > 0 ? 1 : 0;
      const last = p.e.len - p.e.cut[end] - (p.e.zebra[end] ? 2.2 : 0);
      if (p.d >= last) {
        const sig = p.e.sig[end];
        if (p.wait === undefined) p.wait = p.e.zebra[end] && rand() < 0.75 ? 25 : 0;
        p.wait -= dt;
        go = 0;
        if (p.wait > 0 && (sig >= 0 ? walkLight(sig, g.elapsed) : p.wait < 23)) p.cross = crossing(city, p);
        else if (p.wait <= 0) { p.way *= -1; p.side *= -1; p.d = p.e.len - p.d; p.wait = undefined; }
      } else p.d += go * dt;
      if (!p.cross) {
        const [x, z, h] = along(p.e, p.way, p.d, p.side * sideOf(p.e));
        const k = Math.min(1, dt * 4); // 길을 바꿀 때 순간이동하지 않고 걸어가 붙는다
        p.px += (x - p.px) * k; p.pz += (z - p.pz) * k;
        const turn = (p.wait > 0 ? h + (p.side > 0 ? -1 : 1) * Math.PI / 2 : h) - p.h;
        p.h += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 6);
      }
    }
    p.v = go;
    seen(b, p);
    const far = Math.hypot(p.px - b.px, p.pz - b.pz);
    if (far < 0.85 && b.ghost <= 0 && !b.stun) {
      const [nx, nz] = [(b.px - p.px) / (far || 1), (b.pz - p.pz) / (far || 1)];
      if (b.v > 4) { p.down = 3; crash(g, 'ped', Math.sign(Math.cos(b.h) * nx + Math.sin(b.h) * nz)); } else { b.px += nx * (0.85 - far); b.pz += nz * (0.85 - far); b.v = Math.min(b.v, 1.5); }
    }
  }
}
// 길 건너까지의 거리: 가운데 분리대를 넘어 반대편 길까지 이어서 건넌다
function crossing(city, p) {
  const [, , h] = along(p.e, p.way, p.d, 0);
  const to = h + (p.side > 0 ? -1 : 1) * Math.PI / 2;
  let edge = 0;
  for (let l = 1; l < 46 && l < edge + 5; l++) {
    const r = city.road(p.px + Math.sin(to) * l, p.pz - Math.cos(to) * l, 20, (o) => o.kind <= 2);
    if (r && Math.hypot(r.x - p.px - Math.sin(to) * l, r.z - p.pz + Math.cos(to) * l) < r.road.half) edge = l;
  }
  return { h: to, left: edge + 1.4 };
}
// 건너온 자리에서 가장 가까운 보도를 골라 다시 걷는다
function settle(g, p) {
  let best = null;
  for (const e of g.near.walks) for (let i = 1; i < e.pts.length; i++) {
    const [cx, cz, t] = closest(p.px, p.pz, e.pts[i - 1], e.pts[i]);
    const far = Math.abs(Math.hypot(p.px - cx, p.pz - cz) - sideOf(e));
    if (!best || far < best.far) best = { far, e, d: e.at[i - 1] + (e.at[i] - e.at[i - 1]) * t, right: (p.px - cx) * -(e.pts[i][1] - e.pts[i - 1][1]) + (p.pz - cz) * (e.pts[i][0] - e.pts[i - 1][0]) > 0 };
  }
  if (!best || best.far > 12) { p.gone = true; return; }
  p.e = best.e;
  p.way = best.d > best.e.len / 2 ? -1 : 1; // 교차로에서 멀어지는 쪽으로
  p.side = best.right === p.way > 0 ? 1 : -1;
  p.d = p.way > 0 ? best.d : best.e.len - best.d;
  p.wait = undefined;
}

// ---------- 자전거길의 다른 자전거 ----------
const RIDERS = 3;
function stepRiders(g, dt) {
  if (!g.traffic) return;
  const { bike: b, city, rand } = g;
  g.riders ||= [];
  if (g.elapsed > (g.ridesTill || 0)) { g.ridesTill = g.elapsed + 1; g.rides = city.local('rides', b.px, b.pz, 260); }
  for (let i = g.riders.length - 1; i >= 0; i--) if (g.riders[i].gone || !g.riders[i].e.sec.height || Math.hypot(g.riders[i].px - b.px, g.riders[i].pz - b.pz) > 260) g.riders.splice(i, 1);
  if (g.riders.length < RIDERS && g.rides.length) {
    const e = g.rides[Math.floor(rand() * g.rides.length)];
    const way = rand() < 0.5 ? 1 : -1;
    const d = rand() * e.len;
    const [px, pz, h] = along(e, way, d, 0.95);
    const far = Math.hypot(px - b.px, pz - b.pz);
    if (far > (g.elapsed < 1 ? 12 : 90) && far < 230) g.riders.push({ e, way, d, px, pz, h, v: 0, pace: 4.5 + rand() * 3, crank: rand() * 6 });
  }
  for (const o of g.riders) {
    // 앞을 막은 자전거 뒤에서는 속도를 줄인다
    const slow = [b, ...g.riders].some((q) => { const [dx, dz] = [q.px - o.px, q.pz - o.pz]; const f = dx * Math.sin(o.h) - dz * Math.cos(o.h); return q !== o && f > 0 && f < 5 && Math.abs(dx * Math.cos(o.h) + dz * Math.sin(o.h)) < 0.9; });
    o.v = approach(o.v, slow ? Math.min(o.pace, b.v * 0.8) : o.pace, 3 * dt);
    o.d += o.v * dt;
    if (o.d > o.e.len) { // 이어지는 자전거길로 옮겨 간다
      const end = o.way > 0 ? o.e.pts.at(-1) : o.e.pts[0];
      const on = g.rides.flatMap((e) => [[e, 1, e.pts[0]], [e, -1, e.pts.at(-1)]]).filter(([e, , p]) => e !== o.e && Math.hypot(p[0] - end[0], p[1] - end[1]) < 2 );
      if (on.length) { const [e, way] = on[Math.floor(rand() * on.length)]; o.d -= o.e.len; Object.assign(o, { e, way }); } else { o.way *= -1; o.d = 0; }
    }
    const [x, z, h] = along(o.e, o.way, o.d, 0.95);
    const k = Math.min(1, dt * 5);
    o.px += (x - o.px) * k; o.pz += (z - o.pz) * k;
    const turn = h - o.h;
    o.h += Math.atan2(Math.sin(turn), Math.cos(turn)) * k;
    o.crank += (o.v / (0.34 * 2.8)) * dt;
    seen(b, o);
    const far = Math.hypot(o.px - b.px, o.pz - b.pz);
    if (far < 0.8 && b.ghost <= 0 && !b.stun) bump(g, { nx: (b.px - o.px) / (far || 1), nz: (b.pz - o.pz) / (far || 1), deep: 0.8 - far }, dt, 'car', Math.hypot(Math.sin(b.h) * b.v - Math.sin(o.h) * o.v, Math.cos(b.h) * b.v - Math.cos(o.h) * o.v));
  }
}

export function stepCars(g, dt) {
  const { bike: b, city, cars } = g;
  if (!g.traffic) return;
  nearby(g);
  for (let i = cars.length - 1; i >= 0; i--) if (cars[i].gone || !cars[i].e.sec.height || Math.hypot(cars[i].px - b.px, cars[i].pz - b.pz) > 400) cars.splice(i, 1);
  if (!g.filled) { g.filled = true; for (let i = 0; i < CARS_AROUND; i++) { const c = spawn(g, 25); if (c) cars.push(c); } }
  if (cars.length < CARS_AROUND) { const c = spawn(g, 170); if (c) cars.push(c); }
  const [bs, bc] = [Math.sin(b.h), Math.cos(b.h)];
  for (const c of cars) {
    const [s, k] = [Math.sin(c.h), Math.cos(c.h)];
    // 앞에 있는 차와 자전거를 보고 속도를 정한다
    let want = c.type === 'bus' ? 9 : 11.5;
    c.pass = Math.max(0, c.pass - dt);
    let red = false; // 빨간불에 서 있거나 그 뒤에 줄을 선 차
    const look = c.len / 2 + 5 + c.v * 1.3;
    const see = (x, z, len, w, v, h, waiting) => {
      const f = (x - c.px) * s - (z - c.pz) * k;
      const l = (x - c.px) * k + (z - c.pz) * s;
      if (f < 0 || f > look + len / 2 || Math.abs(l) > c.w / 2 + w / 2 + 0.35 || Math.cos(h - c.h) < -0.5) return;
      const gap = f - c.len / 2 - len / 2 - 1.8;
      if (waiting && gap < 3) red = true;
      want = Math.min(want, gap <= 0 ? 0 : Math.max(0, v * Math.cos(h - c.h)) + gap * 0.7);
    };
    if (c.pass <= 0) for (const o of cars) if (o !== c && Math.abs(o.px - c.px) < 40 && Math.abs(o.pz - c.pz) < 40) see(o.px, o.pz, Math.abs(Math.cos(o.h - c.h)) > 0.7 ? o.len : o.w, Math.abs(Math.cos(o.h - c.h)) > 0.7 ? o.w : o.len, o.v, o.h, o.red);
    see(b.px, b.pz, 1.8, 0.8, b.v, c.h);
    for (const p of g.peds) if (p.cross && Math.abs(p.px - c.px) < 25 && Math.abs(p.pz - c.pz) < 25) see(p.px, p.pz, 1.2, 1.6, 0, c.h);
    // 정지선: 노란불에는 설 수 있을 때만 선다
    const end = c.way > 0 ? 1 : 0;
    if (c.e.sig[end] >= 0) {
      const [cx, cz] = along(c.e, c.way, c.d, offsetOf(c.e, c.lane));
      const rest = c.e.len - c.d + Math.hypot(cx - c.px, cz - c.pz) - c.e.cut[end] - STOP - c.len / 2;
      const { color } = light(c.e.sig[end], g.elapsed);
      if (color !== 'green' && rest > -1.5 && (color === 'red' || rest > (c.v * c.v) / 12)) { want = Math.min(want, rest < 0.4 ? 0 : rest * 0.8); red ||= rest < 3; }
    }
    // 당근을 쫓듯 길 위의 점을 따라간다
    const ahead = 4 + c.v * 0.55 + c.len * 0.3;
    let [tx, tz] = along(c.e, c.way, c.d, offsetOf(c.e, c.lane));
    for (let n = 0; n < 12 && Math.hypot(tx - c.px, tz - c.pz) < ahead; n++) {
      c.d += 0.8;
      if (c.d > c.e.len) {
        const o = nextEdge(g, c);
        if (!o) { c.gone = Math.hypot(c.px - b.px, c.pz - b.pz) > 60; c.d = c.e.len; want = 0; break; }
        c.d -= c.e.len;
        c.e = o.e; c.way = o.dir;
      }
      [tx, tz] = along(c.e, c.way, c.d, offsetOf(c.e, c.lane));
    }
    const turn = Math.atan2(tx - c.px, -(tz - c.pz)) - c.h;
    const err = Math.atan2(Math.sin(turn), Math.cos(turn));
    want *= 1 - Math.min(0.65, Math.abs(err) * 0.9);
    c.braking = want < c.v - 0.8;
    c.v = Math.max(0, approach(c.v, want, (want < c.v ? 9 : 2.6) * dt));
    c.h += clamp(err * 2.2, -0.24 * c.v, 0.24 * c.v) * dt;
    c.px += Math.sin(c.h) * c.v * dt;
    c.pz -= Math.cos(c.h) * c.v * dt;
    // 서로 비켜 주다 멈춰 섰으면 한 대가 먼저 간다
    c.red = red;
    c.stuck = c.v < 0.3 && !red ? c.stuck + dt : 0;
    if (c.stuck > 3.5) { c.stuck = g.rand() * 2; c.pass = 2.5; }

    // 자전거에서 본 자리: 그리기와 가림 처리가 다른 코스와 같은 좌표를 쓴다
    seen(b, c);
    const [dx, dz] = [c.px - b.px, c.pz - b.pz];
    // 자전거와 부딪힘
    const f = -dx * Math.sin(c.h) + dz * Math.cos(c.h);
    const l = -dx * Math.cos(c.h) - dz * Math.sin(c.h);
    const [of, ol] = [c.len / 2 + 0.6 - Math.abs(f), c.w / 2 + 0.36 - Math.abs(l)];
    if (of > 0 && ol > 0) {
      const [ux, uz, deep] = ol < of ? [Math.cos(c.h) * Math.sign(l || 1), Math.sin(c.h) * Math.sign(l || 1), ol] : [Math.sin(c.h) * Math.sign(f || 1), -Math.cos(c.h) * Math.sign(f || 1), of];
      const rel = Math.hypot(bs * b.v - Math.sin(c.h) * c.v, bc * b.v - Math.cos(c.h) * c.v);
      bump(g, { nx: ux, nz: uz, deep }, dt, 'car', rel);
      if (c.v > 2 && f > 0) c.v = 0; // 앞에 있는 자전거를 밀고 가지 않는다
    }
  }
}
