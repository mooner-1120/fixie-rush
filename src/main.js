import * as THREE from '../vendor/three.js';
import { createGame, step, jostle, multiplier, gearStats, nextGrade, targetGrade, mateSpeeds, GOALS, LEN, ORDERS, GEARS, TRIAL } from './sim.js';
import { loadModels, loadBike, loadRider, loadCrowd, shadowBlob } from './geo.js';
import { codeIn, enter, packPose, readCourse } from './net.js';
import { makeCrew } from './crew.js';
import { makePath, buildWorld, WORLD_MODELS, loadSkies, moveSun } from './world.js';
import { buildSeoul, makeBeacon, makeMinimap } from './seoul.js';
import { DESTS, makeCity, place as placeRider, ride, SPOTS } from './city.js';
import { makeRouter } from './route.js';
import { makeShift, REACH } from './courier.js';
import { buildMountain, MOUNTAIN_MODELS } from './mountain.js';
import { makeActors, ACTOR_MODELS } from './actors.js';
import { makeBike, PARTS } from './bike.js';
import { makeFx } from './fx.js';
import { initAudio, setMuted, setVolumes, updateAudio, sfx, VOLUMES } from './audio.js';
import { readPad, padNames } from './pad.js';
import { makeLight } from './light.js';
import { makeMirror } from './mirror.js';
import { SNOW, makeFlakes } from './snow.js';
import { SHAFT } from './shaft.js';
import { loadTrees } from './trees.js';
import { load, save, record, recordTrial, ITEMS, unlocked, orderOpen, loadGhost, saveGhost, SKIES, LIGHTS, buy, tuneOf, cash } from './garage.js';
import { emitTrail, emitBurst, smokeColor } from './effects.js';

const $ = (id) => document.getElementById(id);
const DT = 1 / 60;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = load();
const inSeoul = () => store.mode === 'seoul' || store.mode === 'courier';

const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance' });
let sharp = 1.75; // 느린 기기에서는 adapt()가 낮춘다
let still = 0; // 마지막으로 그린 때. 0이면 곧바로 다시 그린다
const PIXELS = 3.7e6; // 4K 화면에서도 2560x1440만큼만 그린다
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.2, 1000);
camera.layers.enable(1); // 1번 층: 길에 비치지 않는 것
scene.add(camera);
let path; // 지금 달리는 길
let models;
let kit; // 자전거 조각
let who; // 지금 라이더의 몸
let city; // 서울 지도. 처음 고를 때 한 번 만든다
let minimap;
const stages = {};
const fx = makeFx(scene, camera);
const flakes = makeFlakes(scene);

const hemi = new THREE.HemisphereLight('#dcebfa', '#d6a683', 2.1);
const sunLight = new THREE.DirectionalLight('#ffe2b8', 2.7);
sunLight.castShadow = true;
sunLight.shadow.mapSize.setScalar(matchMedia('(pointer: coarse)').matches ? 1024 : 2048);
sunLight.shadow.bias = -0.0006;
sunLight.shadow.normalBias = 0.08;
sunLight.shadow.radius = 3.5; // 그림자 가장자리를 부드럽게
Object.assign(sunLight.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 190 });
scene.add(hemi, sunLight, sunLight.target);
const paintLight = makeLight(renderer, scene, matchMedia('(pointer: coarse)').matches);

let world; // 지금 보이는 무대
let actors;
let bike;
let tryOn = {}; // 아직 사지 않은 효과를 차고에서만 켜 본다
const effects = () => ({ ...store, ...tryOn });
let game;
let screen = 'loading';
let clock = 0;
let shake = 0;
let countT = 0;
let endT = 0;
let rec; // 결승선을 넘는 순간 저장한 기록
let camX = 3.4;
let camFov = 62;
let camBack = 4.8;
const gaze = { yaw: 0, tilt: 0, hold: 0 }; // 둘러보는 각도. hold초가 지나면 앞으로 돌아온다
let eyeY = null; // 1인칭 눈높이를 부드럽게 따라간다
let vis = { lean: 0, yaw: 0, steer: 0 };
const keys = new Set();
const seenHints = new Set(Object.keys(store.hints)); // 한 번 본 안내는 다시 띄우지 않는다
let hintLeft = 0;
let bot = null; // 자동 테스트에서만 쓴다
let seedOverride = null;
let freeze = 0; // 충돌 순간 멈칫, 일시정지에서 돌아올 때 숨 고르기

const touching = () => document.body.hasAttribute('data-touch');
function resize() {
  still = 0;
  renderer.setPixelRatio(Math.min(devicePixelRatio, sharp, Math.sqrt(PIXELS / (innerWidth * innerHeight))));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  const z = Math.max(0.78, Math.min(1.7, innerWidth / 1280, innerHeight / 720));
  document.documentElement.style.setProperty('--h', z);
  document.documentElement.style.setProperty('--z', touching() ? Math.max(1, z) : z); // 손가락으로 누르는 화면은 줄이지 않는다
}
addEventListener('resize', resize);
resize();

const fmt = (v) => { const t = Math.round(v * 10) / 10; return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`; };

function show(name) {
  if (touching()) { keys.clear(); steerTo(0); } // 화면이 바뀌면 손가락을 뗀 신호가 오지 않을 수 있다
  screen = name;
  document.body.dataset.screen = name;
}

async function mountBike() {
  const { rider } = store;
  const body = await loadRider(rider).catch(() => who); // 못 받으면 입던 몸 그대로 간다
  if (rider !== store.rider) return; // 기다리는 사이 다른 사람을 골랐다
  who = body;
  if (bike) {
    scene.remove(bike.root);
    bike.root.traverse((o) => { if (!o.isSkinnedMesh) for (const m of [o.material].flat()) m?.map?.dispose(); });
  }
  bike = makeBike(store, kit, who);
  scene.add(bike.root);
}

// 배달은 주문마다 정해진 거리를, 자유 주행은 차고에 들어올 때마다 다음 거리를, 다운힐은 산길을 쓴다
let stroll = Math.floor(Math.random() * 3);
const town = () => (store.mode === 'cruise' ? stroll : ORDERS[store.order].town);
function useStage(seed) {
  const key = store.mode === 'downhill' || store.mode === 'trial' ? 'mountain' : inSeoul() ? 'seoul' : 'city';
  const want = key === 'mountain' ? seed : key === 'seoul' ? key : town();
  if (stages[key]?.seed !== want) {
    const old = stages[key];
    if (old) { scene.remove(old.root); old.dispose(); }
    stages[key] = key === 'mountain' ? buildMountain(scene, models, seed, store.mode === 'trial' ? TRIAL.len : 0) : buildWorld(scene, models, makePath(want), want);
  }
  world = stages[key];
  for (const k in stages) stages[k].root.visible = stages[k] === world;
  path = world.path;
  path.loop = store.mode === 'cruise';
  scene.fog = world.fog;
  camera.far = key === 'seoul' ? 5200 : 1000;
  camera.updateProjectionMatrix();
  if (key !== 'seoul') world.update(0, path.loop);
}

// 산길은 차고에서 본 그 길을 달리고, 처음부터 다시 해도 같은 길이다. 새 산길은 차고에 돌아올 때 만든다.
function newGame(keepRoad) {
  gaze.yaw = gaze.tilt = gaze.hold = 0;
  const seed = store.mode === 'trial' ? TRIAL.seed : seedOverride ?? (store.mode === 'delivery' && ORDERS[store.order].seed || (keepRoad && store.mode === 'downhill' ? stages.mountain.seed : crewCourse?.seed || Math.floor(Math.random() * 1e9)));
  useStage(seed);
  endT = freeze = noticeT = 0;
  game = createGame({ run: store.mode === 'trial' ? TRIAL : null, wet: !!(SKIES[store.sky].rain || SKIES[store.sky].snow), mode: store.mode, order: store.mode === 'delivery' ? store.order : town(), seed, gear: GEARS.find((g) => g.id === store.gear).ratio, env: path.sample, tune: tuneOf(store) });
  document.body.dataset.free = game.free ? (inSeoul() ? 'seoul' : store.mode) : '';
  slowmo = 0;
  shift = null;
  beacon(null);
  $('job').hidden = true;
  if (store.mode === 'courier') dest = null;
  if (inSeoul()) {
    Object.assign(game, { city, traffic: true });
    placeRider(game.bike, city, spotNow());
    game.bike.px += Math.cos(game.bike.h) * LINEUP[mySlot];
    game.bike.pz += Math.sin(game.bike.h) * LINEUP[mySlot];
    path.follow(game.bike, 0);
    world.warm();
    if (dest && keepRoad) reroute(); else dest = null;
  }
  else game.bike.x += LINEUP[mySlot];
  camX = game.bike.x;
  vis = { lean: 0, yaw: 0, steer: 0 };
  fx.reset();
  trail = [];
  ghostRun = game.run || !game.free ? loadGhost(game.run || game.job) : null;
}

// 최고 기록 유령: 내 자전거를 비치게 만들어 지난 기록대로 달리게 한다
let ghost;
let ghostRun = null;
let trail = [];
const ghostMat = new THREE.MeshBasicMaterial({ color: '#2fe3ff', transparent: true, opacity: 0.5, depthWrite: false });
function moveGhost(dt) {
  const b = game.bike;
  if (screen === 'play' && (game.run || !game.free) && game.state === 'run' && b.s >= trail.length * 5) trail.push([+game.elapsed.toFixed(2), +b.x.toFixed(2)]);
  const i = ghostRun && screen === 'play' && game.state === 'run' ? ghostRun.findIndex(([t]) => t > game.elapsed) : -1;
  let s = -99;
  let x = 0;
  let v = 0;
  if (i > 0) {
    const [t0, x0] = ghostRun[i - 1];
    const [t1, x1] = ghostRun[i];
    const k = (game.elapsed - t0) / Math.max(0.01, t1 - t0);
    s = (i - 1 + k) * 5; x = x0 + (x1 - x0) * k; v = 5 / Math.max(0.1, t1 - t0);
  }
  const on = i > 0 && s > b.s - 3 && s < b.s + 70 && Math.hypot(s - b.s, x - b.x) > 1.2;
  if (on && !ghost) {
    ghost = makeBike(store, kit, who);
    ghost.root.traverse((o) => { o.castShadow = false; if (o.isMesh) o.material = ghostMat; });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.68, 28).rotateX(-Math.PI / 2), ghostMat);
    ring.position.y = 0.06;
    ghost.root.add(ring);
    scene.add(ghost.root);
  }
  if (!ghost) return;
  ghost.root.visible = on;
  if (!on) return;
  ghost.crank = (ghost.crank || 0) + (v / (0.34 * game.stats.ratio)) * dt;
  ghost.pose({ v, crank: ghost.crank, steer: 0, lean: 0, stand: false, skid: false, crash: 0, side: 1, rest: null, t: clock }, dt);
  path.place(ghost.root, s, x);
}


// 자유 주행에서 길가를 함께 달리는 자전거들. 부딪히지 않고 점수와도 상관없다.
const MATES = [ // city.js의 RIDERS만큼 있어야 한다
  { model: 'langster', frame: 'red', wheel: 'deep', rim: 'black', tire: 'black', wheelF: 'five', rimF: 'black', tireF: 'black', bar: 'flat', seat: 'black', rider: 'male_c', helmet: 'white', bag: 'black' },
  { model: 'feather', frame: 'mint', wheel: 'spoke', rim: 'silver', tire: 'gum', wheelF: 'spoke', rimF: 'silver', tireF: 'gum', bar: 'horn', seat: 'brown', rider: 'female_e', helmet: 'yellow', bag: 'orange' },
  { model: 't4', frame: 'pink', wheel: 'disc', rim: 'white', tire: 'black', wheelF: 'tri', rimF: 'white', tireF: 'black', bar: 'drop', seat: 'white', rider: 'male_a', helmet: 'blue', bag: 'purple' },
];
let mates;
let calling = false; // 동료들의 몸을 받는 중
function moveMates(dt) {
  const on = store.mode === 'cruise' && screen !== 'title';
  const town = inSeoul() && screen !== 'title' && !!game.riders?.length;
  if ((on || (inSeoul() && screen !== 'title')) && !mates && !calling) {
    calling = true;
    Promise.all(MATES.map((look) => loadRider(look.rider))).then((all) => { mates = MATES.map((look, i) => { const m = { ...makeBike(look, kit, all[i]), x: 6.6, crank: 0 }; scene.add(m.root); return m; }); }).catch(() => { setTimeout(() => { calling = false; }, 5000); });
  }
  if (!mates) return;
  if (town) { // 서울: 자전거길을 달리는 사람들
    mates.forEach((m, i) => {
      const o = game.riders[i];
      m.root.visible = !!o && o.s > game.bike.s - 25;
      if (!m.root.visible) return;
      m.pose({ v: o.v, crank: o.crank, steer: 0, lean: 0, skid: false, crash: 0, side: 1, rest: o.v < 0.4 ? 'ready' : null, t: clock }, dt);
      path.place(m.root, o.s, o.x, 0, -o.turn);
      m.flutter(dt, clock + i * 9);
    });
    mates.run = null;
    return;
  }
  mates.forEach((m) => { m.root.visible = on; });
  if (!on) { mates.run = null; return; }
  if (mates.run !== game) { mates.run = game; mates.time = 0; }
  mates.time += dt;
  mateSpeeds(mates, game.bike, mates.time, dt).forEach((v, i) => {
    const m = mates[i];
    m.crank += (v / (0.34 * 2.8)) * dt;
    m.pose({ v, crank: m.crank, steer: 0, lean: 0, stand: i === 1 && Math.sin(clock * 0.4) > 0.6, skid: false, crash: 0, side: 1, rest: v < 0.5 ? 'ready' : null, t: clock }, dt);
    path.place(m.root, m.s, m.x + Math.sin(clock * 0.5 + i * 2) * 0.12);
    m.flutter(dt, clock + i * 9);
  });
}

// ---------- 친구와 함께 ----------
// 방장이 코스와 출발을 정하고, 자전거 자세를 1초에 15번 주고받는다. 차와 보행자는 저마다 따로다.
// shortcut: 오늘의 배달은 날짜로 길을 만든다. 날짜가 다른 나라의 친구와는 길이 다르다. 그런 친구가 생기면 날짜도 보낸다
const LINEUP = [0, 1, -1, -1.9]; // 출발선에서 겹치지 않게 옆으로 선다
let net = null;
let crew;
let mySlot = 0;
let crewCourse = null; // 친구 방에 있을 때 방장이 고른 코스
let going = false;
let sentAt = 0;
let sentCourse = '';
let followed = 0;
let joining = 0;
const course = () => ({ mode: store.mode, order: store.order, spot: store.spot, sky: store.sky, stroll, seed: store.mode === 'downhill' ? stages.mountain.seed : 0 });
const roadKey = () => `${inSeoul() ? 'seoul' : store.mode}/${world.seed}`;
const hello = () => net?.send({ t: 'hi', name: store.nick, look: Object.fromEntries(Object.keys(PARTS).map((k) => [k, store[k]])) });
const ROOM_NOTES = {
  lost: '연결하지 못했습니다. 인터넷을 확인하고 다시 해 보세요. 회사나 학교 와이파이라면 휴대폰 데이터로 바꿔 보세요.',
  none: '방이 없습니다. 방장에게 새 링크를 받으세요.', full: '방이 가득 찼습니다. 네 명까지 함께할 수 있습니다.', closed: '방장이 방을 닫았습니다.',
};
function crewBox(text) {
  const names = [...crew.all.values()].map((f) => f.name).join(', ');
  $('crewNote').textContent = text ?? (!net ? '' : net.host
    ? names ? `함께 있는 친구: ${names}. 코스를 고르고 출발하면 모두 같이 출발합니다.` : '초대 링크를 친구에게 보내세요. 링크를 열면 바로 들어옵니다.'
    : `함께 있는 친구: ${names}. 방장이 코스를 고르고 출발하면 같이 출발합니다. 먼저 달리고 있어도 됩니다.`);
  $('crewMake').hidden = !!net || !!joining;
  $('crewLink').hidden = !net?.host;
  $('nickBox').hidden = !net;
  $('crewLeave').hidden = !net && !joining;
  for (const id of ['courseBox', 'spotBox', 'skyBox', 'orderBox']) $(id).disabled = !!net && !net.host;
}
function leaveRoom(text = '') {
  joining = 0;
  net?.leave();
  net = crewCourse = null;
  mySlot = followed = 0;
  sentCourse = '';
  crew.clear();
  $('crew').textContent = $('resCrew').textContent = '';
  $('start').disabled = false;
  if (codeIn(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  crewBox(text);
}
async function openRoom(code) {
  leaveRoom();
  const id = joining = Math.random();
  crewBox(code ? '친구 방에 들어가는 중입니다' : '방을 만드는 중입니다');
  let room;
  const fail = (why) => { if (joining === id || (net && net === room)) { if (net && screen === 'play') notice(ROOM_NOTES[why], 3); leaveRoom(ROOM_NOTES[why]); } };
  let isOpen = false;
  const opened = () => { if (!room || !isOpen || joining !== id) return; joining = 0; net = room; $('nick').value = store.nick; hello(); crewBox(); };
  try {
    room = await enter(code, (from, m) => { if (net && net === room) heard(from, m); else if (m.t === 'you') mySlot = m.slot; }, (s) => { if (s === 'open') { isOpen = true; opened(); } else fail(s); });
  } catch { fail('lost'); return; }
  if (joining !== id) room.leave(); else opened();
}
function joinByLink() { const code = codeIn(location.hash); if (code && code !== net?.room) openRoom(code); }
function heard(from, m) {
  if (m.t === 'you') mySlot = Math.max(0, Math.min(3, m.slot | 0));
  else if (m.t === 'hi') {
    const fresh = !crew.all.has(from);
    crew.hi(from, m);
    if (fresh) { const { name } = crew.all.get(from); if (screen === 'play') notice(`${name} 들어옴`, 2); else sfx.click(); }
    crewBox();
  } else if (m.t === 'pose') crew.pose(from, m);
  else if (m.t === 'done') {
    const f = crew.all.get(from);
    if (!f || !Number.isFinite(m.time) || !Number.isFinite(m.score)) return;
    f.done = { time: m.time, score: m.score, won: !!m.won };
    if (screen === 'play') notice(`${f.name} ${f.done.won ? `도착 ${fmt(f.done.time)}` : '배달 실패'}`, 2.5);
    crewResult();
  } else if (m.t === 'bye') { const f = crew.bye(from); if (f && screen === 'play') notice(`${f.name} 나감`, 2); crewBox(); crewResult(); } else if (from === 0 && !net.host && (m.t === 'course' || m.t === 'go')) {
    const c = readCourse(m);
    if (!c) return;
    crewCourse = c;
    if (m.t === 'go' || screen === 'title') follow(c, m.t === 'go');
  }
}
// 방장이 고른 코스로 옮겨 간다. 서울 지도는 먼저 받아 둔다
async function follow(c, go) {
  const id = ++followed;
  const old = store.spot;
  if (c.mode === 'seoul' || c.mode === 'courier') {
    store.spot = c.spot;
    $('start').disabled = true;
    try { if (city) await city.open(...spotNow().at); else await loadCity(); } catch {
      if (id !== followed) return;
      store.spot = old; $('start').disabled = false;
      crewBox('서울 지도를 불러오지 못해 방장을 따라가지 못했습니다.');
      return;
    }
    if (id !== followed) return;
  }
  $('start').disabled = false;
  if (!go && screen !== 'title') return; // 지도를 받는 사이 혼자 출발했다
  ({ stroll } = c);
  Object.assign(store, { mode: c.mode, order: c.order, spot: c.spot, sky: c.sky });
  newGame();
  renderGarage();
  if (go) { going = true; start(); going = false; }
}
function stepCrew(dt, pose) {
  const b = game.bike;
  crew.update(dt, roadKey(), clock);
  if (clock - sentAt < 1 / 15) return;
  sentAt = clock;
  if (screen !== 'title') net.send(packPose(pose, bike.root, b.s, roadKey()));
  else if (net.host && !$('start').disabled) { const now = JSON.stringify(course()); if (now !== sentCourse) { sentCourse = now; net.send({ t: 'course', ...course() }); } }
  const gapTo = (f) => { const d = Math.round(game.city ? Math.hypot(f.last.x - b.px, f.last.z - b.pz) : Math.abs(f.s - b.s)); return `${d}m${game.city ? '' : f.s > b.s ? ' 앞' : ' 뒤'}`; };
  $('crew').textContent = screen !== 'play' ? '' : [...crew.all.values()].filter((f) => f.near).map((f) => `${f.name} ${gapTo(f)}`).join('\n');
}
// 연결이 늦거나 멈춘 친구, 넘어졌거나 서서 기다리는 친구와는 부딪히지 않는다
function meet(f) {
  if (f.age > 0.6 || f.now.crash || f.now.rest) return;
  const [dx, , dz] = game.city ? [Math.sin(game.bike.h), 0, -Math.cos(game.bike.h)] : headOf(game.bike);
  const to = f.pos.clone().sub(bike.root.position);
  if (to.lengthSq() > 9) return;
  const face = new THREE.Vector3(0, 0, f.now.back ? 1 : -1).applyQuaternion(f.to);
  const ahead = face.x * dx + face.z * dz;
  jostle(game, { along: to.x * dx + to.z * dz, side: to.z * dx - to.x * dz, up: to.y, v: f.now.v * (ahead > 0.65 ? 1 : ahead), drift: f.now.skid ? 0 : f.now.v * (face.z * dx - face.x * dz) }); // 미끄러지며 비튼 몸은 옆으로 가는 것이 아니다
}
function crewResult() {
  const race = net && (game.run || !game.free);
  const key = game.run ? (f) => f.done.time : (f) => -f.done.score;
  const all = race ? [...crew.all.values()] : [];
  const done = all.filter((f) => f.done).sort((a, b) => key(a) - key(b)).map((f) => `${f.name}: ${f.done.won ? fmt(f.done.time) : '실패'}${game.run ? '' : `, ${f.done.score.toLocaleString()}점`}`);
  $('resCrew').textContent = [...done, ...all.filter((f) => !f.done).map((f) => `${f.name}: ${f.near ? '아직 달리는 중' : '기록 없음'}`)].join('\n');
}
$('crewMake').onclick = () => { initAudio(); sfx.click(); openRoom(); };
$('crewLeave').onclick = () => { leaveRoom(); newGame(); };
$('crewLink').onclick = async () => {
  const url = `${location.origin}${location.pathname}#room=${net.room}`;
  if (touching() && navigator.share) { navigator.share({ title: '픽시 질주', text: '같이 달리자', url }).catch(() => {}); return; }
  try { await navigator.clipboard.writeText(url); crewBox('초대 링크를 복사했습니다. 친구에게 붙여넣어 보내세요.'); } catch { crewBox(`이 주소를 친구에게 보내세요: ${url}`); }
};
$('nick').onchange = () => { store.nick = $('nick').value.trim().slice(0, 8); save(store); hello(); };
addEventListener('hashchange', () => { if (screen !== 'loading') joinByLink(); });
addEventListener('pagehide', () => { if (net || joining) leaveRoom(); });

// ---------- 차고 ----------
const COURSES = {
  delivery: { name: '배달', title: '배달 전표' },
  courier: { name: '서울 배달', title: '서울 배달 전표', text: '실제 서울에서 주문을 골라 가게에서 받고 손님에게 건넵니다. 어느 골목으로 갈지는 마음대로입니다. 빨리 갈수록, 덜 넘어질수록 많이 벌고, 번 돈으로 효과를 삽니다.' },
  cruise: { name: '자유 주행', title: '오늘은 쉬는 날', text: '점수도 시간도 없습니다. 다른 자전거들과 함께 원하는 만큼 달리세요. 달리다 보면 해가 집니다.' },
  seoul: { name: '서울', title: '서울 한 바퀴', text: '실제 지도로 만든 서울입니다. 홍대에서 잠실까지, 한강 다리도 건널 수 있습니다. 핸들을 꺾는 대로 어느 길로든 갈 수 있습니다. 점수도 시간도 없습니다.' },
  downhill: { name: '산길 다운힐', title: '산으로 가는 날', text: '단풍 든 굽잇길을 끝없이 내려갑니다. 점수도 시간도 없습니다. 빠르게 들어간 커브는 스키드로 도세요.' },
  trial: { name: '다운힐 타임어택', title: '산길 시간 재기', text: '늘 같은 산길 2.4km를 얼마나 빨리 내려가는지 잽니다. 차는 없습니다. 난간에 부딪히면 크게 느려집니다. 최고 기록을 세우면 그때의 내가 유령으로 함께 달립니다.' },
};
function renderGarage() {
  $('courses').replaceChildren(...Object.entries(COURSES).map(([id, c]) => {
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'mode', value: id, checked: store.mode === id });
    input.onchange = async () => {
      store.mode = id; save(store); initAudio(); sfx.click();
      if (inSeoul() && !city) { $('slipText').hidden = false; $('slipText').textContent = '서울 지도를 펴는 중입니다'; $('start').disabled = true; try { await loadCity(); } catch { store.mode = 'delivery'; save(store); renderGarage(); $('slipNote').textContent = '서울 지도를 불러오지 못했습니다. 다시 골라 주세요.'; } $('start').disabled = false; }
      if (store.mode !== id && !(store.mode === 'delivery' && (id === 'seoul' || id === 'courier'))) return; // 기다리는 사이 다른 코스를 골랐다
      newGame(); showCourse();
    };
    label.append(input, Object.assign(document.createElement('span'), { textContent: c.name }));
    return label;
  }));
  showCourse();
  for (const fs of document.querySelectorAll('fieldset[data-kind]')) {
    const { kind } = fs.dataset;
    const box = fs.querySelector('.opts');
    box.replaceChildren(...Object.entries(ITEMS[kind]).map(([id, item]) => {
      const ok = unlocked(store, kind, id);
      const label = document.createElement('label');
      const input = Object.assign(document.createElement('input'), { type: 'radio', name: kind, value: id, checked: (tryOn[kind] ?? store[kind]) === id });
      const span = document.createElement('span');
      if (item.color || item.img) { // 색과 얼굴은 그림만 보여 주고 이름은 읽어 주기용으로 단다
        span.className = item.img ? 'face' : 'dot';
        span.style.background = item.img ? `center / cover url(${item.img})` : item.color;
        input.ariaLabel = label.title = item.name;
      } else span.append(ok ? item.name : `${item.name}, ${cash(item.price)}`);
      if (!ok) span.classList.add('locked');
      input.onchange = () => {
        if (!ok) tryOn[kind] = id; else delete tryOn[kind];
        if (ok) { store[kind] = id; save(store); }
        shopNote(ok ? Object.keys(tryOn)[0] : kind);
        initAudio(); sfx.click(); gearNote();
        if (Object.hasOwn(PARTS, kind)) mountBike();
        if (kind === 'burst') previewT = 0;
      };
      label.append(input, span);
      return label;
    }));
  }
  gearNote();
  shopNote(Object.keys(tryOn)[0]);
}
// 고른 부품의 성능과 아직 없는 효과면 값
let wanted = null; // 사려는 효과의 종류
function shopNote(kind) {
  const tune = tuneOf(store);
  const diff = Object.entries({ accel: '가속', vmax: '최고속', turn: '코너링' }).map(([k, name]) => { const p = Math.round((tune[k] - 1) * 100); return `${name} ${p > 0 ? '+' : ''}${p}%`; });
  $('rideNote').textContent = diff.join(', ');
  const r = kind && ITEMS[kind][tryOn[kind]];
  wanted = r ? kind : null;
  $('tryNote').textContent = r ? `${r.name} 미리보기` : '';
  $('buy').hidden = !wanted;
  if (wanted) {
    $('buy').disabled = store.money < r.price;
    $('buy').textContent = store.money < r.price ? `${cash(r.price)}, ${cash(r.price - store.money)} 더 필요합니다` : `${cash(r.price)}에 사기`;
  }
}
$('same').onclick = () => { for (const k of ['wheel', 'rim', 'tire']) store[`${k}F`] = store[k]; save(store); initAudio(); sfx.click(); renderGarage(); mountBike(); };
$('buy').onclick = () => {
  const kind = wanted;
  if (!kind || !buy(store, kind, tryOn[kind])) return;
  delete tryOn[kind];
  initAudio(); sfx.cash();
  renderGarage();
  document.querySelector(`input[name=${kind}]:checked`)?.focus();
};
async function loadCity() {
  const get = async (name) => { const res = await fetch(`assets/seoul/${name}.json`); if (!res.ok) throw new Error(`map ${res.status}`); return res.json(); };
  const next = makeCity(await get('index'), (i, j) => get(`${i}_${j}`));
  const draw = makeMinimap($('map'), next);
  stages.seoul = buildSeoul(scene, next);
  stages.seoul.root.visible = false;
  await next.open(...spotNow().at);
  city = next;
  minimap = draw;
}
// 길 안내: 도시 전체의 도로망은 목적지를 처음 고를 때 받는다
let router;
let dest = null; // { name, at, route }
let navT = 0;
const getMap = async (name) => { const res = await fetch(`assets/seoul/${name}.json`); if (!res.ok) throw new Error(`${name} ${res.status}`); return res.json(); };
const getRouter = async () => (router ||= makeRouter(await getMap('route')));
async function setDest(o) {
  dest = null;
  if (!o) return;
  const mine = game;
  try { await getRouter(); } catch { notice('길 안내를 불러오지 못했습니다. 다시 골라 주세요', 3); return; }
  if (mine !== game || !game.city) return;
  dest = { ...o };
  reroute();
}
function reroute() {
  const b = game.bike;
  dest.route = router(b.px, b.pz, b.h, ...dest.at);
  if (!dest.route) { notice(`${dest.name}까지 이어진 길이 없습니다`, 3); dest = null; }
}
function guideTo(b) {
  $('nav').hidden = !dest;
  if (!dest || clock < navT) return;
  navT = clock + 0.2;
  let t = dest.route.track(b.px, b.pz);
  if (!shift && t.left < 30 && t.off < 45) {
    notice(`${dest.name} 도착. ${keyName('G')}로 다음 목적지를 고르세요`, 5);
    sfx.win();
    dest = null;
    $('nav').hidden = true;
    return;
  }
  if (t.off > 45 && b.v > 1 && clock > (dest.again || 0)) { // 길을 벗어나면 그 자리에서 다시 찾는다
    reroute();
    if (!dest) return;
    dest.again = clock + 4;
    t = dest.route.track(b.px, b.pz);
  }
  const { turn, left } = t;
  if (shift?.job && Math.hypot(dest.at[0] - b.px, dest.at[1] - b.pz) < 60) { $('navTurn').textContent = '빛기둥에서 멈추기'; $('navLeft').textContent = dest.name; return; }
  $('navTurn').textContent = turn && turn.dist < 400 ? `${turn.dist < 25 ? '여기서' : `${Math.round(turn.dist / 10) * 10}m 앞`} ${{ left: '← 좌회전', right: '→ 우회전', back: '↓ 유턴' }[turn.dir]}` : '';
  $('navLeft').textContent = `${dest.name}까지 ${left > 950 ? `${(left / 1000).toFixed(1)}km` : `${Math.round(left / 10) * 10}m`}`;
}

// ---------- 서울 배달 ----------
let shift = null; // 이번에 나와서 받은 주문과 번 돈
let stops;
let askAt = 0; // 주문을 고르라고 물을 때
let offers = [];
const beacon = makeBeacon(scene, REACH);
async function openShift() {
  const mine = game;
  try { [stops] = await Promise.all([stops || getMap('stops'), getRouter()]); } catch { if (mine === game) { notice('주문을 불러오지 못했습니다. 차고에서 다시 출발해 주세요', 6); countT = Math.min(countT, 2.4); shift = makeShift([], router); } return; }
  if (mine !== game) return;
  shift = makeShift(stops, router);
  askAt = clock;
}
function pickJob() {
  if (screen !== 'play' || !shift) return;
  const { job } = shift;
  if (!job) offers = stops ? shift.offers(game.bike) : [];
  $('jobsTitle').textContent = job ? '배달 중' : '주문 고르기';
  $('jobsNote').textContent = job ? `${job.shop}의 ${job.food}. ${job.road}까지 ${(job.len / 1000).toFixed(1)}km` : offers.length ? `${shift.done ? `오늘 ${shift.done}건, ${cash(shift.earned)}. ` : ''}빨리 건네면 팁이 붙습니다.` : '이 근처에는 주문이 없습니다. 조금 달린 뒤 다시 열어 보세요.';
  const button = (title, text, go, i = 0) => { const el = Object.assign(document.createElement('button'), { type: 'button', name: `offer${i}`, onclick: go }); el.append(Object.assign(document.createElement('b'), { textContent: title }), Object.assign(document.createElement('span'), { textContent: text })); return el; };
  $('offers').replaceChildren(...(job ? [button('주문 취소', '다른 주문을 고를 수 있습니다', () => { shift.drop(); aim(); askAt = clock + 0.5; resume(); })]
    : offers.map((o, i) => button(`${cash(o.pay)}부터 ${cash(o.pay + o.tip)}`, `${o.shop}, ${o.food}. ${Math.round(o.come / 10) * 10}m 앞에서 받아 ${o.road}까지 ${(o.len / 1000).toFixed(1)}km`, () => { shift.accept(o); aim(); resume(); sfx.click(); notice(`${o.shop}에서 ${o.food} 받기`, 2.5); }, i))));
  $('closeJobs').firstChild.textContent = job ? '계속 달리기 ' : '그냥 달리기 ';
  show('jobs');
  ($('offers').firstChild || $('closeJobs')).focus();
}
// 받을 곳이나 건넬 곳으로 길 안내를 맞춘다
function aim() {
  const goal = shift.goal;
  dest = goal ? { ...goal } : null;
  if (dest) reroute();
  navT = 0;
}
function stepShift(dt) {
  const b = game.bike;
  const e = game.state === 'run' && shift.step(b, dt);
  if (e) {
    rumble(0.2, 0.6, 180);
    const [x, y, z] = path.point(b.s, b.x, 1);
    for (let i = 0; i < (e.type === 'deliver' ? 40 : 14); i++) fx.spawn([x, y, z], [(Math.random() - 0.5) * 5, 2 + Math.random() * 4, (Math.random() - 0.5) * 5], ['#ffc21a', '#ffffff', '#41d6b5'][i % 3], { life: 1.6, size: -0.2, g: 5, alpha: 1 });
    if (e.type === 'pickup') { sfx.pickup(); notice(`${e.job.road}로 배달`, 2.5); }
    else {
      store.money += e.pay; store.trips++; save(store);
      sfx.cash(); notice(`배달 완료, ${cash(e.pay)} 받음${e.tip ? ` (팁 ${cash(e.tip)})` : ''}`, 3.5);
      askAt = clock + 2.2;
    }
    aim();
  }
  const { job, goal } = shift;
  beacon(goal?.at, goal ? city.level(...goal.at) : 0, job?.carrying ? '#35f0c0' : '#ffc21a', reduced ? 0 : clock);
  $('job').hidden = !job;
  if (job) {
    $('jobTime').textContent = job.carrying ? (job.left > 0 ? fmt(job.left).slice(0, -2) : '늦음') : '';
    $('jobText').textContent = job.carrying ? `음식 ${job.intact}%, 지금 ${cash(shift.worth())}` : `${job.shop}, ${job.food}`;
    $('job').className = job.carrying && job.left < job.limit * 0.25 ? 'late' : '';
  }
  if (askAt && clock >= askAt && !job) { askAt = 0; pickJob(); }
}
function showDests() {
  const on = store.mode === 'seoul';
  $('destBox').hidden = !on;
  if (!on) return;
  const button = (text, go, o = {}) => Object.assign(document.createElement('button'), { type: 'button', name: 'dest', textContent: text, ...o, onclick: go });
  const near = (o) => Math.hypot(o.at[0] - game.bike.px, o.at[1] - game.bike.pz) < 120;
  $('dests').replaceChildren(...DESTS.map((o) => { const el = button(o.name, () => { setDest(o); resume(); }, { disabled: near(o) }); el.ariaPressed = String(dest?.id === o.id); return el; }), ...(dest ? [button('안내 끄기', () => { setDest(null); resume(); })] : []));
}
function pickDest() { if (store.mode === 'courier') { pickJob(); return; } pause(); if (screen === 'pause') $('dests').querySelector('button:not(:disabled)').focus(); }
let wantSpot;
const spotNow = () => SPOTS.find((o) => o.id === store.spot);
function showCourse() {
  $('spotBox').hidden = $('destKey').hidden = !inSeoul();
  $('destKey').lastChild.textContent = $('tDest').textContent = store.mode === 'courier' ? '주문' : '목적지';
  $('skyBox').hidden = store.mode === 'delivery';
  $('skies').replaceChildren(...Object.entries(SKIES).map(([id, o]) => {
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'sky', value: id, checked: store.sky === id });
    input.onchange = () => { store.sky = id; save(store); initAudio(); sfx.click(); };
    label.append(input, Object.assign(document.createElement('span'), { textContent: o.name }));
    return label;
  }));
  $('spots').replaceChildren(...SPOTS.map((o) => {
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'spot', value: o.id, checked: store.spot === o.id });
    input.onchange = async () => {
      initAudio(); sfx.click();
      wantSpot = o.id;
      $('start').disabled = true;
      let ok = true;
      try { await city.open(...o.at); } catch { ok = false; }
      if (wantSpot !== o.id) return; // 기다리는 사이 다른 출발지를 골랐다
      $('start').disabled = false;
      if (ok) { store.spot = o.id; save(store); if (inSeoul() && screen === 'title') newGame(); return; }
      showCourse();
      $('slipText').textContent = '그 동네 지도를 불러오지 못했습니다. 다시 골라 주세요.';
    };
    label.append(input, Object.assign(document.createElement('span'), { textContent: o.name }));
    return label;
  }));
  const { text, title } = COURSES[store.mode];
  $('slipTitle').textContent = title;
  $('slipNo').textContent = `지갑 ${cash(store.money)}`;
  $('sprintKey').textContent = text ? '댄싱' : '댄싱, 체력 소모';
  gearNote();
  $('orders').replaceChildren(...ORDERS.map((o, i) => {
    const ok = orderOpen(store, i);
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'order', checked: store.order === i, disabled: !ok });
    input.onchange = () => { store.order = i; save(store); initAudio(); sfx.click(); newGame(); showCourse(); $('orders').children[i].firstChild.focus(); };
    label.append(input, Object.assign(document.createElement('span'), { textContent: ok ? o.name : orderOpen(store, i - 1) ? `${o.name}, ${ORDERS[i - 1].name} 완료하면 열림` : o.name }));
    return label;
  }));
  const job = ORDERS[store.order];
  const rec = store.orders[job.id];
  $('slipItem').textContent = job.item;
  $('slipNote').textContent = job.day && store.streak.n > 1 ? `${job.note}. ${store.streak.n}일 연속 배달 중` : job.note;
  $('slipLimit').textContent = `1.8km, ${fmt(job.time).replace('.0', '')} 안에`;
  $('slipBest').textContent = rec ? `${fmt(rec.time)}, ${rec.score.toLocaleString()}점${rec.grade ? `, ${rec.grade}등급` : ''}` : '아직 없음';
  $('slipStamps').replaceChildren(...GOALS.map((k) => Object.assign(document.createElement('span'), { textContent: k.id === 'combo' ? `${k.name} ${job.combo}` : k.name, className: store.stamps[`${job.id}-${k.id}`] ? 'got' : '' })));
  $('stampRow').hidden = !!text || !!job.day;
  $('orderBox').hidden = $('slipRows').hidden = !!text;
  $('slipText').hidden = !text;
  $('slipText').textContent = store.mode === 'trial' ? `최고 기록 ${store.trial ? fmt(store.trial.time) : '없음'}. ${text}` : text || '';
}
for (const t of document.querySelectorAll('input[name=tab]')) t.onchange = () => { document.body.dataset.tab = t.value; spin = 0; };
// 차고에서 끌어서 자전거를 돌려 본다
// 차고와 일시정지 화면에 같은 단추를 둔다
let tooSlow = false; // 느린 기기에서 그림자와 빗길 반사를 저절로 껐다
function applyLights() {
  sunLight.castShadow = store.lights.shadow && !tooSlow;
  shadowBlob.visible = store.lights.shadow;
  for (const el of document.querySelectorAll('[data-light]')) el.ariaPressed = String(store.lights[el.dataset.light]);
}
for (const box of document.querySelectorAll('.lights')) box.append(...Object.entries(LIGHTS).map(([id, name]) => {
  const el = Object.assign(document.createElement('button'), { type: 'button', name: 'light', textContent: name });
  el.dataset.light = id;
  el.onclick = () => { store.lights[id] = !store.lights[id]; if (id === 'shadow' || id === 'mirror') tooSlow = false; save(store); applyLights(); initAudio(); sfx.click(); };
  return el;
}));
applyLights();
setVolumes(store.vol);
for (const box of document.querySelectorAll('.sounds')) box.append(...Object.entries(VOLUMES).map(([id, name]) => {
  const label = Object.assign(document.createElement('label'), { textContent: name });
  const input = Object.assign(document.createElement('input'), { type: 'range', name: `vol-${id}`, min: 0, max: 100, step: 5, value: store.vol[id] });
  input.dataset.vol = id;
  input.oninput = () => {
    store.vol[id] = +input.value;
    setVolumes(store.vol);
    for (const el of document.querySelectorAll(`[data-vol=${id}]`)) { el.value = input.value; el.nextSibling.textContent = input.value; }
  };
  input.onchange = () => { save(store); initAudio(); sfx.click(); }; // 놓을 때 바뀐 크기로 들려준다
  label.append(input, Object.assign(document.createElement('output'), { textContent: store.vol[id] }));
  return label;
}));
let spin = 0;
let dragX = null;
addEventListener('pointerdown', (e) => { if (screen === 'title' && !e.target.closest('.slip, button')) dragX = e.clientX; });
addEventListener('pointermove', (e) => { if (dragX !== null) { spin -= (e.clientX - dragX) * 0.008; dragX = e.clientX; } });
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { dragX = null; });
function gearNote() {
  const s = gearStats(GEARS.find((g) => g.id === store.gear).ratio);
  s.vmax *= tuneOf(store).vmax;
  const base = gearStats(GEARS[1].ratio);
  const pct = (v) => `${Math.round(v * 100)}`;
  $('gearNote').textContent = store.mode === 'downhill' || store.mode === 'trial' ? '내리막에서는 어떤 기어든 평지보다 빨라집니다' : `최고 ${Math.round(s.vmax * 3.6)}km/h${s.ratio === base.ratio ? '' : `, 48×17 대비 가속 ${pct(s.accel / base.accel)}%, 제동 ${pct(s.skid / base.skid)}%`}`;
}
function toGarage() {
  if (crewCourse) { renderGarage(); show('title'); follow(crewCourse); return; } // 친구 방에서는 방장이 고른 길로 돌아간다
  stroll = (stroll + 1) % 3;
  newGame();
  renderGarage();
  show('title');
}

// ---------- 진행 ----------
function start() {
  if ($('start').disabled) return; // 지도를 아직 받고 있다
  const missed = screen === 'play' && rec?.order ? [rec.order.name] : [];
  if (net) {
    for (const f of crew.all.values()) if (net.host || going) f.done = null;
    hello();
    if (net.host) { net.send({ t: 'course', ...course() }); net.send({ t: 'go', ...course() }); }
  }
  rec = null;
  clearTimeout(countTimer);
  km = 0;
  if (Object.keys(tryOn).length) { tryOn = {}; shopNote(); }
  if (document.activeElement) document.activeElement.blur();
  initAudio();
  if (touching() && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); // 아이폰에는 없다
  newGame(true);
  countT = 2.4;
  if (store.mode === 'courier') openShift();
  $('score').textContent = '0';
  $('pops').replaceChildren();
  $('hint').className = $('notice').className = $('slide').className = '';
  lastCount = '';
  $('count').className = '';
  show('play');
  if (missed.length) notice(`새로 열림: ${missed.join(', ')}`, 3);
}
// 새 주문이 막 열렸으면 결과 화면의 큰 단추는 그 주문으로 이어진다
function startNext() {
  if (screen === 'result' && clock - resultAt < 0.9) return; // 달리며 누르던 단추로 결과를 넘기지 않게 한다
  if (screen === 'result' && rec?.order) { store.order = ORDERS.indexOf(rec.order); save(store); }
  start();
}
function pause() { if (screen === 'play' && game.state !== 'won' && game.state !== 'lost') { showDests(); $('shiftNote').hidden = !shift; if (shift) $('shiftNote').textContent = `오늘 ${shift.done}건, ${cash(shift.earned)}. 지갑 ${cash(store.money)}`; show('pause'); $('resume').focus(); } }
function resume() { initAudio(); document.activeElement?.blur(); freeze = 0.8; notice('다시 달립니다', 0.8); show('play'); }

function listRows(rows) {
  $('resList').replaceChildren(...rows.map(([a, b]) => {
    const d = document.createElement('div');
    d.append(Object.assign(document.createElement('dt'), { textContent: a }), Object.assign(document.createElement('dd'), { textContent: b }));
    return d;
  }));
}
function trialScreen() {
  const { old, newTime } = rec;
  $('resTitle').textContent = '완주';
  document.querySelector('.receipt').classList.remove('fail');
  for (const id of ['resNo', 'resReason', 'nextGrade', 'stamp']) $(id).textContent = '';
  $('resTime').textContent = fmt(game.elapsed);
  $('resScore').textContent = fmt(store.trial.time);
  listRows([...game.splits.map((at, i) => [i < game.splits.length - 1 ? `${i + 1}구간` : '도착', `${fmt(at)}${old ? `, ${gap(at - old.splits[i])}` : ''}`]), ['최고 속도', `${Math.round(game.topSpeed * 3.6)}km/h`], ['난간 충돌', `${game.rails}번`]]);
  $('resUnlock').textContent = !newTime ? '' : old ? '최고 기록을 새로 세웠습니다.' : '첫 기록입니다. 다음 판부터 유령과 겨룹니다.';
  $('again').firstChild.textContent = '다시 달리기 ';
  resultAt = clock;
  show('result');
}
const gap = (d) => `${Math.abs(d).toFixed(1)}초 ${d > 0 ? '늦음' : '빠름'}`;
function finishScreen() {
  const won = game.state === 'won';
  net?.send({ t: 'done', time: game.elapsed, score: game.score, won });
  crewResult();
  $('resScoreLabel').textContent = game.run ? '최고 기록' : '점수';
  if (game.run) { trialScreen(); return; }
  $('resTitle').textContent = won ? '배달 완료' : '배달 실패';
  document.querySelector('.receipt').classList.toggle('fail', !won);
  $('resNo').textContent = won ? '' : `${Math.floor((game.bike.s / LEN) * 100)}% 지점`;
  $('resReason').textContent = won ? '' : `${game.reason}. ${Math.max(1, Math.round(LEN - game.bike.s)).toLocaleString()}m 남았습니다.`;
  $('resTime').textContent = fmt(game.elapsed);
  $('resScore').textContent = game.score.toLocaleString();
  const rows = [['근접 통과', `${game.near}번`], ['최대 콤보', `${game.maxCombo}`], ['스키드 회피', game.slides ? `${game.slides}번` : `0번. 차 앞에서 ${names ? '스틱과' : '방향키와'} ${keyName('Space')}`], ['최고 속도', `${Math.round(game.topSpeed * 3.6)}km/h`], ['충돌', `${game.crashes}번${game.hits > game.crashes ? `, 긁힘 ${game.hits - game.crashes}번` : ''}`]];
  if (won) rows.push(['남은 시간 보너스', `+${game.bonus.time.toLocaleString()}`], ['남은 체력 보너스', `+${game.bonus.hp.toLocaleString()}`]);
  if (rec.money) rows.push(['배달비', cash(rec.money)]);
  if (rec.newTime || rec.newScore) rows.push(['새 기록', [rec.newTime && '시간', rec.newScore && '점수'].filter(Boolean).join(', ')]);
  listRows(rows);
  $('resUnlock').textContent = [rec.stamps?.length && `도장을 받았습니다: ${rec.stamps.map((k) => (k.id === 'combo' ? `${k.name} ${game.job.combo}` : k.name)).join(', ')}.`, rec.order && `${rec.order.name} 주문이 열렸습니다.`].filter(Boolean).join(' ');
  $('again').firstChild.textContent = rec.order ? `다음 주문: ${rec.order.name} ` : '다시 배달하기 ';
  $('nextGrade').textContent = won ? nextGrade(game) : '';
  $('stamp').textContent = won ? game.grade : '';
  resultAt = clock;
  show('result');
  if (won) setTimeout(() => screen === 'result' && sfx.stamp(), 900);
}

// ---------- 입력 ----------
const GAME_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ', 'KeyF', 'KeyX', 'KeyC', 'Space', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
addEventListener('keydown', (e) => {
  if (e.target.id === 'nick') return;
  if (names) showKeys(null);
  if (e.code === 'KeyM' && !e.repeat) toggleMute();
  if (e.code === 'KeyV' && !e.repeat && screen === 'play') toggleView();
  if ((screen === 'pause' || screen === 'jobs') && !(e.target instanceof HTMLInputElement) && GAME_KEYS.includes(e.code)) keys.add(e.code); // 누른 채로 돌아오면 이어서 달린다
  if (screen === 'play') {
    if (GAME_KEYS.includes(e.code)) { e.preventDefault(); keys.add(e.code); }
    if (e.repeat) return;
    if (e.code === 'Escape' || e.code === 'KeyP') pause();
    if (e.code === 'KeyR') start();
    if (e.code === 'KeyG' && game.city) pickDest();
  } else if (e.repeat) { /* 누르고 있던 키로 화면이 넘어가지 않게 한다 */ }
  else if (screen === 'pause') {
    if (e.code === 'Escape' || e.code === 'KeyP') resume();
    if (e.code === 'KeyR') start();
  } else if (screen === 'jobs') { if (e.code === 'Escape' || e.code === 'KeyG') { resume(); } }
  else if (e.code === 'Enter' && (screen === 'title' || screen === 'result') && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault();
    startNext();
  } else if (e.code === 'KeyR' && screen === 'result') start();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { if (bot) return; keys.clear(); pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && !bot) pause(); });
$('start').onclick = start;
$('again').onclick = startNext;
$('retry').onclick = start;
$('resume').onclick = resume;
$('quit').onclick = toGarage;
$('closeJobs').onclick = resume;
$('toGarage').onclick = toGarage;

function toggleView() { store.first = !store.first; save(store); notice(store.first ? '1인칭' : '3인칭', 1); }
// 달리면서 둘러보기: 마우스로 끌기, 핸들과 단추가 아닌 화면 밀기, 오른쪽 스틱
function gazeBy(yaw, tilt) {
  const far = store.first ? 2 : Math.PI; // 1인칭에서는 고개가 돌아가는 만큼만
  gaze.yaw = Math.max(-far, Math.min(far, gaze.yaw + yaw));
  gaze.tilt = Math.max(-0.6, Math.min(0.8, gaze.tilt + tilt));
  gaze.hold = 2.5;
  seenHints.add('look');
}
let gazeFrom = null; // 끄는 중인 손가락이나 마우스
addEventListener('pointerdown', (e) => { if (screen === 'play' && !gazeFrom && !e.target.closest('button, #steer')) gazeFrom = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
addEventListener('pointermove', (e) => {
  if (e.pointerId !== gazeFrom?.id || screen !== 'play') return;
  gazeBy((gazeFrom.x - e.clientX) * 0.006, (e.clientY - gazeFrom.y) * 0.004);
  Object.assign(gazeFrom, { x: e.clientX, y: e.clientY });
});
for (const k of ['pointerup', 'pointercancel']) addEventListener(k, (e) => { if (e.pointerId === gazeFrom?.id) gazeFrom = null; });
function toggleMute() { store.muted = !store.muted; save(store); showMute(); }
function showMute() {
  setMuted(store.muted);
  $('mute').textContent = `소리 ${store.muted ? '켜기' : '끄기'}${touching() ? '' : ` (${names?.mute || 'M'})`}`;
  $('mute').ariaLabel = store.muted ? '소리 켜기' : '소리 끄기';
}
$('mute').onclick = () => { toggleMute(); $('mute').blur(); };

// ---------- 게임패드 ----------
let pad = null; // 이번 프레임의 패드 상태
let padRaw = null;
let padDown = {}; // 지난 프레임에 눌려 있던 단추
let names = null; // 패드로 하는 중이면 화면 안내에 쓸 단추 이름
const KEY_NAMES = { W: 'pedal', S: 'resist', Space: 'skid', E: 'long', Q: 'hop', V: 'view', '마우스 끌기': 'look', Shift: 'sprint', Enter: 'ok', Esc: 'menu', G: 'dest', F: 'wheelie', X: 'back', C: 'hands' };
const keyName = (key) => (!names ? key : key === 'A D' || key === 'A' ? names.steer || '왼쪽 스틱' : names[KEY_NAMES[key]] || '');
const hintText = (text) => (touching() ? text.replace('W와 함께 눌러', '눌러').replace('Esc를', '일시정지를').replace('방향키와', '핸들과') : names ? text.replace('W와', `${names.pedal}와`).replace('Esc를', `${names.menu} 단추를`).replace('방향키와', '스틱과') : text);
for (const k of document.querySelectorAll('kbd')) k.dataset.key = k.textContent;
const TOUCH = { look: '오른쪽 화면 밀기', wheelie: '윌리', back: '백 라이딩', hands: '노핸드', resist: '버티기', skid: '스키드', long: '롱 스키드', hop: '바니홉', sprint: '댄싱', view: '시점', dest: '목적지 단추', steer: '왼쪽 화면 밀기' };
function showKeys(to) {
  names = to;
  document.body.toggleAttribute('data-pad', !!to && to !== TOUCH);
  if (touching() !== (to === TOUCH)) { document.body.toggleAttribute('data-touch', to === TOUCH); keys.clear(); resize(); }
  for (const k of document.querySelectorAll('kbd[data-key]')) k.textContent = keyName(k.dataset.key);
  $('hint').dataset.id = '';
  // 브라우저는 패드 단추만으로는 소리를 열어 주지 않는다
  $('padNote').hidden = !to || to === TOUCH || navigator.userActivation?.hasBeenActive !== false;
  showMute();
}
showMute();
for (const k of ['pointerdown', 'keydown']) addEventListener(k, () => { if (names) { initAudio(); $('padNote').hidden = true; } });
addEventListener('gamepaddisconnected', () => { if (!document.body.hasAttribute('data-pad')) return; pad = null; showKeys(null); pause(); });

// 위아래는 묶음 사이, 왼쪽 오른쪽은 묶음 안에서 옮기며 고른다
function moveFocus(dy, dx) {
  const all = [...$(screen).querySelectorAll('input, button')].filter((el) => !el.matches(':disabled') && el.offsetParent);
  const groups = Object.values(Object.groupBy(all, (el) => el.name || el.id));
  let at = groups.findIndex((g) => g.includes(document.activeElement));
  let el;
  if (at < 0) el = groups[0].find((o) => o.checked) || groups[0][0];
  else if (dy) {
    const g = groups[(at + dy + groups.length) % groups.length];
    el = g.find((o) => o.checked) || g[0];
  } else {
    const g = groups[at];
    el = g[(g.indexOf(document.activeElement) + dx + g.length) % g.length];
    if (el.type === 'radio' && !el.checked) el.click();
    if (el.type === 'range') { el.value = +el.value + dx * 10; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); }
  }
  if (el.isConnected) el.focus(); // 주문을 고르면 목록이 새로 그려지고 초점은 거기서 옮긴다
}
let rumbleTill = 0;
function rumble(strong, weak, ms) {
  rumbleTill = clock + ms / 1000;
  if (touching() && !reduced) navigator.vibrate?.(Math.min(ms, 120));
  else if (names && !reduced) padRaw?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
}
// 이어지는 떨림: 미끄러지는 뒷바퀴, 보도블록, 눈길, 거친 숨. 부딪힘 같은 한 번의 진동은 덮지 않는다
let buzzAt = 0;
function buzz(surface) {
  const b = game.bike;
  if (!names || touching() || reduced || clock < buzzAt || clock < rumbleTill || b.hopY > 0 || b.stun > 0) return;
  buzzAt = clock + 0.1;
  const k = Math.min(1, b.v / 18);
  const [strong, weak] = b.skidding && b.v > 1 ? (b.long ? [0.04, 0.12 + k * 0.12] : [0.1 + k * 0.25, 0.2 + k * 0.3]) : b.v < 1 ? [0, 0] : surface === 'block' ? [0, 0.1 + k * 0.2] : surface === 'snow' ? [0.03, 0.06 + k * 0.08] : [0, 0];
  if (strong || weak) padRaw?.vibrationActuator?.playEffect?.('dual-rumble', { duration: 130, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {});
}
function pollPad(dt) {
  let list = [];
  try { list = [...navigator.getGamepads()].filter(Boolean); } catch { /* 틀 안에서 패드가 막힌 페이지 */ }
  const reads = list.map((p) => [p, readPad(p)]);
  const busy = reads.find(([, r]) => r.drive.steer || r.look || r.tilt || Object.values(r.drive).some(Boolean) || Object.values(r.down).some(Boolean));
  const [raw, now] = busy || reads[0] || [];
  pad = now || null;
  padRaw = raw || null;
  const hit = {};
  for (const k in now?.down) hit[k] = now.down[k] && !padDown[k];
  padDown = now?.down || {};
  if (!now) return;
  if (busy && !document.body.hasAttribute('data-pad')) showKeys(padNames(raw.id));
  if (hit.mute) toggleMute();
  if (screen === 'play') { if (now.look || now.tilt) gazeBy(-now.look * dt * 2.8, now.tilt * dt * 1.6); if (hit.menu) pause(); if (hit.view) toggleView(); if (hit.dest && game.city) pickDest(); return; }
  if (screen === 'loading') return;
  if (screen === 'title') {
    spin += now.look * dt * 2.5;
    if (hit.tabL || hit.tabR) {
      const tabs = [...document.querySelectorAll('input[name=tab]')];
      const t = tabs[(tabs.findIndex((o) => o.checked) + (hit.tabR ? 1 : tabs.length - 1)) % tabs.length];
      t.click(); t.focus();
    }
  }
  if (hit.up || hit.down) moveFocus(hit.down ? 1 : -1, 0);
  else if (hit.left || hit.right) moveFocus(0, hit.right ? 1 : -1);
  else if ((screen === 'pause' || screen === 'jobs') && (hit.menu || hit.back)) resume();
  else if (screen === 'result' && hit.back) toGarage();
  else if (hit.ok) {
    const el = document.activeElement;
    (el instanceof HTMLButtonElement && $(screen).contains(el) ? el : $({ title: 'start', pause: 'resume', result: 'again', jobs: 'closeJobs' }[screen])).click();
  }
}

// ---------- 터치 ----------
// 단추는 키보드와 같은 키를 누른 것으로 치고, 핸들은 왼쪽 화면을 짚은 자리에서 옆으로 민 만큼 꺾는다
let touchSteer = 0;
let steerFrom = null; // { id, x }
const STEER_REACH = 48; // px
function steerTo(v) {
  touchSteer = v;
  $('steer').firstElementChild.style.translate = `${v * STEER_REACH}px 0`;
  if (!v) steerFrom = null;
}
$('steer').addEventListener('pointerdown', (e) => { if (!steerFrom) { steerFrom = { id: e.pointerId, x: e.clientX }; $('steer').setPointerCapture(e.pointerId); } });
$('steer').addEventListener('pointermove', (e) => { if (e.pointerId !== steerFrom?.id) return; const from = steerFrom; steerTo(Math.max(-1, Math.min(1, (e.clientX - from.x) / STEER_REACH))); steerFrom = from; });
for (const k of ['pointerup', 'pointercancel']) $('steer').addEventListener(k, (e) => { if (e.pointerId === steerFrom?.id) steerTo(0); });
for (const el of document.querySelectorAll('[data-code]')) {
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); keys.add(el.dataset.code); el.classList.add('on'); });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(k, () => { keys.delete(el.dataset.code); el.classList.remove('on'); });
}
$('touch').oncontextmenu = (e) => e.preventDefault(); // 길게 눌러도 메뉴가 뜨지 않게
$('tPause').onclick = pause;
$('tView').onclick = toggleView;
$('tDest').onclick = pickDest;
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && !touching()) showKeys(TOUCH); }, true);
if (matchMedia('(pointer: coarse)').matches) showKeys(TOUCH);

function readInput() {
  if (bot) return bot(game);
  const on = (...c) => c.some((k) => keys.has(k));
  return {
    steer: (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) || touchSteer || pad?.drive.steer || 0,
    pedal: on('KeyW', 'ArrowUp') || (touching() && !on('KeyS')) || // 터치에서는 버티지 않는 동안 알아서 밟는다
      !!pad?.drive.pedal, resist: on('KeyS', 'ArrowDown') || !!pad?.drive.resist,
    skid: on('Space') || !!pad?.drive.skid, long: on('KeyE') || !!pad?.drive.long, hop: on('KeyQ') || !!pad?.drive.hop, sprint: on('ShiftLeft', 'ShiftRight') || !!pad?.drive.sprint,
    wheelie: on('KeyF') || !!pad?.drive.wheelie, back: on('KeyX') || !!pad?.drive.back, hands: on('KeyC') || !!pad?.drive.hands,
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
let slideT = 0;
let noticeT = 0;
let noticeRank = 0;
// rank가 낮은 알림은 떠 있는 위험 경고를 덮지 못한다
function notice(text, t = 1.6, rank = 0) {
  if (noticeT > 0 && rank < noticeRank) return;
  $('notice').textContent = text;
  $('notice').className = rank ? 'on danger' : 'on';
  noticeT = t;
  noticeRank = rank;
}

const HINTS = [
  { id: 'low', key: 'S', text: '체력이 낮습니다. 다리로 버티며 채우세요', when: (g) => g.bike.hp < 35, done: (i) => i.resist && game.bike.v > 5 },
  { id: 'pedal', key: 'W', text: '페달을 밟아 출발하세요', when: () => !touching(), done: (i) => i.pedal && game.bike.v > 5 },
  { id: 'sprint', key: 'Shift', text: 'W와 함께 눌러 치고 나가세요. 체력을 씁니다', when: (g) => g.bike.s > 25, done: () => game.bike.sprinting && game.bike.v > 16 || game.bike.s > 110 },
  { id: 'steer', key: 'A D', text: '좌우로 파고들며 차를 스치면 콤보가 쌓입니다', when: (g) => g.bike.s > 110, done: () => game.combo > 1 || game.bike.s > 210 },
  { id: 'skid', key: 'Space', text: '차 앞에서 방향키와 함께 꾹. 피하면 빨라지고 체력이 찹니다', when: (g) => g.bike.s > 210 && g.bike.s < 340, done: () => game.slides > 0 },
  { id: 'resist', key: 'S', text: '다리로 버티면 체력이 차고 콤보가 오래갑니다', when: (g) => g.bike.s > 390, done: (i) => i.resist || game.bike.s > 500 },
];
const lookHint = (from) => ({ id: 'look', key: '마우스 끌기', text: '주변을 둘러봅니다', when: (g) => g.bike.s > from, done: () => game.bike.s > from + 140 });
const trickHints = (from) => [
  { id: 'wheelie', key: 'F', text: '누르고 있으면 앞바퀴를 듭니다', when: (g) => g.bike.s > from, done: (i) => i.wheelie || game.bike.s > from + 140 },
  { id: 'back', key: 'X', text: '뒤로 돌아 달립니다. 다시 누르면 돌아옵니다', when: (g) => g.bike.s > from + 140, done: () => game.bike.back || game.bike.s > from + 280 },
];
const FREE_HINTS = {
  seoul: [
    { id: 'hop', key: 'Q', text: '인도 턱 앞에서 뛰면 올라탑니다', when: (g) => g.curbed || g.bike.s > 700, done: () => game.mounted || game.bike.s > 1500 },
    { id: 'seoul1', key: 'A D', text: '핸들을 꺾는 대로 돕니다. 골목으로도 들어가 보세요', when: () => true, done: () => game.bike.s > 120 },
    lookHint(120),
    { id: 'dest', key: 'G', text: '목적지를 고르면 길을 안내합니다', when: (g) => g.bike.s > 120 && g.bike.s < 420, done: () => dest || game.bike.s > 400 },
    { id: 'seoul2', key: 'Space', text: '모퉁이에서 함께 누르면 더 급하게 돕니다', when: (g) => g.bike.s > 420, done: () => game.skidBest > 0.4 || game.bike.s > 560 },
    { id: 'seoul3', key: 'E', text: '속도를 거의 잃지 않고 길게 미끄러집니다', when: (g) => g.bike.s > 560, done: (i) => i.long || game.bike.s > 700 },
    { id: 'seoul4', key: 'V', text: '1인칭으로 바꿔 보세요', when: (g) => g.bike.s > 900, done: () => store.first || game.bike.s > 1100 },
    ...trickHints(1100),
  ],
  courier: [
    { id: 'job1', key: 'G', text: '주문을 고르세요', when: (g) => shift && !shift.job && g.bike.s > 60, done: () => !!shift?.job },
    { id: 'job2', key: 'S', text: '빛기둥에서 멈추면 음식을 받습니다', when: () => !!shift?.job && !shift.job.carrying && Math.hypot(dest?.at[0] - game.bike.px, dest?.at[1] - game.bike.pz) < 90, done: () => !!shift?.job?.carrying },
    lookHint(150),
  ],
  cruise: [{ id: 'cruise', key: 'W', text: '마음껏 달리세요. Esc를 누르면 멈춥니다', when: () => true, done: () => game.bike.s > 90 },
    { id: 'cruise2', key: 'Shift', text: '일어서서 밟으면 더 빨라집니다. 지치지 않습니다', when: (g) => g.bike.s > 90, done: () => game.bike.sprinting || game.bike.s > 500 }, lookHint(500), ...trickHints(640)],
  downhill: [
    { id: 'down1', key: 'A D', text: '커브에서는 바깥으로 밀립니다. 안쪽으로 꺾으세요', when: () => true, done: () => game.bike.s > 160 },
    { id: 'down2', key: 'Space', text: '급커브는 방향키와 함께 눌러 미끄러지며 도세요', when: (g) => g.bike.s > 160, done: () => game.skidBest > 0.5 || game.bike.s > 420 },
    lookHint(420),
    ...trickHints(560),
  ],
};
FREE_HINTS.trial = FREE_HINTS.downhill.slice(0, 2);
const TRICKS = { wheelie: '윌리', back: '백 라이딩', hands: '노핸드', stand: '트랙 스탠드' };
const trickText = (kind, n) => `${TRICKS[kind]} ${n}${kind === 'stand' ? '초' : 'm'}`;
let lastCombo = 0;
function hud(input, dt) {
  const b = game.bike;
  const len = game.run?.len || LEN;
  const race = game.run || !game.free;
  $('dist').textContent = !race ? `${(b.s / 1000).toFixed(2)}km` : `${Math.max(0, Math.ceil(len - b.s)).toLocaleString()}m`;
  if (game.city) { if (clock > roadT) { roadT = clock + 0.4; $('distLabel').textContent = game.city.road(b.px, b.pz, 25, (r) => r.name && r.kind !== 5)?.road.name || '이름 없는 길'; } guideTo(b); if (++mapT % 4 === 0) minimap(b, dest?.route); }
  else { $('nav').hidden = true; $('distLabel').textContent = game.run ? '남은 거리' : game.free ? '달린 거리' : '배달지'; }
  $('prog').style.width = `${Math.min(100, (b.s / len) * 100)}%`;
  $('hud').classList.toggle('done', race && game.state === 'won');
  $('time').parentElement.style.opacity = race && len - b.s < 25 ? 0 : ''; // 도착 간판을 가리지 않는다
  $('time').textContent = fmt(game.run ? game.elapsed : Math.max(0, game.time));
  document.querySelector('.clock').classList.toggle('low', !game.free && game.time < 20);
  $('score').textContent = game.score.toLocaleString();
  const aim = game.free ? null : targetGrade(game);
  const goal = game.free ? '' : aim ? `${aim.id} 목표 ${aim.pts.toLocaleString()}점, 충돌 ${game.crashes}/${aim.crashes}` : '완주만 하면 C';
  // 최고 기록이 이 자리를 지난 시각과 견준다
  const mark = ghostRun?.[Math.floor(b.s / 5)];
  if (mark && b.s > 60) { const next = ghostRun[Math.floor(b.s / 5) + 1] || mark; const d = game.elapsed - mark[0] - (next[0] - mark[0]) * ((b.s % 5) / 5); $('delta').textContent = `기록보다 ${gap(d)}`; $('delta').className = d > 0 ? 'late' : ''; }
  else $('delta').textContent = '';
  if (goal !== goalText) $('goal').textContent = goalText = goal;
  $('kmh').textContent = Math.round(b.v * 3.6);
  $('hp').style.width = `${b.hp}%`;
  document.querySelector('.hp').classList.toggle('low', b.hp < 30);
  document.querySelector('.hp').classList.toggle('fill', input.resist && b.v > 5 && b.hp < 99);
  $('combo').className = game.combo > 1 ? 'on' : '';
  if (game.combo > 1) {
    $('mult').textContent = `×${multiplier(game.combo)}`;
    $('comboN').textContent = `콤보 ${game.combo}`;
    $('comboBar').style.transform = `scaleX(${Math.max(0, game.comboT / 5)})`;
    if (game.combo > lastCombo) $('combo').animate([{ transform: 'scale(1.3)' }, { transform: 'none' }], 180);
  }
  lastCombo = game.combo;
  if (game.trick?.n >= 2) { $('slide').textContent = trickText(game.trick.kind, Math.floor(game.trick.n)); $('slide').className = 'on'; slideT = 0.2; }
  if (slideT > 0 && (slideT -= dt) <= 0) $('slide').className = '';
  if (noticeT > 0 && (noticeT -= dt) <= 0) $('notice').className = '';

  const hints = FREE_HINTS[store.mode] || HINTS;
  for (const h of hints) if (h.when(game) && h.done(input)) seenHints.add(h.id);
  const shown = $('hint').className === 'on' ? $('hint').dataset.id : '';
  if (shown && ((hintLeft -= dt) <= 0 || seenHints.has(shown))) { seenHints.add(shown); store.hints[shown] = 1; save(store); }
  const hint = game.state === 'run' && game.bike.stun <= 0 ? hints.find((h) => (game.free || store.wins < (h.id === 'skid' ? 6 : 2)) && !seenHints.has(h.id) && h.when(game)) : null; // 스키드는 해낼 때까지 알려 준다
  if (hint) {
    if ($('hint').dataset.id !== hint.id) {
      $('hint').dataset.id = hint.id;
      hintLeft = 4;
      $('hint').replaceChildren(Object.assign(document.createElement('kbd'), { textContent: keyName(hint.key) }), hintText(hint.text));
    }
  }
  $('hint').className = hint ? 'on' : '';
}

// 자전거가 나아가는 속도의 일부. 차고에서는 서 있으니 뒤로 흘려 달리는 것처럼 보인다
const headOf = (b) => { const [p, q] = [path.point(b.s, b.x), path.point(b.s + 1, b.x)]; return [q[0] - p[0], 0, q[2] - p[2]]; };
const flowOf = (b, part) => headOf(b).map((v) => v * b.v * part);
let previewT = 0;
function stepEffects(dt) {
  const b = game.bike;
  const at = path.point(b.s - 0.5, b.x, 0);
  const head = headOf(b);
  const side = [-head[2], 0, head[0]];
  if (screen === 'play' && b.v > 3 && b.stun <= 0) emitTrail(fx, store, [at[0], at[1] + b.hopY, at[2]], flowOf(b, 0.6), side, dt);
  if (screen !== 'title' || document.body.dataset.tab !== 'fx') return;
  const look = effects();
  const flow = head.map((v) => v * -2.6);
  emitTrail(fx, look, at, flow, side, dt);
  if (look.smoke !== 'white' && Math.random() < dt * 24) fx.spawn([at[0], at[1] + 0.1, at[2]], [flow[0] * 0.5 + (Math.random() - 0.5), 0.5, flow[2] * 0.5 + (Math.random() - 0.5)], smokeColor(look), { life: 0.9, size: 0.25, grow: 1.1, alpha: 0.45 });
  if ((previewT -= dt) < 0) { previewT = 2.4; emitBurst(fx, look, path.point(b.s, b.x, 0), [0, 0, 0]); }
}

function handle(e) {
  if (e.type === 'win' || e.type === 'lose') { rec = record(store, game); if (rec.newTime) saveGhost(game.job, trail); }
  if (e.type === 'finish') { rec = recordTrial(store, game); if (rec.newTime) saveGhost(game.run, trail); }
  const b = game.bike;
  const [x, y, z] = path.point(b.s, b.x, 0.5);
  const sparks = (n, hex) => { for (let i = 0; i < n; i++) fx.spawn([x, y, z], [(Math.random() - 0.5) * 7, Math.random() * 5, (Math.random() - 0.5) * 7], hex, { life: 0.5, size: 0.16, g: 12, alpha: 1 }); };
  switch (e.type) {
    case 'gain': pop(`${e.label} +${e.pts.toLocaleString()}`, e.big ? 'big' : ''); break;
    case 'near': sfx.near(e.combo, e.tight, e.side); if (e.tight) { shake = Math.max(shake, 0.12); rumble(0, 0.35, 70); } break;
    case 'crash': {
      const hard = Math.min(1, impact / 15); // 빨리 달리다 부딪힐수록 세다
      sfx.crash(e.kind, hard); rumble(0.4 + hard * 0.6, 0.6, 180 + hard * 240); shake = 0.45 + hard * 0.6; freeze = 0.05 + hard * 0.06;
      if (hard > 0.5 && !reduced) slowmo = 0.45;
      if (e.kind !== 'ped') { sparks(Math.round(10 + hard * 34), '#ffe08a'); sparks(Math.round(hard * 14), '#ffffff'); }
      for (let i = 0; i < 5 + hard * 10; i++) fx.spawn([x, y - 0.1, z], [(Math.random() - 0.5) * 5, Math.random() * 1.8, (Math.random() - 0.5) * 5], '#d9cfc4', { life: 0.8, size: 0.3, grow: 1.3, alpha: 0.45 });
      if (shift?.spill()) notice(`음식이 쏟아졌습니다. 남은 상태 ${shift.job.intact}%`, 2.5);
      if (e.kind !== 'ped') pop({ car: '차량 충돌', door: '차 문 충돌', barrier: '공사장 충돌', digger: '공사장 충돌', wall: '벽 충돌', curb: '턱에 걸림', friend: '친구와 충돌' }[e.kind], 'bad');
      if (!reduced) $('flash').animate([{ opacity: game.free ? 0.3 : 0.85 }, { opacity: 0 }], 600);
      break;
    }
    case 'jostle': sfx.scrape(); rumble(0.3 + e.hard * 0.5, 0.3, 120); shake = Math.max(shake, 0.15 + e.hard * 0.25); break;
    case 'scrape': sfx.scrape(); rumble(0.5, 0.3, 140); shake = Math.max(shake, 0.3); sparks(12, '#ffd27a'); pop('긁힘', 'bad'); break;
    case 'curb':
      if (clock < curbT) break;
      curbT = clock + 0.22;
      rumble(0.35, 0.35, 120);
      sfx.scrape(); shake = Math.max(shake, 0.28); sparks(game.mode.rush ? 22 : 6, '#ffd27a');
      break;
    case 'cone': sfx.cone(); shake = Math.max(shake, 0.18); break;
    case 'penalty': pop(`${e.label} ${e.pts.toLocaleString()}`, 'bad'); break;
    case 'comboLost': pop(`콤보 ${e.combo} 끊김`); break;
    case 'honk': sfx.horn(Math.abs(e.car.s - b.s)); break;
    case 'door': sfx.door(); notice(`${e.car.dir > 0 ? '오른쪽' : '왼쪽'} 차 문 열림`, 1.4, 1); break;
    case 'warn': sfx.warn(); notice(e.text, 1.8, 2); break;
    case 'hop': sfx.hop(); break;
    case 'land': emitBurst(fx, store, path.point(b.s, b.x, 0), flowOf(b, 0.8)); sfx.land(); rumble(0.45, 0.2, 90); shake = Math.max(shake, 0.12); for (const d of [-0.5, 0.5]) for (let i = 0; i < 4; i++) fx.spawn(path.point(b.s + d, b.x, 0.08), [(Math.random() - 0.5) * 2, 0.5, (Math.random() - 0.5) * 2], '#d9cfc4', { life: 0.4, size: 0.16, grow: 0.9, alpha: 0.35 }); break;
    case 'long': $('slide').textContent = `롱 스키드 ${e.m}m`; $('slide').className = 'on'; slideT = 1.4; break;
    case 'flip': sfx.bite(0.5); rumble(0.2, 0.3, 80); break;
    case 'trick': {
      emitBurst(fx, store, path.point(b.s, b.x, 0), flowOf(b, 0.8));
      const best = store.tricks[e.kind] || 0;
      if (e.n > best) { store.tricks[e.kind] = e.n; save(store); }
      $('slide').textContent = trickText(e.kind, e.n) + (e.n > best ? ', 최고 기록' : '');
      $('slide').className = 'on'; slideT = 2; break;
    }
    case 'edge': notice('지도의 끝입니다. 다른 길로 가 보세요', 2.5); break;
    case 'boost': sfx.boost(); rumble(0, 0.5, 90); break;
    case 'splash':
      sfx.splash(); shake = Math.max(shake, 0.15); pop('미끄러짐', 'bad');
      for (let i = 0; i < 26; i++) fx.spawn([x, 0.1 + y - 0.5, z], [(Math.random() - 0.5) * 5, 1.5 + Math.random() * 3, (Math.random() - 0.5) * 5], '#dfe8f5', { life: 0.6, size: 0.14, g: 9, alpha: 0.8 });
      break;
    case 'split': {
      const n = game.splits.length;
      const old = store.trial?.splits[n - 1];
      sfx.tick(true);
      notice(`${n}구간 ${fmt(game.splits[n - 1])}${old ? `, 기록보다 ${gap(game.splits[n - 1] - old)}` : ''}`, 2.6);
      break;
    }
    case 'finish':
    case 'win':
      sfx.win(); endT = 2.6;
      noticeT = 0; $('notice').className = $('hint').className = '';
      $('count').className = 'end';
      $('count').textContent = game.run ? fmt(game.elapsed) : '배달 도착!';
      countTimer = setTimeout(() => { $('count').textContent = ''; }, 2300);
      for (let i = 0; i < 110; i++) fx.spawn(path.point(b.s + 2 + Math.random() * 14, (Math.random() - 0.5) * 14, 2 + Math.random() * 6), [(Math.random() - 0.5) * 5, 1 + Math.random() * 3, (Math.random() - 0.5) * 5], ['#ffc21a', '#ff8f1c', '#ffffff', '#0b5fb0'][i % 4], { life: 3.4, size: -0.3, g: 2.2, alpha: 1 });
      break;
    case 'lose': sfx.lose(); endT = 2.2; notice(e.reason, 3, 9); break;
  }
}

// ---------- 한 프레임 ----------
let lastCount = '';
let curbT = 0;
let roadT = 0;
let mapT = 3;
let warned = null;
let km = 0;
let impact = 0; // 부딪히기 직전의 속도
let slowmo = 0; // 크게 넘어지는 순간을 늘려 보여 주는 실제 시간(초)
let slid = 0; // 이어서 미끄러진 시간
let resultAt = 0;
let goalText = '';
let countTimer = 0;
const NONE = { steer: 0, pedal: false, resist: false, skid: false, sprint: false };

function tick(dt) {
  if (freeze > 0) { freeze -= dt; return; }
  clock += dt;
  impact = game.bike.v;
  let input = NONE;
  const b = game.bike;
  if (screen === 'play') {
    if (game.state === 'ready') {
      if (store.mode === 'courier' && !shift) countT = 2.4; // 주문을 받아 오는 동안 기다린다
      countT -= dt;
      const label = countT > 0.5 ? String(Math.ceil((countT - 0.5) / 0.63)) : '출발';
      if (label !== lastCount) { lastCount = label; $('count').textContent = label; sfx.tick(label === '출발'); if (label === '출발') { game.state = 'run'; countTimer = setTimeout(() => { $('count').textContent = ''; }, 550); } }
    }
    if (game.state === 'run') {
      input = readInput();
      (game.city ? ride : step)(game, input, dt);
      if (net) for (const f of crew.all.values()) if (f.shown && f.near) meet(f);
    } else if (endT > 0 && (game.state === 'won' || game.state === 'lost')) {
      // 도착하면 스키드로 멈추고, 실패하면 힘이 빠진다
      const won = game.state === 'won';
      if (won) for (const c of game.cars) if (c.dir > 0 && c.s > b.s) c.s += 11 * dt; // 앞차들은 도착 장면을 가리지 않게 떠난다
      // 앞에 멈춰 선 차가 있으면 그 전에 선다
      const gap = Math.min(...[...game.cars, ...game.cross].filter((c) => c.s > b.s && Math.abs(c.x - b.x) < c.w / 2 + 0.6).map((c) => c.s - c.len / 2 - b.s - 1.6), 99);
      b.v = gap < 0.1 ? 0 : Math.max(0, b.v - Math.max(won ? 8 : 13, (b.v * b.v) / (2 * gap)) * dt);
      b.s += b.v * dt;
      b.skidding = won && b.v > 0.5;
      b.sprinting = false;
      b.hopY = Math.max(0, b.hopY - 3 * dt); // 뛴 채로 도착했으면 내려앉는다
      b.hopV = 0;
      if (b.stun > 0) { // 마지막 충돌로 끝났으면 넘어진 채로 남는다
        b.stun = Math.max(b.stunFor * 0.5, b.stun - dt);
        b.x += (b.pushX - b.x) * Math.min(1, dt * 7);
      }
      endT -= dt;
      if (endT <= 0) finishScreen();
    }
    const l = !game.free && game.job.crossings.find((c) => c.s - b.s > 40 && c.s - b.s < 110);
    if (l && l !== warned) { warned = l; notice(l.cars ? '교차로, 가로지르는 차 조심' : '횡단보도, 보행자 조심', 2.2, 3); }
    if (!l) warned = null;
    moveGhost(dt);
    for (const e of game.events.splice(0)) handle(e);
    hud(input, dt);
    if (shift) stepShift(dt);
  }

  path.follow?.(b, dt);
  // 자전거 자세
  const k = 1 - Math.exp(-dt * 10);
  const moving = screen === 'play' || screen === 'result';
  moveMates(dt);
  vis.steer += (input.steer - vis.steer) * k;
  vis.lean += (Math.atan((b.vx * (b.skidding && !game.city ? 0.5 : 1.3)) / 9.8) * (b.v > 1 ? 1 : 0) - vis.lean) * k;
  const drift = b.long ? Math.sin(clock * 2.6) * 0.16 + b.vx * 0.05 : b.skidding ? Math.max(-0.75, Math.min(0.75, (b.vx || (b.skidSide ||= 1.2)) * 0.13)) : 0;
  vis.yaw += ((b.v > 1 && !game.city ? Math.atan2(b.vx, Math.max(4, b.v)) : 0) + drift - vis.yaw) * k;
  vis.flip = (vis.flip || 0) + ((b.back ? 1 : 0) - (vis.flip || 0)) * (1 - Math.exp(-dt * 7));
  const stand = game.trick?.kind === 'stand' && screen === 'play'; // 앞바퀴를 꺾고 서서 버틴다
  const pose = { v: moving ? b.v : 0, crank: b.crank, steer: stand ? 2.4 : vis.steer * (b.skidding ? -1 : 1), lean: stand ? Math.sin(clock * 2.3) * 0.05 : vis.lean * Math.cos(vis.flip * Math.PI), stand: b.sprinting || stand, wheel: b.wheel, back: b.back, hands: b.hands, skid: b.skidding, long: b.long, dark: duskNow() > 0.5, air: b.hopY, rise: b.hopV, resist: input.resist && b.v > 3, crash: b.stun > 0 ? 1 - b.stun / b.stunFor : 0, side: b.fallSide, flat: b.fallBy,
    rest: game.state === 'won' && b.v < 0.5 ? 'win' : game.state === 'lost' && b.v < 0.5 && !b.stun ? 'fail' : game.state === 'ready' ? 'ready' : null, t: clock };
  bike.pose(pose, dt);
  path.place(bike.root, b.s, b.x, b.hopY + (b.lift || 0), vis.flip * Math.PI - vis.yaw);
  bike.flutter(dt, clock);
  if (net) stepCrew(dt, pose);
  bike.fade(game.state !== 'run' || reduced || b.ghost <= 0 || b.stun > 0 || Math.sin(clock * 24) > -0.2 ? 1 : 0.35);

  const surface = b.floor > 0 ? 'block' : snowNow() ? 'snow' : wetNow() ? 'wet' : 'asphalt';
  const speedy = Math.min(1, b.v / 18);
  const sliding = screen === 'play' && b.skidding && b.v > 1;
  if (sliding && !slid) { sfx.bite(speedy * (b.long ? 0.4 : 1)); rumble(0.15, 0.3 + speedy * 0.3, 60); }
  if (!sliding && slid > 0.15 && b.v > 2 && !b.stun) { sfx.grab(speedy); rumble(0.35, 0.15, 70); if (slid > 0.4) shake = Math.max(shake, 0.1); }
  slid = sliding ? slid + dt : 0;
  if (screen === 'play') buzz(surface);

  stepEffects(dt);
  // 스키드 연기와 자국
  if (b.skidding && b.v > 1) {
    const back = b.s - 0.47 * Math.cos(vis.yaw);
    const side = b.x - 0.47 * Math.sin(vis.yaw);
    fx.mark(path.point(back, side - 0.035, 0.05), path.point(back, side + 0.035, 0.05));
    const p = path.point(back, side, 0.1);
    // 빠를수록 연기가 짙고, 젖은 길에서는 물이 튄다
    if (surface === 'wet') for (let i = 0; i < 2; i++) fx.spawn(p, [(Math.random() - 0.5) * 3, 0.8 + Math.random() * 2 * speedy, (Math.random() - 0.5) * 3], store.smoke === 'white' ? '#dfe8f5' : smokeColor(store), { life: 0.45, size: 0.13, g: 7, alpha: 0.6 });
    else if (Math.random() < 0.35 + speedy) fx.spawn(p, [(Math.random() - 0.5) * 1.4, 0.4 + Math.random() * 0.8, (Math.random() - 0.5) * 1.4], smokeColor(store), { life: 0.5 + speedy * 0.7, size: 0.2 + speedy * 0.15, grow: 1 + speedy * 1.1, alpha: (b.long ? 0.22 : 0.3) + speedy * 0.2 + (store.smoke === 'white' ? 0 : 0.15) });
  } else fx.mark(null);
  // 눈길: 바퀴가 자국을 남기고 눈을 차올린다
  const snowy = snowNow();
  if (snowy && b.hopY <= 0 && b.stun <= 0) {
    const [back, side] = [b.s - 0.47 * Math.cos(vis.yaw), b.x - 0.47 * Math.sin(vis.yaw)];
    const wide = b.skidding ? 0.09 : 0.065;
    fx.rut(path.point(back, side - wide, 0.045), path.point(back, side + wide, 0.045));
    if (moving && Math.random() < dt * b.v * (b.skidding ? 14 : 5)) for (let i = 0; i < 3; i++) {
      const kick = b.skidding ? 1.8 : 1;
      const fly = path.point(back - 1, side, 0).map((v, i) => (v - path.point(back, side, 0)[i]) * b.v * 0.22);
      fx.spawn(path.point(back - 0.1, side, 0.1), [fly[0] + (Math.random() - 0.5) * 1.3 * kick, 0.8 + Math.random() * 1.7 * kick, fly[2] + (Math.random() - 0.5) * 1.3 * kick], duskNow() > 0.7 ? '#c3cde6' : '#ffffff', i ? { life: 0.35 + Math.random() * 0.4, size: 10.03 + Math.random() * 0.07, g: 7, alpha: 0.95 } : { life: 0.5, size: 0.2, grow: 0.9, g: 1.5, alpha: 0.16 });
    }
  } else fx.rut(null);
  if (input.resist && b.v > 4 && Math.random() < dt * 14) fx.spawn(path.point(b.s - 0.5, b.x, 0.06), [0, 0.5, 0], '#e9e2d8', { life: 0.4, size: 0.14, grow: 0.7, alpha: 0.4 });
  // 흩날리는 은행잎
  if (!snowy && Math.random() < dt * 16) {
    const p = path.point(b.s + 8 + Math.random() * 45, (Math.random() - 0.5) * 24, 4 + Math.random() * 4);
    fx.spawn(p, [(Math.random() - 0.5) * 2, -0.9, (Math.random() - 0.5) * 2], Math.random() < 0.5 ? '#ffc21a' : '#f39a1c', { life: 5, size: -0.2, alpha: 1 });
  }

  const dusk = duskNow();
  const wet = wetNow();
  world.update(b.s, path.loop, dusk, wet, game.free ? null : game.job, skyNow().night);
  if ((store.mode === 'cruise' || store.mode === 'seoul') && screen === 'play' && Math.floor(b.s / 1000) > km) { km++; notice(`${km}km 달렸습니다`, 2.2); }
  fx.rain(wet);
  if (wet && b.v > 5 && Math.random() < dt * 30) fx.spawn(path.point(b.s - 0.5, b.x, 0.08), [(Math.random() - 0.5) * 1.2, 1.6, (Math.random() - 0.5) * 1.2], '#dfe8f5', { life: 0.35, size: 0.12, g: 6, alpha: 0.5 });
  actors.update(game, path, clock, dt, screen === 'result' || screen === 'title' ? 11 : 0, wet || snowy ? 1 : dusk);
  world.lights.forEach((set, i) => set(game.lights[i].state));
  placeCamera(dt);
  fx.update(dt, screen === 'play' ? b.v : 0, b.sprinting);
  updateAudio({ v: b.v, surface, air: b.hopY > 0, long: b.long, skidding: b.skidding && screen === 'play', playing: screen === 'play', combo: game.combo, sprinting: b.sprinting, resisting: input.resist && b.v > 3, urgent: !game.free && game.time < 20, calm: game.free, rain: wet });
}

// 끝없는 코스는 달릴수록 해가 기울고, 배달은 주문마다 시간이 정해져 있다
const skyNow = () => (game.free ? SKIES[store.sky] : game.job);
const duskNow = () => skyNow().dusk ?? (1 - Math.cos(game.bike.s / 1000)) / 2;
const wetNow = () => !!skyNow().rain;
const snowNow = () => !!skyNow().snow;
const DUSK = Object.fromEntries(Object.entries({ wet: '#8b93a3', snow: '#bcc6d4', snowSun: '#ffe3c2', snowHemi: '#cfdcf2', far0: '#ffffff', far1: '#8d6a94', fog: '#c98a86', sun0: '#ffe2b8', sun1: '#ff9a62', hemi0: '#dcebfa', hemi1: '#a99ad6', nightFog: '#242c48', nightSun: '#a9bcff', nightHemi: '#7c87b4', nightFar: '#2b3354' }).map(([k, v]) => [k, new THREE.Color(v)]));
const look = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
let isFirst = false;
function placeCamera(dt) {
  const b = game.bike;
  let wantFov = 50;
  let first = false;
  if (screen === 'title' || screen === 'result') {
    // 자전거를 옆에서 보여 준다. 전표가 가리는 쪽 반대편에 놓는다.
    const a = screen === 'title' ? ({ rider: 2.35, bike: 1.45 }[document.body.dataset.tab] || 2.05) + spin + Math.sin(clock * 0.22) * 0.28 : 2.5 + Math.sin(clock * 0.2) * 0.2;
    const tab = screen === 'title' ? document.body.dataset.tab : '';
    const down = screen === 'result' && game.state === 'lost'; // 넘어진 채 끝나면 조금 물러나 낮게 본다
    let r = tab === 'rider' ? 2.7 : tab === 'bike' ? 3.3 : down ? 4.9 : 3.5;
    const tall = camera.aspect < 1; // 세로 화면에서는 전표가 아래쪽을 가린다
    if (tall) r *= 1.75;
    camera.position.set(...path.point(b.s - Math.cos(a) * r, b.x + Math.sin(a) * r, 1.25));
    look.set(...path.point(b.s, b.x, tab === 'rider' ? 1.2 : tab === 'bike' ? 0.72 : down ? 0.5 : 0.9));
    camera.lookAt(look);
    const off = screen === 'title' ? -0.17 : 0.2;
    camera.setViewOffset(innerWidth, innerHeight, tall ? 0 : innerWidth * off, tall ? innerHeight * 0.29 : 0, innerWidth, innerHeight);
  } else {
    if (camera.view) camera.clearViewOffset();
    first = store.first && (game.state === 'run' || game.state === 'ready');
    const at = path.cam || path.point;
    camX += (b.x * 0.9 - camX) * (1 - Math.exp(-dt * 7));
    wantFov = 62 + Math.min(1, b.v / 21) * 20 + (b.sprinting ? 9 : 0) - (b.skidding && !b.long ? Math.min(1, b.v / 18) * 5 : 0); // 급히 세울 때는 살짝 조인다
    let back = 4.8 - Math.min(1, b.v / 21) * 1.2;
    if ((gaze.hold -= dt) < 0 && !gazeFrom && b.v > 1 || game.state === 'won') { const k = Math.exp(-dt * 3); gaze.yaw *= k; gaze.tilt *= k; }
    const { yaw, tilt } = gaze;
    if (path.back) back = camBack += (path.back(back, yaw) - camBack) * (1 - Math.exp(-dt * 8));
    camera.position.set(...at(b.s - back * Math.cos(yaw), camX + back * Math.sin(yaw), 2.95 - Math.min(1, b.v / 21) * 0.2 - (b.sprinting ? 0.1 : 0) + tilt * 3));
    look.set(...at(b.s + 10 * Math.cos(yaw), camX * 0.85 + b.x * 0.1 - 10 * Math.sin(yaw), 0.95 - tilt * 5));
    camera.lookAt(look);
    if (first) {
      wantFov = 78 + Math.min(1, b.v / 21) * 14;
      bike.root.updateMatrixWorld(true);
      bike.eye(look);
      if (eyeY === null) eyeY = look.y;
      eyeY += (look.y - eyeY) * (1 - Math.exp(-dt * 14)); // 페달질의 잔떨림은 눌러 준다
      camera.position.set(look.x, reduced ? eyeY : look.y * 0.4 + eyeY * 0.6, look.z);
      const [fx1, , fz1] = path.point(b.s, b.x);
      const [fx2, fy2, fz2] = (path.view || path.point)(b.s + 9, b.x + vis.steer * 1.6 + b.vx * 0.25);
      const out = (0.3 * (b.wheel || 0) + 0.4 * (vis.flip || 0) + (b.hands ? 0.12 : 0)) / 9; // 상체를 세우는 트릭에서는 어깨가 시야를 가리지 않게 앞으로 나온다
      camera.position.x += (fx2 - fx1) * out;
      camera.position.z += (fz2 - fz1) * out;
      look.set(camera.position.x + fx2 - fx1, fy2 - 1.7 + b.hopY * 0.7, camera.position.z + fz2 - fz1);
      camera.lookAt(look);
      camera.rotateOnWorldAxis(UP, yaw);
      camera.rotateX(-tilt);
      if (b.stun > 0) camera.rotateZ(-(b.fallSide || 1) * Math.sin(Math.PI * (1 - b.stun / b.stunFor)) * 0.5);
      camera.rotateZ(-vis.lean * 0.4);
    } else eyeY = null;
    if (game.state === 'won') { // 도착하면 옆으로 돌아 나온다
      const t = Math.min(1, (2.6 - endT) / 2.2);
      const e = t * t * (3 - 2 * t);
      const aim = Math.min(1, e * 3);
      const a = e * 2.3;
      camera.position.lerp(look.set(...path.point(b.s - Math.cos(a) * 4, b.x + Math.sin(a) * 4, 1.5)), Math.min(1, e * 1.6));
      look.set(...path.point(b.s + (1 - aim) * 10, b.x, 0.95));
      camera.lookAt(look);
    }
    if (camera.aspect < 1) wantFov = Math.min(94, wantFov * 1.25); // 세로 화면에서도 옆이 보이게
    if (!first) camera.rotateZ(-vis.lean * 0.13);
    if (shake > 0 && !reduced) {
      camera.position.x += (Math.random() - 0.5) * shake * 0.5;
      camera.position.y += (Math.random() - 0.5) * shake * 0.5;
    }
    shake = Math.max(0, shake - dt * 1.6);
  }
  bike.firstPerson(isFirst = first);
  const near = first ? 0.09 : 0.2;
  if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); }
  camFov += (wantFov - camFov) * (screen === 'play' ? 1 - Math.exp(-dt * 4) : 1);
  if (Math.abs(camera.fov - camFov) > 0.01) { camera.fov = camFov; camera.updateProjectionMatrix(); }
  world.sky.position.copy(camera.position);
  // 끝없는 코스는 달리는 동안 해가 졌다가 다시 뜬다
  const dusk = duskNow();
  const wet = wetNow();
  world.sky.userData.rain.value = wet ? 1 : 0;
  world.sky.userData.dusk.value = dusk;
  world.sky.userData.far.material.color.copy(DUSK.far0).lerp(DUSK.far1, dusk);
  world.day ||= world.fog.color.clone();
  const snowy = snowNow();
  world.fog.color.copy(world.day).lerp(wet ? DUSK.wet : snowy ? DUSK.snow : DUSK.fog, wet || snowy ? 0.85 : dusk);
  world.sky.userData.snow.value = snowy ? 1 : 0;
  moveSun(world, (skyNow().night || snowy || wet) ? 0 : dusk);
  const night = skyNow().night || 0;
  world.sky.userData.night.value = night;
  if (night) { world.sky.userData.far.material.color.copy(DUSK.nightFar); world.fog.color.copy(DUSK.nightFog); }
  sunLight.color.copy(DUSK.sun0).lerp(DUSK.sun1, dusk);
  sunLight.intensity = wet ? 0.7 : 2.7 + dusk * 1.3; // 해가 낮으면 길에 비스듬히 닿으므로 더 세게 비춘다
  hemi.color.copy(DUSK.hemi0).lerp(DUSK.hemi1, dusk);
  hemi.intensity = 0.7; // 나머지 환경광은 HDRI 하늘이 비춘다
  if (snowNow()) { sunLight.color.copy(DUSK.snowSun); sunLight.intensity = 1.25; hemi.color.copy(DUSK.snowHemi); hemi.intensity = 0.2; }
  scene.environmentIntensity = snowNow() ? 0.6 : 0.85;
  if (night) { sunLight.color.copy(DUSK.nightSun); sunLight.intensity = 0.55; hemi.color.copy(DUSK.nightHemi); hemi.intensity = 1.05; }
  const c = path.point(b.s + 26, 0, 0);
  sunLight.target.position.set(...c);
  sunLight.position.copy(sunLight.target.position).addScaledVector(world.sun, 95);
}

// 느린 PC에서는 해상도, 그림자 순으로 낮춘다
const tiers = [() => world.nearer?.(), () => { sharp = 1; }, () => { tooSlow = true; applyLights(); }, () => { sharp = 0.7; }];
let slow = 0;
function adapt(ms) {
  if (screen !== 'play' || ms > 500) return;
  slow = Math.max(0, slow + (ms > 24 ? 1 : -0.5));
  if (slow > 60 && tiers.length) { tiers.shift()(); slow = 0; resize(); }
}

const reflect = makeMirror(renderer, scene);
const ground = { o: new THREE.Vector3(), n: new THREE.Vector3() };
// 자전거가 있는 자리의 길바닥을 평면으로 본다. 서울에서는 인도 턱을 뺀 높이를 쓴다
function roadPlane() {
  const { s } = game.bike;
  const at = (d, out) => { out.set(...path.point(s + d, 0, 0)); if (game.city) out.y = city.height(out.x, out.z, true) + 0.12; return out; };
  at(7, look).sub(at(-1, ground.o));
  const flat = Math.hypot(look.x, look.z);
  ground.n.set(-look.x * look.y / flat, flat, -look.z * look.y / flat).normalize();
  at(0, ground.o);
  return { ...ground, pool: game.free ? 1 : 0, t: reduced ? 0 : clock }; // 배달에서는 피해야 할 물웅덩이와 헷갈리지 않게 고인 물을 그리지 않는다
}
function drawMirror() {
  const on = wetNow() && store.lights.mirror && !tooSlow;
  if (on) bike.firstPerson(false); // 1인칭이어도 길에는 온몸이 비친다
  reflect(camera, on, on ? roadPlane() : undefined);
  if (on) bike.firstPerson(isFirst);
}
// 지금 하늘을 구워 환경광으로 쓴다. 하늘이 눈에 띄게 달라졌을 때만 다시 굽는다
const pmrem = new THREE.PMREMGenerator(renderer);
let baked = '';
let env;
function bakeSky() {
  const { sky } = world;
  const key = [world.seed, store.mode, store.sky, skyNow().id, Math.round(duskNow() * 8)].join();
  if (key === baked) return;
  baked = key;
  const at = sky.position.clone();
  sky.position.set(0, 0, 0);
  sky.userData.lin.value = 1;
  const next = pmrem.fromScene(sky, 0, 1, 9000);
  sky.userData.lin.value = 0;
  sky.position.copy(at);
  scene.environment = next.texture;
  env?.dispose();
  env = next;
}
function draw() {
  bakeSky();
  SNOW.deep.value = snowNow() ? Math.min(1, 0.55 + game.bike.s / 900) : 0; // 달릴수록 눈이 쌓인다
  SNOW.sun.value.copy(world.sun);
  SNOW.tone.value.copy(sunLight.color).multiplyScalar(sunLight.intensity / 2.5);
  flakes(snowNow(), camera, reduced ? 0 : clock, renderer.domElement.height, skyNow().night ? 0.6 : 1);
  SHAFT.t.value = reduced ? 0 : clock;
  SHAFT.power.value = store.lights.beam ? (wetNow() || snowNow() ? 1 : 0.8) : 0;
  drawMirror();
  paintLight(camera, store.lights, { sun: world.sun, sunColor: sunLight.color, fogColor: world.fog.color, dusk: duskNow(), night: skyNow().night || 0, wet: wetNow() ? 1 : 0, snow: snowNow(), ground: path.point(game.bike.s, 0, 0)[1], t: reduced ? 0 : clock });
}

let prev = 0;
let acc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (bot) return; // 테스트가 직접 tick을 부른다
  adapt(now - prev);
  pollPad(Math.min(0.1, (now - prev) / 1000));
  const real = Math.min(0.1, (now - prev) / 1000);
  if (slowmo > 0) slowmo -= real;
  acc = Math.min(0.1, acc + real * (slowmo > 0 ? 0.4 : 1));
  prev = now;
  let moved = acc >= DT; // 120Hz 화면에서 달라진 것 없는 장면을 두 번 그리지 않는다
  if (screen === 'pause' || screen === 'jobs') { acc = 0; updateAudio({}); moved = now - still > 100; }
  else while (acc >= DT) { tick(DT); acc -= DT; }
  world.frame?.(3, game.elapsed);
  if (moved || !still) { still = now; draw(); }
}

async function boot() {
  await Promise.all([document.fonts.load('40px "Do Hyeon"', '픽시'), document.fonts.load('15px "Plex KR"', '픽시')]);
  models = await loadModels([...new Set([...WORLD_MODELS, ...MOUNTAIN_MODELS, ...ACTOR_MODELS])], (p) => { $('loadbar').style.width = `${p * 100}%`; });
  let crowd;
  [kit, crowd] = await Promise.all([loadBike(), loadCrowd(Object.keys(PARTS.rider)), loadSkies(), loadTrees(matchMedia('(pointer: coarse)').matches)]);
  actors = makeActors(scene, models, crowd);
  await mountBike();
  if (inSeoul()) await loadCity().catch(() => { store.mode = 'delivery'; });
  crew = makeCrew(scene, kit);
  toGarage();
  crewBox();
  joinByLink();
  // 테스트용 손잡이
  window.fixie = {
    get game() { return game; }, get screen() { return screen; }, get path() { return path; }, get stage() { return world; }, get dest() { return dest; }, get crew() { return crew; }, get shift() { return shift; }, renderer, start,
    drive(fn, seed = 7) { bot = fn; seedOverride = seed; }, advance(sec) { for (let i = 0; i < sec / DT; i++) { tick(DT); if (i % 6 === 0) world.frame?.(8, game.elapsed); } draw(); },
  };
  requestAnimationFrame((t) => { prev = t; frame(t); });
  keepOffline().catch(() => {}); // 저장을 못 하는 브라우저에서는 온라인으로만 한다
}
// 인터넷 없이도 열리게 나머지 파일을 뒤에서 받아 둔다(sw.js)
async function keepOffline() {
  const worker = navigator.serviceWorker;
  if (!worker) return;
  worker.onmessage = ({ data }) => {
    $('offNote').textContent = data.left ? `오프라인용으로 저장하는 중 ${Math.round((1 - data.left / data.all) * 100)}%` : data.failed && !data.ready ? '오프라인 저장이 끝나지 않았습니다. 인터넷에 연결해 다시 열면 이어서 받습니다' : light ? '오프라인 준비 완료. 데이터 절약 중이라 서울 지도는 가 본 곳만 저장합니다' : '오프라인 준비 완료. 인터넷 없이도 모든 코스를 달릴 수 있습니다';
  };
  const light = !!navigator.connection?.saveData;
  await worker.register('sw.js', { updateViaCache: 'none' });
  (await worker.ready).active.postMessage({ light });
  navigator.storage?.persist?.().catch(() => {}); // 공간이 모자라도 지우지 말아 달라고 한다
}
boot().catch((err) => {
  console.error(err);
  $('loading').textContent = location.protocol === 'file:' ? '파일을 바로 열면 실행되지 않습니다. README의 방법대로 서버로 열어 주세요.' : '불러오지 못했습니다. 새로고침해 주세요.';
});
