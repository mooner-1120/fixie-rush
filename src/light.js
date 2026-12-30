// 빛: 장면을 버퍼에 그린 뒤 가장자리 빛, 안개, 빛줄기, 번지는 빛, 색 보정, 비네트를 얹는다. 빛 입자는 장면 안에 떠 있다
import * as THREE from '../vendor/three.js';

const BOX = 40; // 입자가 떠 있는 상자의 폭(m)
const MOTES = 260;
const SKY_Z = 420; // 하늘을 이만큼 떨어진 것으로 친다

const VERT = 'varying vec2 uv0; void main(){ uv0 = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const DEPTH = `uniform sampler2D depth; uniform vec2 clip;
  float far(vec2 p){ float d = texture2D(depth, p).r; return d >= 1. ? ${SKY_Z}. : clip.x * clip.y / (clip.y - d * (clip.y - clip.x)); }`;

const pass = (uniforms, fragmentShader, more) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...more });
const u = (value) => ({ value });

export function makeLight(renderer, scene, coarse) {
  // shortcut: 반정밀도 버퍼에 그릴 수 없는 기기에서는 후처리 없이 그린다. 그런 기기를 지원해야 하면 8비트 버퍼를 더한다
  const able = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const half = { type: THREE.HalfFloatType, depthBuffer: false };
  const main = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: coarse ? 2 : 4, colorSpace: THREE.SRGBColorSpace, depthTexture: new THREE.DepthTexture(1, 1) });
  main.isXRRenderTarget = true; // three는 이런 버퍼에만 화면과 같은 색 공간으로 그려 준다. 그래야 효과를 다 꺼도 켜도 바탕색이 같다
  const blooms = Array.from({ length: 5 }, () => new THREE.WebGLRenderTarget(1, 1, half));
  const rays = new THREE.WebGLRenderTarget(1, 1, half);

  const shared = { depth: u(main.depthTexture), clip: u(new THREE.Vector2()), sunAt: u(new THREE.Vector2()), aspect: u(1), t: u(0) };
  const bright = pass({ map: u(main.texture), depth: shared.depth }, `varying vec2 uv0; uniform sampler2D map, depth;
    void main(){ vec3 c = min(texture2D(map, uv0).rgb, vec3(1.6)); float m = max(c.r, max(c.g, c.b));
      float sky = step(1., texture2D(depth, uv0).r);
      gl_FragColor = vec4(c * smoothstep(.86, 1.04, m) * (1. - .75 * sky), 1.); }`);
  const TAPS = (r) => `texture2D(map, uv0 + px * vec2(${r}, ${r})) + texture2D(map, uv0 + px * vec2(-${r}, ${r})) + texture2D(map, uv0 + px * vec2(${r}, -${r})) + texture2D(map, uv0 + px * vec2(-${r}, -${r}))`;
  const down = pass({ map: u(null), px: u(new THREE.Vector2()) }, `varying vec2 uv0; uniform sampler2D map; uniform vec2 px; void main(){ gl_FragColor = (${TAPS('1.')}) * .25; }`);
  const up = pass({ map: u(null), px: u(new THREE.Vector2()) }, `varying vec2 uv0; uniform sampler2D map; uniform vec2 px; void main(){ gl_FragColor = (${TAPS('.75')}) * .25; }`,
    { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
  // 하늘이 트인 곳에서 해의 반대쪽으로 번져 내려온다
  const shafts = pass({ ...shared }, `varying vec2 uv0; uniform sampler2D depth; uniform vec2 sunAt; uniform float aspect, t;
    void main(){ vec2 to = sunAt - uv0; float l = length(to); vec2 go = to / max(l, 1e-4) * min(l, .75);
      float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
      float sum = 0., w = 0.;
      for (int i = 0; i < 28; i++) { float k = (float(i) + j) / 28.; float f = 1. - k * .7; sum += step(1., texture2D(depth, clamp(uv0 + go * k, .001, .999)).r) * f; w += f; }
      float a = atan(to.y, to.x * aspect);
      float streak = .5 + .5 * sin(a * 47. + sin(a * 19. + t * .05) * 2.);
      streak *= .6 + .4 * sin(a * 113. - t * .08);
      gl_FragColor = vec4(vec3(smoothstep(.02, .75, sum / w) * (.12 + .95 * streak * streak)), 1.); }`);
  const final = pass({ ...shared, map: u(main.texture), bloomMap: u(blooms[0].texture), rayMap: u(rays.texture), px: u(new THREE.Vector2()), sunSide: u(new THREE.Vector2()),
    unproject: u(new THREE.Matrix4()), turn: u(new THREE.Matrix4()), sun: u(new THREE.Vector3()), eyeY: u(0),
    sunColor: u(new THREE.Vector3()), fogColor: u(new THREE.Vector3()), dusk: u(0), night: u(0), wet: u(0),
    rim: u(0), haze: u(0), ray: u(0), bloom: u(0), grade: u(0), vignette: u(0) }, `varying vec2 uv0; ${DEPTH}
    uniform sampler2D map, bloomMap, rayMap; uniform vec2 px, sunSide; uniform mat4 unproject, turn; uniform vec3 sun, sunColor, fogColor;
    uniform float aspect, eyeY, dusk, night, wet, rim, haze, ray, bloom, grade, vignette;
    void main(){
      vec3 c = clamp(texture2D(map, uv0).rgb, 0., 1.); float z = far(uv0);
      if (rim > 0. && z < 70.) { // 해 쪽 이웃이 훨씬 멀면 여기가 빛을 받는 가장자리
        vec2 o = sunSide * px * clamp(9. / z, .7, 2.2); float gap = max(.35, z * .06);
        float e = .6 * smoothstep(gap, gap * 2., far(uv0 + o * 1.3) - z) + .4 * smoothstep(gap, gap * 2., far(uv0 + o * 2.6) - z);
        c += sunColor * (.35 + .65 * c) * e * rim * (1. - smoothstep(30., 70., z));
      }
      if (haze > 0.) { // 길바닥에 깔린 옅은 안개. 가까운 곳은 비워 앞을 가리지 않는다
        vec4 v = unproject * vec4(uv0 * 2. - 1., 1., 1.); vec3 d = mat3(turn) * (v.xyz / -v.z);
        float y = clamp(d.y * z * .11, -2.5, 60.);
        float thick = exp(-max(eyeY, 0.) * .11) * (abs(y) < .001 ? 1. : (1. - exp(-y)) / y) * max(0., z - 22.) * .011;
        vec3 f = mix(fogColor, sunColor, .45 * pow(max(dot(normalize(d), sun), 0.), 3.) * (1. - night));
        c = mix(c, f, (1. - exp(-thick)) * haze);
      }
      if (ray > 0.) c += (1. - c) * sunColor * texture2D(rayMap, uv0).r * ray * (z >= ${SKY_Z}. ? .3 : mix(.2, 1., smoothstep(3., 45., z)));
      if (bloom > 0.) c += (1. - c) * texture2D(bloomMap, uv0).rgb * bloom;
      c = clamp(c, 0., 1.);
      if (grade > 0.) { // 대비를 살짝 올리고, 영화처럼 그늘은 청록, 밝은 곳은 주황으로
        vec3 g = mix(c, c * c * (3. - 2. * c), .42 * (1. - .75 * max(night, max(wet, dusk * .5)))); float l = dot(g, vec3(.299, .587, .114));
        g = mix(vec3(l), g, 1.1 - .2 * wet - .22 * smoothstep(.7, 1., l));
        g += mix(vec3(-.035, .008, .05), vec3(.05, .016, -.045) * (1. - .8 * max(night, wet)), smoothstep(.08, .75, l)) + vec3(.022, -.006, .01) * dusk * (1. - night);
        g = g * .965 + .014; // 필름처럼 가장 어두운 곳과 밝은 곳을 살짝 눌러 둔다
        c = mix(c, g, grade);
      }
      if (vignette > 0.) c *= 1. - vignette * smoothstep(.35, 1.05, length((uv0 - .5) * vec2(mix(1., aspect, .35), 1.)) * 1.25);
      c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.; // 옅은 그라데이션에 띠가 생기지 않게
      gl_FragColor = vec4(c, 1.);
    }`);

  const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri, final);
  quad.frustumCulled = false;
  const flat = new THREE.Scene();
  flat.add(quad);
  const eye = new THREE.Camera();
  const run = (mat, to) => { quad.material = mat; renderer.setRenderTarget(to); renderer.render(flat, eye); };

  // 빛 입자: 카메라를 따라다니는 상자 안을 돌고 돌아 어디를 달려도 떠 있다
  const seeds = new Float32Array(MOTES * 3).map(() => Math.random());
  const moteMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { eye: u(new THREE.Vector3()), t: shared.t, tall: u(1), color: u(new THREE.Vector3()), power: u(1) },
    vertexShader: `uniform vec3 eye; uniform float t, tall; varying float a;
      void main(){ vec3 box = vec3(${BOX}., 12., ${BOX}.); vec3 s = position * box + vec3(sin(t * .3 + position.y * 40.), t * (.12 + position.x * .2) + sin(t * .5 + position.z * 40.) * .4, cos(t * .25 + position.x * 40.));
        vec4 p = viewMatrix * vec4(eye + mod(s - eye, box) - box * .5 + vec3(0., 2., 0.), 1.); float z = -p.z;
        a = smoothstep(2.5, 6., z) * (1. - smoothstep(13., 20., z)) * (.45 + .55 * sin(t * (1. + position.x * 1.5) + position.y * 60.));
        gl_PointSize = clamp((.05 + .07 * position.z) * tall / max(z, .1), 2., 18.); gl_Position = projectionMatrix * p; }`,
    fragmentShader: 'uniform vec3 color; uniform float power; varying float a; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(color * max(a, 0.) * power * pow(max(1. - d, 0.), 1.6), 1.); }',
  });
  const motes = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(seeds, 3)), moteMat);
  motes.frustumCulled = false;
  scene.add(motes);

  const size = new THREE.Vector2();
  const v = new THREE.Vector3();
  const rgb = {};
  const srgb = (to, color) => { color.getRGB(rgb, THREE.SRGBColorSpace); to.set(rgb.r, rgb.g, rgb.b); };

  // on: 켜진 효과, sky: { sun, sunColor, fogColor, dusk, night, wet, ground, t }
  return function render(camera, on, sky) {
    const { night, wet } = sky;
    renderer.getDrawingBufferSize(size);
    shared.t.value = sky.t;
    motes.visible = on.particles && !wet && !sky.snow;
    const m = moteMat.uniforms;
    m.eye.value.copy(camera.position);
    m.tall.value = size.y;
    m.color.value.set(...(night ? [0.75, 0.95, 0.55] : [1, 0.86, 0.55]));
    m.power.value = night ? 1 : 0.95;
    if (!able || !(on.rim || on.rays || on.bloom || on.fog || on.vignette || on.grading)) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }

    if (main.width !== size.x || main.height !== size.y) {
      main.setSize(size.x, size.y);
      blooms.forEach((b, i) => b.setSize(Math.max(1, size.x >> (i + 1)), Math.max(1, size.y >> (i + 1))));
      rays.setSize(Math.max(1, size.x >> 2), Math.max(1, size.y >> 2));
    }
    renderer.setRenderTarget(main);
    renderer.render(scene, camera);

    const f = final.uniforms;
    f.clip.value.set(camera.near, camera.far);
    f.aspect.value = size.x / size.y;
    v.copy(sky.sun).transformDirection(camera.matrixWorldInverse);
    f.sunSide.value.set(v.x, v.y).normalize();
    const ahead = THREE.MathUtils.smoothstep(-v.z, 0.05, 0.35); // 해를 등지면 빛줄기가 없다
    if (ahead > 0) { v.copy(sky.sun).multiplyScalar(500).add(camera.position).project(camera); f.sunAt.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5); }
    f.px.value.set(1 / size.x, 1 / size.y).multiplyScalar(size.y / 720);
    f.unproject.value.copy(camera.projectionMatrixInverse);
    f.turn.value.copy(camera.matrixWorld);
    f.sun.value.copy(sky.sun);
    f.eyeY.value = camera.position.y - sky.ground;
    srgb(f.sunColor.value, sky.sunColor);
    srgb(f.fogColor.value, sky.fogColor);
    f.dusk.value = sky.dusk;
    f.night.value = night;
    f.wet.value = wet;
    f.rim.value = on.rim ? (wet ? 0.25 : night ? 0.4 : 0.6 + sky.dusk * 0.2) : 0;
    f.haze.value = on.fog ? 0.62 : 0;
    f.ray.value = on.rays && !wet ? ahead * (night ? 0.22 : 0.8 + sky.dusk * 0.15) : 0;
    f.bloom.value = on.bloom ? (night ? 0.3 : 0.2 + sky.dusk * 0.1) : 0;
    f.grade.value = on.grading ? 1 : 0;
    f.vignette.value = on.vignette ? 0.42 : 0;

    if (f.ray.value) run(shafts, rays);
    if (on.bloom) {
      run(bright, blooms[0]);
      const step = (mat, from, to) => { mat.uniforms.map.value = from.texture; mat.uniforms.px.value.set(1 / from.width, 1 / from.height); run(mat, to); };
      for (let i = 1; i < blooms.length; i++) step(down, blooms[i - 1], blooms[i]);
      renderer.autoClear = false;
      for (let i = blooms.length - 1; i > 0; i--) step(up, blooms[i], blooms[i - 1]);
      renderer.autoClear = true;
    }
    run(final, null);
  };
}
