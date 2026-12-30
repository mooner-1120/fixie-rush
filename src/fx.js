// 연기, 불꽃, 은행잎, 타이어 자국, 속도선
import * as THREE from '../vendor/three.js';
import { canvasTexture } from './geo.js';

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
      void main(){ c = tint; leaf = step(size, 0.); bit = step(size, .17) * (1. - leaf); a = position.y * 2.3 + position.x; vec4 p = modelViewMatrix * vec4(position,1.); gl_PointSize = leaf > .5 && -p.z < 3.5 ? 0. : abs(size > 9. ? size - 10. : size) * 700. / max(-p.z, .3); // 눈앞의 잎은 그리지 않는다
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
  // 물방울과 불꽃처럼 작은 알갱이(0.2 이하)는 짧은 빛줄기로 그린다. 크기에 10을 더하면 작아도 둥글게 그린다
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

  // 바퀴가 지나간 자리를 이어 붙이는 띠. 두 점(왼쪽, 오른쪽)씩 받고, null이면 끊는다
  const strip = (material) => {
    const at = new Float32Array(MARKS * 12);
    const uv = new Float32Array(MARKS * 8);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: MARKS * 4 }, () => [0, 1, 0]).flat(), 3));
    g.setIndex(Array.from({ length: MARKS }, (_, i) => [0, 1, 2, 2, 1, 3].map((k) => i * 4 + k)).flat());
    const m = new THREE.Mesh(g, material);
    m.frustumCulled = false;
    m.receiveShadow = true;
    scene.add(m);
    let [n, last, len] = [0, null, 0];
    const add = (l, r) => {
      if (l && last) {
        const e = len + Math.hypot(l[0] - last[0][0], l[2] - last[0][2]) / 0.16;
        const k = n++ % MARKS;
        at.set([...last[0], ...last[1], ...l, ...r], k * 12);
        uv.set([0, len, 1, len, 0, e, 1, e], k * 8);
        len = e % 64;
        g.attributes.position.needsUpdate = g.attributes.uv.needsUpdate = true;
      }
      last = l ? [l, r] : null;
    };
    return { add, far: (p) => !last || Math.hypot(p[0] - last[0][0], p[2] - last[0][2]) > 0.14, clear() { at.fill(0); g.attributes.position.needsUpdate = true; last = null; } };
  };
  const marks = strip(new THREE.MeshBasicMaterial({ color: '#14151d', transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
  // 눈에 파인 바퀴 자국: 옆 턱과 트레드 무늬를 높이로 그려 노멀 맵을 만든다
  const [W, H] = [64, 128];
  const high = (x, y) => {
    const u = Math.abs(((x + 0.5) / W) * 2 - 1);
    const wall = THREE.MathUtils.smoothstep(u, 0.42, 0.7) - THREE.MathUtils.smoothstep(u, 0.74, 1) * 0.75; // 눈이 밀려 솟은 테두리
    return wall + (u < 0.45 ? 0.16 * (Math.sin(((y / H) * 4 + u * 1.6) * Math.PI * 2) > 0.2 ? 1 : 0) : 0);
  };
  const paint = (of, srgb) => {
    const t = canvasTexture(W, H, (x) => {
      const img = x.createImageData(W, H);
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) img.data.set(of(i, j), (j * W + i) * 4);
      x.putImageData(img, 0, 0);
    });
    if (!t) return t;
    t.wrapT = THREE.RepeatWrapping;
    if (!srgb) t.colorSpace = THREE.NoColorSpace;
    return t;
  };
  const rut = strip(new THREE.MeshLambertMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, normalScale: new THREE.Vector2(1.6, 1.6),
    normalMap: paint((i, j) => { const n = new THREE.Vector3((high(i - 1, j) - high(i + 1, j)) * 5, (high(i, (j + 1) % H) - high(i, (j + H - 1) % H)) * 3, 1).normalize(); return [n.x * 127 + 128, n.y * 127 + 128, n.z * 127 + 128, 255]; }),
    map: paint((i, j) => { const k = Math.min(1, high(i, j)); const u = Math.abs(((i + 0.5) / W) * 2 - 1); return [120 + 112 * k, 138 + 100 * k, 172 + 74 * k, 235 * (1 - THREE.MathUtils.smoothstep(u, 0.72, 1))]; }, true),
  }));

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
    mark: marks.add, // 미끄러진 검은 자국
    // 눈 위의 바퀴 자국. 점을 띄엄띄엄 놓아 길게 남긴다
    rut(l, r) { if (!l || rut.far(l)) rut.add(l, r); },
    reset() { marks.clear(); rut.clear(); for (const q of ps) q.life = 0; pos.fill(-999); },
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
