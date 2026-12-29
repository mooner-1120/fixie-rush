// 연기, 불꽃, 은행잎, 타이어 자국, 속도선
import * as THREE from '../vendor/three.js';

const MAX = 420;
const MARKS = 500;

export function makeFx(scene, camera) {
  const pos = new Float32Array(MAX * 3).fill(-999);
  const col = new Float32Array(MAX * 4);
  const size = new Float32Array(MAX);
  const ps = Array.from({ length: MAX }, () => ({ life: 0, v: new THREE.Vector3(), max: 1, grow: 0, g: 0 }));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('tint', new THREE.BufferAttribute(col, 4));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const points = new THREE.Points(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 tint; attribute float size; varying vec4 c; varying float leaf, a, bit;
      void main(){ c = tint; leaf = step(size, 0.); bit = step(size, .17) * (1. - leaf); a = position.y * 2.3 + position.x; vec4 p = modelViewMatrix * vec4(position,1.); gl_PointSize = leaf > .5 && -p.z < 3.5 ? 0. : abs(size) * 700. / max(-p.z, .3); // 눈앞의 잎은 그리지 않는다
      gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec4 c; varying float leaf, a, bit; void main(){
      vec2 q = gl_PointCoord - .5; float d = length(q);
      if (leaf > .5) { // 은행잎: 회전하는 부채꼴
        q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; q.x /= .35 + .65 * abs(cos(a * 1.7));
        float r = length(q - vec2(0., -.38)); float w = abs(atan(q.x, q.y + .38));
        if (r > .8 - .12 * (1. - smoothstep(0., .12, w)) || w > .75) discard;
        d = 0.;
      }
      if (bit > .5) { q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q; d = abs(q.x) * 3.2 + abs(q.y); }
      gl_FragColor = vec4(c.rgb, c.a * smoothstep(.5, .3, d)); }`,
  }));
  points.frustumCulled = false;
  scene.add(points);
  const color = new THREE.Color();
  let next = 0;
  // 물방울과 불꽃처럼 작은 알갱이(0.2 이하)는 짧은 빛줄기로 그린다
  function spawn(p, v, hex, { life = 0.6, size: sz = 0.2, grow = 0, g = 0, alpha = 0.6 } = {}) {
    const i = next++ % MAX;
    const q = ps[i];
    q.v.set(...v);
    Object.assign(q, { life, max: life, grow, g, alpha });
    pos.set(p, i * 3);
    color.set(hex);
    col.set([color.r, color.g, color.b, alpha], i * 4);
    size[i] = sz;
  }

  const mPos = new Float32Array(MARKS * 12);
  const mGeo = new THREE.BufferGeometry();
  mGeo.setAttribute('position', new THREE.BufferAttribute(mPos, 3));
  mGeo.setIndex(Array.from({ length: MARKS }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => i * 4 + k)).flat());
  const marks = new THREE.Mesh(mGeo, new THREE.MeshBasicMaterial({ color: '#14151d', transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
  marks.frustumCulled = false;
  scene.add(marks);
  let mi = 0;
  let last = null;

  const N = 90;
  const lp = new Float32Array(N * 12);
  // 속도선은 하늘에 긁힌 자국처럼 보이지 않게 좌우와 아래쪽에만 둔다
  const seeds = Array.from({ length: N }, () => [Math.PI * (0.98 + Math.random() * 1.04), 3.6 + Math.random() * 2.6, Math.random()]);
  const lGeo = new THREE.BufferGeometry();
  lGeo.setAttribute('position', new THREE.BufferAttribute(lp, 3));
  lGeo.setIndex(Array.from({ length: N }, (_, i) => [0, 1, 2, 3, 2, 1].map((k) => i * 4 + k)).flat());
  const lMat = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, side: THREE.DoubleSide });
  // 양 끝이 옅어지게 한 줄을 앞뒤 두 토막으로 나눠 가운데만 진하게 칠한다
  lGeo.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: N }, () => [0, 1, 1, 0].flatMap((a) => [1, 1, 1, a])).flat(), 4));
  const lines = new THREE.Mesh(lGeo, lMat);
  lines.frustumCulled = false;
  camera.add(lines);

  // 빗줄기: 카메라 앞 상자 안에서 떨어지고 되돌아온다
  const DROPS = 420;
  const rp = new Float32Array(DROPS * 6);
  const drops = Array.from({ length: DROPS }, () => [(Math.random() - 0.5) * 22, Math.random() * 12, -Math.random() * 24]);
  const rGeo = new THREE.BufferGeometry();
  rGeo.setAttribute('position', new THREE.BufferAttribute(rp, 3));
  const rain = new THREE.LineSegments(rGeo, new THREE.LineBasicMaterial({ color: '#dfe8f5', transparent: true, opacity: 0.42, depthWrite: false, fog: false }));
  rain.frustumCulled = false;
  camera.add(rain);

  return {
    rain(on) { rain.visible = on; },
    spawn,
    // 뒷바퀴 접지점 두 점(왼쪽, 오른쪽)을 이어 붙인다. null이면 끊는다.
    mark(l, r) {
      if (l && last) {
        mPos.set([...last[0], ...last[1], ...l, ...r], (mi++ % MARKS) * 12);
        mGeo.attributes.position.needsUpdate = true;
      }
      last = l ? [l, r] : null;
    },
    reset() { mPos.fill(0); mGeo.attributes.position.needsUpdate = true; for (const q of ps) q.life = 0; pos.fill(-999); last = null; },
    update(dt, speed, sprinting) {
      ps.forEach((q, i) => {
        if (q.life <= 0) return;
        q.life -= dt;
        q.v.y -= q.g * dt;
        pos[i * 3] += q.v.x * dt; pos[i * 3 + 1] += q.v.y * dt; pos[i * 3 + 2] += q.v.z * dt;
        size[i] += q.grow * dt;
        col[i * 4 + 3] = q.alpha * Math.max(0, q.life / q.max);
        if (q.life <= 0) pos[i * 3 + 1] = -999;
      });
      for (const k of ['position', 'tint', 'size']) geo.attributes[k].needsUpdate = true;
      if (rain.visible) {
        drops.forEach((d, i) => {
          d[1] = (d[1] - dt * 19 + 12) % 12;
          d[2] = d[2] + dt * speed;
          if (d[2] > 0) d[2] -= 24;
          const k = speed * 0.022;
          rp.set([d[0], d[1] - 6, d[2], d[0], d[1] - 5.55, d[2] - k], i * 6);
        });
        rGeo.attributes.position.needsUpdate = true;
      }
      const amt = Math.max(0, (speed - 13) / 9);
      lMat.opacity = Math.min(0.42, amt * (sprinting ? 0.6 : 0.3));
      lines.visible = amt > 0;
      for (let i = 0; i < N; i++) {
        const q = seeds[i];
        q[2] = (q[2] + dt * speed * 0.055) % 1;
        const z = -34 + q[2] * 34;
        const x = Math.cos(q[0]) * q[1];
        const y = Math.sin(q[0]) * q[1];
        const w = 0.011 + amt * 0.008;
        const ox = -Math.sin(q[0]) * w;
        const oy = Math.cos(q[0]) * w;
        const z2 = z - 1.2 - amt * 1.6;
        const zm = (z + z2) / 2;
        lp.set([x, y, z, x - ox, y - oy, zm, x + ox, y + oy, zm, x, y, z2], i * 12);
      }
      lGeo.attributes.position.needsUpdate = true;
    },
  };
}
