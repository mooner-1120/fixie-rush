# 서울 지도 굽기: seoul_get.py가 받은 Overture Maps parquet과 AWS 지형 타일을 1.28km 섹터별 파일로 줄인다.
# assets/seoul/index.json(전체에 하나)과 <i>_<j>.json(섹터마다 하나)을 쓴다.
# 쓰는 법: python tools/seoul_bake.py <parquet 폴더> assets/seoul   (pyarrow shapely numpy pillow scipy 필요)
import sys, os, math, json, io, time, urllib.request, collections
from concurrent.futures import ThreadPoolExecutor
import numpy as np, shapely, pyarrow.parquet as pq
from shapely.geometry import LineString, Polygon, Point, box
import shapely.affinity
from shapely.ops import unary_union
from shapely.strtree import STRtree
from scipy.ndimage import gaussian_filter, minimum_filter, map_coordinates
from PIL import Image
SRC, OUT = sys.argv[1:3]
LON, LAT = 126.99, 37.565
KX, KZ = 111320 * math.cos(math.radians(LAT)), 110990
CELL, SEC = 20, 64  # 높이 격자(m), 섹터 한 변의 칸 수
NSX, NSZ = 14, 9
T0 = time.time()
say = lambda *a: print(round(time.time() - T0), *a, flush=True)
def xz(lon, lat): return (np.asarray(lon) - LON) * KX, -(np.asarray(lat) - LAT) * KZ
x0, z0 = map(float, xz(126.9005, 37.5925))
x0, z0 = round(x0), round(z0)
SIDE = CELL * SEC
x1, z1 = x0 + NSX * SIDE, z0 + NSZ * SIDE
AREA = box(x0, z0, x1, z1)
sector = lambda x, z: (min(NSX - 1, max(0, int((x - x0) // SIDE))), min(NSZ - 1, max(0, int((z - z0) // SIDE))))
cells = {(i, j): box(x0 + i * SIDE, z0 + j * SIDE, x0 + (i + 1) * SIDE, z0 + (j + 1) * SIDE) for i in range(NSX) for j in range(NSZ)}
SECS = {k: collections.defaultdict(list) for k in cells}
def spread(g):  # 모양이 걸친 섹터마다 잘라 낸 조각
    a, b, c, d = g.bounds
    (i0, j0), (i1, j1) = sector(a, b), sector(c, d)
    for i in range(i0, i1 + 1):
        for j in range(j0, j1 + 1):
            q = g if i0 == i1 and j0 == j1 and AREA.contains(g) else g.intersection(cells[i, j])
            if not q.is_empty: yield (i, j), q
# 자료에 다른 나라 말로만 적힌 큰길
KO = {'Nodeul-ro': '노들로', 'Dongil-ro': '동일로', 'silnice Sjednocení': '통일로', '仙遊路': '선유로', 'Gamasan-ro': '가마산로', 'Puente Banpo': '반포대교', 'Dongho Bridge': '동호대교', '東湖大橋': '동호대교', '永東大橋': '영동대교'}
def rows(t):
    for r in pq.read_table(f'{SRC}/{t}.parquet').to_pylist():
        r['g'] = shapely.transform(shapely.from_wkb(r['geometry']), lambda p: np.stack(xz(p[:, 0], p[:, 1]), 1))
        n = r['names'] or {}
        r['n'] = next((v for v in (n.get('primary'), dict(n.get('common') or []).get('ko')) if v and any('가' <= ch <= '힣' for ch in v)), KO.get(n.get('primary'), ''))
        yield r
def zone(w, e, s, n): a, b = xz(w, s); c, d = xz(e, n); return box(a, d, c, b)
polys = lambda g: [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']
dm = lambda v: int(round(v * 10))
def flat(pts):  # 첫 점과 그다음부터의 차이를 0.1m 정수로
    q = [(dm(x), dm(z)) for x, z in pts]
    out = list(q[0])
    for a, b in zip(q, q[1:]): out += [b[0] - a[0], b[1] - a[1]]
    return out

# ---- 건물
SKIP = {'roof', 'shelter', 'parking_shelter'}
builds = []
for r in rows('building'):
    if r['is_underground'] or r['class'] in SKIP or (r['min_height'] or 0) > 2 or r['n'] in ('남산서울타워', '롯데월드타워'): continue
    for p in polys(r['g']):
        if p.area > 14 and AREA.contains(p.centroid): builds.append([p, r])
tree = STRtree([b[0] for b in builds])

# ---- 도로
SPEC = {
    'motorway': (6, 12, 9, 0), 'trunk': (6, 12, 9, 0),  # 반폭 최소, 최대(양방향), 최대(일방), 보도 폭
    'primary': (6.6, 14, 9, 4), 'secondary': (5, 10.5, 7, 3), 'tertiary': (3.4, 7, 5, 2.4), 'unclassified': (2.6, 4.5, 3.5, 0), 'residential': (2, 3.6, 3, 0),
    'living_street': (2, 3.6, 3, 0), 'service': (1.7, 3, 2.6, 0), 'pedestrian': (2, 4.5, 4.5, 0), 'path': (1.1, 1.3, 1.3, 0), 'track': (1.5, 2, 2, 0), 'footway': (1, 1.2, 1.2, 0), 'cycleway': (1.1, 1.4, 1.4, 0)}
KIND = {'motorway': 0, 'trunk': 0, 'primary': 0, 'secondary': 1, 'tertiary': 2, 'pedestrian': 4, 'path': 5, 'track': 5, 'footway': 5, 'cycleway': 5}
flag = lambda r, f: any(f in (x['values'] or []) and not x['between'] for x in r['road_flags'] or [])
part = lambda r, f: any(f in (x['values'] or []) for x in r['road_flags'] or [])
names, roads, nodes = [''], [], {}
water = []
for r in rows('water'):
    if 'Polygon' in r['g'].geom_type and r['class'] != 'swimming_pool': water.append(r['g'].buffer(0).intersection(AREA.buffer(300)))
W_ = unary_union(water)
RIVER = unary_union([p for p in polys(W_.buffer(-12).buffer(12)) if p.area > 20000])  # 다리를 놓을 만큼 넓은 물
shapely.prepare(RIVER)
segs, joint = [], []  # joint: 그리지는 않지만 길찾기에서 길을 잇는 보도와 짧은 토막
for r in rows('segment'):
    c = r['class']
    if r['subtype'] != 'road' or c not in SPEC or part(r, 'is_tunnel') or flag(r, 'is_indoor') or flag(r, 'is_under_construction') or not r['g'].intersects(AREA): continue
    if c == 'footway' and r['subclass'] in ('sidewalk', 'crosswalk'):
        r.update(kind=5, way=0, half=1, walk=0); joint.append(r); continue
    if c == 'service' and r['subclass'] == 'parking_aisle': continue
    if c in ('motorway', 'trunk') and part(r, 'is_bridge') and r['g'].intersection(RIVER).length < 30: continue  # 도심 위로 지나는 고가는 뺀다
    segs.append(r)
say('도로', len(segs))
main = [r for r in segs if KIND.get(r['class'], 3) <= 2]
mtree = STRtree([r['g'] for r in main])
for r in segs:
    g, c = r['g'], r['class']
    lo, hi2, hi1, walk = SPEC[c]
    way = next((-1 if a['when']['heading'] == 'forward' else 1 for a in r['access_restrictions'] or [] if a['access_type'] == 'denied' and a['when'] and a['when']['heading'] and not a['when']['mode'] and not a['when']['using'] and not a['when']['vehicle']), 0)
    if way < 0: g = g.reverse()
    # 차로 수 자료가 없어 양옆 건물까지의 거리로 도로 폭을 어림한다
    ds = []
    for t in np.arange(0.08, 0.95, max(0.08, 12 / max(12, g.length))):
        p = g.interpolate(t, normalized=True)
        i = tree.nearest(p)
        ds.append(builds[i][0].distance(p))
    room = float(np.percentile(ds, 25)) if ds else 5
    half = min(max(room - walk, lo), hi1 if way else hi2)
    # 나란히 달리는 반대 방향 일방 도로와는 겹치지 않게 한다
    if way and KIND.get(c, 3) <= 1:
        mid = g.interpolate(0.5, normalized=True); d = g.interpolate(0.55, normalized=True)
        a = math.atan2(d.y - mid.y, d.x - mid.x)
        for i in mtree.query(mid.buffer(30)):
            o = main[i]
            if o is r or o['n'] != r['n']: continue
            q = o['g'].project(mid); u, v = o['g'].interpolate(q), o['g'].interpolate(min(q + 4, o['g'].length)); u2 = o['g'].interpolate(max(0, q - 4))
            b = math.atan2(v.y - u2.y, v.x - u2.x)
            if 5 < u.distance(mid) < 30 and abs(math.sin(a - b)) < 0.25: half = min(half, max(lo * 0.8, u.distance(mid) / 2 + 0.2))
    if r['n'] not in names: names.append(r['n'])
    if r['subclass'] == 'link': half = min(half, 3.2)  # 갈아타는 길과 우회전 길은 좁다
    kind = KIND.get(c, 3)
    if c == 'cycleway' and ('자전거' in r['n'] or RIVER.dwithin(g, 400)): kind, half = 6, 1.9  # 한강과 지천의 자전거길
    r.update(g=g, half=half, way=abs(way) if kind < 5 else 0, kind=kind, walk=walk)
joint += [r for r in segs if r['kind'] >= 5 and r['g'].length < 6]
segs = [r for r in segs if not (r['kind'] >= 5 and r['g'].length < 6)]

# ---- 도로가 지나는 건물은 깎는다
cut = STRtree(wide := [r['g'].buffer(r['half'] + (1.2 if r['walk'] else 0.4), cap_style='flat') for r in segs if r['kind'] < 5])
def clear(p):
    hits = [wide[i] for i in cut.query(p) if wide[i].intersects(p)]
    return p.difference(unary_union(hits)) if hits else p

HANOK = [zone(126.9738, 126.9802, 37.5757, 37.5832), zone(126.9893, 126.9975, 37.5727, 37.5832), zone(126.9735, 126.9768, 37.5645, 37.5668), zone(126.9815, 126.9888, 37.5768, 37.5832), zone(126.9884, 126.9908, 37.5735, 37.5752), zone(126.9860, 126.9880, 37.5752, 37.5768), zone(126.9695, 126.9725, 37.5700, 37.5716), zone(126.9930, 126.9950, 37.5585, 37.5602)]
GATES = {'숭례문': 0, '흥인지문': 0, '광화문': 0}
say('건물')
buildings, seen, solid = [], [], []
order = sorted(builds, key=lambda b: -(b[1]['height'] or 0))
done = STRtree([b[0] for b in order])
for i, (p, r) in enumerate(order):
    if r['n'] in GATES:
        q = p.minimum_rotated_rectangle; c = list(q.exterior.coords); L = [math.dist(c[k], c[k + 1]) for k in (0, 1)]
        k = int(L[1] > L[0]); a = math.atan2(c[k + 1][1] - c[k][1], c[k + 1][0] - c[k][0])
        seen.append([r['n'], dm(q.centroid.x), dm(q.centroid.y), round(a, 3), dm(max(L)), dm(min(L))]); continue
    if any(j < i and order[j][0].contains(p.representative_point()) and order[j][0].area > p.area for j in done.query(p.representative_point())): continue  # 한 건물이 두 번 든 경우
    area = p.area
    h = r['height'] or (r['num_floors'] or 0) * 3.5
    hanok = not h and area < 900 and any(z.contains(p.centroid) for z in HANOK) or r['roof_shape'] in ('gabled', 'hipped')
    rnd = (int(r['id'][:8].replace('-', ''), 16) % 997) / 997
    if hanok: h = 3.2 + min(5, area / 160)
    elif not h:
        lo, hi = (2, 3) if area < 70 else (2, 5) if area < 180 else (4, 8) if area < 500 else (5, 12) if area < 1800 else (4, 9)
        h = (lo + rnd * (hi - lo)) * 3.5
    q = p.simplify(0.5)
    if hanok and area > 25:
        m = p.minimum_rotated_rectangle
        if p.area / m.area > 0.72: q = m
    for c in polys(clear(q)):
        if c.area < 12 or c.area < area * 0.12: continue
        c = shapely.geometry.polygon.orient(c.simplify(0.4), 1)
        # 큰길에 붙은 건물만 간판과 가게를 단다
        near = min((mtree.geometries[k].distance(c) for k in mtree.query(c.buffer(26))), default=99)
        if c.centroid.within(RIVER): continue
        SECS[sector(c.centroid.x, c.centroid.y)]['buildings'].append([dm(h), (2 if hanok else 1 if near < 25 else 0), *flat(list(c.exterior.coords)[:-1])]); solid.append(c); buildings.append(1)

# 한강 편의점: 자전거길을 따라 600m쯤마다 빈 자리에 놓는다
near = STRtree(solid); ways = STRtree([r['g'].buffer(r['half'] + 1.5) for r in segs]); shops = []
for r in segs:
    if r['kind'] != 6 or not RIVER.dwithin(r['g'], 300): continue
    for d in np.arange(20, r['g'].length, 40):
        p, q = r['g'].interpolate(d), r['g'].interpolate(d + 1)
        if any(p.distance(o) < 600 for o in shops) or q.distance(p) < .5: continue
        a = math.atan2(q.y - p.y, q.x - p.x)
        for side in (1, -1):
            c = shapely.affinity.translate(shapely.affinity.rotate(box(-6, -3.5, 6, 3.5), a, use_radians=True, origin=(0, 0)), p.x - math.sin(a) * 8 * side, p.y + math.cos(a) * 8 * side)
            if not AREA.contains(c) or W_.dwithin(c, 6) or len(near.query(c, 'intersects')) or len(ways.query(c, 'intersects')): continue
            c = shapely.geometry.polygon.orient(c, 1)
            SECS[sector(p.x, p.y)]['buildings'].append([36, 3, *flat(list(c.exterior.coords)[:-1])]); solid.append(c); shops.append(p); break
say('편의점', len(shops))

# ---- 땅의 쓰임
say('땅', len(buildings))
green, sand, plaza = [], [], []
for r in rows('land'):
    if r['class'] in ('wood', 'forest', 'grassland', 'scrub', 'heath', 'shrubbery', 'grass') and r['g'].geom_type != 'Point': green.append(r['g'])
    if r['class'] == 'sand': sand.append(r['g'])
for r in rows('land_use'):
    if r['class'] in ('park', 'garden', 'grass', 'meadow', 'flowerbed', 'farmland') and r['g'].geom_type != 'Point' and r['n'] not in ('동대문역사문화공원', '세종로공원', '청계천공원'): green.append(r['g'])
    if r['class'] in ('pitch', 'track') and 'Polygon' in r['g'].geom_type: sand.append(r['g'])
    if r['class'] in ('plaza', 'pedestrian') and 'Polygon' in r['g'].geom_type: plaza.append(r['g'])
rings = lambda p: [flat(list(p.exterior.coords)[:-1]), *[flat(list(h.coords)[:-1]) for h in p.interiors if Polygon(h).area > 30]]
def ground(key, gs, tol, minus=None):
    u = unary_union([g.buffer(0) for g in gs]).intersection(AREA)
    if minus is not None: u = u.difference(minus)
    u = u.simplify(tol).buffer(0)
    for p in polys(u):
        for k, piece in spread(p):
            for q in polys(piece):
                if q.area > 25: SECS[k][key].append(rings(q))
say('물가')
# 도시 전체 길을 합치면 끝나지 않으므로 물에 닿는 길만 합친다
shapely.prepare(W_)
edge = lambda r: r['half'] + (r['walk'] and 1.5)
asphalt = unary_union([r['g'].buffer(edge(r)) for r in segs if r['kind'] < 5 and W_.dwithin(r['g'], 16)])
paths = unary_union([r['g'].buffer(r['half'] + 0.6) for r in segs if r['kind'] >= 5 and flag(r, 'is_bridge') and W_.intersects(r['g'])])
wet = W_.difference(asphalt).difference(paths)
dry = asphalt.buffer(0.3)
def fence(l, deck):
    for k, q in spread(l):
        for t in getattr(q, 'geoms', [q]):
            if t.geom_type == 'LineString' and t.length > 1: SECS[k]['fences'].append([deck, *flat(t.coords)])
for p in polys(wet.intersection(AREA)):
    if p.area < 30: continue
    for ring in [p.exterior, *p.interiors]:
        ln = ring.simplify(0.6)
        near = dry.intersection(box(*ln.bounds)) if ln.length < 3000 else dry
        ln = ln.difference(near)
        for l in getattr(ln, 'geoms', [ln]):
            if l.geom_type in ('LineString', 'LinearRing') and l.length > 3: fence(l, 0)

# 다리 난간: 물 위를 지나는 길의 가장자리
say('다리')
over = unary_union([r['g'].buffer(r['half'] + (r['walk'] and 1.5)) for r in segs if r['kind'] < 5 and r['g'].intersects(RIVER)] + [r['g'].buffer(r['half'] + 0.6) for r in segs if r['kind'] >= 5 and flag(r, 'is_bridge') and r['g'].intersects(RIVER)])
for p in polys(over):
    for ring in [p.exterior, *p.interiors]:
        ln = ring.simplify(0.4).intersection(RIVER)
        for l in getattr(ln, 'geoms', [ln]):
            if l.geom_type == 'LineString' and l.length > 3: fence(l, 1)

# ---- 높이: 도심 건물이 섞인 자료라 낮은 값을 고른 뒤 부드럽게 편다
def tiles():
    Z = 14; n = 2 ** Z
    X = lambda lon: (lon + 180) / 360 * n
    Y = lambda lat: (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n
    tx, ty = range(int(X(LON + x0 / KX - .003)), int(X(LON + x1 / KX + .003)) + 1), range(int(Y(LAT - z0 / KZ + .003)), int(Y(LAT - z1 / KZ - .003)) + 1)
    im = np.zeros((len(ty) * 256, len(tx) * 256))
    def one(q):
            j, y, i, x = q
            a = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{Z}/{x}/{y}.png').read())).convert('RGB')).astype(float)
            im[j * 256:j * 256 + 256, i * 256:i * 256 + 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    with ThreadPoolExecutor(12) as ex: list(ex.map(one, [(j, y, i, x) for j, y in enumerate(ty) for i, x in enumerate(tx)]))
    return im, lambda lon: (X(lon) - tx[0]) * 256 - .5, lambda lat: (Y(lat) - ty[0]) * 256 - .5
im, px, py = tiles()
from scipy.ndimage import distance_transform_edt
im = im[tuple(distance_transform_edt(im < 4, return_distances=False, return_indices=True))]  # 빈 자리(바다 밑 값)는 옆 값으로 메운다
m = 9.55 * math.cos(math.radians(LAT))
im = gaussian_filter(minimum_filter(im, size=int(45 / m)), 42 / m)
nx, nz = NSX * SEC + 1, NSZ * SEC + 1
gx, gz = np.meshgrid(x0 + np.arange(nx) * CELL, z0 + np.arange(nz) * CELL)
H = map_coordinates(im, [py(LAT - gz / KZ), px(LON + gx / KX)], order=1)
# 넓은 물은 낮추고, 다리(D)는 양쪽 땅의 높이를 이어 물가에서 멀수록 들어 올린다
wetc = shapely.contains_xy(RIVER, gx, gz)
if wetc.any():
    far, near = distance_transform_edt(wetc, return_indices=True)
    D = H[tuple(near)]  # 물가 높이에서 시작해 옆 칸과 고르게 이어지도록 편다
    for _ in range(600): D = np.where(wetc, (np.roll(D, 1, 0) + np.roll(D, -1, 0) + np.roll(D, 1, 1) + np.roll(D, -1, 1)) / 4, H)
    base, D = D, np.where(wetc, D + 6 * (1 - np.exp(-far * CELL / 100)), H)
    H = np.where(wetc, np.minimum(H, base - 3), H)
else: D = H
say('높이', H.min(), H.max(), nx, nz)

# ---- 나무: 실제 위치 + 큰길 가로수 + 숲
rng = np.random.default_rng(3)
block = STRtree(solid); lanes = STRtree([r['g'].buffer(4.5 if r['kind'] == 6 else edge(r) + 0.8) for r in segs if r['kind'] != 5])
trees = []
def plant(x, z, big):
    p = Point(x, z)
    if W_.contains(p): return
    if not AREA.contains(p) or len(lanes.query(p, 'intersects')) or len(block.query(p.buffer(1.6), 'intersects')): return
    trees.append((x, z, big))
for r in rows('land'):
    if r['class'] == 'tree' and r['g'].geom_type == 'Point': plant(r['g'].x, r['g'].y, 0)
    if r['class'] == 'tree_row' and r['g'].geom_type == 'LineString':
        for d in np.arange(0, r['g'].length, 9): p = r['g'].interpolate(d); plant(p.x, p.y, 0)
have = STRtree([Point(t[:2]) for t in trees])
for r in main:
    for side in (1, -1):
        o = r['g'].offset_curve(side * (r['half'] + 1.6))
        if o.is_empty: continue
        for d in np.arange(6, o.length - 5, 15):
            p = o.interpolate(d)
            if not len(have.query(p.buffer(7), 'intersects')): plant(p.x, p.y, 0)
G = unary_union([g.buffer(0) for g in green]).intersection(AREA); gp = shapely.prepared.prep(G)
for x in np.arange(x0, x1, 13):
    for z in np.arange(z0, z1, 13):
        a, b = x + rng.uniform(-4, 4), z + rng.uniform(-4, 4)
        if gp.contains(Point(a, b)): plant(a, b, 1)
for x, z, b in sorted(trees, key=lambda t: (t[0] // 160, t[1] // 160)): SECS[sector(x, z)]['trees'] += [dm(x), dm(z), b]
say('나무', len(trees))

# ---- 차가 다니는 길의 그래프: 연결점마다 끊은 선분
ids = {}
nid = lambda k: ids.setdefault(k, len(ids))
def graph(roads):
    raw = []
    for r in roads:
        g = r['g']
        con = sorted(({'at': c['at'], 'id': c['connector_id']} for c in r['connectors']), key=lambda c: c['at'])
        # 일방 도로를 뒤집었으면 연결점도 뒤집는다
        first = shapely.from_wkb(r['geometry']).coords[0]; a, b = xz(first[0], first[1])
        if Point(g.coords[0]).distance(Point(a, b)) > 0.5: con = [{'at': 1 - c['at'], 'id': c['id']} for c in reversed(con)]
        for u, v in zip(con, con[1:]):
            ln = shapely.ops.substring(g, u['at'], v['at'], normalized=True)
            if ln.length > 1 and AREA.contains(ln): raw.append(dict(u=nid(u['id']), v=nid(v['id']), r=r, ln=ln.simplify(0.3), cut=[0, 0], sig=[-1, -1], zebra=[0, 0]))
    # 중간 연결점으로 토막 난 같은 길은 이어 붙인다. 그래야 교차로까지의 길이가 제대로 나온다
    hang = collections.defaultdict(list)
    for e in raw: hang[e['u']].append(e); hang[e['v']].append(e)
    for n in list(hang):
        two = hang[n]  # 앞에서 이은 결과를 봐야 한다
        if len(two) != 2 or two[0] is two[1]: continue
        a, b = two
        if any(a['r'][k] != b['r'][k] for k in ('half', 'way', 'kind', 'walk')): continue
        if a['r']['way']:
            if a['v'] != n: a, b = b, a
            if a['v'] != n or b['u'] != n: continue
        else:
            for e, tail in ((a, 'v'), (b, 'u')):
                if e[tail] != n: e['u'], e['v'], e['ln'] = e['v'], e['u'], e['ln'].reverse()
        if a['u'] == b['v']: continue
        a['ln'] = LineString([*a['ln'].coords, *list(b['ln'].coords)[1:]]); a['v'] = b['v']; b['gone'] = True
        hang[b['v']] = [a if e is b else e for e in hang[b['v']]]
    return [e for e in raw if 'gone' not in e]
raw = graph(main)
meet = collections.defaultdict(list)
for i, e in enumerate(raw): meet[e['u']].append(i); meet[e['v']].append(i)
# 가까운 갈림점들을 한 교차로로 묶고, 마주 보는 길끼리 같은 신호를 준다
up = {}
def top(n):
    while up.get(n, n) != n: n = up[n]
    return n
for e in raw:
    if len(meet[e['u']]) > 2 and len(meet[e['v']]) > 2 and e['ln'].length < 44: up[top(e['u'])] = top(e['v'])
arms = collections.defaultdict(list)
for e in raw:
    e['len'] = e['ln'].length
    for k, n in enumerate((e['u'], e['v'])):
        if len(meet[n]) < 3: continue
        e['cut'][k] = max(raw[o]['r']['half'] for o in meet[n] if raw[o] is not e) + 1.5
        if top(e['u']) != top(e['v']): arms[top(n)].append((e, k))
    if top(e['u']) != top(e['v']) and e['len'] > sum(e['cut']) + 7 * sum(c > 0 for c in e['cut']) and e['r']['walk']: e['zebra'] = [int(c > 0) for c in e['cut']]
lights = 0
for n, list_ in arms.items():
    def way(e, k): c = list(e['ln'].coords); a, b = (c[1], c[0]) if k == 0 else (c[-2], c[-1]); return math.atan2(b[1] - a[1], b[0] - a[0])
    big = max(list_, key=lambda q: (q[0]['r']['half'], q[0]['len']))
    axis = way(*big)
    group = [0 if abs(math.cos(way(*q) - axis)) > 0.72 else 1 for q in list_]
    if len(list_) < 3 or min(q[0]['r']['kind'] for q in list_) > 1 or len(set(group)) < 2 or big[0]['r']['class'] in ('motorway', 'trunk'): continue
    for (e, k), g in zip(list_, group):
        if e['zebra'][k]: e['sig'][k] = lights * 2 + g
    lights += 1
def pieces(ln):  # 섹터 경계에서 자른 [섹터, 선, 시작 거리]
    for k, q in spread(ln):
        for t in getattr(q, 'geoms', [q]):
            if t.geom_type == 'LineString' and t.length > 0.5:
                a, b = ln.project(Point(t.coords[0])), ln.project(Point(t.coords[-1]))
                yield (k, t, a) if a <= b else (k, t.reverse(), b)
for e in raw:
    L = e['len']
    for k, t, d in pieces(e['ln']):
        head, tail = d < 0.3, d + t.length > L - 0.3
        end = lambda whole, n, c: n if whole else nid(('cut', round(c[0], 1), round(c[1], 1)))
        SECS[k]['edges'].append([end(head, e['u'], t.coords[0]), end(tail, e['v'], t.coords[-1]), e['r']['way'], dm(e['r']['half']), e['r']['kind'], dm(e['cut'][0]) if head else 0, dm(e['cut'][1]) if tail else 0,
            e['sig'][0] if head else -1, e['sig'][1] if tail else -1, (e['zebra'][0] if head else 0) + 2 * (e['zebra'][1] if tail else 0) + 4 * int(e['r']['walk'] > 0), int(t.intersects(RIVER)), *flat(t.coords)])
say('신호 교차로', lights)
for r in segs:
    for k, t, d in pieces(r['g'].simplify(0.3 if r['kind'] < 5 else 0.6)):
        if t.length > 1: SECS[k]['roads'].append([r['kind'], r['way'], dm(r['half']), dm(r['walk']), r['n'], int(t.intersects(RIVER)), *flat(t.coords)])
ground('green', green, 1.2, RIVER); ground('sand', sand, .8); ground('plaza', plaza, .6); ground('water', [wet], .8)
os.makedirs(OUT, exist_ok=True)
size = 0
def dump(name, o):
    global size
    q = json.dumps(o, ensure_ascii=False, separators=(',', ':')); size += len(q)
    open(f'{OUT}/{name}.json', 'w').write(q)
for (i, j), c in SECS.items():
    names = [''] + sorted({r[4] for r in c['roads']} - {''})
    for r in c['roads']: r[4] = names.index(r[4])
    cut = lambda G: [int(round(v * 10)) for v in G[j * SEC:(j + 1) * SEC + 1, i * SEC:(i + 1) * SEC + 1].ravel()]
    river = wetc[j * SEC:(j + 1) * SEC + 1, i * SEC:(i + 1) * SEC + 1].any()
    dump(f'{i}_{j}', dict(names=names, height=cut(H), deck=cut(D) if river else None, **{k: c[k] for k in ('roads', 'buildings', 'green', 'sand', 'plaza', 'water', 'fences', 'trees', 'edges')}))
# 길 찾기에 쓰는 도로망: 큰길 전체와, 강변과 남산에서는 작은 길까지
net = graph([r for r in main if r['walk']] + [r for r in segs + joint if r['kind'] in (3, 5, 6) and (RIVER.dwithin(r['g'], 350) or r['g'].dwithin(Point(-70, 1552), 900))])
hub = {}
for e in net:
    for k in 'uv': hub.setdefault(e[k], []).append(e)
seenN, best = set(), []
for n in hub:  # 어디로도 이어지지 않는 조각은 뺀다
    if n in seenN: continue
    grp, todo = [], [n]; seenN.add(n)
    while todo:
        m = todo.pop(); grp.append(m)
        for e in hub[m]:
            for o in (e['u'], e['v']):
                if o not in seenN: seenN.add(o); todo.append(o)
    if len(grp) > len(best): best = grp
number = {n: i for i, n in enumerate(best)}
dump('route', [[number[e['u']], number[e['v']], e['r']['way'], e['r']['kind'], *flat(e['ln'].simplify(2).coords)] for e in net if e['u'] in number])
say('길찾기', len(number), len(net))
# 멀리서 보이는 산은 주변에서 가장 낮은 값으로 그려 가까운 땅 위로 튀어나오지 않게 한다
far = minimum_filter(H, size=17)[::8, ::8]
dump('index', dict(origin=[LON, LAT], box=[x0, z0, x1, z1], cell=CELL, sec=SEC, nsx=NSX, nsz=NSZ, gates=seen, far=[int(round(v)) for v in far.ravel()]))
say('끝', round(size / 1e6, 1), 'MB', round(sum(r['g'].length for r in segs if r['kind'] < 5) / 1000), 'km', len(buildings), '채')
