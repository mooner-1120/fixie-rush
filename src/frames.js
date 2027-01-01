// 실제로 팔린 픽시와 트랙 프레임. 각도(도)와 길이(mm)는 공개된 지오메트리 표에서 옮겼다(출처는 assets/CREDITS.md).
// hta 헤드각, sta 시트각, cs 체인스테이, drop BB드롭, stack/reach, off 포크 오프셋, st 시트튜브 길이(BB에서 탑튜브 가운데까지)
// 관 단면([폭, 높이] mm)과 포크 모양은 표에 없어 비슷하게 맞춘 것이다. 표에서 못 찾은 값도 CREDITS에 적었다.
import * as THREE from '../vendor/three.js';

export const R = 0.336; // 700C 바퀴 반지름
// box 모난 정도(1 둥근 관, 작을수록 네모), low 시트스테이가 붙는 자리(탑튜브에서 아래로 mm), arch 탑튜브가 휜 높이, cut 뒷바퀴를 따라 파낸 시트튜브
// ride 처음 프레임(후지 페더)에 견준 성능. 게임을 위해 정한 것이다
// tone 부위별 색(paint 고른 색, dark 카본, light 크림, chrome), bands 띠 [관, 시작, 끝, 색], logo는 모델 이름을 이 게임의 글꼴로 쓴 것이고 실제 로고 그림이 아니다
const steel = { tt: [28, 28], dt: [32, 32], seat: [28, 28], stay: [16, 22], seatstay: [14, 14], head: 34, fork: 'curved' };
const alu = { tt: [36, 40], dt: [44, 54], seat: [33, 33], stay: [20, 28], seatstay: [15, 20], head: 44, fork: 'straight' };
const aero = { tt: [32, 40], dt: [34, 72], seat: [27, 56], stay: [18, 30], seatstay: [13, 26], head: 46, fork: 'blade' };
const SANS = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
const SERIF = 'Georgia, "Times New Roman", serif';
export const FRAMES = {
  vigorelli: { name: '치넬리 비고렐리', ride: { accel: 1.06, vmax: 1.03, turn: 1.04 }, hta: 73.5, sta: 74, cs: 392, drop: 50, stack: 520, reach: 401, off: 35, st: 480, ...alu, dt: [50, 74], tt: [40, 46], seatstay: [16, 24], fork: 'blade', box: 0.72, low: 30,
    tone: { fork: 'dark', seat: 'dark' }, bands: [['tt', 0.06, 0.3, 'light'], ['tt', 0.33, 0.36, 'light']], logo: { text: 'VIGORELLI', font: `italic 900 100px ${SANS}`, art: 'slash' } },
  tipo: { name: '치넬리 티포 피스타', ride: { accel: 1.02, vmax: 1, turn: 1.03 }, hta: 73.5, sta: 74.4, cs: 392, drop: 55, stack: 542, reach: 400, off: 35, st: 490, ...alu, dt: [42, 44], tt: [32, 32], box: 0.5, low: 0,
    tone: { fork: 'chrome' }, bands: [['seat', 0.4, 0.62, 'light'], ['dt', 0.05, 0.08, 'light'], ['dt', 0.1, 0.13, 'light']], logo: { text: 'tipo pista', font: `900 100px ${SANS}`, art: 'none' } },
  bianchi: { name: '비앙키 피스타', ride: { accel: 1.03, vmax: 1.01, turn: 1 }, hta: 74, sta: 75.5, cs: 383, drop: 58, stack: 532.9, reach: 411.2, off: 35, ...steel, lugs: 'chrome',
    tone: { fork: 'chrome', stays: 'chrome' }, bands: [['seat', 0.42, 0.66, 'dark']], logo: { text: 'Pista', font: `italic 700 100px ${SERIF}`, art: 'none' } },
  vortex: { name: '엔진11 볼텍스', ride: { accel: 1.05, vmax: 1.08, turn: 1.02 }, hta: 73, sta: 76, cs: 400, drop: 81, stack: 544.3, reach: 392.8, off: 43, st: 483, ...aero, dt: [36, 86], tt: [30, 46], cut: 64, low: 70,
    tone: { fork: 'dark', stays: 'dark', tt: 'dark' }, bands: [], logo: { text: 'VORTEX', font: `900 100px ${SANS}`, art: 'block', gap: 14 } },
  precursa: { name: '돌란 프리커사', ride: { accel: 1.02, vmax: 1.06, turn: 1 }, hta: 74, sta: 75, cs: 400, drop: 52, stack: 539.5, reach: 408, off: 35, st: 500, ...aero, dt: [32, 70], tt: [34, 34], cut: 54, low: 10,
    tone: { fork: 'light', stays: 'light', head: 'light' }, bands: [['seat', 0.62, 0.8, 'light']], logo: { text: 'PRE CURSA', font: `italic 700 100px ${SANS}`, art: 'lines', gap: 18 } },
  lopro: { name: '어피니티 로프로', ride: { accel: 1.07, vmax: 1, turn: 0.99 }, hta: 73.5, sta: 75.5, cs: 385, drop: 55, stack: 511, reach: 381, off: 35, st: 535, ...steel, tt: [32, 32], dt: [35, 35], lugs: 'paint',
    tone: { fork: 'dark' }, bands: [['seat', 0.3, 0.34, 'light'], ['seat', 0.37, 0.41, 'light'], ['seat', 0.44, 0.48, 'light'], ['tt', 0.4, 0.44, 'light']], logo: { text: 'LO PRO', font: `900 100px ${SANS}`, art: 'none', gap: 30 } },
  kissena: { name: '어피니티 키세나', ride: { accel: 1.04, vmax: 1.01, turn: 1.08 }, hta: 75, sta: 74, cs: 391.2, drop: 55, stack: 530.1, reach: 412.9, off: 35, st: 480, ...alu, dt: [48, 64], tt: [38, 44], stay: [22, 32], box: 0.6, low: 60,
    tone: { fork: 'dark', head: 'dark', stays: 'dark' }, bands: [['dt', 0.02, 0.14, 'dark']], logo: { text: 'KISSENA', font: `900 100px ${SANS}`, art: 'checks' } },
  look: { name: '룩 875 매디슨', ride: { accel: 1.05, vmax: 1.05, turn: 1.05 }, hta: 73, sta: 73.5, cs: 380, drop: 50, stack: 510, reach: 410, off: 43, st: 470, ...aero, dt: [44, 80], tt: [44, 34], seat: [32, 46], low: 95,
    tone: { fork: 'light', dt: 'light', seat: 'dark' }, bands: [['tt', 0.62, 0.8, 'dark']], logo: { text: '875 madison', font: `900 100px ${SANS}`, art: 'dots' } },
  langster: { name: '스페셜라이즈드 랭스터 프로', ride: { accel: 1.03, vmax: 1.03, turn: 1.03 }, hta: 73, sta: 74, cs: 385, drop: 52.5, stack: 518, reach: 390, off: 45, st: 405, ...alu, dt: [50, 60], tt: [40, 46], arch: 26, low: 45,
    tone: { fork: 'dark' }, bands: [['tt', 0.02, 0.22, 'dark'], ['seat', 0.02, 0.3, 'dark']], logo: { text: 'LANGSTER PRO', font: `italic 900 100px ${SANS}`, art: 'speed' } },
  histogram: { name: '치넬리 매시 히스토그램', ride: { accel: 1.06, vmax: 1.02, turn: 1.06 }, hta: 75, sta: 76, cs: 388, drop: 54, stack: 534, reach: 395.9, off: 35, st: 490, ...alu, dt: [46, 72], tt: [38, 46], box: 0.55, cut: 54, low: 40,
    tone: { fork: 'dark', seat: 'dark' }, bands: [['tt', 0.7, 0.96, 'dark']], logo: { text: 'HISTOGRAM', font: `900 100px ${SANS}`, art: 'bars' } },
  tk2: { name: '펠트 TK2', ride: { accel: 1.05, vmax: 1.04, turn: 1.05 }, hta: 75, sta: 74, cs: 395, drop: 55, stack: 516, reach: 392, off: 30, st: 471, ...alu, dt: [38, 76], tt: [32, 48], cut: 56, low: 50, fork: 'blade',
    tone: { fork: 'dark', tt: 'dark' }, bands: [['dt', 0.02, 0.12, 'dark']], logo: { text: 'TK2', font: `italic 900 100px ${SANS}`, art: 'lines', gap: 16 } },
  tr02: { name: 'BMC 트랙머신 02', ride: { accel: 1.03, vmax: 1.05, turn: 1.01 }, hta: 73, sta: 73.5, cs: 390, drop: 58, stack: 525, reach: 402, off: 43, st: 470, ...aero, dt: [44, 70], tt: [40, 38], box: 0.7, low: 130,
    tone: { fork: 'paint', stays: 'dark', seat: 'dark' }, bands: [['tt', 0.04, 0.2, 'light']], logo: { text: 'TR02', font: `900 100px ${SANS}`, art: 'block', gap: 24 } },
  allez: { name: '스페셜라이즈드 알레 스프린트 트랙', ride: { accel: 1.06, vmax: 1.04, turn: 1.03 }, hta: 74, sta: 75, cs: 400, drop: 59, stack: 527, reach: 394, off: 44, st: 455, ...alu, dt: [52, 80], tt: [42, 48], box: 0.75, cut: 46, low: 75, fork: 'blade',
    tone: { fork: 'dark', stays: 'light' }, bands: [['dt', 0, 0.1, 'light'], ['seat', 0, 0.16, 'light']], logo: { text: 'ALLEZ SPRINT', font: `italic 900 100px ${SANS}`, art: 'speed' } },
  t4: { name: '서벨로 T4', ride: { accel: 1.02, vmax: 1.08, turn: 1 }, hta: 72.5, sta: 75, cs: 380, drop: 60, stack: 516, reach: 433, off: 44.2, st: 500, ...aero, dt: [40, 94], tt: [30, 44], cut: 66, low: 30,
    tone: { fork: 'light', stays: 'light', tt: 'light' }, bands: [['seat', 0.72, 0.9, 'light']], logo: { text: 'T4', font: `900 100px ${SANS}`, art: 'slash', gap: 10 } },
  electron: { name: '아르곤 18 일렉트론 프로', ride: { accel: 1.04, vmax: 1.07, turn: 1.01 }, hta: 72.7, sta: 76, cs: 375, drop: 55, stack: 514, reach: 425, off: 43, st: 465, ...aero, dt: [30, 98], tt: [24, 58], seat: [24, 60], seatstay: [11, 30], cut: 72, low: 115,
    tone: { fork: 'dark', head: 'dark', stays: 'dark' }, bands: [['tt', 0.55, 0.6, 'light'], ['tt', 0.64, 0.66, 'light']], logo: { text: 'ELECTRON', font: `italic 900 100px ${SANS}`, art: 'zig' } },
  t1: { name: '트렉 T1', ride: { accel: 1.04, vmax: 1.02, turn: 1.02 }, hta: 74, sta: 74.5, cs: 387, drop: 48, stack: 541, reach: 400, off: 35, ...alu, dt: [52, 54], tt: [40, 42], box: 0.9, low: 15,
    tone: { fork: 'light', head: 'light' }, bands: [['dt', 0.9, 1, 'light'], ['tt', 0.9, 1, 'light']], logo: { text: 'T1', font: `900 100px ${SANS}`, art: 'speed' } },
  omnium: { name: '자이언트 옴니엄', ride: { accel: 1.03, vmax: 1.02, turn: 1.02 }, hta: 74, sta: 74.5, cs: 400, drop: 55, stack: 539, reach: 401, off: 40, st: 480, ...alu, dt: [46, 64], tt: [36, 42], arch: 15, low: 30,
    tone: { fork: 'dark', stays: 'dark' }, bands: [['seat', 0.5, 0.95, 'dark'], ['tt', 0.02, 0.12, 'dark']], logo: { text: 'OMNIUM', font: `900 100px ${SANS}`, art: 'rings' } },
  mataro: { name: '아벤톤 마타로', ride: { accel: 1.03, vmax: 1.03, turn: 1 }, hta: 73, sta: 74, cs: 385, drop: 50, stack: 533, reach: 410, off: 35, st: 500, ...alu, dt: [40, 74], tt: [36, 40], box: 0.65, cut: 48, low: 10,
    tone: { fork: 'dark' }, bands: [['tt', 0.3, 0.34, 'dark'], ['tt', 0.38, 0.42, 'dark'], ['tt', 0.46, 0.5, 'dark']], logo: { text: 'MATARO', font: `900 100px ${SANS}`, art: 'zig', gap: 12 } },
  state: { name: '스테이트 6061 블랙 라벨', ride: { accel: 1.03, vmax: 1.01, turn: 1.04 }, hta: 74.5, sta: 73.5, cs: 401, drop: 45, stack: 535, reach: 407, off: 45, st: 500, ...alu, dt: [48, 58], tt: [38, 40], box: 0.6, low: 20,
    tone: { fork: 'dark', tt: 'dark', stays: 'dark', head: 'dark' }, bands: [], logo: { text: 'BLACK LABEL', font: `700 100px ${SANS}`, art: 'none' } },
  needle: { name: '봄트랙 니들', ride: { accel: 1.02, vmax: 1.01, turn: 1 }, hta: 73, sta: 74, cs: 392, drop: 51.5, stack: 536, reach: 405, off: 45, ...steel, dt: [32, 32], tt: [29, 29], fork: 'straight',
    tone: { fork: 'dark' }, bands: [['dt', 0.05, 0.2, 'dark'], ['seat', 0.05, 0.2, 'dark']], logo: { text: 'needle', font: `400 100px ${SANS}`, art: 'none', gap: 30 } },
  bigblock: { name: '올시티 빅 블록', ride: { accel: 1.01, vmax: 1.01, turn: 1.04 }, hta: 74.5, sta: 74.5, cs: 396, drop: 58, stack: 567, reach: 408, off: 32, st: 550, ...steel, lugs: 'dark',
    tone: { fork: 'paint', tt: 'light' }, bands: [['seat', 0.3, 0.5, 'light'], ['seat', 0.52, 0.55, 'light']], logo: { text: 'BIG BLOCK', font: `700 100px ${SERIF}`, art: 'checks' } },
  steamroller: { name: '설리 스팀롤러', ride: { accel: 0.99, vmax: 1.02, turn: 1 }, hta: 73, sta: 74, cs: 398, drop: 70, stack: 531, reach: 394, off: 38, ...steel, dt: [35, 35], tt: [30, 30], stay: [18, 24], seatstay: [16, 16],
    tone: {}, bands: [], logo: { text: 'STEAMROLLER', font: `900 100px ${SERIF}`, art: 'none' } },
  feather: { name: '후지 페더', ride: { accel: 1, vmax: 1, turn: 1 }, hta: 73.5, sta: 73, cs: 408, drop: 58, stack: 521, reach: 394, off: 40, ...steel, tt: [26, 26], dt: [29, 29],
    tone: { head: 'light' }, bands: [['seat', 0.4, 0.7, 'light'], ['dt', 0.22, 0.24, 'light'], ['dt', 0.8, 0.82, 'light'], ['tt', 0.1, 0.12, 'light'], ['tt', 0.88, 0.9, 'light']], logo: { text: 'Feather', font: `italic 400 100px ${SERIF}`, art: 'none' } },
  classic: { name: '후지 트랙 클래식', ride: { accel: 1, vmax: 1.03, turn: 1.02 }, hta: 74.5, sta: 74, cs: 390, drop: 45, stack: 508, reach: 409, off: 30, ...steel, dt: [35, 35], tt: [32, 32], lugs: 'light',
    tone: { dt: 'light', fork: 'paint' }, bands: [['seat', 0.35, 0.65, 'light']], logo: { text: 'TRACK CLASSIC', font: `700 100px ${SERIF}`, art: 'lines', gap: 10 } },
};

const FORK = 367; // 앞축에서 포크 크라운까지
// 표의 숫자를 옆에서 본 좌표 [y 높이, z 뒤쪽]로 푼다(m). BB가 z=0, 앞이 -z
export function layout(f) {
  const rad = Math.PI / 180;
  const [sh, ch] = [Math.sin(f.hta * rad), Math.cos(f.hta * rad)];
  const [ss, cs] = [Math.sin(f.sta * rad), Math.cos(f.sta * rad)];
  const bb = R - f.drop / 1000;
  const at = (y, z) => [bb + y / 1000, z / 1000];
  const headTop = at(f.stack, -f.reach);
  // 헤드튜브 윗점에서 조향축을 따라 내려가다 오프셋만큼 앞으로 나온 곳이 앞축이고, 높이는 바퀴 반지름과 같다
  const down = (f.stack - f.drop + f.off * ch) / sh;
  const front = at(f.drop, -f.reach - down * ch - f.off * sh);
  const along = Math.sqrt(FORK ** 2 - f.off ** 2);
  const crown = at(f.stack - (down - along) * sh, -f.reach - (down - along) * ch);
  const join = f.stack - 28; // 탑튜브가 헤드튜브에 붙는 높이
  const top = f.st ? f.st * ss : join; // st가 없으면 수평 탑튜브
  return {
    bb: [bb, 0], headTop, crown, front, rear: at(f.drop, Math.sqrt(f.cs ** 2 - f.drop ** 2)),
    ttHead: at(join, -f.reach - ((f.stack - join) / sh) * ch), ttSeat: at(top, (top / ss) * cs),
    seat: [ss, cs], steer: [sh, ch], ht: down - along,
  };
}

const V = (x, [y, z]) => new THREE.Vector3(x, y, z);
const X = new THREE.Vector3(1, 0, 0);
// 점들을 지나는 관. size(k)는 k(0~1) 자리의 [폭, 높이](mm), shift는 단면을 앞으로 미는 거리
export function sweep(points, size, steps = 1, sides = 16, shift = 0, box = 1) {
  const bend = (v) => Math.sign(v) * Math.abs(v) ** box;
  const curve = points.length > 2 ? new THREE.CatmullRomCurve3(points) : new THREE.LineCurve3(...points);
  const [pos, idx, t, n, p] = [[], [], new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const x = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    curve.getPoint(i / steps, p); curve.getTangent(i / steps, t);
    if (n.crossVectors(X, t).lengthSq() < 1e-6) n.set(0, 0, 1); // 좌우로 누운 관
    n.normalize(); x.crossVectors(t, n).normalize();
    const [w, h] = size(i / steps);
    const off = typeof shift === 'function' ? shift(i / steps) : shift;
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const [u, v] = [(bend(Math.cos(a)) * w) / 2000, (bend(Math.sin(a)) * h) / 2000 + off];
      pos.push(p.x + x.x * u + n.x * v, p.y + x.y * u + n.y * v, p.z + x.z * u + n.z * v);
    }
  }
  const tri = (a, b, c) => idx.push(a, b, c);
  for (let i = 0; i < steps; i++) for (let s = 0; s < sides; s++) { const [a, b] = [i * sides + s, i * sides + ((s + 1) % sides)]; tri(a, a + sides, b); tri(b, a + sides, b + sides); }
  // 막힌 끝은 점을 따로 써서 모서리가 뭉개지지 않게 한다
  for (const [ring, flip] of [[0, true], [steps, false]]) { const at = pos.length / 3; for (let s = 0; s < sides; s++) pos.push(...pos.slice((ring * sides + s) * 3, (ring * sides + s) * 3 + 3)); for (let s = 1; s + 1 < sides; s++) flip ? tri(at, at + s, at + s + 1) : tri(at, at + s + 1, at + s); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 관 옆면에 붙는 상표 자리. 관의 k0~k1을 덮고, 어느 쪽에서 보아도 글자가 바로 읽히게 uv를 매긴다
function decal(a, b, k0, k1, [w, h], shift, box) {
  const t = b.clone().sub(a).normalize();
  const n = new THREE.Vector3().crossVectors(X, t);
  const bend = (v) => Math.sign(v) * Math.abs(v) ** box;
  const [pos, nor, uv, idx] = [[], [], [], []];
  const ROW = 8;
  for (const s of [1, -1]) {
    const at = pos.length / 3;
    for (let i = 0; i <= 1; i++) for (let j = 0; j <= ROW; j++) {
      const q = (j / ROW - 0.5) * 2.3; // 옆에서 위아래로 66도씩 감싼다
      const [u, v] = [s * bend(Math.cos(q)) * (w / 2000 + 0.0007), bend(Math.sin(q)) * (h / 2000 + 0.0007) + shift];
      const p = a.clone().lerp(b, i ? k1 : k0).addScaledVector(X, u).addScaledVector(n, v);
      pos.push(...p); nor.push(...X.clone().multiplyScalar((s * Math.cos(q)) / w).addScaledVector(n, Math.sin(q) / h).normalize());
      uv.push(s > 0 ? i : 1 - i, 0.5 + Math.sin(q) / 2 / Math.sin(1.15));
    }
    for (let j = 0; j < ROW; j++) { const [p, q] = [at + j, at + j + ROW + 1]; s > 0 ? idx.push(p, q, p + 1, q, q + 1, p + 1) : idx.push(p, p + 1, q, q, p + 1, q + 1); }
  }
  const g = new THREE.BufferGeometry();
  for (const [name, list, size] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
  g.setIndex(idx);
  return g;
}

// 프레임과 포크의 관들. frame과 fork는 { 색: 지오메트리 목록 }, label은 다운튜브의 상표 자리와 그 가로세로 비
export function frameTubes(f) {
  const L = layout(f);
  const same = (s) => () => s;
  const mix = (a, b, k) => a + (b - a) * k;
  const taper = (a, b) => (k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
  const lerp = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
  const bb = V(0, L.bb);
  const up = (d) => [L.bb[0] + L.seat[0] * d, L.seat[1] * d]; // 시트튜브를 따라 d(m)
  const topLen = Math.hypot(L.ttSeat[0] - L.bb[0], L.ttSeat[1]) + 0.024;
  const dtHead = lerp(L.crown, L.headTop, Math.min(0.42, 26 / Math.max(60, L.ht)));
  const box = f.box ?? 1;
  const [frame, fork] = [{}, {}];
  const put = (to, part, g) => (to[f.tone[part] || 'paint'] ||= []).push(g);
  const band = (color, g) => (frame[color] ||= []).push(g);
  const blade = f.fork === 'blade' ? 16 : 0;
  const ring = (k) => (k < 0.12 || k > 0.88 ? 3 : 0);
  put(frame, 'head', sweep([V(0, L.crown), V(0, L.headTop)], (k) => [f.head + ring(k), f.head + ring(k) + blade], 12, 20));
  // 관마다 [시작, 끝, k 자리의 굵기, 치우침]. 띠도 같은 값으로 살짝 굵게 두른다
  const round = f.fork === 'curved';
  const fin = (k) => { // 시트튜브 뒷날: 뒷바퀴와 1cm 떨어져 바퀴를 따라 파인다
    const [y, z] = up(topLen * k);
    for (let e = f.cut; e > 14; e--) if (Math.hypot(y - (L.seat[1] * e) / 1000 - L.rear[0], z + (L.seat[0] * e) / 1000 - L.rear[1]) > R + 0.01) return e;
    return 14;
  };
  const deep = f.seat[1] > f.seat[0] && !f.cut ? -(f.seat[1] / 2 - 15) / 1000 : 0; // 깊은 관은 뒷바퀴에 닿지 않게 앞으로 민다
  const tubes = {
    tt: [V(0, L.ttSeat), V(0, L.ttHead), round ? same(f.tt) : taper(f.tt, [f.tt[0], f.tt[1] + 6]), 0],
    dt: [bb, V(0, dtHead), round ? same(f.dt) : taper([f.dt[0] + 8, f.dt[1] - 6], f.dt), 0],
    // 시트튜브의 단면은 앞날(16mm)과 뒷날을 더한 깊이다. 관이 위로 서 있어 단면의 +쪽이 뒤다
    seat: [bb, V(0, up(topLen)), f.cut ? (k) => [f.seat[0], fin(k) + 16] : same(f.seat), f.cut ? (k) => (fin(k) - 16) / 2000 : deep],
  };
  const run = (name, k0, k1, extra) => {
    const [a, b, size, shift] = tubes[name];
    const lift = (k) => (name === 'tt' && f.arch ? (f.arch / 1000) * Math.sin(Math.PI * k) : 0);
    const n = name === 'seat' && f.cut ? 28 : lift(0.5) ? 16 : 1;
    const pts = lift(0.5) ? Array.from({ length: 9 }, (_, i) => { const k = mix(k0, k1, i / 8); const p = a.clone().lerp(b, k); p.y += lift(k); return p; }) : [a.clone().lerp(b, k0), a.clone().lerp(b, k1)];
    const at = (k) => mix(k0, k1, k);
    return sweep(pts, (k) => size(at(k)).map((v) => v + extra), n, 24, typeof shift === 'function' ? (k) => shift(at(k)) : shift, box);
  };
  for (const name of ['tt', 'dt', 'seat']) put(frame, name, run(name, 0, 1, 0));
  for (const [name, k0, k1, color] of f.bands) band(color, run(name, k0, k1, 0.8));
  if (f.lugs) { // 러그: 관이 만나는 자리를 감싼 소매
    for (const [name, k0, k1] of [['tt', 0, 0.07], ['tt', 0.91, 1], ['dt', 0, 0.08], ['dt', 0.92, 1], ['seat', 0, 0.09], ['seat', 0.88, 1]]) band(f.lugs, run(name, k0, k1, 4));
  }
  put(frame, 'dt', sweep([V(-0.035, L.bb), V(0.035, L.bb)], same([42, 42]), 1, 20));
  put(frame, 'seat', sweep([V(-0.02, up(topLen - 0.002)), V(0.02, up(topLen - 0.002))], same([12, 12]), 1, 10));
  const metal = [];
  for (const s of [-1, 1]) {
    const end = V(s * 0.062, L.rear);
    put(frame, 'stays', sweep([V(s * 0.022, lerp(L.bb, L.rear, 0.03)), V(s * 0.034, lerp(L.bb, L.rear, 0.3)), V(s * 0.052, lerp(L.bb, L.rear, 0.65)), end], taper(f.stay, [f.stay[0] * 0.8, f.stay[1] * 0.65]), 8, 12));
    const high = up(topLen - 0.03 - (f.low || 0) / 1000);
    put(frame, 'stays', sweep([V(s * 0.012, high), V(s * 0.03, lerp(high, L.rear, 0.3)), end], taper(f.seatstay, [f.seatstay[0], f.seatstay[1] * 0.8]), 8, 12));
    metal.push(sweep([V(s * 0.058, [L.rear[0], L.rear[1] - 0.016]), V(s * 0.058, [L.rear[0], L.rear[1] + 0.03])], same([6, 26]), 1, 8)); // 뒤로 열린 트랙 드롭아웃
  }
  metal.push(sweep([V(0, L.headTop), V(0, lerp(L.crown, L.headTop, 1 + 0.012 / (L.ht / 1000)))], same([f.head + 2, f.head + 2]), 1, 20));
  put(fork, 'fork', sweep([V(-0.044, lerp(L.crown, L.headTop, -0.02)), V(0.044, lerp(L.crown, L.headTop, -0.02))], same(round ? [26, 24] : [34, 40]), 1, 12));
  const forkMetal = [];
  for (const s of [-1, 1]) {
    const from = lerp(L.crown, L.headTop, -0.02);
    // 철 포크는 끝에서 앞으로 휘고, 나머지는 곧게 뻗는다
    const curve = (k, b) => [from[0] - L.steer[0] * FORK * k * 0.001, from[1] - L.steer[1] * FORK * k * 0.001 - f.off * b * 0.001];
    const pts = round ? [[0, 0], [0.35, 0.02], [0.68, 0.22], [0.9, 0.7]].map(([k, b]) => V(s * mix(0.04, 0.05, k), curve(k, b))) : [V(s * 0.041, from), V(s * 0.046, lerp(from, L.front, 0.5))];
    const leg = blade ? [[17, 48], [11, 30]] : round ? [[20, 26], [12, 13]] : [[20, 32], [15, 20]];
    put(fork, 'fork', sweep([...pts, V(s * 0.051, L.front)], taper(...leg), 14, 12));
    forkMetal.push(sweep([V(s * 0.05, [L.front[0] + 0.012, L.front[1]]), V(s * 0.05, [L.front[0] - 0.012, L.front[1]])], same([6, 20]), 1, 8));
  }
  const [k0, k1] = [0.25, 0.9];
  const long = bb.distanceTo(V(0, dtHead)) * (k1 - k0);
  const label = decal(bb, V(0, dtHead), k0, k1, round ? f.dt : [f.dt[0] + 8 * (1 - k0), f.dt[1]], 0, box);
  return { L, frame, metal, fork, forkMetal, label, ratio: long / ((f.dt[1] / 1000) * Math.sin(1.15)), post: up(topLen) };
}

export function merge(list) {
  const g = new THREE.BufferGeometry();
  const [pos, nor, idx] = [[], [], []];
  for (const o of list) {
    const at = pos.length / 3;
    const p = o.attributes;
    for (let i = 0; i < p.position.count; i++) { pos.push(p.position.getX(i), p.position.getY(i), p.position.getZ(i)); nor.push(p.normal.getX(i), p.normal.getY(i), p.normal.getZ(i)); }
    for (let i = 0; i < o.index.count; i++) idx.push(at + o.index.getX(i));
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}
