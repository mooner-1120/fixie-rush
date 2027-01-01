// 친구와 함께: 브라우저끼리 곧바로 잇는다(WebRTC). PeerJS의 무료 중개 서버는 서로를 찾을 때만 쓴다.
// 방장이 가운데에서 모두의 소식을 나른다. 방장은 0번, 친구는 1번부터다.
import { MODES, ORDERS } from './sim.js';
import { PARTS } from './bike.js';
import { SPOTS } from './city.js';
import { SKIES } from './garage.js';

export const ROOM = 4; // 방장까지
const PREFIX = 'fixie-rush-';
const NUMS = { v: 60, crank: 1e7, steer: 3, lean: 2, wheel: 1, air: 5, rise: 20, crash: 1, side: 1, flat: 1 };
const FLAGS = ['stand', 'back', 'hands', 'skid', 'long', 'resist', 'dark'];
const RESTS = [null, 'ready', 'win', 'fail'];

// ---------- 보내고 받는 자세. 남이 보낸 값은 모두 확인하고 쓴다 ----------
const num = (v, max) => (Number.isFinite(v) ? Math.max(-max, Math.min(max, v)) : undefined);
const short = (v) => (Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
export const packPose = (pose, root, s, place) => ({ t: 'pose', place, s: short(s), at: [...root.position.toArray(), ...root.quaternion.toArray()].map(short), n: Object.keys(NUMS).map((k) => short(pose[k])), f: FLAGS.map((k) => +!!pose[k]), r: RESTS.indexOf(pose.rest) });
export function readPose(m) {
  if (!Array.isArray(m.at) || m.at.length !== 7 || !m.at.every(Number.isFinite) || !Array.isArray(m.n) || !Array.isArray(m.f) || !Number.isFinite(m.s)) return null;
  const pose = { rest: RESTS[m.r] || null };
  Object.keys(NUMS).forEach((k, i) => { pose[k] = num(m.n[i], NUMS[k]); });
  for (const k of ['v', 'crank', 'steer', 'lean', 'wheel', 'air', 'rise', 'crash']) pose[k] ??= 0;
  for (const k of ['v', 'wheel', 'air', 'crash']) pose[k] = Math.max(0, pose[k]);
  FLAGS.forEach((k, i) => { pose[k] = !!m.f[i]; });
  return { pose, at: m.at, s: m.s, place: String(m.place) };
}
export const readLook = (look) => (look && Object.keys(PARTS).every((k) => Object.hasOwn(PARTS[k], look[k])) ? Object.fromEntries(Object.keys(PARTS).map((k) => [k, look[k]])) : null);
export const readName = (name, slot) => (typeof name === 'string' && name.trim().slice(0, 8)) || (slot ? `친구 ${slot}` : '방장');
export function readCourse(c) {
  const ok = c && Object.hasOwn(MODES, c.mode) && ORDERS[c.order] && SPOTS.some((o) => o.id === c.spot) && Object.hasOwn(SKIES, c.sky) && [0, 1, 2].includes(c.stroll) && Number.isInteger(c.seed);
  return ok ? { mode: c.mode, order: c.order, spot: c.spot, sky: c.sky, stroll: c.stroll, seed: c.seed } : null;
}

export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) => 'abcdefghjkmnpqrstuvwxyz23456789'[v % 31]).join('');
export const codeIn = (hash) => /^#room=([a-z0-9]{8})$/.exec(hash)?.[1] || null;

// 가운데에서 나르는 일. 연결 방법과 상관없어 따로 시험한다. on(from, m)으로 받은 것을 알린다
export function makeHub(on) {
  const conns = new Map();
  const last = new Map(); // 늦게 온 친구에게 알려 줄 소식: 누가 있는지, 지금 코스
  const post = (m, but) => { for (const [slot, c] of conns) if (slot !== but) c.send(m); };
  return {
    conns,
    send(m) { const out = { ...m, from: 0 }; if (m.t === 'hi' || m.t === 'course') last.set(m.t, out); post(out); },
    join(conn) {
      const slot = Array.from({ length: ROOM - 1 }, (_, i) => i + 1).find((i) => !conns.has(i));
      if (!slot) { conn.send({ t: 'full' }); return null; }
      conns.set(slot, conn);
      conn.send({ t: 'you', slot });
      for (const m of last.values()) conn.send(m);
      return {
        slot,
        // 친구가 보낼 수 있는 것은 자기 소개, 자세, 완주 기록뿐이다
        take(m) {
          if (!['hi', 'pose', 'done'].includes(m?.t)) return;
          const out = { ...m, from: slot };
          if (m.t === 'hi') last.set(slot, out);
          post(out, slot);
          on(slot, out);
        },
        leave() {
          if (conns.get(slot) !== conn) return;
          conns.delete(slot); last.delete(slot);
          post({ t: 'bye', from: slot });
          on(slot, { t: 'bye', from: slot });
        },
      };
    },
  };
}

// 방을 만들거나(code 없이) 들어간다. on(from, m): 친구의 소식, state(이름): open, lost, full, none, closed
export async function enter(code, on, state) {
  await import('../vendor/peerjs.js');
  const host = !code;
  const room = code || newCode();
  const peer = new window.Peer(PREFIX + (host ? room : `${room}-${newCode()}`), { debug: 0 });
  let ended = false;
  let opened = false;
  const end = (why) => { if (ended) return; ended = true; clearTimeout(timer); peer.destroy(); if (why) state(why); };
  const timer = setTimeout(() => end('lost'), 20000); // 방화벽에 막히면 아무 소식도 오지 않는다
  const ready = () => { if (!opened) { opened = true; clearTimeout(timer); state('open'); } };
  let hub;
  let up;
  peer.on('error', (e) => { if (e.type === 'peer-unavailable') end('none'); else if (!opened) end('lost'); });
  if (host) {
    hub = makeHub(on);
    peer.on('open', ready);
    // 링크를 보내려고 다른 앱에 다녀오면 중개 서버와 끊긴다. 다시 이어야 친구가 들어올 수 있다
    peer.on('disconnected', () => { if (!ended && opened) setTimeout(() => { if (!ended && peer.disconnected && !peer.destroyed) peer.reconnect(); }, 2000); });
    peer.on('connection', (c) => c.on('open', () => {
      const seat = hub.join(c);
      if (!seat) { setTimeout(() => c.close(), 1000); return; }
      c.on('data', seat.take);
      c.on('close', seat.leave);
      c.on('error', seat.leave);
    }));
  } else {
    peer.on('open', () => {
      up = peer.connect(PREFIX + room, { serialization: 'json' });
      up.on('data', (m) => {
        if (m?.t === 'full') end('full');
        else if (m?.t === 'you') { ready(); on(0, m); }
        else if (Number.isInteger(m?.from) && m.from >= 0 && m.from < ROOM) on(m.from, m);
      });
      up.on('close', () => end(opened ? 'closed' : 'lost'));
      up.on('error', () => end(opened ? 'closed' : 'lost'));
    });
  }
  return { host, room, send: (m) => { if (!ended) { if (host) hub.send(m); else if (up?.open) up.send(m); } }, leave: () => end() };
}
