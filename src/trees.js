// 나무: 잎과 껍질 텍스처를 입힌 모델을 여러 그루씩 한 번에 그린다. 먼 나무는 가벼운 그림판으로 바꾼다
import * as THREE from '../vendor/three.js';
import { weather } from './snow.js';

const NEAR = 45; // 이보다 먼 묶음은 그림판으로 그린다
const kinds = {}; // { oak: { near: [bark, leaf], far: [far] } } 키가 1m인 모델

export async function loadTrees(light) {
  const { scene } = await new THREE.GLTFLoader().loadAsync('assets/trees/trees.glb');
  for (const o of scene.children) {
    const [kind, lod, role] = o.name.split('-');
    if (+lod === (light ? 1 : 2)) continue;
    const { map } = o.material;
    if (role === 'bark') map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = 4;
    const m = weather(new THREE.MeshLambertMaterial({ map, alphaTest: role === 'bark' ? 0 : 0.42, side: role === 'bark' ? THREE.FrontSide : THREE.DoubleSide }));
    if (role !== 'bark') { // 잎 카드마다 다른 법선 대신 나무 모양을 따르는 법선을 써서 덩어리로 보이게 한다
      const [p, n, v] = [o.geometry.attributes.position, o.geometry.attributes.normal, new THREE.Vector3()];
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.y -= 0.5; v.normalize(); n.setXYZ(i, v.x, v.y * 0.8 + 0.25, v.z); }
      // 뒷면에서도 법선을 뒤집지 않는다
      const before = m.onBeforeCompile;
      m.onBeforeCompile = (s) => { before(s); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;'); };
      m.customProgramCacheKey = () => 'leaf';
    }
    ((kinds[kind] ||= { near: [], far: [] })[+lod === 3 ? 'far' : 'near']).push({ geo: o.geometry, mat: m, leafy: role !== 'bark' });
  }
}

// list: [{ kind, m: 행렬(배율이 곧 나무 키), color: 잎 색 }]
export function plantTrees(list, parent) {
  for (const kind in kinds) {
    const own = list.filter((t) => t.kind === kind);
    if (!own.length) continue;
    for (const lod of ['near', 'far']) for (const { geo, mat, leafy } of kinds[kind][lod]) {
      const mesh = new THREE.InstancedMesh(geo, mat, own.length);
      own.forEach((t, i) => { mesh.setMatrixAt(i, t.m); if (leafy) mesh.setColorAt(i, t.color); });
      mesh.computeBoundingSphere();
      mesh.castShadow = lod === 'near';
      mesh.userData.lod = lod;
      mesh.visible = lod === 'near';
      parent.add(mesh);
    }
  }
}

// 묶음까지의 거리로 가까운 모델과 먼 그림판 가운데 하나를 고른다
export const showTrees = (group, dist, near = NEAR) => { for (const o of group.children) if (o.userData.lod) o.visible = (o.userData.lod === 'near') === (dist < near); };
