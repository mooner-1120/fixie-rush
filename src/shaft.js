// 전조등 빛줄기: 공기 속 먼지와 눈비에 비쳐 보이는 빛. 빛의 축을 따라 놓은 판이 늘 카메라를 바라본다
import * as THREE from '../vendor/three.js';

export const SHAFT = { t: { value: 0 }, power: { value: 0 } };
const mat = new THREE.ShaderMaterial({
  uniforms: SHAFT, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  // position: x는 축에서 벗어난 정도(-1~1), y는 나아간 정도(0~1), z는 빛의 길이
  vertexShader: `varying vec3 w; varying vec2 at;
    void main(){ at = position.xy; vec3 from = modelMatrix[3].xyz, axis = normalize((modelMatrix * vec4(0., -.02, -1., 0.)).xyz); float far = position.y * position.z;
      w = from + axis * far; w += normalize(cross(axis, w - cameraPosition) + 1e-4) * position.x * (.1 + far * .16);
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
  fragmentShader: `uniform float t, power; varying vec3 w; varying vec2 at;
    void main(){ float dust = sin(w.x * 1.3 + t * .7) * sin(w.y * 2.1 - t * .4) * sin(w.z * 1.1 + t * .5);
      float a = max(0., exp(-at.x * at.x * 3.5) - .03) * pow(1. - at.y, 2.) * smoothstep(0., .02, at.y) * smoothstep(.4, 1.8, length(w - cameraPosition));
      gl_FragColor = vec4(vec3(1., .88, .62) * a * (.85 + .35 * dust) * power, 1.); }`,
});
const geos = {};
// 원점에서 앞(-z)으로 살짝 숙여 len(m)만큼 뻗는다
export function makeShaft(len) {
  if (!geos[len]) {
    const g = geos[len] = new THREE.PlaneGeometry(2, 1, 8, 24).translate(0, 0.5, len);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, -len / 2), len * 0.6); // 셰이더에서 펴지므로 직접 알려 준다
  }
  const m = new THREE.Mesh(geos[len], mat);
  m.renderOrder = 2;
  return m;
}
