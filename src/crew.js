// 함께 달리는 친구들의 모습: 받은 자세 사이를 메우고 이름을 머리 위에 띄운다
import * as THREE from '../vendor/three.js';
import { makeBike } from './bike.js';
import { canvasTexture, loadRider } from './geo.js';
import { readLook, readName, readPose } from './net.js';

const GONE = 4; // 이만큼 소식이 없으면 숨긴다(초)

function tag(name) {
  const map = canvasTexture(512, 96, (x, w, h) => {
    x.font = '60px "Do Hyeon"';
    const half = Math.min(w / 2, x.measureText(name).width / 2 + 26);
    x.fillStyle = '#1b2a4ad0'; x.beginPath(); x.roundRect(w / 2 - half, 6, half * 2, h - 12, 16); x.fill();
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(name, w / 2, h / 2 + 4, w - 40);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, sizeAttenuation: false, fog: false }));
  s.scale.set(0.27, 0.05, 1);
  s.position.y = 2.25;
  s.layers.set(1);
  return s;
}

export function makeCrew(scene, kit) {
  const all = new Map();
  const strip = (f) => {
    if (f.bike) { scene.remove(f.bike.root); f.bike.root.traverse((o) => { if (!o.isSkinnedMesh) for (const m of [o.material].flat()) m?.map?.dispose(); }); }
    f.bike = null;
  };
  const bye = (slot) => { const f = all.get(slot); if (f) { strip(f); all.delete(slot); } return f; };
  return {
    all, bye,
    async hi(slot, m) {
      const look = readLook(m.look);
      const name = readName(m.name, slot);
      const f = all.get(slot) || { slot, age: 99, pos: new THREE.Vector3(), rot: new THREE.Quaternion() };
      const key = JSON.stringify([look, name]);
      all.set(slot, f);
      f.name = name;
      if (!look || f.key === key) return;
      f.key = key;
      const who = await loadRider(look.rider).catch(() => null);
      if (!who || f.key !== key || all.get(slot) !== f) { if (!who) f.key = ''; return; }
      strip(f);
      f.bike = makeBike(look, kit, who);
      f.bike.root.add(tag(name));
      f.bike.root.visible = f.shown = false;
      scene.add(f.bike.root);
    },
    pose(slot, m) {
      const f = all.get(slot);
      const got = f && readPose(m);
      if (!got) return;
      const at = new THREE.Vector3(...got.at);
      if (f.last && f.age < 1 && f.place === got.place) f.vel = at.clone().sub(f.last).divideScalar(Math.max(0.03, f.since)).clampLength(0, 40);
      else f.vel = new THREE.Vector3();
      Object.assign(f, { last: at, age: 0, since: 0, s: got.s, place: got.place, now: got.pose, to: new THREE.Quaternion(...got.at.slice(3)).normalize() });
    },
    clear() { for (const slot of [...all.keys()]) bye(slot); },
    // place: 내가 있는 길. 다른 길에 있는 친구는 그리지 않는다
    update(dt, place, clock) {
      for (const f of all.values()) {
        f.age += dt; f.since = (f.since || 0) + dt;
        f.near = !!f.last && f.place === place && f.age < GONE;
        if (!f.bike) continue;
        f.bike.root.visible = f.near;
        if (!f.near) { f.shown = false; continue; }
        const aim = f.last.clone().addScaledVector(f.vel, Math.min(0.4, f.age));
        const k = f.shown && f.pos.distanceTo(aim) < 12 ? 1 - Math.exp(-dt * 12) : 1;
        if (k < 1) f.pos.addScaledVector(f.vel, f.age < 0.4 ? dt : 0);
        f.pos.lerp(aim, k); f.rot.slerp(f.to, k);
        f.shown = true;
        f.bike.root.position.copy(f.pos); f.bike.root.quaternion.copy(f.rot);
        const v = f.age < 1 ? f.now.v : 0;
        const crank = f.now.crank + (f.now.skid ? 0 : (v / (0.34 * 2.8)) * Math.min(0.4, f.age)) * (f.now.back ? -1 : 1);
        f.bike.pose({ ...f.now, v, crank, t: clock }, dt);
        f.bike.flutter(dt, clock + f.slot * 9);
      }
    },
  };
}
