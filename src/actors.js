// 시뮬레이션 물체(차, 보행자, 공사 장비)를 화면에 그린다. 보이는 것만 풀에서 꺼내 쓴다.
import * as THREE from '../vendor/three.js';
import { Builder, flatMaterial, mat, repaint, fitCar } from './geo.js';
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
  for (const x of [-0.95, 0.95]) b.box(x, 0.65, -len / 2, 0.4, 0.22, 0.04, '#fff6d8');
  b.box(0, 0.5, len / 2, 1, 0.3, 0.03, '#f2f4f7');
  return b.build();
}

const basic = (color) => new THREE.MeshBasicMaterial({ color });
const lampMat = { off: basic('#7a1f22'), brake: basic('#ff3b2f'), blink: basic('#ffb020') };
const lampGeo = new THREE.BoxGeometry(0.34, 0.16, 0.05);

function makeCar(geo, type) {
  const g = new THREE.Group();
  const { w, len } = CARS[type];
  const body = new THREE.Mesh(geo, flatMaterial);
  body.castShadow = true;
  g.add(body);
  const y = type === 'bus' ? 0.95 : 0.78;
  const lamps = [-1, 1].map((x) => { const m = new THREE.Mesh(lampGeo, lampMat.off); m.position.set(x * (w / 2 - 0.24), y, len / 2 + 0.02); g.add(m); return m; });
  const blinks = [-1, 1].map((x) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.3), lampMat.blink); m.position.set(x * (w / 2 + 0.02), y + 0.1, len / 2 - 0.2); g.add(m); return m; });
  const door = new THREE.Group();
  door.position.set(-w / 2, 0.45, -1.0);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.95, 1.0), new THREE.MeshLambertMaterial({ color: '#ff5a36' }));
  panel.position.z = 0.5;
  panel.castShadow = true;
  door.add(panel);
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.8), new THREE.MeshLambertMaterial({ color: '#bcdcf2' }));
  glass.position.set(0, 0.65, 0.55);
  door.add(glass);
  g.add(door);
  return { obj: g, lamps, blinks, door };
}

const COATS = ['#e4572e', '#2e86ab', '#f2c14e', '#6b4c9a', '#3f8f5f', '#f4f5f7'];
function makePed(tint) {
  const g = new THREE.Group();
  const body = new Builder();
  body.box(0, 0.78, 0, 0.46, 0.68, 0.3, COATS[tint], 0.86, 0.9).box(0, 1.5, 0, 0.27, 0.29, 0.27, '#f0b994').box(0, 1.68, 0.02, 0.31, 0.16, 0.32, tint % 2 ? '#2b2320' : '#5b3b26').box(0, 1.46, 0.13, 0.29, 0.26, 0.08, tint % 2 ? '#2b2320' : '#5b3b26');
  if (tint % 3 === 0) body.box(0, 0.95, 0.24, 0.32, 0.42, 0.18, '#23263a');
  const m = new THREE.Mesh(body.build(), flatMaterial);
  m.castShadow = true;
  g.add(m);
  const part = (x, y, w, h, color) => {
    const b = new Builder().box(0, -h, 0, w, h, w * 1.15, color);
    if (y < 1) b.box(0, -h, -0.05, w, 0.09, 0.27, '#f4f5f7');
    const mesh = new THREE.Mesh(b.build(), flatMaterial);
    mesh.position.set(x, y, 0);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  const legs = [part(-0.11, 0.8, 0.17, 0.8, '#2d3550'), part(0.11, 0.8, 0.17, 0.8, '#2d3550')];
  const arms = [part(-0.28, 1.4, 0.12, 0.6, COATS[tint]), part(0.28, 1.4, 0.12, 0.6, COATS[tint])];
  // 머리 위 경고 표시: 무단횡단하는 사람을 멀리서 알아보게 한다
  const mark = new THREE.Group();
  mark.add(new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.42, 6).rotateX(Math.PI), basic('#e63329')));
  const dot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), basic('#e63329'));
  dot.position.y = -0.34;
  mark.add(dot);
  mark.position.y = 2.6;
  g.add(mark);
  return { obj: g, legs, arms, mark };
}

export function makeActors(scene, models, path) {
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
  const digger = fitCar(repaint(models['cars/tractor-shovel'], '#f7b719'), 3, 5.6);

  const pools = {};
  const shown = new Map();
  const make = (o, key) => {
    if (o.kind === 'car') return makeCar(cars[o.type][o.tint], o.type);
    if (o.kind === 'ped') return makePed(o.tint);
    if (o.kind === 'cone') return single(cone);
    if (o.kind === 'barrier') return single(barrierGeo);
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
      const yaw = o.crossing ? (o.dir > 0 ? -Math.PI / 2 : Math.PI / 2) : (o.dir < 0 ? Math.PI : 0) - (o.vx || 0) * 0.09;
      path.place(e.obj, o.s, o.x, 0, yaw);
      if (o.dir < 0 && !o.crossing) e.obj.rotation.x *= -1;
      const on = Math.sin(time * 14) > 0;
      const lamp = o.braking || (o.parked && o.opens && !o.opened) ? lampMat.brake : lampMat.off;
      e.lamps.forEach((l) => { l.material = lamp; });
      e.blinks.forEach((l, i) => { l.visible = on && ((o.blink || 0) * o.dir === (i ? 1 : -1) || !!o.opened); });
      e.door.visible = !!o.opened;
      e.door.rotation.y = -(o.door || 0) * 1.25;
    } else if (o.kind === 'ped') {
      path.place(e.obj, o.s, o.x, 0, -Math.sign(o.vx) * Math.PI / 2);
      const w = o.down > 0 ? 0 : Math.sin(time * (o.runner ? 15 : 9) + o.id * 6) * (o.runner ? 0.8 : 0.5);
      e.legs[0].rotation.x = w; e.legs[1].rotation.x = -w;
      e.arms[0].rotation.x = -w; e.arms[1].rotation.x = w;
      e.obj.rotation.z = o.down > 0 ? Math.min(1, (3 - o.down) * 5) * 1.45 : 0;
      e.mark.visible = o.runner && !(o.down > 0) && Math.abs(o.x) < 11;
      e.mark.position.y = 2.6 + Math.abs(Math.sin(time * 10)) * 0.15;
    } else {
      path.place(e.obj, o.s, o.x);
      if (o.kind === 'cone' && o.down) { o.fly = Math.min(1, (o.fly || 0) + dt * 2.2); e.obj.position.y += Math.sin(o.fly * Math.PI) * 1.4; e.obj.rotation.z = o.fly * 7.8; }
    }
  }

  return {
    // clear: 결과 화면처럼 카메라가 옆에 올 때 자전거 주변을 비운다
    update(g, time, dt, clear = 0) {
      const s0 = g.bike.s - 22;
      const s1 = g.bike.s + 230;
      for (const list of [g.cars, g.parked, g.statics, g.peds, g.cross]) for (const o of list) if (o.s > s0 && o.s < s1 && Math.abs(o.s - g.bike.s) >= clear) draw(o, s0, time, dt);
      for (const [o, e] of shown) if (e.seen !== time) { e.obj.visible = false; pools[e.key].push(e); shown.delete(o); }
    },
  };
}
