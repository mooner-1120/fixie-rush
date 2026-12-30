// 서울 길 찾기: 도시 전체의 큰길 그래프에서 가장 짧은 길을 찾고, 다음에 꺾을 곳을 알려 준다. 화면과 무관하다.
import { unpack } from './city.js';

const COST = [1, 1, 1, 1.4, 1.4, 1.5, 0.85]; // 골목보다 큰길을, 강변에서는 자전거길을 먼저 고른다
const span = (pts) => { const at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return at; };

// 꺾은선에서 가장 가까운 자리
function nearest(pts, at, x, z, i0 = 1, i1 = pts.length - 1) {
  let best = { off: Infinity, d: 0 };
  for (let i = Math.max(1, i0); i <= Math.min(pts.length - 1, i1); i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    const off = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
    if (off < best.off) best = { off, i, d: at[i - 1] + (at[i] - at[i - 1]) * t };
  }
  return best;
}
// 꺾은선의 d0~d1 부분. d0가 더 크면 거꾸로 간다
function cut(pts, at, d0, d1) {
  const spot = (d) => { let i = 1; while (i < at.length - 1 && at[i] < d) i++; const t = (d - at[i - 1]) / (at[i] - at[i - 1] || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
  const [lo, hi] = [Math.min(d0, d1), Math.max(d0, d1)];
  const out = [spot(lo), ...pts.filter((_, i) => at[i] > lo + 0.01 && at[i] < hi - 0.01), spot(hi)];
  return d0 <= d1 ? out : out.reverse();
}

export function makeRouter(data) {
  const out = new Map(); // 갈림점 -> 나가는 길
  const edges = data.map(([u, v, way, kind, ...flat]) => {
    const pts = unpack(flat);
    const at = span(pts);
    return { u, v, way, pts, at, len: at.at(-1), cost: COST[kind] };
  });
  const link = (n, e, dir) => { if (!out.has(n)) out.set(n, []); out.get(n).push([e, dir]); };
  for (const e of edges) { link(e.u, e, 1); if (!e.way) link(e.v, e, -1); }
  const snap = (x, z) => {
    let best = null;
    for (const e of edges) {
      const [a, b] = [e.pts[0], e.pts.at(-1)];
      if (Math.min(Math.hypot(a[0] - x, a[1] - z), Math.hypot(b[0] - x, b[1] - z)) - e.len > (best?.off ?? 1e9)) continue;
      const n = nearest(e.pts, e.at, x, z);
      if (!best || n.off < best.off) best = { ...n, e };
    }
    return best;
  };

  // h: 지금 바라보는 쪽. 되돌아가는 길은 200m 손해로 친다
  return function find(x, z, h, tx, tz) {
    const [from, to] = [snap(x, z), snap(tx, tz)];
    const a = from.e.pts[from.i - 1];
    const b = from.e.pts[from.i];
    const ahead = Math.sin(h) * (b[0] - a[0]) - Math.cos(h) * (b[1] - a[1]) >= 0;
    const back = (dir) => (dir > 0) === ahead ? 0 : 200;
    const cost = new Map();
    const came = new Map();
    const heap = []; // [값, 갈림점] 이진 힙
    const push = (c, n) => { let i = heap.push([c, n]) - 1; while (i && heap[(i - 1) >> 1][0] > c) { const p = (i - 1) >> 1; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; } };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) { let m = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k][0] < heap[m][0]) m = k; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; }
      }
      return top;
    };
    const reach = (n, c, step) => { if (c < (cost.get(n) ?? Infinity)) { cost.set(n, c); came.set(n, step); push(c, n); } };
    let best = Infinity;
    let goal = null; // [마지막 갈림점, 들어가는 방향]
    if (from.e === to.e && (!from.e.way || to.d >= from.d)) best = Math.abs(to.d - from.d) * from.e.cost + back(to.d >= from.d ? 1 : -1);
    reach(from.e.v, (from.e.len - from.d) * from.e.cost + back(1), null);
    if (!from.e.way) reach(from.e.u, from.d * from.e.cost + back(-1), null);
    while (heap.length) {
      const [c, n] = pop();
      if (c >= best) break;
      if (c > cost.get(n)) continue;
      for (const [e, dir] of out.get(n) || []) {
        if (e === to.e) { const done = c + (dir > 0 ? to.d : e.len - to.d) * e.cost; if (done < best) { best = done; goal = [n, dir]; } }
        reach(dir > 0 ? e.v : e.u, c + e.len * e.cost, [n, e, dir]);
      }
    }
    if (best === Infinity) return null;
    if (!goal) return follow(cut(from.e.pts, from.e.at, from.d, to.d));
    const legs = [cut(to.e.pts, to.e.at, goal[1] > 0 ? 0 : to.e.len, to.d)];
    let n = goal[0];
    for (let s = came.get(n); s; n = s[0], s = came.get(n)) legs.push(s[2] > 0 ? s[1].pts : [...s[1].pts].reverse());
    legs.push(cut(from.e.pts, from.e.at, from.d, n === from.e.v && (from.e.way || !(n === from.e.u)) ? from.e.len : 0));
    return follow(legs.reverse().flat());
  };
}

// 찾은 길을 따라가며 남은 거리와 다음 꺾을 곳을 알려 준다
function follow(raw) {
  const pts = raw.filter((p, i) => !i || Math.hypot(p[0] - raw[i - 1][0], p[1] - raw[i - 1][1]) > 0.5);
  if (pts.length < 2) pts.push([pts[0][0] + 0.6, pts[0][1]]);
  const at = span(pts);
  const len = at.at(-1);
  // 앞뒤 16m의 방향을 견줘 크게 꺾이는 곳만 고른다. 교차로 안의 짧은 토막이나 완만한 굽이는 넘어간다
  const turns = [];
  let k = 1;
  const spot = (d) => { while (k < at.length - 1 && at[k] < d) k++; while (k > 1 && at[k - 1] > d) k--; const t = (d - at[k - 1]) / (at[k] - at[k - 1] || 1); return [pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t, pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t]; };
  for (let d = 16; d < len - 16; d += 4) {
    const [a, b, c] = [spot(d - 16), spot(d), spot(d + 16)];
    const bend = Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]));
    if (Math.abs(bend) < 0.7) continue;
    const last = turns.at(-1);
    if (last && d - last.d < 36 && last.bend * bend > 0) { if (Math.abs(bend) > Math.abs(last.bend)) Object.assign(last, { d, bend }); } else turns.push({ d, bend });
  }
  return {
    pts, len, turns, i: 1, // i: 지금 달리는 토막. 지도는 여기부터 그린다
    // 자전거 자리에서 본 안내. off가 크면 길을 벗어난 것이다
    track(x, z) {
      const n = nearest(pts, at, x, z, this.i - 2, this.i + 12);
      if (n.i) this.i = n.i;
      const t = turns.find((o) => o.d > n.d + 4);
      return { off: n.off, left: len - n.d, turn: t ? { dist: t.d - n.d, dir: Math.abs(t.bend) > 2.5 ? 'back' : t.bend > 0 ? 'right' : 'left' } : null };
    },
  };
}
