// 실제로 팔린 픽시와 트랙 프레임. 각도(도)와 길이(mm)는 공개된 지오메트리 표에서 옮겼다(출처는 assets/CREDITS.md).
// hta 헤드각, sta 시트각, cs 체인스테이, drop BB드롭, stack/reach, off 포크 오프셋, st 시트튜브 길이(BB에서 탑튜브 가운데까지)
// 관 단면([폭, 높이] mm)과 포크 모양은 표에 없어 비슷하게 맞춘 것이다. 표에서 못 찾은 값도 CREDITS에 적었다.
import * as THREE from '../vendor/three.js';

export const R = 0.336; // 700C 바퀴 반지름
const steel = { tt: [28, 28], dt: [32, 32], seat: [28, 28], stay: [16, 22], seatstay: [14, 14], head: 34, fork: 'curved' };
const alu = { tt: [36, 40], dt: [44, 54], seat: [33, 33], stay: [20, 28], seatstay: [15, 20], head: 44, fork: 'straight' };
const aero = { tt: [32, 40], dt: [34, 72], seat: [27, 56], stay: [18, 30], seatstay: [13, 26], head: 46, fork: 'blade' };
export const FRAMES = {
  vigorelli: { name: '치넬리 비고렐리', hta: 73.5, sta: 74, cs: 392, drop: 50, stack: 520, reach: 401, off: 35, st: 480, ...alu, dt: [46, 64], seatstay: [16, 24], fork: 'blade' },
  tipo: { name: '치넬리 티포 피스타', hta: 73.5, sta: 74.4, cs: 392, drop: 55, stack: 542, reach: 400, off: 35, st: 490, ...alu, dt: [42, 46], tt: [34, 34] },
  bianchi: { name: '비앙키 피스타', hta: 74, sta: 75.5, cs: 383, drop: 58, stack: 532.9, reach: 411.2, off: 35, ...steel },
  vortex: { name: '엔진11 볼텍스', hta: 73, sta: 76, cs: 400, drop: 81, stack: 544.3, reach: 392.8, off: 43, st: 483, ...aero },
  precursa: { name: '돌란 프리커사', hta: 74, sta: 75, cs: 400, drop: 52, stack: 539.5, reach: 408, off: 35, st: 500, ...aero, dt: [32, 66], tt: [34, 36] },
  lopro: { name: '어피니티 로프로', hta: 73.5, sta: 75.5, cs: 385, drop: 55, stack: 511, reach: 381, off: 35, st: 530, ...steel, tt: [32, 32], dt: [35, 35] },
  kissena: { name: '어피니티 키세나', hta: 75, sta: 74, cs: 391.2, drop: 55, stack: 530.1, reach: 412.9, off: 35, st: 480, ...alu, dt: [44, 60] },
  look: { name: '룩 875 매디슨', hta: 73, sta: 73.5, cs: 380, drop: 50, stack: 510, reach: 410, off: 43, st: 470, ...aero, dt: [42, 74], tt: [40, 34], seat: [30, 44] },
  langster: { name: '스페셜라이즈드 랭스터 프로', hta: 73, sta: 74, cs: 385, drop: 52.5, stack: 518, reach: 390, off: 45, st: 440, ...alu, dt: [48, 58], tt: [38, 42] },
  feather: { name: '후지 페더', hta: 73.5, sta: 73, cs: 408, drop: 58, stack: 521, reach: 394, off: 40, ...steel, tt: [26, 26], dt: [29, 29] },
  classic: { name: '후지 트랙 클래식', hta: 74.5, sta: 74, cs: 390, drop: 45, stack: 508, reach: 409, off: 30, ...steel, dt: [35, 35], tt: [32, 32] },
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
export function sweep(points, size, steps = 1, sides = 16, shift = 0) {
  const curve = points.length > 2 ? new THREE.CatmullRomCurve3(points) : new THREE.LineCurve3(...points);
  const [pos, idx, t, n, p] = [[], [], new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const x = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    curve.getPoint(i / steps, p); curve.getTangent(i / steps, t);
    if (n.crossVectors(X, t).lengthSq() < 1e-6) n.set(0, 0, 1); // 좌우로 누운 관
    n.normalize(); x.crossVectors(t, n).normalize();
    const [w, h] = size(i / steps);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const [u, v] = [(Math.cos(a) * w) / 2000, (Math.sin(a) * h) / 2000 + shift];
      pos.push(p.x + x.x * u + n.x * v, p.y + x.y * u + n.y * v, p.z + x.z * u + n.z * v);
    }
  }
  const tri = (a, b, c) => idx.push(a, b, c);
  for (let i = 0; i < steps; i++) for (let s = 0; s < sides; s++) { const [a, b] = [i * sides + s, i * sides + ((s + 1) % sides)]; tri(a, b, a + sides); tri(b, b + sides, a + sides); }
  // 막힌 끝은 점을 따로 써서 모서리가 뭉개지지 않게 한다
  for (const [ring, flip] of [[0, true], [steps, false]]) { const at = pos.length / 3; for (let s = 0; s < sides; s++) pos.push(...pos.slice((ring * sides + s) * 3, (ring * sides + s) * 3 + 3)); for (let s = 1; s + 1 < sides; s++) flip ? tri(at, at + s + 1, at + s) : tri(at, at + s, at + s + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 프레임과 포크의 관들. { frame, fork, metal(드롭아웃과 헤드셋), forkMetal } 지오메트리 목록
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
  const wide = f.seat[1] > f.seat[0];
  const frame = [
    sweep([V(0, L.crown), V(0, L.headTop)], (k) => [f.head + (k < 0.12 || k > 0.88 ? 3 : 0), f.head + (k < 0.12 || k > 0.88 ? 3 : 0) + (f.fork === 'blade' ? 16 : 0)], 12, 20),
    sweep([V(0, L.ttSeat), V(0, L.ttHead)], f.fork === 'curved' ? same(f.tt) : taper(f.tt, [f.tt[0], f.tt[1] + 6]), 1, 20),
    sweep([bb, V(0, dtHead)], f.fork === 'curved' ? same(f.dt) : taper([f.dt[0] + 8, f.dt[1] - 6], f.dt), 1, 20),
    sweep([bb, V(0, up(topLen))], same(f.seat), 1, 20, wide ? -(f.seat[1] / 2 - 15) / 1000 : 0), // 깊은 관은 뒷바퀴에 닿지 않게 앞으로 민다
    sweep([V(-0.035, L.bb), V(0.035, L.bb)], same([42, 42]), 1, 20),
    sweep([V(-0.02, up(topLen - 0.002)), V(0.02, up(topLen - 0.002))], same([12, 12]), 1, 10),
  ];
  const metal = [];
  for (const s of [-1, 1]) {
    const end = V(s * 0.062, L.rear);
    frame.push(sweep([V(s * 0.022, lerp(L.bb, L.rear, 0.03)), V(s * 0.034, lerp(L.bb, L.rear, 0.3)), V(s * 0.052, lerp(L.bb, L.rear, 0.65)), end], taper(f.stay, [f.stay[0] * 0.8, f.stay[1] * 0.65]), 8, 12));
    const high = up(topLen - 0.03);
    frame.push(sweep([V(s * 0.012, high), V(s * 0.03, lerp(high, L.rear, 0.3)), end], taper(f.seatstay, [f.seatstay[0], f.seatstay[1] * 0.8]), 8, 12));
    metal.push(sweep([V(s * 0.058, [L.rear[0], L.rear[1] - 0.016]), V(s * 0.058, [L.rear[0], L.rear[1] + 0.03])], same([6, 26]), 1, 8)); // 뒤로 열린 트랙 드롭아웃
  }
  metal.push(sweep([V(0, L.headTop), V(0, lerp(L.crown, L.headTop, 1 + 0.012 / (L.ht / 1000)))], same([f.head + 2, f.head + 2]), 1, 20));
  const fork = [sweep([V(-0.044, lerp(L.crown, L.headTop, -0.02)), V(0.044, lerp(L.crown, L.headTop, -0.02))], same(f.fork === 'curved' ? [26, 24] : [34, 40]), 1, 12)];
  const forkMetal = [];
  for (const s of [-1, 1]) {
    const from = lerp(L.crown, L.headTop, -0.02);
    // 철 포크는 끝에서 앞으로 휘고, 나머지는 곧게 뻗는다
    const bend = (k, b) => [from[0] - L.steer[0] * FORK * k * 0.001, from[1] - L.steer[1] * FORK * k * 0.001 - f.off * b * 0.001];
    const pts = f.fork === 'curved' ? [[0, 0], [0.35, 0.02], [0.68, 0.22], [0.9, 0.7]].map(([k, b]) => V(s * mix(0.04, 0.05, k), bend(k, b))) : [V(s * 0.041, from), V(s * 0.046, lerp(from, L.front, 0.5))];
    const blade = f.fork === 'blade' ? [[17, 48], [11, 30]] : f.fork === 'straight' ? [[20, 32], [15, 20]] : [[20, 26], [12, 13]];
    fork.push(sweep([...pts, V(s * 0.051, L.front)], taper(...blade), 14, 12));
    forkMetal.push(sweep([V(s * 0.05, [L.front[0] + 0.012, L.front[1]]), V(s * 0.05, [L.front[0] - 0.012, L.front[1]])], same([6, 20]), 1, 8));
  }
  return { L, frame, metal, fork, forkMetal, post: up(topLen) };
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
