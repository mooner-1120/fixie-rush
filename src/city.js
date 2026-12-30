// 서울: 실제 지도 위를 마음대로 달린다. 화면을 모르는 순수 로직이라 node에서도 돈다.
// 좌표는 m, x = 동쪽, z = 남쪽. 방향 h는 북쪽이 0이고 시계 방향이 +, 앞은 (sin h, -cos h), 오른쪽은 (cos h, sin h).
import { stepBike, longSkid, emit, approach, clamp, CARS } from './sim.js';

export const SPOTS = [
  { id: 'gwanghwamun', name: '광화문', at: [-1119, -640] },
  { id: 'cityhall', name: '시청', at: [-1130, -60] },
  { id: 'myeongdong', name: '명동', at: [-640, 560] },
  { id: 'jongno', name: '종로', at: [-160, -575] },
  { id: 'dongdaemun', name: '동대문', at: [1400, -672] },
  { id: 'bukchon', name: '북촌', at: [-441, -1650], flip: true },
  { id: 'namsan', name: '남산', at: [-70, 1552] },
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
  const key = (i, j) => i * 100003 + j;
  return {
    add(item, x0, z0, x1, z1) {
      for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) {
        const k = key(i, j);
        if (cells.has(k)) cells.get(k).push(item); else cells.set(k, [item]);
      }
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

export function makeCity(data) {
  const [x0, z0, x1, z1] = data.box;
  const { cell, nx, nz, height: H } = data;
  // 화면의 땅과 똑같은 삼각형으로 높이를 구한다: 칸마다 (0,0)-(1,1) 대각선으로 나눈다
  const height = (x, z) => {
    const fx = clamp((x - x0) / cell, 0, nx - 1.001);
    const fz = clamp((z - z0) / cell, 0, nz - 1.001);
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    const [u, v] = [fx - i, fz - j];
    const [a, b, c, d] = [H[j * nx + i], H[j * nx + i + 1], H[(j + 1) * nx + i], H[(j + 1) * nx + i + 1]];
    return (u >= v ? a + (b - a) * u + (d - b) * v : a + (c - a) * v + (d - c) * u) / 10;
  };

  const walls = grid(16);
  const trunks = grid(16);
  const wall = (a, b) => walls.add([a, b], Math.min(a[0], b[0]) - 1, Math.min(a[1], b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1);
  const buildings = data.buildings.map((q) => ({ h: q[0] / 10, type: q[1], pts: unpack(q, 2) }));
  for (const { pts } of buildings) pts.forEach((p, i) => wall(p, pts[(i + 1) % pts.length]));
  const fences = data.fences.map((f) => unpack(f));
  for (const f of fences) for (let i = 1; i < f.length; i++) wall(f[i - 1], f[i]);
  const gates = data.gates.map(([name, x, z, a, w, d]) => ({ name, x: x / 10, z: z / 10, a, w: w / 10, d: d / 10 }));
  for (const g of gates) { // 성문은 가운데 홍예를 지나갈 수 있다
    const at = (u, v) => [g.x + Math.cos(g.a) * u - Math.sin(g.a) * v, g.z + Math.sin(g.a) * u + Math.cos(g.a) * v];
    for (const s of [-1, 1]) {
      const c = [at(s * 2.6, -g.d / 2), at((s * g.w) / 2, -g.d / 2), at((s * g.w) / 2, g.d / 2), at(s * 2.6, g.d / 2)];
      c.forEach((p, i) => wall(p, c[(i + 1) % 4]));
    }
  }
  const trees = [];
  for (let i = 0; i < data.trees.length; i += 3) {
    const t = [data.trees[i] / 10, data.trees[i + 1] / 10, data.trees[i + 2]];
    trees.push(t);
    trunks.add(t, t[0], t[1], t[0], t[1]);
  }

  const roads = data.roads.map((r) => ({ kind: r[0], way: r[1], half: r[2] / 10, walk: r[3] / 10, name: data.names[r[4]], pts: unpack(r, 5) }));
  const lines = grid(40);
  for (const r of roads) r.pts.forEach((b, i) => { if (i) { const a = r.pts[i - 1]; lines.add([a, b, r], Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])); } });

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

  // 차가 다니는 길의 그래프
  const nodes = [];
  const edges = data.edges.map(([u, v, way, half, kind, ...flat]) => {
    const pts = unpack(flat);
    const at = [0];
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const e = { u, v, way, half: half / 10, kind, pts, at, len: at.at(-1) };
    (nodes[u] ||= []).push({ e, dir: 1 });
    if (!way) (nodes[v] ||= []).push({ e, dir: -1 });
    return e;
  });

  return { data, box: [x0, z0, x1, z1], cell, nx, nz, height, buildings, fences, gates, trees, roads, edges, nodes, road, touch, spawnable: edges.filter((e) => e.len > 25) };
}

// 출발 자리: 가장 가까운 큰길의 오른쪽 차로
export function place(b, city, spot) {
  const r = city.road(...spot.at, 120, (o) => o.kind <= 3);
  b.h = r.h + (spot.flip && !r.road.way ? Math.PI : 0);
  const side = Math.max(0.8, r.road.half - 1.9);
  b.px = r.x + Math.cos(b.h) * side;
  b.pz = r.z + Math.sin(b.h) * side;
  b.x = b.vx = b.w = 0;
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
  const { bike: b, city } = g;
  if (g.state !== 'run') return;
  g.elapsed += dt;
  const slope = (city.height(b.px + Math.sin(b.h) * 2, b.pz - Math.cos(b.h) * 2) - city.height(b.px - Math.sin(b.h) * 2, b.pz + Math.cos(b.h) * 2)) / 4;
  stepBike(b, { ...input, steer: 0 }, dt, g.stats, { slope, pull: 0.6 });
  longSkid(g);
  g.topSpeed = Math.max(g.topSpeed, b.v);
  g.skidBest = Math.max(g.skidBest, b.skidTime);
  b.hp = 100;
  b.stun = Math.max(0, b.stun - dt);
  b.ghost = Math.max(0, b.ghost - dt);

  const hold = b.long ? 4.5 : b.skidding ? 11 : 7; // 옆으로 버티는 힘(m/s²). 스키드는 뒷바퀴를 흘려 더 급하게 돈다.
  const most = Math.min(2.1, hold / Math.max(1.5, b.v));
  b.w = approach(b.w, b.stun > 0 ? 0 : input.steer * most, Math.max(0.6, most) * 5 * dt);
  b.h += b.w * dt;
  b.px += Math.sin(b.h) * b.v * dt;
  b.pz -= Math.cos(b.h) * b.v * dt;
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
  stepCars(g, dt);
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
  const ways = (g.city.nodes[node] || []).filter((o) => o.e !== c.e);
  // 똑바로 가는 길을 더 자주 고르고, 되돌아가는 길은 빼 둔다
  const bend = (o) => Math.cos(along(o.e, o.dir, 0, 0)[2] - h);
  const fit = ways.filter((o) => bend(o) > -0.5);
  if (!fit.length) return null;
  const w = fit.map((o) => (bend(o) > 0.8 ? 4 : 1));
  let r = g.rand() * w.reduce((a, b) => a + b);
  return fit[w.findIndex((v) => (r -= v) <= 0)] || fit[0];
}
function spawn(g, near) {
  const { bike: b, city, rand } = g;
  const local = city.spawnable.filter((e) => Math.hypot(e.pts[0][0] - b.px, e.pts[0][1] - b.pz) < 420);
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
export function stepCars(g, dt) {
  const { bike: b, city, cars } = g;
  if (!g.traffic) return;
  for (let i = cars.length - 1; i >= 0; i--) if (cars[i].gone || Math.hypot(cars[i].px - b.px, cars[i].pz - b.pz) > 400) cars.splice(i, 1);
  if (!g.filled) { g.filled = true; for (let i = 0; i < CARS_AROUND; i++) { const c = spawn(g, 25); if (c) cars.push(c); } }
  if (cars.length < CARS_AROUND) { const c = spawn(g, 170); if (c) cars.push(c); }
  const [bs, bc] = [Math.sin(b.h), Math.cos(b.h)];
  for (const c of cars) {
    const [s, k] = [Math.sin(c.h), Math.cos(c.h)];
    // 앞에 있는 차와 자전거를 보고 속도를 정한다
    let want = c.type === 'bus' ? 9 : 11.5;
    c.pass = Math.max(0, c.pass - dt);
    const look = c.len / 2 + 5 + c.v * 1.3;
    const see = (x, z, len, w, v, h) => {
      const f = (x - c.px) * s - (z - c.pz) * k;
      const l = (x - c.px) * k + (z - c.pz) * s;
      if (f < 0 || f > look + len / 2 || Math.abs(l) > c.w / 2 + w / 2 + 0.35 || Math.cos(h - c.h) < -0.5) return;
      const gap = f - c.len / 2 - len / 2 - 1.8;
      want = Math.min(want, gap <= 0 ? 0 : Math.max(0, v * Math.cos(h - c.h)) + gap * 0.7);
    };
    if (c.pass <= 0) for (const o of cars) if (o !== c && Math.abs(o.px - c.px) < 40 && Math.abs(o.pz - c.pz) < 40) see(o.px, o.pz, Math.abs(Math.cos(o.h - c.h)) > 0.7 ? o.len : o.w, Math.abs(Math.cos(o.h - c.h)) > 0.7 ? o.w : o.len, o.v, o.h);
    see(b.px, b.pz, 1.8, 0.8, b.v, c.h);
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
    c.stuck = c.v < 0.3 ? c.stuck + dt : 0;
    if (c.stuck > 3.5) { c.stuck = g.rand() * 2; c.pass = 2.5; }

    // 자전거에서 본 자리: 그리기와 가림 처리가 다른 코스와 같은 좌표를 쓴다
    const [dx, dz] = [c.px - b.px, c.pz - b.pz];
    c.s = b.s + dx * bs - dz * bc;
    c.x = dx * bc + dz * bs;
    c.turn = c.h - b.h;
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
