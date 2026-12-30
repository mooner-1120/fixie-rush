# 구워진 섹터에 한 단 높은 보도를 더한다: python seoul_curb.py assets/seoul
# 보도 = 큰길 둘레 - 모든 차도와 골목 어귀 - 자전거길 - 횡단보도 앞(턱 낮춤). 160m 칸마다 나눠 계산한다.
# walks: [칸 번호, 바깥 둘레, 구멍...], curbs: 차도와 맞닿은 턱(진행 방향의 오른쪽이 보도)
import json, math, os, sys
from multiprocessing import Pool
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import linemerge, unary_union
from shapely.strtree import STRtree

DIR = sys.argv[1]
INDEX = json.load(open(f'{DIR}/index.json'))
TILE, SIDE = 160, INDEX['cell'] * INDEX['sec']
N = int(SIDE // TILE)

def unpack(f):
    out = [(f[0] / 10, f[1] / 10)]
    x, z = f[0], f[1]
    for a, b in zip(f[2::2], f[3::2]): x += a; z += b; out.append((x / 10, z / 10))
    return out
def flat(pts):
    q = [(round(x * 10), round(z * 10)) for x, z in pts]
    out = list(q[0])
    for a, b in zip(q, q[1:]): out += [b[0] - a[0], b[1] - a[1]]
    return out
polys = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and not p.is_empty]

data = {}
for i in range(INDEX['nsx']):
    for j in range(INDEX['nsz']):
        if os.path.exists(f'{DIR}/{i}_{j}.json'): data[i, j] = json.load(open(f'{DIR}/{i}_{j}.json'))
road, walk, drop = [], [], []
for d in data.values():
    for kind, way, half, wide, name, deck, *f in d['roads']:
        if kind == 5 or len(f) < 4: continue
        g = LineString(unpack(f))
        road.append(g.buffer(half / 10, quad_segs=3))
        if wide: walk.append(g.buffer((half + wide) / 10, quad_segs=3))
    for u, v, way, half, kind, cut0, cut1, s0, s1, zebra, deck, *f in d['edges']:
        g = LineString(unpack(f))
        for k, at in ((1, cut0 / 10 + 2.2), (2, g.length - cut1 / 10 - 2.2)):
            if not zebra & k: continue
            p, q = g.interpolate(at - .5), g.interpolate(at + .5)
            a, w = math.atan2(q.y - p.y, q.x - p.x), half / 10 + 6
            drop.append(LineString([(p.x - math.sin(a) * w, p.y + math.cos(a) * w), (p.x + math.sin(a) * w, p.y - math.cos(a) * w)]).buffer(2.4, cap_style='flat'))
gone = road + drop
R, W, G = STRtree(road), STRtree(walk), STRtree(gone)

def tile(key):
    i, j, k = key
    x, z = INDEX['box'][0] + i * SIDE + k // N * TILE, INDEX['box'][1] + j * SIDE + k % N * TILE
    cell, near = box(x, z, x + TILE, z + TILE), box(x - 1, z - 1, x + TILE + 1, z + TILE + 1)
    over = [walk[n] for n in W.query(near, 'intersects')]
    if not over: return key, [], []
    cutters = [gone[n].intersection(near) for n in G.query(near, 'intersects')]
    w = unary_union([g.intersection(near) for g in over]).difference(unary_union(cutters))
    w = w.buffer(-.35, join_style='mitre').buffer(.35, join_style='mitre').simplify(.12).intersection(cell)
    lane = unary_union([road[n] for n in R.query(near, 'intersects')])
    shapely.prepare(lane)
    walks, curbs = [], []
    for p in polys(w):
        if p.area < 2: continue
        p = orient(p, 1)
        rings = [p.exterior, *[h for h in p.interiors if Polygon(h).area > .5]]
        walks.append([k, *[flat(list(r.coords)[:-1]) for r in rings]])
        for r in rings:
            run = []
            c = list(r.coords)
            for a, b in zip(c, c[1:]):
                m = Point((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
                if lane.dwithin(m, .45) and m.distance(cell.exterior) > .01: run = run or [a]; run.append(b)
                elif run: curbs.append(flat(run)); run = []
            if run: curbs.append(flat(run))
    return key, walks, curbs

if __name__ == '__main__':
    for d in data.values(): d['walks'], d['curbs'] = [], []
    with Pool() as pool:
        for (i, j, k), walks, curbs in pool.imap_unordered(tile, [(i, j, k) for i, j in data for k in range(N * N)], 32):
            data[i, j]['walks'] += walks; data[i, j]['curbs'] += curbs
    for (i, j), d in data.items():
        d['walks'].sort(); d['curbs'].sort()
        json.dump(d, open(f'{DIR}/{i}_{j}.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    n = [c for d in data.values() for c in d['curbs']]
    print('보도', sum(len(d['walks']) for d in data.values()), '턱', round(sum(LineString(unpack(c)).length for c in n) / 1000), 'km')
