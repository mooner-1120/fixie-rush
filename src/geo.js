// 정점 색을 쓰는 지오메트리 조립 도구와 glb 로더. 구간마다 하나로 합쳐 드로우콜을 줄인다.
import * as THREE from '../vendor/three.js';
import { weather } from './snow.js';

const v = new THREE.Vector3();
const n = new THREE.Vector3();
const c = new THREE.Color();
const nm = new THREE.Matrix3();
const I = new THREE.Matrix4();

export const flatMaterial = weather(new THREE.MeshLambertMaterial({ vertexColors: true }));
export const dryMaterial = new THREE.MeshLambertMaterial({ vertexColors: true }); // 움직이는 것: 눈이 쌓이거나 길처럼 비추지 않는다

// 바닥에 까는 부드러운 그림자
export const shadowBlob = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.5, color: '#1b1d2c', alphaMap: canvasTexture(64, 64, (x) => {
  const g = x.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, '#fff'); g.addColorStop(0.55, '#999'); g.addColorStop(1, '#000');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
}) });

export const mat = (x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz));

export class Builder {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.uv = []; this.idx = []; this.m = I; }

  at(m) { this.m = m; return this; }

  // 지오메트리를 현재 행렬로 옮겨 붙인다. color가 없으면 지오메트리의 정점 색을 쓴다.
  add(g, color, local) {
    const m = local ? this.m.clone().multiply(local) : this.m;
    const base = this.pos.length / 3;
    const p = g.attributes.position;
    const q = g.attributes.normal;
    const k = g.attributes.color;
    const u = g.attributes.uv;
    nm.getNormalMatrix(m);
    if (color !== undefined) c.set(color);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      n.fromBufferAttribute(q, i).applyMatrix3(nm).normalize();
      if (color === undefined && k) c.fromBufferAttribute(k, i);
      this.pos.push(v.x, v.y, v.z);
      this.nor.push(n.x, n.y, n.z);
      this.col.push(c.r, c.g, c.b);
      this.uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    return this;
  }

  // 바닥 중심이 (x, y, z)인 상자. tx/tz로 윗면을 좁힌다.
  box(x, y, z, w, h, d, color, tx = 1, tz = 1) {
    const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * tx); p.setZ(i, p.getZ(i) * tz); }
    g.translate(x, y + h / 2, z);
    g.computeVertexNormals();
    return this.add(g, color);
  }

  // 네 점(반시계)으로 만든 면. uv는 [u0, v0, u1, v1]
  quad(a, b, d, e, color, uv = [0, 0, 1, 1]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...d, ...e], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    return this.add(g, color);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

function pixels(image) {
  const cv = document.createElement('canvas');
  cv.width = image.width;
  cv.height = image.height;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, cv.width, cv.height);
}

// Kenney 모델은 팔레트 텍스처를 쓴다. 색을 정점에 구워 넣으면 재질 하나로 전부 합칠 수 있다.
function bake(gltf, cache) {
  const b = new Builder();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone();
    const { map, color } = o.material;
    const cnt = g.attributes.position.count;
    const col = new Float32Array(cnt * 3);
    let img;
    if (map) { map.updateMatrix(); img = cache.get(map.image) || pixels(map.image); cache.set(map.image, img); }
    const uv = new THREE.Vector2();
    for (let i = 0; i < cnt; i++) {
      c.copy(color);
      if (img) {
        uv.fromBufferAttribute(g.attributes.uv, i).applyMatrix3(map.matrix);
        const x = Math.min(img.width - 1, Math.max(0, Math.floor(uv.x * img.width)));
        const y = Math.min(img.height - 1, Math.max(0, Math.floor(uv.y * img.height)));
        const k = (y * img.width + x) * 4;
        c.setRGB(img.data[k] / 255, img.data[k + 1] / 255, img.data[k + 2] / 255, THREE.SRGBColorSpace);
      }
      c.toArray(col, i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // 바퀴는 따로 표시해 차체만 늘이고 바퀴는 둥글게 둔다
    b.at(o.matrixWorld).add(g);
    if (o.name.includes('wheel')) (b.wheels ||= []).push([b.pos.length / 3 - cnt, b.pos.length / 3, new THREE.Vector3().setFromMatrixPosition(o.matrixWorld)]);
  });
  const g = b.build();
  g.computeBoundingBox();
  g.userData.wheels = b.wheels || [];
  return g;
}

export async function loadModels(names, onProgress) {
  const loader = new THREE.GLTFLoader();
  const cache = new Map();
  const out = {};
  let done = 0;
  await Promise.all(names.map(async (name) => {
    out[name] = bake(await loader.loadAsync(`assets/${name}.glb`), cache);
    onProgress?.(++done / names.length);
  }));
  return out;
}

// 재질 색을 바꿔 쓸 자전거 조각: { 부품: { at, meshes: { 재질: 지오메트리 } } }
export async function loadBike() {
  const { scene } = await new THREE.GLTFLoader().loadAsync('assets/bike/bike-road.glb');
  return Object.fromEntries(scene.children.map((g) => {
    const meshes = {};
    g.traverse((o) => { if (o.isMesh) meshes[o.material.name] = o.geometry; });
    return [g.name, { at: g.position.clone(), meshes }];
  }));
}

// 캐릭터 조각: 관절을 원점으로, 앞(-z)을 보게 돌린 지오메트리와 팔다리 색
export async function loadPeople() {
  const { scene } = await new THREE.GLTFLoader().loadAsync('assets/people/characters.glb');
  return Object.fromEntries(scene.children.map((who) => {
    const out = { at: {}, colors: {} };
    for (const o of who.children) {
      const key = o.name.replace(/_\d+$/, '').replace('-', '_'); // 로더가 겹치는 이름에 번호를 붙인다
      const g = o.geometry.clone();
      // 관절에서 가장 가까운 면과 가장 먼 면의 색으로 소매와 손, 바지와 신발을 안다
      const p = g.attributes.position;
      const far = (i) => (key.startsWith('arm') ? Math.abs(p.getX(i)) : -p.getY(i));
      let [lo, hi] = [0, 0];
      for (let i = 0; i < p.count; i++) { if (far(i) < far(lo)) lo = i; if (far(i) > far(hi)) hi = i; }
      const hex = (i) => `#${c.fromBufferAttribute(g.attributes.color, i).getHexString()}`;
      if (key === 'arm_left') Object.assign(out.colors, { sleeve: hex(lo), hand: hex(hi) });
      if (key === 'leg_left') Object.assign(out.colors, { pants: hex(lo), shoe: hex(hi) });
      if (key === 'head') { // 귀가 가장 옆으로 나온 살색이다. 장갑 낀 손과 달리 목 색으로 쓸 수 있다.
        g.computeBoundingBox();
        const edge = g.boundingBox.max.x * 0.9;
        const n = {};
        for (let i = 0; i < p.count; i++) if (Math.abs(p.getX(i)) > edge) n[hex(i)] = (n[hex(i)] || 0) + 1;
        out.colors.skin = Object.entries(n).sort((x, y) => y[1] - x[1])[0][0];
      }
      g.rotateY(Math.PI);
      g.computeVertexNormals();
      out[key] = g;
      out.at[key] = new THREE.Vector3(-o.position.x, o.position.y, -o.position.z);
    }
    return [who.name, out];
  }));
}

// 채도가 높은 차체 색을 원하는 색으로 바꾼 복사본
export function repaint(g, hex) {
  const out = g.clone();
  const a = out.attributes.color;
  const hsl = {};
  const count = {};
  const key = (i) => `${a.getX(i).toFixed(2)},${a.getY(i).toFixed(2)},${a.getZ(i).toFixed(2)}`;
  for (let i = 0; i < a.count; i++) {
    c.fromBufferAttribute(a, i).getHSL(hsl);
    if (hsl.s > 0.4 && hsl.l > 0.03) count[key(i)] = (count[key(i)] || 0) + 1;
  }
  const top = Object.entries(count).sort((p, q) => q[1] - p[1])[0];
  if (!top) return out;
  const [r0, g0, b0] = top[0].split(',').map(Number);
  const body = new THREE.Color(r0, g0, b0).getHSL({});
  const to = new THREE.Color(hex);
  for (let i = 0; i < a.count; i++) {
    c.fromBufferAttribute(a, i).getHSL(hsl);
    const dh = Math.abs(hsl.h - body.h);
    if (hsl.s > 0.3 && Math.min(dh, 1 - dh) < (body.h > 0.25 ? 0.17 : 0.035)) {
      const k = Math.min(1.25, hsl.l / body.l);
      a.setXYZ(i, to.r * k, to.g * k, to.b * k);
    }
  }
  return out;
}

// 길이, 폭을 충돌 판정 크기에 맞춘다. 앞면이 -z를 보게 돌린다.
export function fitCar(g, w, len) {
  const out = g.clone();
  const bb = g.boundingBox;
  const sx = w / (bb.max.x - bb.min.x);
  const sz = len / (bb.max.z - bb.min.z);
  const sy = sx;
  const cz = (bb.max.z + bb.min.z) / 2;
  const p = out.attributes.position;
  const wheelOf = new Array(p.count);
  for (const [from, to, center] of g.userData.wheels) for (let i = from; i < to; i++) wheelOf[i] = center;
  for (let i = 0; i < p.count; i++) {
    const wc = wheelOf[i];
    const z = p.getZ(i) - cz;
    const z2 = wc ? (wc.z - cz) * sz + (z - (wc.z - cz)) * sx : z * sz;
    p.setXYZ(i, -p.getX(i) * sx, p.getY(i) * sy, -z2);
  }
  const q = out.attributes.normal;
  for (let i = 0; i < q.count; i++) q.setXYZ(i, -q.getX(i), q.getY(i), -q.getZ(i));
  out.computeBoundingSphere();
  return out;
}

// 멀리 있는 차에 쓰는 간단한 모양: 정점을 격자에 모아 겹친 면을 없앤다
export function simplify(g, cell = 0.3) {
  const p = g.attributes.position;
  const k = g.attributes.color;
  const b = new Builder();
  const snap = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((a) => Math.round(a / cell) * cell);
  const ids = g.index ? g.index.array : Array.from({ length: p.count }, (_, i) => i);
  const seen = new Set();
  for (let i = 0; i < ids.length; i += 3) {
    const q = [0, 1, 2].map((j) => snap(ids[i + j]));
    const s = q.map(String);
    const key = s.join();
    if (s[0] === s[1] || s[1] === s[2] || s[0] === s[2] || seen.has(key)) continue;
    seen.add(key);
    const t = new THREE.BufferGeometry();
    t.setAttribute('position', new THREE.Float32BufferAttribute(q.flat(), 3));
    t.computeVertexNormals();
    b.add(t, c.fromBufferAttribute(k, ids[i]).clone());
  }
  return b.build();
}

// 이미시브 맵: 그림에서 밝은 글자와 선만 남기고 바탕은 어둡게 한 그림. lo보다 어두우면 빛나지 않는다
export function emissiveOf(tex, lo, hi, floor = 0) {
  if (!tex) return null; // node 테스트
  const out = canvasTexture(tex.image.width, tex.image.height, (x, w, h) => {
    x.drawImage(tex.image, 0, 0);
    const img = x.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const k = floor + (1 - floor) * THREE.MathUtils.smoothstep(Math.max(d[i], d[i + 1], d[i + 2]), lo, hi);
      d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
    }
    x.putImageData(img, 0, 0);
  });
  return Object.assign(out, { wrapS: tex.wrapS, wrapT: tex.wrapT, anisotropy: tex.anisotropy });
}

export function canvasTexture(w, h, draw) {
  if (typeof document === 'undefined') return null; // node 테스트
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
