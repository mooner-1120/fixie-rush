// 눈과 젖은 길을 받는 재질, 내리는 눈. 눈은 셰이더가 절차적 노이즈로 쌓고, 빛이 눈 속에서 퍼지는 느낌을 흉내 낸다
import * as THREE from '../vendor/three.js';
import { wetRoad } from './mirror.js';

const u = (value) => ({ value });
// deep: 쌓인 정도 0~1, sun: 해 쪽 방향, tone: 햇빛 색
export const SNOW = { deep: u(0), sun: u(new THREE.Vector3(0, 1, 0)), tone: u(new THREE.Color()) };

// lane: 차로가 그려진 길이면 [길의 반폭, 차로 폭]. 차가 다니는 바퀴 자리는 눈이 덜 쌓인다
export function weather(material, lane) {
  const wet = wetRoad(material).onBeforeCompile;
  if (lane) material.defines = { LANE: `vec2(${lane.map((v) => v.toFixed(2)).join()})` };
  material.onBeforeCompile = (s) => {
    wet(s);
    Object.assign(s.uniforms, { snowDeep: SNOW.deep, snowSun: SNOW.sun, snowTone: SNOW.tone });
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform float snowDeep; uniform vec3 snowSun, snowTone;
      float snowBump(vec2 p){ return wetNoise(p * 1.7) * .6 + wetNoise(p * 6.3) * .28 + wetNoise(p * 19.) * .12; }
      void main() {`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      float snowC = 0., snowH = .5; vec3 snowN = vec3(0., 1., 0.);
      if (snowDeep > 0.) {
        snowN = inverseTransformDirection(normal, viewMatrix); vec2 p = wetP.xz;
        float patchy = wetNoise(p * .21) * .5 + wetNoise(p * .9) * .3 + wetNoise(p * 3.7) * .2, dist = distance(wetP, cameraPosition);
        float deep = snowDeep;
        #ifdef LANE
          float side = mod(abs(vMapUv.x - .5) * 2. * LANE.x, LANE.y) - LANE.y * .5;
          deep -= .4 * exp(-pow((abs(side) - .75) / .24, 2.)) * smoothstep(.25, .8, wetNoise(vec2(p.x * .8, p.y * .09)));
        #endif
        snowC = smoothstep(.35, .7, snowN.y + (patchy - .5) * .3) * smoothstep(-.1, .12, deep * 1.15 - patchy);
        snowC *= 1. - .55 * smoothstep(.5, .75, max(diffuseColor.r, diffuseColor.g)) * step(diffuseColor.b, .98); // 차선은 눈 밑으로 비친다
        if (snowC > 0. && dist < 45.) { // 울퉁불퉁한 눈 표면
          vec2 e = vec2(.03, 0.); snowH = snowBump(p); vec2 g = vec2(snowBump(p + e.xy), snowBump(p + e.yx)) - snowH;
          snowN = normalize(snowN - vec3(g.x, 0., g.y) * snowC * 2.6 * (1. - smoothstep(25., 45., dist)));
          normal = normalize((viewMatrix * vec4(snowN, 0.)).xyz);
        }
        #ifdef LANE
          diffuseColor.rgb *= 1. - .3 * snowDeep * (1. - snowC); // 눈 녹은 물에 젖은 길
        #endif
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .87, .94) * (.84 + .24 * snowH), snowC * .95);
      }`)
      .replace('#include <opaque_fragment>', `if (snowC > 0.) {
        // 표면 아래 산란을 어림한다: 얇은 봉우리는 뒤에서 온 햇빛이 비쳐 나오고, 그늘은 푸르게 머금는다
        vec3 V = normalize(cameraPosition - wetP); float facing = dot(snowN, snowSun);
        float through = pow(clamp(dot(V, -normalize(snowSun + snowN * .35)) * .5 + .5, 0., 1.), 3.) * (.25 + 1.1 * snowH);
        float wrap = max(0., (facing + .6) / 1.6) - max(0., facing);
        outgoingLight += snowC * (snowTone * vec3(1., .82, .66) * through * .3 + snowTone * vec3(.42, .62, 1.) * wrap * .28);
        float near = 1. - smoothstep(4., 14., distance(wetP, cameraPosition)); // 눈 결정의 반짝임
        if (near > 0.) outgoingLight += snowC * near * step(.9965, wetHash(floor(wetP.xz * 55.) + floor(V.xz * 9.))) * snowTone * .9;
      }
      #include <opaque_fragment>`);
  };
  return material;
}

// 내리는 눈: 카메라를 따라다니는 상자 안을 돌고 돈다
export function makeFlakes(scene) {
  const N = 1500;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { eye: u(new THREE.Vector3()), t: u(0), tall: u(720), light: u(1) },
    vertexShader: `uniform vec3 eye; uniform float t, tall; varying float a;
      void main(){ vec3 box = vec3(36., 14., 36.); vec3 s = position * box + vec3(sin(t * .9 + position.y * 50.) * .5 + t * .7, -t * (1.3 + position.x), cos(t * .8 + position.x * 50.) * .5);
        vec4 p = viewMatrix * vec4(eye + mod(s - eye, box) - box * .5 + vec3(0., 3., 0.), 1.); float z = max(-p.z, .1);
        a = smoothstep(.8, 2.5, z) * (1. - smoothstep(13., 18., z)); gl_PointSize = -p.z < .3 ? 0. : clamp((.028 + .04 * position.z) * tall / z, 1.5, 14.); gl_Position = projectionMatrix * p; }`,
    fragmentShader: 'uniform float light; varying float a; void main(){ gl_FragColor = vec4(vec3(.95, .97, 1.) * light, a * smoothstep(.5, .15, length(gl_PointCoord - .5)) * .9); }',
  });
  const flakes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3).map(() => Math.random()), 3)), m);
  flakes.frustumCulled = false;
  scene.add(flakes);
  return (on, camera, t, tall, light) => {
    flakes.visible = on;
    m.uniforms.eye.value.copy(camera.position);
    Object.assign(m.uniforms.t, { value: t }); m.uniforms.tall.value = tall; m.uniforms.light.value = light;
  };
}
