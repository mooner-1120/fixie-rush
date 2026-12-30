// 평면 반사: 비가 오면 길바닥을 거울로 삼아 장면을 한 번 더 그리고, 길 재질이 그 그림을 비춘다
import * as THREE from '../vendor/three.js';

const u = (value) => ({ value });
const U = { wetK: u(0), wetPool: u(1), wetMap: u(null), wetM: u(new THREE.Matrix4()), wetO: u(new THREE.Vector3()), wetN: u(new THREE.Vector3(0, 1, 0)), wetT: u(0) };

// 길에 쓰는 재질에 건다. 위를 보고 있고 길 높이에 있는 면만 비춘다
export function wetRoad(material) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wetP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 q = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          q = instanceMatrix * q;
        #endif
        wetP = (modelMatrix * q).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 wetP; uniform float wetK, wetPool, wetT; uniform sampler2D wetMap; uniform mat4 wetM; uniform vec3 wetO, wetN;
      float wetHash(vec2 p){ p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
      float wetNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(wetHash(i), wetHash(i + vec2(1., 0.)), f.x), mix(wetHash(i + vec2(0., 1.)), wetHash(i + vec2(1.)), f.x), f.y); }
      vec2 wetDrop(vec2 p){ vec2 i = floor(p), f = fract(p) - .5; float t = fract(wetT * 1.3 + wetHash(i)); // 빗방울이 만드는 동그란 물결
        f -= vec2(wetHash(i + 7.) - .5, wetHash(i + 13.) - .5) * .4; float d = length(f); return f / max(d, .01) * sin((d - t * .5) * 50.) * smoothstep(.07, 0., abs(d - t * .5)) * (1. - t); }`)
      .replace('#include <opaque_fragment>', `if (wetK > 0.) {
        float off = dot(wetP - wetO, wetN), dist = distance(wetP, cameraPosition);
        float ok = wetK * smoothstep(.88, .97, abs(inverseTransformDirection(normalize(vNormal), viewMatrix).y)) * (1. - smoothstep(.3 + .015 * dist, .5 + .03 * dist, abs(off))) * (1. - smoothstep(45., 95., dist));
        ok *= 1. - smoothstep(.01, .06, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)); // 풀밭은 비추지 않는다
        if (ok > 0.) {
          float pool = wetPool * smoothstep(.56, .66, wetNoise(wetP.xz * .23) * .72 + wetNoise(wetP.xz * .9) * .28);
          vec2 wave = vec2(wetNoise(wetP.xz * 5. + wetT) - .5, wetNoise(wetP.zx * 5. - wetT) - .5) * mix(.03, .006, pool);
          if (dist < 22.) wave += (wetDrop(wetP.xz * 2.6) + wetDrop(wetP.xz * 3.7 + 5.3)) * .012 * pool;
          vec4 q = wetM * vec4(wetP - wetN * off, 1.); vec2 at = q.xy / q.w + wave;
          float blur = mix(.022, .0015, pool); vec3 r = vec3(0.); // 고이지 않은 곳은 위아래로 길게 번진다
          for (int i = -2; i <= 2; i++) r += texture2D(wetMap, clamp(at + vec2(float(i) * blur * .15, float(i) * blur), .002, .998)).rgb;
          r = pow(clamp(r * .2, 0., 1.), vec3(2.2));
          float graze = 1. - abs(dot(normalize(cameraPosition - wetP), wetN));
          outgoingLight = mix(outgoingLight * mix(1., mix(.78, .5, pool), ok), r, ok * mix(.34, .85, pool) * (.35 + .65 * graze * graze * graze));
        }
      }
      #include <opaque_fragment>`);
  };
  return material;
}

export function makeMirror(renderer, scene) {
  const eye = new THREE.PerspectiveCamera();
  const map = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, colorSpace: THREE.SRGBColorSpace });
  map.isXRRenderTarget = true; // light.js와 같은 까닭: 화면과 같은 색으로 그린다
  U.wetMap.value = map.texture;
  const size = new THREE.Vector2();
  const [to, at, up, view] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const plane = new THREE.Plane();
  const cut = new THREE.Vector4();
  const q = new THREE.Vector4();
  const flip = (v, o, n) => v.addScaledVector(n, -2 * (o ? view.subVectors(v, o).dot(n) : v.dot(n)));

  // on이 거짓이면 길은 마른 채다. o와 n은 길바닥의 한 점과 수직 방향, pool은 고인 물을 얼마나 보일지
  return function reflect(camera, on, { o, n, pool, t } = {}) {
    U.wetK.value = 0; // 거울 속의 길까지 비추면 그리는 중인 그림을 다시 읽게 된다
    if (!on || view.subVectors(camera.position, o).dot(n) <= 0.05) return;
    renderer.getDrawingBufferSize(size).multiplyScalar(0.5).floor().max(q.set(1, 1));
    if (map.width !== size.x || map.height !== size.y) map.setSize(size.x, size.y);

    camera.updateMatrixWorld();
    camera.getWorldDirection(to).add(camera.position);
    eye.position.copy(camera.position);
    flip(eye.position, o, n);
    flip(at.copy(to), o, n);
    flip(up.set(0, 1, 0).applyQuaternion(camera.quaternion), null, n);
    eye.up.copy(up);
    eye.lookAt(at);
    eye.near = camera.near;
    eye.far = camera.far;
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    U.wetM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);

    // 길 아래는 잘라 낸다(비스듬한 가까운 면)
    plane.setFromNormalAndCoplanarPoint(n, o).applyMatrix4(eye.matrixWorldInverse);
    cut.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = eye.projectionMatrix.elements;
    q.set((Math.sign(cut.x) + e[8]) / e[0], (Math.sign(cut.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    cut.multiplyScalar(2 / cut.dot(q));
    e[2] = cut.x; e[6] = cut.y; e[10] = cut.z + 1 - 0.003; e[14] = cut.w;
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();

    const auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(map);
    renderer.render(scene, eye);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = auto;
    U.wetK.value = 1;
    U.wetPool.value = pool;
    U.wetT.value = t;
    U.wetO.value.copy(o);
    U.wetN.value.copy(n);
  };
}
