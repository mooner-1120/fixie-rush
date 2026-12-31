// 서울 지도를 화면에 그린다. 1.28km 섹터를 받으면 160m 칸으로 나누고, 가까운 칸만 만들어 보여 준다.
// 칸을 만드는 일은 한 프레임에 몇 ms씩만 나눠서 한다(city.work).
import * as THREE from '../vendor/three.js';
import { weather } from './snow.js';
import { plantTrees, showTrees } from './trees.js';
import { Builder, flatMaterial, mat, canvasTexture } from './geo.js';
import { buildSky, signTexture, signLight, shopUV, frontUV, frontOf, SHOPS } from './world.js';
import { rng } from './sim.js';
import { STEP, unpack, light, walkLight, STOP } from './city.js';

const TILE = 8; // 한 칸은 높이 격자 8개 = 160m
const VIEW = 560;
const CLOSE = 240; // 간판과 나무 기둥은 이 안에서만 그린다
const LIFT = { step: 0.12 + STEP,  area: 0.03, walk: 0.05, path: 0.06, plaza: 0.07, alley: 0.09, curb: 0.1, road: 0.12, paint: 0.145 };
export const ROAD_Y = 0.12;
const ROAD_LOOK = [['#666a76', LIFT.road], ['#666a76', LIFT.road], ['#666a76', LIFT.road], ['#7d7f88', LIFT.alley], ['#cba38b', LIFT.plaza], ['#c2ab8b', LIFT.path], ['#56657c', LIFT.alley]];

// 면을 바로 배열에 쌓는다. Builder보다 훨씬 빨라 달리는 중에 만들어도 끊기지 않는다.
class Sheet {
  constructor(uv) { this.pos = []; this.nor = []; this.col = []; this.uv = uv ? [] : null; }

  tri(a, b, c, k, ua, ub, uc) {
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) { this.nor.push(nx / l, ny / l, nz / l); const q = k[i] || k; this.col.push(q.r, q.g, q.b); }
    if (this.uv) this.uv.push(...ua, ...ub, ...uc);
  }

  quad(a, b, c, d, k, u) {
    this.tri(a, b, c, k, u && [u[0], u[1]], u && [u[2], u[1]], u && [u[2], u[3]]);
    this.tri(a, c, d, k, u && [u[0], u[1]], u && [u[2], u[3]], u && [u[0], u[3]]);
  }

  mesh(material, cast) {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    const m = new THREE.Mesh(g, material);
    m.castShadow = !!cast;
    m.receiveShadow = true;
    return m;
  }
}

const colors = new Map();
const C = (hex) => { if (!colors.has(hex)) colors.set(hex, new THREE.Color(hex)); return colors.get(hex); };

// 볼록 다각형을 직선 a*x + b*z <= c 쪽만 남기고 자른다
function clip(poly, a, b, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const [p, q] = [poly[i], poly[(i + 1) % poly.length]];
    const [dp, dq] = [a * p[0] + b * p[1] - c, a * q[0] + b * q[1] - c];
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  }
  return out;
}

const WINDOW = 8; // 무늬 하나에 창 8 × 8
function facade(kind, lit) {
  const t = canvasTexture(1024, 1024, (x, w) => {
    const r = rng(kind * 7 + 3);
    const u = w / WINDOW;
    x.fillStyle = lit ? '#000' : '#fff';
    x.fillRect(0, 0, w, w);
    for (let j = 0; j < WINDOW; j++) for (let i = 0; i < WINDOW; i++) {
      const [px, py] = [i * u, j * u];
      const on = r() < (kind === 1 ? 0.45 : 0.32);
      const tone = r();
      const glow = ['#ffd58a', '#ffc56b', '#ffe6b8', '#cfe4ff'][Math.floor(tone * 4)];
      const glass = kind === 1 ? ['#6f95b5', '#7da3c0', '#6388a9', '#86acc7'][Math.floor(tone * 4)] : ['#5b7690', '#6b88a2', '#4f6a84', '#7b97ae'][Math.floor(tone * 4)];
      const box = kind === 1 ? [0.04, 0.14, 0.92, 0.72] : [0.2, 0.24, 0.6, 0.48];
      const [bx, by, bw, bh] = [px + box[0] * u, py + box[1] * u, box[2] * u, box[3] * u];
      if (lit) { if (on) { x.fillStyle = glow; x.fillRect(bx, by, bw, bh); } continue; }
      if (kind !== 1) { x.fillStyle = '#d9d4cd'; x.fillRect(bx - 5, by - 5, bw + 10, bh + 12); }
      x.fillStyle = glass; x.fillRect(bx, by, bw, bh);
      x.fillStyle = 'rgba(255,255,255,.22)'; x.beginPath(); x.moveTo(bx + bw * 0.1, by + bh); x.lineTo(bx + bw * 0.5, by); x.lineTo(bx + bw * 0.75, by); x.lineTo(bx + bw * 0.35, by + bh); x.fill();
      x.fillStyle = kind === 1 ? '#4c637a' : '#e9e6e1'; x.fillRect(bx + bw / 2 - 2, by, 4, bh);
      if (kind === 0) { x.fillStyle = 'rgba(60,50,50,.14)'; x.fillRect(px, py + u - 5, u, 5); }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const PITCH = 3.5; // 한 층, 한 창의 크기(m)

const WALLS = ['#f3e9dc', '#e6cdb4', '#d9a98c', '#c98870', '#ece7df', '#d8dde0', '#e9d6b0', '#cfc0b4', '#b97a63', '#e2dccf'].map(C);
const OFFICE = ['#f1f4f7', '#dfe6ec', '#cfd9e2', '#e9e3d8', '#c4ced8', '#d7cfc6'].map(C);
const ROOFS = ['#6f9a77', '#7ba583', '#a9a39d', '#b5afa8', '#6f9a77', '#98938e'].map(C); // 옥상 방수 페인트의 초록이 많다
const LEAF = ['#f2b01e', '#e8871e', '#d9642b', '#a8ab45', '#7f9c46', '#f7c948', '#c9502c'].map((k) => C(k).clone().multiplyScalar(1.5));

export function buildSeoul(scene, city, models) {
  const root = new THREE.Group();
  scene.add(root);
  const { cell, height, level } = city;
  let view = VIEW;
  const sun = new THREE.Vector3(0.42, 0.78, -0.4).normalize();
  const sky = buildSky(root, sun, false);
  sky.scale.setScalar(9); // 멀리 남산이 하늘보다 앞에 오게 한다
  const fog = new THREE.Fog('#e8ccb8', 140, 540);

  const paint = [0, 1].map((k) => new THREE.MeshLambertMaterial({ map: facade(k), emissiveMap: facade(k, true), emissive: '#ffffff', emissiveIntensity: 0, vertexColors: true, side: THREE.DoubleSide })).map((m) => weather(m));
  const signTex = signTexture();
  const signMat = new THREE.MeshLambertMaterial({ map: signTex, vertexColors: true, emissive: '#ffffff', emissiveMap: signLight(), emissiveIntensity: 0.22 });
  const solid = weather(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, visible: false });

  // ---------- 섹터를 칸으로 나눠 담는다 ----------
  const span = cell * TILE;
  const SIDE = city.side / span; // 섹터 한 변의 칸 수
  const packs = new Map(); // 섹터 -> 칸들과 신호등
  function* pack(q) {
    const tiles = Array.from({ length: SIDE * SIDE }, (_, k) => ({ x: q.x + Math.floor(k / SIDE) * span, z: q.z + (k % SIDE) * span, seed: k + q.i * 640 + q.j * 6400, flats: [], homes: [], rises: [], trees: [], mesh: null }));
    const at = (v, from) => Math.max(0, Math.min(SIDE - 1, Math.floor((v - from) / span)));
    const tileAt = (x, z) => tiles[at(x, q.x) * SIDE + at(z, q.z)];
    const flat = (poly, look, lift, deck) => {
      let [a, b, c, d] = [1e9, 1e9, -1e9, -1e9];
      for (const [x, z] of poly) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); }
      const item = [poly, C(look), lift, a, b, c, d, deck];
      for (let i = at(a, q.x); i <= at(c, q.x); i++) for (let j = at(b, q.z); j <= at(d, q.z); j++) tiles[i * SIDE + j].flats.push(item);
    };
    const areas = [['sand', '#e6d2a8'], ['green', '#a9bd6c'], ['plaza', '#ddd3c6'], ['water', '#5a9fc6']];
    for (const [n, [key, hex]] of areas.entries()) for (const rings of q.data[key]) {
      const [outer, ...holes] = rings.map((ring) => unpack(ring).map(([x, z]) => new THREE.Vector2(x, z)));
      const all = [outer, ...holes].flat();
      for (const t of THREE.ShapeUtils.triangulateShape(outer, holes)) flat(t.map((i) => [all[i].x, all[i].y]), hex, LIFT.area + n * 0.004);
      if (all.length > 40) yield;
    }
    yield;
    const strip = (a, b, from, to, look, lift, deck) => { // 선분의 오른쪽 from~to 띠
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const l = Math.hypot(dx, dz);
      if (l < 0.01) return;
      const [rx, rz] = [-dz / l, dx / l];
      flat([[a[0] + rx * from, a[1] + rz * from], [a[0] + rx * to, a[1] + rz * to], [b[0] + rx * to, b[1] + rz * to], [b[0] + rx * from, b[1] + rz * from]], look, lift, deck);
    };
    const disc = (p, w, look, lift, deck) => flat(Array.from({ length: 10 }, (_, i) => [p[0] + Math.cos((i * Math.PI) / 5) * w, p[1] + Math.sin((i * Math.PI) / 5) * w]), look, lift, deck);
    // 한 단 높은 보도: 윗면, 차도 쪽 연석, 옆면
    const rises = [];
    let m = 0;
    for (const { rings } of q.walkways.flat()) {
      const [outer, ...holes] = rings.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
      const all = [outer, ...holes].flat();
      for (const t of THREE.ShapeUtils.triangulateShape(outer, holes)) flat(t.map((i) => [all[i].x, all[i].y]), '#c8b5a6', LIFT.step, true);
      for (const r of rings) r.forEach((a, i) => {
        const b = r[(i + 1) % r.length];
        if ([0, 1].some((k) => a[k] === b[k] && Math.abs((a[k] - (k ? q.z : q.x)) % span) < 0.01)) return; // 칸을 나눈 선
        rises.push([a, b]);
      });
      if (++m % 12 === 0) yield;
    }
    for (const f of q.data.curbs) { const c = unpack(f); for (let i = 1; i < c.length; i++) strip(c[i - 1], c[i], 0, 0.3, '#e4e4e6', LIFT.step + 0.006, true); if (++m % 40 === 0) yield; }
    const lamps = [];
    for (const [n, r] of q.roads.entries()) {
      const layers = [[r.half, ...ROAD_LOOK[r.kind]]];
      if (r.walk) layers.push([r.half + 0.32, '#e4e4e6', LIFT.curb], [r.half + r.walk, '#c8b5a6', LIFT.walk]);
      r.pts.forEach((p, i) => { for (const [w, look, lift] of layers) { if (i) strip(r.pts[i - 1], p, -w, w, look, lift, true); if (r.kind < 5) disc(p, w, look, lift, true); } });
      if (r.kind === 6) { // 자전거길: 노란 점선 가운데 줄, 흰 가장자리 줄, 가로등
        let d = 0;
        let next = 18;
        r.pts.forEach((b, i) => {
          if (!i) return;
          const a = r.pts[i - 1];
          const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const p = (s) => [a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L];
          for (const s of [-1, 1]) strip(a, b, s * (r.half - 0.15) - 0.05, s * (r.half - 0.15) + 0.05, '#e6ebf2', LIFT.curb, true);
          for (let s = -(d % 6); s < L; s += 6) if (s + 2.6 > 0) strip(p(Math.max(0, s)), p(Math.min(L, s + 2.6)), -0.06, 0.06, '#ffc21a', LIFT.curb, true);
          for (; next < d + L; next += 34) { const [x, z] = p(next - d); const [ox, oz] = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; lamps.push({ x: x - ox * (r.half + 0.6), z: z - oz * (r.half + 0.6), ox, oz, h: 4.2, reach: 0.5 }); }
          d += L;
        });
      }
      if (n % 25 === 24) yield;
    }

    // 차선, 횡단보도, 정지선, 신호등 자리
    const signals = [];
    for (const [n, e] of q.edges.entries()) {
      const [c0, c1] = e.cut;
      const [from, to] = [c0 + (e.zebra[0] ? 6 : 0), e.len - c1 - (e.zebra[1] ? 6 : 0)];
      const spot = (d) => { let i = 1; while (i < e.at.length - 1 && e.at[i] < d) i++; const L = e.at[i] - e.at[i - 1] || 1; const t = (d - e.at[i - 1]) / L; const [p, w] = [e.pts[i - 1], e.pts[i]]; return { x: p[0] + (w[0] - p[0]) * t, z: p[1] + (w[1] - p[1]) * t, dx: (w[0] - p[0]) / L, dz: (w[1] - p[1]) / L }; };
      const seg = (s0, s1, off, wide, look) => { // 굽은 길을 따라 s0~s1에 선을 긋는다
        for (let i = 1; i < e.pts.length; i++) {
          const [a, b] = [Math.max(s0, e.at[i - 1]), Math.min(s1, e.at[i])];
          if (b - a < 0.05) continue;
          const L = e.at[i] - e.at[i - 1];
          const p = (s) => [0, 1].map((k) => e.pts[i - 1][k] + ((e.pts[i][k] - e.pts[i - 1][k]) * (s - e.at[i - 1])) / L);
          strip(p(a), p(b), off - wide / 2, off + wide / 2, look, LIFT.paint, true);
        }
      };
      if (to - from > 3) {
        const lanes = e.way ? Math.max(1, Math.floor((e.half * 2 - 1) / 3.3)) : Math.max(1, Math.floor((e.half - 0.6) / 3.3));
        const lines = [];
        if (e.way) { seg(from, to, -e.half + 0.4, 0.14, '#ffc21a'); for (let k = 1; k < lanes; k++) lines.push((k - lanes / 2) * 3.3); } else { for (const s of [-0.16, 0.16]) seg(from, to, s, 0.13, '#ffc21a'); for (let k = 1; k < lanes; k++) lines.push(e.half - 0.25 - k * 3.3, -(e.half - 0.25 - k * 3.3)); }
        for (const s of e.way ? [e.half - 0.4] : [e.half - 0.4, 0.4 - e.half]) seg(from, to, s, 0.12, '#eef1f6');
        if (e.kind < 2 && e.walk) for (const [i, s] of (e.way ? [1] : [1, -1]).entries()) for (let d = from + 8 + i * 22; d < to - 4; d += 44) { const p = spot(d); const [ox, oz] = [p.dz * s, -p.dx * s]; lamps.push({ x: p.x - ox * (e.half + 0.6), z: p.z - oz * (e.half + 0.6), ox, oz, h: 7, reach: 2.4 }); }
        for (const off of lines) for (let s = from + 2; s < to - 3; s += 8) seg(s, s + 3.2, off, 0.14, '#eef1f6');
      }
      for (const k of [0, 1]) {
        if (!e.zebra[k]) continue;
        const near = k ? e.len - c1 - 3.8 : c0 + 0.6;
        for (let o = -e.half + 0.7; o < e.half - 0.5; o += 1.15) seg(near, near + 3.2, o + 0.25, 0.55, '#f2f4f7');
        const come = k ? 1 : -1; // 교차로로 들어오는 방향
        if (k || !e.way) { const s = k ? e.len - c1 - STOP : c0 + STOP; seg(s - 0.2, s + 0.2, e.way ? 0 : (come * e.half) / 2, e.way ? e.half * 2 - 0.8 : e.half - 0.6, '#f2f4f7'); }
        if (e.sig[k] < 0) continue;
        const p = spot(k ? e.len - c1 + 0.2 : c0 - 0.2);
        const [fx, fz] = [p.dx * come, p.dz * come];
        const [rx, rz] = [-fz, fx];
        const o = e.half + 0.75;
        const pole = [p.x + rx * o, p.z + rz * o];
        const arm = Math.min(e.half * (e.way ? 1 : 0.6), 5.5);
        const z = spot(near + 1.6);
        signals.push({ sig: e.sig[k], x: pole[0], z: pole[1], fx, fz, rx, rz, arm, car: k === 1 || !e.way, walk: [-1, 1].map((w) => ({ x: z.x + rx * w * (e.half + 0.75), z: z.z + rz * w * (e.half + 0.75), hx: -rx * w, hz: -rz * w })) });
      }
      if (n % 12 === 11) yield;
    }
    for (const s of signals) tileAt(s.x, s.z).homes.push([{ signal: s }]);
    for (const [a, b] of rises) tileAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2).rises.push([a, b]);
    for (const l of lamps) tileAt(l.x, l.z).homes.push([{ lamp: l }]);
    q.buildings.forEach((b, k) => {
      let [x, z] = [0, 0];
      for (const p of b.pts) { x += p[0]; z += p[1]; }
      tileAt(x / b.pts.length, z / b.pts.length).homes.push([b, k]);
    });
    for (const f of q.fences) tileAt(...f.pts[0]).homes.push([{ fence: f.pts, deck: f.deck }]);
    for (const t of q.trees) tileAt(t[0], t[1]).trees.push(t);
    yield;
    packs.set(q, { tiles, signals, marks: landmarks(q) });
  }

  // ---------- 땅: 칸의 높이 삼각형에 맞춰 잘라 붙인다 ----------
  function* drape(sheet, tile) {
    const [x0, z0] = [tile.x, tile.z];
    const base = C('#bdb4aa');
    // 칸 가장자리의 점은 옆 섹터로 넘어가지 않게 안쪽에서 잰다
    const on = (p, lift, deck) => [p[0], height(Math.min(p[0], x0 + span - 1e-4), Math.min(p[1], z0 + span - 1e-4), deck) + lift, p[1]];
    const fan = (poly, k, lift, deck) => { for (let i = 2; i < poly.length; i++) { const t = [poly[0], poly[i - 1], poly[i]]; const up = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]) < 0; sheet.tri(on(t[0], lift, deck), on(t[up ? 1 : 2], lift, deck), on(t[up ? 2 : 1], lift, deck), k); } };
    for (let i = 0; i < TILE; i++) for (let j = 0; j < TILE; j++) {
      const [a, b] = [x0 + i * cell, z0 + j * cell];
      fan([[a, b], [a + cell, b], [a + cell, b + cell]], base, 0);
      fan([[a, b], [a + cell, b + cell], [a, b + cell]], base, 0);
    }
    let n = 0;
    for (const [poly, k, lift, a, b, c, d, deck] of tile.flats) {
      if (++n % 60 === 0) yield;
      for (let i = Math.max(0, Math.floor((a - x0) / cell)); i <= Math.min(TILE - 1, Math.floor((c - x0) / cell)); i++) {
        const L = x0 + i * cell;
        const col = clip(clip(poly, -1, 0, -L), 1, 0, L + cell);
        if (col.length < 3) continue;
        for (let j = Math.max(0, Math.floor((b - z0) / cell)); j <= Math.min(TILE - 1, Math.floor((d - z0) / cell)); j++) {
          const T = z0 + j * cell;
          const sq = clip(clip(col, 0, -1, -T), 0, 1, T + cell);
          if (sq.length < 3) continue;
          for (const s of [1, -1]) { const half = clip(sq, -s, s, s * (T - L)); if (half.length > 2) fan(half, k, lift, deck); }
        }
      }
    }
  }

  // ---------- 건물 ----------
  // 한강 편의점: 유리벽과 줄무늬 처마, 밤에는 환하다
  const store = (out, pts, y0, y1) => {
    const stripes = ['#ffffff', '#1f9d6b', '#0b5fb0'].map(C);
    pts.forEach((a, i) => {
      const c = pts[(i + 1) % pts.length];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const [ox, oz] = [(c[1] - a[1]) / len, -(c[0] - a[0]) / len];
      const at = (t, y, o) => [a[0] + (c[0] - a[0]) * t + ox * o, y, a[1] + (c[1] - a[1]) * t + oz * o];
      out.solid.quad(at(0, y0, 0), at(1, y0, 0), at(1, y1, 0), at(0, y1, 0), C('#eef0ec'));
      const n = Math.round(len / 4);
      const g = Math.min(height(...a), height(...c)) + 0.1;
      for (let k = 0; k < n; k++) out.signs.quad(at((k + 0.96) / n, g, 0.08), at((k + 0.04) / n, g, 0.08), at((k + 0.04) / n, g + 2.5, 0.08), at((k + 0.96) / n, g + 2.5, 0.08), C('#ffffff'), frontUV(0));
      stripes.forEach((k, j) => out.solid.quad(at(-0.02, g + 2.65 + j * 0.28, 0.35), at(1.02, g + 2.65 + j * 0.28, 0.35), at(1.02, g + 2.93 + j * 0.28, 0.35), at(-0.02, g + 2.93 + j * 0.28, 0.35), k));
      out.solid.quad(at(-0.02, g + 3.49, 0.35), at(1.02, g + 3.49, 0.35), at(1, y1, 0), at(0, y1, 0), C('#dfe3e6'));
      out.glow.quad(at(0, g + 3.5, 0.36), at(1, g + 3.5, 0.36), at(1, g + 3.62, 0.36), at(0, g + 3.62, 0.36), C('#7dffcf'));
      pool(out, at(0.5, 0, 2.2), 5, C('#6b6248'));
    });
    out.solid.quad(...pts.map(([x, z]) => [x, y1, z]), C('#c9ced2'));
  };
  // 밤에 켜지는 것: 더하기로 섞는 재질이라 색이 곧 밝기다. 바닥의 빛 웅덩이는 가장자리로 갈수록 검어져 사라진다
  const BLACK = C('#000000');
  const pool = (out, p, r, k, deck = true) => {
    const at = (i) => { const [x, z] = [p[0] + Math.cos((i * Math.PI) / 4) * r, p[2] + Math.sin((i * Math.PI) / 4) * r]; return [x, height(x, z, deck) + 0.3, z]; };
    const mid = [p[0], height(p[0], p[2], deck) + 0.3, p[2]];
    for (let i = 0; i < 8; i++) out.glow.tri(mid, at(i + 1), at(i), [k, BLACK, BLACK]);
  };
  const WARM = C('#ffd9a0');
  const lamp = (out, l) => {
    const y = level(l.x, l.z) + 0.1;
    box(out.solid, [l.x, l.z], 0.07, y, l.h, C('#596273'));
    const tip = [l.x + l.ox * l.reach, l.z + l.oz * l.reach];
    if (l.reach > 0.5) bar(out.solid, [l.x, l.z], tip, 0.05, y + l.h - 0.1, y + l.h, C('#596273'));
    box(out.solid, tip, 0.16, y + l.h - 0.2, 0.12, C('#e9e3d4'));
    box(out.glow, tip, 0.2, y + l.h - 0.3, 0.12, WARM);
    pool(out, [tip[0], 0, tip[1]], l.h * 1.25, C(l.h > 5 ? '#5a4a30' : '#64553a'));
  };
  const home = (out, b, k) => {
    const r = rng(k * 31 + 7);
    const { pts, h, type } = b;
    const ys = pts.map(([x, z]) => height(x, z));
    const y0 = Math.min(...ys) - 0.4;
    const y1 = Math.max(...ys) + h;
    if (type === 2) { hanok(out, pts, y0, y1); return; }
    if (type === 3) { store(out, pts, y0, y1); return; }
    const office = h > 26 || (h > 16 && r() < 0.5);
    const list = office ? OFFICE : WALLS;
    const tint = list[Math.floor(r() * list.length)];
    const wall = out.walls[office ? 1 : 0];
    const wide = office ? [3.5, 5, 7][Math.floor(r() * 3)] : PITCH; // 건물마다 창 너비를 달리한다
    const rise = Math.max(1, Math.round((y1 - y0) / PITCH)) / WINDOW;
    const [ju, jv] = [Math.floor(r() * 8) / 8, Math.floor(r() * 8) / 8];
    const shops = type === 1 || r() < 0.3; // 큰길가는 모두, 골목은 일부만 가게를 낸다
    for (let i = 0; i < pts.length; i++) { // 점은 위에서 볼 때 시계 방향이다
      const [a, c] = [pts[i], pts[(i + 1) % pts.length]];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const n = Math.max(len > 2 ? 1 : 0, Math.round(len / wide)) / WINDOW;
      wall.quad([c[0], y0, c[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [c[0], y1, c[1]], tint, n ? [ju, jv, ju + n, jv + rise] : [0.01, 0.005, 0.011, 0.006]);
      if (!shops || len < 5) continue;
      const [dx, dz] = [(c[0] - a[0]) / len, (c[1] - a[1]) / len];
      const [ox, oz] = [dz, -dx]; // 바깥쪽
      const mid = [(a[0] + c[0]) / 2 + ox * 5, (a[1] + c[1]) / 2 + oz * 5];
      const way = city.road(...mid, 9, (o) => o.kind < 5);
      if (!way || way.d > 8 || (way.x - mid[0]) * ox + (way.z - mid[1]) * oz < -4) continue;
      const count = Math.max(1, Math.floor(len / 8));
      const w = Math.min(7, len / count - 0.8);
      for (let q = 0; q < count; q++) {
        const u = (len * (q + 0.5)) / count;
        const at = (side, y, o) => [a[0] + dx * (u + side * w * 0.5) + ox * o, y, a[1] + dz * (u + side * w * 0.5) + oz * o];
        const g = height(a[0] + dx * u + ox, a[1] + dz * u + oz) + 0.1;
        const shop = Math.floor(r() * SHOPS.length);
        const white = C('#ffffff');
        out.signs.quad(at(1, g, 0.09), at(-1, g, 0.09), at(-1, g + 2.8, 0.09), at(1, g + 2.8, 0.09), white, frontUV(frontOf(SHOPS[shop])));
        if (office && r() < 0.6) continue;
        const [s0, s1] = [g + 2.9, g + 2.9 + Math.min(1.3, w / 4.4)];
        out.signs.quad(at(1, s0, 0.3), at(-1, s0, 0.3), at(-1, s1, 0.3), at(1, s1, 0.3), white, shopUV(shop));
        for (const s of [1, -1]) out.solid.quad(at(s, s0, 0.3), at(s, s0, 0), at(s, s1, 0), at(s, s1, 0.3), C('#3b3f4b'));
        out.solid.quad(at(1, s1, 0.3), at(-1, s1, 0.3), at(-1, s1, 0), at(1, s1, 0), C('#3b3f4b'));
      }
    }
    const top = office ? ROOFS[2 + Math.floor(r() * 2)] : ROOFS[Math.floor(r() * ROOFS.length)];
    const shape = pts.map(([x, z]) => new THREE.Vector2(x, z));
    for (const t of THREE.ShapeUtils.triangulateShape(shape, [])) out.solid.tri(...[t[0], t[1], t[2]].map((i) => [pts[i][0], y1, pts[i][1]]), top);
    if (r() < 0.45) { // 옥탑방이나 물탱크
      const c = [0, 1].map((n) => pts.reduce((s, p) => s + p[n], 0) / pts.length);
      const w = Math.min(2.2, Math.min(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))) * 0.45);
      if (w > 0.8) box(out.solid, c, w, y1, r() < 0.3 ? 1.8 : 2.8, r() < 0.3 ? C('#4f86c6') : tint);
      if (w > 1.2) rooftop(out.solid, c, w, y1, r);
    }
  };
  const box = (sheet, [x, z], w, y, h, k) => {
    const p = [[x - w, z - w], [x + w, z - w], [x + w, z + w], [x - w, z + w]];
    p.forEach((a, i) => { const b = p[(i + 1) % 4]; sheet.quad([b[0], y, b[1]], [a[0], y, a[1]], [a[0], y + h, a[1]], [b[0], y + h, b[1]], k); });
    sheet.quad(...p.map(([a, b]) => [a, y + h, b]).reverse(), k);
  };

  // 옥상 살림: 다리 달린 물탱크, 줄지은 실외기, 안테나를 건물마다 다르게 만든다
  function rooftop(sheet, [x, z], w, y, r) {
    const at = (a, d) => [x + Math.cos(a) * d, z + Math.sin(a) * d];
    const turn = r() * Math.PI * 2;
    if (r() < 0.6) {
      const [cx, cz] = at(turn, w + 1.1);
      const [rad, tall, k] = [0.7 + r() * 0.35, 1.2 + r() * 0.7, C(['#e2b13c', '#4f86c6', '#c9ced4'][Math.floor(r() * 3)])];
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(sheet, [cx + i * rad * 0.55, cz + j * rad * 0.55], 0.05, y, 0.6, POLE);
      const ring = (i, q, h) => [cx + Math.cos((i * Math.PI) / 5) * q, y + h, cz + Math.sin((i * Math.PI) / 5) * q];
      for (let i = 0; i < 10; i++) {
        sheet.quad(ring(i + 1, rad, 0.6), ring(i, rad, 0.6), ring(i, rad, 0.6 + tall), ring(i + 1, rad, 0.6 + tall), k);
        sheet.tri(ring(i + 1, rad, 0.6 + tall), ring(i, rad, 0.6 + tall), [cx, y + 0.95 + tall, cz], k);
      }
    }
    for (let i = Math.floor(r() * 4); i > 0; i--) {
      const p = at(turn + 2, w + 0.7);
      p[0] += Math.sin(turn) * i * 1.05; p[1] -= Math.cos(turn) * i * 1.05;
      box(sheet, p, 0.38, y, 0.85, C('#dfe2e4')); box(sheet, p, 0.24, y + 0.85, 0.05, C('#5b616b'));
    }
    if (r() < 0.5) { const p = at(turn + 4, w * 0.6); box(sheet, p, 0.03, y + 1.8, 3.4, POLE); for (const h of [4.2, 4.6, 5]) box(sheet, p, 0.32, y + h, 0.03, POLE); }
  }

  const [TILE_DARK, TILE_EDGE, WOOD, PLASTER, STONE] = ['#4b525e', '#6a7280', '#8e3b2c', '#f2ead9', '#b9b2a6'].map(C);
  // 기와지붕: 네모난 집은 팔작지붕, 나머지는 처마를 두른 평평한 지붕
  function hanok(out, pts, y0, y1, big = 1) {
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      const g = Math.min(y0 + 1.1, y1);
      out.solid.quad([b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], g, a[1]], [b[0], g, b[1]], STONE);
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.4));
      for (let q = 0; q < n; q++) for (const [f, t, k] of [[0, 0.12, WOOD], [0.12, 1, q % 2 ? PLASTER : C('#d9c39c')]]) {
        const at = (v) => [a[0] + ((b[0] - a[0]) * (q + v)) / n, a[1] + ((b[1] - a[1]) * (q + v)) / n];
        const [p, s] = [at(f), at(t)];
        out.solid.quad([s[0], g, s[1]], [p[0], g, p[1]], [p[0], y1, p[1]], [s[0], y1, s[1]], k);
      }
    });
    roof(out.solid, pts, y1, 0.9 * big);
  }
  function roof(sheet, pts, y, over) {
    const c = [0, 1].map((n) => pts.reduce((s, p) => s + p[n], 0) / pts.length);
    if (pts.length === 4) {
      let p = pts;
      const L = (i) => Math.hypot(p[(i + 1) % 4][0] - p[i][0], p[(i + 1) % 4][1] - p[i][1]);
      if (L(0) < L(1)) p = [p[1], p[2], p[3], p[0]];
      const [long, wide] = [L(0), L(1)];
      const [ux, uz] = [(p[1][0] - p[0][0]) / long, (p[1][1] - p[0][1]) / long];
      const [vx, vz] = [(p[2][0] - p[1][0]) / wide, (p[2][1] - p[1][1]) / wide];
      const at = (u, v, h) => [c[0] + ux * u + vx * v, y + h, c[1] + uz * u + vz * v];
      const [l, w, rise] = [long / 2 + over, wide / 2 + over, Math.min(4.5, wide * 0.36 + 0.5)];
      const ridge = Math.max(l * 0.3, l - w * 0.75);
      for (const s of [1, -1]) {
        // 처마 끝이 살짝 들리도록 두 단으로 꺾는다
        const m = [[-l, w, 0.35], [0, w, -0.1], [l, w, 0.35]].map(([u, v, h]) => at(u * s, v * s, h));
        const k = [[-ridge - w * 0.2, w * 0.45, rise * 0.45], [ridge + w * 0.2, w * 0.45, rise * 0.45]].map(([u, v, h]) => at(u * s, v * s, h));
        const top = [at(-ridge * s, 0, rise), at(ridge * s, 0, rise)];
        sheet.tri(m[0], m[1], k[0], TILE_DARK); sheet.tri(m[1], k[1], k[0], TILE_DARK); sheet.tri(m[1], m[2], k[1], TILE_DARK);
        sheet.quad(k[0], k[1], top[1], top[0], TILE_DARK);
        const e = at(l * s, -w * s, 0.35);
        const f = at((ridge + w * 0.2) * s, -w * 0.45 * s, rise * 0.45);
        sheet.quad(m[2], e, f, k[1], TILE_EDGE);
        sheet.tri(k[1], f, top[1], C('#c9b79a'));
        const lip = (a, b) => sheet.quad(a, b, [b[0], b[1] - 0.28, b[2]], [a[0], a[1] - 0.28, a[2]], WOOD);
        lip(m[0], m[1]); lip(m[1], m[2]); lip(m[2], e);
      }
      const r = at(0, 0, rise);
      for (const s of [1, -1]) sheet.quad(at(-ridge, 0.2 * s, rise - 0.1), at(ridge, 0.2 * s, rise - 0.1), at(ridge, 0.2 * s, rise + 0.3), at(-ridge, 0.2 * s, rise + 0.3), TILE_EDGE);
      return r;
    }
    const out = pts.map((p, i) => { // 바깥으로 넓힌 처마
      const [a, b] = [pts[(i + pts.length - 1) % pts.length], pts[(i + 1) % pts.length]];
      const n = [[a, p], [p, b]].map(([s, t]) => { const l = Math.hypot(t[0] - s[0], t[1] - s[1]) || 1; return [(t[1] - s[1]) / l, -(t[0] - s[0]) / l]; });
      return [p[0] + (n[0][0] + n[1][0]) * over * 0.6, p[1] + (n[0][1] + n[1][1]) * over * 0.6];
    });
    pts.forEach((p, i) => { const j = (i + 1) % pts.length; sheet.quad([out[j][0], y - 0.1, out[j][1]], [out[i][0], y - 0.1, out[i][1]], [p[0], y + 0.9, p[1]], [pts[j][0], y + 0.9, pts[j][1]], TILE_DARK); });
    for (const t of THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), [])) sheet.tri(...t.map((i) => [pts[i][0], y + 0.9, pts[i][1]]), TILE_EDGE);
    return null;
  }

  // ---------- 나무 ----------
  const grove = (tile, group) => {
    const r = rng(tile.seed);
    plantTrees(tile.trees.map(([x, z, big]) => {
      const tall = 6.2 + r() * 3;
      const wide = tall * (0.9 + r() * 0.3);
      return { kind: big && r() < 0.3 ? 'pine' : 'oak', color: LEAF[Math.floor(r() ** (big ? 0.8 : 1.6) * LEAF.length)], m: mat(x, height(x, z), z, r() * 6, wide, tall, wide) };
    }), group);
  };

  // 신호등 기둥. 켜진 불은 따로 그린다.
  const POLE = C('#4a515e');
  const bar = (sheet, a, b, w, y0, y1, k) => { // a에서 b로 뻗은 네모 막대
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, nz] = [(-(b[1] - a[1]) / l) * w, ((b[0] - a[0]) / l) * w];
    const p = [[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]];
    p.forEach((c, i) => { const d = p[(i + 1) % 4]; sheet.quad([c[0], y0, c[1]], [d[0], y0, d[1]], [d[0], y1, d[1]], [c[0], y1, c[1]], k); });
    sheet.quad(...p.map(([x, z]) => [x, y1, z]), k); sheet.quad(...p.map(([x, z]) => [x, y0, z]), k);
  };
  const signal = (out, s) => {
    if (s.car) {
      s.y = level(s.x, s.z) + 0.1;
      box(out.solid, [s.x, s.z], 0.11, s.y, 5.9, POLE);
      const tip = [s.x - s.rx * s.arm, s.z - s.rz * s.arm];
      bar(out.solid, [s.x, s.z], tip, 0.07, s.y + 5.6, s.y + 5.75, POLE);
      s.head = [tip[0] + s.rx * 0.8, tip[1] + s.rz * 0.8]; // 가로로 빨강, 노랑, 초록
      bar(out.solid, [s.head[0] - s.rx * 0.95, s.head[1] - s.rz * 0.95], [s.head[0] + s.rx * 0.95, s.head[1] + s.rz * 0.95], 0.16, s.y + 5.35, s.y + 6, C('#20242e'));
    }
    for (const w of s.walk) { w.y = level(w.x, w.z) + 0.1; box(out.solid, [w.x, w.z], 0.06, w.y, 2.3, POLE); box(out.solid, [w.x, w.z], 0.17, w.y + 2.3, 0.75, C('#20242e')); }
    s.built = true;
  };
  function* build(tile) {
    const g = new THREE.Group();
    const land = new Sheet();
    yield* drape(land, tile);
    yield;
    const out = { walls: [new Sheet(true), new Sheet(true)], signs: new Sheet(true), solid: new Sheet(), glow: new Sheet() };
    let n = 0;
    for (const [p, q] of tile.rises) { // 땅의 굴곡을 따라가게 6m마다 끊는다
      if (++n % 80 === 0) yield;
      const cuts = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6);
      const at = (t) => { const [x, z] = [p[0] + ((q[0] - p[0]) * t) / cuts, p[1] + ((q[1] - p[1]) * t) / cuts]; return [x, height(x, z, true), z]; };
      for (let t = 0; t < cuts; t++) {
        const [a, c] = [at(t), at(t + 1)];
        out.solid.quad([a[0], a[1], a[2]], [c[0], c[1], c[2]], [c[0], c[1] + LIFT.step + 0.006, c[2]], [a[0], a[1] + LIFT.step + 0.006, a[2]], C('#6d6e78'));
      }
    }
    for (const [b, k] of tile.homes) {
      if (++n % 6 === 0) yield;
      if (b.lamp) { lamp(out, b.lamp); continue; }
      if (b.signal) { signal(out, b.signal); continue; }
      if (!b.fence) { home(out, b, k); continue; }
      const low = b.deck ? -1.6 : 0; // 다리는 옆에서 상판 두께가 보인다
      for (let i = 1; i < b.fence.length; i++) { // 물가와 다리 난간. 10m마다 끊어 땅의 굴곡을 따라간다
        const [p, q] = [b.fence[i - 1], b.fence[i]];
        const cuts = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 10);
        const at = (t) => [p[0] + ((q[0] - p[0]) * t) / cuts, p[1] + ((q[1] - p[1]) * t) / cuts];
        for (let t = 0; t < cuts; t++) {
          const [a, c] = [at(t), at(t + 1)];
          const [ya, yc] = [height(...a, !!b.deck), height(...c, !!b.deck)];
          const wall = (y0, y1, k) => out.solid.quad([a[0], ya + y0, a[1]], [c[0], yc + y0, c[1]], [c[0], yc + y1, c[1]], [a[0], ya + y1, a[1]], k);
          wall(low, 0.5, C('#cfc8bd'));
          wall(0.85, 1, C('#5d7f8f'));
          if (b.deck) { // 밤의 다리: 난간 아래로 색이 흐르는 띠와 물에 비친 빛
            const hue = C(`hsl(${Math.round((a[0] + a[1]) / 5 / 24) * 24 % 360}, 90%, 62%)`);
            out.glow.quad([a[0], ya - 1.7, a[1]], [c[0], yc - 1.7, c[1]], [c[0], yc - 0.9, c[1]], [a[0], ya - 0.9, a[1]], hue);
            out.glow.quad([a[0], ya + 1, a[1]], [c[0], yc + 1, c[1]], [c[0], yc + 1.08, c[1]], [a[0], ya + 1.08, a[1]], WARM);
            const len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
            const [ox, oz] = [(c[1] - a[1]) / len, -(c[0] - a[0]) / len];
            for (const s of [-1, 1]) { // 물 위에서만 비친다
              const far = [a, c].map(([x, z]) => [x + ox * s * 13, z + oz * s * 13]);
              if (level(...far[0]) - height(...far[0]) < 1.5) continue;
              const [p, q2] = [a, c].map(([x, z]) => [x, height(x, z) + 0.12, z]);
              const [u, v] = far.map(([x, z]) => [x, height(x, z) + 0.12, z]);
              const dim = hue.clone().multiplyScalar(0.4);
              out.glow.tri(p, q2, v, [dim, dim, BLACK]); out.glow.tri(p, v, u, [dim, BLACK, BLACK]);
            }
          }
        }
      }
    }
    yield;
    const put = (m, close) => { if (m) { m.userData.close = close; m.userData.cast = m.castShadow; g.add(m); } };
    put(land.mesh(flatMaterial));
    yield;
    put(out.walls[0].mesh(paint[0], true)); put(out.walls[1].mesh(paint[1], true));
    yield;
    put(out.signs.mesh(signMat), true); put(out.solid.mesh(solid, true)); put(out.glow.mesh(glow));
    yield;
    grove(tile, g);
    for (const m of g.children) m.userData.cast ??= m.castShadow;
    if (tile.dead) return;
    tile.mesh = g;
    tile.busy = false;
    root.add(g);
  }

  // ---------- 상징물 ----------
  function landmarks(q) {
  const group = new THREE.Group();
  const marks = new Sheet();
  for (const g of q.gates) {
    const y = height(g.x, g.z);
    const at = (u, v) => [g.x + Math.cos(g.a) * u - Math.sin(g.a) * v, g.z + Math.sin(g.a) * u + Math.cos(g.a) * v];
    const wall = (u0, u1, v0, v1, h0, h1, k, lean = 0) => {
      const p = [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)];
      const q = [at(u0 + lean, v0 + lean), at(u1 - lean, v0 + lean), at(u1 - lean, v1 - lean), at(u0 + lean, v1 - lean)];
      p.forEach((a, i) => { const j = (i + 1) % 4; marks.quad([p[j][0], y + h0, p[j][1]], [a[0], y + h0, a[1]], [q[i][0], y + h1, q[i][1]], [q[j][0], y + h1, q[j][1]], k); });
      marks.quad(...q.map((a) => [a[0], y + h1, a[1]]), k);
    };
    const [w, d] = [g.w / 2, g.d / 2];
    for (const s of [-1, 1]) wall(...(s < 0 ? [-w, -2.6] : [2.6, w]), -d, d, -0.5, 6.2, C('#c9c0b0'));
    wall(-w, w, -d, d, 4.6, 6.4, C('#d5ccbc'));
    for (const v of [-d - 0.03, d + 0.03]) for (let i = 0; i < 8; i++) { // 홍예 둘레를 어둡게 두른다
      const [a, b] = [i, i + 1].map((n) => (n * Math.PI) / 8);
      const p = [[Math.cos(a) * 2.6, 3 + Math.sin(a) * 1.9], [Math.cos(b) * 2.6, 3 + Math.sin(b) * 1.9], [Math.cos(b) * 3.2, 3 + Math.sin(b) * 2.5], [Math.cos(a) * 3.2, 3 + Math.sin(a) * 2.5]].map(([u, h]) => { const q = at(u, v); return [q[0], y + h, q[1]]; });
      marks.quad(...p, C('#8d8578'));
    }
    const [lw, ld] = [w * 0.74, Math.min(d * 0.8, 5.2)];
    const ring = (u, v) => [at(-u, -v), at(u, -v), at(u, v), at(-u, v)];
    wall(-lw, lw, -ld, ld, 6.4, 9.6, C('#a8402f'));
    for (let i = 0; i <= 8; i++) wall(-lw + (lw * 2 * i) / 8 - 0.2, -lw + (lw * 2 * i) / 8 + 0.2, -ld - 0.1, ld + 0.1, 6.4, 9.3, C('#7c2a20'));
    wall(-lw - 0.4, lw + 0.4, -ld - 0.4, ld + 0.4, 9.2, 9.8, C('#2f8f7d'));
    roof(marks, ring(lw, ld), y + 9.8, 1.7);
    wall(-lw * 0.8, lw * 0.8, -ld * 0.72, ld * 0.72, 11, 13.6, C('#a8402f'));
    wall(-lw * 0.8 - 0.3, lw * 0.8 + 0.3, -ld * 0.72 - 0.3, ld * 0.72 + 0.3, 13, 13.6, C('#2f8f7d'));
    roof(marks, ring(lw * 0.8, ld * 0.72), y + 13.6, 1.8);
  }
  // 광화문광장의 두 동상
  const bronze = new Builder();
  const statue = (x, z, sit) => {
    const y = height(x, z);
    bronze.at(mat(x, y, z, Math.PI));
    bronze.box(0, 0, 0, 5, sit ? 3 : 1.4, 5, '#b9b2a6', 0.92, 0.92);
    if (!sit) bronze.box(0, 1.4, 0, 2.6, 7.6, 2.6, '#c9c2b5', 0.9, 0.9);
    const h = sit ? 3 : 9;
    const k = sit ? '#b5893c' : '#4f5f55';
    if (sit) bronze.box(0, h, 0.7, 2.8, 4.4, 0.7, k).box(0, h, -0.4, 2.6, 1.7, 2.6, k).box(0, h + 1.6, 0.1, 1.9, 2, 1.3, k, 0.8, 0.8);
    else bronze.box(0, h, 0, 1.7, 2.4, 1.2, k, 0.75, 0.8).box(0, h + 2.4, 0, 1.9, 1.9, 1.1, k, 0.85, 0.85).box(1.25, h + 0.1, -0.3, 0.16, 3.4, 0.16, k);
    bronze.box(0, h + (sit ? 3.6 : 4.3), 0, 0.85, 0.95, 0.85, k, 0.85, 0.85).box(0, h + (sit ? 4.5 : 5.2), 0, 1.15, 0.5, 1.15, k, 0.3, 0.3);
  };
  const mine = ([x, z]) => x >= q.x && x < q.x + city.side && z >= q.z && z < q.z + city.side;
  if (mine([-1168, -548])) statue(-1168, -548, false);
  if (mine([-1172, -760])) statue(-1172, -760, true);
  for (const m of [marks.mesh(solid, true), bronze.pos.length && new THREE.Mesh(bronze.build(), flatMaterial)]) if (m) { m.castShadow = true; group.add(m); }
  root.add(group);
  return group;
  }

  // 남산과 서울타워는 어디서나 보인다. 안개를 받지 않고 멀수록 하늘빛에 섞인다.
  const TOWER = [-160, 1531];
  const LOTTE = [9936, 5815];
  const hill = new Sheet();
  const [wx, wz] = [city.index.nsx * SIDE + 1, city.index.nsz * SIDE + 1];
  for (let i = 0; i < wx - 1; i++) for (let j = 0; j < wz - 1; j++) {
    const p = [[i, j], [i, j + 1], [i + 1, j + 1], [i + 1, j]].map(([a, b]) => [city.box[0] + a * span, city.index.far[b * wx + a] - 8, city.box[1] + b * span]);
    if (Math.max(...p.map((q) => q[1])) > 50) hill.quad(...p, C('#ffffff'));
  }
  const hillMat = new THREE.MeshLambertMaterial({ color: '#93a08f', fog: false });
  root.add(hill.mesh(hillMat));
  const tower = new Builder();
  tower.at(mat(TOWER[0], 226, TOWER[1]));
  const ring = (y, r0, r1, h, k) => tower.add(new THREE.CylinderGeometry(r1, r0, h, 20).translate(0, y + h / 2, 0), k);
  ring(0, 17, 17, 6, '#d8dde2'); ring(6, 13, 13, 5, '#7f9bb0'); ring(0, 5.2, 4, 84, '#eceff2');
  ring(80, 4.5, 11, 6, '#dfe5ea'); ring(86, 11.5, 11.5, 5, '#5d7f9b'); ring(91, 11.5, 10.5, 3, '#eceff2'); ring(94, 9.6, 9.6, 6, '#6a8ba6'); ring(100, 10, 6, 4, '#dfe5ea'); ring(104, 3.2, 2.6, 12, '#eceff2');
  for (let i = 0; i < 6; i++) ring(116 + i * 8, 1.9 - i * 0.25, 1.8 - i * 0.25, 8, i % 2 ? '#f4f5f7' : '#d8402f');
  // 잠실 롯데월드타워: 위로 갈수록 좁아지고 꼭대기가 둘로 갈라진다
  tower.at(mat(LOTTE[0], 8, LOTTE[1], 0.3));
  for (let i = 0; i < 10; i++) { const w = (k) => 34 * (1 - (k / 10) ** 1.7 * 0.62); const g = new THREE.CylinderGeometry(w(i + 1), w(i), 49, 12).translate(0, i * 50 + 24.5, 0); tower.add(g, i % 2 ? '#a9c3d6' : '#b9d0e0'); tower.add(new THREE.CylinderGeometry(w(i + 1) - 0.5, w(i + 1) - 0.5, 1, 12).translate(0, i * 50 + 49.5, 0), '#e6edf2'); }
  for (const s of [-1, 1]) tower.box(s * 7, 500, 0, 5, 52, 20, '#cfdde8', 0.5, 0.6);
  const towerMat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false });
  const spire = new THREE.Mesh(tower.build(), towerMat);
  spire.castShadow = true;
  root.add(spire);

  // ---------- 가까운 칸 고르기 ----------
  const pose = { x: 0, z: 0, h: 0, s: 0, camH: 0, step: 0 };
  const free = (t) => { t.dead = true; if (!t.mesh) return; root.remove(t.mesh); t.mesh.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else o.geometry?.dispose(); }); t.mesh = null; };
  const every = () => [...packs.values()].flatMap((p) => p.tiles);
  city.listeners.push({
    add: pack,
    drop(q) {
      const p = packs.get(q);
      if (!p) return;
      p.tiles.forEach(free);
      p.marks.traverse((o) => o.geometry?.dispose());
      root.remove(p.marks);
      packs.delete(q);
    },
  });
  let order = 0;
  function pick() { // 가까운 칸부터 하나씩 만들 일에 넣는다
    let next = null;
    for (const { tiles, marks } of packs.values()) {
      for (const t of tiles) {
        t.far = Math.hypot(Math.max(t.x - pose.x, 0, pose.x - t.x - span), Math.max(t.z - pose.z, 0, pose.z - t.z - span));
        if (t.mesh) {
          if (t.far > view + 260) { free(t); t.dead = false; continue; }
          t.mesh.visible = t.far < view;
          for (const m of t.mesh.children) { m.visible = !m.userData.close || t.far < CLOSE; m.castShadow = m.userData.cast && t.far < 130; }
          showTrees(t.mesh, t.far);
        } else if (!t.busy && t.far < view && (!next || t.far < next.far)) next = t;
      }
      marks.visible = true;
    }
    if (next) { next.busy = true; next.dead = false; city.jobs.push(build(next)); }
    return next;
  }

  // 켜진 신호등 불빛: 가까운 것만 모아 한 번에 그린다
  const LAMP = { red: C('#ff3322'), yellow: C('#ffc21a'), green: C('#2be08a') };
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.21, 10, 8), new THREE.MeshBasicMaterial(), 400);
  lamps.frustumCulled = false;
  lamps.setColorAt(0, LAMP.red);
  root.add(lamps);
  const spotM = new THREE.Matrix4();
  function shine(time) {
    let n = 0;
    const put = (x, y, z, k, color) => { if (n < 400) { lamps.setMatrixAt(n, spotM.makeScale(k, k, k).setPosition(x, y, z)); lamps.setColorAt(n++, LAMP[color]); } };
    for (const { signals } of packs.values()) for (const s of signals) {
      const far = Math.abs(s.x - pose.x) + Math.abs(s.z - pose.z);
      if (!s.built || far > 330) continue;
      const { color } = light(s.sig, time);
      if (s.car) { const o = { red: -0.6, yellow: 0, green: 0.6 }[color]; put(s.head[0] + s.rx * o - s.fx * 0.14, s.y + 5.68, s.head[1] + s.rz * o - s.fz * 0.14, 1 + far / 300, color); }
      if (far > 110) continue;
      const go = walkLight(s.sig, time);
      const late = light(s.sig, time);
      const blink = late.color === 'red' && late.since >= 7 && late.since < 14; // 건너던 사람은 마저 건너라는 깜빡임
      if (!blink || time % 0.8 < 0.45) for (const w of s.walk) put(w.x + w.hx * 0.14, w.y + (go || blink ? 2.5 : 2.85), w.z + w.hz * 0.14, 0.72, go || blink ? 'green' : 'red');
    }
    lamps.count = n;
    lamps.instanceMatrix.needsUpdate = true;
    lamps.instanceColor.needsUpdate = true;
  }

  // 다른 코스와 같은 길 좌표: s는 자전거 앞뒤, x는 좌우. 자전거가 보는 방향을 따라 돈다.
  const spot = (s, off, h) => [pose.x + Math.sin(h) * (s - pose.s) + Math.cos(h) * off, pose.z - Math.cos(h) * (s - pose.s) + Math.sin(h) * off];
  const lifted = ([x, z], up) => [x, level(x, z) + ROAD_Y + up, z];
  const eased = ([x, z], up) => [x, height(x, z, true) + pose.step + ROAD_Y + up, z]; // 카메라: 턱마다 덜컥거리지 않게 천천히 오르내린다
  const path = {
    sample: () => ({ x: pose.x, y: level(pose.x, pose.z), z: pose.z, h: pose.h, curv: 0, slope: 0 }),
    point: (s, off = 0, up = 0) => lifted(spot(s, off, pose.h), up),
    cam: (s, off = 0, up = 0) => eased(spot(s, off, pose.camH), up),
    view: (s, off = 0, up = 0) => eased(spot(s, off, pose.h), up),
    // 카메라와 자전거 사이에 벽이 있으면 벽 앞까지만 물러난다
    // turn: 카메라를 자전거 둘레로 돌린 각도
    back(want, turn = 0) {
      for (let d = 0.8; d < want; d += 0.4) { const [x, z] = spot(pose.s - d, 0, pose.camH - turn); if (city.touch(x, z, 0.35)?.deep > 0) return Math.max(1.2, d - 0.4); }
      return want;
    },
    place(obj, s, off = 0, up = 0, yaw = 0) {
      const [x, z] = spot(s, off, pose.h);
      const h = pose.h - yaw;
      const [dx, dz] = [Math.sin(h), -Math.cos(h)];
      obj.position.set(x, level(x, z) + ROAD_Y + up, z);
      obj.rotation.set(Math.atan((level(x + dx, z + dz) - level(x - dx, z - dz)) / 2), -h, 0, 'YXZ');
    },
    follow(b, dt) {
      if (dt === 0) pose.camH = b.h;
      else pose.camH += Math.atan2(Math.sin(b.h - pose.camH), Math.cos(b.h - pose.camH)) * (1 - Math.exp(-dt * 4.5));
      pose.step += ((b.floor || 0) - pose.step) * (dt === 0 ? 1 : 1 - Math.exp(-dt * 7));
      Object.assign(pose, { x: b.px, z: b.pz, h: b.h, s: b.s });
    },
  };

  const NIGHT = new THREE.Color('#1a2138');
  const [HILL, HAZE, DUSK] = ['#93a08f', '#b7bcc9', '#7d6a94'].map((c) => new THREE.Color(c));
  return {
    root, seed: 'seoul', path, sky, fog, sun, lights: [], city,
    // 출발 전: 보이는 칸을 모두 만든다
    warm() { city.work(); while (pick()) city.work(); },
    // 프레임마다 한 번: 정해진 시간만큼만 만든다
    frame(ms, time) {
      if (order++ % 30 === 0) city.around(pose.x, pose.z);
      if (!city.jobs.length || order % 20 === 0) pick();
      city.work(ms);
      shine(time);
    },
    // 느린 PC에서는 보이는 거리를 줄인다
    nearer() { view = 340; fog.near = 90; fog.far = 325; },
    update(s, loop, dusk = 0, rain = false, job = null, night = 0) {
      const far = Math.min(1, Math.hypot(pose.x - TOWER[0], pose.z - TOWER[1]) / 2600);
      hillMat.color.copy(HILL).lerp(HAZE, 0.35 + far * 0.5).lerp(DUSK, dusk * 0.6).lerp(NIGHT, night * 0.85);
      towerMat.color.set('#ffffff').lerp(HAZE, far * 0.5).lerp(DUSK, dusk * 0.35).lerp(NIGHT, night * 0.45);
      glow.visible = dusk > 0.35;
      glow.opacity = Math.min(1, (dusk - 0.35) * 0.9 + night * 0.4);
      for (const m of paint) m.emissiveIntensity = Math.max(0, dusk - 0.25) * 0.95 + night * 0.25;
      signMat.emissiveIntensity = 0.22 + dusk * 0.95;
    },
    dispose() { every().forEach(free); },
  };
}

// ---------- 작은 지도 ----------
const MAP = 0.4; // 지도 그림에서 1m의 크기(px)
const LABELS = [['서울타워', -160, 1531], ['시청', -1030, -190], ['명동', -430, 150], ['DDP', 1730, -200], ['종묘', 400, -900], ['경복궁', -1140, -1450], ['창덕궁', 80, -1550], ['서울역', -1640, 900], ['북촌', -440, -1500], ['홍대', -5790, 960], ['신촌', -4700, 1050], ['여의도공원', -5870, 4330], ['국회의사당', -6700, 3680], ['63빌딩', -4400, 5020], ['용산역', -2240, 3900], ['이태원', 350, 3400], ['반포한강공원', 500, 6000], ['고속터미널', 1300, 6700], ['강남역', 3330, 7450], ['코엑스', 6070, 5880], ['서울숲', 4170, 2250], ['성수', 5800, 2300], ['건대입구', 7060, 2750], ['잠실', 9700, 5700], ['석촌호수', 9500, 6170]];
// 서울 배달에서 멈춰 설 자리: 바닥 고리와 멀리서도 보이는 빛기둥
export function makeBeacon(scene, reach) {
  const root = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const fade = (g, of) => { const p = g.attributes.position; g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => [1, 1, 1, of(p.getX(i), p.getY(i), p.getZ(i))]).flat(), 4)); return new THREE.Mesh(g, mat); };
  const beam = fade(new THREE.CylinderGeometry(1.3, 1.3, 46, 20, 6, true).translate(0, 23, 0), (x, y) => 0.5 * (1 - y / 46) ** 1.6);
  const ring = fade(new THREE.RingGeometry(reach - 0.9, reach, 48).rotateX(-Math.PI / 2).translate(0, 0.16, 0), () => 0.75);
  root.add(beam, ring);
  root.visible = false;
  scene.add(root);
  return (goal, y, color, t) => {
    root.visible = !!goal;
    if (!goal) return;
    root.position.set(goal[0], y, goal[1]);
    mat.color.set(color);
    beam.scale.x = beam.scale.z = 1 + Math.sin(t * 3) * 0.12;
  };
}

export function makeMinimap(canvas, city) {
  const pieces = new Map();
  const wide = city.side;
  function* add(q) {
    const big = document.createElement('canvas');
    big.width = big.height = wide * MAP;
    const g = big.getContext('2d');
    g.fillStyle = '#26344f'; g.fillRect(0, 0, big.width, big.height);
    g.scale(MAP, MAP); g.translate(-q.x, -q.z);
    const trace = (pts) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); };
    for (const [key, c] of [['green', '#3f6a4c'], ['water', '#4f9fd0']]) { g.fillStyle = c; for (const [ring] of q.data[key]) { trace(unpack(ring)); g.fill(); } }
    yield;
    g.lineCap = g.lineJoin = 'round';
    const list = q.roads.filter((r) => r.kind !== 5).sort((a, b) => b.kind - a.kind);
    for (const [n, r] of list.entries()) { trace(r.pts); g.strokeStyle = r.kind === 6 ? '#5fe0c0' : r.kind < 2 ? '#ffffff' : r.kind === 2 ? '#c9d4e6' : '#74849f'; g.lineWidth = Math.max(r.kind < 3 ? 12 : 6, r.half * 2); g.stroke(); if (n % 80 === 79) yield; }
    pieces.set(q, big);
  }
  city.listeners.push({ add, drop: (q) => pieces.delete(q) });
  const c = canvas.getContext('2d');
  const R = canvas.width / 2;
  const names = [...city.gates.map((o) => [o.name, o.x, o.z]), ...LABELS];
  return (b, route) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, R * 2, R * 2);
    c.save();
    c.beginPath(); c.arc(R, R, R - 3, 0, 7); c.clip();
    c.fillStyle = '#1b2a4a'; c.fillRect(0, 0, R * 2, R * 2);
    const zoom = R / 330;
    c.translate(R, R * 1.25); c.rotate(-b.h); c.scale(zoom, zoom); c.translate(-b.px, -b.pz);
    for (const [q, big] of pieces) if (q.x < b.px + 480 && q.x + wide > b.px - 480 && q.z < b.pz + 480 && q.z + wide > b.pz - 480) c.drawImage(big, q.x, q.z, wide + 1, wide + 1);
    if (route) {
      c.beginPath(); c.moveTo(b.px, b.pz);
      for (const [x, z] of route.pts.slice(route.i, route.i + 80)) c.lineTo(x, z);
      c.lineCap = c.lineJoin = 'round'; c.lineWidth = 13; c.strokeStyle = '#ff8f1c'; c.stroke();
    }
    c.restore();
    c.font = '22px "Do Hyeon"'; c.textAlign = 'center'; c.lineWidth = 5; c.strokeStyle = '#1b2a4a'; c.fillStyle = '#ffc21a';
    for (const [name, x, z] of names) {
      const [dx, dz] = [(x - b.px) * zoom, (z - b.pz) * zoom];
      const [mx, my] = [R + dx * Math.cos(b.h) + dz * Math.sin(b.h), R * 1.25 - dx * Math.sin(b.h) + dz * Math.cos(b.h)];
      if (Math.hypot(mx - R, my - R) > R - 26) continue;
      c.strokeText(name, mx, my); c.fillText(name, mx, my);
    }
    if (route) { // 목적지 깃발: 지도 밖이면 가장자리에 붙는다
      const [x, z] = route.pts.at(-1);
      const [dx, dz] = [(x - b.px) * zoom, (z - b.pz) * zoom];
      let [mx, my] = [dx * Math.cos(b.h) + dz * Math.sin(b.h), R * 0.25 - dx * Math.sin(b.h) + dz * Math.cos(b.h)];
      const k = Math.min(1, (R - 22) / (Math.hypot(mx, my) || 1));
      mx = R + mx * k; my = R + my * k;
      c.beginPath(); c.arc(mx, my, 12, 0, 7); c.fillStyle = '#ff8f1c'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke();
    }
    c.beginPath(); c.moveTo(R, R * 1.25 - 17); c.lineTo(R + 12, R * 1.25 + 13); c.lineTo(R, R * 1.25 + 6); c.lineTo(R - 12, R * 1.25 + 13); c.closePath();
    c.fillStyle = '#ff5a3c'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke();
    c.beginPath(); c.arc(R, R, R - 3, 0, 7); c.lineWidth = 5; c.stroke();
    const [nx, ny] = [R + Math.sin(-b.h) * (R - 20), R - Math.cos(-b.h) * (R - 20)];
    c.fillStyle = '#fff'; c.lineWidth = 6; c.strokeStyle = '#1b2a4a'; c.strokeText('북', nx, ny + 7); c.fillText('북', nx, ny + 7);
  };
}
