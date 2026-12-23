"""가게에서 파는 마법 카드 3장과 특수 아이템 3개 모델: prop_iceCard, prop_starCard, prop_magnetCard, prop_sandglass, prop_lifeHeart, prop_guard.
실행: blender -b -P build_goods.py -- goods
      blender -b goods/goods.blend -P export_glb.py -- goods/goods.glb 'prop_*'
원점은 물건 가운데, 앞면은 -Y (게임에서는 +Z). 카드는 card() 한 틀에 바탕색과 무늬만 다릅니다."""
import bpy, bmesh, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COLORS = {
    'cardgold': (1.0, 0.80, 0.32), 'cardwhite': (1.0, 0.98, 0.93),
    'iceback': (0.42, 0.78, 1.0), 'starback': (0.40, 0.30, 0.78), 'magnetback': (1.0, 0.55, 0.66),
    'icemark': (0.93, 0.99, 1.0), 'starmark': (1.0, 0.86, 0.30), 'startail': (1.0, 0.62, 0.42),
    'magnetred': (0.93, 0.20, 0.30), 'magnettip': (0.95, 0.96, 1.0),
    'wood': (0.72, 0.45, 0.28), 'glass': (0.80, 0.94, 1.0), 'sand': (1.0, 0.74, 0.30),
    'heart': (1.0, 0.33, 0.50), 'heartshine': (1.0, 0.84, 0.90),
    'guardblue': (0.34, 0.58, 0.95), 'guardrim': (0.86, 0.89, 0.96),
}
_m = {}
def M(k):
    if k not in _m: _m[k] = toon_material(f'Prop_{k}', COLORS[k], fuzz=0.3, grain=0.4)
    return _m[k]

def root(kind, x):
    r = bpy.data.objects.new(f'prop_{kind}', None); scene.collection.objects.link(r); r.location = (x, 0, 0)
    return r

def add(name, bm, parent, key, outline=True, smooth=False):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.smooth = smooth
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    me.materials.append(M(key)); o.parent = parent
    if not outline: o['no_outline'] = 1
    return o

def slab(name, parent, key, pts, front, back, bevel=0.0, outline=True):
    """(x, z) 테두리를 앞뒤로 두께를 준 판. front 가 작을수록 앞"""
    bm = bmesh.new()
    f = [bm.verts.new((x, front, z)) for x, z in pts]; b = [bm.verts.new((x, back, z)) for x, z in pts]
    ff = bm.faces.new(f); bm.faces.new(b[::-1])
    for i in range(len(pts)):
        j = (i + 1) % len(pts); bm.faces.new([f[j], f[i], b[i], b[j]])
    if bevel: bmesh.ops.bevel(bm, geom=list(ff.edges), offset=bevel, segments=3, profile=0.5, affect='EDGES')
    bmesh.ops.triangulate(bm, faces=[q for q in bm.faces if len(q.verts) > 4])
    return add(name, bm, parent, key, outline)

def lathe(name, parent, key, prof, n=28, outline=True):
    """(반지름, z) 옆모습을 돌려 만든 그릇"""
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(i * 2 * math.pi / n), r * math.sin(i * 2 * math.pi / n), z)) for i in range(n)] for r, z in prof]
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    return add(name, bm, parent, key, outline, True)

def rounded(w, h, r, n=6):
    out = []
    for cx, cz, a0 in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n); out.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    return out
def star(r, r2, n, dx=0, dz=0):
    return [((r if i % 2 == 0 else r2) * math.sin(i * math.pi / n) + dx, (r if i % 2 == 0 else r2) * math.cos(i * math.pi / n) + dz) for i in range(2 * n)]
def turn(pts, a, dx=0, dz=0):
    return [(x * math.cos(a) - z * math.sin(a) + dx, x * math.sin(a) + z * math.cos(a) + dz) for x, z in pts]
def bar(w, z0, z1): return [(-w, z0), (w, z0), (w, z1), (-w, z1)]

# ── 카드: 금테 + 바탕 + 무늬. 마법서 조각(찢어진 책장)과 헷갈리지 않게 반듯하고 도톰함
W, H = 0.33, 0.46
def card(kind, x, back):
    r = root(kind, x)
    slab(f'{kind}_rim', r, 'cardgold', rounded(W, H, 0.045), -0.016, 0.016, 0.006)
    slab(f'{kind}_face', r, back, rounded(W - 0.045, H - 0.045, 0.03), -0.021, -0.010, outline=False)
    slab(f'{kind}_rear', r, back, rounded(W - 0.045, H - 0.045, 0.03), 0.010, 0.021, outline=False)
    for s in (-1, 1): slab(f'{kind}_pip{s}', r, 'cardgold', star(0.020, 0.009, 4, s * 0.108, s * 0.172), -0.027, -0.018, outline=False)
    return r

r = card('iceCard', -1.0, 'iceback')
for i in range(3):  # 눈꽃: 막대 셋 + 가지
    a = i * math.pi / 3
    slab(f'ice_bar{i}', r, 'icemark', turn(bar(0.011, -0.115, 0.115), a), -0.034 - i * 0.001, -0.018, outline=False)
    for s in (0, math.pi):
        for t in (-1, 1):
            p = turn(bar(0.009, 0, 0.044), t * 0.85, 0, 0.062)
            slab(f'ice_twig{i}{s:.0f}{t}', r, 'icemark', turn(p, a + s), -0.032, -0.018, outline=False)

r = card('starCard', -0.5, 'starback')
slab('star_big', r, 'starmark', turn(star(0.074, 0.035, 5), 0.2, -0.038, -0.045), -0.038, -0.018, 0.005, outline=False)
for i, (dx, dz, L) in enumerate(((0.030, 0.030, 0.115), (0.062, -0.006, 0.085), (-0.010, 0.050, 0.075))):  # 꼬리 세 줄
    slab(f'star_tail{i}', r, 'startail' if i else 'starmark', turn([(-0.010, 0), (0.010, 0), (0.002, L), (-0.002, L)], -0.72, dx, dz), -0.029, -0.018, outline=False)
slab('star_small', r, 'cardwhite', star(0.024, 0.011, 5, -0.078, 0.095), -0.030, -0.018, outline=False)

r = card('magnetCard', 0.0, 'magnetback')
def arc(r0, r1, n=18): return [(r1 * math.cos(math.pi * i / n), -r1 * math.sin(math.pi * i / n)) for i in range(n + 1)] + [(r0 * math.cos(math.pi * i / n), -r0 * math.sin(math.pi * i / n)) for i in range(n, -1, -1)]
up = lambda pts, d: [(x, z + d) for x, z in pts]
slab('magnet_bow', r, 'magnetred', up(arc(0.040, 0.092), -0.025), -0.040, -0.018, outline=False)
for s in (-1, 1):
    x0, x1 = sorted((s * 0.040, s * 0.092))
    slab(f'magnet_leg{s}', r, 'magnetred', [(x0, -0.025), (x1, -0.025), (x1, 0.030), (x0, 0.030)], -0.040, -0.018, outline=False)
    slab(f'magnet_tip{s}', r, 'magnettip', [(x0, 0.030), (x1, 0.030), (x1, 0.072), (x0, 0.072)], -0.040, -0.018, outline=False)
    slab(f'magnet_pull{s}', r, 'cardgold', turn([(-0.007, 0), (0.007, 0), (0.007, 0.040), (-0.007, 0.040)], -s * 0.35, s * 0.072, 0.092), -0.030, -0.018, outline=False)

# ── 모래시계: 나무 받침 둘, 기둥 셋, 유리 두 방울, 모래
r = root('sandglass', 0.5)
for s in (-1, 1): lathe(f'sand_cap{s}', r, 'wood', [(0.120, s * 0.205 - 0.022), (0.135, s * 0.205 - 0.010), (0.135, s * 0.205 + 0.010), (0.120, s * 0.205 + 0.022)])
glass = [(0.090 * math.sin(math.pi * min(1, (0.19 - abs(z)) / 0.19 * 0.42 + 0.42)) if abs(z) > 0.055 else 0.020 + 0.055 * (abs(z) / 0.055) ** 1.4, z) for z in [i * 0.019 - 0.19 for i in range(21)]]
lathe('sand_glass', r, 'glass', glass)
lathe('sand_low', r, 'sand', [(0.094, -0.184), (0.096, -0.135), (0.082, -0.112), (0.004, -0.080)], outline=False)
lathe('sand_high', r, 'sand', [(0.026, 0.016), (0.079, 0.056), (0.092, 0.085), (0.093, 0.105)], outline=False)
for i in range(3):
    a = math.pi / 2 + i * 2 * math.pi / 3; bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=0.012, radius2=0.012, depth=0.39)
    o = add(f'sand_post{i}', bm, r, 'wood', smooth=True); o.location = (0.118 * math.cos(a), 0.118 * math.sin(a), 0)

# ── 하트: 통통한 입체
r = root('lifeHeart', 1.0)
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=36, v_segments=24, radius=1)
for v in bm.verts:  # 하트 곡선을 앞뒤로 부풀림
    x, y, z = v.co; k = math.hypot(x, z)
    if k > 1e-6:
        t = math.atan2(x, z); hx = 16 * math.sin(t) ** 3; hz = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        v.co.x = hx / 17 * 0.19 * k; v.co.z = (hz + 2.5) / 17 * 0.19 * k
    else: v.co.x = 0; v.co.z = 2.5 / 17 * 0.19
    v.co.y = y * 0.088
add('heart_body', bm, r, 'heart', smooth=True)
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=1)
for v in bm.verts: v.co.x *= 0.036; v.co.y *= 0.014; v.co.z *= 0.022
o = add('heart_shine', bm, r, 'heartshine', outline=False, smooth=True); o.location = (-0.088, -0.066, 0.088); o.rotation_euler = (0.35, -0.6, 0)

# ── 방패: 은테 + 파란 바탕 + 금별
r = root('guard', 1.5)
def shield(k):
    side = [(0.0, 0.215), (0.075, 0.190), (0.165, 0.180), (0.170, 0.060), (0.150, -0.050), (0.095, -0.150), (0.0, -0.225)]
    return [(x * k, z * k) for x, z in side] + [(-x * k, z * k) for x, z in side[-2:0:-1]]
slab('guard_rim', r, 'guardrim', shield(1.0), -0.030, 0.026, 0.012)
slab('guard_face', r, 'guardblue', shield(0.80), -0.044, -0.020, 0.008, outline=False)
slab('guard_star', r, 'cardgold', star(0.075, 0.034, 5, 0, 0.010), -0.060, -0.036, 0.006, outline=False)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'goods.blend'))
print('saved', [o.name for o in scene.objects if o.parent is None])
