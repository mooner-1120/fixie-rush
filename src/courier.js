// 서울 배달: 가게에서 받아 다른 동네로 건넨다. 늦어도 끝나지 않고 덜 받을 뿐이다. 화면을 모르는 순수 로직이다.
const MENU = [['황금 국밥', '국밥 2'], ['번개 분식', '떡볶이 2, 튀김 1'], ['새벽 김밥', '김밥 4줄'], ['한입 만두', '만두 3판'], ['골목 칼국수', '칼국수 2'], ['왕십리 곱창', '곱창 2인분'], ['첫눈 카페', '라테 3'], ['모퉁이 빵집', '소금빵 6'], ['단골 치킨', '치킨 1, 무 2'], ['을지 냉면', '냉면 3'], ['소문난 족발', '족발 1'], ['오후 네시 커피', '아메리카노 4']];
const BANDS = [[500, 1100], [1100, 2000], [2000, 3600]]; // 가게에서 손님까지 곧은 거리(m)
export const REACH = 11; // 이 안에서 서면 받거나 건넨다
const STOPPED = 2; // m/s
const BUMP = 25; // 한 번 넘어질 때 깎이는 음식 상태(%)
const won = (v) => Math.round(v / 100) * 100;

// stops: [x, z, 길 이름], find: route.js의 길 찾기
export function makeShift(stops, find, rand = Math.random) {
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const far = (o, x, z) => Math.hypot(o[0] - x, o[1] - z);
  return {
    job: null, done: 0, earned: 0,
    offers(b) {
      // 곧은 거리로 추린 뒤 실제로 달릴 거리가 짧은 가게를 남긴다. 강변과 일방통행 길에서는 둘이 크게 다르다
      const near = stops.map((o) => [far(o, b.px, b.pz), o]).filter(([d]) => d > 60).sort((p, q) => p[0] - q[0]).slice(0, 16)
        .map(([, o]) => ({ o, come: find(b.px, b.pz, b.h, o[0], o[1])?.len })).filter((c) => c.come).sort((p, q) => p.come - q.come).slice(0, 8);
      if (!near.length) return [];
      const used = new Set();
      return BANDS.flatMap(([min, max]) => {
        for (let k = 0; k < 14; k++) { // 강 건너처럼 너무 돌아가는 곳은 다시 뽑는다
          const { o: from, come } = pick(near);
          const to = pick(stops.filter((o) => far(o, from[0], from[1]) > min && far(o, from[0], from[1]) < max));
          const [shop, food] = pick(MENU);
          if (!to || used.has(shop) || used.has(from) || used.has(to)) continue;
          const way = find(from[0], from[1], 0, to[0], to[1]);
          if (!way || way.len > max * 1.7) continue;
          for (const o of [shop, from, to]) used.add(o);
          const pay = won(2000 + way.len * 1.4 + come * 0.5);
          return [{ shop, food, from: from.slice(0, 2), to: to.slice(0, 2), road: to[2], come, len: way.len, pay, tip: won(pay * 0.6), limit: Math.round(way.len / 8 + 25) }];
        }
        return [];
      });
    },
    accept(o) { this.job = { ...o, carrying: false, intact: 100, left: o.limit }; },
    drop() { this.job = null; },
    // 지금 가야 할 곳
    get goal() { const j = this.job; return j && (j.carrying ? { name: j.road, at: j.to } : { name: j.shop, at: j.from }); },
    // 지금 건네면 받을 돈. 시간이 4분의 1 넘게 남고 음식이 멀쩡하면 팁을 다 받는다
    worth() { const j = this.job; return j.pay + won(j.tip * Math.max(0, Math.min(1, j.left / (j.limit * 0.25))) * (j.intact / 100)); },
    // 넘어진 순간에 부른다
    spill() { const j = this.job; if (!j?.carrying || !j.intact) return false; j.intact = Math.max(0, j.intact - BUMP); return true; },
    step(b, dt) {
      const j = this.job;
      if (!j) return null;
      if (j.carrying) j.left -= dt;
      const [x, z] = this.goal.at;
      if (Math.hypot(b.px - x, b.pz - z) > REACH || b.v > STOPPED || b.stun > 0) return null;
      if (!j.carrying) { j.carrying = true; return { type: 'pickup', job: j }; }
      const pay = this.worth();
      this.done++;
      this.earned += pay;
      this.job = null;
      return { type: 'deliver', job: j, pay, tip: pay - j.pay };
    },
  };
}
