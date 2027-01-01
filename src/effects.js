// 번 돈으로 사는 효과. 값은 원
const RAINBOW = ['#ff4d4d', '#ff9f1c', '#ffe14d', '#3ddc84', '#3aa0ff', '#a66bff'];
export const EFFECTS = {
  // 달릴 때 뒤로 흘러간다. 크기가 음수면 꽃잎, 10을 넘으면 둥근 알갱이(fx.js)
  trail: {
    none: { name: '없음' },
    spark: { name: '별가루', price: 8000, colors: ['#ffe27a', '#ffffff'], rate: 46, size: 0.15, up: 0.4 },
    petal: { name: '벚꽃', price: 12000, colors: ['#ffb7cd', '#ff8fb1', '#ffe3ec'], rate: 30, size: -0.15, up: 0.3, life: 1 },
    bubble: { name: '비눗방울', price: 18000, colors: ['#bfeaff', '#e6d4ff', '#ffffff'], rate: 18, size: 10.1, up: 0.9, life: 1.1, alpha: 0.6 },
    flame: { name: '불꽃', price: 30000, colors: ['#ff5a1f', '#ffb02e', '#ffe98a'], rate: 70, size: 0.23, grow: -0.28, up: 1.1, life: 0.55, alpha: 0.75, low: true },
    rainbow: { name: '무지개', price: 45000, colors: RAINBOW, rate: 130, size: 0.19, up: 0, life: 0.75, alpha: 0.6, bands: true },
  },
  smoke: {
    white: { name: '하양', colors: ['#f3efe9'] },
    pink: { name: '분홍', price: 10000, colors: ['#ff8fb1'] },
    blue: { name: '파랑', price: 10000, colors: ['#4aa8ff'] },
    gold: { name: '금빛', price: 24000, colors: ['#ffc21a', '#ffe9a3'] },
    rainbow: { name: '무지개', price: 40000, colors: RAINBOW },
  },
  burst: {
    none: { name: '없음' },
    confetti: { name: '색종이', price: 10000, colors: RAINBOW, n: 36, size: -0.16, g: 4, life: 1.3 },
    star: { name: '별', price: 20000, colors: ['#ffe27a', '#ffffff', '#ffc21a'], n: 50, size: 0.17, g: 2, life: 0.9 },
    firework: { name: '불꽃놀이', price: 42000, colors: RAINBOW, n: 90, size: 10.07, g: 1.5, life: 1.2, ring: true },
  },
};

const any = (a) => a[Math.floor(Math.random() * a.length)];
const wide = (w) => (Math.random() - 0.5) * w;
export const smokeColor = (look) => any(EFFECTS.smoke[look.smoke].colors);

// 뒷바퀴 자리 at에서 바퀴 높이 사이로 흘린다. flow는 알갱이가 실려 가는 속도, side는 오른쪽 방향
export function emitTrail(fx, look, at, flow, side, dt) {
  const o = EFFECTS.trail[look.trail];
  if (!o.colors) return;
  for (let n = o.rate * dt; n > 0; n--) {
    if (Math.random() >= n) continue;
    const i = Math.floor(Math.random() * o.colors.length);
    const high = o.bands ? 0.95 - i * 0.13 : o.low ? 0.05 + Math.random() * 0.25 : 0.1 + Math.random() * 0.8;
    const off = o.bands ? 0 : wide(0.35);
    fx.spawn([at[0] + side[0] * off, at[1] + high, at[2] + side[2] * off], [flow[0] + (o.bands ? 0 : wide(0.9)), o.up + (o.bands ? 0 : wide(0.5)), flow[2] + (o.bands ? 0 : wide(0.9))], o.colors[i], { life: o.life || 0.7, size: o.size, grow: o.grow || 0, alpha: o.alpha || 1 });
  }
}

export function emitBurst(fx, look, at, flow) {
  const o = EFFECTS.burst[look.burst];
  for (let i = 0; i < (o.n || 0); i++) {
    const a = Math.random() * Math.PI * 2;
    const up = o.ring ? Math.random() * 2 - 1 : Math.random();
    const r = o.ring ? Math.sqrt(1 - up * up) * 3.4 : 1 + Math.random() * 1.8;
    fx.spawn([at[0], at[1] + (o.ring ? 1.5 : 0.5), at[2]], [flow[0] + Math.cos(a) * r, o.ring ? up * 3.4 : 1.5 + up * 3, flow[2] + Math.sin(a) * r], any(o.colors), { life: o.life, size: o.size, g: o.g, alpha: 1 });
  }
}
