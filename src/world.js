// 도로 경로와 도심 풍경
import * as THREE from '../vendor/three.js';
import { weather } from './snow.js';
import { plantTrees, showTrees } from './trees.js';
import { shadowBlob, Builder, flatMaterial, mat, canvasTexture, emissiveOf } from './geo.js';
import { LEN, CURB, ORDERS, rng } from './sim.js';

const STEP = 2;
const BACK = 120;
const AHEAD = 420;
// 주문마다 다른 거리. tall은 고층 비율, leaf는 가로수 색이다.
const TOWNS = [
  { // 은행나무 길
    seed: 21, tall: 0.16, leaf: ['#f7b719', '#f2a516', '#ffc933', '#e8871e'],
    bends: [[170, 90, 0.32], [420, 110, -0.5], [580, 70, 0.22], [900, 130, 0.55], [1170, 80, -0.3], [1370, 110, -0.42], [1610, 100, 0.4]],
    hills: [[370, 130, 7], [740, 90, 4], [900, 170, -15], [1190, 90, 5], [1560, 130, -6]],
  },
  { // 빌딩 대로: 길게 휘고 높은 건물이 늘어선다
    seed: 58, tall: 0.55, leaf: ['#d9542b', '#e87a2a', '#c9402c', '#f09a2a'],
    bends: [[110, 160, 0.4], [400, 180, -0.6], [690, 210, 0.7], [1110, 230, -0.65], [1540, 150, 0.4]],
    hills: [[330, 200, 6], [680, 130, -7], [1110, 240, 9], [1560, 150, -8]],
  },
  { // 언덕 동네: 낮은 건물 사이로 좁게 굽으며 오르내린다
    seed: 93, tall: 0.03, leaf: ['#9db04a', '#d8b23a', '#7f9c46', '#e0922f'],
    bends: [[80, 110, -0.6], [220, 100, 0.7], [410, 110, -0.75], [570, 120, 0.8], [860, 110, -0.7], [990, 100, 0.65], [1180, 90, 0.6], [1370, 130, -0.9], [1620, 110, 0.7]],
    hills: [[60, 150, 10], [410, 120, -9], [600, 160, 13], [880, 180, -17], [1180, 130, 10], [1390, 130, -12], [1620, 100, 6]],
  },
];

// (s, x, y) 도로 좌표를 월드 좌표로 바꾸는 도구들
export function frames(sample) {
  const point = (s, off = 0, up = 0) => {
    const p = sample(s);
    return [p.x + Math.cos(p.h) * off, p.y + up, p.z + Math.sin(p.h) * off];
  };
  const place = (obj, s, off = 0, up = 0, yaw = 0) => {
    const p = sample(s);
    obj.position.set(p.x + Math.cos(p.h) * off, p.y + up, p.z + Math.sin(p.h) * off);
    obj.rotation.set(Math.atan(p.slope), -p.h + yaw, 0, 'YXZ');
  };
  const matrix = (s, off, up = 0, yaw = 0, sx = 1, sy = sx, sz = sx) => {
    const [a, b, d] = point(s, off, up);
    return mat(a, b, d, -sample(s).h + yaw, sx, sy, sz);
  };
  return { point, place, matrix };
}

export function makePath(town = 0) {
  const { bends, hills } = TOWNS[town];
  const total = Math.ceil((BACK + LEN + AHEAD) / STEP);
  const pts = [];
  let x = 0;
  let z = BACK; // s = 0이 원점에 오게 한다
  let h = 0;
  for (let i = 0; i <= total; i++) {
    const s = i * STEP - BACK;
    let curv = 0;
    for (const [at, len, ang] of bends) if (s > at && s < at + len) curv += (ang / len) * (1 - Math.cos((2 * Math.PI * (s - at)) / len));
    let y = 0;
    let slope = 0;
    for (const [at, len, rise] of hills) {
      const t = Math.min(1, Math.max(0, (s - at) / len));
      y += rise * t * t * (3 - 2 * t);
      slope += (rise * 6 * t * (1 - t)) / len;
    }
    pts.push({ x, y, z, h, curv, slope });
    h += curv * STEP;
    x += Math.sin(h) * STEP;
    z -= Math.cos(h) * STEP;
  }
  const raw = (s) => {
    const f = Math.min(total - 1.001, Math.max(0, (s + BACK) / STEP));
    const i = Math.floor(f);
    const t = f - i;
    const a = pts[i];
    const b = pts[i + 1];
    const l = (k) => a[k] + (b[k] - a[k]) * t;
    return { x: l('x'), y: l('y'), z: l('z'), h: l('h'), curv: l('curv'), slope: l('slope') };
  };
  // 자유 주행: 0~LEN 구간을 강체 변환으로 이어 붙여 끝없이 반복한다
  const laps = [{ x: 0, y: 0, z: 0, h: 0 }];
  const end = raw(LEN);
  const move = (t, p) => ({ ...p, x: t.x + p.x * Math.cos(t.h) - p.z * Math.sin(t.h), y: t.y + p.y, z: t.z + p.x * Math.sin(t.h) + p.z * Math.cos(t.h), h: t.h + p.h });
  const lap = (k) => { while (laps.length <= k) laps.push(move(laps[laps.length - 1], end)); return laps[k]; };
  const api = { loop: false };
  const sample = (s) => {
    const k = api.loop ? Math.max(0, Math.floor(s / LEN)) : 0;
    return k ? move(lap(k), raw(s - k * LEN)) : raw(s);
  };
  return Object.assign(api, { sample, lap }, frames(sample));
}

export const SHOPS = ['황금 국밥', '우리 약국', '번개 분식', '은행나무 서점', '새벽 김밥', '한입 만두', '별빛 노래방', '달빛 PC방', '오복 부동산', '튼튼 정형외과', '하얀 세탁소', '골목 칼국수', '정든 미용실', '큰손 철물점', '늘봄 꽃집', '왕십리 곱창', '참숯 갈비', '첫눈 카페', '모퉁이 빵집', '스마일 치과', '바로 인쇄', '단골 치킨', '온누리 안경', '푸른 태권도', '을지 냉면', '만물 자전거', '행복 편의점', '두바퀴 공방', '소문난 족발', '명품 수선', '한마음 학원', '오후 네시 커피'];
const BLADES = ['노래방', '약국', 'PC방', '치킨', '냉면', '부동산', '당구장', '치과', '세탁', '서점', '한의원', '커피', '갈비', '미용실', '만두', '학원'];
const SIGN_COLORS = [['#d7263d', '#fff'], ['#ffd23f', '#1b1b3a'], ['#0b5fb0', '#fff'], ['#fff', '#c1121f'], ['#00694e', '#fff'], ['#fff', '#10316b'], ['#1b1b3a', '#ffd23f'], ['#f46036', '#fff']];

function signAtlas() {
  return canvasTexture(2048, 2048, (x) => {
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    SHOPS.forEach((name, i) => {
      const [bg, fg] = SIGN_COLORS[(i * 3 + (i >> 3)) % 8];
      const px = (i % 4) * 512;
      const py = Math.floor(i / 4) * 128;
      x.fillStyle = bg;
      x.fillRect(px, py, 512, 128);
      x.fillStyle = fg;
      x.font = `88px "Do Hyeon"`;
      x.fillText(name, px + 256, py + 70, 470);
    });
    // 상점 유리문 4종: 0 물건 진열대, 1 식탁과 등, 2 블라인드와 포스터, 3 병원 안내문
    for (let i = 0; i < 4; i++) {
      const px = i * 512;
      const g = x.createLinearGradient(0, 1536, 0, 2048);
      g.addColorStop(0, ['#fff1c9', '#e8f6ff', '#ffe0ae', '#f3ffe9'][i]);
      g.addColorStop(1, ['#e9a75c', '#8fb9d4', '#d9824a', '#9cc58c'][i]);
      x.fillStyle = g;
      x.fillRect(px, 1536, 512, 512);
      if (i === 1) {
        for (const k of [0, 1, 2]) { // 천장에 매단 등과 식탁, 의자
          const cx = px + 66 + k * 104;
          x.fillStyle = '#4a3a3a'; x.fillRect(cx - 2, 1552, 4, 90);
          x.fillStyle = '#d7463a'; x.beginPath(); x.moveTo(cx - 34, 1680); x.lineTo(cx - 12, 1640); x.lineTo(cx + 12, 1640); x.lineTo(cx + 34, 1680); x.fill();
          x.fillStyle = '#fff6cf'; x.beginPath(); x.arc(cx, 1684, 15, 0, 7); x.fill();
          x.fillStyle = '#7a4a32'; x.fillRect(cx - 40, 1880, 80, 16); x.fillRect(cx - 5, 1896, 10, 120);
          x.fillStyle = '#f7f3ea'; x.beginPath(); x.ellipse(cx, 1874, 22, 9, 0, 0, 7); x.fill();
          x.fillStyle = '#55382c'; x.fillRect(cx - 52, 1930, 26, 90); x.fillRect(cx + 26, 1930, 26, 90);
        }
      } else if (i >= 2) {
        x.fillStyle = '#ffffffcc';
        for (let y = 1560; y < 1800; y += 22) x.fillRect(px + 20, y, 290, 14);
        x.fillStyle = i === 3 ? '#0f7a6c' : '#e0563f'; x.fillRect(px + 44, 1830, 110, 150);
        x.fillStyle = '#fff';
        if (i === 3) { x.fillRect(px + 88, 1850, 22, 70); x.fillRect(px + 64, 1874, 70, 22); } else { x.beginPath(); x.arc(px + 99, 1886, 30, 0, 7); x.fill(); }
        x.fillRect(px + 60, 1944, 78, 9);
        x.fillStyle = '#2f5fa8'; x.fillRect(px + 190, 1850, 96, 120);
        x.fillStyle = '#ffd23f'; x.fillRect(px + 204, 1866, 68, 34);
        x.fillStyle = '#fff'; for (const y of [1916, 1934, 1952]) x.fillRect(px + 204, y, 68, 8);
      } else for (let k = 0; k < 3; k++) {
        x.fillStyle = 'rgba(70,45,40,.55)';
        x.fillRect(px + 20, 1690 + k * 100, 290, 10);
        for (let j = 0; j < 9; j++) { x.fillStyle = SIGN_COLORS[(i + j * 3 + k) % 8][0]; const h = 34 + ((j * 7 + k * 5 + i) % 5) * 8; x.fillRect(px + 28 + j * 31, 1690 + k * 100 - h, 23, h); }
      }
      x.strokeStyle = '#343846';
      x.lineWidth = 16;
      x.strokeRect(px + 8, 1544, 496, 500);
      x.strokeRect(px + 330, 1544, 174, 500);
      x.fillStyle = '#343846';
      x.fillRect(px + 160, 1544, 9, 500);
      x.fillRect(px + 350, 1780, 12, 90);
      x.fillStyle = 'rgba(255,255,255,.28)';
      x.beginPath(); x.moveTo(px + 60, 2040); x.lineTo(px + 230, 1550); x.lineTo(px + 290, 1550); x.lineTo(px + 120, 2040); x.fill();
    }
    BLADES.forEach((name, i) => {
      const [bg, fg] = SIGN_COLORS[(i * 5 + 1) % 8];
      const px = i * 128;
      x.fillStyle = bg;
      x.fillRect(px, 1024, 128, 512);
      x.fillStyle = fg;
      const size = Math.min(108, 440 / name.length);
      x.font = `${size}px "Do Hyeon"`;
      [...name].forEach((ch, k) => x.fillText(ch, px + 64, 1024 + 256 + (k - (name.length - 1) / 2) * size * 1.12));
    });
  });
}
export const shopUV = (i) => { const u = (i % 4) / 4; const r = Math.floor(i / 4); return [u + 0.002, 1 - (r + 1) / 16 + 0.002, u + 0.248, 1 - r / 16 - 0.002]; };
// 간판에 맞는 가게 안: 음식점은 식탁, 병원과 약국은 십자 안내문, 사무실은 포스터, 나머지는 진열대
export const frontOf = (name) => (/국밥|분식|김밥|만두|칼국수|곱창|갈비|카페|치킨|냉면|족발|커피/.test(name) ? 1 : /약국|외과|치과|안경/.test(name) ? 3 : /부동산|노래방|PC방|태권도|미용실|학원|인쇄|세탁소/.test(name) ? 2 : 0);
export const frontUV = (i) => [i / 4 + 0.001, 0.001, (i + 1) / 4 - 0.001, 0.249];
export const bladeUV = (i) => [i / 16 + 0.001, 0.252, (i + 1) / 16 - 0.001, 0.498];

function roadTexture() {
  const t = canvasTexture(1024, 1024, (x, w, h) => {
    const r = rng(5);
    x.fillStyle = '#6b6f7b';
    x.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) {
      const k = 92 + r() * 34;
      x.fillStyle = `rgba(${k},${k + 3},${k + 12},.5)`;
      x.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3);
    }
    const m = (v) => ((v + CURB) / (CURB * 2)) * w;
    const line = (at, width, color, y = 0, len = h) => { x.fillStyle = color; x.fillRect(m(at) - m(width / 2) + m(0), y, m(width) - m(0), len); };
    x.fillStyle = 'rgba(38,40,52,.09)'; // 바퀴가 지나간 자국
    for (const c of [-5.1, -1.7, 1.7, 5.1]) for (const o of [-0.75, 0.75]) x.fillRect(m(c + o - 0.25), 0, m(0.5) - m(0), h);
    line(-0.14, 0.13, '#ffc21a');
    line(0.14, 0.13, '#ffc21a');
    for (const c of [-3.4, 3.4]) line(c, 0.15, '#eef1f6', 0, h * 0.42);
    for (const c of [-6.85, 6.85]) line(c, 0.12, '#eef1f6');
    for (const c of [-9.05, 9.05]) line(c, 0.16, '#d9a52b');
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

export function ribbon(path, s0, s1, x0, x1, y0, y1, step, vScale) {
  const pos = [];
  const uv = [];
  const idx = [];
  const n = Math.ceil((s1 - s0) / step);
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    pos.push(...path.point(s, x0, y0), ...path.point(s, x1, y1));
    uv.push(0, s / vScale, 1, s / vScale);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 3, k, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const WALLS = ['#ffffff', '#ffe9cf', '#f6d2b8', '#d8e4ee', '#e8c9a8', '#f3efe6', '#c9d6cf', '#e9b9a0'];

// 회색 톤 벽만 골라 건물마다 다른 색을 입힌다
function tintWalls(g, hex) {
  const out = g.clone();
  const a = out.attributes.color;
  const t = new THREE.Color(hex);
  const c = new THREE.Color();
  const hsl = {};
  for (let i = 0; i < a.count; i++) {
    c.fromBufferAttribute(a, i).getHSL(hsl);
    if (hsl.l > 0.45) a.setXYZ(i, c.r * t.r, c.g * t.g, c.b * t.b);
  }
  // 길에서 절대 보이지 않는 뒷면을 덜어 낸다
  const nor = out.attributes.normal;
  const idx = [...out.index.array];
  out.setIndex(idx.filter((_, i) => nor.getZ(idx[i - (i % 3)]) > -0.5));
  return out;
}

// 건물 창(파란 유리)의 자리. 해가 지면 이 가운데 일부에 불을 켠다. 긴 유리벽은 층마다 나눈다.
const panes = new Map();
function panesOf(name, g) {
  if (panes.has(name)) return panes.get(name);
  const [P, C, N] = [g.attributes.position, g.attributes.color, g.attributes.normal];
  const I = g.index.array;
  const tris = [];
  for (let i = 0; i < I.length; i += 3) {
    if (C.getZ(I[i]) < 0.65 || C.getZ(I[i]) < C.getX(I[i]) * 1.5 || N.getZ(I[i]) < -0.5 || Math.abs(N.getY(I[i])) > 0.5) continue;
    tris.push([0, 1, 2].map((k) => [P.getX(I[i + k]), P.getY(I[i + k]), P.getZ(I[i + k])]).concat([[N.getX(I[i]), 0, N.getZ(I[i])]]));
  }
  const out = [];
  const same = (a, b) => a.every((v, k) => Math.abs(v - b[k]) < 1e-3);
  while (tris.length) {
    const t = tris.pop();
    const j = tris.findIndex((u) => same(u[3], t[3]) && u.slice(0, 3).filter((p) => t.slice(0, 3).some((q) => same(p, q))).length === 2);
    if (j < 0) continue;
    const pts = [...t.slice(0, 3), ...tris.splice(j, 1)[0].slice(0, 3)];
    const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k])));
    const hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])));
    const rows = Math.max(1, Math.round((hi[1] - lo[1]) / 0.26));
    const dy = (hi[1] - lo[1]) / rows;
    const off = t[3].map((v) => v * 0.006);
    for (let r = 0; r < rows; r++) {
      const [y0, y1] = [lo[1] + dy * (r + (rows > 1 ? 0.12 : 0)), lo[1] + dy * (r + (rows > 1 ? 0.88 : 1))];
      out.push([[lo[0], y0, lo[2]], [hi[0], y0, hi[2]], [hi[0], y1, hi[2]], [lo[0], y1, lo[2]]].map((p) => p.map((v, k) => v + off[k])));
    }
  }
  panes.set(name, out);
  return out;
}

const LOW = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'].map((k) => `city/building-${k}`);
const HIGH = ['building-m', 'building-n', 'building-skyscraper-a', 'building-skyscraper-b', 'building-skyscraper-c', 'building-skyscraper-d', 'building-skyscraper-e'].map((k) => `city/${k}`);
export const WORLD_MODELS = [...LOW, ...HIGH, 'city/detail-parasol-a', 'city/detail-awning-wide', 'roads/light-curved', 'roads/electricity-pole-single', 'roads/dumpster'];

const MOUNTAIN = [[-1.0, 0.05], [-0.8, 0.1], [-0.62, 0.075], [-0.45, 0.15], [-0.3, 0.12], [-0.16, 0.19], [-0.05, 0.225], [0.07, 0.17], [0.2, 0.12], [0.36, 0.16], [0.5, 0.1], [0.7, 0.13], [0.86, 0.07], [1.0, 0.05]];

// Poly Haven의 HDRI 하늘 석 장. 모든 무대가 함께 쓴다
const PANO = { dayMap: { value: null }, duskMap: { value: null }, snowMap: { value: null } };
export const loadSkies = () => Promise.all([['dayMap', 'day'], ['duskMap', 'sunset'], ['snowMap', 'snow']].map(async ([k, name]) => {
  const t = await new THREE.TextureLoader().loadAsync(`assets/sky/${name}.webp`);
  t.wrapS = THREE.RepeatWrapping;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  PANO[k].value = t;
}));
const SUN_AT = [0.5947, 0.6655, 0.6025]; // 그림에서 해가 있는 가로 자리

// 해가 기울면 길 앞쪽 낮은 곳으로 내려간다. HDRI의 해가 늘 조명 방향에 오도록 하늘을 돌린다
const SUNSET = new THREE.Vector3(0.16, 0.27, -0.95).normalize();
export function moveSun(world, dusk) {
  world.high ||= world.sun.clone();
  world.sun.copy(world.high).lerp(SUNSET, THREE.MathUtils.smoothstep(dusk, 0, 0.8)).normalize();
  const at = (v) => 0.5 + Math.atan2(v.z, v.x) / (Math.PI * 2);
  world.sky.userData.turn.value.set(SUN_AT[0] - at(world.high), SUN_AT[1] - at(SUNSET), SUN_AT[2] - at(world.sun));
}

export function buildSky(scene, sun, city = true) {
  const sky = new THREE.Group();
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(480, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sun: { value: sun }, dusk: { value: 0 }, rain: { value: 0 }, night: { value: 0 }, snow: { value: 0 }, lin: { value: 0 }, turn: { value: new THREE.Vector3() }, ...PANO },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 sun, turn; uniform float dusk, rain, night, snow, lin; uniform sampler2D dayMap, duskMap, snowMap;
        // HDRI의 위쪽 절반. 밝기를 x/(1+x)로 눌러 담아 두었으므로 되돌린다
        vec3 pano(sampler2D map, vec3 n, float turn){ vec3 c = pow(texture2D(map, vec2(atan(n.z, n.x) / 6.2831853 + .5 + turn, clamp(1. - acos(clamp(n.y, 0., 1.)) / 1.5707963, .002, .998))).rgb, vec3(2.2)); return c / (1.004 - c); }
        void main(){
          vec3 n = normalize(d); float h = max(n.y, 0.);
          vec3 c = pano(dayMap, n, turn.x) * vec3(1.5, 1.75, 1.9) + vec3(1., .82, .62) * .3 * exp(-h * 9.);
          c = mix(c, pano(duskMap, n, turn.y) * vec3(1.05, .8, .78), smoothstep(0., .8, dusk));
          c = mix(c, pano(snowMap, n, turn.z) * vec3(.86, .88, .92), snow);
          c = mix(c, pow(mix(vec3(.50, .54, .62), vec3(.30, .34, .44), smoothstep(0., .5, h)) * (1. - dusk * .5), vec3(2.2)) * 1.3, rain);
          vec3 dark = pow(mix(vec3(.17, .20, .34), vec3(.03, .05, .13), smoothstep(0., .45, h)), vec3(2.2)) * 1.1;
          vec3 q = floor(n * 90.); float s = fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          dark += vec3(.9, .92, 1.) * step(.9975, s) * smoothstep(.1, .35, h) * (1. - smoothstep(.12, .42, length(fract(n * 90.) - .5))) * (1. - lin);
          c = mix(c, dark, night);
          if (lin > 0.) { // 환경광: 지평선 언저리는 건물과 산이, 아래는 땅이 가려 어둡다
            float roof = .1 + .07 * sin(atan(n.z, n.x) * 9.) + .05 * sin(atan(n.z, n.x) * 23.);
            c = mix(min(c, 24.), min(c, 2.) * vec3(.2, .22, .26) + .03, smoothstep(.03, -.03, n.y - roof));
            gl_FragColor = vec4(c, 1.); return; }
          c = 1. - exp(-c * 1.15);
          gl_FragColor = vec4(pow(c, vec3(1. / 2.2)), 1.);
        }`,
    }),
  );
  sky.add(dome);
  // 남산 실루엣과 타워
  const b = new Builder();
  const R = 440;
  const at = (a, y, r = R) => [Math.sin(a) * r, y, -Math.cos(a) * r];
  // 한 바퀴를 두르도록 능선을 앞뒤로 두 번 놓는다
  for (const turn of [0, Math.PI]) for (const [layer, color, rise] of [[0, '#b9b3c4', 1.25], [1, '#8f9bb8', 0.85]]) for (let i = 0; i < MOUNTAIN.length - 1; i++) {
    const [a0, h0] = MOUNTAIN[layer ? MOUNTAIN.length - 1 - i : i];
    const [a1, h1] = MOUNTAIN[layer ? MOUNTAIN.length - 2 - i : i + 1];
    const r = R - layer * 25; // 두 능선이 같은 거리에서 겹쳐 깨지지 않게 한다
    const p = (a, y) => at(a * (Math.PI / 2) + turn, y, r);
    b.quad(p(a0, -60), p(a1, -60), p(a1, h1 * R * rise), p(a0, h0 * R * rise), color);
  }
  if (city) {
  const top = 0.225 * R * 1.25;
  const ta = -0.05 * (Math.PI / 2);
  const tm = mat(...at(ta, top - 6), -ta);
  b.at(tm).box(0, 0, 0, 5, 40, 4, '#9a93aa', 0.6, 0.6).box(0, 38, 0, 15, 9, 10, '#8d86a0', 0.8, 0.8).box(0, 47, 0, 2, 34, 2, '#b86f63', 0.4, 0.4);
  }
  const far = new THREE.Mesh(b.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  sky.add(far);
  const { dusk, rain, night, snow, lin, turn } = dome.material.uniforms;
  sky.userData = { dusk, rain, night, snow, lin, turn, far };
  sky.traverse((o) => { o.frustumCulled = false; o.renderOrder = -1; });
  scene.add(sky);
  return sky;
}

let roadTex;
let signTex;
export const signTexture = () => (signTex ||= signAtlas());
let signGlow; // 밤에는 간판 바탕보다 글자가 밝다
export const signLight = () => (signGlow ||= emissiveOf(signTexture(), 150, 235, 0.3));
let roadGlow;
export function buildWorld(scene, models, path, town = 0) {
  const look = TOWNS[town];
  const { crossings } = ORDERS.find((o) => o.town === town);
  const root = new THREE.Group();
  scene.add(root);
  scene = root;
  const end = path.lap(1);
  const rand = rng(look.seed);
  const pick = (a) => a[Math.floor(rand() * a.length)];
  const sun = new THREE.Vector3(0.42, 0.78, -0.4).normalize();
  const sky = buildSky(scene, sun);
  const fog = new THREE.Fog('#f0cdb0', 90, 360);

  const tile = new THREE.Group(); // 반복되는 0~LEN 구간
  const rest = new THREE.Group(); // 배달 모드에서만 보이는 앞뒤와 도착 지점
  scene.add(tile, rest);
  const roadMat = new THREE.MeshLambertMaterial({ map: roadTex ||= roadTexture(), emissive: '#ffffff', emissiveMap: roadGlow ||= emissiveOf(roadTex, 190, 230), emissiveIntensity: 0 });
  weather(roadMat, [CURB, 3.4]);
  for (const [s0, s1, parent] of [[-BACK, 0, scene], [0, LEN, tile], [LEN, LEN + AHEAD - 6, rest]]) {
    const road = new THREE.Mesh(ribbon(path, s0, s1, -CURB, CURB, 0, 0, 3, 12), roadMat);
    road.receiveShadow = true;
    parent.add(road);
  }

  signTexture();
  // 해가 지면 간판과 가게가 켜진다
  const signMat = new THREE.MeshLambertMaterial({ map: signTex, vertexColors: true, emissive: '#ffffff', emissiveMap: signLight(), emissiveIntensity: 0.22 });

  // 건물, 벽 색 조합을 미리 만들어 둔다
  const walls = {};
  const tinted = (name) => { const k = Math.floor(rand() * WALLS.length); return (walls[name + k] ||= tintWalls(models[name], WALLS[k])); };
  const leaf = look.leaf.map((hex) => new THREE.Color(hex).multiplyScalar(1.5));

  const lamp = rng(look.seed + 1); // 불 켜진 창은 따로 뽑아 거리 배치가 바뀌지 않게 한다
  const LAMP = ['#ffd58a', '#ffc56b', '#ffe6b8', '#ffb052', '#cfe4ff'];
  const chunks = new Map();
  const chunk = (s) => {
    const k = Math.floor(s / 90);
    if (!chunks.has(k)) chunks.set(k, { b: new Builder(), solid: new Builder(), shade: new Builder(), lit: new Builder(), back: new Builder(), signs: new Builder(), trees: [] });
    return chunks.get(k);
  };
  const S1 = LEN + AHEAD - 40;
  const crossAt = (s, m) => crossings.some((c) => Math.abs(c.s - s) < m);

  // 보도와 연석
  for (let s = -BACK; s < S1; s += 6) {
    if (crossAt(s + 3, 9)) continue;
    const { b } = chunk(s);
    b.at(new THREE.Matrix4());
    const e = s + 6;
    for (const d of [1, -1]) {
      const strip = (x0, x1, y0, y1, color) => {
        const q = [path.point(s, x0 * d, y0), path.point(s, x1 * d, y1), path.point(e, x1 * d, y1), path.point(e, x0 * d, y0)];
        if (d < 0) q.reverse();
        b.quad(...q, color);
      };
      strip(CURB, CURB, 0, 0.16, '#c9ccd2');
      strip(CURB, CURB + 0.3, 0.16, 0.16, '#dfe1e4');
      strip(CURB + 0.3, 14.4, 0.16, 0.16, Math.round(s / 6) % 2 ? '#b9a79a' : '#c2b1a3');
      strip(12, 12.35, 0.175, 0.175, '#e9b92c'); // 점자 블록
      strip(14.4, 70, 0.1, 0.1, '#a39c98');
    }
  }

  // 교차로
  for (const c of crossings) {
    const { b } = chunk(c.s);
    b.at(new THREE.Matrix4());
    const flat = (s0, s1, x0, x1, y, color) => b.quad(path.point(s0, x0, y), path.point(s0, x1, y), path.point(s1, x1, y), path.point(s1, x0, y), color);
    flat(c.s - 9, c.s + 9, -100, 100, 0.025, '#6b6f7b');
    // 모퉁이를 도는 바퀴 자국, 맨홀, 가로지르는 차의 유도선
    const mark = (x, z, r, a0, a1, wide, y, color) => {
      for (let k = 0; k < 8; k++) {
        const [t, u] = [k, k + 1].map((n) => a0 + ((a1 - a0) * n) / 8);
        const at = (a, q) => path.point(c.s + z + Math.sin(a) * q, x + Math.cos(a) * q, y);
        b.quad(at(t, r), at(t, r + wide), at(u, r + wide), at(u, r), color);
      }
    };
    for (const [x, z, a] of [[9.2, 9, Math.PI], [-9.2, 9, Math.PI * 1.5], [-9.2, -9, 0], [9.2, -9, Math.PI / 2]]) for (const r of [4.4, 6.1]) mark(x, z, r, a, a + Math.PI / 2, 0.32, 0.034, '#5f636f');
    for (const d of [-1, 1]) for (const r of [1.6, 3.2]) flat(c.s + d * r - 0.16, c.s + d * r + 0.16, -90, 90, 0.032, '#626672');
    for (const [x, z] of [[2.6, 3.9], [-5.4, -4.6]]) { mark(x, z, 0, 0, Math.PI * 2, 0.5, 0.038, '#4c505c'); mark(x, z, 0.36, 0, Math.PI * 2, 0.06, 0.042, '#7d818d'); }
    for (let x = -8; x < 8; x += 2.2) flat(c.s - 0.08, c.s + 0.08, x, x + 1.1, 0.04, '#d9dce2');
    for (const d of [-1, 1]) {
      flat(c.s + d * 9 - 2, c.s + d * 9 + 2, -CURB, CURB, 0.03, '#6b6f7b');
      for (let x = -8.6; x < 8.6; x += 1.15) flat(c.s + d * 9 - 1.7, c.s + d * 9 + 1.7, x, x + 0.6, 0.045, '#f2f4f7');
      flat(c.s + d * 12.2 - 0.2, c.s + d * 12.2 + 0.2, d > 0 ? -6.8 : 0.2, d > 0 ? -0.2 : 6.8, 0.045, '#f2f4f7');
      for (let x = 14; x < 100; x += 7) flat(c.s - 0.1, c.s + 0.1, d * x - 1.8, d * x + 1.8, 0.045, '#ffc21a');
    }
    // 교차로 안쪽 길가 건물
    for (const side of [-1, 1]) for (const d of [-1, 1]) for (let x = 27; x < 85; x += 15) {
      const g = tinted(pick(LOW));
      chunk(c.s).solid.at(path.matrix(c.s + d * 18, side * x, 0, d > 0 ? 0 : Math.PI, 10)).add(g);
    }
    b.at(new THREE.Matrix4());
  }

  // 건물과 간판
  // 교차로 쪽으로 드러난 옆벽에도 가게를 낸다. d는 교차로에서 본 앞(+1)과 뒤(-1)
  const cornerShop = (at, d, side, depth) => {
    const { b, signs } = chunk(at);
    const m = path.matrix(at, side * (14.4 + depth / 2), 0.1, d > 0 ? 0 : Math.PI);
    b.at(m); signs.at(m);
    const shop = Math.floor(lamp() * SHOPS.length);
    const bw = Math.min(depth * 0.8, 7.4);
    for (const [x, y, w, h, uv] of [[-depth * 0.21, 0.12, depth * 0.36, 2.75, frontUV(frontOf(SHOPS[shop]))], [depth * 0.21, 0.12, depth * 0.36, 2.75, frontUV(frontOf(SHOPS[shop]))], [0, 3.05, bw, bw / 4.6, shopUV(shop)]]) {
      b.box(x, y - 0.06, 0.04, w + 0.14, h + 0.12, 0.22, '#3b3f4b');
      signs.quad([x - w / 2, y, 0.19], [x + w / 2, y, 0.19], [x + w / 2, y + h, 0.19], [x - w / 2, y + h, 0.19], '#ffffff', uv);
    }
  };
  for (const side of [1, -1]) {
    let last = null; // 바로 앞 건물의 끝과 깊이
    let corner = false;
    let s = -90;
    while (s < S1 - 20) {
      const tall = rand() < look.tall;
      const name = pick(tall ? HIGH : LOW);
      const scale = tall ? 10.5 : 9.6;
      const bb = models[name].boundingBox;
      const w = (bb.max.x - bb.min.x) * scale;
      const depth = (bb.max.z - bb.min.z) * scale;
      const h = (bb.max.y - bb.min.y) * scale;
      const mid = s + w / 2;
      const c = crossings.find((k) => mid + w / 2 > k.s - 11.5 && mid - w / 2 < k.s + 11.5);
      if (c) { if (last) cornerShop(last[0], -1, side, last[1]); corner = true; s = c.s + 11.6; continue; }
      // 반복 구간의 이음매에 걸치는 건물은 두지 않는다
      const seam = [0, LEN].find((k) => s < k - 0.01 && s + w > k);
      if (seam !== undefined) { s = seam; continue; }
      const { b, solid, shade, lit, back, signs } = chunk(mid);
      if (corner) cornerShop(s, 1, side, depth);
      corner = false;
      last = [s + w, depth];
      const face = 14.4;
      const yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2;
      const m = path.matrix(mid, side * (face + depth / 2), 0.1, yaw);
      const cx = (bb.max.x + bb.min.x) / 2;
      const cz = (bb.max.z + bb.min.z) / 2;
      const mm = m.clone().multiply(mat(-cx * scale, 0, -cz * scale, 0, scale));
      solid.at(mm).add(tinted(name));
      lit.at(mm);
      for (const q of panesOf(name, models[name])) if (lamp() < 0.5) lit.quad(...q, LAMP[Math.floor(lamp() * LAMP.length)]);
      shade.at(m).box(0, 0, 0, w - 0.3, h - 0.2, depth - 0.3, '#ffffff');
      // 뒤쪽 스카이라인
      if (rand() < 0.5) back.at(path.matrix(mid, side * (face + depth + 16 + rand() * 14), 0, yaw, 10 + rand() * 2)).add(tinted(pick(HIGH)));

      signs.at(m);
      b.at(m);
      const zf = depth / 2 + 0.12;
      const board = (x, y, bw, bh, uv, thick = 0.22) => {
        b.box(x, y - 0.06, zf - thick / 2 + 0.03, bw + 0.14, bh + 0.12, thick, '#3b3f4b');
        signs.quad([x - bw / 2, y, zf + 0.06], [x + bw / 2, y, zf + 0.06], [x + bw / 2, y + bh, zf + 0.06], [x - bw / 2, y + bh, zf + 0.06], '#ffffff', uv);
      };
      const bw = Math.min(w * 0.82, 7.4);
      const fw = Math.min(w * 0.4, 4.4);
      const shop = Math.floor(rand() * SHOPS.length);
      for (const x of [-w * 0.22, w * 0.22]) board(x, 0.12, fw, 2.75, frontUV(frontOf(SHOPS[shop])));
      board(0, 3.05, bw, bw / 4.6, shopUV(shop));
      if (h > 9 && rand() < 0.6) board((rand() - 0.5) * (w - 5.4), 6.9, 4.8, 1.15, shopUV(Math.floor(rand() * SHOPS.length)));
      // 다가오는 쪽에서 보이는 돌출 간판
      const blades = Math.min(1 + Math.floor(rand() * 2.4), Math.max(1, Math.floor((h - 5.2) / 3.2))); // 지붕 위로 솟지 않게
      for (let i = 0; i < blades; i++) {
        const bx = (i % 2 ? 1 : -1) * (w / 2 - 0.5);
        const y = 4.6 + i * 3.2 + rand() * 0.6;
        const uv = bladeUV(Math.floor(rand() * BLADES.length));
        const z0 = zf + 0.25;
        b.box(bx, y - 0.08, z0 + 0.45, 0.2, 3.36, 1.06, '#3b3f4b');
        for (const f of [-1, 1]) {
          const X = bx + f * 0.115;
          const za = z0 - 0.02 + (f > 0 ? 0.94 : 0);
          const zb = z0 - 0.02 + (f > 0 ? 0 : 0.94);
          signs.quad([X, y, za], [X, y, zb], [X, y + 3.2, zb], [X, y + 3.2, za], '#ffffff', uv);
        }
      }
      if (rand() < 0.25) b.at(path.matrix(mid + rand() * 3, side * 13.2, 0.16, 0, 5)).add(models['city/detail-parasol-a']);
      if (rand() < 0.2) b.at(path.matrix(mid + 3, side * 13.6, 0.16, yaw, 9)).add(models['roads/dumpster']);
      s += w + 0.5 + rand() * 1.5;
    }
  }

  // 은행나무, 가로등, 전봇대와 전선
  const dirt = '#8a6f5c';
  for (const side of [1, -1]) {
    let i = 0;
    for (let s = -84; s < S1; s += 12.5, i++) {
      if (crossAt(s, 13) || (side > 0 && s > -8 && s < 8)) continue; // 출발할 때 카메라를 가리는 나무는 뺀다
      const { b, lit, trees } = chunk(s);
      const wide = 0.9 + rand() * 0.25;
      const color = leaf[Math.floor(rand() * 4)];
      const sc = 4.6 + rand() * 1.6;
      b.at(path.matrix(s, side * 11, 0.1)).box(0, 0.05, 0, 1.3, 0.05, 1.3, dirt);
      trees.push({ kind: 'oak', color, m: path.matrix(s, side * 11, 0.1, rand() * 6, sc * 1.5 * wide, sc * 1.5, sc * 1.5 * wide) });
      if (i % 3 === 1) {
        const yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2;
        b.at(path.matrix(s + 6, side * 9.75, 0.16, yaw, 12)).add(models['roads/light-curved']);
        lit.at(path.matrix(s + 6, side * 9.75, 0.16, yaw)).box(0, 7.5, -1.9, 0.42, 0.1, 0.9, '#fff0c8');
      }
    }
    let prev = null;
    for (let s = -70; s < S1; s += 34) {
      const at = crossAt(s, 14) ? s + 17 : s;
      const { b } = chunk(at);
      b.at(path.matrix(at, side * 13.7, 0.1)).box(0, 0, 0, 0.32, 9.4, 0.32, '#9d9a97', 0.7, 0.7).box(0, 8.4, 0, 2, 0.14, 0.14, '#6b6764').box(0, 7.6, 0, 1.5, 0.14, 0.14, '#6b6764').box(0.35, 6.4, 0, 0.5, 0.9, 0.5, '#7f858c');
      const ends = [[-0.9, 8.6], [0, 8.6], [0.9, 8.6], [-0.6, 7.75], [0.6, 7.75]].map(([o, y]) => path.point(at, side * 13.7 + o, y));
      if (prev) {
        b.at(new THREE.Matrix4());
        ends.forEach((e, k) => {
          const a = prev[k];
          const mid = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2 - 0.7 - k * 0.12, (a[2] + e[2]) / 2];
          for (const [p, q] of [[a, mid], [mid, e]]) {
            const w = 0.045;
            b.quad([p[0], p[1] - w, p[2]], [q[0], q[1] - w, q[2]], [q[0], q[1] + w, q[2]], [p[0], p[1] + w, p[2]], '#2b2d38');
            b.quad([q[0], q[1] - w, q[2]], [p[0], p[1] - w, p[2]], [p[0], p[1] + w, p[2]], [q[0], q[1] + w, q[2]], '#2b2d38');
          }
        });
      }
      prev = ends;
    }
  }

  // 공사 구간 바닥
  const zoneFloor = ORDERS.map((job) => {
    const b = new Builder().at(new THREE.Matrix4());
    const r = rng(7);
    // 걷어 낸 아스팔트의 어두운 턱, 흙, 바퀴 자국, 흙덩이
    const strip = (s, e, x0, x1, y, color) => b.quad(path.point(s, x0, y), path.point(s, x1, y), path.point(e, x1, y), path.point(e, x0, y), color);
    for (const [s0, s1] of job.zones) {
      strip(s0 + 2.6, s0 + 3.1, 3.9, 8.95, 0.032, '#3a3b45');
      strip(s1 - 1.1, s1 - 0.6, 3.9, 8.95, 0.032, '#3a3b45');
      for (let s = s0 + 3; s < s1 - 1; s += 3) {
        const e = Math.min(s1 - 1, s + 3);
        strip(s, e, 3.9, 8.95, 0.03, '#3a3b45');
        strip(s, e, 4.2, 8.9, 0.036, ['#8d6a4b', '#866346', '#947151'][Math.floor(r() * 3)]);
        for (const x of [5.3, 7.2]) for (let k = 0; k < 4; k++) if (s + k * 0.75 + 0.4 < e) strip(s + k * 0.75, s + k * 0.75 + 0.4, x, x + 0.45, 0.044, '#6f5139');
        for (let k = 0; k < 5; k++) { const q = 0.12 + r() * 0.3; b.at(path.matrix(s + r() * (e - s), 4.4 + r() * 4.3, 0.02, r() * 3)).box(0, 0, 0, q, q * 0.6, q * 0.9, ['#7a5a3e', '#a07c58'][k % 2], 0.6, 0.6); }
        b.at(new THREE.Matrix4());
      }
    }
    return new THREE.Mesh(b.build(), flatMaterial);
  });

  // 배달지 아치
  const fin = chunk(LEN).b;
  for (const d of [-1, 1]) fin.at(path.matrix(LEN, d * 9.7)).box(0, 0, 0, 0.7, 7.6, 0.7, '#0b5fb0');
  for (let i = 0; i < 24; i++) for (let k = 0; k < 3; k++) {
    const x = -CURB + (i * CURB * 2) / 24;
    fin.at(new THREE.Matrix4()).quad(path.point(LEN + k, x, 0.05), path.point(LEN + k, x + (CURB * 2) / 24, 0.05), path.point(LEN + k + 1, x + (CURB * 2) / 24, 0.05), path.point(LEN + k + 1, x, 0.05), (i + k) % 2 ? '#f4f6fa' : '#23263a');
  }
  const banner = new THREE.Mesh(new THREE.BoxGeometry(20, 2.3, 0.4), [0, 0, 0, 0, 1, 1].map((f) => (f
    ? new THREE.MeshBasicMaterial({ map: canvasTexture(1024, 118, (x, w, h) => { x.fillStyle = '#0b5fb0'; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 5; x.strokeRect(8, 8, w - 16, h - 16); x.fillStyle = '#fff'; x.font = '84px "Do Hyeon"'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('배달 도착', w / 2, h / 2 + 6); }) })
    : new THREE.MeshLambertMaterial({ color: '#0b5fb0' }))));
  banner.geometry.groups.forEach((g) => { g.materialIndex = g.materialIndex >= 4 ? 4 : 0; });
  path.place(banner, LEN, 0, 6.6);
  rest.add(banner, ...zoneFloor);

  const litMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide });
  const shadeMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  for (const [k, { b, solid, shade, lit, back, signs, trees }] of chunks) {
    const parent = k < 0 ? scene : k < LEN / 90 ? tile : rest;
    const mesh = new THREE.Mesh(b.build(), flatMaterial);
    mesh.castShadow = mesh.receiveShadow = true;
    // 건물 그림자는 겉모양만 닮은 상자가 대신 드리워 그릴 양을 줄인다
    const town = new THREE.Mesh(solid.build(), flatMaterial);
    town.receiveShadow = true;
    const box = new THREE.Mesh(shade.build(), shadeMat);
    box.castShadow = true;
    const group = new THREE.Group();
    group.userData.k = k;
    group.add(mesh, town, box, new THREE.Mesh(lit.build(), litMat), new THREE.Mesh(back.build(), flatMaterial), new THREE.Mesh(signs.build(), signMat));
    plantTrees(trees, group);
    parent.add(group);
  }

  // 신호등
  const lampGeo = new THREE.CircleGeometry(0.2, 16);
  const lights = crossings.map((c) => {
    const g = new THREE.Group();
    const b = new Builder();
    b.box(9.9, 0, 0, 0.26, 6.6, 0.26, '#6f747e').box(6, 6.2, 0, 8, 0.18, 0.18, '#6f747e').box(3.4, 5.85, 0, 2.5, 0.75, 0.35, '#23263a').box(-9.9, 0, 0, 0.26, 4, 0.26, '#6f747e');
    const m = new THREE.Mesh(b.build(), flatMaterial);
    m.castShadow = true;
    g.add(m);
    const lamps = ['#ff3b30', '#ffc21a', '#35d07f'].map((color, i) => {
      const l = new THREE.Mesh(lampGeo, new THREE.MeshBasicMaterial({ color }));
      l.position.set(2.6 + i * 0.8, 6.22, 0.19);
      l.userData.on = new THREE.Color(color);
      g.add(l);
      return l;
    });
    path.place(g, c.s - 8);
    tile.add(g);
    return (state) => lamps.forEach((l, i) => l.material.color.copy(l.userData.on).multiplyScalar(['red', 'yellow', 'green'][i] === state ? 1 : 0.13));
  });

  // 가로등 불빛이 도로에 떨어진 자리
  const glowB = new Builder();
  for (let s = 12.5 - 84 + 6 + 75; s < LEN; s += 37.5) for (const d of [-1, 1]) if (!crossAt(s, 13)) {
    const q = [path.point(s - 6, d * 6.5 - 5, 0.052), path.point(s - 6, d * 6.5 + 5, 0.052), path.point(s + 6, d * 6.5 + 5, 0.052), path.point(s + 6, d * 6.5 - 5, 0.052)];
    glowB.at(new THREE.Matrix4()).quad(...q, '#ffb45e');
  }
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffb45e', alphaMap: shadowBlob.alphaMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Mesh(glowB.build(), glowMat);
  tile.add(glow);

  // 젖은 길: 가게 불빛이 길게 번지고 군데군데 물이 고인다
  const wetB = new Builder().at(new THREE.Matrix4());
  const dug = (s, x) => x > 3 && ORDERS.some((o) => o.town === town && o.zones.some(([s0, s1]) => s > s0 - 3 && s < s1 + 3)); // 흙바닥은 불빛을 비추지 않는다
  const smear = (s, x, ds, dx, color) => dug(s, x) || wetB.quad(path.point(s - ds, x - dx, 0.056), path.point(s - ds, x + dx, 0.056), path.point(s + ds, x + dx, 0.056), path.point(s + ds, x - dx, 0.056), color);
  for (let s = 6; s < LEN - 6; s += 5.5) for (const d of [-1, 1]) if (!crossAt(s, 12)) {
    smear(s, d * (6.4 + rand()), 1.1 + rand(), 3.4 + rand() * 2, pick(['#ff9a5a', '#ffd9a0', '#ff5a4a', '#6fa8ff', '#ffc84a', '#7fe0b0']));
    if (rand() < 0.4) smear(s + rand() * 5, (rand() - 0.5) * 14, 1 + rand() * 2.2, 0.6 + rand() * 0.9, '#8fa3c0');
  }
  const wet = new THREE.Mesh(wetB.build(), new THREE.MeshBasicMaterial({ vertexColors: true, alphaMap: shadowBlob.alphaMap, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }));
  tile.add(wet);

  // 지오메트리를 공유하는 복사본 둘을 자전거 위치에 맞춰 옮겨 놓는다
  const next = tile.clone();
  scene.add(next);
  const put = (t, k) => { const p = path.lap(k); t.position.set(p.x, p.y, p.z); t.rotation.y = -p.h; };
  function update(s, loop, dusk = 0, rain = false, job = ORDERS[0], night = 0) {
    zoneFloor.forEach((d, i) => { d.visible = ORDERS[i] === job; });
    wet.visible = rain;
    roadMat.color.set(rain ? '#7d8798' : '#ffffff');
    roadMat.emissiveIntensity = Math.max(0, dusk - 0.4) * 0.2 + night * 0.25; // 전조등을 받은 차선
    if (rain) dusk = Math.max(dusk, 0.6);
    signMat.emissiveIntensity = 0.22 + dusk * 0.95;
    glow.visible = litMat.visible = dusk > 0.25;
    litMat.opacity = Math.min(1, dusk * 1.6 - 0.2);
    glowMat.opacity = Math.max(0, dusk - 0.35) * 0.9;
    rest.visible = !loop;
    next.visible = loop;
    next.children.at(-1).visible = false; // 비는 배달에만 온다
    next.children.at(-2).visible = glow.visible;
    const k = loop ? Math.max(0, Math.floor(s / LEN)) : 0;
    const back = loop && k > 0 && s - k * LEN < 100; // 막 넘어온 직후에는 지나온 구간을 남겨 둔다
    put(tile, k);
    sky.userData.far.rotation.y = loop ? -end.h * (s / LEN) : 0; // 바퀴마다 길이 조금씩 돌아도 남산이 앞에 남는다
    if (loop) put(next, back ? k - 1 : k + 1);
    // 안개 너머 구간은 그리지 않는다
    const cull = (group, base) => { for (const o of group.children) if (o.userData.k !== undefined) { const d = base + o.userData.k * 90 - s; o.visible = d > -200 && d < 330; showTrees(o, Math.max(d, -90 - d)); } };
    cull(tile, k * LEN);
    cull(rest, 0);
    cull(next, (back ? k - 1 : k + 1) * LEN);
  }
  // 길과 간판 그림은 다음 거리가 다시 쓴다
  const dispose = () => {
    root.traverse((o) => o.geometry?.dispose());
    banner.material.forEach((m) => m.map?.dispose());
    sky.children.forEach((o) => o.material.dispose());
  };
  return { seed: town, root, fog, sky, sun, lights, path, update, dispose };
}
