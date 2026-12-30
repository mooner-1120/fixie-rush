// 모든 소리를 WebAudio로 합성한다. 오디오 파일이 없다.
let ctx = null;
let master;
let fx; // 부딪힘, 안내음
let amb; // 바람, 바퀴, 비처럼 이어지는 소리
let musicBus;
let musicVol;
let noise;
const loops = {};
let muted = false;
export const VOLUMES = { all: '전체', music: '음악', sfx: '효과음', amb: '바람과 바퀴' };
const vol = { all: 80, music: 60, sfx: 80, amb: 60 };
const gain = (k) => (vol[k] / 80) ** 2; // 80이 기준 크기

function loop(name, type, freq, q) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(f).connect(g).connect(amb);
  src.start();
  loops[name] = { f, g, src };
}
const bus = (to) => { const g = ctx.createGain(); g.connect(to); return g; };

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  // 갑자기 큰 소리만 누른다. 문턱을 낮게 잡으면 브라우저가 전체를 키워 바람과 비가 잡음처럼 커진다
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -6; comp.knee.value = 4; comp.ratio.value = 12;
  comp.connect(ctx.destination);
  master = bus(comp);
  fx = bus(master);
  amb = bus(master);
  musicVol = bus(master);
  musicBus = bus(musicVol);
  musicBus.gain.value = 0;
  applyVolumes(0);
  // 고음이 옥타브마다 줄어드는 분홍 잡음. 고르게 센 흰 잡음보다 덜 쉭쉭거린다
  const n = ctx.sampleRate * 4;
  const tail = Math.floor(ctx.sampleRate / 4);
  const raw = new Float32Array(n + tail);
  let [b0, b1, b2] = [0, 0, 0];
  for (let i = 0; i < raw.length; i++) {
    const w = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
    raw[i] = (b0 + b1 + b2 + w * 0.1848) * 0.25;
  }
  noise = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < n; i++) { const k = Math.min(1, i / tail); d[i] = raw[i] * Math.sqrt(k) + (i < tail ? raw[n + i] * Math.sqrt(1 - k) : 0); } // 이음매를 겹쳐 틱 소리를 없앤다
  loop('wind', 'bandpass', 300, 0.5);
  loop('roll', 'lowpass', 200, 0.5);
  loop('skid', 'bandpass', 700, 1.6);
  loop('rain', 'bandpass', 1500, 0.4);
}

function applyVolumes(ease = 0.02) {
  if (!ctx) return;
  for (const [g, v] of [[master, muted ? 0 : gain('all') * 0.8], [musicVol, gain('music')], [fx, gain('sfx')], [amb, gain('amb')]]) if (ease) g.gain.setTargetAtTime(v, ctx.currentTime, ease); else g.gain.value = v;
}
export function setMuted(m) { muted = m; applyVolumes(); }
export function setVolumes(v) { Object.assign(vol, v); applyVolumes(); }

function tone(freq, dur, { type = 'sine', vol = 0.2, to = freq, at = 0, bus = fx, attack = 0.005 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(bus);
  o.start(t);
  o.stop(t + dur + 0.05);
}
function burst(dur, { freq = 1000, to = freq, q = 1, vol = 0.3, type = 'bandpass', at = 0, bus = fx, pan = 0 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  s.connect(f).connect(g).connect(p).connect(bus);
  s.start(t, Math.random());
  s.stop(t + dur + 0.05);
}

const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
export const sfx = {
  near(combo, tight, side) {
    burst(0.28, { freq: 900, to: 300, q: 1.2, vol: tight ? 0.9 : 0.55, pan: side * 0.7 });
    const n = 523 * 2 ** (SCALE[Math.max(0, Math.min(SCALE.length - 1, combo - 1))] / 12);
    tone(n, 0.22, { type: 'triangle', vol: 0.16 });
    if (tight) tone(n * 1.5, 0.28, { type: 'triangle', vol: 0.12, at: 0.06 });
  },
  // kind: 무엇에 부딪혔나, hard: 0~1 얼마나 세게
  crash(kind = 'car', hard = 1) {
    const k = 0.45 + hard * 0.55;
    burst(0.3 + hard * 0.2, { freq: 300, to: 70, type: 'lowpass', vol: 1.8 * k });
    tone(kind === 'ped' ? 90 : 125, 0.28, { to: 38, vol: 0.6 * k });
    if (kind === 'ped') return;
    if (kind === 'curb') { for (const f of [510, 1240]) tone(f, 0.3, { vol: 0.12 * k, type: 'triangle' }); return; } // 림이 턱을 찍는 소리
    burst(0.18, { freq: 1500, to: 500, q: 1.2, vol: 0.7 * k });
    if (kind !== 'wall') [[0, 830], [0.02, 1370], [0.05, 2090]].forEach(([at, f]) => tone(f, 0.22, { vol: 0.07 * k, at, type: 'triangle' })); // 찌그러지는 철판
    for (let i = 0; i < 3; i++) tone(1900 + i * 420, 0.05, { vol: 0.05 * k, at: 0.22 + i * 0.09, type: 'triangle' }); // 구르는 조각
  },
  scrape() { burst(0.2, { freq: 1300, to: 700, q: 1.5, vol: 0.7 }); },
  bite(k) { burst(0.09, { freq: 900, to: 520, q: 2, vol: 0.5 + k * 0.5 }); }, // 뒷바퀴가 잠기는 순간
  grab(k) { burst(0.07, { freq: 260, type: 'lowpass', vol: 0.6 + k * 0.6 }); tone(150, 0.07, { to: 85, vol: 0.18 }); }, // 다시 구르는 순간
  pickup() { [659, 880].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.2, at: i * 0.09 })); burst(0.12, { freq: 500, vol: 0.4 }); },
  cash() { [784, 988, 1318].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.2, at: i * 0.08 })); tone(2637, 0.5, { vol: 0.06, at: 0.24 }); },
  cone() { tone(300, 0.12, { to: 140, type: 'square', vol: 0.12 }); burst(0.1, { freq: 800, vol: 0.3 }); },
  horn(dist) { const vol = 0.16 / (1 + dist * 0.06); for (const f of [370, 466]) tone(f, 0.42, { type: 'sawtooth', vol, attack: 0.02 }); },
  door() { tone(1500, 0.05, { type: 'square', vol: 0.1 }); burst(0.12, { freq: 500, vol: 0.4, at: 0.03 }); },
  warn() { tone(980, 0.09, { type: 'square', vol: 0.09 }); tone(980, 0.09, { type: 'square', vol: 0.09, at: 0.13 }); },
  splash() { burst(0.45, { freq: 1600, to: 400, vol: 0.7 }); },
  hop() { burst(0.14, { freq: 500, to: 1500, vol: 0.22 }); },
  land() { burst(0.12, { freq: 240, type: 'lowpass', vol: 1.4 }); tone(110, 0.1, { to: 52, vol: 0.4 }); },
  boost() { burst(0.4, { freq: 400, to: 1800, vol: 0.25 }); },
  tick(go) { tone(go ? 1046 : 523, go ? 0.5 : 0.14, { type: 'triangle', vol: 0.3 }); },
  click() { tone(660, 0.05, { type: 'triangle', vol: 0.15 }); },
  win() { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.5, { type: 'triangle', vol: 0.22, at: i * 0.11 })); },
  lose() { [392, 349, 311, 233].forEach((f, i) => tone(f, 0.45, { type: 'triangle', vol: 0.2, at: i * 0.17 })); },
  stamp() { burst(0.12, { freq: 180, type: 'lowpass', vol: 1 }); tone(90, 0.15, { to: 50, vol: 0.5 }); },
};

// 배경 음악: 16분음표 시퀀서. 콤보가 쌓이면 악기가 늘어난다.
const BASS = [33, 0, 33, 0, 36, 0, 33, 31, 0, 33, 0, 33, 28, 0, 31, 0];
const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 67], [52, 55, 59, 64]];
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
let nextT = 0;
let stepN = 0;
const shift = [0, -4, -2, -5];

// 노면마다 바퀴 소리의 [음높이, 빠를 때 높아지는 만큼, 크기]
const SURFACE = { asphalt: [150, 180, 0.11], block: [240, 220, 0.17], wet: [420, 700, 0.13], snow: [380, 260, 0.17] };
const SEAM = 0.62; // 보도블록 이음매 간격(m)
let rolled = 0;
let lastT = 0;

export function updateAudio({ v = 0, skidding = false, long = false, playing = false, combo = 0, sprinting = false, urgent = false, resisting = false, rain = false, calm = false, surface = 'asphalt', air = false }) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const set = (p, val) => p.setTargetAtTime(val, t, 0.06);
  const k = Math.min(1, v / 20);
  const [low, rise, loud] = SURFACE[surface];
  set(loops.wind.g.gain, playing ? k * k * 0.13 : 0);
  set(loops.wind.f.frequency, 220 + k * 320);
  set(loops.roll.g.gain, playing && !air && !skidding ? Math.sqrt(k) * loud : 0);
  set(loops.roll.f.frequency, low + k * rise);
  const grip = { wet: 0.5, snow: 0.45 }[surface] || 1; // 젖거나 눈 쌓인 길에서는 끽 소리 대신 낮게 쓸린다
  set(loops.skid.g.gain, playing && skidding ? (0.25 + k * 0.45) * (long ? 0.55 : 1) : playing && resisting ? 0.08 : 0);
  set(loops.skid.f.frequency, skidding ? (560 + k * 520) * grip : 330);
  set(loops.rain.g.gain, playing && rain ? 0.055 : 0);
  rolled += playing && surface === 'block' && !air && !skidding ? v * Math.min(0.1, Math.max(0, t - lastT)) : 0;
  lastT = t;
  if (rolled > SEAM) { rolled %= SEAM; burst(0.035, { freq: 210, type: 'lowpass', vol: 0.2 + k * 0.3, bus: amb }); }
  set(musicBus.gain, playing ? 0.95 : 0);
  if (!playing) { nextT = 0; stepN = 0; return; }
  if (nextT < t) nextT = t + 0.05;
  const len = 60 / (urgent ? 152 : calm ? 112 : 136) / 4;
  while (nextT < t + 0.12) {
    const at = nextT - t;
    const i = stepN % 16;
    const bar = Math.floor(stepN / 16) % 4;
    if (i % (calm ? 8 : 4) === 0) tone(130, 0.16, { to: 42, vol: 0.6, at, bus: musicBus });
    if (i % 8 === 4) burst(0.13, { freq: 1500, q: 0.7, vol: 0.6, at, bus: musicBus });
    if (i % 2 === 0) burst(0.04, { freq: 8000, type: 'highpass', vol: i % 4 === 2 ? 0.3 : 0.14, at, bus: musicBus });
    if (BASS[i]) tone(hz(BASS[i] + shift[bar] + 12), len * 1.7, { type: 'sawtooth', vol: 0.15, at, bus: musicBus });
    if ((combo >= 3 || calm) && i % 2 === 0) tone(hz(CHORDS[bar][(stepN >> 1) % 4] + 12), len * 1.6, { type: 'triangle', vol: 0.13, at, bus: musicBus });
    if ((combo >= 7 || sprinting) && i % 4 === 2) for (const m of CHORDS[bar]) tone(hz(m), len * 1.4, { type: 'square', vol: 0.03, at, bus: musicBus });
    stepN++;
    nextT += len;
  }
}
