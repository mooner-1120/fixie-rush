// 픽시와 라이더. 고정기어라 페달, 다리, 뒷바퀴가 항상 함께 움직인다.
import * as THREE from '../vendor/three.js';
import { canvasTexture, shadowBlob, flatMaterial, emissiveOf } from './geo.js';
import { makeCloth } from './cloth.js';

const color = (name, hex) => ({ name, color: hex });
// 차고에서 고르는 부품. color가 있으면 색 견본으로 보여 준다.
export const PARTS = {
  frame: { yellow: color('은행잎', '#ffc21a'), red: color('브레이크등', '#e63329'), blue: color('간선버스', '#1d6fd1'), mint: color('새벽 민트', '#41d6b5'), pink: color('벚꽃', '#ff8fb1'), green: color('마을버스', '#3aa655'), purple: color('노을', '#7d5ac7'), orange: color('감귤', '#ff7a1a'), white: color('두부', '#f4f5f7'), black: color('아스팔트', '#23263a'), chrome: { ...color('크롬', '#dfe8f2'), shine: 90 }, plated: { ...color('금도금', '#f0b62a'), shine: 70 }, neon: { ...color('네온', '#2bff9a'), glow: true } },
  wheel: { spoke: { name: '스포크' }, deep: { name: '딥림' }, tri: { name: '트라이스포크' }, disc: { name: '디스크' } },
  rim: { silver: color('은색', '#c8cdd2'), black: color('검정', '#262838'), gold: color('금색', '#d9a520'), white: color('흰색', '#f4f5f7'), red: color('빨강', '#e63329'), blue: color('파랑', '#1d6fd1'), mint: color('민트', '#41d6b5'), pink: color('분홍', '#ff8fb1') },
  tire: { black: color('검정', '#1c1d26'), gum: color('생고무', '#b98550'), white: color('흰색', '#e9ebef'), red: color('빨강', '#c92f28'), blue: color('파랑', '#235fb0') },
  bar: { drop: { name: '드롭바' }, flat: { name: '일자바' }, horn: { name: '불혼' } },
  seat: { black: color('검정', '#262838'), brown: color('갈색', '#8a4f2b'), white: color('흰색', '#eef0f3'), red: color('빨강', '#d8352a'), blue: color('파랑', '#2b69bd'), yellow: color('노랑', '#f4b81c') },
  rider: Object.fromEntries(['male_e', 'male_b', 'male_a', 'male_c', 'male_d', 'male_f', 'female_a', 'female_b', 'female_c', 'female_d', 'female_e', 'female_f'].map((k, i) => [k, { name: `라이더 ${i + 1}` }])),
  helmet: { red: color('빨강', '#e63329'), white: color('흰색', '#f4f5f7'), black: color('검정', '#23263a'), yellow: color('노랑', '#ffc21a'), blue: color('파랑', '#1d6fd1'), mint: color('민트', '#41d6b5'), none: { name: '안 씀' } },
  bag: { blue: color('파랑', '#0b5fb0'), red: color('빨강', '#d8352a'), black: color('검정', '#23263a'), mint: color('민트', '#1fb391'), orange: color('주황', '#ff7a1a'), purple: color('보라', '#7d5ac7') },
  scarf: { yellow: color('노랑', '#ffc21a'), red: color('빨강', '#e63329'), white: color('흰색', '#f4f5f7'), blue: color('파랑', '#1d6fd1'), mint: color('민트', '#41d6b5'), pink: color('분홍', '#ff8fb1'), none: { name: '안 맴' } },
};

const R = 0.35;
const GOLD = '#ffce2e'; // 비친 색과 곱해지므로 견본보다 밝게 잡는다
const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const lam = (color) => new THREE.MeshLambertMaterial({ color, flatShading: true });
const dir = new THREE.Vector3();

function limb(r0, r1, material) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 1, 8), material);
  m.castShadow = true;
  return m;
}
const basis = new THREE.Matrix4();
const bx = new THREE.Vector3();
const bz = new THREE.Vector3();
function setLimb(m, a, b) {
  dir.subVectors(b, a);
  const l = dir.length();
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.scale.set(1, l, 1);
  dir.divideScalar(l);
  // 넓은 면이 늘 옆을 보게 x축을 좌우에 맞춘다
  bz.crossVectors(bx.set(1, 0, 0), dir).normalize();
  if (bz.lengthSq() < 0.5) bz.set(0, 0, 1);
  bx.crossVectors(dir, bz);
  m.quaternion.setFromRotationMatrix(basis.makeBasis(bx, dir, bz));
}
// 뼈는 a에서 b로 뻗고, 쉴 때 길이 len보다 멀면 늘어난다
const setBone = (o, a, b, len) => { setLimb(o, a, b); o.scale.y /= len; o.position.copy(a); };
const tube = (parent, a, b, r, material) => { const m = limb(r, r, material); setLimb(m, a, b); parent.add(m); return m; };
const ball = (parent, p, r, material) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), material); m.position.copy(p); m.castShadow = true; parent.add(m); return m; };

// 뼈대에 씌울 살: 뼈를 따라 둥근 네모 단면을 이어 붙인다. 이음매의 점은 두 뼈를 함께 따라가 관절이 끊기지 않는다
class Skin {
  constructor(bones) { this.bones = bones; this.pos = []; this.nor = []; this.col = []; this.bone = []; this.wt = []; this.idx = []; }
  get n() { return this.pos.length / 3; }
  vertex(p, k, b0, b1 = 0, w1 = 0) { this.pos.push(p.x, p.y, p.z); this.nor.push(0, 1, 0); this.col.push(k.r, k.g, k.b); this.bone.push(b0, b1, 0, 0); this.wt.push(1 - w1, w1, 0, 0); }
  // rings: [뼈, 뼈를 따라 잰 거리, 폭, 두께, 색, 함께 따라갈 뼈, 그 비중]
  loft(rings, sides = 10) {
    const p = new THREE.Vector3();
    const start = this.n;
    const bend = (v) => Math.sign(v) * Math.abs(v) ** 0.62;
    rings.forEach(([b, y, w, d, k, b1, w1]) => {
      for (let i = 0; i < sides; i++) { const a = ((i + 0.5) / sides) * Math.PI * 2; this.vertex(p.set((bend(Math.cos(a)) * w) / 2, y, (bend(Math.sin(a)) * d) / 2).applyMatrix4(this.bones[b].matrixWorld), k, b, b1, w1); }
    });
    for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < sides; i++) {
      const [a, c] = [start + r * sides + i, start + r * sides + ((i + 1) % sides)];
      this.idx.push(a, a + sides, c, c, a + sides, c + sides);
    }
    for (const [r, turn] of [[0, 0], [rings.length - 1, 1]]) for (let i = 1; i + 1 < sides; i++) { const a = start + r * sides; this.idx.push(a, ...(turn ? [a + i + 1, a + i] : [a + i, a + i + 1])); }
  }
  // 만들어 둔 모양을 붙인다. weigh는 점마다 두 번째 뼈의 비중을 정한다
  add(g, m, b0, k, b1 = 0, weigh = () => 0) {
    const [p, q, start] = [new THREE.Vector3(), new THREE.Vector3(), this.n];
    const [a, u, c] = [g.attributes.position, g.attributes.normal, g.attributes.color];
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i).applyMatrix4(m);
      this.vertex(p, k || new THREE.Color().fromBufferAttribute(c, i), b0, b1, weigh(p));
      q.fromBufferAttribute(u, i).applyMatrix3(nm).normalize().toArray(this.nor, this.nor.length - 3);
    }
    for (let i = 0; i < (g.index ? g.index.count : a.count); i++) this.idx.push(start + (g.index ? g.index.getX(i) : i));
  }
  mesh(material, skeleton) {
    const g = new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['skinWeight', this.wt, 4]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.bone, 4));
    g.setIndex(this.idx);
    const m = new THREE.SkinnedMesh(g, material);
    m.bind(skeleton, new THREE.Matrix4());
    m.castShadow = true;
    m.frustumCulled = false; // 뼈를 따라 움직이므로 처음 잰 크기를 믿을 수 없다
    return m;
  }
}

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
const dish = (pts) => new THREE.LatheGeometry([...pts, ...pts.map(([r, y]) => [r, -y]).reverse()].map(([r, y]) => new THREE.Vector2(r, y)), 40).rotateX(Math.PI / 2);

function makeWheel(kind, skin, tireColor) {
  const g = new THREE.Group();
  const tire = lam(tireColor);
  const metal = lam('#dfe3ea');
  const t = new THREE.Mesh(new THREE.TorusGeometry(R - 0.018, 0.02, 8, 36), tire);
  t.castShadow = true;
  g.add(t);
  const depth = { deep: 0.075, tri: 0.05, disc: 0.05 }[kind];
  const rim = new THREE.Mesh(dish([[R - 0.03 - depth, 0.004], [R - 0.03 - depth * 0.5, 0.017], [R - 0.022, 0.008]]), skin);
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.09, 10), metal);
  hub.rotation.x = Math.PI / 2;
  g.add(hub);
  if (kind === 'deep') {
    for (let i = 0; i < 12; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.006, R - 0.04, 0.006), metal);
      const a = (i / 12) * Math.PI * 2;
      s.position.set((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, 0);
      s.rotation.z = a - Math.PI / 2;
      g.add(s);
    }
  } else if (kind === 'tri') {
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.032, R - 0.05, 6).scale(1, 1, 0.4), skin);
      const a = (i / 3) * Math.PI * 2;
      s.position.set((Math.cos(a) * R) / 2, (Math.sin(a) * R) / 2, 0);
      s.rotation.z = a - Math.PI / 2;
      g.add(s);
    }
  } else {
    const d = new THREE.Mesh(dish([[0.02, 0.06], [0.11, 0.045], [0.125, 0.03], [0.21, 0.027], [0.225, 0.012], [R - 0.03, 0.006]]), skin);
    g.add(d);
  }
  g.rotation.y = Math.PI / 2; // 바퀴 축을 x로
  const spin = new THREE.Group();
  spin.add(g);
  return spin;
}

// 도금 프레임에 비치는 하늘과 땅
const mirrors = {};
const skyMirror = (gold) => {
  if (mirrors[gold]) return mirrors[gold];
  const mirror = mirrors[gold] = canvasTexture(64, 128, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 128);
    for (const [at, c] of gold ? [[0, '#d9d9d9'], [0.34, '#ffffff'], [0.49, '#ffffff'], [0.53, '#a8a29a'], [0.62, '#cfcac0'], [1, '#f4f0e8']] : [[0, '#8fb8e6'], [0.36, '#ffffff'], [0.48, '#ffffff'], [0.5, '#2b3040'], [0.62, '#5c6272'], [1, '#a9a098']]) g.addColorStop(at, c);
    x.fillStyle = g; x.fillRect(0, 0, 64, 128);
  });
  mirror.mapping = THREE.EquirectangularReflectionMapping;
  return mirror;
};

// look: PARTS의 종류마다 고른 id. kit: 자전거 모델 조각, people: 캐릭터별 몸 조각
export function makeBike(look, kit, people) {
  const flat = flatMaterial.clone();
  const root = new THREE.Group();   // 도로 위 위치
  const lean = new THREE.Group();   // 기울기
  root.add(lean);
  const hex = (kind) => PARTS[kind][look[kind]].color;
  const skins = { paint: lam(hex('frame')), leather: lam(hex('seat')), tyre: lam(hex('tire')), rim: lam(hex('rim')), chrome: lam('#cfd4dc'), trim: lam('#262838') };
  skins.tape = skins.leather;
  const { shine, glow } = PARTS.frame[look.frame];
  if (shine) skins.paint = new THREE.MeshPhongMaterial({ color: look.frame === 'plated' ? GOLD : hex('frame'), specular: '#ffffff', shininess: shine, envMap: skyMirror(look.frame === 'plated'), reflectivity: 1 });
  if (look.rim === 'gold') skins.rim = new THREE.MeshPhongMaterial({ color: GOLD, specular: '#ffffff', shininess: 60, envMap: skyMirror(true), reflectivity: 0.9 });
  if (glow) Object.assign(skins.paint, { emissive: new THREE.Color(hex('frame')), emissiveIntensity: 0.75 });
  const group = (name, parent) => {
    const g = new THREE.Group();
    g.position.copy(kit[name].at).sub(parent === lean ? V(0, 0, 0) : parent.position);
    for (const [m, geo] of Object.entries(kit[name].meshes)) {
      const o = new THREE.Mesh(geo, name === 'bar' ? skins.tape : skins[m]);
      o.castShadow = true;
      g.add(o);
    }
    parent.add(g);
    return g;
  };
  const BB = kit.crank.at;
  group('frame', lean);
  // 조향축에 달린 앞부분
  const steer = group('steer', lean);
  const wheelAt = (name, parent, kind) => {
    const g = group(name, parent);
    if (kind === 'spoke') return g;
    g.clear();
    g.add(makeWheel(kind, skins.rim, hex('tire')));
    return g;
  };
  const rear = wheelAt('rear', lean, look.wheel);
  const front = wheelAt('front', steer, look.wheel === 'disc' ? 'deep' : look.wheel);
  const crank = new THREE.Group();
  crank.position.copy(BB);
  lean.add(crank);
  const arms0 = group('crank', lean);
  arms0.position.set(0, 0, 0);
  arms0.rotation.x = Math.PI; // 0도에서 오른발이 위
  crank.add(arms0);
  // 손이 닿는 자리는 핸들바마다 다르다
  const GRIP = { drop: V(0.2, 0.87, -0.53), flat: V(0.24, 0.89, -0.45), horn: V(0.2, 0.92, -0.58) }[look.bar];
  if (look.bar === 'drop') group('bar', steer);
  else {
    const p = (x, y, z) => V(x, y, z).sub(steer.position);
    tube(steer, p(-0.21, 0.87, -0.46), p(0.21, 0.87, -0.46), 0.014, skins.trim);
    for (const x of [-1, 1]) {
      if (look.bar === 'flat') tube(steer, p(x * 0.17, 0.87, -0.46), p(x * 0.29, 0.875, -0.45), 0.021, skins.tape);
      else { tube(steer, p(x * 0.2, 0.87, -0.46), p(x * 0.21, 0.885, -0.56), 0.02, skins.tape); tube(steer, p(x * 0.21, 0.885, -0.56), p(x * 0.21, 0.93, -0.62), 0.02, skins.tape); }
    }
  }

  // 라이더: 뼈대 하나에 살을 씌운 캐릭터. 얼굴과 옷은 캐릭터 모델에서 오고, 팔다리는 옷 색을 읽어 만들어 낸다
  const who = people[look.rider];
  const tint = (c) => new THREE.Color(c);
  const { skin, hand, sleeve, pants, shoe } = Object.fromEntries(Object.entries(who.colors).map(([k, c]) => [k, tint(c)]));
  // 신발이 살색으로 잡힌 캐릭터에게는 운동화를 신긴다
  const bare = Math.hypot(shoe.r - skin.r, shoe.g - skin.g, shoe.b - skin.b) < 0.3;
  const rider = new THREE.Group();
  lean.add(rider);
  kit.frame.meshes.leather.computeBoundingBox();
  const saddle = kit.frame.meshes.leather.boundingBox;
  const SEAT = V(0, saddle.max.y + 0.09, saddle.min.z * 0.42 + saddle.max.z * 0.58); // 안장 위에 앉은 골반 중심
  const BONES = ['pelvis', 'chest', 'neck', 'head', 'thigh0', 'shin0', 'foot0', 'thigh1', 'shin1', 'foot1', 'upper0', 'fore0', 'hand0', 'upper1', 'fore1', 'hand1'];
  const id = Object.fromEntries(BONES.map((name, i) => [name, i]));
  const bones = BONES.map((name) => { const o = new THREE.Bone(); o.name = name; rider.add(o); return o; });
  const bone = Object.fromEntries(bones.map((o) => [o.name, o]));
  const { head } = bone;
  // 쉬는 자세: 똑바로 서서 팔다리를 늘어뜨린다. 여기서 살을 붙이고, 달릴 때는 pose가 뼈만 옮긴다
  const LEG = 0.44;
  const [ARM, FORE] = [0.32, 0.265];
  const top = V(0, Math.hypot(1.43 - SEAT.y, 0.1 + SEAT.z), 0);
  bone.chest.position.set(0, 0, 0);
  head.position.set(0, top.y + 0.2, -0.1);
  setBone(bone.neck, V(0, top.y - 0.04, 0), V(0, top.y + 0.18, -0.1), 0.24);
  for (const i of [0, 1]) {
    const sd = i ? 1 : -1;
    const down = (o, x, y, z, l) => setBone(o, V(x, y, z), V(x, y - l, z), l);
    down(bone[`thigh${i}`], sd * 0.085, -0.03, 0, LEG);
    down(bone[`shin${i}`], sd * 0.085, -0.03 - LEG, 0, LEG);
    bone[`foot${i}`].position.set(sd * 0.085, -0.05 - LEG * 2, -0.055);
    down(bone[`upper${i}`], sd * 0.205, top.y - 0.055, 0.02, ARM);
    down(bone[`fore${i}`], sd * 0.205, top.y - 0.055 - ARM, 0.02, FORE);
    bone[`hand${i}`].position.set(sd * 0.205, top.y - 0.055 - ARM - FORE - 0.055, 0.02);
  }
  rider.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const [limbs, trunk] = [new Skin(bones), new Skin(bones)];
  const block = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
  const smooth = THREE.MathUtils.smoothstep;
  for (const i of [0, 1]) {
    const [T, H, F, U, E, N] = ['thigh', 'shin', 'foot', 'upper', 'fore', 'hand'].map((k) => id[k + i]);
    limbs.loft([[T, -0.05, 0.12, 0.15, pants, id.pelvis, 0.7], [T, 0, 0.165, 0.195, pants, id.pelvis, 0.45], [T, 0.1, 0.172, 0.2, pants, id.pelvis, 0.12], [T, 0.26, 0.16, 0.182, pants], [T, 0.36, 0.152, 0.17, pants, H, 0.15], [T, 0.44, 0.15, 0.172, pants, H, 0.5],
      [H, 0.07, 0.146, 0.164, pants, T, 0.18], [H, 0.17, 0.15, 0.17, pants], [H, 0.3, 0.136, 0.146, pants], [H, 0.385, 0.14, 0.148, pants], [H, 0.386, 0.09, 0.1, tint('#eef1f5')], [H, 0.45, 0.086, 0.1, tint('#eef1f5'), F, 0.5]]);
    const foot = bones[F].matrixWorld;
    limbs.add(new THREE.BoxGeometry(0.135, 0.075, 0.28), foot, F, bare ? tint('#eef1f5') : shoe);
    limbs.add(block(0.142, 0.035, 0.3, 0, -0.045, 0), foot, F, tint(bare ? '#c9ced6' : '#e9ebef'));
    limbs.loft([[U, -0.055, 0.08, 0.1, sleeve, id.chest, 0.6], [U, -0.02, 0.14, 0.15, sleeve, id.chest, 0.5], [U, 0.05, 0.15, 0.16, sleeve, id.chest, 0.2], [U, 0.16, 0.136, 0.146, sleeve], [U, 0.26, 0.122, 0.132, sleeve, E, 0.15], [U, 0.32, 0.12, 0.13, sleeve, E, 0.5],
      [E, 0.05, 0.116, 0.126, sleeve, U, 0.18], [E, 0.14, 0.116, 0.122, sleeve], [E, 0.235, 0.104, 0.11, sleeve], [E, 0.236, 0.076, 0.08, hand], [E, 0.285, 0.074, 0.078, hand, N, 0.5]]);
    // 손: 바 위에 얹은 손등, 바 앞으로 감아 내린 손가락, 엄지
    for (const g of [block(0.1, 0.055, 0.125, 0, 0.03, 0.012), block(0.094, 0.085, 0.04, 0, -0.012, -0.045), block(0.032, 0.07, 0.034, 0, -0.015, 0.03)]) limbs.add(g, bones[N].matrixWorld, N, hand);
  }
  // 몸통을 늘릴 때 허리 아래(치마, 옷자락)까지 늘어나지 않게 줄여 둔다
  const torsoGeo = who.torso.clone();
  const ty = torsoGeo.attributes.position;
  for (let i = 0; i < ty.count; i++) if (ty.getY(i) < 0) ty.setY(i, ty.getY(i) * 0.3);
  // 허리는 골반과 가슴을 함께 따라가 숙이면 등이 휜다
  trunk.add(torsoGeo, new THREE.Matrix4().makeScale(1.62, 2.75, 1.4), id.pelvis, null, id.chest, (p) => smooth(p.y, -0.03, 0.2));
  trunk.add(new THREE.BoxGeometry(0.35, 0.2, 0.29), new THREE.Matrix4(), id.pelvis, pants);
  trunk.add(new THREE.BoxGeometry(0.165, 1, 0.155), bone.neck.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.12, 0)).scale(V(1, 0.29, 1)), id.neck, skin);
  const body = trunk.mesh(flat, skeleton);
  rider.add(body, limbs.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), skeleton));
  head.scale.setScalar(1.32);
  const SHELL = V(0.26, 0.245, 0.255); // 헬멧 반지름과 중심(머리 좌표)
  const CAP = V(0, 0.145, -0.012);
  const headGeo = who.head.clone();
  if (look.helmet !== 'none') { // 헬멧 밖으로 나오는 머리카락과 모자를 안으로 밀어 넣는다
    const p = headGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      dir.fromBufferAttribute(p, i).sub(CAP);
      if (dir.y < 0 && dir.z < 0.06) continue; // 얼굴과 귀는 그대로 둔다
      const r = Math.hypot(dir.x / SHELL.x, Math.max(0, dir.y) / SHELL.y, dir.z / SHELL.z);
      if (r > 0.93) { dir.x *= 0.93 / r; dir.z *= 0.93 / r; if (dir.y > 0) dir.y *= 0.93 / r; p.setXYZ(i, dir.x + CAP.x, dir.y + CAP.y, dir.z + CAP.z); }
    }
    headGeo.computeVertexNormals();
  }
  const face3d = new THREE.Mesh(headGeo, flat);
  face3d.castShadow = true;
  face3d.position.y = -0.1;
  head.add(face3d);
  if (look.helmet !== 'none') {
    const shell = (r, m, ...cut) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, ...cut), m); o.scale.set(1.06, 1, 1.04); o.position.set(0, 0.045, -0.012); o.rotation.x = 0.13; o.castShadow = true; head.add(o); };
    const helmet = lam(hex('helmet'));
    helmet.side = THREE.DoubleSide;
    shell(0.245, helmet, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const stripe = lam(look.helmet === 'white' ? '#e63329' : '#ffffff');
    for (const a of [Math.PI / 2, Math.PI * 1.5]) shell(0.251, stripe, 1, 5, a - 0.2, 0.4, 0, Math.PI * 0.47);
    for (const s of [0.75, 1.0]) for (const x of [-1, 1]) shell(0.249, skins.trim, 1, 4, (x > 0 ? Math.PI : 0) - 0.1 + (x > 0 ? 1 : -1) * (s - 1) * 1.6, 0.2, Math.PI * 0.14, Math.PI * 0.2); // 통풍구
    // 귀 앞뒤에서 내려와 볼을 타고 턱 밑에서 만나는 끈
    headGeo.computeBoundingBox();
    const hp = headGeo.attributes.position;
    let jaw = 0;
    for (let i = 0; i < hp.count; i++) if (hp.getZ(i) < -0.1) jaw = Math.min(jaw, hp.getY(i) - 0.1); // 긴 머리 말고 얼굴 아래쪽
    const cheek = Math.min(0.262, Math.max(0.232, headGeo.boundingBox.max.x + 0.006)); // 긴 머리는 끈을 바깥으로
    for (const x of [-1, 1]) {
      const ear = V(x * cheek, -0.02, -0.03);
      const corner = V(x * (cheek - 0.012), jaw - 0.004, -0.07);
      tube(head, V(x * cheek, 0.05, -0.09), ear, 0.011, skins.trim);
      tube(head, V(x * cheek, 0.05, 0.05), ear, 0.011, skins.trim);
      tube(head, ear, corner, 0.011, skins.trim);
      tube(head, corner, V(0, jaw - 0.012, -0.09), 0.011, skins.trim);
    }
  }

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
  const bag = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.27), [blue, blue, blue, blue, back, blue]);
  bag.castShadow = true;
  rider.add(bag);

  const pt = { hip: V(0, 0, 0), sh: V(0, 0, 0), foot: V(0, 0, 0), knee: V(0, 0, 0), a: V(0, 0, 0), b: V(0, 0, 0), e: V(0, 0, 0) };
  const fwd = V(0, 0.35, -1);
  const REST = new THREE.Quaternion();
  const state = { air: 0, long: 0, stand: 0, skid: 0, rest: 0, resist: 0 };

  const blob = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.9).rotateX(-Math.PI / 2), shadowBlob);
  blob.position.y = 0.035;
  root.add(blob);

  // 밤길을 비추는 앞등: 바닥에 번지는 빛
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(8, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#5c5440', alphaMap: shadowBlob.alphaMap, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  beam.position.set(0, 0.05, -9.5);
  root.add(beam);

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
    // 앞으로 고꾸라졌다가 옆으로 눕고, 끝에 다시 일어선다
    const fall = p.crash ? Math.sin(Math.PI * Math.min(1, p.crash) ** 0.7) : 0;
    const buck = p.crash ? Math.max(0, 1 - p.crash * 2.6) : 0;
    const down = p.crash && p.v < 0.3; // 넘어진 채 멈췄으면 팔을 늘어뜨리고 고개를 숙인다
    const won = p.rest === 'win' ? state.rest : 0;
    const slump = p.rest === 'fail' ? state.rest : 0;
    front.rotation.x -= (p.v / R) * dt;
    if (!p.skid) rear.rotation.x -= (p.v / R) * dt;
    crank.rotation.x = -p.crank;
    steer.rotation.y = -p.steer * 0.22;

    // 자전거만 좌우로 기울고 몸은 가운데에 머문다
    const sway = Math.sin(p.crank) * 0.1 * state.stand;
    lean.rotation.z = -p.lean + sway - (p.side || 1) * fall * 1.42 * (p.flat ?? 1) - state.rest * 0.13;
    lean.rotation.x = -Math.sin(buck * Math.PI) * 0.75 + (p.air > 0 ? p.rise * 0.09 : 0); // 앞바퀴부터 들고 앞바퀴부터 내린다
    blob.position.y = 0.035 - (p.air || 0);
    beam.position.y = 0.05 - (p.air || 0);
    beam.visible = !!p.dark;
    back.emissiveIntensity = p.dark ? 1 : 0;
    lean.position.y = Math.sin(buck * Math.PI) * 0.22 + fall * 0.1;

    pt.hip.set(sway * 1.1, SEAT.y + state.air * 0.13 - state.rest * 0.05 + state.stand * 0.25 + state.skid * 0.11 + state.long * 0.05 + fall * 0.3, SEAT.z + state.air * 0.12 - state.rest * 0.05 - state.stand * 0.2 - state.skid * 0.32 - state.long * 0.1 - fall * 0.26 + state.resist * 0.05);
    const tuck = Math.min(1, p.v / 18) * (1 - state.stand) * 0.09;
    pt.sh.set(sway * 1.3, 1.43 - tuck * (1 - state.resist) + state.resist * (0.14 + Math.sin(p.crank * 2) * 0.02) + state.stand * 0.15 + fall * 0.16 + won * 0.1 - slump * 0.16 - state.long * 0.13, -0.1 - state.long * 0.17 - tuck + state.resist * 0.2 - state.stand * 0.08 - state.skid * 0.06 - fall * 0.22 + won * 0.16 - slump * 0.08);
    bone.pelvis.position.copy(pt.hip);
    bone.chest.position.copy(pt.hip);
    bone.chest.quaternion.setFromUnitVectors(UP, dir.subVectors(pt.sh, pt.hip).normalize());
    bone.pelvis.quaternion.copy(bone.chest.quaternion).slerp(REST, 0.6); // 안장에 닿는 골반은 덜 숙인다
    head.position.set(pt.sh.x, pt.sh.y + 0.2, pt.sh.z - 0.1);
    head.rotation.set(-0.05 + tuck * 2 - slump * 0.9 + won * 0.2 + fall * (down ? -0.7 : 0.5), -p.steer * 0.35, p.lean * 0.6);
    setBone(bone.neck, pt.a.copy(pt.sh).setY(pt.sh.y - 0.04), pt.b.copy(head.position).setY(head.position.y - 0.02), 0.24);
    dir.subVectors(pt.sh, pt.hip).normalize();
    bag.position.addVectors(pt.hip, pt.sh).multiplyScalar(0.5).add(pt.a.set(0, -dir.z * 0.28, dir.y * 0.28));
    bag.rotation.x = Math.atan2(dir.z, dir.y);

    for (const i of [0, 1]) {
      const sd = i ? 1 : -1;
      const a = p.crank + (i ? 0 : Math.PI);
      pt.foot.set(sd * 0.12, BB.y + Math.cos(a) * 0.17 + 0.07, BB.z - Math.sin(a) * 0.17 + 0.03);
      if (i) pt.foot.lerp(pt.b.set(0.36, 0.13, 0.05), state.rest); // 한 발을 땅에 딛는다
      pt.foot.x += sd * fall * 0.3;
      pt.foot.z += fall * (i ? -0.25 : 0.3);
      pt.a.set(pt.hip.x + sd * 0.085, pt.hip.y - 0.03, pt.hip.z);
      joint(pt.a, pt.foot, 0.44, 0.44, fwd, pt.knee);
      pt.knee.x += sd * 0.02;
      setBone(bone[`thigh${i}`], pt.a, pt.knee, LEG);
      setBone(bone[`shin${i}`], pt.knee, pt.foot, LEG);
      const foot = bone[`foot${i}`];
      foot.position.set(pt.foot.x, pt.foot.y - 0.02, pt.foot.z - 0.055);
      foot.rotation.x = Math.sin(a) * 0.25;
    }
    for (const i of [0, 1]) {
      const sd = i ? 1 : -1;
      pt.a.set(pt.sh.x + sd * 0.205, pt.sh.y - 0.055, pt.sh.z + 0.02);
      pt.b.set(sd * GRIP.x * Math.cos(steer.rotation.y), GRIP.y + 0.02, GRIP.z - sd * GRIP.x * Math.sin(steer.rotation.y));
      pt.b.lerp(pt.e.set(sd * (down ? 0.34 : 0.62), pt.sh.y + (down ? -0.42 : 0.18 + Math.sin(p.t * 25 + i * 2) * 0.12), pt.sh.z - 0.2), Math.min(1, fall * 1.5));
      if (i) pt.b.lerp(pt.e.set(0.46, pt.sh.y + 0.56 + Math.sin(p.t * 7) * 0.05, pt.sh.z - 0.05), won);
      joint(pt.a, pt.b, 0.32, 0.32, pt.e.set(sd * 0.7, -0.7, 0.2), pt.knee);
      setBone(bone[`upper${i}`], pt.a, pt.knee, ARM);
      dir.subVectors(pt.b, pt.knee).normalize();
      const [fore, fist] = [bone[`fore${i}`], bone[`hand${i}`]];
      setBone(fore, pt.knee, pt.e.copy(pt.b).addScaledVector(dir, -0.055), FORE);
      fist.position.copy(pt.b);
      // 평소에는 바를 감아쥐고, 손을 놓으면 팔뚝을 따라간다
      fist.quaternion.copy(steer.quaternion).slerp(fore.quaternion, Math.max(Math.min(1, fall * 1.5), i ? won : 0));
    }
  }
  // 목도리: 목에 두른 고리와, 뒤로 늘어져 바람을 타는 천
  const [COLS, ROWS] = [4, 13];
  let cloth = null;
  let strip = null;
  const knot = new THREE.Group();
  if (look.scarf && look.scarf !== 'none') {
    const wool = lam(hex('scarf'));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.05, 6, 12).rotateX(Math.PI / 2), wool);
    ring.castShadow = true;
    knot.add(ring);
    rider.add(knot);
    cloth = makeCloth(COLS, ROWS, 0.17, 0.95);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(cloth.n * 3), 3));
    const [base, tail] = [tint(hex('scarf')), tint(look.scarf === 'white' ? '#e63329' : '#ffffff')];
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
  const HALF = [0.225, 0.225, 0.16]; // 가방의 반 크기에 여유를 더한 것
  // 자리를 잡은 뒤(path.place) 부른다. 자전거를 따라 움직이는 좌표에서 풀고, 달리는 속도만큼 맞바람을 준다
  function flutter(dt, t) {
    if (!cloth || !(dt > 0)) return;
    knot.position.copy(pt.sh).add(w0.set(0, 0.06, -0.035));
    knot.quaternion.copy(bone.neck.quaternion);
    root.updateMatrixWorld(true);
    w0.subVectors(root.position, last).divideScalar(-dt);
    last.copy(root.position);
    if (w0.length() > 40) w0.set(0, 0, 0); // 자리를 옮긴 것이지 달린 게 아니다
    wind.lerp(w0, 1 - Math.exp(-dt * 8));
    pins.forEach((p, i) => { knot.localToWorld(w0.set(-0.115 + i * 0.05, 0.01, 0.15)).sub(root.position); w0.toArray(p); });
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
  root.traverse((o) => { if (o !== blob && o !== beam && o.material) for (const m of [o.material].flat()) mats.add(m); });
  let shown = 1;
  const fade = (k) => { if (k !== shown) for (const m of mats) { m.transparent = k < 1; m.opacity = k; m.needsUpdate = true; } shown = k; };
  // 1인칭: 머리와 몸통은 화면에서만 빼고(그림자는 남는다) 눈 자리를 알려 준다. 스키드로 몸을 실으면 몸통이 눈앞까지 나온다
  const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const own = new Map();
  for (const part of [head, body, bag, knot, strip]) part?.traverse((o) => { if (o.isMesh) own.set(o, o.material); });
  const eye = (out) => head.localToWorld(out.set(0, 0.05, 0.17));
  const firstPerson = (on) => { for (const [o, m] of own) o.material = on ? unseen : m; };
  return { root, pose, flutter, fade, eye, firstPerson };
}
