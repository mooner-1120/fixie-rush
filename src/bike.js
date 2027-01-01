// 픽시와 라이더. 고정기어라 페달, 다리, 뒷바퀴가 항상 함께 움직인다.
import * as THREE from '../vendor/three.js';
import { makeShaft } from './shaft.js';
import { canvasTexture, shadowBlob, emissiveOf } from './geo.js';
import { FRAMES, R, frameTubes, postTubes, layout, fit, sweep, merge } from './frames.js';
import { makeCloth } from './cloth.js';

const color = (name, hex) => ({ name, color: hex });
// 차고에서 고르는 부품. color가 있으면 색 견본으로 보여 준다.
export const PARTS = {
  model: FRAMES,
  frame: { yellow: color('은행잎', '#ffc21a'), red: color('브레이크등', '#e63329'), blue: color('간선버스', '#1d6fd1'), mint: color('새벽 민트', '#41d6b5'), pink: color('벚꽃', '#ff8fb1'), green: color('마을버스', '#3aa655'), purple: color('노을', '#7d5ac7'), orange: color('감귤', '#ff7a1a'), white: color('두부', '#f4f5f7'), black: color('아스팔트', '#23263a'), chrome: { ...color('크롬', '#dfe8f2'), shine: 90 }, plated: { ...color('금도금', '#f0b62a'), shine: 70 }, neon: { ...color('네온', '#2bff9a'), glow: true } },
  // ride는 앞뒤를 모두 이 휠로 했을 때의 성능이다
  wheel: {
    spoke: { name: '스포크' }, mid: { name: '미드림', ride: { accel: 1.01, vmax: 1.01 } }, pair: { name: '페어 스포크', ride: { accel: 1.02 } }, deep: { name: '딥림', ride: { accel: 0.99, vmax: 1.02 } }, wave: { name: '물결 딥림', ride: { accel: 0.99, vmax: 1.03 } },
    blade: { name: '텐 블레이드', ride: { accel: 0.99, vmax: 1.02 } }, twist: { name: '소용돌이', ride: { accel: 1.01, vmax: 1.02 } }, five: { name: '파이브스포크', ride: { vmax: 1.03 } }, quad: { name: '쿼드스포크', ride: { vmax: 1.03 } }, tri: { name: '트라이스포크', ride: { accel: 1.01, vmax: 1.03 } },
    holes: { name: '구멍 디스크', ride: { accel: 0.99, vmax: 1.04 } }, disc: { name: '디스크', ride: { accel: 0.98, vmax: 1.06 } },
  },
  rim: { silver: color('은색', '#c8cdd2'), black: color('검정', '#262838'), gold: color('금색', '#d9a520'), white: color('흰색', '#f4f5f7'), red: color('빨강', '#e63329'), blue: color('파랑', '#1d6fd1'), mint: color('민트', '#41d6b5'), pink: color('분홍', '#ff8fb1') },
  tire: { black: color('검정', '#1c1d26'), gum: color('생고무', '#b98550'), white: color('흰색', '#e9ebef'), red: color('빨강', '#c92f28'), blue: color('파랑', '#235fb0') },
  bar: { drop: { name: '드롭바' }, flat: { name: '일자바' }, horn: { name: '불혼' } },
  seat: { black: color('검정', '#262838'), brown: color('갈색', '#8a4f2b'), white: color('흰색', '#eef0f3'), red: color('빨강', '#d8352a'), blue: color('파랑', '#2b69bd'), yellow: color('노랑', '#f4b81c') },
  rider: Object.fromEntries(['male_e', 'male_b', 'male_a', 'male_c', 'male_d', 'male_f', 'female_a', 'female_b', 'female_c', 'female_d', 'female_e', 'female_f'].map((k, i) => [k, { name: `라이더 ${i + 1}`, img: `assets/people/${k}.webp` }])),
  helmet: { red: color('빨강', '#e63329'), white: color('흰색', '#f4f5f7'), black: color('검정', '#23263a'), yellow: color('노랑', '#ffc21a'), blue: color('파랑', '#1d6fd1'), mint: color('민트', '#41d6b5'), none: { name: '안 씀' } },
  bag: { blue: color('파랑', '#0b5fb0'), red: color('빨강', '#d8352a'), black: color('검정', '#23263a'), mint: color('민트', '#1fb391'), orange: color('주황', '#ff7a1a'), purple: color('보라', '#7d5ac7') },
  scarf: { yellow: color('노랑', '#ffc21a'), red: color('빨강', '#e63329'), white: color('흰색', '#f4f5f7'), blue: color('파랑', '#1d6fd1'), mint: color('민트', '#41d6b5'), pink: color('분홍', '#ff8fb1'), none: { name: '안 맴' } },
};

const GOLD = '#ffc53a'; // 비친 색과 곱해지므로 견본보다 밝게 잡는다
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lam = (color) => new THREE.MeshLambertMaterial({ color });
// 자전거 재질: 금속, 도장, 고무, 가죽을 거칠기와 금속성으로 나눈다
const pbr = (hex, roughness, metalness = 0, more) => new THREE[more ? 'MeshPhysicalMaterial' : 'MeshStandardMaterial']({ color: new THREE.Color(hex).multiplyScalar(metalness > 0.8 ? 0.55 : 1), roughness, metalness, ...more });
const dir = new THREE.Vector3();
const mesh = (parent, g, material) => { const m = new THREE.Mesh(g, material); m.castShadow = true; parent.add(m); return m; };
const pipe = (parent, pts, r, material, steps = 24) => mesh(parent, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), steps, r, 12), material);

// 휠, 림, 타이어는 뒤(wheel)와 앞(wheelF)을 따로 고른다
for (const kind of ['wheel', 'rim', 'tire']) PARTS[`${kind}F`] = PARTS[kind];

// 두 뼈 IK. bend 방향으로 관절을 굽힌다.
function joint(a, b, l1, l2, bend, out) {
  dir.subVectors(b, a);
  const d = Math.min(l1 + l2 - 0.002, dir.length());
  dir.normalize();
  const k = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
  out.copy(bend).addScaledVector(dir, -bend.dot(dir)).normalize().multiplyScalar(h).addScaledVector(dir, k).add(a);
  return out;
}

// 옆에서 본 바퀴 단면을 한 바퀴 돌린 판. 살짝 볼록해서 도금한 색에 결이 생긴다.
const dish = (pts) => new THREE.LatheGeometry([...pts, ...pts.map(([r, y]) => [r, -y]).reverse()].map(([r, y]) => new THREE.Vector2(r, y)), 72).rotateX(Math.PI / 2);

// depth 림 깊이(m), wires 금속 살의 수, blades 굵은 날 [수, 반지름(m), 휜 정도(rad)]
const WHEELS = {
  mid: { depth: 0.038, wires: 24 }, pair: { depth: 0.03, wires: 20, pair: true }, deep: { depth: 0.075, wires: 20 }, wave: { depth: 0.07, wires: 18, wave: 9 },
  blade: { depth: 0.045, blades: [10, 0.013, 0] }, twist: { depth: 0.045, blades: [7, 0.017, 0.75] }, five: { depth: 0.05, blades: [5, 0.026, 0] }, quad: { depth: 0.05, blades: [4, 0.03, 0] }, tri: { depth: 0.05, blades: [3, 0.034, 0] },
  holes: { depth: 0.03 }, disc: { depth: 0.05 },
};
function makeWheel(kind, skin, tire) {
  const g = new THREE.Group();
  const metal = pbr('#dfe3ea', 0.2, 1);
  const t = new THREE.Mesh(new THREE.TorusGeometry(R - 0.013, 0.013, 10, 72), tire);
  t.castShadow = true;
  g.add(t);
  const { depth, wires, pair, wave, blades } = WHEELS[kind];
  const ring = dish([[R - 0.03 - depth, 0.004], [R - 0.03 - depth * 0.5, 0.017], [R - 0.018, 0.011]]);
  if (wave) { // 안쪽 날이 물결치게 깎는다
    const p = ring.attributes.position;
    for (let i = 0; i < p.count; i++) { const [x, y] = [p.getX(i), p.getY(i)]; const r = Math.hypot(x, y); const k = 1 - (((R - 0.018 - r) / (depth + 0.012)) * 0.024 * (0.5 + 0.5 * Math.cos(Math.atan2(y, x) * wave))) / r; p.setXY(i, x * k, y * k); }
    ring.computeVertexNormals();
  }
  const hub = new THREE.CylinderGeometry(0.018, 0.018, 0.1, 16).rotateX(Math.PI / 2);
  // 살은 한 덩어리로 묶어 한 번에 그린다
  const round = (n, make, at = (i) => i / n) => Array.from({ length: n }, (_, i) => make().rotateZ(at(i) * Math.PI * 2));
  const solid = [ring];
  const wire = [hub];
  const long = R - 0.04;
  if (wires) wire.push(...round(wires, () => new THREE.BoxGeometry(long, 0.0022, 0.0022).translate(long / 2, 0, 0), pair ? (i) => ((i >> 1) + (i % 2 ? 0.16 : -0.16)) / (wires / 2) : undefined));
  if (blades) {
    const [n, r, turn] = blades;
    const pts = Array.from({ length: turn ? 7 : 2 }, (_, i) => { const k = turn ? i / 6 : i; const a = turn * k * k; return V(0, Math.cos(a) * k * (long - 0.02), Math.sin(a) * k * (long - 0.02)); });
    solid.push(...round(n, () => sweep(pts, (k) => [r * 760 * (1 - k * 0.25), r * 2000 * (1 - Math.sin(k * Math.PI) * 0.18)], 10, 16).rotateY(-Math.PI / 2)));
  }
  if (kind === 'disc') solid.push(dish([[0.02, 0.06], [0.11, 0.045], [0.125, 0.03], [0.21, 0.027], [0.225, 0.012], [R - 0.03, 0.006]]));
  if (kind === 'holes') {
    const face = new THREE.Shape().absarc(0, 0, R - 0.035, 0, Math.PI * 2);
    for (const [n, at, r, off] of [[8, 0.215, 0.052, 0], [8, 0.115, 0.026, 0.5]]) for (let i = 0; i < n; i++) { const a = ((i + off) / n) * Math.PI * 2; face.holes.push(new THREE.Path().absarc(Math.cos(a) * at, Math.sin(a) * at, r, 0, Math.PI * 2, true)); }
    const plate = new THREE.ExtrudeGeometry(face, { depth: 0.014, bevelEnabled: false, curveSegments: 36 }).translate(0, 0, -0.007);
    plate.setIndex([...Array(plate.attributes.position.count).keys()]);
    solid.push(plate);
  }
  g.add(mesh(g, merge(solid), skin), new THREE.Mesh(merge(wire), metal));
  g.rotation.y = Math.PI / 2; // 바퀴 축을 x로
  const spin = new THREE.Group();
  spin.add(g);
  return spin;
}

// 통풍구가 뚫린 자전거 헬멧. c는 중심, r은 바깥 반지름
function helmetShell(c, r, material, inner) {
  const [N, M] = [36, 22]; // 앞뒤 칸과 좌우 칸
  const make = (k, hole) => {
    const [pos, idx] = [[], []];
    for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
      const a = -0.1 + (i / N) * (Math.PI + 0.32); // 이마에서 뒤통수로
      const b = (j / M - 0.5) * Math.PI; // 왼쪽 귀에서 오른쪽 귀로
      const tail = 1 + 0.12 * Math.max(0, (i / N - 0.6) / 0.4) * Math.cos(b); // 뒤가 살짝 길다
      pos.push(c.x + Math.sin(b) * r.x * k, c.y + Math.cos(b) * Math.sin(a) * r.y * k, c.z - Math.cos(b) * Math.cos(a) * r.z * k * tail);
    }
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      const band = Math.floor((j - 1) / 4); // 앞뒤로 긴 구멍 다섯 줄
      const cut = j > 1 && j < M - 1 && (j - 1) % 4 > 1 && [[4, 13], [16, 25], [28, 33]].some(([p, q]) => i >= p + (band % 2) * 2 && i < q);
      if (hole && cut) continue;
      const p = i * (M + 1) + j;
      idx.push(p, p + 1, p + M + 1, p + 1, p + M + 2, p + M + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  return [new THREE.Mesh(make(1, true), material), new THREE.Mesh(make(0.92), inner)];
}

// 다운튜브에 붙는 모델 이름. base(관의 색)가 밝으면 어둡게, 어두우면 밝게 찍는다
function logoTexture({ logo }, ratio, base) {
  const c = new THREE.Color(base);
  const ink = c.r * 0.3 + c.g * 0.6 + c.b * 0.1 > 0.32 ? '#171922' : '#f7f4ea';
  const [W, H] = [1024, Math.round(1024 / ratio)];
  return canvasTexture(W, H, (x) => {
    x.fillStyle = x.strokeStyle = ink;
    x.font = logo.font;
    x.letterSpacing = `${logo.gap || 0}px`;
    x.textBaseline = 'alphabetic';
    const m = x.measureText(logo.text);
    const tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const k = Math.min((W * (logo.art === 'none' ? 0.8 : 0.6)) / m.width, (H * (logo.art === 'none' ? 0.8 : 0.62)) / tall);
    const [w, h] = [m.width * k, tall * k];
    const [left, top] = [(W - w) / 2, (H - h) / 2];
    const bar = (at, wide, y = 0, high = H) => x.fillRect(at, y, wide, high);
    if (logo.art === 'block') { bar(left - 40, w + 80, H * 0.1, H * 0.8); x.globalCompositeOperation = 'destination-out'; }
    x.setTransform(k, 0, 0, k, left, top + m.actualBoundingBoxAscent * k);
    x.fillText(logo.text, 0, 0);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = 'source-over';
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const at = side < 0 ? left - 60 - i * 34 : left + w + 40 + i * 34;
      if (logo.art === 'slash') { x.beginPath(); x.moveTo(at, H); x.lineTo(at + 18 - i * 3, H); x.lineTo(at + 18 - i * 3 + H * 0.4, 0); x.lineTo(at + H * 0.4, 0); x.fill(); }
      if (logo.art === 'checks') for (let j = 0; j < 4; j++) if ((i + j) % 2) bar(at, 34, (j * H) / 4, H / 4);
      if (logo.art === 'bars') bar(at, 24, H * (0.1 + ((i * 37) % 50) / 100));
      if (logo.art === 'zig') { x.lineWidth = 9; x.beginPath(); x.moveTo(at - 17, H * 0.72); x.lineTo(at, H * 0.28); x.lineTo(at + 17, H * 0.72); x.stroke(); }
      if (logo.art === 'rings' && i < 3) { x.lineWidth = H * 0.09; x.beginPath(); x.arc(at + side * i * 12, H / 2, H * 0.3, 0, 7); x.stroke(); }
      if (logo.art === 'dots') { x.beginPath(); x.arc(at + 14, H / 2, 13 - i * 2.2, 0, 7); x.fill(); }
      if (logo.art === 'speed' && i < 3) side < 0 ? bar(30 + i * 45, left - 80 - i * 45, H * (0.25 + i * 0.2), H * 0.08) : bar(left + w + 40, W - left - w - 80 - i * 45, H * (0.25 + i * 0.2), H * 0.08);
      if (logo.art === 'lines' && i < 2) side < 0 ? bar(0, left - 40, H * (0.36 + i * 0.18), H * 0.07) : bar(left + w + 40, W, H * (0.36 + i * 0.18), H * 0.07);
    }
  });
}

// look: PARTS의 종류마다 고른 id. kit: 자전거 부품, who: loadRider가 준 사람
export function makeBike(look, kit, who) {
  const root = new THREE.Group();   // 도로 위 위치
  const lean = new THREE.Group();   // 기울기
  root.add(lean);
  const hex = (kind) => PARTS[kind][look[kind]].color;
  const skins = { paint: pbr(hex('frame'), 0.42, 0.25, { clearcoat: 1, clearcoatRoughness: 0.06 }), leather: pbr(hex('seat'), 0.6), chrome: pbr('#dfe3ea', 0.16, 1), trim: pbr('#262838', 0.45, 0.3) };
  skins.tape = skins.leather;
  skins.ring = skins.chrome;
  const { shine, glow } = PARTS.frame[look.frame];
  if (shine) skins.paint = pbr(look.frame === 'plated' ? GOLD : hex('frame'), 0.09, 1);
  if (glow) Object.assign(skins.paint, { emissive: new THREE.Color(hex('frame')), emissiveIntensity: 0.75 });
  const J = Object.fromEntries(Object.entries(who.joints).map(([k, v]) => [k, V(...v)]));
  const part = (name, parent, at = V(0, 0, 0), own = skins) => {
    const g = new THREE.Group();
    g.position.copy(at);
    for (const [m, geo] of Object.entries(kit[name])) mesh(g, geo, own[m]);
    parent.add(g);
    return g;
  };

  // 프레임: 고른 모델의 지오메트리대로 관을 잇는다
  // 발볼이 페달 축에 온다. 발목에서 본 발볼 자리
  const SOLE = [0, 1].map((i) => V(0, -J[`ankle${i}`].y - 0.012, -Math.hypot(J[`toe${i}`].x - J[`ankle${i}`].x, J[`toe${i}`].z - J[`ankle${i}`].z)));
  const CRANK = 0.1725;
  const LEG = J.thigh0.distanceTo(J.knee0) + J.knee0.distanceTo(J.ankle0);
  // 안장 높이: 페달이 가장 낮을 때 무릎이 조금 굽게 라이더의 다리 길이에 맞추고, 프레임도 그 높이에 맞는 크기로 줄인다
  const HIP = V(0, 0.142, 0.03); // 싯포스트 끝에서 본 엉덩이
  const big = PARTS.model[look.model];
  const at = layout(big);
  const LOW = V(0, at.bb[0] - CRANK, 0).sub(SOLE[0].clone().applyAxisAngle(V(1, 0, 0), -0.2)); // 가장 낮은 페달 위의 발목
  const clampAt = (d) => V(0, at.bb[0] + at.seat[0] * d, at.seat[1] * d + (big.post.back || 0) / 1000);
  let high = 1;
  while (high > 0.5 && LOW.distanceTo(clampAt(high).add(HIP)) > LEG * 0.965) high -= 0.002;
  const model = fit(big, high);
  const { L, frame, metal, fork, forkMetal, label: spot, ratio, post } = frameTubes(model);
  Object.assign(skins, { dark: pbr('#1d1f27', 0.3, 0.2, { clearcoat: 1, clearcoatRoughness: 0.1 }), light: pbr('#efeadd', 0.4, 0, { clearcoat: 1, clearcoatRoughness: 0.08 }) });
  const side = ([y, z], x = 0) => V(x, y, z);
  const BB = side(L.bb);
  for (const m in frame) mesh(lean, merge(frame[m]), skins[m]);
  mesh(lean, spot, new THREE.MeshStandardMaterial({ map: logoTexture(model, ratio, model.tone.dt === 'light' ? '#efeadd' : hex('frame')), transparent: true, alphaTest: 0.05, roughness: 0.4 })).castShadow = false;
  mesh(lean, merge(metal), skins.chrome);
  // 조향축을 따라 기울인 묶음 안에서 돌리고, 안쪽에서는 다시 자전거 좌표를 쓴다
  const tilt = new THREE.Group();
  tilt.position.copy(side(L.headTop));
  tilt.rotation.x = Math.atan2(L.steer[1], L.steer[0]);
  const steer = new THREE.Group();
  const nose = new THREE.Group();
  nose.rotation.x = -tilt.rotation.x;
  nose.position.copy(tilt.position).negate().applyQuaternion(nose.quaternion);
  lean.add(tilt.add(steer.add(nose)));
  for (const m in fork) mesh(nose, merge(fork[m]), skins[m]);
  mesh(nose, merge(forkMetal), skins.chrome);
  const wheelAt = (name, parent, at, end) => {
    const kind = look[`wheel${end}`];
    const own = { ...skins, tyre: pbr(hex(`tire${end}`), 0.88), rim: look[`rim${end}`] === 'gold' ? pbr(GOLD, 0.16, 1) : pbr(hex(`rim${end}`), 0.3, 0.85) };
    if (kind === 'spoke') return part(name, parent, at, own);
    const w = makeWheel(kind, own.rim, own.tyre);
    w.position.copy(at);
    parent.add(w);
    return w;
  };
  const rear = wheelAt('rear', lean, side(L.rear), '');
  const front = wheelAt('front', nose, side(L.front), 'F');

  // 크랭크와 페달, 체인
  const crank = part('crank', lean, BB); // 0도에서 오른발이 위
  const pedals = [part('pedal0', lean), part('pedal1', lean)];
  {
    const [r0, r1] = [0.103, 0.0345];
    const d = Math.hypot(L.rear[0] - L.bb[0], L.rear[1]);
    const base = Math.atan2(L.rear[0] - L.bb[0], L.rear[1]);
    const open = Math.acos((r0 - r1) / d);
    const at = (c, r, a) => V(0.046, c[0] + Math.sin(a) * r, c[1] + Math.cos(a) * r);
    const pts = [];
    for (let i = 0; i <= 20; i++) pts.push(at(L.bb, r0, base + open + (i / 20) * (Math.PI * 2 - open * 2)));
    for (let i = 0; i <= 8; i++) pts.push(at(L.rear, r1, base - open + (i / 8) * open * 2));
    pts.push(pts[0]);
    mesh(lean, merge(pts.slice(1).map((p, i) => sweep([pts[i], p], () => [7, 8], 1, 4))), skins.trim);
    if (look.wheel !== 'spoke') { const cog = new THREE.Mesh(new THREE.CylinderGeometry(r1, r1, 0.003, 17).rotateZ(Math.PI / 2), skins.chrome); cog.position.x = 0.046; rear.add(cog); }
  }

  // 스템과 핸들바. 손이 감아쥘 자리(at)와 그때 손가락이 뻗는 쪽(f), 손바닥이 보는 쪽(n)을 바마다 정한다
  const clamp = side(L.headTop).add(V(0, 0.034 * L.steer[0], 0.034 * L.steer[1] - 0.1));
  mesh(nose, merge([sweep([side(L.headTop), side([L.headTop[0] + 0.052 * L.steer[0], L.headTop[1] + 0.052 * L.steer[1]])], () => [32, 32], 1, 16), sweep([side(L.headTop).add(V(0, 0.034 * L.steer[0], 0.034 * L.steer[1])), clamp], () => [28, 32], 1, 14), sweep([clamp.clone().setX(-0.022), clamp.clone().setX(0.022)], () => [40, 40], 1, 16)]), skins.trim);
  const HOLD = {
    drop: { at: V(0.212, -0.052, -0.08), f: V(0, -0.2, -1), n: V(-1, 0, 0) },
    flat: { at: V(0.235, 0.008, 0.018), f: V(-0.1, -0.35, -1), n: V(0, -1, 0.35) },
    horn: { at: V(0.206, 0.022, -0.125), f: V(0, -0.75, -0.8), n: V(-1, 0, 0) },
  }[look.bar];
  if (look.bar === 'drop') part('drop', nose, clamp);
  else {
    const half = look.bar === 'flat' ? [[0, 0, 0], [0.08, 0, 0], [0.2, 0.008, 0.012], [0.29, 0.009, 0.024]] : [[0, 0, 0], [0.13, 0, 0], [0.19, 0, -0.012], [0.206, 0, -0.06], [0.206, 0.014, -0.115], [0.206, 0.05, -0.16]];
    const p = (s) => half.map(([x, y, z]) => V(x * s, y, z).add(clamp));
    pipe(nose, [...p(-1).reverse(), ...p(1).slice(1)], 0.012, skins.trim, 64);
    for (const s of [-1, 1]) {
      const grip = p(s).slice(look.bar === 'flat' ? 2 : 3);
      if (look.bar === 'flat') grip[0].x -= s * 0.035;
      pipe(nose, grip, 0.0165, skins.tape, 16);
      const cap = mesh(nose, new THREE.SphereGeometry(0.0165, 12, 8), skins.tape);
      cap.position.copy(grip.at(-1));
    }
  }

  // 라이더: 뼈대에 씌운 사람. 뼈는 서 있는 자세(who.joints)에서 회전 없이 시작한다
  const rider = new THREE.Group();
  lean.add(rider);
  const PELVIS = J.hip;
  const CHEST = V(0, 0.1, 0).add(PELVIS);
  const REST = { pelvis: PELVIS, chest: CHEST, neck: J.neck, head: J.head };
  for (const i of [0, 1]) Object.assign(REST, { [`thigh${i}`]: J[`thigh${i}`], [`shin${i}`]: J[`knee${i}`], [`foot${i}`]: J[`ankle${i}`], [`upper${i}`]: J[`arm${i}`], [`fore${i}`]: J[`elbow${i}`], [`hand${i}`]: J[`wrist${i}`] });
  const BONES = ['pelvis', 'chest', 'neck', 'head', 'thigh0', 'shin0', 'foot0', 'thigh1', 'shin1', 'foot1', 'upper0', 'fore0', 'hand0', 'upper1', 'fore1', 'hand1']; // 모델에 적힌 순서
  const bones = BONES.map((name) => { const o = new THREE.Bone(); o.name = name; o.position.copy(REST[name]); rider.add(o); return o; });
  const bone = Object.fromEntries(bones.map((o) => [o.name, o]));
  const { head } = bone;
  rider.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const cloths = new THREE.MeshLambertMaterial({ map: who.map, alphaTest: 0.45, side: THREE.DoubleSide });
  const wear = (g) => {
    const m = new THREE.SkinnedMesh(g, cloths);
    m.bind(skeleton, new THREE.Matrix4());
    m.castShadow = true;
    m.frustumCulled = false; // 뼈를 따라 움직이므로 처음 잰 크기를 믿을 수 없다
    rider.add(m);
    return m;
  };
  let core = who.core;
  if (look.helmet !== 'none') {
    // 머리뼈 크기를 재서 헬멧을 맞추고, 밖으로 나오는 머리카락은 안으로 밀어 넣는다
    core = core.clone();
    const [p, uv] = [core.attributes.position.clone(), core.attributes.uv];
    core.setAttribute('position', p);
    const box = new THREE.Box3();
    const hair = (i) => uv.getX(i) < 0.5 && uv.getY(i) > 0.5; // 텍스처의 왼쪽 아래가 머리카락 자리다
    const skinned = (i) => uv.getX(i) < 0.5 && uv.getY(i) < 0.5;
    for (let i = 0; i < p.count; i++) if (skinned(i) && p.getY(i) > J.eye.y + 0.03) box.expandByPoint(dir.fromBufferAttribute(p, i));
    const c = box.getCenter(V(0, 0, 0)).setX(0).setY(J.eye.y + 0.035);
    const r = V((box.max.x - box.min.x) / 2 + 0.024, box.max.y - c.y + 0.034, (box.max.z - box.min.z) / 2 + 0.026);
    for (let i = 0; i < p.count; i++) {
      if (!hair(i)) continue;
      dir.fromBufferAttribute(p, i).sub(c);
      const k = Math.hypot(dir.x / r.x, Math.max(0, dir.y) / r.y, dir.z / r.z);
      if (k > 0.88 && dir.y > -0.03) { dir.x *= 0.88 / k; dir.z *= 0.88 / k; if (dir.y > 0) dir.y *= 0.88 / k; p.setXYZ(i, dir.x + c.x, dir.y + c.y, dir.z + c.z); }
    }
    const shell = pbr(hex('helmet'), 0.35);
    shell.side = THREE.DoubleSide;
    const pad = lam('#1b1d28');
    pad.side = THREE.DoubleSide;
    c.sub(J.head);
    for (const o of helmetShell(c, r, shell, pad)) { o.castShadow = true; head.add(o); }
    // 귀 앞뒤에서 내려와 턱 밑에서 만나는 끈
    const chin = V(0, J.eye.y - 0.118, J.eye.z + 0.035).sub(J.head);
    for (const s of [-1, 1]) for (const z of [-0.035, 0.05]) pipe(head, [V(s * (r.x - 0.012), c.y - 0.005, c.z + z), V(s * (r.x - 0.016), c.y - 0.07, c.z + 0.005 + z * 0.3), V(s * 0.05, chin.y + 0.012, chin.z + 0.03), chin], 0.0035, pad, 12);
  }
  const body = wear(core);
  wear(who.limb);

  // 배달 가방: 뒤에서 늘 보이는 얼굴 같은 부분
  const label = canvasTexture(256, 256, (x) => {
    x.fillStyle = hex('bag'); x.fillRect(0, 0, 256, 256);
    x.fillStyle = '#ffc21a'; x.fillRect(0, 196, 256, 26);
    x.fillStyle = '#fff'; x.font = '118px "Do Hyeon"'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('질주', 128, 104);
  });
  // 밤에는 글자와 노란 띠, 테두리 등이 빛난다
  const lit = emissiveOf(label, 225, 250);
  const rim = lit.image.getContext('2d');
  rim.strokeStyle = '#ffc21a'; rim.lineWidth = 7; rim.strokeRect(9, 9, 238, 238);
  const back = new THREE.MeshLambertMaterial({ map: label, emissive: '#ffffff', emissiveMap: lit, emissiveIntensity: 0 });
  const blue = lam(hex('bag'));
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.24), [blue, blue, blue, blue, back, blue]);
  bag.castShadow = true;
  rider.add(bag);

  // 관절 사이 거리와, 쉬는 자세에서 뼈가 뻗은 쪽
  const span = (a, b) => { const d = V(0, 0, 0).subVectors(J[b], J[a]); return { l: d.length(), d: d.normalize() }; };
  const legs = [0, 1].map((i) => ({ up: span(`thigh${i}`, `knee${i}`), low: span(`knee${i}`, `ankle${i}`) }));
  const arms = [0, 1].map((i) => {
    const [f, n] = [J[`fingers${i}`], J[`palmdir${i}`]];
    const frameOf = (a, b) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, b, V(0, 0, 0).crossVectors(a, b)));
    const flip = V(i ? 1 : -1, 1, 1);
    const [f1, n1] = [HOLD.f.clone().multiply(flip).normalize(), HOLD.n.clone().multiply(flip)];
    n1.addScaledVector(f1, -n1.dot(f1)).normalize();
    n.addScaledVector(f, -n.dot(f)).normalize();
    const turn = frameOf(f1, n1).multiply(frameOf(f, n).invert());
    // 손목은 바에서 주먹 길이만큼 물러난 곳에 온다
    const fist = V(0, 0, 0).subVectors(J[`palm${i}`], J[`wrist${i}`]).addScaledVector(n, 0.03).applyQuaternion(turn);
    return { up: span(`arm${i}`, `elbow${i}`), low: span(`elbow${i}`, `wrist${i}`), turn, wrist: HOLD.at.clone().multiply(flip).add(clamp).sub(fist) };
  });
  const REACH = arms[0].up.l + arms[0].low.l;
  const TOE = [0, 1].map((i) => new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.atan2(J[`toe${i}`].x - J[`ankle${i}`].x, -(J[`toe${i}`].z - J[`ankle${i}`].z)))); // 벌어진 발끝을 앞으로 돌린다
  const SEAT = V(0, 0, 0);
  const saddle = part('saddle', lean);
  saddle.position.copy(clampAt(high));
  SEAT.copy(saddle.position).add(HIP);
  const tubes = postTubes(model, L, post, [saddle.position.y + 0.004, saddle.position.z]);
  for (const m in tubes) mesh(lean, merge(tubes[m]), skins[m]);

  const pt = { hip: V(0, 0, 0), sh: V(0, 0, 0), foot: V(0, 0, 0), knee: V(0, 0, 0), a: V(0, 0, 0), b: V(0, 0, 0), e: V(0, 0, 0) };
  const fwd = V(0, 0.35, -1);
  const state = { air: 0, long: 0, stand: 0, skid: 0, rest: 0, resist: 0, back: 0, hands: 0 };
  const [XAX, qa, qb] = [V(1, 0, 0), new THREE.Quaternion(), new THREE.Quaternion()];
  // 뼈 o를 a에 두고 b를 보게 한다. 쉬는 자세의 방향 d에서 위 뼈(from)를 따라 돌고, 나머지는 가장 짧게 돈다
  const point = (o, a, b, d, from) => { o.position.copy(a); qa.setFromUnitVectors(bv.copy(d).applyQuaternion(from), dir.subVectors(b, a).normalize()); o.quaternion.multiplyQuaternions(qa, from); };
  const bv = V(0, 0, 0);
  // 허리를 숙인 각도로 골반, 가슴, 어깨를 놓는다
  const TORSO = V(0, 0, 0).subVectors(J.sh, CHEST);
  function bow(a) {
    bone.pelvis.quaternion.setFromAxisAngle(XAX, -a * 0.55);
    bone.chest.quaternion.setFromAxisAngle(XAX, -a);
    bone.chest.position.set(0, 0.1, 0).applyQuaternion(bone.pelvis.quaternion).add(pt.hip);
    pt.sh.copy(TORSO).applyQuaternion(bone.chest.quaternion).add(bone.chest.position);
  }
  const armRoot = (i, out) => out.subVectors(J[`arm${i}`], CHEST).applyQuaternion(bone.chest.quaternion).add(bone.chest.position);
  const reach = () => armRoot(0, pt.a).distanceTo(arms[0].wrist) / REACH;

  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.9).rotateX(-Math.PI / 2), shadowBlob);
  blob.position.y = 0.035;
  blob.layers.set(1); // 길에 비치지 않는다(mirror.js)
  root.add(blob);

  // 밤길을 비추는 앞등: 바닥에 번지는 빛
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(9, 26).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#5c5440', alphaMap: shadowBlob.alphaMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.set(0, 0.05, -14.5);
  const shaft = makeShaft(30);
  shaft.position.set(0, 0.95, -0.6);
  root.add(beam, shaft);

  // p: { v, crank, steer, lean, stand, skid, crash, side, rest, t }
  // crash: 충돌 진행도 0~1 (0이면 평상시), rest: 서 있을 때 자세 'ready' | 'win' | 'fail'
  function pose(p, dt) {
    const k = 1 - Math.exp(-dt * 9);
    state.stand += ((p.stand ? 1 : 0) - state.stand) * k;
    state.skid += ((p.skid ? 1 : 0) - state.skid) * k;
    state.long += ((p.long ? 1 : 0) - state.long) * k; // 가슴을 핸들 위로 숙이고 엉덩이를 안장 앞으로 뺀다
    state.air += ((p.air > 0 ? 1 : 0) - state.air) * k * 1.4; // 자전거를 몸 쪽으로 끌어 올린다
    state.resist += ((p.resist ? 1 : 0) - state.resist) * k;
    state.rest += ((p.rest ? 1 : 0) - state.rest) * k;
    state.back += ((p.back ? 1 : 0) - state.back) * k;
    state.hands += ((p.hands ? 1 : 0) - state.hands) * k;
    const wheel = p.wheel || 0;
    const roll = ((p.back ? -p.v : p.v) / R) * dt;
    // 앞으로 고꾸라졌다가 옆으로 눕고, 끝에 다시 일어선다
    const fall = p.crash ? Math.sin(Math.PI * Math.min(1, p.crash) ** 0.7) : 0;
    const buck = p.crash ? Math.max(0, 1 - p.crash * 2.6) : 0;
    const down = p.crash && p.v < 0.3; // 넘어진 채 멈췄으면 팔을 늘어뜨리고 고개를 숙인다
    const won = p.rest === 'win' ? state.rest : 0;
    const slump = p.rest === 'fail' ? state.rest : 0;
    front.rotation.x -= roll;
    if (!p.skid) rear.rotation.x -= roll;
    crank.rotation.x = -p.crank;
    steer.rotation.y = -p.steer * 0.22;

    // 윌리: 뒷바퀴 축을 중심으로 든다
    const lift = wheel * (0.62 + Math.sin(p.t * 3.1) * 0.05);
    const [ay, az] = L.rear;
    // 자전거만 좌우로 기울고 몸은 가운데에 머문다
    const sway = Math.sin(p.crank) * 0.1 * state.stand;
    lean.rotation.z = -p.lean + sway - (p.side || 1) * fall * 1.42 * (p.flat ?? 1) - state.rest * 0.13;
    lean.rotation.x = -Math.sin(buck * Math.PI) * 0.75 + (p.air > 0 ? p.rise * 0.09 : 0) + lift; // 앞바퀴부터 들고 앞바퀴부터 내린다
    blob.position.y = 0.035 - (p.air || 0);
    beam.position.y = 0.05 - (p.air || 0);
    beam.visible = shaft.visible = !!p.dark;
    back.emissiveIntensity = p.dark ? 1 : 0;
    lean.position.y = Math.sin(buck * Math.PI) * 0.22 + fall * 0.1 + ay - ay * Math.cos(lift) + az * Math.sin(lift);
    lean.position.z = az - ay * Math.sin(lift) - az * Math.cos(lift);

    pt.hip.set(sway * 1.1, SEAT.y + state.air * 0.13 - state.rest * 0.07 + state.stand * 0.17 + state.skid * 0.08 + state.long * 0.04 + fall * 0.25, SEAT.z + state.air * 0.12 - state.rest * 0.27 - state.stand * 0.2 - state.skid * 0.3 - state.long * 0.1 - fall * 0.26 + state.resist * 0.05);
    pt.hip.y = Math.min(pt.hip.y, LOW.y + Math.sqrt((LEG * 0.985) ** 2 - (pt.hip.z - LOW.z) ** 2) + fall * 0.3); // 일어서도 아래쪽 발이 페달에 닿는다
    const tuck = Math.min(1, p.v / 18) * (1 - state.stand) * 0.09;
    // 팔이 조금 굽을 만큼 숙이고, 빠르면 더 숙인다. 바를 놓치지 않는 만큼만 일어선다
    let a = 0.1;
    bow(a);
    const slack = 1 + state.hands * 2; // 손을 놓으면 바에 닿지 않아도 된다
    while (a < 1.4 && reach() > 0.96 * slack) bow(a += 0.02);
    a += tuck * 2 * (1 - state.resist) - state.resist * (0.35 + Math.sin(p.crank * 2) * 0.03) + state.long * 0.25 + state.skid * 0.1 + slump * 0.35 - won * 0.5 + fall * 0.3 - wheel * 0.35 - state.hands * 0.1;
    bow(a);
    while (a < 1.5 && fall < 0.3 && reach() > 0.99 * slack) bow(a += 0.02);
    bone.pelvis.position.copy(pt.hip);
    head.rotation.set(-0.12 + tuck * 1.5 - slump * 0.8 + won * 0.2 + fall * (down ? -0.7 : 0.4), -p.steer * 0.35 + state.back * 1.3, p.lean * 0.6); // 뒤로 달릴 때는 어깨 너머로 본다
    bone.neck.position.subVectors(J.neck, CHEST).applyQuaternion(bone.chest.quaternion).add(bone.chest.position);
    bone.neck.quaternion.copy(bone.chest.quaternion).slerp(head.quaternion, 0.5);
    head.position.subVectors(J.head, J.neck).applyQuaternion(bone.neck.quaternion).add(bone.neck.position);
    dir.subVectors(pt.sh, pt.hip).normalize();
    bag.position.addVectors(pt.hip, pt.sh).multiplyScalar(0.5).addScaledVector(dir, 0.05).add(pt.a.set(0, -dir.z * 0.23, dir.y * 0.23));
    bag.rotation.x = Math.atan2(dir.z, dir.y);

    for (const i of [0, 1]) {
      const sd = i ? 1 : -1;
      const c = p.crank + (i ? 0 : Math.PI);
      pt.foot.set(sd * 0.133, BB.y + Math.cos(c) * CRANK, BB.z - Math.sin(c) * CRANK);
      const foot = bone[`foot${i}`];
      const pitch = -0.2 + Math.sin(c) * 0.18;
      pedals[i].position.copy(pt.foot).setX(0);
      pedals[i].rotation.x = pitch;
      foot.quaternion.setFromAxisAngle(XAX, pitch);
      pt.foot.sub(pt.b.copy(SOLE[i]).applyQuaternion(foot.quaternion));
      foot.quaternion.multiply(TOE[i]);
      if (i) pt.foot.lerp(pt.b.set(0.34, 0.13, 0.02), state.rest); // 한 발을 땅에 딛는다
      pt.foot.x += sd * fall * 0.3;
      pt.foot.z += fall * (i ? -0.25 : 0.3);
      pt.a.subVectors(J[`thigh${i}`], PELVIS).applyQuaternion(bone.pelvis.quaternion).add(pt.hip);
      const { up, low } = legs[i];
      joint(pt.a, pt.foot, up.l, low.l, fwd, pt.knee);
      point(bone[`thigh${i}`], pt.a, pt.knee, up.d, bone.pelvis.quaternion);
      point(bone[`shin${i}`], pt.knee, pt.foot, low.d, bone[`thigh${i}`].quaternion);
      foot.position.copy(pt.knee).addScaledVector(dir, low.l); // 다리가 모자라면 발이 페달에서 뜬다
    }
    nose.updateWorldMatrix(true, false);
    grab.copy(lean.matrixWorld).invert().multiply(nose.matrixWorld);
    qb.setFromRotationMatrix(grab);
    for (const i of [0, 1]) {
      const sd = i ? 1 : -1;
      const { up, low, turn, wrist } = arms[i];
      armRoot(i, pt.a);
      pt.b.copy(wrist).applyMatrix4(grab);
      pt.b.lerp(pt.e.set(sd * (down ? 0.34 : 0.62), pt.sh.y + (down ? -0.42 : 0.18 + Math.sin(p.t * 25 + i * 2) * 0.12), pt.sh.z - 0.2), Math.min(1, fall * 1.5));
      pt.b.lerp(pt.e.set(sd * 0.72, pt.sh.y + 0.06 + Math.sin(p.t * 2 + i * 2) * 0.04, pt.sh.z - 0.08), state.hands);
      if (i) pt.b.lerp(pt.e.set(0.4, pt.sh.y + 0.5 + Math.sin(p.t * 7) * 0.05, pt.sh.z - 0.05), won);
      joint(pt.a, pt.b, up.l, low.l, pt.e.set(sd * 0.7, -0.7, 0.2), pt.knee);
      const [upper, fore, fist] = [bone[`upper${i}`], bone[`fore${i}`], bone[`hand${i}`]];
      point(upper, pt.a, pt.knee, up.d, bone.chest.quaternion);
      point(fore, pt.knee, pt.b, low.d, upper.quaternion);
      fist.position.copy(pt.knee).addScaledVector(dir, low.l);
      // 평소에는 바를 감아쥐고, 손을 놓으면 팔뚝을 따라간다
      fist.quaternion.multiplyQuaternions(qb, turn).slerp(fore.quaternion, Math.max(Math.min(1, fall * 1.5), i ? won : 0, state.hands));
    }
  }
  const grab = new THREE.Matrix4();
  // 목도리: 목에 두른 고리와, 뒤로 늘어져 바람을 타는 천
  const [COLS, ROWS] = [4, 13];
  let cloth = null;
  let strip = null;
  const knot = new THREE.Group();
  if (look.scarf && look.scarf !== 'none') {
    const wool = lam(hex('scarf'));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.03, 8, 16).rotateX(Math.PI / 2), wool);
    ring.castShadow = true;
    knot.add(ring);
    rider.add(knot);
    cloth = makeCloth(COLS, ROWS, 0.17, 0.95);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cloth.n * 3), 3));
    const [base, tail] = [new THREE.Color(hex('scarf')), new THREE.Color(look.scarf === 'white' ? '#e63329' : '#ffffff')];
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: cloth.n }, (_, i) => [8, 9, 11].includes(Math.floor(i / COLS)) ? tail.toArray() : base.toArray()).flat(), 3));
    const idx = [];
    for (let r = 0; r + 1 < ROWS; r++) for (let c = 0; c + 1 < COLS; c++) { const a = r * COLS + c; idx.push(a, a + COLS, a + 1, a + 1, a + COLS, a + COLS + 1); }
    g.setIndex(idx);
    strip = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    strip.castShadow = true;
    strip.frustumCulled = false;
    root.add(strip);
  }
  const last = V(0, 0, 0);
  const pins = Array.from({ length: COLS }, () => [0, 0, 0]);
  const [wind, w0] = [V(0, 0, 0), V(0, 0, 0)];
  const inv = new THREE.Matrix4();
  const HALF = [0.205, 0.205, 0.145]; // 가방의 반 크기에 여유를 더한 것
  // 자리를 잡은 뒤(path.place) 부른다. 자전거를 따라 움직이는 좌표에서 풀고, 달리는 속도만큼 맞바람을 준다
  function flutter(dt, t) {
    if (!cloth || !(dt > 0)) return;
    knot.position.copy(bone.neck.position).add(w0.set(0, 0.02, 0).applyQuaternion(bone.neck.quaternion));
    knot.quaternion.copy(bone.neck.quaternion);
    root.updateMatrixWorld(true);
    w0.subVectors(root.position, last).divideScalar(-dt);
    last.copy(root.position);
    if (w0.length() > 40) w0.set(0, 0, 0); // 자리를 옮긴 것이지 달린 게 아니다
    wind.lerp(w0, 1 - Math.exp(-dt * 8));
    pins.forEach((p, i) => { knot.localToWorld(w0.set(-0.075 + i * 0.05, 0.01, 0.095)).sub(root.position); w0.toArray(p); });
    const gust = 0.5 + wind.length() * 0.22;
    const blow = [wind.x + 0.8, wind.y, wind.z + 0.4];
    inv.copy(bag.matrixWorld).invert();
    cloth.step(dt, pins, (i, k) => blow[k] + gust * Math.sin(t * (7 + k * 2.3) - Math.floor(i / COLS) * 0.75 + k * 2 + (i % COLS) * 0.3), (p, a) => {
      w0.set(p[a], p[a + 1], p[a + 2]).add(root.position).applyMatrix4(inv);
      if (Math.abs(w0.x) > HALF[0] || Math.abs(w0.y) > HALF[1] || w0.z > HALF[2] || w0.z < -0.45) return; // 등과 가방 사이로 빠지지 않게 몸통까지 한 덩어리로 본다
      const [up, out] = [HALF[1] - w0.y, HALF[2] - w0.z]; // 가방 위나 뒤 가운데 가까운 쪽으로 밀어낸다
      if (up < out) w0.y = HALF[1]; else w0.z = HALF[2];
      w0.applyMatrix4(bag.matrixWorld).sub(root.position).toArray(p, a);
    }, w0.set(0, 0, 1).transformDirection(root.matrixWorld).toArray());
    inv.copy(root.matrixWorld).invert();
    const at = strip.geometry.attributes.position;
    for (let i = 0; i < cloth.n; i++) { w0.fromArray(cloth.p, i * 3).add(root.position).applyMatrix4(inv); at.setXYZ(i, w0.x, w0.y, w0.z); }
    at.needsUpdate = true;
    strip.geometry.computeVertexNormals();
  }

  // 다시 일어선 뒤 잠깐 비쳐 보인다
  const mats = new Set();
  root.traverse((o) => { if (![blob, beam, shaft].includes(o) && o.material) for (const m of [o.material].flat()) mats.add(m); });
  let shown = 1;
  const fade = (k) => { if (k !== shown) for (const m of mats) { m.transparent = k < 1; m.opacity = k; m.needsUpdate = true; } shown = k; };
  // 1인칭: 머리와 몸통은 화면에서만 빼고(그림자는 남는다) 눈 자리를 알려 준다. 스키드로 몸을 실으면 몸통이 눈앞까지 나온다
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const own = new Map();
  for (const part of [head, body, bag, knot, strip]) part?.traverse((o) => { if (o.isMesh) own.set(o, o.material); });
  const EYE = V(0, 0.02, 0.25).add(J.eye).sub(J.head);
  const eye = (out) => head.localToWorld(out.copy(EYE));
  const firstPerson = (on) => { for (const [o, m] of own) o.material = on ? unseen : m; };
  return { root, pose, flutter, fade, eye, firstPerson };
}
