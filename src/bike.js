// 픽시와 라이더. 고정기어라 페달, 다리, 뒷바퀴가 항상 함께 움직인다.
import * as THREE from '../vendor/three.js';
import { canvasTexture, shadowBlob } from './geo.js';

export const FRAMES = {
  yellow: { name: '은행잎', color: '#ffc21a' },
  red: { name: '브레이크등', color: '#e63329' },
  blue: { name: '간선버스', color: '#1d6fd1' },
  mint: { name: '새벽 민트', color: '#41d6b5' },
  black: { name: '아스팔트', color: '#23263a' },
};
export const WHEELS = {
  spoke: { name: '스포크' },
  deep: { name: '딥림' },
  tri: { name: '트라이스포크' },
  disc: { name: '디스크' },
};

const R = 0.34;
const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lam = (color) => new THREE.MeshLambertMaterial({ color });
const dir = new THREE.Vector3();

function limb(r0, r1, material) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, 8), material);
  m.castShadow = true;
  return m;
}
function setLimb(m, a, b) {
  dir.subVectors(b, a);
  const l = dir.length();
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.scale.set(1, l, 1);
  m.quaternion.setFromUnitVectors(UP, dir.divideScalar(l));
}
const tube = (parent, a, b, r, material) => { const m = limb(r, r, material); setLimb(m, a, b); parent.add(m); return m; };
const ball = (parent, p, r, material) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), material); m.position.copy(p); m.castShadow = true; parent.add(m); return m; };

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

function makeWheel(kind, accent) {
  const g = new THREE.Group();
  const tire = lam('#1c1d26');
  const metal = lam('#dfe3ea');
  const t = new THREE.Mesh(new THREE.TorusGeometry(R - 0.018, 0.02, 8, 36), tire);
  t.castShadow = true;
  g.add(t);
  const depth = { spoke: 0.02, deep: 0.075, tri: 0.05, disc: 0.05 }[kind];
  const rim = new THREE.Mesh(new THREE.RingGeometry(R - 0.03 - depth, R - 0.025, 36), new THREE.MeshLambertMaterial({ color: kind === 'spoke' ? '#dfe3ea' : accent, side: THREE.DoubleSide }));
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.09, 10), metal);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  if (kind === 'spoke' || kind === 'deep') {
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.006, R - 0.04, 0.006), metal);
      const a = (i / 12) * Math.PI * 2;
      s.position.set((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, 0);
      s.rotation.z = a - Math.PI / 2;
      g.add(s);
    }
  } else if (kind === 'tri') {
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.075, R - 0.05, 0.022), lam(accent));
      const a = (i / 3) * Math.PI * 2;
      s.position.set((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, 0);
      s.rotation.z = a - Math.PI / 2;
      g.add(s);
    }
  } else {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.03, R - 0.03, 0.018, 36), lam(accent));
    d.rotation.x = Math.PI / 2;
    g.add(d);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.022), lam('#ffffff'));
    mark.position.y = 0.17;
    g.add(mark);
  }
  g.rotation.y = Math.PI / 2; // 바퀴 축을 x로
  const spin = new THREE.Group();
  spin.add(g);
  return spin;
}

export function makeBike({ frame = 'yellow', wheel = 'spoke' } = {}) {
  const root = new THREE.Group();   // 도로 위 위치
  const lean = new THREE.Group();   // 기울기
  root.add(lean);
  const paint = lam(FRAMES[frame].color);
  const dark = lam('#262838');
  const metal = lam('#c9ced8');
  const accent = frame === 'black' ? '#ffc21a' : frame === 'yellow' ? '#23263a' : FRAMES[frame].color;

  const BB = V(0, 0.29, 0.06);
  const SEAT = V(0, 0.93, 0.27);
  const REAR = V(0, R, 0.47);
  const FRONT = V(0, R, -0.53);
  const HEAD = V(0, 0.82, -0.36);
  const HEADLOW = V(0, 0.7, -0.4);
  const SEATTOP = V(0, 0.79, 0.225);
  tube(lean, BB, SEATTOP, 0.021, paint);
  tube(lean, SEATTOP, HEAD, 0.02, paint);
  tube(lean, BB, HEADLOW, 0.024, paint);
  tube(lean, SEATTOP, SEAT, 0.015, metal);
  for (const x of [-0.05, 0.05]) {
    tube(lean, V(x * 0.4, BB.y, BB.z), V(x, REAR.y, REAR.z), 0.013, paint);
    tube(lean, V(x * 0.4, SEATTOP.y - 0.02, SEATTOP.z), V(x, REAR.y, REAR.z), 0.012, paint);
  }
  const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 0.27), dark);
  saddle.position.copy(SEAT);
  lean.add(saddle);

  const rear = makeWheel(wheel, accent);
  rear.position.copy(REAR);
  lean.add(rear);
  const cog = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.01, 12), metal);
  cog.rotation.z = Math.PI / 2;
  cog.position.set(0.06, REAR.y, REAR.z);
  lean.add(cog);

  // 조향축에 달린 앞부분
  const steer = new THREE.Group();
  steer.position.copy(HEAD);
  lean.add(steer);
  const rel = (p) => p.clone().sub(HEAD);
  tube(steer, V(0, 0, 0), rel(HEADLOW), 0.026, paint);
  for (const x of [-0.045, 0.045]) tube(steer, rel(V(x, HEADLOW.y, HEADLOW.z)), rel(V(x, FRONT.y, FRONT.z)), 0.013, paint);
  const STEM = rel(V(0, 0.93, -0.42));
  tube(steer, V(0, 0, 0), STEM, 0.016, metal);
  tube(steer, STEM.clone().setX(-0.25), STEM.clone().setX(0.25), 0.013, dark);
  for (const x of [-0.25, 0.25]) tube(steer, STEM.clone().setX(x), STEM.clone().add(V(x, 0.03, -0.12)), 0.018, dark);
  const front = makeWheel(wheel === 'disc' ? 'deep' : wheel, accent);
  front.position.copy(rel(FRONT));
  steer.add(front);

  // 크랭크
  const crank = new THREE.Group();
  crank.position.copy(BB);
  lean.add(crank);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.012, 24), metal);
  ring.rotation.z = Math.PI / 2;
  ring.position.x = 0.06;
  crank.add(ring);
  tube(crank, V(0.08, 0, 0), V(0.08, 0.17, 0), 0.012, metal);
  tube(crank, V(-0.08, 0, 0), V(-0.08, -0.17, 0), 0.012, metal);
  for (const y of [0.05, -0.05]) tube(lean, V(0.06, BB.y + y * 1.8, BB.z), V(0.06, REAR.y + y * 0.7, REAR.z), 0.005, dark);

  // 라이더
  const skin = lam('#f0b994');
  const jacket = lam('#f4f6fa');
  const pants = lam('#2f4470');
  const shoes = lam('#e63329');
  const rider = new THREE.Group();
  lean.add(rider);
  const legs = [0, 1].map(() => ({ thigh: limb(0.075, 0.09, pants), shin: limb(0.045, 0.066, pants), foot: new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.075, 0.25), shoes), knee: new THREE.Mesh(new THREE.SphereGeometry(0.073, 10, 8), pants) }));
  const arms = [0, 1].map(() => ({ upper: limb(0.048, 0.06, jacket), fore: limb(0.036, 0.048, jacket), hand: new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), skin), elbow: new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), jacket) }));
  for (const l of [...legs, ...arms]) for (const k in l) { l[k].castShadow = true; rider.add(l[k]); }
  const hips = ball(rider, V(0, 0, 0), 0.135, pants);
  const torso = limb(0.13, 0.155, jacket);
  rider.add(torso);
  const chest = ball(rider, V(0, 0, 0), 0.158, jacket);
  chest.scale.set(1.2, 0.95, 0.95);
  const head = new THREE.Group();
  rider.add(head);
  ball(head, V(0, 0.03, 0), 0.135, skin);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), lam('#e63329'));
  helmet.position.y = 0.05;
  helmet.scale.set(0.95, 1, 1.15);
  helmet.castShadow = true;
  head.add(helmet);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 6, 20, Math.PI), lam('#ffffff'));
  stripe.rotation.y = Math.PI / 2;
  stripe.scale.set(1.17, 1.02, 1.6);
  stripe.position.y = 0.05;
  head.add(stripe);
  const glasses = new THREE.Mesh(new THREE.CylinderGeometry(0.139, 0.139, 0.052, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76), new THREE.MeshLambertMaterial({ color: '#23263a', side: THREE.DoubleSide }));
  glasses.position.y = 0.045;
  head.add(glasses);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), skin);
  nose.position.set(0, 0.005, -0.137);
  head.add(nose);
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.137, 0.009, 6, 18, Math.PI), dark);
  strap.rotation.z = Math.PI;
  strap.position.set(0, 0.05, -0.02);
  head.add(strap);
  tube(head, V(0, -0.16, 0.05), V(0, -0.05, 0.01), 0.055, skin);

  // 배달 가방: 뒤에서 늘 보이는 얼굴 같은 부분
  const face = canvasTexture(256, 256, (x) => {
    x.fillStyle = '#0b5fb0'; x.fillRect(0, 0, 256, 256);
    x.fillStyle = '#ffc21a'; x.fillRect(0, 196, 256, 26);
    x.fillStyle = '#fff'; x.font = '118px "Do Hyeon"'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText('질주', 128, 104);
  });
  const blue = lam('#0b5fb0');
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.27), [blue, blue, lam('#0a4f93'), blue, new THREE.MeshLambertMaterial({ map: face }), blue]);
  bag.castShadow = true;
  rider.add(bag);

  const pt = { hip: V(0, 0, 0), sh: V(0, 0, 0), foot: V(0, 0, 0), knee: V(0, 0, 0), a: V(0, 0, 0), b: V(0, 0, 0), e: V(0, 0, 0) };
  const fwd = V(0, 0.35, -1);
  const state = { stand: 0, skid: 0, rest: 0, resist: 0 };

  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.9).rotateX(-Math.PI / 2), shadowBlob);
  blob.position.y = 0.035;
  root.add(blob);

  // p: { v, crank, steer, lean, stand, skid, crash, side, rest, t }
  // crash: 충돌 진행도 0~1 (0이면 평상시), rest: 서 있을 때 자세 'ready' | 'win' | 'fail'
  function pose(p, dt) {
    const k = 1 - Math.exp(-dt * 9);
    state.stand += ((p.stand ? 1 : 0) - state.stand) * k;
    state.skid += ((p.skid ? 1 : 0) - state.skid) * k;
    state.resist += ((p.resist ? 1 : 0) - state.resist) * k;
    state.rest += ((p.rest ? 1 : 0) - state.rest) * k;
    // 앞으로 고꾸라졌다가 옆으로 눕고, 끝에 다시 일어선다
    const fall = p.crash ? Math.sin(Math.PI * Math.min(1, p.crash) ** 0.7) : 0;
    const buck = p.crash ? Math.max(0, 1 - p.crash * 2.6) : 0;
    const won = p.rest === 'win' ? state.rest : 0;
    const slump = p.rest === 'fail' ? state.rest : 0;
    front.rotation.x -= (p.v / R) * dt;
    if (!p.skid) rear.rotation.x -= (p.v / R) * dt;
    crank.rotation.x = -p.crank;
    steer.rotation.y = -p.steer * 0.22;

    const sway = Math.sin(p.crank) * 0.16 * state.stand;
    lean.rotation.z = -p.lean + sway - (p.side || 1) * fall * 1.15 - state.rest * 0.13;
    lean.rotation.x = -Math.sin(buck * Math.PI) * 0.75;
    lean.position.y = Math.sin(buck * Math.PI) * 0.22;

    pt.hip.set(-sway * 0.9, 1.0 - state.rest * 0.1 + state.stand * 0.13 + state.skid * 0.06 + fall * 0.3, 0.24 - state.stand * 0.16 - state.skid * 0.26 - fall * 0.2 + state.resist * 0.09);
    const tuck = Math.min(1, p.v / 18) * (1 - state.stand) * 0.09;
    pt.sh.set(-sway * 0.5, 1.4 - tuck * (1 - state.resist) + state.resist * (0.1 + Math.sin(p.crank * 2) * 0.02) + state.stand * 0.06 + fall * 0.16 + won * 0.1 - slump * 0.16, -0.14 - tuck + state.resist * 0.16 - state.stand * 0.08 - state.skid * 0.06 - fall * 0.22 + won * 0.16 - slump * 0.08);
    hips.position.copy(pt.hip);
    setLimb(torso, pt.hip, pt.sh);
    chest.position.copy(pt.sh);
    head.position.set(pt.sh.x, pt.sh.y + 0.25, pt.sh.z - 0.12);
    head.rotation.set(-0.05 + tuck * 2 - slump * 0.9 + won * 0.2 + fall * 0.5, -p.steer * 0.35, p.lean * 0.6);
    dir.subVectors(pt.sh, pt.hip).normalize();
    bag.position.addVectors(pt.hip, pt.sh).multiplyScalar(0.5).add(pt.a.set(0, -dir.z * 0.27 + 0.07, dir.y * 0.27));
    bag.rotation.x = Math.atan2(dir.z, dir.y) * 0.8;

    legs.forEach((l, i) => {
      const sd = i ? 1 : -1;
      const a = p.crank + (i ? 0 : Math.PI);
      pt.foot.set(sd * 0.12, BB.y + Math.cos(a) * 0.17 + 0.07, BB.z - Math.sin(a) * 0.17 + 0.03);
      if (i) pt.foot.lerp(pt.b.set(0.36, 0.13, 0.05), state.rest); // 한 발을 땅에 딛는다
      pt.foot.x += sd * fall * 0.3;
      pt.foot.z += fall * (i ? -0.25 : 0.3);
      pt.a.set(pt.hip.x + sd * 0.085, pt.hip.y - 0.03, pt.hip.z);
      joint(pt.a, pt.foot, 0.44, 0.44, fwd, pt.knee);
      pt.knee.x += sd * 0.02;
      setLimb(l.thigh, pt.a, pt.knee);
      setLimb(l.shin, pt.knee, pt.foot);
      l.knee.position.copy(pt.knee);
      l.foot.position.set(pt.foot.x, pt.foot.y - 0.04, pt.foot.z - 0.05);
      l.foot.rotation.x = Math.sin(a) * 0.25;
    });
    arms.forEach((l, i) => {
      const sd = i ? 1 : -1;
      pt.a.set(pt.sh.x + sd * 0.17, pt.sh.y, pt.sh.z);
      pt.b.set(sd * 0.25 * Math.cos(steer.rotation.y), 0.97, -0.5 - sd * 0.25 * Math.sin(steer.rotation.y));
      pt.b.lerp(pt.e.set(sd * 0.62, pt.sh.y + 0.18 + Math.sin(p.t * 25 + i * 2) * 0.12, pt.sh.z - 0.2), Math.min(1, fall * 1.5));
      if (!i) pt.b.lerp(pt.e.set(-0.3, pt.sh.y + 0.5 + Math.sin(p.t * 7) * 0.05, pt.sh.z - 0.05), won);
      joint(pt.a, pt.b, 0.29, 0.29, pt.e.set(sd * 0.8, -0.6, 0.2), pt.knee);
      setLimb(l.upper, pt.a, pt.knee);
      setLimb(l.fore, pt.knee, pt.b);
      l.elbow.position.copy(pt.knee);
      l.hand.position.copy(pt.b);
    });
  }
  return { root, pose };
}
