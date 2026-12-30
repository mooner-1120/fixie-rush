# 서울 지도 굽기: seoul_get.py가 받은 Overture Maps parquet과 AWS 지형 타일을 assets/seoul/map.json 하나로 줄인다.
# 쓰는 법: python tools/seoul_bake.py <parquet 폴더> assets/seoul/map.json   (pyarrow shapely numpy pillow scipy 필요)
import sys, math, json, io, urllib.request, collections
import numpy as np, shapely, pyarrow.parquet as pq
from shapely.geometry import LineString, Polygon, Point, box
from shapely.ops import unary_union
from shapely.strtree import STRtree
from scipy.ndimage import gaussian_filter, minimum_filter, map_coordinates
from PIL import Image
SRC, OUT = sys.argv[1:3]
LON, LAT = 126.99, 37.565
KX, KZ = 111320 * math.cos(math.radians(LAT)), 110990
W, E, S, N = 126.9675, 127.0125, 37.5450, 37.5815
def xz(lon, lat): return (np.asarray(lon) - LON) * KX, -(np.asarray(lat) - LAT) * KZ
x0, z1 = map(float, xz(W, S)); x1, z0 = map(float, xz(E, N))
AREA = box(x0, z0, x1, z1)
def rows(t):
    for r in pq.read_table(f'{SRC}/{t}.parquet').to_pylist():
        r['g'] = shapely.transform(shapely.from_wkb(r['geometry']), lambda p: np.stack(xz(p[:, 0], p[:, 1]), 1))
        r['n'] = (r['names'] or {}).get('primary') or ''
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
    if r['is_underground'] or r['class'] in SKIP or (r['min_height'] or 0) > 2 or r['n'] == '남산서울타워': continue
    for p in polys(r['g']):
        if p.area > 14 and AREA.contains(p.centroid): builds.append([p, r])
tree = STRtree([b[0] for b in builds])

# ---- 도로
SPEC = {  # 반폭 최소, 최대(양방향), 최대(일방), 보도 폭
    'primary': (6.6, 14, 9, 4), 'secondary': (5, 10.5, 7, 3), 'tertiary': (3.4, 7, 5, 2.4), 'unclassified': (2.6, 4.5, 3.5, 0), 'residential': (2, 3.6, 3, 0),
    'living_street': (2, 3.6, 3, 0), 'service': (1.7, 3, 2.6, 0), 'pedestrian': (2, 4.5, 4.5, 0), 'path': (1.1, 1.3, 1.3, 0), 'track': (1.5, 2, 2, 0), 'footway': (1, 1.2, 1.2, 0), 'cycleway': (1.1, 1.4, 1.4, 0)}
KIND = {'primary': 0, 'secondary': 1, 'tertiary': 2, 'pedestrian': 4, 'path': 5, 'track': 5, 'footway': 5, 'cycleway': 5}
flag = lambda r, f: any(f in (x['values'] or []) and not x['between'] for x in r['road_flags'] or [])
part = lambda r, f: any(f in (x['values'] or []) for x in r['road_flags'] or [])
names, roads, nodes = [''], [], {}
segs = []
for r in rows('segment'):
    c = r['class']
    if r['subtype'] != 'road' or c not in SPEC or part(r, 'is_tunnel') or flag(r, 'is_indoor') or flag(r, 'is_under_construction') or not r['g'].intersects(AREA): continue
    if c == 'footway' and r['subclass'] in ('sidewalk', 'crosswalk'): continue
    if c == 'service' and r['subclass'] == 'parking_aisle': continue
    segs.append(r)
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
    r.update(g=g, half=half, way=abs(way), kind=KIND.get(c, 3), walk=walk)
segs = [r for r in segs if not (r['kind'] == 5 and r['g'].length < 6)]

# ---- 도로가 지나는 건물은 깎는다
cut = STRtree(wide := [r['g'].buffer(r['half'] + (1.2 if r['walk'] else 0.4), cap_style='flat') for r in segs if r['kind'] < 5])
def clear(p):
    hits = [wide[i] for i in cut.query(p) if wide[i].intersects(p)]
    return p.difference(unary_union(hits)) if hits else p

HANOK = [zone(126.9738, 126.9802, 37.5757, 37.5832), zone(126.9893, 126.9975, 37.5727, 37.5832), zone(126.9735, 126.9768, 37.5645, 37.5668), zone(126.9815, 126.9888, 37.5768, 37.5832), zone(126.9884, 126.9908, 37.5735, 37.5752), zone(126.9860, 126.9880, 37.5752, 37.5768), zone(126.9695, 126.9725, 37.5700, 37.5716), zone(126.9930, 126.9950, 37.5585, 37.5602)]
GATES = {'숭례문': 0, '흥인지문': 0, '광화문': 0}
buildings, seen, solid = [], [], []
order = sorted(builds, key=lambda b: -(b[1]['height'] or 0))
done = STRtree([b[0] for b in order])
for i, (p, r) in enumerate(order):
    if r['n'] in GATES:
        q = p.minimum_rotated_rectangle; c = list(q.exterior.coords); L = [math.dist(c[k], c[k + 1]) for k in (0, 1)]
        k = int(L[1] > L[0]); a = math.atan2(c[k + 1][1] - c[k][1], c[k + 1][0] - c[k][0])
        seen.append([r['n'], dm(q.centroid.x), dm(q.centroid.y), round(a, 3), dm(max(L)), dm(min(L))]); continue
    if any(j < i and order[j][0].buffer(0).contains(p.representative_point()) and order[j][0].area > p.area for j in done.query(p.representative_point())): continue  # 한 건물이 두 번 든 경우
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
        buildings.append([dm(h), (2 if hanok else 1 if near < 25 else 0), *flat(list(c.exterior.coords)[:-1])]); solid.append(c)

# ---- 땅의 쓰임
green, sand, plaza, water = [], [], [], []
for r in rows('land'):
    if r['class'] in ('wood', 'forest', 'grassland', 'scrub', 'heath', 'shrubbery', 'grass') and r['g'].geom_type != 'Point': green.append(r['g'])
    if r['class'] == 'sand': sand.append(r['g'])
for r in rows('land_use'):
    if r['class'] in ('park', 'garden', 'grass', 'meadow', 'flowerbed', 'farmland') and r['g'].geom_type != 'Point' and r['n'] not in ('동대문역사문화공원', '세종로공원', '청계천공원'): green.append(r['g'])
    if r['class'] in ('pitch', 'track') and 'Polygon' in r['g'].geom_type: sand.append(r['g'])
    if r['class'] in ('plaza', 'pedestrian') and 'Polygon' in r['g'].geom_type: plaza.append(r['g'])
for r in rows('water'):
    if 'Polygon' in r['g'].geom_type and r['class'] != 'swimming_pool': water.append(r['g'])
def ground(gs, tol, minus=None):
    u = unary_union([g.buffer(0) for g in gs]).intersection(AREA)
    if minus is not None: u = u.difference(minus)
    out = []
    for p in polys(u.simplify(tol)):
        if p.area > 40: out.append([flat(list(p.exterior.coords)[:-1]), *[flat(list(h.coords)[:-1]) for h in p.interiors if Polygon(h).area > 30]])
    return out
W_ = unary_union([w.buffer(0) for w in water])
asphalt = unary_union([r['g'].buffer(r['half'] + (r['walk'] and 1.5)) for r in segs if r['kind'] < 5])
paths = unary_union([r['g'].buffer(r['half'] + 0.6) for r in segs if r['kind'] == 5 and flag(r, 'is_bridge')])
wet = W_.difference(asphalt).difference(paths)
dry = asphalt.buffer(0.3); shapely.prepare(dry)
fences = []
for p in polys(wet.intersection(AREA)):
    if p.area < 30: continue
    for ring in [p.exterior, *p.interiors]:
        ln = ring.simplify(0.6).difference(dry)
        for l in getattr(ln, 'geoms', [ln]):
            if l.geom_type in ('LineString', 'LinearRing') and l.length > 3: fences.append(flat(l.coords))

# ---- 높이: 도심 건물이 섞인 자료라 낮은 값을 고른 뒤 부드럽게 편다
def tiles():
    Z = 14; n = 2 ** Z
    X = lambda lon: (lon + 180) / 360 * n
    Y = lambda lat: (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n
    tx, ty = range(int(X(W - .003)), int(X(E + .003)) + 1), range(int(Y(N + .003)), int(Y(S - .003)) + 1)
    im = np.zeros((len(ty) * 256, len(tx) * 256))
    for j, y in enumerate(ty):
        for i, x in enumerate(tx):
            a = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(f'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{Z}/{x}/{y}.png').read())).convert('RGB')).astype(float)
            im[j * 256:j * 256 + 256, i * 256:i * 256 + 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    return im, lambda lon: (X(lon) - tx[0]) * 256 - .5, lambda lat: (Y(lat) - ty[0]) * 256 - .5
im, px, py = tiles()
m = 9.55 * math.cos(math.radians(LAT))
im = gaussian_filter(minimum_filter(im, size=int(45 / m)), 42 / m)
CELL = 20
nx, nz = int((x1 - x0) // CELL) + 1, int((z1 - z0) // CELL) + 1
gx, gz = np.meshgrid(x0 + np.arange(nx) * CELL, z0 + np.arange(nz) * CELL)
H = map_coordinates(im, [py(LAT - gz / KZ), px(LON + gx / KX)], order=1)
print('높이', H.min(), H.max(), nx, nz)

# ---- 나무: 실제 위치 + 큰길 가로수 + 숲
rng = np.random.default_rng(3)
block = STRtree(solid); prep = shapely.prepared.prep(asphalt.union(wet).buffer(0.8))
trees = []
def plant(x, z, big):
    p = Point(x, z)
    if not AREA.contains(p) or prep.contains(p) or len(block.query(p.buffer(1.6), 'intersects')): return
    trees.append((x, z, big))
for r in rows('land'):
    if r['class'] == 'tree': plant(r['g'].x, r['g'].y, 0)
    if r['class'] == 'tree_row':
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
for x in np.arange(x0, x1, 11):
    for z in np.arange(z0, z1, 11):
        a, b = x + rng.uniform(-4, 4), z + rng.uniform(-4, 4)
        if gp.contains(Point(a, b)): plant(a, b, 1)
trees.sort(key=lambda t: (t[0] // 160, t[1] // 160))

# ---- 차가 다니는 길의 그래프
ids = {}
edges = []
for r in main:
    g = r['g']; con = sorted(({'at': c['at'], 'id': c['connector_id']} for c in r['connectors']), key=lambda c: c['at'])
    # 일방 도로를 뒤집었으면 연결점도 뒤집는다
    raw = shapely.from_wkb(r['geometry']).coords[0]; a, b = xz(raw[0], raw[1])
    if Point(g.coords[0]).distance(Point(a, b)) > 0.5: con = [{'at': 1 - c['at'], 'id': c['id']} for c in reversed(con)]
    for u, v in zip(con, con[1:]):
        ln = shapely.ops.substring(g, u['at'], v['at'], normalized=True)
        if ln.length < 1 or not AREA.contains(ln): continue
        edges.append([*(ids.setdefault(k['id'], len(ids)) for k in (u, v)), r['way'], dm(r['half']), r['kind'], *flat(ln.simplify(0.3).coords)])
out_roads = [[r['kind'], r['way'], dm(r['half']), dm(r['walk']), names.index(r['n']), *flat(l.simplify(0.3 if r['kind'] < 5 else 0.6).coords)] for r in segs for l in getattr(r['g'].intersection(AREA), 'geoms', [r['g'].intersection(AREA)]) if l.geom_type == 'LineString' and l.length > 1]
out = dict(origin=[LON, LAT], box=[round(v, 1) for v in (x0, z0, x1, z1)], cell=CELL, nx=nx, nz=nz, height=[int(round(v * 10)) for v in H.ravel()], names=names, roads=out_roads, buildings=buildings, gates=seen,
    green=ground(green, 1.2), sand=ground(sand, .8), plaza=ground(plaza, .6), water=ground([wet], .5), fences=fences, trees=[v for x, z, b in trees for v in (dm(x), dm(z), b)], edges=edges)
json.dump(out, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
print({k: len(v) for k, v in out.items() if isinstance(v, list)}, 'm²당', round(sum(r['g'].length for r in segs if r['kind'] < 5) / 1000), 'km 도로')
print(collections.Counter((r['kind']) for r in segs), {k: round(np.median([r['half'] for r in segs if r['kind'] == k]), 1) for k in range(6)})
