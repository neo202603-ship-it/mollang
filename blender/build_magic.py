"""마법서 조각(찢어진 책장) 모델: prop_lift(들어 올려 떨어뜨리기), prop_squash(쪼그라트려 터뜨리기), prop_gust(머리 위에 모은 바람을 쏟아 퍼뜨리기).
실행: blender -b -P build_magic.py -- magic
      blender -b magic/magic.blend -P export_glb.py -- magic/magic.glb 'prop_*'
책장은 살짝 말린 양피지이고 아래와 한쪽 옆이 찢겨 있습니다. 무늬는 같은 곡면을 따라 도톰하게 얹습니다.
원점은 책장 가운데, 앞면은 -Y (게임에서는 +Z). 조각마다 뒷장 색과 무늬가 다릅니다. 새 마법은 page() 아래에 무늬를 더하면 됩니다."""
import bpy, bmesh, math, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
W, H = 0.36, 0.46
COLORS = {'page': (1.0, 0.93, 0.76), 'pageedge': (0.87, 0.70, 0.46), 'liftink': (0.20, 0.56, 0.95), 'squashink': (0.93, 0.27, 0.62), 'liftback': (0.45, 0.76, 1.0), 'squashback': (1.0, 0.56, 0.78), 'gustink': (0.04, 0.66, 0.55), 'gustback': (0.50, 0.92, 0.80), 'pagegold': (1.0, 0.76, 0.25)}
_m = {}
def M(k):
    if k not in _m: _m[k] = toon_material(f'Prop_{k}', COLORS[k], fuzz=0.4, grain=0.6)
    return _m[k]

def bend(x, z):
    """책장의 말림: 위 오른쪽 귀퉁이는 앞으로, 아래는 뒤로"""
    u, v = x / W + 0.5, z / H + 0.5
    return -0.05 * max(0, u + v - 1.35) ** 1.5 * 3 + 0.05 * (0.5 - v) ** 2 * 2 + 0.018 * math.sin(u * math.pi)

def add(name, bm, parent, key, outline=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    me.materials.append(M(key)); o.parent = parent
    if not outline: o['no_outline'] = 1
    return o

def sheet(name, parent, key, scale, back, thick, seed, outline):
    """찢어진 책장 한 장"""
    rnd = random.Random(seed); nx, nz = 18, 22
    tearB = [0.030 * rnd.random() + 0.018 * math.sin(i * 1.3 + seed) for i in range(nx + 1)]
    tearL = [0.022 * rnd.random() + 0.010 * math.sin(i * 1.7 + seed) for i in range(nz + 1)]
    bm = bmesh.new(); rows = {}
    for side in (0, 1):
        for j in range(nz + 1):
            for i in range(nx + 1):
                u, v = i / nx, j / nz
                x = (u - 0.5) * W + tearL[j] * (1 - u) ** 3; z = (v - 0.5) * H + tearB[i] * (1 - v) ** 3
                x *= scale; z *= scale
                rows[side, i, j] = bm.verts.new((x, bend(x, z) + back + side * thick, z))
    for side in (0, 1):
        for j in range(nz):
            for i in range(nx):
                q = [rows[side, i, j], rows[side, i + 1, j], rows[side, i + 1, j + 1], rows[side, i, j + 1]]
                bm.faces.new(q if side == 0 else q[::-1])
    rim = [(i, 0) for i in range(nx)] + [(nx, j) for j in range(nz)] + [(i, nz) for i in range(nx, 0, -1)] + [(0, j) for j in range(nz, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        bm.faces.new([rows[(0, *b)], rows[(0, *a)], rows[(1, *a)], rows[(1, *b)]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.smooth = True
    return add(name, bm, parent, key, outline)

def ink(name, parent, key, pts, t=0.012):
    """책장 곡면 위에 얹은 도톰한 무늬. pts 는 앞에서 본 (x, z) 테두리"""
    bm = bmesh.new()
    f = [bm.verts.new((x, bend(x, z) - t, z)) for x, z in pts]; b = [bm.verts.new((x, bend(x, z) + 0.002, z)) for x, z in pts]
    bm.faces.new(f); bm.faces.new(b[::-1])
    for i in range(len(pts)):
        j = (i + 1) % len(pts); bm.faces.new([f[j], f[i], b[i], b[j]])
    bmesh.ops.triangulate(bm, faces=[q for q in bm.faces if len(q.verts) > 4])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    add(name, bm, parent, key, False)

def turn(pts, a, dx=0, dz=0):
    return [(x * math.cos(a) - z * math.sin(a) + dx, x * math.sin(a) + z * math.cos(a) + dz) for x, z in pts]
def star(r, r2, n, dx=0, dz=0):
    return [((r if i % 2 == 0 else r2) * math.sin(i * math.pi / n) + dx, (r if i % 2 == 0 else r2) * math.cos(i * math.pi / n) + dz) for i in range(2 * n)]
def arrow(w, L, h):  # 위로 향한 화살표, 원점은 꼬리
    return [(-w, 0), (w, 0), (w, L - h), (w * 2.6, L - h), (0, L), (-w * 2.6, L - h), (-w, L - h)]
def oval(rx, rz, dx, dz, n=20):
    return [(rx * math.cos(i * 2 * math.pi / n) + dx, rz * math.sin(i * 2 * math.pi / n) + dz) for i in range(n)]

def page(kind, seed, x):
    r = bpy.data.objects.new(f'prop_{kind}', None); scene.collection.objects.link(r); r.location = (x, 0, 0)
    sheet(f'{kind}_back', r, f'{kind}back', 1.12, 0.008, 0.008, seed, True)
    sheet(f'{kind}_page', r, 'page', 0.97, -0.004, 0.010, seed, False)
    ink(f'{kind}_star', r, 'pagegold', star(0.030, 0.013, 5, -0.105, 0.165))
    for i in range(2): ink(f'{kind}_line{i}', r, 'pageedge', [(-0.10 + i * 0.03, -0.163 - i * 0.024), (0.12 - i * 0.03, -0.163 - i * 0.024), (0.12 - i * 0.03, -0.152 - i * 0.024), (-0.10 + i * 0.03, -0.152 - i * 0.024)], 0.006)
    return r

r = page('lift', 3, -0.35)
ink('lift_arrow', r, 'liftink', [(px, pz - 0.045) for px, pz in arrow(0.026, 0.19, 0.085)])
ink('lift_ground', r, 'liftink', oval(0.095, 0.020, 0, -0.095))
for s in (-1, 1): ink(f'lift_mini{s}', r, 'pagegold', [(px + s * 0.108, pz - 0.03) for px, pz in arrow(0.010, 0.085, 0.036)])

r = page('squash', 8, 0.35)
ink('squash_burst', r, 'pagegold', star(0.062, 0.030, 8, 0, 0.02), 0.014)
for i in range(4):
    a = math.pi / 4 + i * math.pi / 2
    ink(f'squash_arrow{i}', r, 'squashink', turn(arrow(0.014, 0.085, 0.042), a, math.sin(a) * 0.148, 0.02 - math.cos(a) * 0.148))

def swirl(name, parent, key, r0, r1, turns, w, dz, n=48, t=0.012):
    """가운데에서 바깥으로 풀리는 소용돌이 띠 (양 끝은 가늘게)"""
    bm = bmesh.new(); rings = []
    for i in range(n + 1):
        u = i / n; a = u * turns * 2 * math.pi; rr = r0 + (r1 - r0) * u; h = w * (0.35 + 0.65 * math.sin(math.pi * u))
        q = [((rr + s * h) * math.cos(a), (rr + s * h) * math.sin(a) + dz) for s in (-1, 1)]
        rings.append([bm.verts.new((x, bend(x, z) + d, z)) for x, z, d in [(*q[0], -t), (*q[1], -t), (*q[1], 0.002), (*q[0], 0.002)]])
    for a, b in zip(rings, rings[1:]):
        for k in range(4): bm.faces.new([a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]])
    bm.faces.new(rings[0]); bm.faces.new(rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    add(name, bm, parent, key, False)
r = page('gust', 14, 1.05)
swirl('gust_swirl', r, 'gustink', 0.012, 0.100, 1.75, 0.0125, 0.055)
ink('gust_down', r, 'pagegold', [(-x, -0.050 - z * 0.62) for x, z in arrow(0.014, 0.085, 0.045)])
for s in (-1, 1): ink(f'gust_out{s}', r, 'gustink', turn(arrow(0.012, 0.105, 0.045), -s * 1.35, s * 0.022, -0.105))

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'magic.blend'))
print('saved', [o.name for o in scene.objects if o.parent is None])
