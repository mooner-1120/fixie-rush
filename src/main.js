import * as THREE from '../vendor/three.js';
import { createGame, step, multiplier, gearStats, LEN, TIME_LIMIT, STUN, CROSSINGS, GEARS } from './sim.js';
import { loadModels } from './geo.js';
import { makePath, buildWorld, WORLD_MODELS } from './world.js';
import { makeActors, ACTOR_MODELS } from './actors.js';
import { makeBike } from './bike.js';
import { makeFx } from './fx.js';
import { initAudio, setMuted, updateAudio, sfx } from './audio.js';
import { load, save, record, ITEMS, rule, unlocked } from './garage.js';

const $ = (id) => document.getElementById(id);
const DT = 1 / 60;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = load();

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.2, 1000);
scene.add(camera);
const path = makePath();
const fx = makeFx(scene, camera);

const hemi = new THREE.HemisphereLight('#dcebfa', '#d6a683', 2.1);
const sunLight = new THREE.DirectionalLight('#ffe2b8', 2.7);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.bias = -0.0006;
sunLight.shadow.normalBias = 0.05;
Object.assign(sunLight.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 190 });
scene.add(hemi, sunLight, sunLight.target);

let world;
let actors;
let bike;
let game;
let screen = 'loading';
let clock = 0;
let shake = 0;
let countT = 0;
let endT = 0;
let camX = 3.4;
let camFov = 62;
let vis = { lean: 0, yaw: 0, steer: 0 };
const keys = new Set();
const seenHints = new Set();
let bot = null; // 자동 테스트에서만 쓴다
let seedOverride = null;
let freeze = 0; // 충돌 순간 멈칫, 일시정지에서 돌아올 때 숨 고르기

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  document.documentElement.style.setProperty('--z', Math.max(0.78, Math.min(1.7, innerWidth / 1280, innerHeight / 720)));
}
addEventListener('resize', resize);
resize();

const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

function show(name) {
  screen = name;
  document.body.dataset.screen = name;
}

function mountBike() {
  if (bike) scene.remove(bike.root);
  bike = makeBike({ frame: store.frame, wheel: store.wheel });
  scene.add(bike.root);
}

function newGame() {
  game = createGame({ seed: seedOverride ?? Math.floor(Math.random() * 1e9), gear: GEARS.find((g) => g.id === store.gear).ratio, env: (s) => path.sample(s) });
  camX = game.bike.x;
  vis = { lean: 0, yaw: 0, steer: 0 };
  fx.reset();
}

// ---------- 차고 ----------
function renderGarage() {
  $('slipNo').textContent = `${store.wins + 1}번째 배달`;
  $('slipLimit').textContent = `1.8km, ${fmt(TIME_LIMIT).replace('.0', '')} 안에`;
  $('slipBest').textContent = store.best ? `${fmt(store.best)}, ${store.bestScore.toLocaleString()}점` : '아직 없음';
  for (const fs of document.querySelectorAll('fieldset[data-kind]')) {
    const { kind } = fs.dataset;
    const box = fs.querySelector('.opts');
    box.replaceChildren(...Object.entries(ITEMS[kind]).map(([id, item]) => {
      const ok = unlocked(store, kind, id);
      const label = document.createElement('label');
      const input = Object.assign(document.createElement('input'), { type: 'radio', name: kind, value: id, checked: store[kind] === id, disabled: !ok });
      const span = document.createElement('span');
      if (item.color) { const dot = document.createElement('i'); dot.style.background = item.color; span.append(dot); }
      span.append(ok ? item.name : `${item.name}, ${rule(kind, id).need}`);
      input.onchange = () => { store[kind] = id; save(store); initAudio(); sfx.click(); gearNote(); if (kind !== 'gear') mountBike(); };
      label.append(input, span);
      return label;
    }));
  }
  gearNote();
}
function gearNote() {
  const s = gearStats(GEARS.find((g) => g.id === store.gear).ratio);
  const base = gearStats(GEARS[1].ratio);
  const pct = (v) => `${Math.round(v * 100)}`;
  $('gearNote').textContent = `최고 ${Math.round(s.vmax * 3.6)}km/h, 48×17 대비 가속 ${pct(s.accel / base.accel)}%, 제동 ${pct(s.skid / base.skid)}%`;
}
function toGarage() {
  newGame();
  renderGarage();
  show('title');
}

// ---------- 진행 ----------
function start() {
  if (document.activeElement) document.activeElement.blur();
  initAudio();
  newGame();
  countT = 2.4;
  $('score').textContent = '0';
  $('pops').replaceChildren();
  $('hint').className = $('notice').className = '';
  lastCount = '';
  show('play');
}
function pause() { if (screen === 'play' && game.state !== 'won' && game.state !== 'lost') { show('pause'); $('resume').focus(); } }
function resume() { document.activeElement?.blur(); freeze = 0.8; notice('다시 달립니다', 0.8); show('play'); }

function finishScreen() {
  const won = game.state === 'won';
  const rec = record(store, game);
  $('resTitle').textContent = won ? '배달 완료' : '배달 실패';
  document.querySelector('.receipt').classList.toggle('fail', !won);
  $('resNo').textContent = won ? '' : `${Math.floor((game.bike.s / LEN) * 100)}% 지점`;
  $('resReason').textContent = won ? '' : `${game.reason}. 배달지까지 ${Math.max(1, Math.round(LEN - game.bike.s)).toLocaleString()}m 남았습니다.`;
  $('resTime').textContent = fmt(game.elapsed);
  $('resScore').textContent = game.score.toLocaleString();
  const rows = [['근접 통과', `${game.near}번`], ['최대 콤보', `${game.maxCombo}`], ['가장 긴 스키드', `${game.skidBest.toFixed(1)}초`], ['최고 속도', `${Math.round(game.topSpeed * 3.6)}km/h`], ['충돌', `${game.hits}번`]];
  if (won) rows.push(['남은 시간 보너스', `+${game.bonus.time.toLocaleString()}`], ['남은 체력 보너스', `+${game.bonus.hp.toLocaleString()}`]);
  if (rec.newTime || rec.newScore) rows.push(['새 기록', [rec.newTime && '시간', rec.newScore && '점수'].filter(Boolean).join(', ')]);
  $('resList').replaceChildren(...rows.map(([a, b]) => {
    const d = document.createElement('div');
    d.append(Object.assign(document.createElement('dt'), { textContent: a }), Object.assign(document.createElement('dd'), { textContent: b }));
    return d;
  }));
  $('resUnlock').textContent = rec.unlocks.length ? `차고에 새로 들어왔습니다: ${rec.unlocks.map((u) => u.name).join(', ')}` : '';
  $('stamp').textContent = won ? game.grade : '';
  show('result');
  if (won) setTimeout(() => screen === 'result' && sfx.stamp(), 900);
}

// ---------- 입력 ----------
const GAME_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && !e.repeat) toggleMute();
  if (screen === 'play') {
    if (GAME_KEYS.includes(e.code)) { e.preventDefault(); keys.add(e.code); }
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyP') pause();
    if (e.code === 'KeyR') start();
  } else if (e.repeat) { /* 누르고 있던 키로 화면이 넘어가지 않게 한다 */ }
  else if (screen === 'pause') {
    if (e.code === 'Escape' || e.code === 'KeyP') resume();
    if (e.code === 'KeyR') start();
  } else if (e.code === 'Enter' && (screen === 'title' || screen === 'result') && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault();
    start();
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { if (bot) return; keys.clear(); pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && !bot) pause(); });
$('start').onclick = start;
$('again').onclick = start;
$('retry').onclick = start;
$('resume').onclick = resume;
$('quit').onclick = toGarage;
$('toGarage').onclick = toGarage;

function toggleMute() { store.muted = !store.muted; save(store); showMute(); }
function showMute() {
  setMuted(store.muted);
  $('mute').textContent = store.muted ? '소리 켜기 (M)' : '소리 끄기 (M)';
  $('mute').ariaLabel = store.muted ? '소리 켜기' : '소리 끄기';
}
$('mute').onclick = () => { toggleMute(); $('mute').blur(); };
showMute();

function readInput() {
  if (bot) return bot(game);
  const on = (...c) => c.some((k) => keys.has(k));
  return {
    steer: (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0),
    pedal: on('KeyW', 'ArrowUp'), resist: on('KeyS', 'ArrowDown'), skid: on('Space'), sprint: on('ShiftLeft', 'ShiftRight'),
  };
}

// ---------- 화면 표시 ----------
function pop(text, cls = '') {
  const d = document.createElement('div');
  d.textContent = text;
  d.className = cls;
  $('pops').append(d);
  if ($('pops').children.length > 2) $('pops').firstChild.remove();
  setTimeout(() => d.remove(), 950);
}
let noticeT = 0;
function notice(text, t = 1.6) { $('notice').textContent = text; $('notice').className = 'on'; noticeT = t; }

const HINTS = [
  { id: 'pedal', key: 'W', text: '페달을 밟아 출발하세요', when: () => true, done: (i) => i.pedal && game.bike.v > 5 },
  { id: 'sprint', key: 'Shift', text: 'W와 함께 눌러 치고 나가세요. 체력을 씁니다', when: (g) => g.bike.s > 25, done: () => game.bike.sprinting && game.bike.v > 16 || game.bike.s > 110 },
  { id: 'steer', key: 'A D', text: '좌우로 파고들며 차를 스치면 콤보가 쌓입니다', when: (g) => g.bike.s > 110, done: () => game.combo > 1 || game.bike.s > 210 },
  { id: 'skid', key: 'Space', text: '꾹 눌러 스키드. 급히 줄이면서 옆으로 미끄러집니다', when: (g) => g.bike.s > 210, done: () => game.skidBest > 0.5 || game.bike.s > 310 },
  { id: 'resist', key: 'S', text: '다리로 버티면 체력이 차고 콤보가 오래갑니다', when: (g) => g.bike.s > 390, done: (i) => i.resist || game.bike.s > 500 },
];
let lastCombo = 0;
function hud(input, dt) {
  const b = game.bike;
  $('dist').textContent = `${Math.max(0, Math.ceil(LEN - b.s)).toLocaleString()}m`;
  $('prog').style.width = `${Math.min(100, (b.s / LEN) * 100)}%`;
  $('time').textContent = fmt(Math.max(0, game.time));
  document.querySelector('.clock').classList.toggle('low', game.time < 20);
  $('score').textContent = game.score.toLocaleString();
  $('kmh').textContent = Math.round(b.v * 3.6);
  $('hp').style.width = `${b.hp}%`;
  document.querySelector('.hp').classList.toggle('low', b.hp < 30);
  $('combo').className = game.combo > 1 ? 'on' : '';
  if (game.combo > 1) {
    $('mult').textContent = `×${multiplier(game.combo)}`;
    $('comboN').textContent = `콤보 ${game.combo}`;
    $('comboBar').style.transform = `scaleX(${Math.max(0, game.comboT / 5)})`;
    if (game.combo > lastCombo) $('combo').animate([{ transform: 'scale(1.3)' }, { transform: 'none' }], 180);
  }
  lastCombo = game.combo;
  if (noticeT > 0 && (noticeT -= dt) <= 0) $('notice').className = '';

  for (const h of HINTS) if (h.when(game) && h.done(input)) seenHints.add(h.id);
  const hint = store.wins < 2 && game.state === 'run' ? HINTS.find((h) => !seenHints.has(h.id) && h.when(game)) : null;
  if (hint) {
    if ($('hint').dataset.id !== hint.id) {
      $('hint').dataset.id = hint.id;
      $('hint').replaceChildren(Object.assign(document.createElement('kbd'), { textContent: hint.key }), hint.text);
    }
  }
  $('hint').className = hint ? 'on' : '';
}

function handle(e) {
  const b = game.bike;
  const [x, y, z] = path.point(b.s, b.x, 0.5);
  const sparks = (n, hex) => { for (let i = 0; i < n; i++) fx.spawn([x, y, z], [(Math.random() - 0.5) * 7, Math.random() * 5, (Math.random() - 0.5) * 7], hex, { life: 0.5, size: 0.07, g: 12, alpha: 1 }); };
  switch (e.type) {
    case 'gain': pop(`${e.label} +${e.pts.toLocaleString()}`, e.big ? 'big' : ''); break;
    case 'near': sfx.near(e.combo, e.tight, e.side); if (e.tight) shake = Math.max(shake, 0.12); break;
    case 'crash':
      sfx.crash(); shake = 0.9; freeze = 0.09; sparks(40, '#ffe08a'); sparks(14, '#ffffff');
      b.fallSide = Math.sign(b.pushX - b.x) || 1;
      for (let i = 0; i < 9; i++) fx.spawn([x, y - 0.3, z], [(Math.random() - 0.5) * 4, Math.random() * 1.6, (Math.random() - 0.5) * 4], '#d9cfc4', { life: 0.8, size: 0.4, grow: 1.6, alpha: 0.5 });
      if (e.kind !== 'ped') pop({ car: '차량 충돌', door: '차 문 충돌', barrier: '공사장 충돌', digger: '공사장 충돌' }[e.kind], 'bad');
      if (!reduced) $('flash').animate([{ opacity: 0.85 }, { opacity: 0 }], 600);
      break;
    case 'scrape': sfx.scrape(); shake = Math.max(shake, 0.3); sparks(12, '#ffd27a'); pop('긁힘', 'bad'); break;
    case 'cone': sfx.cone(); shake = Math.max(shake, 0.18); break;
    case 'penalty': pop(`${e.label} ${e.pts.toLocaleString()}`, 'bad'); break;
    case 'comboLost': notice(`콤보 ${e.combo} 끊김`, 1.1); break;
    case 'honk': sfx.horn(Math.abs(e.car.s - b.s)); break;
    case 'door': sfx.door(); notice('문 열림 조심'); break;
    case 'warn': sfx.warn(); notice(`${e.text} 조심`); break;
    case 'boost': sfx.boost(); break;
    case 'win': sfx.win(); endT = 2.2; break;
    case 'lose': sfx.lose(); endT = 1.5; notice(e.reason, 3); break;
  }
}

// ---------- 한 프레임 ----------
let lastCount = '';
let warned = null;
const NONE = { steer: 0, pedal: false, resist: false, skid: false, sprint: false };

function tick(dt) {
  if (freeze > 0) { freeze -= dt; return; }
  clock += dt;
  let input = NONE;
  const b = game.bike;
  if (screen === 'play') {
    if (game.state === 'ready') {
      countT -= dt;
      const label = countT > 0.5 ? String(Math.ceil((countT - 0.5) / 0.63)) : '출발';
      if (label !== lastCount) { lastCount = label; $('count').textContent = label; sfx.tick(label === '출발'); if (label === '출발') { game.state = 'run'; setTimeout(() => { $('count').textContent = ''; }, 550); } }
    }
    if (game.state === 'run') {
      input = readInput();
      step(game, input, dt);
    } else if (endT > 0) {
      // 도착하면 스키드로 멈추고, 실패하면 힘이 빠진다
      const won = game.state === 'won';
      b.v = Math.max(0, b.v - (won ? 8 : 6) * dt);
      b.s += b.v * dt;
      b.skidding = won && b.v > 0.5;
      b.sprinting = false;
      endT -= dt;
      if (endT <= 0) finishScreen();
    }
    const l = CROSSINGS.find((c) => c.s - b.s > 40 && c.s - b.s < 110);
    if (l && l !== warned) { warned = l; notice(l.cars ? '교차로, 가로지르는 차 조심' : '횡단보도, 보행자 조심', 2.2); }
    if (!l) warned = null;
    for (const e of game.events.splice(0)) handle(e);
    hud(input, dt);
  }

  // 자전거 자세
  const k = 1 - Math.exp(-dt * 10);
  const moving = screen === 'play' || screen === 'result';
  vis.steer += (input.steer - vis.steer) * k;
  vis.lean += (Math.atan((b.vx * (b.skidding ? 0.5 : 1.3)) / 9.8) * (b.v > 1 ? 1 : 0) - vis.lean) * k;
  const drift = b.skidding ? Math.max(-0.75, Math.min(0.75, (b.vx || (b.skidSide ||= 1.2)) * 0.13)) : 0;
  vis.yaw += ((b.v > 1 ? Math.atan2(b.vx, Math.max(4, b.v)) : 0) + drift - vis.yaw) * k;
  bike.pose({ v: moving ? b.v : 0, crank: b.crank, steer: vis.steer * (b.skidding ? -1 : 1), lean: vis.lean, stand: b.sprinting, skid: b.skidding, crash: game.state === 'run' && b.stun > 0 ? 1 - b.stun / STUN : 0, side: b.fallSide,
    rest: game.state === 'won' && b.v < 0.5 ? 'win' : game.state === 'lost' && b.v < 0.5 ? 'fail' : game.state === 'ready' ? 'ready' : null, t: clock }, dt);
  path.place(bike.root, b.s, b.x, 0, -vis.yaw);
  bike.root.visible = game.state !== 'run' || reduced || b.ghost <= 0 || b.stun > 0 || Math.sin(clock * 38) > -0.4;

  // 스키드 연기와 자국
  if (b.skidding && b.v > 1) {
    const back = b.s - 0.47 * Math.cos(vis.yaw);
    const side = b.x - 0.47 * Math.sin(vis.yaw);
    fx.mark(path.point(back, side - 0.035, 0.05), path.point(back, side + 0.035, 0.05));
    const p = path.point(back, side, 0.1);
    fx.spawn(p, [(Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.7, (Math.random() - 0.5) * 1.2], '#f3efe9', { life: 0.75, size: 0.25, grow: 1.3, alpha: 0.42 });
  } else fx.mark(null);
  // 흩날리는 은행잎
  if (Math.random() < dt * 16) {
    const p = path.point(b.s + 8 + Math.random() * 45, (Math.random() - 0.5) * 24, 4 + Math.random() * 4);
    fx.spawn(p, [(Math.random() - 0.5) * 2, -0.9, (Math.random() - 0.5) * 2], Math.random() < 0.5 ? '#ffc21a' : '#f39a1c', { life: 5, size: -0.2, alpha: 1 });
  }

  actors.update(game, clock, dt, screen === 'result' || screen === 'title' ? 11 : 0);
  world.lights.forEach((set, i) => set(game.lights[i].state));
  placeCamera(dt);
  fx.update(dt, screen === 'play' ? b.v : 0, b.sprinting);
  updateAudio({ v: b.v, skidding: b.skidding && screen === 'play', playing: screen === 'play', combo: game.combo, sprinting: b.sprinting, urgent: game.time < 20 });
}

const look = new THREE.Vector3();
function placeCamera(dt) {
  const b = game.bike;
  let wantFov = 50;
  if (screen === 'title' || screen === 'result') {
    // 자전거를 옆에서 보여 준다. 전표가 가리는 쪽 반대편에 놓는다.
    const a = screen === 'title' ? 0.95 + Math.sin(clock * 0.22) * 0.28 : 2.5 + Math.sin(clock * 0.2) * 0.2;
    const r = 3.5;
    camera.position.set(...path.point(b.s - Math.cos(a) * r, b.x + Math.sin(a) * r, 1.25));
    look.set(...path.point(b.s, b.x, 0.86));
    camera.lookAt(look);
    const off = screen === 'title' ? -0.17 : 0.2;
    camera.setViewOffset(innerWidth, innerHeight, innerWidth * off, 0, innerWidth, innerHeight);
  } else {
    if (camera.view) camera.clearViewOffset();
    camX += (b.x * 0.9 - camX) * (1 - Math.exp(-dt * 7));
    wantFov = 62 + Math.min(1, b.v / 21) * 20 + (b.sprinting ? 9 : 0);
    const back = 4.3 - Math.min(1, b.v / 21) * 0.7;
    camera.position.set(...path.point(b.s - back, camX, 2.6 - Math.min(1, b.v / 21) * 0.2 - (b.sprinting ? 0.1 : 0)));
    look.set(...path.point(b.s + 9, camX * 0.85 + b.x * 0.1, 0.95));
    camera.lookAt(look);
    camera.rotateZ(-vis.lean * 0.13);
    if (shake > 0 && !reduced) {
      camera.position.x += (Math.random() - 0.5) * shake * 0.5;
      camera.position.y += (Math.random() - 0.5) * shake * 0.5;
    }
    shake = Math.max(0, shake - dt * 1.6);
  }
  camFov += (wantFov - camFov) * (screen === 'play' ? 1 - Math.exp(-dt * 4) : 1);
  if (Math.abs(camera.fov - camFov) > 0.01) { camera.fov = camFov; camera.updateProjectionMatrix(); }
  world.sky.position.copy(camera.position);
  const c = path.point(b.s + 26, 0, 0);
  sunLight.target.position.set(...c);
  sunLight.position.copy(sunLight.target.position).addScaledVector(world.sun, 95);
}

// 느린 PC에서는 해상도, 그림자 순으로 낮춘다
const tiers = [() => renderer.setPixelRatio(1), () => { renderer.shadowMap.enabled = false; sunLight.castShadow = false; }, () => renderer.setPixelRatio(0.7)];
let slow = 0;
function adapt(ms) {
  if (screen !== 'play' || ms > 500) return;
  slow = Math.max(0, slow + (ms > 24 ? 1 : -0.5));
  if (slow > 60 && tiers.length) { tiers.shift()(); slow = 0; resize(); }
}

let prev = 0;
let acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (bot) return; // 테스트가 직접 tick을 부른다
  adapt(now - prev);
  acc = Math.min(0.1, acc + (now - prev) / 1000);
  prev = now;
  if (screen === 'pause') { acc = 0; updateAudio({}); }
  else while (acc >= DT) { tick(DT); acc -= DT; }
  renderer.render(scene, camera);
}

async function boot() {
  await Promise.all([document.fonts.load('40px "Do Hyeon"', '픽시'), document.fonts.load('15px "Plex KR"', '픽시')]);
  const models = await loadModels([...new Set([...WORLD_MODELS, ...ACTOR_MODELS])], (p) => { $('loadbar').style.width = `${p * 100}%`; });
  world = buildWorld(scene, models, path);
  actors = makeActors(scene, models, path);
  mountBike();
  toGarage();
  // 테스트용 손잡이
  window.fixie = {
    get game() { return game; }, get screen() { return screen; }, renderer, start,
    drive(fn, seed = 7) { bot = fn; seedOverride = seed; }, advance(sec) { for (let i = 0; i < sec / DT; i++) tick(DT); renderer.render(scene, camera); },
  };
  requestAnimationFrame((t) => { prev = t; frame(t); });
}
boot().catch((err) => {
  console.error(err);
  $('loading').textContent = location.protocol === 'file:' ? '파일을 바로 열면 실행되지 않습니다. README의 방법대로 서버로 열어 주세요.' : '불러오지 못했습니다. 새로고침해 주세요.';
});
