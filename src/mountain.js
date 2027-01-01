// 산길 다운힐: 달리는 만큼 길과 지형을 새로 만들고 지나온 곳은 버린다.
import * as THREE from '../vendor/three.js';
import { weather } from './snow.js';
import { plantTrees, showTrees } from './trees.js';
import { Builder, flatMaterial, mat, canvasTexture, emissiveOf } from './geo.js';
import { frames, ribbon, buildSky } from './world.js';
import { rng, MODES, SPLITS } from './sim.js';

const STEP = 2;
const CHUNK = 60;
const VIEW = 8;          // 앞쪽으로 유지하는 구간 수
const EDGE = MODES.downhill.curb;
const NATURE = ['rock-large-a', 'rock-large-c', 'rock-large-e', 'rock-tall-a'].map((k) => `nature/${k}`);
export const MOUNTAIN_MODELS = NATURE;

const smooth = (t) => t * t * (3 - 2 * t);

// 굽이마다 방향을 번갈아 꺾는다. 방위각을 ±1.15 안에 두어 길이 스스로 겹치지 않게 한다.
export function makeMountainPath(seed) {
  const r = rng(seed);
  const pts = [];
  let bend = { len: 90, from: 0, to: 0, s0: 0 };
  let side = r() < 0.5 ? 1 : -1;
  let x = 0;
  let y = 0;
  let z = 0;
  const extend = (n) => {
    while (pts.length <= n) {
      const s = pts.length * STEP;
      if (s >= bend.s0 + bend.len) {
        side = -side;
        const kind = r();
        // 완만한 S자, 급커브, 잠깐의 직선이 섞인다
        const to = kind < 0.16 ? bend.to : side * (kind < 0.55 ? 0.45 + r() * 0.3 : 0.85 + r() * 0.3);
        const turn = Math.abs(to - bend.to);
        bend = { from: bend.to, to, s0: s, len: turn < 0.01 ? 45 + r() * 40 : turn * (kind < 0.55 ? 62 + r() * 30 : 40 + r() * 14) };
      }
      const t = (s - bend.s0) / bend.len;
      const h = bend.from + (bend.to - bend.from) * smooth(t);
      const curv = ((bend.to - bend.from) * 6 * t * (1 - t)) / bend.len;
      const slope = -0.095 - 0.03 * Math.sin(s * 0.011) - 0.015 * Math.sin(s * 0.037);
      pts.push({ x, y, z, h, curv, slope });
      x += Math.sin(h) * STEP;
      z -= Math.cos(h) * STEP;
      y += slope * STEP;
    }
  };
  const straight = (s) => ({ x: 0, y: -0.095 * s, z: -s, h: 0, curv: 0, slope: -0.095 });
  const sample = (s) => {
    if (s < 0) return straight(s);
    const i = Math.floor(s / STEP);
    extend(i + 1);
    const t = s / STEP - i;
    const a = pts[i];
    const b = pts[i + 1];
    const l = (k) => a[k] + (b[k] - a[k]) * t;
    return { x: l('x'), y: l('y'), z: l('z'), h: l('h'), curv: l('curv'), slope: l('slope') };
  };
  return { sample, ...frames(sample) };
}

const wave = (x, z) => Math.sin(x * 0.11 + z * 0.07) + Math.sin(z * 0.13 - x * 0.05) * 0.8 + Math.sin(x * 0.31 + z * 0.23) * 0.35;

function roadTexture() {
  const t = canvasTexture(512, 1024, (x, w, h) => {
    const r = rng(9);
    x.fillStyle = '#5f6470';
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 7000; i++) { const k = 82 + r() * 34; x.fillStyle = `rgba(${k},${k + 3},${k + 10},.5)`; x.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
    for (let i = 0; i < 26; i++) { x.fillStyle = r() < 0.5 ? 'rgba(214,130,40,.5)' : 'rgba(178,70,40,.45)'; const e = r() < 0.5 ? r() * 50 : w - r() * 50; x.fillRect(e, r() * h, 5 + r() * 5, 4 + r() * 4); }
    const m = (v) => ((v + EDGE) / (EDGE * 2)) * w;
    const line = (at, c) => { x.fillStyle = c; x.fillRect(m(at - 0.06), 0, m(0.12) - m(0), h); };
    line(-0.12, '#ffc21a'); line(0.12, '#ffc21a'); line(-3.75, '#eef1f6'); line(3.75, '#eef1f6');
  });
  if (!t) return t;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

let roadMat;
let gateMat;
const groundMat = weather(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));

export function buildMountain(scene, models, seed, goal = 0) {
  roadMat ||= new THREE.MeshLambertMaterial({ map: roadTexture(), emissive: '#ffffff', emissiveIntensity: 0 });
  roadMat.emissiveMap ||= emissiveOf(roadMat.map, 190, 230);
  weather(roadMat, [EDGE, 3.75]);
  const root = new THREE.Group();
  scene.add(root);
  const path = makeMountainPath(seed);
  const sun = new THREE.Vector3(-0.5, 0.62, -0.45).normalize();
  const sky = buildSky(root, sun, false);
  const fog = new THREE.Fog('#b3aabf', 70, 285);

  const recolor = (g, leaf, isLeaf) => {
    const out = g.clone();
    const a = out.attributes.color;
    const c = new THREE.Color();
    const to = new THREE.Color(leaf);
    for (let i = 0; i < a.count; i++) { c.fromBufferAttribute(a, i); if (isLeaf(c)) a.setXYZ(i, to.r, to.g, to.b); }
    return out;
  };
  // 짙은 솔숲 사이로 붉고 노란 나무
  const tone = (kind, list) => list.map((k) => [kind, new THREE.Color(k).multiplyScalar(kind === 'oak' ? 1.6 : 1)]);
  const pines = tone('pine', ['#ffffff', '#d5e2d0', '#c2d4cc']);
  const maples = tone('oak', ['#ff6a2a', '#f03a24', '#ffb01f', '#ff8f1c']);
  const rocks = NATURE.map((n) => recolor(models[n], '#a79c94', () => true));

  const tufts = ['#c9a24a', '#8f8a3c', '#b5782f', '#6f7a3a'].map((k) => {
    const t = new Builder();
    for (const [x, z, h] of [[0, 0, 1], [0.24, 0.1, 0.7], [-0.2, 0.16, 0.62]]) t.at(mat(x, 0, z, h * 5)).add(new THREE.ConeGeometry(0.2 * h + 0.06, h, 4, 1, true).translate(0, h / 2, 0), k);
    return t.build();
  });

  const piles = ['#d8622a', '#e39a2c', '#b9472c'].map((k) => {
    const t = new Builder();
    for (const [x, z, r] of [[0, 0, 0.55], [0.5, 0.2, 0.34], [-0.35, 0.42, 0.28]]) t.at(mat(x, 0.05, z, x * 9)).add(new THREE.ConeGeometry(r, r * 0.55, 6, 1, true).translate(0, r * 0.27, 0), k);
    return t.build();
  });

  // 어느 쪽이 산비탈이고 어느 쪽이 골짜기인지: +1이면 오른쪽이 산
  const hillSide = (s) => Math.max(-1, Math.min(1, Math.sin(s * 0.0062 + 0.6) * 1.9));

  // 월드 (x, z)에서 가장 가까운 도로 위치를 찾아 지형 높이를 정한다
  // 먼 곳은 가장 가까운 도로가 굽이 사이를 건너뛰어 절벽이 생긴다. 그래서 같은 z의 도로를 기준으로 부드럽게 섞는다.
  function ground(px, pz, row) {
    const near = nearGround(px, pz, row);
    const w = smooth(Math.max(0, Math.min(1, (near.e - 10) / 34)));
    if (!w) return near;
    const p = path.sample(row);
    const far = height(px, pz, p, row, (px - p.x) * 0.8);
    return { y: near.y + (far.y - near.y) * w, e: near.e, k: near.k + (far.k - near.k) * w };
  }
  function nearGround(px, pz, row) {
    let s = row + (px - path.sample(row).x) * Math.sin(path.sample(row).h);
    let p = path.sample(s);
    for (let i = 0; i < 5; i++) {
      const along = (px - p.x) * Math.sin(p.h) - (pz - p.z) * Math.cos(p.h);
      s += Math.max(-25, Math.min(25, along * 0.8));
      p = path.sample(s);
    }
    return height(px, pz, p, s, (px - p.x) * Math.cos(p.h) + (pz - p.z) * Math.sin(p.h));
  }
  function height(px, pz, p, s, d) {
    const e = Math.max(0, Math.abs(d) - EDGE - 1.6);
    const k = hillSide(s) * Math.sign(d);
    const up = 46 * (1 - Math.exp(-e / 42)); // 멀어질수록 완만해져 굽이가 바뀌어도 절벽이 생기지 않는다
    const down = -36 * (1 - Math.exp(-e / 40));
    const n = wave(px, pz) * Math.min(1, e / 10) * (1.2 + Math.min(e, 60) * 0.03);
    return { y: p.y - 0.12 - Math.min(0.5, e) * 0.3 + (up * (k + 1)) / 2 + (down * (1 - k)) / 2 + n, e, k };
  }

  const COLS = [-430, -280, -200, -140, -104, -78, -58, -44, -33, -25, -19, -14.5, -11, -8.5, -6.8, -5, 0, 5, 6.8, 8.5, 11, 14.5, 19, 25, 33, 44, 58, 78, 104, 140, 200, 280, 430];
  const PAL = ['#b58a4e', '#a8763f', '#8c7a45', '#c98f45'].map((c) => new THREE.Color(c));
  const ROCK = new THREE.Color('#9b8f88');
  const GRASS = new THREE.Color('#a59352');

  function makeChunk(i) {
    const s0 = i * CHUNK;
    const g = new THREE.Group();
    const rnd = rng(seed + i * 7919);

    // 지형: z가 단조롭게 줄어드는 성질을 이용해 행마다 도로 중심에서 옆으로 뻗는다
    const pos = [];
    const col = [];
    const idx = [];
    const rows = 15;
    const c = new THREE.Color();
    for (let r = 0; r <= rows; r++) {
      const s = s0 + (r * CHUNK) / rows;
      const p = path.sample(s);
      COLS.forEach((dx) => {
        const px = p.x + dx;
        const { y, e, k } = ground(px, p.z, s);
        pos.push(px, Math.abs(dx) > 400 ? y - 90 : y, p.z); // 맨 바깥은 아래로 꺾어 지형이 끊긴 자리를 감춘다
        const steep = k > 0.2 ? Math.min(1, e / 7) * (1 - Math.min(1, Math.max(0, e - 9) / 8)) : 0;
        c.copy(GRASS).lerp(PAL[Math.abs(Math.round(px * 1.7 + p.z * 2.3)) % 4], Math.min(1, e / 6)).lerp(ROCK, steep * 0.75);
        col.push(c.r, c.g, c.b);
      });
      if (r < rows) for (let k = 0; k < COLS.length - 1; k++) { const a = r * COLS.length + k; const b = a + COLS.length; idx.push(a, a + 1, b + 1, a, b + 1, b); }
    }
    let tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    tg.setIndex(idx);
    // 면마다 한 색으로 칠해 나무, 바위와 같은 각진 느낌을 낸다
    tg = tg.toNonIndexed();
    const fc = tg.attributes.color;
    for (let i = 0; i < fc.count; i += 3) {
      const m = [0, 1, 2].map((k) => (fc.array[i * 3 + k] + fc.array[i * 3 + 3 + k] + fc.array[i * 3 + 6 + k]) / 3 * (0.93 + ((i * 7) % 5) * 0.035));
      for (let k = 0; k < 3; k++) fc.setXYZ(i + k, ...m);
    }
    tg.computeVertexNormals();
    const terrain = new THREE.Mesh(tg, groundMat);
    terrain.receiveShadow = true;
    g.add(terrain);

    const road = new THREE.Mesh(ribbon(path, s0, s0 + CHUNK, -EDGE, EDGE, 0, 0, 2, 12), roadMat);
    road.receiveShadow = true;
    g.add(road);

    const b = new Builder();
    const rails = new Builder(); // 얇은 난간은 그림자가 점선으로 깨져서 드리우지 않는다
    const id = new THREE.Matrix4();
    // 도로 옆면, 골짜기 쪽 가드레일, 산 쪽 배수로
    for (let s = s0; s < s0 + CHUNK - 0.1; s += 4) {
      const e = s + 4;
      for (const d of [1, -1]) {
        const face = (x0, y0, x1, y1, color, s1 = s, e1 = e) => {
          const q = [path.point(s1, x0 * d, y0), path.point(s1, x1 * d, y1), path.point(e1, x1 * d, y1), path.point(e1, x0 * d, y0)];
          b.at(id).quad(...(d < 0 ? q.reverse() : q), color);
        };
        face(EDGE, 0, EDGE + 0.35, 0.02, '#cfd2d6');
        face(EDGE + 0.35, 0.02, EDGE + 1.9, -0.9, '#8f7a55');
        if (hillSide(s) * d < 0.35) {
          const X = EDGE + 0.32;
          const rail = (y0, y1, color, off = 0) => {
            const q = [path.point(s, (X + off) * d, y0), path.point(e, (X + off) * d, y0), path.point(e, (X + off) * d, y1), path.point(s, (X + off) * d, y1)];
            rails.at(id).quad(...(d < 0 ? [...q].reverse() : q), color).quad(...(d < 0 ? q : [...q].reverse()), color);
          };
          rail(0.42, 0.56, '#eef1f4');
          rail(0.56, 0.66, '#b9c0c8', 0.04);
          rail(0.66, 0.8, '#eef1f4');
          b.at(path.matrix(s, (X + 0.1) * d, -0.1)).box(0, 0, 0, 0.13, 0.95, 0.13, '#8d949d').box(-0.12 * d, 0.62, 0, 0.05, 0.12, 0.12, '#ff5a2a');
        }
      }
    }
    // 급커브 바깥쪽 갈매기 표지
    for (let s = s0; s < s0 + CHUNK; s += 10) {
      const { curv } = path.sample(s + 6);
      if (Math.abs(curv) < 0.014) continue;
      const out = -Math.sign(curv);
      b.at(path.matrix(s, out * (EDGE + 0.75), -0.1)).box(0, 0, 0, 0.09, 1.3, 0.09, '#6f747e').box(0, 1.15, 0, 0.95, 1.05, 0.07, '#ffd21f');
      for (const k of [-1, 1]) {
        const y = 1.68 + k * 0.2;
        const tip = Math.sign(curv) * 0.28;
        const q = [[-tip, y + k * 0.2, 0.045], [tip, y - k * 0.2, 0.045], [tip, y - k * 0.2 + k * 0.24, 0.045], [-tip, y + k * 0.2 + k * 0.1, 0.045]];
        b.quad(...(tip * k > 0 ? q : q.reverse()), '#1b1d2c');
      }
    }
    // 나무와 바위. 높이는 화면에 보이는 지형 면에서 읽어야 뜨지 않는다.
    const meshY = (px, pz) => {
      const W = COLS.length;
      const at = (r, k) => pos.slice((r * W + k) * 3, (r * W + k) * 3 + 3);
      let r = 0;
      while (r < rows - 1 && at(r + 1, 0)[2] > pz) r++;
      const t = Math.max(0, Math.min(1, (pz - at(r, 0)[2]) / (at(r + 1, 0)[2] - at(r, 0)[2])));
      const mid = (k, j) => at(r, k)[j] + (at(r + 1, k)[j] - at(r, k)[j]) * t;
      let k = 0;
      while (k < W - 2 && mid(k + 1, 0) < px) k++;
      const u = Math.max(0, Math.min(1, (px - mid(k, 0)) / (mid(k + 1, 0) - mid(k, 0))));
      return mid(k, 1) + (mid(k + 1, 1) - mid(k, 1)) * u;
    };
    const plant = (list, sc, px, pz, foot) => {
      const y = Math.min(...[[0, 0], [foot, 0], [-foot, 0], [0, foot], [0, -foot]].map(([a, c]) => meshY(px + a, pz + c)));
      b.at(mat(px, y - 0.15, pz, rnd() * 6.3, sc, sc * (0.9 + rnd() * 0.3), sc)).add(list[Math.floor(rnd() * list.length)]);
    };
    const trees = [];
    const grow = (list, sc, px, pz) => {
      const [kind, color] = list[Math.floor(rnd() * list.length)];
      const y = Math.min(...[[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].map(([a, c]) => meshY(px + a, pz + c)));
      trees.push({ kind, color, m: mat(px, y - 0.15, pz, rnd() * 6.3, sc, sc * (0.9 + rnd() * 0.3), sc) });
    };
    const tree = (s, px, pz) => grow(rnd() < (Math.sin(s * 0.021 + Math.sign(px - path.sample(s).x)) > 0.1 ? 0.75 : 0.3) ? maples : pines, 7 + rnd() * 5, px, pz);
    const side = () => (rnd() < 0.5 ? 1 : -1);
    // 길이 꺾인 곳에서도 이 구간의 지형 위에 놓이도록 지형과 같은 방향으로 잰다
    const beside = (s, d) => { const q = path.sample(s); return [q.x + d / Math.cos(q.h), q.z]; };
    for (let n = 0; n < 46; n++) {
      const s = s0 + rnd() * CHUNK;
      const [px, pz] = beside(s, side() * (EDGE + 6.5 + rnd() ** 1.7 * 74));
      if (nearGround(px, pz, s).e > 1.2) tree(s, px, pz);
    }
    for (let n = 0; n < 26; n++) {
      const s = s0 + rnd() * CHUNK;
      const p = path.sample(s);
      tree(s, p.x + side() * (85 + rnd() * 150), p.z);
    }
    for (let n = 0; n < 7; n++) {
      const sc = 2 + rnd() * 3.4;
      const s = s0 + rnd() * CHUNK;
      const [px, pz] = beside(s, side() * (EDGE + 3.4 + rnd() * 9));
      if (nearGround(px, pz, s).e > 1.2) plant(rocks, sc, px, pz, sc * 0.45);
    }
    // 길 바로 옆: 작은 풀, 낙엽 더미, 자갈
    for (let n = 0; n < 80; n++) {
      const s = s0 + rnd() * CHUNK;
      const [px, pz] = beside(s, side() * (EDGE + 1.9 + rnd() * 7));
      const kind = rnd();
      if (nearGround(px, pz, s).e <= 0.05) continue;
      if (kind < 0.5) plant(tufts, 0.45 + rnd() * 0.5, px, pz, 0.1);
      else if (kind < 0.85) plant(piles, 0.7 + rnd() * 0.9, px, pz, 0.1);
      else plant(rocks, 0.5 + rnd() * 0.6, px, pz, 0.1);
    }
    // 넓은 비탈을 채우는 바위와 풀 무더기
    for (let n = 0; n < 16; n++) {
      const s = s0 + rnd() * CHUNK;
      const [cx, cz] = beside(s, side() * (EDGE + 9 + rnd() * 48));
      for (let k = 0; k < 6; k++) {
        const px = cx + (rnd() - 0.5) * 6;
        const pz = Math.max(path.sample(s0 + CHUNK).z, Math.min(path.sample(s0).z, cz + (rnd() - 0.5) * 6));
        const sc = k < 2 ? 1.2 + rnd() * 2 : 1.5 + rnd() * 1.4;
        if (nearGround(px, pz, s).e > 2) plant(k < 2 ? rocks : tufts, sc, px, pz, k < 2 ? sc * 0.4 : 0.3);
      }
    }
    // 길가 억새와 풀 덤불
    for (let n = 0; n < 110; n++) {
      const s = s0 + rnd() * CHUNK;
      const [px, pz] = beside(s, side() * (EDGE + 2.2 + rnd() ** 1.6 * 40));
      if (nearGround(px, pz, s).e > 0.4) plant(tufts, 0.7 + rnd() * 0.9, px, pz, 0.2);
    }
    const props = new THREE.Mesh(b.build(), flatMaterial);
    props.castShadow = props.receiveShadow = true;
    const fence = new THREE.Mesh(rails.build(), flatMaterial);
    fence.receiveShadow = true;
    g.add(props, fence);
    plantTrees(trees, g);
    root.add(g);
    return g;
  }

  // 타임어택: 구간마다 길에 흰 줄, 끝에 바둑판 무늬와 도착 문
  if (goal) {
    const b = new Builder();
    const strip = (s, x0, x1, color) => b.quad(path.point(s, x0, 0.05), path.point(s, x1, 0.05), path.point(s + 0.5, x1, 0.05), path.point(s + 0.5, x0, 0.05), color);
    for (let k = 1; k < SPLITS; k++) strip((goal * k) / SPLITS, -3.75, 3.75, '#f4f6fa');
    for (let i = 0; i < 12; i++) for (let k = 0; k < 4; k++) strip(goal + k * 0.5, -3.9 + i * 0.65, -3.25 + i * 0.65, (i + k) % 2 ? '#f4f6fa' : '#23263a');
    for (const d of [-1, 1]) b.at(path.matrix(goal, d * (EDGE + 0.9), -1)).box(0, 0, 0, 0.4, 7.4, 0.4, '#0b5fb0');
    gateMat ||= [new THREE.MeshLambertMaterial({ color: '#0b5fb0' }), new THREE.MeshBasicMaterial({ map: canvasTexture(1024, 150, (x, w, h) => { x.fillStyle = '#0b5fb0'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = '110px "Do Hyeon"'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('도착', w / 2, h / 2 + 6); }) })];
    const banner = new THREE.Mesh(new THREE.BoxGeometry(11, 1.6, 0.3), [0, 0, 0, 0, 1, 1].map((i) => gateMat[i]));
    path.place(banner, goal, 0, 5.6);
    root.add(new THREE.Mesh(b.build(), flatMaterial), banner);
  }

  const chunks = new Map();
  function update(s, loop, dusk = 0, rain = false, job = null, night = 0) {
    roadMat.emissiveIntensity = Math.max(0, dusk - 0.4) * 0.2 + night * 0.25; // 전조등을 받은 차선
    const at = Math.floor(s / CHUNK);
    const want = [];
    for (let i = at - 2; i <= at + VIEW; i++) if (!chunks.has(i)) want.push(i);
    // 출발점에 놓일 때는 한꺼번에, 달리는 중에는 한 프레임에 하나씩 만든다
    for (const i of want.length > 3 ? want : want.slice(0, 1)) chunks.set(i, makeChunk(i));
    for (const [i, g] of chunks) if (i < at - 2 || i > at + VIEW) {
      root.remove(g);
      g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else o.geometry?.dispose(); }); // 나무 모양은 함께 쓴다
      chunks.delete(i);
    }
    for (const [i, g] of chunks) showTrees(g, Math.max(i * CHUNK - s, s - (i + 1) * CHUNK), 12); // 숲이 빽빽해서 자세한 나무는 바로 앞에만
  }
  // 재질과 길 그림은 다음 산길이 다시 쓴다. 하늘 재질만 여기서 버린다.
  const dispose = () => {
    root.traverse((o) => o.geometry?.dispose());
    sky.children.forEach((o) => o.material.dispose());
  };
  return { seed, root, fog, sky, sun, lights: [], path, update, dispose };
}
