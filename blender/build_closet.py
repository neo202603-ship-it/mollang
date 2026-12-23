"""꾸미기 수집(모자, 얼굴, 옷, 키링 장식) Blender 모델 스크립트.

실행: blender -b -P build_closet.py -- <출력폴더>
아이템마다 cos_<이름> 아래에 관절별 묶음(<이름>__head, __hips, __arm_L ...)이 있고,
그 안의 메시는 해당 관절 기준 좌표입니다. 게임(web/src/closet.js)이 관절에 그대로 붙입니다.
치수는 마시멜로(build_marshmallow.py)에 맞추고, 몰랑이는 closet.js의 FIT 값으로 조금 옮겨 맞춥니다.
"""
import bpy, bmesh, math, os, sys
from math import sin, cos, pi, sqrt
from mathutils import Vector, Matrix, Euler
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# 마시멜로 치수 (build_marshmallow.py 와 같음)
HC, HR, HN = 0.335, (0.372, 0.335, 0.345), 3.1
BC, BR, BN, BT = 0.3, (0.2, 0.18, 0.222), 3.3, 0.06
# 관절의 자리 (아이콘을 찍을 때 부품이 제자리에 모이게)
JOINT = {'head': ((0, 0, 0.5), 0), 'hips': ((0, 0, 0), 0),
         'arm_L': ((0.16, 0, 0.42), -0.45), 'arm_R': ((-0.16, 0, 0.42), 0.45),
         'leg_L': ((0.092, 0, 0.2), 0), 'leg_R': ((-0.092, 0, 0.2), 0), 'pack': ((0, 0, 0), 0), 'charm': ((0.4, -0.06, 1.08), 0)}

_mats = {}
def mat(color, kind='CosToon'):
    """kind: CosToon(말랑한 천), CosFlat(평면 색, 외곽선 없음), CosMetal(반짝이는 금속)"""
    key = f'{kind}_{color}'
    if key not in _mats:
        rgb = tuple(int(color[i:i + 2], 16) / 255 for i in (0, 2, 4))
        _mats[key] = toon_material(key, rgb, fuzz=0.4, grain=0.5, flat=kind == 'CosFlat')
    return _mats[key]


class Item:
    def __init__(self, name, kind='cos'):
        self.name = name
        self.root = bpy.data.objects.new(f'{kind}_{name}', None); scene.collection.objects.link(self.root)
        self.joints = {}; self.n = 0
    def joint(self, j):
        if j not in self.joints:
            o = bpy.data.objects.new(f'{self.name}__{j}', None); scene.collection.objects.link(o)
            o.parent = self.root; o.location = JOINT[j][0]; o.rotation_euler = (0, JOINT[j][1], 0)
            self.joints[j] = o
        return self.joints[j]
    def add(self, j, bm, m, at=(0, 0, 0), rot=(0, 0, 0), scale=1):
        s = (scale,) * 3 if isinstance(scale, (int, float)) else scale
        bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*s, 1)), verts=bm.verts)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self.n += 1
        me = bpy.data.meshes.new(f'{self.name}_{self.n}'); bm.to_mesh(me); bm.free()
        o = bpy.data.objects.new(me.name, me); scene.collection.objects.link(o)
        me.materials.append(m)
        for p in me.polygons: p.use_smooth = True
        o.parent = self.joint(j)
        return o


# ───────────────────────── 모양 도우미
def grid(rows, wrap_v=False, wrap_u=True):
    """점 격자(rows[v][u])를 면으로 이음"""
    bm = bmesh.new()
    V = [[bm.verts.new(p) for p in r] for r in rows]
    nv, nu = len(V), len(V[0])
    for i in range(nv if wrap_v else nv - 1):
        for j in range(nu if wrap_u else nu - 1):
            bm.faces.new((V[i][j], V[i][(j + 1) % nu], V[(i + 1) % nv][(j + 1) % nu], V[(i + 1) % nv][j]))
    return bm, V

def ball(r, seg=20, rings=12):
    r = (r,) * 3 if isinstance(r, (int, float)) else r
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*r, 1)), verts=bm.verts)
    return bm

def ring(rx, ry, tr, tz=None, seg=40, rs=10, wob=0, n=0):
    """누운 고리 (단면은 tr × tz 타원). wob/n: 두께가 골지게"""
    tz = tz or tr
    rows = []
    for j in range(rs):
        b = 2 * pi * j / rs
        row = []
        for i in range(seg):
            a = 2 * pi * i / seg; k = 1 + wob * cos(a * n)
            row.append((((rx + tr * k * cos(b)) * cos(a)), (ry + tr * k * cos(b)) * sin(a), tz * k * sin(b)))
        rows.append(row)
    return grid(rows, wrap_v=True)[0]

def se(t, n):
    c, s = cos(t), sin(t)
    k = (abs(c) ** n + abs(s) ** n) ** (-1 / n)
    return c * k, s * k

def shell(radii, n, z0, z1, off, taper=0.0, seg=44, rows=12, flare=0.0, thick=0.03, cap=False):
    """마시멜로 몸·머리를 감싸는 껍질. z0~z1은 중심 기준 높이 비율(-1~1), cap이면 정수리까지 덮음"""
    def prof(z, o):
        zz = max(-0.999, min(0.999, z))
        r = (1 - abs(zz) ** n) ** (1 / n) * (1 - taper * zz)
        f = flare * max(0, (z1 - z) / (z1 - z0)) ** 1.5
        return r, zz, o + f
    if cap:
        t0 = math.atan2(z0, 1)
        ps = []
        for i in range(rows):
            t = t0 + (pi / 2 - t0) * i / rows
            r, z = se(t, n); ps.append((r, z, off))
        ps = [(ps[0][0], ps[0][1], off - thick)] + ps
    else:
        zs = [z0 + (z1 - z0) * i / rows for i in range(rows + 1)]
        ps = [prof(z, off) for z in zs]
        ps = [prof(z0, off - thick)] + ps + [prof(z1, off - thick)]
    R = [[((r * radii[0] + o) * cos(a), (r * radii[1] + o) * sin(a), z * (radii[2] + (o if cap else 0)))
          for a in (2 * pi * j / seg for j in range(seg))] for r, z, o in ps]
    bm, V = grid(R)
    if cap:
        top = bm.verts.new((0, 0, radii[2] + off))
        for j in range(seg): bm.faces.new((V[-1][j], V[-1][(j + 1) % seg], top))
    return bm

def tube(points, radii, segs=10):
    """점들을 따라가는, 끝이 둥근 관. radii는 하나 또는 점마다"""
    P = [Vector(p) for p in points]
    if isinstance(radii, (int, float)): radii = [radii] * len(P)
    T = [(P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized() for i in range(len(P))]
    st = [(P[0] - T[0] * radii[0] * k, T[0], radii[0] * sqrt(1 - k * k)) for k in (0.95, 0.6)]
    st += list(zip(P, T, radii))
    st += [(P[-1] + T[-1] * radii[-1] * k, T[-1], radii[-1] * sqrt(1 - k * k)) for k in (0.6, 0.95)]
    u = T[0].orthogonal().normalized(); rows = []
    for p, t, r in st:
        u = (u - t * u.dot(t)).normalized(); v = t.cross(u)
        rows.append([p + (u * cos(b) + v * sin(b)) * r for b in (2 * pi * j / segs for j in range(segs))])
    bm, V = grid(rows)
    bm.faces.new(V[0]); bm.faces.new(V[-1])
    return bm

def puffy(poly, depth, flat=0.0):
    """평면 도형(x, z)을 앞뒤로 볼록하게 부풀린 쿠션. flat이 크면 더 납작한 판"""
    rows = []
    S = [0.25, 0.6, 0.85, 0.96, 1.0, 0.96, 0.85, 0.6, 0.25]
    for i, s in enumerate(S):
        y = depth * (max(0, 1 - s ** (2 + flat)) ** 0.5) * (1 if i > 4 else -1)
        rows.append([(x * s, y, z * s) for x, z in poly])
    bm, V = grid(rows)
    for r, y in ((V[0], -depth), (V[-1], depth)):
        c = bm.verts.new((0, y, 0))
        for j in range(len(r)): bm.faces.new((r[j], r[(j + 1) % len(r)], c))
    return bm

def star(R, r, n=5, sub=4):
    c = [((R if i % 2 == 0 else r) * sin(pi * i / n), (R if i % 2 == 0 else r) * cos(pi * i / n)) for i in range(2 * n)]
    pts = []
    for i in range(2 * n):
        a, b = c[i], c[(i + 1) % (2 * n)]
        pts += [(a[0] + (b[0] - a[0]) * k / sub, a[1] + (b[1] - a[1]) * k / sub) for k in range(sub)]
    # 뾰족한 끝을 둥글게
    for _ in range(2):
        pts = [((pts[i - 1][0] + 2 * pts[i][0] + pts[(i + 1) % len(pts)][0]) / 4, (pts[i - 1][1] + 2 * pts[i][1] + pts[(i + 1) % len(pts)][1]) / 4) for i in range(len(pts))]
    return pts

def heart(s, n=36):
    pts = []
    for i in range(n):
        a = 2 * pi * i / n
        pts.append((s * 16 * sin(a) ** 3 / 16, s * (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a) + 2) / 16))
    return pts

def hoop(shape, r):
    """도형(x, z) 둘레를 따라가는 테 (안경테)"""
    n = len(shape); rows = []
    for i in range(n):
        p = Vector((shape[i][0], 0, shape[i][1])); t = Vector((shape[(i + 1) % n][0] - shape[i - 1][0], 0, shape[(i + 1) % n][1] - shape[i - 1][1])).normalized()
        u = t.cross(Vector((0, 1, 0)))
        rows.append([p + (u * cos(b) + Vector((0, 1, 0)) * sin(b)) * r for b in (2 * pi * j / 8 for j in range(8))])
    return grid(rows, wrap_v=True)[0]

def circle(r, n=28): return [(r * cos(2 * pi * i / n), r * sin(2 * pi * i / n)) for i in range(n)]

def sheet(fn, nu, nv, thick, wrap=False):
    """fn(u, v) 곡면(0~1)에 두께를 준 천"""
    P = lambda u, v: Vector(fn(u, v))
    us = [i / nu for i in range(nu if wrap else nu + 1)]
    A, B = [], []
    for j in range(nv + 1):
        a, b = [], []
        for u in us:
            v = j / nv; e = 1e-3
            n = (P(u + e, v) - P(u - e, v)).cross(P(u, v + e) - P(u, v - e)).normalized() * thick / 2
            a.append(P(u, v) + n); b.append(P(u, v) - n)
        A.append(a); B.append(b)
    if wrap: return grid(A + B[::-1], wrap_v=True)[0]
    rows = [[*a, *b[::-1]] for a, b in zip(A, B)]
    bm, V = grid(rows)
    n = len(us)
    for r in (V[0], V[-1]):
        for i in range(n - 1): bm.faces.new((r[i], r[i + 1], r[2 * n - 2 - i], r[2 * n - 1 - i]))
    return bm


HEADTOP = HC + HR[2]
def dome(it, color, z0=0.12, off=0.022):
    it.add('head', shell(HR, HN, z0, 1, off, cap=True, rows=16), mat(color), (0, 0, HC))
def rim(it, color, z0=0.12, tr=0.028, tz=0.05, off=0.012, **k):
    it.add('head', ring(HR[0] + off, HR[1] + off, tr, tz, **k), mat(color), (0, 0, HC + z0 * HR[2]))
def front(x, z):
    """머리 앞면의 y (머리 기준)"""
    r = (1 - abs((z - HC) / HR[2]) ** HN) ** (1 / HN)
    return -sqrt(max(0, 1 - (x / (HR[0] * r)) ** 2)) * HR[1] * r
def smooth(pts, times=2):
    """모서리를 깎아 둥글게"""
    for _ in range(times):
        pts = [q for i in range(len(pts)) for a, b in [(pts[i], pts[(i + 1) % len(pts)])]
               for q in ((a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25), (a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75))]
    return pts
def bow(it, j, color, at, s=1.0, rot=(0, 0, 0), knot=None):
    M = Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4()
    for sx in (1, -1):
        lobe = [(0.0, 0.022), (0.05, 0.062), (0.1, 0.07), (0.125, 0.045), (0.128, 0), (0.125, -0.045), (0.1, -0.07), (0.05, -0.062), (0.0, -0.022), (-0.01, 0)]
        c = 0.065; bm = puffy([((x - c) * s, z * s) for x, z in smooth(lobe)], 0.04 * s)
        bmesh.ops.transform(bm, matrix=M @ Matrix.Rotation(0 if sx > 0 else pi, 4, 'Z') @ Matrix.Translation((c * s, 0, 0)), verts=bm.verts)
        it.add(j, bm, mat(color))
    bm = ball((0.032 * s, 0.042 * s, 0.034 * s)); bmesh.ops.transform(bm, matrix=M, verts=bm.verts)
    it.add(j, bm, mat(knot or color))


# ───────────────────────── 모자
i = Item('ribbon'); bow(i, 'head', 'ff8fb0', (0.2, -0.2, HEADTOP - 0.005), 1.35, (-0.25, 0.42, 0.2), 'f56a94')

i = Item('sprout')
i.add('head', tube([(0, -0.17, HEADTOP - 0.07), (0.004, -0.175, HEADTOP + 0.01), (0, -0.18, HEADTOP + 0.09)], 0.013), mat('6fae5a'))
for s in (1, -1):
    i.add('head', ball((0.085, 0.026, 0.045)), mat('8fd06c'), (0.075 * s, -0.18, HEADTOP + 0.12), (0, -0.5 * s, 0))

i = Item('beret')
i.add('head', ball((0.335, 0.31, 0.1), 40, 18), mat('d9576b'), (0.035, 0.0, HEADTOP - 0.0), (0, 0.13, 0))
i.add('head', ring(0.25, 0.23, 0.03), mat('b8435a'), (0.0, 0, HEADTOP - 0.045), (0, 0.06, 0))

i = Item('beanie'); dome(i, '7fb2e5', 0.3); rim(i, 'fff3dd', 0.3, 0.03, 0.06, wob=0.13, n=20, seg=100)
for s in (1, -1): i.add('head', ball(0.085), mat('fff3dd'), (0.29 * s, 0, HEADTOP - 0.0))

i = Item('berry'); dome(i, 'f0566a', 0.22); rim(i, 'd9415a', 0.22, 0.024, 0.03)
for k in range(7):
    a = 2 * pi * k / 7
    i.add('head', ball((0.12, 0.04, 0.018)), mat('6fb857'), (cos(a) * 0.12, sin(a) * 0.12, HEADTOP + 0.03), (0, 0.1, a))
for lat, cnt, ph in ((0.42, 16, 0), (0.72, 16, 0.5)):
    for k in range(cnt):
        a = 2 * pi * (k + ph) / cnt; r = (1 - lat ** HN) ** (1 / HN)
        i.add('head', ball((0.009, 0.009, 0.016), 8, 6), mat('ffe9a8', 'CosFlat'), ((HR[0] * r + 0.022) * cos(a), (HR[1] * r + 0.022) * sin(a), HC + lat * (HR[2] + 0.022)))

i = Item('bunny')
i.add('head', tube([((HR[0] + 0.012) * se(t, HN)[0], -0.03, HC + (HR[2] + 0.012) * se(t, HN)[1]) for t in (pi * k / 32 for k in range(2, 31))], 0.022), mat('ffd9e4'))
for s in (1, -1):
    i.add('head', ball((0.075, 0.045, 0.2), 20, 16), mat('ffffff'), (0.17 * s, -0.03, HEADTOP + 0.16), (0, 0.2 * s, 0))
    i.add('head', ball((0.042, 0.02, 0.14), 16, 12), mat('ffb3c8', 'CosFlat'), (0.17 * s, -0.062, HEADTOP + 0.15), (0, 0.2 * s, 0))

i = Item('frog'); dome(i, '8ed081', 0.24); rim(i, '6fb866', 0.24, 0.022, 0.03)
for s in (1, -1):
    i.add('head', ball(0.095), mat('8ed081'), (0.2 * s, -0.12, HEADTOP + 0.035))
    i.add('head', ball((0.06, 0.03, 0.062)), mat('ffffff', 'CosFlat'), (0.2 * s, -0.195, HEADTOP + 0.05))
    i.add('head', ball((0.034, 0.02, 0.038), 14, 10), mat('2e2226', 'CosFlat'), (0.196 * s, -0.219, HEADTOP + 0.05))

i = Item('crown')
def crown_wall(r, h0, h1, n=6, sub=8):
    seg = n * sub; rows = [[], [], [], []]
    for k in range(seg):
        a = 2 * pi * k / seg - pi / 2; f = abs(((k / sub) % 1) * 2 - 1) # 0 골, 1 뾰족
        h = h0 + (h1 - h0) * f; R = r * (1 + 0.12 * h / h1)
        for row, (rr, z) in zip(rows, ((r, 0), (R, h), (R - 0.022, h), (r - 0.022, 0))): row.append((rr * cos(a), rr * sin(a), z))
    return grid(rows, wrap_v=True)[0]
CZ = HEADTOP - 0.035
i.add('head', crown_wall(0.225, 0.085, 0.18), mat('ffcf4d', 'CosMetal'), (0, 0, CZ))
i.add('head', ring(0.225, 0.225, 0.022), mat('ffdf7e', 'CosMetal'), (0, 0, CZ + 0.012))
for k in range(6):
    a = 2 * pi * k / 6 - pi / 2
    i.add('head', ball(0.026, 14, 10), mat(['ff6f91', '6fd3ff', 'b48cff'][k % 3]), (0.25 * cos(a), 0.25 * sin(a), CZ + 0.185))
    i.add('head', ball((0.022, 0.022, 0.026), 12, 8), mat(['6fd3ff', 'ff6f91'][k % 2]), (0.232 * cos(a), 0.232 * sin(a), CZ + 0.055))

i = Item('wizard')
W = Euler((-0.12, 0.3, 0))
def wiz(b, c, at=(0, 0, 0), rot=(0, 0, 0), kind='CosToon'):
    bmesh.ops.transform(b, matrix=Matrix.Translation(at) @ Euler(rot).to_matrix().to_4x4(), verts=b.verts)
    i.add('head', b, mat(c, kind), (0.17, -0.13, HEADTOP + 0.0), tuple(W))
wiz(ball((0.21, 0.21, 0.022), 36, 10), '6a55c8')
wiz(tube([(0, 0, 0.0), (0, 0, 0.07), (0.005, 0, 0.14), (0.02, 0, 0.2), (0.055, 0, 0.25), (0.1, 0, 0.27)], [0.125, 0.108, 0.082, 0.058, 0.036, 0.018], 24), '6a55c8')
wiz(ring(0.12, 0.12, 0.016, 0.024), 'ffd36e', (0, 0, 0.032))
wiz(puffy(star(0.05, 0.023), 0.018), 'ffe28a', (0.0, -0.098, 0.115), (0.25, 0, 0))

# ───────────────────────── 얼굴
EX, EZ = 0.128, HC - 0.035
def glasses(name, shape, frame, lens=None, kind='CosToon', r=0.0095):
    it = Item(name); y = front(EX, EZ) - 0.032
    for s in (1, -1):
        sh = [(x * s, z) for x, z in shape]
        if lens: it.add('head', puffy(sh, 0.012, 4), mat(lens), (EX * s, y, EZ), (0, 0, 0.12 * s))
        it.add('head', hoop(sh, r), mat(frame, kind), (EX * s, y, EZ), (0, 0, 0.12 * s))
        ex = max(p[0] for p in shape)
        side = [(s * (EX + ex - 0.004), y + 0.012, EZ + 0.01), (s * 0.29, front(0.29, EZ) - 0.018, EZ + 0.015), (s * 0.362, -0.14, EZ + 0.015), (s * (HR[0] + 0.008), 0.0, EZ + 0.015)]
        it.add('head', tube(side, r * 0.8, 8), mat(frame, kind))
    inn = max(-min(p[0] for p in shape), 0)
    w = EX - inn + 0.004
    it.add('head', tube([(-w, y, EZ + 0.012), (-w / 2, y - 0.004, EZ + 0.022), (0, y - 0.005, EZ + 0.025), (w / 2, y - 0.004, EZ + 0.022), (w, y, EZ + 0.012)], r * 0.9, 8), mat(frame, kind))
glasses('glasses', circle(0.083), '6b4a3a')
glasses('heartglasses', [(x, z - 0.005) for x, z in heart(0.095)], 'ff5f8a', 'ff9db9')
glasses('starglasses', star(0.122, 0.068), 'ffc93d', 'ffe48a', 'CosMetal')
i = Item('rudolph')
i.add('head', ball((0.044, 0.04, 0.04)), mat('f2435a'), (0, front(0, EZ - 0.03) - 0.018, EZ - 0.028))
i.add('head', ball((0.011, 0.006, 0.009), 10, 8), mat('ffffff', 'CosFlat'), (-0.014, front(0, EZ - 0.03) - 0.054, EZ - 0.01))

# ───────────────────────── 옷 (hips 기준: 바닥이 0)
NECK = 0.487
def on_body(z, off=0.0):
    zz = (z - BC) / BR[2]; r = (1 - min(0.999, abs(zz)) ** BN) ** (1 / BN) * (1 - BT * zz)
    return BR[0] * r + off, BR[1] * r + off

i = Item('scarf')
i.add('hips', ring(0.165, 0.15, 0.05, 0.045), mat('ff8a5c'), (0, 0, NECK - 0.02), (0.06, 0, 0))
for k in range(4):  # 늘어진 자락: 줄무늬 네 칸
    z = 0.425 - k * 0.043
    i.add('hips', puffy(smooth([(-0.045, 0.027), (0.045, 0.027), (0.047, -0.027), (-0.047, -0.027)], 2), 0.02, 3), mat(['ff8a5c', 'fff0d8'][k % 2]), (0.085 + k * 0.003, -on_body(z)[1] - 0.012, z), (0, -0.06, 0.18))

i = Item('bowtie'); bow(i, 'hips', '4f7fd6', (0, -0.196, 0.435), 0.72, (-0.1, 0, 0), '3a63b3')

i = Item('bell')
i.add('hips', ring(0.158, 0.143, 0.027, 0.024), mat('e8485c'), (0, 0, NECK - 0.03), (0.08, 0, 0))
i.add('hips', ball(0.046), mat('ffcf4d', 'CosMetal'), (0, -0.187, 0.415))
i.add('hips', ring(0.046, 0.046, 0.007, seg=24, rs=8), mat('ffe28a', 'CosMetal'), (0, -0.187, 0.415))
i.add('hips', ball((0.012, 0.008, 0.012), 10, 8), mat('5a3a2a', 'CosFlat'), (0, -0.231, 0.398))

i = Item('backpack')
i.add('hips', shell((0.135, 0.075, 0.135), 3.0, -0.999, 0.999, 0.0, thick=0.0, rows=18, seg=32), mat('f2b84b'), (0, 0.235, 0.32))
i.add('hips', shell((0.095, 0.03, 0.06), 3.0, -0.999, 0.999, 0.0, thick=0.0, rows=12, seg=28), mat('ffd98a'), (0, 0.312, 0.275))
i.add('hips', ball((0.015, 0.012, 0.015), 10, 8), mat('8a5a3c', 'CosFlat'), (0, 0.342, 0.3))
for s in (1, -1):
    pts = [(0.105 * s, 0.16, 0.43), (0.105 * s, 0.08, 0.525), (0.107 * s, -0.04, 0.528), (0.11 * s, -0.15, 0.45), (0.115 * s, -0.182, 0.36), (0.13 * s, -0.172, 0.27), (0.17 * s, -0.1, 0.21), (0.19 * s, 0.05, 0.21), (0.12 * s, 0.17, 0.24)]
    i.add('hips', tube(pts, 0.017, 8), mat('c98a34'))

i = Item('overall')
i.add('hips', shell(BR, BN, -0.93, -0.12, 0.014, BT, rows=10), mat('5f8fd0'), (0, 0, BC))
i.add('hips', ring(*on_body(BC - 0.12 * BR[2], 0.012), 0.012, 0.016), mat('4a76b5'), (0, 0, BC - 0.12 * BR[2]))
i.add('hips', sheet(lambda u, v: ((u - 0.5) * 0.19, -sqrt(max(0, 1 - ((u - 0.5) * 0.19 / 0.21) ** 2)) * on_body(0.26 + v * 0.15)[1] - 0.012, 0.26 + v * 0.15), 10, 8, 0.02), mat('5f8fd0'))
i.add('hips', puffy([(x * 0.052, z * 0.036) for x, z in ((-1, 1), (0, 1), (1, 1), (1, 0), (0.8, -0.8), (0, -1), (-0.8, -0.8), (-1, 0))], 0.008, 3), mat('7fabe3'), (0, -0.202, 0.33))
for s in (1, -1):
    pts = [(0.08 * s, -0.186, 0.4), (0.088 * s, -0.16, 0.47), (0.09 * s, -0.08, 0.527), (0.085 * s, 0.05, 0.53), (0.07 * s, 0.15, 0.46), (0.05 * s, 0.186, 0.35), (0.04 * s, 0.186, 0.28)]
    i.add('hips', tube(pts, 0.016, 8), mat('5f8fd0'))
    i.add('hips', ball((0.017, 0.012, 0.017), 12, 8), mat('ffd36e', 'CosMetal'), (0.08 * s, -0.203, 0.395))
    j = 'leg_L' if s > 0 else 'leg_R'
    i.add(j, shell((0.084, 0.086, 0.125), 3.5, -0.5, 0.6, 0.012, rows=8, seg=28), mat('5f8fd0'), (0.006 * s, -0.01, -0.093))
    i.add(j, ring(0.093, 0.095, 0.012, 0.02, seg=28, rs=8), mat('7fabe3'), (0.006 * s, -0.01, -0.093 - 0.5 * 0.125))

i = Item('tutu')
for (r0, r1, z0, z1, c, ph) in ((0.19, 0.34, 0.25, 0.165, 'ff9fc4', 0), (0.19, 0.31, 0.27, 0.215, 'ffc4dc', 0.5)):
    def f(u, v, r0=r0, r1=r1, z0=z0, z1=z1, ph=ph):
        a = 2 * pi * u; w = sin(a * 12 + ph * 2 * pi) * v
        r = r0 + (r1 - r0) * v + 0.008 * w
        return (r * cos(a), r * 0.93 * sin(a), z0 + (z1 - z0) * max(0, v) ** 1.4 + 0.017 * w)
    i.add('hips', sheet(f, 120, 5, 0.012, wrap=True), mat(c))
i.add('hips', ring(*on_body(0.27, 0.008), 0.018, 0.024), mat('ff7fae'), (0, 0, 0.275))
bow(i, 'hips', 'ff7fae', (0, -0.21, 0.275), 0.5)

i = Item('raincoat')
i.add('hips', shell(BR, BN, -0.72, 0.9, 0.014, BT, flare=0.035, rows=14), mat('ffd54a'), (0, 0, BC))
i.add('hips', ring(0.15, 0.137, 0.032, 0.026), mat('ffe27a'), (0, 0, NECK - 0.012), (0.06, 0, 0))
i.add('hips', tube([(0, -on_body(z, 0.018 + 0.035 * max(0, (0.9 - (z - BC) / BR[2]) / 1.62) ** 1.5)[1], z) for z in (0.45, 0.4, 0.34, 0.28, 0.22, 0.16)], 0.007, 6), mat('e0ae22'))
for z in (0.41, 0.32, 0.23):
    i.add('hips', ball((0.017, 0.01, 0.017), 12, 8), mat('4f9fd8'), (0.035, -on_body(z, 0.024 + 0.035 * max(0, (0.9 - (z - BC) / BR[2]) / 1.62) ** 1.5)[1], z))
for s, j in ((1, 'arm_L'), (-1, 'arm_R')):
    i.add(j, shell((0.066, 0.066, 0.15), 3.4, -0.45, 0.93, 0.012, rows=10, seg=26), mat('ffd54a'), (0, -0.002, -0.146))
    i.add(j, ring(0.074, 0.074, 0.013, 0.018, seg=26, rs=8), mat('ffe27a'), (0, -0.002, -0.146 - 0.45 * 0.15))

i = Item('cape')
def cape(u, v):
    a = pi / 2 + (u - 0.5) * (2.5 + 0.35 * v)
    r = 0.165 + 0.15 * v + 0.012 * sin(u * 2 * pi * 4.5) * v
    return (r * cos(a) * 1.05, r * sin(a) * 0.98 + 0.02 * v, 0.49 - 0.4 * v + 0.012 * cos(u * 2 * pi * 4) * v)
i.add('hips', sheet(cape, 48, 12, 0.016), mat('d8405a'))
i.add('hips', ring(0.16, 0.145, 0.028, 0.026), mat('fff3dd'), (0, 0, NECK - 0.018), (0.06, 0, 0))
i.add('hips', puffy(star(0.05, 0.026), 0.016), mat('ffcf4d', 'CosMetal'), (0, -0.19, 0.435))

i = Item('wings')
for s in (1, -1):
    for k, (l, w, ang, y) in enumerate(((0.19, 0.062, 0.95, 0), (0.165, 0.056, 1.45, 0.014), (0.125, 0.048, 1.95, 0.026))):
        d = Vector((sin(ang) * s, 0.0, cos(ang)))
        c = Vector((0.06 * s, 0.215 + y, 0.40)) + d * l * 0.95
        i.add('hips', ball((w, 0.024, l), 18, 14), mat(['ffffff', 'f3f0ff', 'e6e4ff'][k]), tuple(c + Vector((0, 0.05, 0))), (0, ang * s, 0.22 * s))

# ───────────────────────── 키링 장식 (charm: 머리 옆 모서리에서 대롱대롱. 원점이 끈의 끝)
def cord(it, color='ff8fb0', l=0.1):
    # 머리 옆에 단추로 꿰매 단 끈
    it.add('charm', tube([(-0.075, 0, 0.012), (-0.035, 0, 0.024), (-0.006, 0, 0.01), (0.002, 0, -l * 0.5), (0, 0, -l)], 0.0075, 8), mat(color))
    it.add('charm', ball((0.014, 0.024, 0.024), 14, 10), mat('fff0d8'), (-0.07, 0, 0.012), (0, -0.6, 0))
    it.add('charm', ring(0.017, 0.017, 0.006, seg=18, rs=8), mat('d5d8e2', 'CosMetal'), (0, 0, -l - 0.012), (pi / 2, 0, 0))
CZ = -0.2
def charm(name, c='ff8fb0'):
    it = Item(name); cord(it, c); return it
i = charm('c_star', 'ffb35c'); i.add('charm', puffy(star(0.088, 0.046), 0.035), mat('ffd84d'), (0, 0, CZ))
for s in (1, -1): i.add('charm', ball((0.008, 0.005, 0.012), 10, 8), mat('4a342c', 'CosFlat'), (0.018 * s, -0.036, CZ))
i = charm('c_berry', '7fc16a')
i.add('charm', tube([(0, 0, CZ + 0.028), (0, 0, CZ), (0, 0, CZ - 0.032), (0, 0, CZ - 0.058)], [0.052, 0.06, 0.042, 0.02], 18), mat('f0566a'))
for k in range(5):
    a = 2 * pi * k / 5; i.add('charm', ball((0.036, 0.015, 0.009), 12, 8), mat('6fb857'), (0.03 * cos(a), 0.03 * sin(a), CZ + 0.072), (0, 0.35, a))
for x, z in ((0.026, 0.02), (-0.026, 0.02), (0, -0.005), (0.022, -0.03), (-0.022, -0.03)):
    i.add('charm', ball((0.005, 0.005, 0.009), 8, 6), mat('ffe9a8', 'CosFlat'), (x, -0.054 + abs(z) * 0.3 + abs(x) * 0.25, CZ + z))
i = charm('c_clover', '8fd06c')
for k in range(4):
    a = pi / 2 * k + pi / 4
    bm_ = puffy(heart(0.046), 0.018); bmesh.ops.transform(bm_, matrix=Matrix.Rotation(-a, 4, 'Y') @ Matrix.Translation((0, 0, 0.047)), verts=bm_.verts)
    i.add('charm', bm_, mat('6cc070'), (0, 0, CZ + 0.005))
i.add('charm', tube([(0, 0.004, CZ), (0.012, 0.004, CZ - 0.06), (0.03, 0.004, CZ - 0.1)], 0.008, 8), mat('4f9f58'))
i = charm('c_moon', 'b9a6ff')
i.add('charm', tube([(0.066 * cos(a) + 0.012, 0, CZ + 0.066 * sin(a)) for a in (pi * (0.36 + 1.28 * k / 14) for k in range(15))], [0.006 + 0.03 * sin(pi * k / 14) for k in range(15)], 14), mat('ffe58a'))
i.add('charm', puffy(star(0.026, 0.013, sub=2), 0.01), mat('ffffff'), (0.045, 0, CZ + 0.012))
i = charm('c_pudding', 'ffd36e')
i.add('charm', tube([(0, 0, CZ - 0.04), (0, 0, CZ - 0.02), (0, 0, CZ + 0.01), (0, 0, CZ + 0.026)], [0.07, 0.069, 0.058, 0.052], 22), mat('ffe08a'))
i.add('charm', tube([(0, 0, CZ + 0.03), (0, 0, CZ + 0.042)], [0.056, 0.05], 22), mat('a8603a'))
for a, l in ((-1.6, 0.03), (-0.6, 0.018), (-2.5, 0.02), (0.8, 0.028), (2.2, 0.024)):
    i.add('charm', ball((0.013, 0.01, l), 10, 8), mat('a8603a'), (0.057 * cos(a), 0.057 * sin(a), CZ + 0.028 - l * 0.4))
for s in (1, -1): i.add('charm', ball((0.007, 0.004, 0.011), 10, 8), mat('4a342c', 'CosFlat'), (0.022 * s, -0.0665, CZ - 0.018))
i = charm('c_mini', 'f08c8c')
i.add('charm', shell((0.066, 0.06, 0.06), 3.0, -0.999, 0.999, 0.0, thick=0, rows=16, seg=28), mat('fff6ee'), (0, 0, CZ + 0.012))
i.add('charm', shell((0.036, 0.032, 0.036), 3.0, -0.999, 0.999, 0.0, thick=0, rows=12, seg=22), mat('fff6ee'), (0, 0, CZ - 0.068))
for s in (1, -1):
    i.add('charm', ball((0.014, 0.014, 0.027), 12, 8), mat('fff6ee'), (0.036 * s, -0.004, CZ - 0.068), (0, -0.5 * s, 0))
    i.add('charm', ball((0.016, 0.017, 0.02), 12, 8), mat('fff6ee'), (0.017 * s, 0, CZ - 0.104))
    i.add('charm', ball((0.008, 0.005, 0.011), 10, 8), mat('241d20', 'CosFlat'), (0.024 * s, -0.0585, CZ + 0.008))
    i.add('charm', ball((0.009, 0.004, 0.005), 10, 6), mat('ffb3b8', 'CosFlat'), (0.041 * s, -0.056, CZ - 0.008))
i = charm('c_gem', 'ff6fa5')
def gem():
    P = [(x, z) for x, z in heart(0.082, 14)]
    rows = [[(x * s, y, z * s) for x, z in P] for s, y in ((0.55, -0.034), (1, 0), (0.55, 0.034))]
    b, V = grid(rows); b.faces.new(V[0]); b.faces.new(V[2]); return b
o = i.add('charm', gem(), mat('ff4f8f', 'CosMetal'), (0, 0, CZ))
for p in o.data.polygons: p.use_smooth = False
i.add('charm', ball((0.012, 0.004, 0.008), 10, 6), mat('ffffff', 'CosFlat'), (-0.022, -0.035, CZ + 0.03), (0, 0.5, 0))

# ───────────────────────── 메는 가방 (bag_*, 금화로 삼. 목록은 web/src/bags.js)
# hips: 어깨끈, pack: 등에 붙는 가방 몸통 (망토를 입으면 게임에서 뒤로 조금 물림). 머리 밑(z 0.49)을 넘지 않게
def box(w, d, h, n=4.0, seg=40): return shell((w, d, h), n, -0.999, 0.999, 0.0, thick=0.0, rows=18, seg=seg)
def straps(it, color, x=0.105, r=0.017, y=0.17, top=0.43, low=0.2):
    for s in (1, -1):
        it.add('hips', tube([(x * s, y, top), (x * s, 0.08, 0.527), ((x + 0.002) * s, -0.04, 0.53), ((x + 0.005) * s, -0.15, 0.452), ((x + 0.01) * s, -0.184, 0.36), ((x + 0.025) * s, -0.174, 0.27), (0.174 * s, -0.1, low + 0.01), (0.194 * s, 0.05, low), ((x + 0.02) * s, y, low + 0.03)], r, 8), mat(color))
def slab(w, h, d, n=3): return puffy(smooth([(-w, h), (w, h), (w, -h), (-w, -h)], 2), d, n)

# 1. 천 주머니: 한쪽 어깨에 걸치는 조임 주머니
i = Item('pouch', 'bag')
i.add('pack', tube([(0, 0.215, 0.17), (0, 0.225, 0.2), (0, 0.23, 0.27), (0, 0.225, 0.33), (0, 0.215, 0.37), (0, 0.212, 0.385)], [0.05, 0.085, 0.098, 0.078, 0.036, 0.03], 24), mat('d9b48a'))
i.add('pack', ring(0.036, 0.036, 0.012, seg=24, rs=8), mat('e8735a'), (0, 0.213, 0.378))
i.add('pack', ring(0.034, 0.034, 0.018, 0.022, seg=40, rs=8, wob=0.35, n=8), mat('e6c8a2'), (0, 0.211, 0.402))
i.add('pack', slab(0.034, 0.032, 0.008), mat('8fc3e8'), (0.03, 0.322, 0.27), (0, 0.2, -0.25))
i.add('hips', tube([(0.03, 0.2, 0.39), (0.1, 0.12, 0.5), (0.115, 0.0, 0.54), (0.09, -0.11, 0.505), (0.02, -0.19, 0.41), (-0.07, -0.192, 0.32), (-0.15, -0.15, 0.24), (-0.2, 0.0, 0.2), (-0.13, 0.16, 0.2), (-0.03, 0.21, 0.2)], 0.014, 8), mat('e8735a'))

# 2. 병아리 배낭
i = Item('chick', 'bag')
i.add('pack', box(0.13, 0.082, 0.135, 2.6), mat('ffd84f'), (0, 0.235, 0.315))
for s in (1, -1):
    i.add('pack', ball((0.012, 0.007, 0.015), 12, 8), mat('3a2a2e', 'CosFlat'), (0.045 * s, 0.309, 0.355))
    i.add('pack', ball((0.017, 0.006, 0.011), 12, 8), mat('ff9d8a', 'CosFlat'), (0.078 * s, 0.297, 0.33))
    i.add('pack', ball((0.03, 0.045, 0.055), 16, 12), mat('ffc22e'), (0.132 * s, 0.24, 0.3), (0, 0.35 * -s, 0))
    i.add('pack', ball((0.028, 0.032, 0.014), 14, 10), mat('ff9a3d'), (0.045 * s, 0.27, 0.178))
i.add('pack', ball((0.024, 0.024, 0.014), 14, 10), mat('ff9a3d'), (0, 0.322, 0.332))
for x, a in ((-0.014, -0.45), (0.0, 0.0), (0.014, 0.45)): i.add('pack', ball((0.01, 0.01, 0.028), 10, 8), mat('ffc22e'), (x * 1.5, 0.235, 0.462), (0, a, 0))
straps(i, 'ff9a3d')

# 3. 빨간 책가방
i = Item('satchel', 'bag')
i.add('pack', box(0.15, 0.078, 0.14, 5.0), mat('d94a52'), (0, 0.24, 0.31))
i.add('pack', sheet(lambda u, v: ((u - 0.5) * (0.306 - 0.03 * max(0, v - 0.8) * 5), 0.245 + 0.083 * sin(min(1, v / 0.35) * pi / 2) + 0.004 * v, 0.462 - (0.0 if v < 0.12 else (v - 0.12) * 0.205)), 14, 16, 0.016), mat('f0666c'))
for s in (1, -1):
    i.add('pack', slab(0.013, 0.085, 0.007), mat('8a3036'), (0.075 * s, 0.338, 0.345))
    i.add('pack', slab(0.023, 0.018, 0.012), mat('ffcf4d', 'CosMetal'), (0.075 * s, 0.345, 0.272))
i.add('pack', slab(0.05, 0.027, 0.01), mat('b93a43'), (0, 0.32, 0.222))
i.add('pack', tube([(-0.035, 0.24, 0.45), (-0.03, 0.24, 0.483), (0.03, 0.24, 0.483), (0.035, 0.24, 0.45)], 0.009, 8), mat('8a3036'))
straps(i, '8a3036', 0.108)

# 4. 등산 배낭: 침낭과 옆 주머니
i = Item('hiker', 'bag')
i.add('pack', box(0.15, 0.1, 0.15, 3.4), mat('4fa77a'), (0, 0.262, 0.31))
i.add('pack', box(0.155, 0.106, 0.045, 3.0), mat('3b8761'), (0, 0.264, 0.435))
i.add('pack', box(0.098, 0.04, 0.065, 3.2), mat('6cc495'), (0, 0.36, 0.268))
i.add('pack', tube([(-0.075, 0.402, 0.292), (0.075, 0.402, 0.292)], 0.006, 6), mat('ffd36e'))
for s in (1, -1):
    i.add('pack', box(0.04, 0.062, 0.07, 3.0, 24), mat('6cc495'), (0.166 * s, 0.262, 0.262))
    i.add('pack', slab(0.011, 0.055, 0.006), mat('ffb04d'), (0.07 * s, 0.367, 0.395))
i.add('pack', tube([(-0.17, 0.268, 0.128), (0.17, 0.268, 0.128)], 0.054, 20), mat('ff9a5c'))
for s in (1, -1):
    i.add('pack', ring(0.057, 0.057, 0.009, seg=28, rs=8), mat('8a5a3c'), (0.1 * s, 0.268, 0.128), (0, pi / 2, 0))
    i.add('pack', ring(0.024, 0.024, 0.006, seg=20, rs=6), mat('ffd9b8'), (0.214 * s, 0.268, 0.128), (0, pi / 2, 0))
i.add('pack', ring(0.024, 0.024, 0.007, seg=24, rs=8), mat('ffcf4d', 'CosMetal'), (0.125, 0.366, 0.35), (pi / 2, 0, 0))
straps(i, '3b8761', 0.112, 0.02)

# 5. 여행 트렁크: 모서리 쇠장식과 여행 스티커
i = Item('trunk', 'bag')
i.add('pack', box(0.215, 0.1, 0.165, 6.5, 48), mat('b9794a'), (0, 0.268, 0.3))
for x in (-0.115, 0.115): i.add('pack', box(0.02, 0.106, 0.171, 6.5, 32), mat('7d4a2c'), (x, 0.268, 0.3))
for x in (-0.19, 0.19):
    for z in (0.16, 0.44): i.add('pack', box(0.034, 0.094, 0.034, 4, 24), mat('ffcf4d', 'CosMetal'), (x, 0.285, z))
for x in (-0.115, 0.115): i.add('pack', slab(0.026, 0.02, 0.012), mat('ffcf4d', 'CosMetal'), (x, 0.38, 0.36))
i.add('pack', puffy(heart(0.034), 0.008), mat('ff7fa5'), (0.0, 0.37, 0.355), (0, 0.2, 0))
i.add('pack', puffy(star(0.04, 0.021), 0.008), mat('ffe28a'), (0.045, 0.37, 0.245), (0, -0.2, 0))
i.add('pack', puffy(circle(0.034), 0.008), mat('7fc4f0'), (-0.045, 0.37, 0.25))
i.add('pack', tube([(-0.05, 0.268, 0.455), (-0.043, 0.268, 0.492), (0.043, 0.268, 0.492), (0.05, 0.268, 0.455)], 0.012, 8), mat('7d4a2c'))
straps(i, '7d4a2c', 0.112, 0.02)

# 6. 별빛 보물 가방: 뚜껑이 열릴 만큼 가득 찬 보물
i = Item('starry', 'bag')
i.add('pack', box(0.215, 0.115, 0.15, 3.6, 48), mat('6a55c8'), (0, 0.285, 0.275))
i.add('pack', box(0.219, 0.119, 0.026, 3.6, 48), mat('ffcf4d', 'CosMetal'), (0, 0.285, 0.385))
i.add('pack', box(0.13, 0.04, 0.075, 3.2), mat('8b78e6'), (0, 0.39, 0.235))
i.add('pack', puffy(star(0.066, 0.034), 0.022), mat('ffe28a', 'CosMetal'), (0, 0.432, 0.245))
for x, y, r, c in ((-0.13, 0.33, 0.044, 'ff7fa5'), (-0.045, 0.345, 0.05, '6fd3ff'), (0.05, 0.34, 0.046, '8fe0a0'), (0.135, 0.33, 0.044, 'ffb04d'), (-0.09, 0.26, 0.045, 'ffe28a'), (0.09, 0.26, 0.045, 'd9a8ff')):
    i.add('pack', ball(r, 16, 12), mat(c), (x, y, 0.42))
for s in (1, -1):
    i.add('pack', box(0.038, 0.075, 0.07, 3.0, 24), mat('8b78e6'), (0.226 * s, 0.285, 0.225))
    i.add('pack', puffy(star(0.03, 0.015), 0.012), mat('ffe28a', 'CosMetal'), (0.268 * s, 0.285, 0.23), (0, 0, pi / 2))
    i.add('pack', ball((0.012, 0.006, 0.012), 10, 8), mat('ffffff', 'CosFlat'), (0.165 * s, 0.386, 0.325))
straps(i, 'ffcf4d', 0.112, 0.021)

# 저장 (모두 제자리에 겹쳐 있으니, 볼 때는 cos_* 를 하나씩 켜서 봄)
os.makedirs(OUT, exist_ok=True)
roots = [o for o in scene.objects if o.name.startswith(('cos_', 'bag_'))]
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), 'closet.blend'))
print('items', len(roots))
