// 서울 지도를 화면에 그린다. 땅과 길, 건물, 나무를 160m 칸으로 나눠 가까운 칸만 만들고 보여 준다.
import * as THREE from '../vendor/three.js';
import { Builder, flatMaterial, mat, canvasTexture } from './geo.js';
import { buildSky, signTexture, shopUV, frontUV, frontOf, SHOPS } from './world.js';
import { rng } from './sim.js';
import { unpack } from './city.js';

const TILE = 8; // 한 칸은 높이 격자 8개 = 160m
const VIEW = 560;
const LIFT = { area: 0.03, walk: 0.05, path: 0.06, plaza: 0.07, alley: 0.09, curb: 0.1, road: 0.12, paint: 0.145 };
export const ROAD_Y = 0.12;
const ROAD_LOOK = [['#666a76', LIFT.road], ['#666a76', LIFT.road], ['#666a76', LIFT.road], ['#7d7f88', LIFT.alley], ['#cba38b', LIFT.plaza], ['#c2ab8b', LIFT.path]];

// 면을 바로 배열에 쌓는다. Builder보다 훨씬 빨라 달리는 중에 만들어도 끊기지 않는다.
class Sheet {
  constructor(uv) { this.pos = []; this.nor = []; this.col = []; this.uv = uv ? [] : null; }

  tri(a, b, c, k, ua, ub, uc) {
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) { this.nor.push(nx / l, ny / l, nz / l); this.col.push(k.r, k.g, k.b); }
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
const LEAF = ['#f2b01e', '#e8871e', '#d9642b', '#a8ab45', '#7f9c46', '#f7c948', '#c9502c'].map(C);

export function buildSeoul(scene, city, models) {
  const root = new THREE.Group();
  scene.add(root);
  const { cell, nx, nz, height } = city;
  const [x0, z0] = city.box;
  const sun = new THREE.Vector3(0.42, 0.78, -0.4).normalize();
  const sky = buildSky(root, sun, false);
  sky.scale.setScalar(9); // 멀리 남산이 하늘보다 앞에 오게 한다
  const fog = new THREE.Fog('#e8ccb8', 140, 540);

  const paint = [0, 1].map((k) => new THREE.MeshLambertMaterial({ map: facade(k), emissiveMap: facade(k, true), emissive: '#ffffff', emissiveIntensity: 0, vertexColors: true, side: THREE.DoubleSide }));
  const signTex = signTexture();
  const signMat = new THREE.MeshLambertMaterial({ map: signTex, vertexColors: true, emissive: '#ffffff', emissiveMap: signTex, emissiveIntensity: 0.22 });
  const solid = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });

  // ---------- 칸마다 그릴 것을 나눠 담는다 ----------
  const span = cell * TILE;
  const tiles = new Map();
  const tileAt = (i, j) => { const k = i * 1000 + j; if (!tiles.has(k)) tiles.set(k, { i, j, flats: [], homes: [], trees: [], mesh: null }); return tiles.get(k); };
  const flat = (poly, look, lift) => {
    let [a, b, c, d] = [1e9, 1e9, -1e9, -1e9];
    for (const [x, z] of poly) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); }
    for (let i = Math.max(0, Math.floor((a - x0) / span)); i <= Math.floor((c - x0) / span); i++) for (let j = Math.max(0, Math.floor((b - z0) / span)); j <= Math.floor((d - z0) / span); j++) tileAt(i, j).flats.push([poly, C(look), lift, a, b, c, d]);
  };
  for (let i = 0; i * TILE < nx - 1; i++) for (let j = 0; j * TILE < nz - 1; j++) tileAt(i, j);
  for (const [key, hex] of [['sand', '#e6d2a8'], ['green', '#a9bd6c'], ['plaza', '#ddd3c6'], ['water', '#5fa9d6']]) for (const rings of city.data[key]) {
    const [outer, ...holes] = rings.map((r) => unpack(r).map(([x, z]) => new THREE.Vector2(x, z)));
    const all = [outer, ...holes].flat();
    for (const t of THREE.ShapeUtils.triangulateShape(outer, holes)) flat(t.map((i) => [all[i].x, all[i].y]), hex, LIFT.area + ['sand', 'green', 'plaza', 'water'].indexOf(key) * 0.004);
  }

  const strip = (a, b, from, to, look, lift) => { // 선분의 오른쪽 from~to 띠
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dx, dz);
    if (l < 0.01) return;
    const [rx, rz] = [-dz / l, dx / l];
    flat([[a[0] + rx * from, a[1] + rz * from], [a[0] + rx * to, a[1] + rz * to], [b[0] + rx * to, b[1] + rz * to], [b[0] + rx * from, b[1] + rz * from]], look, lift);
  };
  const disc = (p, r, look, lift) => flat(Array.from({ length: 10 }, (_, i) => [p[0] + Math.cos((i * Math.PI) / 5) * r, p[1] + Math.sin((i * Math.PI) / 5) * r]), look, lift);
  for (const r of city.roads) {
    const layers = [[r.half, ...ROAD_LOOK[r.kind]]];
    if (r.walk) layers.push([r.half + 0.32, '#e4e4e6', LIFT.curb], [r.half + r.walk, '#c8b5a6', LIFT.walk]);
    r.pts.forEach((p, i) => { for (const [w, look, lift] of layers) { if (i) strip(r.pts[i - 1], p, -w, w, look, lift); if (r.kind < 5) disc(p, w, look, lift); } });
  }

  // ---------- 차선과 횡단보도 ----------
  const meet = [];
  for (const e of city.edges) for (const n of [e.u, e.v]) (meet[n] ||= []).push(e);
  const room = (n, e) => (meet[n].length < 3 ? 0 : Math.max(...meet[n].filter((o) => o !== e).map((o) => o.half)) + 1.5); // 교차로에서 다른 길의 폭만큼 물러난다
  for (const e of city.edges) {
    const [cut0, cut1] = [room(e.u, e), room(e.v, e)];
    const zebra = e.len > cut0 + cut1 + 24;
    const [from, to] = [cut0 + (cut0 && zebra ? 6 : 0), e.len - cut1 - (cut1 && zebra ? 6 : 0)];
    const seg = (s0, s1, off, wide, look) => { // 굽은 길을 따라 s0~s1에 선을 긋는다
      for (let i = 1; i < e.pts.length; i++) {
        const [a, b] = [Math.max(s0, e.at[i - 1]), Math.min(s1, e.at[i])];
        if (b - a < 0.05) continue;
        const L = e.at[i] - e.at[i - 1];
        const q = (s) => [0, 1].map((k) => e.pts[i - 1][k] + ((e.pts[i][k] - e.pts[i - 1][k]) * (s - e.at[i - 1])) / L);
        strip(q(a), q(b), off - wide / 2, off + wide / 2, look, LIFT.paint);
      }
    };
    if (to - from > 3) {
      const lanes = e.way ? Math.max(1, Math.floor((e.half * 2 - 1) / 3.3)) : Math.max(1, Math.floor((e.half - 0.6) / 3.3));
      const lines = [];
      if (e.way) { seg(from, to, -e.half + 0.4, 0.14, '#ffc21a'); for (let k = 1; k < lanes; k++) lines.push((k - lanes / 2) * 3.3); } else { for (const s of [-0.16, 0.16]) seg(from, to, s, 0.13, '#ffc21a'); for (let k = 1; k < lanes; k++) lines.push(e.half - 0.25 - k * 3.3, -(e.half - 0.25 - k * 3.3)); }
      for (const s of e.way ? [e.half - 0.4] : [e.half - 0.4, 0.4 - e.half]) seg(from, to, s, 0.12, '#eef1f6');
      for (const off of lines) for (let s = from + 2; s < to - 3; s += 8) seg(s, s + 3.2, off, 0.14, '#eef1f6');
    }
    for (const [cut, at] of [[cut0, cut0 + 0.6], [cut1, e.len - cut1 - 3.8]]) if (cut && zebra) for (let o = -e.half + 0.7; o < e.half - 0.5; o += 1.15) seg(at, at + 3.2, o + 0.25, 0.55, '#f2f4f7');
  }

  city.buildings.forEach((b, k) => {
    let [x, z] = [0, 0];
    for (const p of b.pts) { x += p[0]; z += p[1]; }
    tileAt(Math.floor((x / b.pts.length - x0) / span), Math.floor((z / b.pts.length - z0) / span)).homes.push([b, k]);
  });
  for (const f of city.fences) tileAt(Math.floor((f[0][0] - x0) / span), Math.floor((f[0][1] - z0) / span)).homes.push([{ fence: f }]);
  for (const t of city.trees) tileAt(Math.floor((t[0] - x0) / span), Math.floor((t[1] - z0) / span)).trees.push(t);

  // ---------- 땅: 칸의 높이 삼각형에 맞춰 잘라 붙인다 ----------
  const drape = (sheet, tile) => {
    const [i0, j0] = [tile.i * TILE, tile.j * TILE];
    const base = C('#bdb4aa');
    const on = (p, lift) => [p[0], height(p[0], p[1]) + lift, p[1]];
    const fan = (poly, k, lift) => { for (let i = 2; i < poly.length; i++) { const t = [poly[0], poly[i - 1], poly[i]]; const up = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]) < 0; sheet.tri(on(t[0], lift), on(t[up ? 1 : 2], lift), on(t[up ? 2 : 1], lift), k); } };
    for (let i = i0; i < Math.min(nx - 1, i0 + TILE); i++) for (let j = j0; j < Math.min(nz - 1, j0 + TILE); j++) {
      const [a, b] = [x0 + i * cell, z0 + j * cell];
      fan([[a, b], [a + cell, b], [a + cell, b + cell]], base, 0);
      fan([[a, b], [a + cell, b + cell], [a, b + cell]], base, 0);
    }
    for (const [poly, k, lift, a, b, c, d] of tile.flats) {
      for (let i = Math.max(i0, Math.floor((a - x0) / cell)); i <= Math.min(nx - 2, i0 + TILE - 1, Math.floor((c - x0) / cell)); i++) {
        const L = x0 + i * cell;
        const col = clip(clip(poly, -1, 0, -L), 1, 0, L + cell);
        if (col.length < 3) continue;
        for (let j = Math.max(j0, Math.floor((b - z0) / cell)); j <= Math.min(nz - 2, j0 + TILE - 1, Math.floor((d - z0) / cell)); j++) {
          const T = z0 + j * cell;
          const sq = clip(clip(col, 0, -1, -T), 0, 1, T + cell);
          if (sq.length < 3) continue;
          for (const s of [1, -1]) { const half = clip(sq, -s, s, s * (T - L)); if (half.length > 2) fan(half, k, lift); }
        }
      }
    }
  };

  // ---------- 건물 ----------
  const home = (out, b, k) => {
    const r = rng(k * 31 + 7);
    const { pts, h, type } = b;
    const ys = pts.map(([x, z]) => height(x, z));
    const y0 = Math.min(...ys) - 0.4;
    const y1 = Math.max(...ys) + h;
    if (type === 2) { hanok(out, pts, y0, y1); return; }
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
    }
  };
  const box = (sheet, [x, z], w, y, h, k) => {
    const p = [[x - w, z - w], [x + w, z - w], [x + w, z + w], [x - w, z + w]];
    p.forEach((a, i) => { const b = p[(i + 1) % 4]; sheet.quad([b[0], y, b[1]], [a[0], y, a[1]], [a[0], y + h, a[1]], [b[0], y + h, b[1]], k); });
    sheet.quad(...p.map(([a, b]) => [a, y + h, b]).reverse(), k);
  };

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
  const crown = new THREE.IcosahedronGeometry(1, 1);
  const puff = new Builder().at(mat(0, 3.6, 0, 0.3, 1.9, 2.1, 1.9)).add(crown, '#ffffff').at(mat(0.9, 2.9, 0.4, 1, 1.25)).add(crown, '#e4e4e4').at(mat(-0.8, 3.1, -0.5, 2, 1.3)).add(crown, '#f2f2f2').build();
  const small = new Builder().at(mat(0, 3.8, 0, 0.3, 2.6, 3, 2.6)).add(new THREE.IcosahedronGeometry(1, 0), '#ffffff').build();
  const trunk = new Builder().at(mat(0, 0, 0)).add(new THREE.CylinderGeometry(0.14, 0.2, 2.6, 5).translate(0, 1.3, 0), '#7a5540').build();
  const grove = (tile, group) => {
    const r = rng(tile.i * 97 + tile.j);
    for (const [big, geo] of [[0, puff], [1, small]]) {
      const list = tile.trees.filter((t) => t[2] === big);
      if (!list.length) continue;
      const parts = [geo, trunk].map((g) => new THREE.InstancedMesh(g, flatMaterial, list.length));
      list.forEach(([x, z], i) => {
        const s = 0.8 + r() * 0.5;
        const m = mat(x, height(x, z), z, r() * 6, s, s * (0.9 + r() * 0.35), s);
        parts[0].setMatrixAt(i, m); parts[1].setMatrixAt(i, m);
        parts[0].setColorAt(i, LEAF[Math.floor(r() ** (big ? 0.8 : 1.6) * LEAF.length)]);
      });
      for (const p of parts) { p.castShadow = true; p.computeBoundingSphere(); group.add(p); }
    }
  };

  function build(tile) {
    const g = new THREE.Group();
    const land = new Sheet();
    drape(land, tile);
    const out = { walls: [new Sheet(true), new Sheet(true)], signs: new Sheet(true), solid: new Sheet() };
    for (const [b, k] of tile.homes) {
      if (!b.fence) { home(out, b, k); continue; }
      for (let i = 1; i < b.fence.length; i++) { // 물가 난간
        const [a, c] = [b.fence[i - 1], b.fence[i]];
        const [ya, yc] = [height(...a), height(...c)];
        out.solid.quad([a[0], ya, a[1]], [c[0], yc, c[1]], [c[0], yc + 0.5, c[1]], [a[0], ya + 0.5, a[1]], C('#cfc8bd'));
        out.solid.quad([a[0], ya + 0.85, a[1]], [c[0], yc + 0.85, c[1]], [c[0], yc + 1, c[1]], [a[0], ya + 1, a[1]], C('#5d7f8f'));
      }
    }
    for (const m of [land.mesh(flatMaterial), out.walls[0].mesh(paint[0], true), out.walls[1].mesh(paint[1], true), out.signs.mesh(signMat), out.solid.mesh(solid, true)]) if (m) g.add(m);
    grove(tile, g);
    root.add(g);
    return g;
  }

  // ---------- 상징물 ----------
  const marks = new Sheet();
  for (const g of city.gates) {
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
  statue(-1168, -548, false);
  statue(-1172, -760, true);
  for (const m of [marks.mesh(solid, true), new THREE.Mesh(bronze.build(), flatMaterial)]) { m.castShadow = true; root.add(m); }

  // 남산과 서울타워는 어디서나 보인다. 안개를 받지 않고 멀수록 하늘빛에 섞인다.
  const TOWER = [-160, 1531];
  const hill = new Sheet();
  for (let i = 0; i < nx - 4; i += 4) for (let j = 0; j < nz - 4; j += 4) {
    const p = [[i, j], [i, j + 4], [i + 4, j + 4], [i + 4, j]].map(([a, b]) => { const [x, z] = [x0 + a * cell, z0 + b * cell]; return [x, height(x, z) - 9, z]; });
    if (Math.max(...p.map((q) => q[1])) > 62) hill.quad(...p, C('#ffffff'));
  }
  const hillMat = new THREE.MeshLambertMaterial({ color: '#93a08f', fog: false });
  root.add(hill.mesh(hillMat));
  const tower = new Builder();
  tower.at(mat(TOWER[0], height(...TOWER) - 1, TOWER[1]));
  const ring = (y, r0, r1, h, k) => tower.add(new THREE.CylinderGeometry(r1, r0, h, 20).translate(0, y + h / 2, 0), k);
  ring(0, 17, 17, 6, '#d8dde2'); ring(6, 13, 13, 5, '#7f9bb0'); ring(0, 5.2, 4, 84, '#eceff2');
  ring(80, 4.5, 11, 6, '#dfe5ea'); ring(86, 11.5, 11.5, 5, '#5d7f9b'); ring(91, 11.5, 10.5, 3, '#eceff2'); ring(94, 9.6, 9.6, 6, '#6a8ba6'); ring(100, 10, 6, 4, '#dfe5ea'); ring(104, 3.2, 2.6, 12, '#eceff2');
  for (let i = 0; i < 6; i++) ring(116 + i * 8, 1.9 - i * 0.25, 1.8 - i * 0.25, 8, i % 2 ? '#f4f5f7' : '#d8402f');
  const towerMat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false });
  const spire = new THREE.Mesh(tower.build(), towerMat);
  spire.castShadow = true;
  root.add(spire);

  // ---------- 가까운 칸 고르기 ----------
  const all = [...tiles.values()].filter((t) => t.i >= 0 && t.j >= 0 && t.i * TILE < nx - 1 && t.j * TILE < nz - 1);
  const pose = { x: 0, z: 0, h: 0, s: 0, camH: 0 };
  const free = (t) => { root.remove(t.mesh); t.mesh.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else o.geometry?.dispose(); }); t.mesh = null; };
  function stream(budget) {
    for (const t of all) {
      t.far = Math.hypot(Math.max(0, Math.abs(pose.x - x0 - (t.i + 0.5) * span) - span / 2), Math.max(0, Math.abs(pose.z - z0 - (t.j + 0.5) * span) - span / 2));
      if (t.mesh) { if (t.far > VIEW + 260) free(t); else t.mesh.visible = t.far < VIEW; }
    }
    const todo = all.filter((t) => !t.mesh && t.far < VIEW).sort((a, b) => a.far - b.far);
    for (const t of todo.slice(0, budget)) t.mesh = build(t);
  }

  // 다른 코스와 같은 길 좌표: s는 자전거 앞뒤, x는 좌우. 자전거가 보는 방향을 따라 돈다.
  const spot = (s, off, h) => [pose.x + Math.sin(h) * (s - pose.s) + Math.cos(h) * off, pose.z - Math.cos(h) * (s - pose.s) + Math.sin(h) * off];
  const lifted = ([x, z], up) => [x, height(x, z) + ROAD_Y + up, z];
  const path = {
    sample: () => ({ x: pose.x, y: height(pose.x, pose.z), z: pose.z, h: pose.h, curv: 0, slope: 0 }),
    point: (s, off = 0, up = 0) => lifted(spot(s, off, pose.h), up),
    cam: (s, off = 0, up = 0) => lifted(spot(s, off, pose.camH), up),
    // 카메라와 자전거 사이에 벽이 있으면 벽 앞까지만 물러난다
    back(want) {
      for (let d = 0.8; d < want; d += 0.4) { const [x, z] = spot(pose.s - d, 0, pose.camH); if (city.touch(x, z, 0.35)?.deep > 0) return Math.max(1.2, d - 0.4); }
      return want;
    },
    place(obj, s, off = 0, up = 0, yaw = 0) {
      const [x, z] = spot(s, off, pose.h);
      const h = pose.h - yaw;
      const [dx, dz] = [Math.sin(h), -Math.cos(h)];
      obj.position.set(x, height(x, z) + ROAD_Y + up, z);
      obj.rotation.set(Math.atan((height(x + dx, z + dz) - height(x - dx, z - dz)) / 2), -h, 0, 'YXZ');
    },
    follow(b, dt) {
      if (dt === 0) pose.camH = b.h;
      else pose.camH += Math.atan2(Math.sin(b.h - pose.camH), Math.cos(b.h - pose.camH)) * (1 - Math.exp(-dt * 4.5));
      Object.assign(pose, { x: b.px, z: b.pz, h: b.h, s: b.s });
    },
  };

  const [HILL, HAZE, DUSK] = ['#93a08f', '#b7bcc9', '#7d6a94'].map((c) => new THREE.Color(c));
  return {
    root, seed: 'seoul', path, sky, fog, sun, lights: [], city,
    warm() { stream(200); },
    update(s, loop, dusk = 0) {
      stream(1);
      const far = Math.min(1, Math.hypot(pose.x - TOWER[0], pose.z - TOWER[1]) / 2600);
      hillMat.color.copy(HILL).lerp(HAZE, 0.35 + far * 0.5).lerp(DUSK, dusk * 0.6);
      towerMat.color.set('#ffffff').lerp(HAZE, far * 0.5).lerp(DUSK, dusk * 0.35);
      for (const m of paint) m.emissiveIntensity = Math.max(0, dusk - 0.25) * 0.95;
      signMat.emissiveIntensity = 0.22 + dusk * 0.95;
    },
    dispose() { for (const t of all) if (t.mesh) free(t); },
  };
}

// ---------- 작은 지도 ----------
const MAP = 0.45; // 지도 그림에서 1m의 크기(px)
export function makeMinimap(canvas, city) {
  const [x0, z0, x1, z1] = city.box;
  const big = document.createElement('canvas');
  big.width = (x1 - x0) * MAP;
  big.height = (z1 - z0) * MAP;
  const g = big.getContext('2d');
  g.fillStyle = '#26344f'; g.fillRect(0, 0, big.width, big.height);
  g.scale(MAP, MAP); g.translate(-x0, -z0);
  const trace = (pts) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); };
  for (const [key, c] of [['green', '#3f6a4c'], ['water', '#4f9fd0']]) { g.fillStyle = c; for (const [ring] of city.data[key]) { trace(unpack(ring)); g.fill(); } }
  g.lineCap = g.lineJoin = 'round';
  for (const r of [...city.roads].sort((a, b) => b.kind - a.kind)) { if (r.kind === 5) continue; trace(r.pts); g.strokeStyle = r.kind < 2 ? '#ffffff' : r.kind === 2 ? '#c9d4e6' : '#74849f'; g.lineWidth = Math.max(r.kind < 3 ? 12 : 6, r.half * 2); g.stroke(); }
  const c = canvas.getContext('2d');
  const R = canvas.width / 2;
  const names = [...city.gates.map((o) => [o.name, o.x, o.z]), ['서울타워', -160, 1531], ['시청', -1030, -190], ['명동', -430, 150], ['DDP', 1730, -200], ['종묘', 400, -900], ['경복궁', -1140, -1450], ['창덕궁', 80, -1550], ['서울역', -1640, 900], ['북촌', -440, -1500]];
  return (b, dusk) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, R * 2, R * 2);
    c.save();
    c.beginPath(); c.arc(R, R, R - 3, 0, 7); c.clip();
    c.fillStyle = '#1b2a4a'; c.fillRect(0, 0, R * 2, R * 2);
    const zoom = R / 330;
    c.translate(R, R * 1.25); c.rotate(-b.h); c.scale(zoom, zoom); c.translate(-b.px, -b.pz);
    c.drawImage(big, x0, z0, x1 - x0, z1 - z0);
    c.restore();
    c.font = '22px "Do Hyeon"'; c.textAlign = 'center'; c.lineWidth = 5; c.strokeStyle = '#1b2a4a'; c.fillStyle = '#ffc21a';
    for (const [name, x, z] of names) {
      const [dx, dz] = [(x - b.px) * zoom, (z - b.pz) * zoom];
      const [mx, my] = [R + dx * Math.cos(b.h) + dz * Math.sin(b.h), R * 1.25 - dx * Math.sin(b.h) + dz * Math.cos(b.h)];
      if (Math.hypot(mx - R, my - R) > R - 26) continue;
      c.strokeText(name, mx, my); c.fillText(name, mx, my);
    }
    c.beginPath(); c.moveTo(R, R * 1.25 - 17); c.lineTo(R + 12, R * 1.25 + 13); c.lineTo(R, R * 1.25 + 6); c.lineTo(R - 12, R * 1.25 + 13); c.closePath();
    c.fillStyle = '#ff5a3c'; c.fill(); c.lineWidth = 4; c.strokeStyle = '#fff'; c.stroke();
    c.beginPath(); c.arc(R, R, R - 3, 0, 7); c.lineWidth = 5; c.stroke();
    const [nx, ny] = [R + Math.sin(-b.h) * (R - 20), R - Math.cos(-b.h) * (R - 20)];
    c.fillStyle = '#fff'; c.lineWidth = 6; c.strokeStyle = '#1b2a4a'; c.strokeText('북', nx, ny + 7); c.fillText('북', nx, ny + 7);
  };
}
