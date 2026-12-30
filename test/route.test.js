import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DESTS } from '../src/city.js';
import { makeRouter } from '../src/route.js';

test('길 안내: 일방통행을 지키고, 꺾을 곳과 남은 거리를 알려 준다', () => {
  // 네모난 동네. 0-1-2는 동쪽 일방, 2-3은 남쪽, 0-4-3은 양방향으로 돌아가는 길
  const line = (u, v, way, a, b) => [u, v, way, 0, ...a.map((n) => n * 10), (b[0] - a[0]) * 10, (b[1] - a[1]) * 10];
  const find = makeRouter([line(0, 1, 1, [0, 0], [100, 0]), line(1, 2, 1, [100, 0], [200, 0]), line(2, 3, 0, [200, 0], [200, 100]), line(0, 4, 0, [0, 0], [0, 100]), line(4, 3, 0, [0, 100], [200, 100])]);
  const go = find(10, 1, Math.PI / 2, 200, 90);
  assert.ok(Math.abs(go.len - 280) < 2 && go.turns.length === 1, `${go.len} ${go.turns.length}`);
  const { turn } = go.track(110, 0);
  assert.ok(turn.dir === 'right' && Math.abs(turn.dist - 90) < 8, JSON.stringify(turn));
  assert.ok(Math.abs(go.track(200, 50).left - 40) < 2);
  assert.equal(go.i, go.pts.length - 1);
  assert.ok(go.track(100, 60).off > 50);
  const back = find(150, 0, -Math.PI / 2, 20, 0); // 바로 뒤지만 일방이라 돌아가야 한다
  assert.ok(back.len > 400, `${back.len}`);
});

test('길 안내: 서울의 목적지끼리 길이 이어진다', () => {
  const find = makeRouter(JSON.parse(readFileSync(new URL('../assets/seoul/route.json', import.meta.url))));
  for (const [i, a] of DESTS.entries()) for (const b of [DESTS[(i + 1) % DESTS.length], DESTS[(i + 7) % DESTS.length]]) {
    const r = find(...a.at, 0, ...b.at);
    const straight = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
    // 다리가 먼 곳은 많이 돌아간다. 뚝섬→코엑스는 원자료의 영동대교 북단이 끊겨 잠실대교로 건넌다
    assert.ok(r && r.len < straight * 2 + 3500, `${a.name}→${b.name} ${r?.len} / ${straight}`);
    const end = r.pts.at(-1);
    assert.ok(Math.hypot(end[0] - b.at[0], end[1] - b.at[1]) < 150, `${b.name} 끝이 멀다 ${end}`);
  }
});
