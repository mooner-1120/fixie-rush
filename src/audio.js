// 모든 소리를 WebAudio로 합성한다. 오디오 파일이 없다.
let ctx = null;
let master;
let musicBus;
let noise;
const loops = {};
let muted = false;

function loop(name, type, freq, q) {
  const src = ctx.createBufferSource();
  src.buffer = noise;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(f).connect(g).connect(master);
  src.start();
  loops[name] = { f, g, src };
}

export function initAudio() {
  if (ctx) { ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0;
  musicBus.connect(master);
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  loop('wind', 'bandpass', 500, 0.6);
  loop('chain', 'bandpass', 3200, 6);
  loop('skid', 'bandpass', 1500, 3.5);
  loop('rain', 'highpass', 2600, 0.4);
  loop('traffic', 'lowpass', 160, 0.7);
}

export function setMuted(m) {
  muted = m;
  if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.02);
}

function tone(freq, dur, { type = 'sine', vol = 0.2, to = freq, at = 0, bus = master, attack = 0.005 } = {}) {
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
function burst(dur, { freq = 1000, to = freq, q = 1, vol = 0.3, type = 'bandpass', at = 0, bus = master, pan = 0 } = {}) {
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
    burst(0.28, { freq: 900, to: 300, q: 1.2, vol: tight ? 0.5 : 0.3, pan: side * 0.7 });
    const n = 523 * 2 ** (SCALE[Math.max(0, Math.min(SCALE.length - 1, combo - 1))] / 12);
    tone(n, 0.22, { type: 'triangle', vol: 0.16 });
    if (tight) tone(n * 1.5, 0.28, { type: 'triangle', vol: 0.12, at: 0.06 });
  },
  crash() {
    burst(0.45, { freq: 260, to: 80, type: 'lowpass', vol: 1 });
    burst(0.25, { freq: 3200, to: 900, q: 2, vol: 0.35 });
    tone(120, 0.3, { to: 40, vol: 0.5 });
    [2100, 2750, 3400].forEach((f, i) => tone(f, 0.25, { vol: 0.05, at: 0.04 * i, type: 'square' }));
  },
  scrape() { burst(0.22, { freq: 2600, to: 1500, q: 4, vol: 0.5 }); },
  cone() { tone(300, 0.12, { to: 140, type: 'square', vol: 0.12 }); burst(0.1, { freq: 800, vol: 0.3 }); },
  horn(dist) { const vol = 0.16 / (1 + dist * 0.06); for (const f of [370, 466]) tone(f, 0.42, { type: 'sawtooth', vol, attack: 0.02 }); },
  door() { tone(1500, 0.05, { type: 'square', vol: 0.1 }); burst(0.12, { freq: 500, vol: 0.4, at: 0.03 }); },
  warn() { tone(980, 0.09, { type: 'square', vol: 0.09 }); tone(980, 0.09, { type: 'square', vol: 0.09, at: 0.13 }); },
  splash() { burst(0.45, { freq: 2600, to: 500, vol: 0.35 }); },
  hop() { burst(0.14, { freq: 500, to: 1500, vol: 0.22 }); },
  land() { burst(0.1, { freq: 220, type: 'lowpass', vol: 0.8 }); tone(110, 0.09, { to: 60, vol: 0.3 }); },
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

export function updateAudio({ v = 0, skidding = false, playing = false, combo = 0, sprinting = false, urgent = false, resisting = false, rain = false, calm = false }) {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const set = (p, val) => p.setTargetAtTime(val, t, 0.06);
  const k = Math.min(1, v / 20);
  set(loops.wind.g.gain, playing ? k * k * 0.3 : 0);
  set(loops.wind.f.frequency, 300 + k * 900);
  set(loops.chain.g.gain, playing && !skidding ? k * 0.045 : 0);
  set(loops.chain.src.playbackRate, 0.6 + k);
  set(loops.skid.g.gain, skidding ? 0.12 + k * 0.4 : resisting ? 0.07 + Math.sin(t * 30) * 0.05 : 0);
  set(loops.skid.f.frequency, skidding ? 900 + k * 1300 : 420);
  set(loops.rain.g.gain, rain ? 0.09 : 0);
  set(loops.traffic.g.gain, playing ? 0.22 : 0.08);
  set(musicBus.gain, playing ? 0.55 : 0);
  if (!playing) { nextT = 0; stepN = 0; return; }
  if (nextT < t) nextT = t + 0.05;
  const len = 60 / (urgent ? 152 : calm ? 112 : 136) / 4;
  while (nextT < t + 0.12) {
    const at = nextT - t;
    const i = stepN % 16;
    const bar = Math.floor(stepN / 16) % 4;
    if (i % (calm ? 8 : 4) === 0) tone(130, 0.16, { to: 42, vol: 0.6, at, bus: musicBus });
    if (i % 8 === 4) burst(0.13, { freq: 1900, q: 0.7, vol: 0.32, at, bus: musicBus });
    if (i % 2 === 0) burst(0.04, { freq: 8000, type: 'highpass', vol: i % 4 === 2 ? 0.16 : 0.07, at, bus: musicBus });
    if (BASS[i]) tone(hz(BASS[i] + shift[bar] + 12), len * 1.7, { type: 'sawtooth', vol: 0.15, at, bus: musicBus });
    if ((combo >= 3 || calm) && i % 2 === 0) tone(hz(CHORDS[bar][(stepN >> 1) % 4] + 12), len * 1.6, { type: 'triangle', vol: 0.13, at, bus: musicBus });
    if ((combo >= 7 || sprinting) && i % 4 === 2) for (const m of CHORDS[bar]) tone(hz(m), len * 1.4, { type: 'square', vol: 0.03, at, bus: musicBus });
    stepN++;
    nextT += len;
  }
}
