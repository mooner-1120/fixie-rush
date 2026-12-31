// 시뮬레이션 물체(차, 보행자, 공사 장비)를 화면에 그린다. 보이는 것만 풀에서 꺼내 쓴다.
import * as THREE from '../vendor/three.js';
import { makeShaft } from './shaft.js';
import { Builder, dryMaterial as flatMaterial, mat, repaint, fitCar, simplify, coarse, canvasTexture, shadowBlob } from './geo.js';
import { CARS } from './sim.js';

const VARIANTS = {
  sedan: [['cars/sedan', '#f4f5f7'], ['cars/sedan', '#3a4256'], ['cars/sedan-sports', '#c4242b'], ['cars/hatchback-sports', '#2f6fb7'], ['cars/sedan', '#9aa3ad'], ['cars/hatchback-sports', '#e9eaec'], ['cars/sedan-sports', '#22252f'], ['cars/sedan', '#7b2d3b']],
  taxi: [['cars/taxi', '#f08a1c'], ['cars/taxi', '#e9edf0'], ['cars/taxi', '#f08a1c'], ['cars/taxi', '#f08a1c'], ['cars/taxi', '#e9edf0'], ['cars/taxi', '#f08a1c'], ['cars/taxi', '#f08a1c'], ['cars/taxi', '#f08a1c']],
  suv: [['cars/suv', '#2b3040'], ['cars/suv-luxury', '#eef0f2'], ['cars/van', '#e2e5e9'], ['cars/suv', '#8d1f2a'], ['cars/van', '#4a5876'], ['cars/suv-luxury', '#33485c'], ['cars/suv', '#d7dade'], ['cars/van', '#f4c430']],
  truck: [['cars/truck', '#2f7fd6'], ['cars/delivery', '#e23b2e'], ['cars/truck', '#2f7fd6'], ['cars/delivery', '#1f8a5b'], ['cars/delivery', '#f0a21b'], ['cars/truck', '#eceff2'], ['cars/delivery', '#2f7fd6'], ['cars/garbage-truck', '#2f9e5f']],
};
export const ACTOR_MODELS = [...new Set(Object.values(VARIANTS).flat().map((v) => v[0])), 'cars/tractor-shovel', 'cars/cone', 'roads/construction-barrier', 'roads/construction-light'];

function busGeometry(color) {
  const b = new Builder();
  const { w, len } = CARS.bus;
  b.box(0, 0.35, 0, w, 1.05, len, color).box(0, 1.4, 0, w - 0.04, 1.05, len - 0.1, '#20293a', 0.96, 0.99).box(0, 2.45, 0, w - 0.08, 0.55, len - 0.18, color, 0.94, 0.98);
  b.box(0, 3, 0.5, 1.5, 0.22, 3, '#e9edf0');
  for (const z of [-3.6, -1.7, 0.2, 2.1, 4]) for (const x of [-1, 1]) b.box(x * (w / 2 - 0.02), 1.4, z, 0.05, 1.05, 0.12, color);
  for (const x of [-1, 1]) for (const z of [-3.4, 3.1]) {
    const g = new THREE.CylinderGeometry(0.5, 0.5, 0.32, 16);
    b.add(g, '#1c1d26', new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x * (w / 2 - 0.14), 0.5, z));
    b.add(new THREE.CylinderGeometry(0.25, 0.25, 0.34, 12), '#aab1bb', new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x * (w / 2 - 0.14), 0.5, z));
  }
  b.box(0, 2.5, -len / 2 + 0.06, 1.7, 0.36, 0.06, '#ffb52e');
  b.box(0, 2.5, len / 2 - 0.06, 1.1, 0.36, 0.06, '#ffb52e');
  for (const x of [-0.95, 0.95]) b.box(x, 0.68, -len / 2 - 0.03, 0.42, 0.26, 0.05, '#fff6d8');
  b.box(0, 0.42, len / 2, 0.8, 0.26, 0.04, '#f2f4f7'); // 번호판
  // 앞면: 범퍼, 등 받침, 번호판, 와이퍼, 행선판 글자 자리
  const f = -len / 2;
  b.box(0, 0.22, f - 0.03, w - 0.1, 0.26, 0.16, '#2b2d38');
  for (const x of [-1, 1]) b.box(x * (w / 2 - 0.42), 0.6, f - 0.005, 0.62, 0.42, 0.04, '#20293a');
  b.box(0, 0.62, f - 0.01, 0.8, 0.24, 0.05, '#f2f4f7').box(0, 1.0, f - 0.01, w * 0.46, 0.09, 0.05, '#e9edf3');
  for (const x of [-0.5, 0.5]) b.box(x, 1.44, f - 0.01, 0.62, 0.05, 0.05, '#0f141f');
  for (const [x, l] of [[-0.55, 0.22], [-0.2, 0.3], [0.2, 0.38], [0.58, 0.18]]) b.box(x, 2.6, f + 0.02, l, 0.16, 0.04, '#7a3a08');
  // 뒷면: 범퍼, 엔진 덮개, 창틀, 등 받침
  b.box(0, 0.22, len / 2 + 0.03, w - 0.1, 0.18, 0.14, '#2b2d38');
  b.box(0, 0.78, len / 2, w * 0.42, 0.5, 0.05, '#2b2d38');
  for (let i = 0; i < 3; i++) b.box(0, 0.86 + i * 0.14, len / 2 + 0.03, w * 0.36, 0.05, 0.03, '#565b6b');
  b.box(0, 1.42, len / 2, w - 0.34, 0.07, 0.06, '#e9edf3');
  for (const x of [-1, 1]) b.box(x * (w / 2 - 0.4), 0.7, len / 2 + 0.01, 0.5, 0.5, 0.04, '#7c2a26');
  return b.build();
}

const basic = (color) => new THREE.MeshBasicMaterial({ color });
const lampMat = { brake: basic('#ff3b2f'), blink: basic('#ffb020') };
lampMat.head = basic('#fff3c4');
const lampGeos = {};
const pair = (w, h, d, gap) => (lampGeos[[w, h, gap]] ||= new Builder().box(-gap, -h / 2, 0, w, h, d, '#ffffff').box(gap, -h / 2, 0, w, h, d, '#ffffff').build());

// 가려져도 보이는 노란 경고판
const alertMat = new THREE.SpriteMaterial({ depthTest: false, transparent: true, fog: false, map: canvasTexture(128, 128, (x) => {
  x.lineJoin = 'round'; x.lineWidth = 12; x.strokeStyle = '#fff'; x.fillStyle = '#e0231c';
  x.beginPath(); x.moveTo(64, 14); x.lineTo(118, 110); x.lineTo(10, 110); x.closePath(); x.fill(); x.stroke();
  x.fillStyle = '#fff'; x.fillRect(57, 44, 14, 36); x.fillRect(57, 87, 14, 13);
}) });
function makeAlert(parent, y) {
  const s = new THREE.Sprite(alertMat);
  s.renderOrder = 10;
  s.layers.set(1); // 1번 층은 길에 비치지 않는다(mirror.js)
  s.userData.y = y;
  parent.add(s);
  // 가까우면 줄여 길을 가리지 않는다
  return (on, time, dist = 0) => {
    s.visible = on;
    if (on) { s.position.y = y; const k = dist < 8 ? 0.5 + Math.max(0, dist) * 0.1 : Math.max(1.3, dist * 0.062); s.scale.setScalar(k * (1 + Math.sin(time * 16) * 0.13)); s.position.y = y + k * 0.25; }
  };
}

// 등 높이에서 차체 앞뒤 면이 실제로 어디 있는지 찾는다
function surface(geo, w, y, dir) {
  const p = geo.attributes.position;
  let z = 0;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - y) < 0.28 && Math.abs(Math.abs(p.getX(i)) - (w / 2 - 0.3)) < 0.35) z = dir > 0 ? Math.max(z, p.getZ(i)) : Math.min(z, p.getZ(i));
  return z;
}

const lods = new Map();
function makeCar(geo, type, color) {
  if (!lods.has(geo)) lods.set(geo, simplify(geo));
  const g = new THREE.Group();
  const { w, len } = CARS[type];
  const body = new THREE.Mesh(geo, flatMaterial);
  body.castShadow = true;
  g.add(body);
  const y = type === 'bus' || type === 'suv' ? 0.95 : 0.78;
  const tail = new THREE.Mesh(pair(0.34, 0.16, 0.05, w / 2 - 0.4), lampMat.brake);
  tail.position.set(0, y, (type === 'bus' ? len / 2 : surface(geo, w, y, 1)) + 0.015);
  const beam = new THREE.Mesh(pair(0.42, 0.3, 0.08, w / 2 - 0.42), lampMat.head);
  beam.position.set(0, y, (type === 'bus' ? -len / 2 : surface(geo, w, y, -1)) - 0.03);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.35, len * 1.18).rotateX(-Math.PI / 2), shadowBlob);
  blob.position.y = 0.034;
  blob.layers.set(1);
  const shaft = makeShaft(16);
  shaft.layers.set(1);
  shaft.position.copy(beam.position);
  g.add(tail, beam, blob, shaft);
  const alert = makeAlert(g, type === 'truck' ? 3.6 : 3);
  const blinks = [-1, 1].map((x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.3), lampMat.blink); m.position.set(x * (w / 2 + 0.02), y + 0.1, len / 2 - 0.2); g.add(m); return m; });
  const door = new THREE.Group();
  door.position.set(-w / 2, 0.75, -1.0);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 1.0), new THREE.MeshLambertMaterial({ color }));
  panel.position.z = 0.5;
  panel.castShadow = true;
  door.add(panel);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.8), new THREE.MeshLambertMaterial({ color: '#bcdcf2' }));
  glass.position.set(0, 0.65, 0.55);
  door.add(glass);
  const edge = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.3, 0.09), basic('#ff2d1f'));
  edge.position.set(0, 0.12, 1.02);
  door.add(edge);
  g.add(door);
  const hole = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.05, 0.95), basic('#14151d'));
  hole.position.set(-w / 2 - 0.005, 0.85, -0.5);
  g.add(hole);
  return { obj: g, body, blob, near: geo, far: lods.get(geo), tail, beam, shaft, blinks, door, hole, alert };
}

// 보행자: 한 덩어리 사람에 다리와 팔이 흔들리는 뼈대를 끼운다. 뼈 순서는 bike.js의 BONES와 같다
const PED_BONES = [['hip'], ['hip', 0], ['neck', 1], ['head', 2], ['thigh0', 0], ['knee0', 4], ['ankle0', 5], ['thigh1', 0], ['knee1', 7], ['ankle1', 8], ['arm0', 1], ['elbow0', 10], ['wrist0', 11], ['arm1', 1], ['elbow1', 13], ['wrist1', 14]];
function makePed(who) {
  const g = new THREE.Group();
  const at = (name) => new THREE.Vector3(...who.joints[name]);
  const bones = PED_BONES.map(([name, up]) => { const b = new THREE.Bone(); b.position.copy(at(name)); if (up !== undefined) b.position.sub(at(PED_BONES[up][0])); return b; });
  PED_BONES.forEach(([, up], i) => (up === undefined ? g : bones[up]).add(bones[i]));
  g.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  who.material ||= new THREE.MeshLambertMaterial({ map: who.map, alphaTest: 0.45, side: THREE.DoubleSide });
  who.far ||= [who.core, who.limb].map((part) => coarse(part, 0.05));
  const skins = [who.core, who.limb].map((part, i) => {
    const m = new THREE.SkinnedMesh(part, who.material);
    m.bind(skeleton, new THREE.Matrix4());
    m.castShadow = true;
    g.add(m);
    return { m, near: part, far: who.far[i] };
  });
  const arms = [bones[10], bones[13]];
  arms.forEach((a, i) => { a.rotation.z = i ? -0.72 : 0.72; }); // 벌리고 선 팔을 내린다
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2), shadowBlob);
  blob.position.y = 0.034;
  blob.layers.set(1);
  g.add(blob);
  return { obj: g, legs: [bones[4], bones[7]], knees: [bones[5], bones[8]], arms, skins, alert: makeAlert(g, 2.3) };
}

export function makeActors(scene, models, crowd) {
  let path;
  const cars = {};
  for (const type in VARIANTS) cars[type] = VARIANTS[type].map(([name, color]) => fitCar(repaint(models[name], color), CARS[type].w, CARS[type].len));
  cars.bus = ['#1d5fc4', '#1d5fc4', '#2f9e44', '#1d5fc4', '#2f9e44', '#d8352a', '#1d5fc4', '#2f9e44'].map(busGeometry);

  const single = (g, m = flatMaterial) => { const o = new THREE.Mesh(g, m); o.castShadow = true; return { obj: o }; };
  const cone = new Builder().at(mat(0, 0, 0, 0, 1.5)).add(models['cars/cone']).build();
  const barrier = new Builder();
  for (let i = 0; i < 3; i++) barrier.at(mat(-1.55 + i * 1.55, 0, 0, Math.PI / 2, 6.8)).add(repaint(models['roads/construction-barrier'], '#f08a1c'));
  barrier.at(new THREE.Matrix4()).box(0, 1.05, 0, 4.6, 0.5, 0.08, '#ffffff');
  for (let i = 0; i < 6; i++) barrier.box(-2 + i * 0.8, 1.05, 0, 0.4, 0.5, 0.1, '#e8571e');
  for (const x of [-2, 2]) barrier.at(mat(x, 0.75, 0, 0, 5)).add(models['roads/construction-light']);
  const barrierGeo = barrier.build();
  // 하늘이 비친 물웅덩이. 가장자리는 젖은 길로 번지고, 비스듬한 밝은 띠로 하늘을 비춘다.
  const SKY = new THREE.Color('#8797ae');
  const pool = (x, z, rx, rz, turn) => {
    const g = new THREE.RingGeometry(0, 1, 48, 24);
    const p = g.attributes.position;
    const c = [];
    const water = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const [px, py] = [p.getX(i), p.getY(i)];
      const r = Math.hypot(px, py);
      const t = Math.atan2(py, px);
      const k = 1 + 0.13 * Math.sin(2 * t + turn) + 0.1 * Math.sin(3 * t + 1 + turn) + 0.04 * Math.sin(7 * t);
      water.set('#3a4d69').lerp(SKY, Math.abs(px * 0.7 + py - 0.25) < 0.13 || Math.abs(px * 0.7 + py + 0.12) < 0.05 ? 0.5 : 0.25);
      if (r > 0.94) water.set('#2a303d');
      c.push(water.r, water.g, water.b, Math.min(0.85, (1 - r) * 5));
      p.setXYZ(i, x + px * rx * k, 0.06, z - py * rz * k);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
    return g;
  };
  const puddleGeos = [pool(0, 0, 1.5, 2.8, 0), pool(-1.35, 2.3, 0.45, 0.8, 2), pool(1.2, -2.6, 0.4, 0.6, 4)];
  const puddleMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const digger = fitCar(repaint(models['cars/tractor-shovel'], '#f7b719'), 3, 5.6);

  let bikeS = 0;
  let dark = false; // 해가 지면 차들이 전조등을 켠다
  const pools = {};
  const shown = new Map();
  const make = (o, key) => {
    if (o.kind === 'car') return makeCar(cars[o.type][o.tint], o.type, VARIANTS[o.type]?.[o.tint][1]);
    if (o.kind === 'ped') return makePed(crowd[o.tint]);
    if (o.kind === 'cone') return single(cone);
    if (o.kind === 'barrier') return single(barrierGeo);
    if (o.kind === 'puddle') { const p = single(puddleGeos[0], puddleMat); p.obj.castShadow = false; p.obj.renderOrder = 1; p.obj.add(...puddleGeos.slice(1).map((g) => new THREE.Mesh(g, puddleMat))); return p; }
    return single(digger);
  };
  const keyOf = (o) => (o.kind === 'car' ? `${o.type}${o.tint}` : o.kind === 'ped' ? `ped${o.tint}` : o.kind);

  function draw(o, s, time, dt) {
    let e = shown.get(o);
    if (!e) {
      const key = keyOf(o);
      e = (pools[key] ||= []).pop() || make(o, key);
      e.key = key;
      e.obj.visible = true;
      e.obj.rotation.set(0, 0, 0);
      if (!e.obj.parent) scene.add(e.obj);
      shown.set(o, e);
    }
    e.seen = time;
    if (o.kind === 'car') {
      // 교차로를 가로지르는 차는 90도 돌려서 그린다
      const yaw = o.crossing ? (o.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (o.dir < 0 ? Math.PI : 0) - (o.vx || 0) * 0.09 + (o.yaw || 0) * 1.45 - (o.turn || 0);
      path.place(e.obj, o.s, o.x, 0, yaw);
      if (o.dir < 0 && !o.crossing) e.obj.rotation.x *= -1;
      const on = Math.sin(time * 14) > 0;
      const dist = Math.abs(o.s - bikeS);
      e.body.geometry = dist > 48 ? e.far : e.near;
      e.body.castShadow = dist < 48;
      e.body.layers.set(dist > 70 ? 1 : 0); // 먼 차는 길에 불빛만 비친다
      e.blob.visible = dist < 90;
      e.tail.visible = !!(o.braking || o.alert) || (dark && !o.parked);
      e.beam.visible = (dark && !o.parked) || o.pull > 0 || (o.flash > 0 && Math.sin(time * 26) > -0.2);
      e.shaft.visible = dark && !o.parked;
      e.alert(!!o.alert || (o.pull > 0 && o.s > bikeS) || o.flash > 1, time, o.s - bikeS);
      e.blinks.forEach((l, i) => { l.visible = on && ((o.blink || 0) * o.dir === (i ? 1 : -1) || !!o.opened || (o.pull > 0 && !i)); });
      e.door.visible = e.hole.visible = !!o.opened;
      e.door.rotation.y = -(o.door || 0) * 1.25;
    } else if (o.kind === 'ped') {
      path.place(e.obj, o.s, o.x, 0, o.turn === undefined ? -Math.sign(o.vx) * Math.PI / 2 : -o.turn);
      const w = o.down > 0 || o.v === 0 ? 0 : Math.sin(time * (o.runner ? 15 : 9) + o.id * 6) * (o.runner ? 0.8 : 0.5);
      e.legs[0].rotation.x = w; e.legs[1].rotation.x = -w;
      e.knees[0].rotation.x = -Math.max(0, -w) * 0.9; e.knees[1].rotation.x = -Math.max(0, w) * 0.9; // 뒤로 간 다리는 무릎을 굽힌다
      e.arms[0].rotation.x = -w; e.arms[1].rotation.x = w;
      const far = Math.abs(o.s - bikeS) > 26;
      for (const k of e.skins) { k.m.geometry = far ? k.far : k.near; k.m.castShadow = Math.abs(o.s - bikeS) < 48; }
      e.obj.rotation.z = o.down > 0 ? Math.min(1, (3 - o.down) * 5) * 1.45 : 0;
      e.alert(!!o.runner && !(o.down > 0) && Math.abs(o.x) < 11, time, o.s - bikeS);
    } else {
      path.place(e.obj, o.s, o.x);
      if (o.kind === 'cone' && o.down) { o.fly = Math.min(1, (o.fly || 0) + dt * 2.2); e.obj.position.y += Math.sin(o.fly * Math.PI) * 1.4; e.obj.rotation.z = o.fly * 7.8; }
    }
  }

  return {
    // clear: 결과 화면처럼 카메라가 옆에 올 때 자전거 주변을 비운다
    update(g, road, time, dt, clear = 0, dusk = 0) {
      dark = dusk > 0.45;
      path = road;
      bikeS = g.bike.s;
      const s0 = g.bike.s - 60; // 뒤를 돌아볼 수 있다
      const s1 = g.bike.s + 210;
      // 카메라를 덮는 차는 그리지 않는다
      // 도착해서 카메라가 오른쪽으로 돌아 나올 때는 그 자리를 비운다
      const aside = (o) => g.state === 'won' && o.kind === 'car' && !o.parked && o.dir < 0 && Math.abs(o.s - g.bike.s) < 26 || g.state === 'won' && o.kind === 'car' && o.x > g.bike.x + 1.4 && o.x < g.bike.x + 12 && Math.abs(o.s - g.bike.s - 1) < o.len / 2 + 9;
      const inCamera = (o) => aside(o) || (o.kind === 'car' && Math.abs(o.s - g.bike.s + 4) < o.len / 2 + 1.2 && Math.abs(o.x - g.bike.x) < o.w / 2 + (o.dir < 0 && !o.parked ? (o.s < g.bike.s - 1 ? 2.6 : 1.5) : o.type === 'bus' ? 1 : 0.5)) || (o.kind === 'ped' && o.s < g.bike.s - 0.8 && Math.abs(o.x - g.bike.x) < 1.6);
      for (const list of [g.cars, g.parked, g.statics, g.peds, g.cross]) for (const o of list) if (o.s > s0 && o.s < s1 && Math.abs(o.s - g.bike.s) >= clear && !inCamera(o)) draw(o, s0, time, dt);
      for (const [o, e] of shown) if (e.seen !== time) { e.obj.visible = false; pools[e.key].push(e); shown.delete(o); }
    },
  };
}
