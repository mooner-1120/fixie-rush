// 천 시뮬레이션: 점을 격자로 엮고 서로의 거리를 지키게 한다(베를레 적분). 첫 줄은 붙잡혀 있다
export function makeCloth(cols, rows, width, length) {
  const n = cols * rows;
  const p = new Float64Array(n * 3);
  const old = new Float64Array(n * 3);
  const [dx, dy] = [width / (cols - 1), length / (rows - 1)];
  const links = []; // 매 프레임 수천 번 도는 곳이라 배열 하나에 네 칸씩 편다
  const link = (a, b, rest, k) => links.push(a * 3, b * 3, rest, k);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c;
    if (c + 1 < cols) link(i, i + 1, dx, 1);
    if (r + 1 < rows) link(i, i + cols, dy, 1);
    if (c + 1 < cols && r + 1 < rows) { link(i, i + cols + 1, Math.hypot(dx, dy), 0.5); link(i + 1, i + cols, Math.hypot(dx, dy), 0.5); }
    if (r + 2 < rows) link(i, i + cols * 2, dy * 2, 0.12); // 접히지 않게 버티는 힘
    if (c + 2 < cols) link(i, i + 2, dx * 2, 0.3);
  }
  let first = true;
  const SUB = 2;
  // pins: 첫 줄 점들의 자리, wind(i, axis): 그 점에 부는 바람(m/s), push(p, i): 몸 안으로 들어간 점을 밖으로 옮긴다
  function step(dt, pins, wind, push, lay = [0, -1, 0]) {
    if (first) { // 붙잡힌 자리에서 lay 쪽으로 펼친 채 시작한다
      first = false;
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = old[i * 3 + k] = pins[i % cols][k] + lay[k] * Math.floor(i / cols) * dy;
    }
    const h = dt / SUB;
    for (let s = 0; s < SUB; s++) {
      for (let i = cols; i < n; i++) {
        const a = i * 3;
        const l = (i % cols ? i - 1 : i) * 3;
        const r = (i % cols < cols - 1 ? i + 1 : i) * 3;
        const u = a - cols * 3;
        // 천의 면이 향한 쪽으로 바람을 세게 받는다
        const [ax, ay, az] = [p[r] - p[l], p[r + 1] - p[l + 1], p[r + 2] - p[l + 2]];
        const [bx, by, bz] = [p[a] - p[u], p[a + 1] - p[u + 1], p[a + 2] - p[u + 2]];
        let [nx, ny, nz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
        const m = Math.hypot(nx, ny, nz) || 1;
        nx /= m; ny /= m; nz /= m;
        const [vx, vy, vz] = [wind(i, 0) - (p[a] - old[a]) / h, wind(i, 1) - (p[a + 1] - old[a + 1]) / h, wind(i, 2) - (p[a + 2] - old[a + 2]) / h];
        const f = (vx * nx + vy * ny + vz * nz) * 7;
        const acc = [f * nx + vx * 2.4, f * ny + vy * 2.4 - 9.8, f * nz + vz * 2.4];
        for (let k = 0; k < 3; k++) { const x = p[a + k]; p[a + k] += x - old[a + k] + acc[k] * h * h; old[a + k] = x; }
      }
      for (let it = 0; it < 8; it++) {
        for (let i = 0; i < cols; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = old[i * 3 + k] = pins[i][k];
        for (let j = 0; j < links.length; j += 4) {
          const a = links[j], b = links[j + 1];
          const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2];
          const d = Math.sqrt(x * x + y * y + z * z) || 1e-6;
          const wa = a < cols * 3 ? 0 : 1, wb = b < cols * 3 ? 0 : 1;
          if (!wa && !wb) continue;
          const g = (((d - links[j + 2]) / d) * links[j + 3]) / (wa + wb);
          p[a] += x * g * wa; p[a + 1] += y * g * wa; p[a + 2] += z * g * wa;
          p[b] -= x * g * wb; p[b + 1] -= y * g * wb; p[b + 2] -= z * g * wb;
        }
        if (push && it % 4 === 3) for (let i = cols; i < n; i++) push(p, i * 3);
      }
    }
  }
  return { p, n, step };
}
