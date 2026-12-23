"""뭉게(양 키링 인형) Blender 모델 생성 스크립트.

실행: blender -b -P build_sheep.py -- <출력폴더>
몰랑이, 마시멜로, 몽실이와 관절 위치와 이름이 같아서 같은 움직임 코드(web/src/character.js)를 그대로 씁니다.
이 인형에만 있는 것: tail(동그란 꼬리 관절), lucky(복주머니), horns(말린 뿔), collar(목둘레 양털)
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material, outline_material

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))


def rgb(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
OUTLINE = outline_material(rgb('4a3230'))


def plush(name, color, **kw): return toon_material(name, rgb(color), **kw)


WOOL = plush('Plush_marsh', 'fff2dc')       # 꾸미기 색은 털에 물듦 (마시멜로와 같은 이름이라 어두운 곳에서도 밝음)
SKIN, EAR = plush('Plush_skin', 'ffdcc4'), plush('Plush_ear', 'f9ab9d')
CURL = plush('Plush_stitch_curl', 'dfbfa6', flat=True)   # 털에 수놓은 동글동글한 실
HORN, GROOVE = plush('Plush_horn', 'e6b073'), plush('Plush_stitch_horn', 'bd8246', flat=True)
HOOF = plush('Plush_hoof', '8f6153')
EYE, WHITE = plush('Plush_eye', '33211f', flat=True), plush('Plush_white', 'ffffff', flat=True)
NOSE, MOUTH = plush('Plush_mouth_nose', 'e07f78', flat=True), plush('Plush_mouth', '9c4b4a', flat=True)
BLUSH = plush('Plush_blush', 'ff9f98', flat=True)
RED, GOLD, MARK = plush('Plush_pouch', 'd9524e'), plush('Plush_strap', 'f7cd6b'), plush('Plush_stitch_gold', 'ffe6b0', flat=True)
LOOP = plush('Plush_loop', 'ef8d8a')
METAL = toon_material('Metal', (0.78, 0.8, 0.84), fuzz=0, grain=0, levels=((0.45, 0.47, 0.55), (0.8, 0.82, 0.88), (1.2, 1.2, 1.2)))


def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.05
    scene.collection.objects.link(o)
    o.parent = parent; o.location = loc
    return o


def finish(name, bm, center, material, parent, outline=0.006):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    me.materials.append(material)
    for p in me.polygons: p.use_smooth = True
    if outline:
        me.materials.append(OUTLINE)
        sol = o.modifiers.new('Outline', 'SOLIDIFY')
        sol.thickness = outline; sol.offset = 1.0; sol.use_flip_normals = True
        sol.material_offset = 1; sol.use_rim = False
    o.parent = parent; o.location = center
    return o


def skin_rows(rows, close=True, loop=False):
    """고리 모양으로 놓인 점들을 면으로 이음"""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rows]
    n = len(vs[0])
    for a, b in zip(vs, vs[1:] + (vs[:1] if loop else [])):
        for j in range(n): bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    if close and not loop: bm.faces.new(vs[0]); bm.faces.new(vs[-1])
    return bm


def curve(pts, n):
    """Catmull-Rom"""
    P = [2 * pts[0] - pts[1], *pts, 2 * pts[-1] - pts[-2]]
    out = []
    for i in range(1, len(P) - 2):
        a, b, c, d = P[i - 1:i + 3]
        for k in range(n):
            t = k / n
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out + [pts[-1].copy()]


def at(vals, t):
    f = t * (len(vals) - 1); i = min(int(f), len(vals) - 2); u = f - i
    return vals[i] + (vals[i + 1] - vals[i]) * u * u * (3 - 2 * u)


def tube(points, radii, n=8, segs=14, flat=1.0, normal=None):
    """양 끝이 둥근 관. flat: 납작한 정도, normal: 납작한 면이 보는 방향"""
    c = curve([Vector(p) for p in points], n)
    st = []
    for i, p in enumerate(c):
        t = (c[min(i + 1, len(c) - 1)] - c[max(i - 1, 0)]).normalized()
        st.append((p, t, at(radii, i / (len(c) - 1))))
    caps = [(math.sin(a), math.cos(a)) for a in (math.radians(d) for d in (22, 45, 68, 85))]
    (p0, t0, r0), (p1, t1, r1) = st[0], st[-1]
    st = [(p0 - t0 * r0 * s, t0, r0 * k) for s, k in reversed(caps)] + st + [(p1 + t1 * r1 * s, t1, r1 * k) for s, k in caps]
    rows, up = [], Vector(normal) if normal else Vector((0, -1, 0))
    for p, t, r in st:
        u = t.cross(up)
        u = u.normalized() if u.length > 1e-4 else t.orthogonal().normalized()
        v = u.cross(t).normalized()
        if not normal: up = v  # 비틀리지 않게 앞 단면의 방향을 이어 감
        rows.append([p + (u * math.cos(b) + v * math.sin(b) * flat) * r for b in (2 * math.pi * k / segs for k in range(segs))])
    return skin_rows(rows)


def puff(radii, n=2.6, taper=0.0, seg=48, rings=30):
    """모서리가 둥근 솜 덩어리. n이 2면 타원, 클수록 네모남. taper>0이면 위가 좁음"""
    rows = []
    for i in range(1, rings):
        t = -math.pi / 2 + math.pi * i / rings
        c, s = math.cos(t), math.sin(t)
        k = (abs(c) ** n + abs(s) ** n) ** (-1 / n)
        r, z = c * k, s * k
        r *= 1 - taper * z
        rows.append([Vector((r * math.cos(a) * radii[0], r * math.sin(a) * radii[1], z * radii[2])) for a in (2 * math.pi * j / seg for j in range(seg))])
    bm = skin_rows(rows, close=False)
    bm.verts.ensure_lookup_table()
    lo, hi = bm.verts.new((0, 0, -radii[2])), bm.verts.new((0, 0, radii[2]))
    bm.verts.ensure_lookup_table()
    m = (rings - 2) * seg
    for j in range(seg):
        bm.faces.new((lo, bm.verts[(j + 1) % seg], bm.verts[j])); bm.faces.new((hi, bm.verts[m + j], bm.verts[m + (j + 1) % seg]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def sphere(radii, seg=24, rings=14):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*radii, 1)), verts=bm.verts)
    return bm


def torus(name, center, R, r, parent, material, rot=(0, 0, 0), scale=(1, 1, 1), outline=0.004):
    segs, rs = 32, 12
    bm = skin_rows([[Vector(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
                     for b in (2 * math.pi * j / rs for j in range(rs))] for a in (2 * math.pi * i / segs for i in range(segs))], loop=True)
    bmesh.ops.transform(bm, matrix=Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1)), verts=bm.verts)
    return finish(name, bm, center, material, parent, outline=outline)


class Surface:
    """앞(-y)이나 뒤에서 본 겉면"""
    def __init__(self, bm): bm.normal_update(); self.bvh = BVHTree.FromBMesh(bm)
    def __call__(self, x, z, back=False):
        s = -1 if back else 1
        p, n, _, _ = self.bvh.ray_cast(Vector((x, -2 * s, z)), Vector((0, s, 0)))
        if p is None: p, n, _, _ = self.bvh.find_nearest(Vector((x, -0.1 * s, z)))
        return p, (n if n.y * s < 0 else -n)


def patch(outline_pts, mid, surf, height, grow=1.0, bump=None, rings=16):
    """겉면에 덧댄 천 조각. outline_pts: 둘레 (x, z), height: 도톰한 정도, bump(x, z): 더 튀어나오는 높이"""
    c = curve([Vector((x, z, 0)) for x, z in outline_pts + outline_pts[:1]], 8)[:-1]
    m = Vector((*mid, 0))
    rows = []
    for i in range(rings + 2):
        k = min(i / rings, 1) * grow; r = min(i / rings, 1); row = []
        for q in c:
            x, z = (m + (q - m) * k).xy
            p, _ = surf(x, z)
            h = -0.012 if i > rings else height * (1 - r ** 7) ** 0.5 + (bump(x, z) if bump else 0) * (1 - r ** 4)
            row.append(p + Vector((0, -h, 0)))
        rows.append(row)
    bm = skin_rows(rows, close=False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)  # 가운데 고리를 한 점으로
    return bm


def merged(bms):
    """작은 조각들을 한 메시로 (그리는 횟수를 줄임)"""
    me = bpy.data.meshes.new('part'); out = bmesh.new()
    for b in bms: b.to_mesh(me); b.free(); out.from_mesh(me)
    bpy.data.meshes.remove(me)
    return out


def wool(bm, size, amp, count, keep=lambda d: 1.0):
    """덩어리 겉면을 뭉게구름처럼 올록볼록하게. size: 뭉치 크기, amp: 높이, keep(점): 0이면 매끈하게 둠"""
    pts = [v.co.copy() for v in bm.verts]
    bvh = BVHTree.FromBMesh(bm)
    reach = max(p.length for p in pts) * 3
    puffs = []
    for i in range(count):
        z = 1 - 2 * (i + 0.5) / count; a = i * math.pi * (3 - math.sqrt(5))
        d = Vector((math.cos(a) * math.sqrt(1 - z * z), math.sin(a) * math.sqrt(1 - z * z), z))
        puffs.append(bvh.ray_cast(d * reach, -d)[0])
    bm.normal_update()
    ns = [v.normal.copy() for v in bm.verts]
    for v, p, n in zip(bm.verts, pts, ns):
        k = max(1 - ((p - q).length / size) ** 2 for q in puffs)
        v.co = p + n * amp * math.sqrt(max(k, 0)) * keep(p)
    return bm


def balls(items, seg=18, rings=12):
    """(가운데, 반지름) 뭉치들을 한 메시로"""
    out = []
    for c, r in items:
        b = sphere((r, r, r), seg, rings); bmesh.ops.translate(b, vec=c, verts=b.verts); out.append(b)
    return merged(out)


def curls(name, spots, surf, center, parent, back=False):
    """겉면에 수놓은 소용돌이. spots: (x, z, 크기, 도는 방향, 처음 각도)"""
    out = []
    for x, z, r, s, rot in spots:
        pts = []
        for i in range(15):
            t = i / 14; a = math.radians(rot + 430 * t); k = r * (1 - 0.8 * t)
            p, n = surf(x + s * k * math.cos(a), z + k * math.sin(a), back); pts.append(p + n * 0.0015)
        out.append(tube(pts, [0.0032, 0.0046, 0.0032], 2, 6))
    finish(name, merged(out), center, CURL, parent, outline=0)


S = 0.00227                                  # 컨셉 그림의 눈금 → 모델 크기

# ───────────────────────── 몸
root = empty('Mollang', (0, 0, 0))
hips = empty('hips', (0, 0, 0), root)
BC = Vector((0, 0, 0.31))
bm = wool(puff((0.172, 0.146, 0.192), 2.4, 0.14, 80, 56), 0.064, 0.050, 58)
on_body = Surface(bm)
finish('body', bm, BC, WOOL, hips)['line_back'] = True  # 털 뭉치 사이 골에 외곽선이 비치지 않게
curls('body_curls', [(-0.095, 0.055, 0.030, 1, 0), (0.095, 0.075, 0.028, -1, 30), (-0.115, -0.075, 0.026, 1, 60), (-0.012, -0.045, 0.030, -1, 90), (-0.035, -0.140, 0.022, 1, 0)], on_body, BC, hips)
curls('body_curls_back', [(-0.10, 0.02, 0.028, 1, 0), (0.10, 0.05, 0.028, -1, 30), (0.115, -0.09, 0.024, 1, 60), (-0.09, -0.10, 0.024, -1, 0)], on_body, BC, hips, back=True)


def hoof(name, center, size, parent, turn=0.0):
    """가운데가 갈라진 발굽"""
    parts = []
    for s in (1, -1):
        b = puff((size[0] * 0.60, size[1], size[2]), 2.5, 0.14, 24, 16)
        bmesh.ops.transform(b, matrix=Matrix.Translation((size[0] * 0.44 * s, 0, 0)) @ Euler((0, 0, 0.10 * s)).to_matrix().to_4x4(), verts=b.verts); parts.append(b)
    o = finish(name, merged(parts), center, HOOF, parent)
    o.rotation_euler = (0, 0, turn)


for s, nm in ((1, 'L'), (-1, 'R')):
    leg = empty(f'leg_{nm}', (0.095 * s, 0, 0.2), hips)
    finish(f'leg_{nm}_mesh', tube([(0, 0, 0.02), (0.004 * s, -0.004, -0.13)], [0.062, 0.056], 6, 24), (0, 0, 0), SKIN, leg)
    hoof(f'leg_{nm}_hoof', Vector((0.006 * s, -0.022, -0.148)), (0.080, 0.096, 0.052), leg)
    arm = empty(f'arm_{nm}', (0.148 * s, 0, 0.43), hips)
    arm.rotation_euler = (0, -0.42 * s, 0)
    finish(f'arm_{nm}_mesh', tube([(0, 0, 0), (0.012 * s, 0, -0.12), (0, -0.004, -0.235)], [0.050, 0.046, 0.040], 8, 24), (0, 0, 0), SKIN, arm)
    hoof(f'hand_{nm}_mesh', Vector((-0.002 * s, -0.006, -0.272)), (0.054, 0.052, 0.052), arm)
    empty(f'hand_{nm}', (0, -0.006, -0.262), arm)  # 도구를 쥐는 자리

# 꼬리: 등 가운데는 가방 자리라 엉덩이 아래쪽에 동그랗게
tail = empty('tail', (0, 0.150, 0.185), hips)
bm = wool(puff((0.056, 0.052, 0.054), 2, 0, 36, 26), 0.040, 0.026, 15)
finish('tail_mesh', bm, (0, 0.045, 0.004), WOOL, tail)['line_back'] = True

# 목둘레 양털
collar = empty('collar', (0, 0, 0.505), hips)
finish('collar_mesh', balls([(Vector((0.135 * math.cos(a), 0.118 * math.sin(a), 0.006 * math.sin(3 * a))), 0.047) for a in (2 * math.pi * i / 13 for i in range(13))]), (0, 0, 0), WOOL, collar)['line_back'] = True

# 복주머니: 끈은 왼쪽 어깨에서 오른쪽 허리로 몸을 한 바퀴 돎
lucky = empty('lucky', BC, hips)
a, b = Vector((-0.115, 0, 0.17)), Vector((0.180, 0, -0.080))
mid, u = (a + b) / 2, (b - a).normalized()
ring = []
for i in range(64):
    t = 2 * math.pi * i / 64
    d = (u * math.cos(t) + Vector((0, -1, 0)) * math.sin(t)).normalized()
    ring.append((on_body.bvh.ray_cast(mid + d * 0.6, -d)[0], d))
far = [(p - mid).length for p, _ in ring]
far = [max(far[(i + k) % 64] for k in range(-3, 4)) for i in range(64)]       # 끈은 털 뭉치 사이로 파고들지 않고 팽팽하게
far = [sum(far[(i + k) % 64] for k in range(-3, 4)) / 7 for i in range(64)]
side = u.cross(Vector((0, -1, 0))).normalized()
finish('lucky_strap', skin_rows([[mid + d * (f + 0.001 + math.sin(q) * 0.006) + side * math.cos(q) * 0.0125 for q in (2 * math.pi * k / 10 for k in range(10))]
                                for f, (_, d) in zip(far, ring)], loop=True), (0, 0, 0), GOLD, lucky, outline=0.004)
PC = Vector((0.110, -0.205, -0.115))          # 주머니 가운데
pouch = empty('pocket', PC, lucky)
pouch.rotation_euler = (0.06, 0.10, 0.42)
PROFILE = [(0.0, -0.066), (0.040, -0.064), (0.064, -0.046), (0.071, -0.018), (0.061, 0.010), (0.040, 0.032), (0.025, 0.042), (0.030, 0.052), (0.043, 0.066), (0.050, 0.078)]
prof = curve([Vector((r, z, 0)) for r, z in PROFILE], 4)[1:]
def ruffle(z): return max(0.0, min(1.0, (z - 0.04) / 0.035))
rows = [[Vector((q.x * math.cos(t) * (1 + 0.10 * ruffle(q.y) * math.cos(7 * t)), q.x * 0.72 * math.sin(t), q.y + 0.010 * ruffle(q.y) * math.cos(7 * t))) for t in (2 * math.pi * k / 42 for k in range(42))] for q in prof]
rows += [[Vector((p.x * k, p.y * k, p.z - dz)) for p in rows[-1]] for k, dz in ((0.86, 0.004), (0.45, 0.030))]
finish('pocket_mesh', skin_rows(rows), (0, 0, 0), RED, pouch, outline=0.005)
torus('pocket_tie', (0, 0, 0.042), 0.026, 0.008, pouch, GOLD, scale=(1.05, 0.80, 1), outline=0.003)
def on_pouch(x, z):
    k = next((p.x + (q.x - p.x) * (z - p.y) / ((q.y - p.y) or 1) for p, q in zip(prof, prof[1:]) if p.y <= z <= q.y), 0.02)
    return Vector((x, -0.72 * math.sqrt(max(k * k - x * x, 0)), z))
for s, nm in ((1, 'L'), (-1, 'R')):
    ps = [on_pouch(0.004 * s, 0.040) + Vector((0, -0.007, 0)), on_pouch(0.020 * s, 0.022) + Vector((0, -0.005, 0)), on_pouch(0.017 * s, 0.000) + Vector((0, -0.005, 0))]
    finish(f'pocket_cord_{nm}', merged([tube(ps, [0.0042] * 3, 4, 8)]), (0, 0, 0), GOLD, pouch, outline=0.003)
    finish(f'pocket_bead_{nm}', sphere((0.0095, 0.0095, 0.0095), 14, 10), ps[-1] + Vector((0, -0.003, -0.004)), GOLD, pouch, outline=0.003)
ps = []
for i in range(41):                           # 구름 무늬
    t = 2 * math.pi * i / 40; r = 1 + 0.10 * abs(math.sin(3.5 * t)) * 2
    ps.append(on_pouch(0.021 * r * math.cos(t), -0.032 + 0.014 * r * math.sin(t)) + Vector((0, -0.0015, 0)))
finish('pocket_mark', tube(ps, [0.0028] * 2, 1, 6), (0, 0, 0), MARK, pouch, outline=0)

# ───────────────────────── 머리 (원점은 목)
C = Vector((0, 0, 0.295))
HR = Vector((0.296, 0.262, 0.262))
head = empty('head', (0, 0, 0.5), hips)
smoothed = puff(HR, 2.25, 0.03, 108, 74)
on_head = Surface(smoothed)
FC, FR = Vector((0, -0.045)), Vector((0.212, 0.182))      # 얼굴 가운데와 크기 (x, z)
def off_face(p):                              # 얼굴 자리는 매끈하게
    if p.y > 0: return 1.0
    k = math.hypot((p.x - FC.x) / FR.x, (p.z - FC.y) / FR.y)
    return max(0.0, min(1.0, (k - 0.80) / 0.25))
bm = wool(smoothed, 0.086, 0.064, 64, off_face)
on_wool = Surface(bm)
finish('head_wool', bm, C, WOOL, head)['line_back'] = True
FACE = [(FC.x + FR.x * math.cos(t) * (1 - 0.06 * math.sin(t)), FC.y + FR.y * math.sin(t)) for t in (2 * math.pi * i / 16 for i in range(16))]
def muzzle(x, z): return 0.034 * math.exp(-(x / 0.10) ** 2 - ((z + 0.115) / 0.07) ** 2)
bm = patch(FACE, tuple(FC), on_head, 0.016, bump=muzzle, rings=28)
on_face = Surface(bm)
finish('face', bm, C, SKIN, head, outline=0)['line_back'] = True
# 얼굴 둘레의 털 뭉치: 위쪽은 앞머리처럼 크게
ring = []
for i in range(17):
    t = 2 * math.pi * i / 17 + math.pi / 2; up = max(0, math.sin(t))
    x, z = FC.x + (FR.x + 0.022) * math.cos(t), FC.y + (FR.y + 0.020) * math.sin(t) - 0.030 * up * up
    p, n = on_head(x, z); r = 0.043 + 0.014 * up
    ring.append((p - n * (0.016 - 0.006 * up), r))
# 앞머리 윗줄: 앞머리와 정수리 털이 이어지게
ring += [(on_head(x, z)[0] + on_head(x, z)[1] * -0.022, r) for x, z, r in ((-0.150, 0.150, 0.056), (-0.075, 0.178, 0.060), (0, 0.186, 0.062), (0.075, 0.178, 0.060), (0.150, 0.150, 0.056))]
bm = balls(ring, 20, 12)
on_bangs = Surface(bm)
finish('head_bangs', bm, C, WOOL, head)['line_back'] = True
def on_front(x, z, back=False):
    p, n = on_bangs(x, z); q, m = on_wool(x, z)
    return (p, n) if p.y < q.y else (q, m)
curls('head_curls', [(-0.080, 0.172, 0.027, 1, 0), (0.052, 0.186, 0.030, -1, 20)], on_front, C, head)
curls('head_curls_back', [(-0.14, 0.13, 0.034, 1, 0), (0.02, 0.17, 0.032, -1, 20), (0.15, 0.08, 0.034, -1, 0), (-0.17, -0.03, 0.030, 1, 70), (-0.03, 0.01, 0.038, -1, 120), (0.11, -0.08, 0.033, 1, 0), (-0.08, -0.15, 0.030, 1, 200)], on_wool, C, head, back=True)


def stick(name, bm, x, z, push, material):
    """얼굴에 붙이는 조각"""
    p, n = on_face(x, z)
    o = finish(name, bm, C + p + n * push, material, head, outline=0)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, -1, 0)).rotation_difference(n)
    return o


EX, EZ = 0.112, -0.010
horns = empty('horns', C, head)
for s, nm in ((1, 'L'), (-1, 'R')):
    stick(f'eye_{nm}', sphere((0.030, 0.015, 0.041), 28, 18), EX * s, EZ, 0.0, EYE)
    stick(f'eye_hi_{nm}', sphere((0.0105, 0.004, 0.0135), 16, 10), EX * s - 0.010, EZ + 0.016, 0.0138, WHITE)
    stick(f'blush_{nm}', sphere((0.036, 0.005, 0.022)), 0.158 * s, -0.088, -0.0015, BLUSH)
    # 처진 귀
    ear = empty(f'ear_{nm}', (0.285 * s, 0.0, 0.225), head)
    ear.rotation_euler = (0, 0.50 * s, 0.10 * s)
    bm = puff((0.115, 0.036, 0.062), 2.0, 0, 32, 20)
    finish(f'ear_{nm}_mesh', bm, (0.085 * s, 0, 0), SKIN, ear)
    finish(f'ear_{nm}_in', sphere((0.076, 0.016, 0.036), 28, 14), (0.094 * s, -0.026, -0.002), EAR, ear, outline=0)
    # 말린 뿔: 관자놀이에서 나와 뒤로 돌아 귀 위에서 앞으로 말림
    c = curve([Vector((x * s, y, z)) for x, y, z in ((0.190, -0.090, 0.185), (0.275, -0.095, 0.240), (0.365, -0.105, 0.212), (0.412, -0.120, 0.115), (0.378, -0.150, 0.030), (0.306, -0.188, 0.022), (0.266, -0.212, 0.070), (0.282, -0.216, 0.112))], 10)
    n = len(c); radii = [at([0.050, 0.051, 0.048, 0.043, 0.037, 0.030, 0.022, 0.011], i / (n - 1)) for i in range(n)]
    finish(f'head_horn_{nm}', tube(c, [r * (1 - 0.07 * (i % 5 == 0 and 5 < i < n - 8)) for i, r in enumerate(radii)], 1, 22), (0, 0, 0), HORN, horns)
    grooves = []
    for i in range(10, n - 8, 5):             # 뿔 마디
        t = (c[i + 1] - c[i - 1]).normalized(); a = t.orthogonal().normalized(); b = t.cross(a); r = radii[i] * 0.955
        grooves.append(skin_rows([[c[i] + (a * math.cos(k) + b * math.sin(k)) * (r + 0.0034 * math.cos(q)) + t * 0.0034 * math.sin(q) for q in (2 * math.pi * j / 6 for j in range(6))] for k in (2 * math.pi * j / 26 for j in range(26))], loop=True))
    finish(f'head_horn_{nm}_lines', merged(grooves), (0, 0, 0), GROOVE, horns, outline=0)
stick('nose', sphere((0.025, 0.012, 0.016), 20, 12), 0, -0.082, 0.002, NOSE)
pts = []
for i in range(17):                           # ω 모양 입
    k = i / 8 - 1; p, n = on_face(k * 0.042, -0.128 - 0.013 * abs(math.sin(k * math.pi))); pts.append(p + n * 0.001)
lip = [on_face(0, z) for z in (-0.092, -0.110, -0.128)]
finish('mouth', merged([tube(pts, [0.0052] * 3, 2, 8), tube([p + n * 0.001 for p, n in lip], [0.0046] * 3, 2, 8)]), C, MOUTH, head, outline=0)

# ───────────────────────── 키링 (다른 인형과 같은 구조와 이름)
key = empty('keyring', (0, 0, C.z + HR.z + 0.014), head)
torus('fabric_loop', (0, 0, 0.035), 0.035, 0.013, key, LOOP, rot=(math.pi / 2, 0, 0), outline=0.005)
torus('split_ring', (0, 0, 0.105), 0.05, 0.007, key, METAL, rot=(math.pi / 2, 0, math.pi / 2))
z = 0.17
for i in range(3):
    torus(f'chain_{i}', (0, 0, z), 0.02, 0.0055, key, METAL, rot=(math.pi / 2, 0, (math.pi / 2) * (i % 2 == 0)), scale=(1, 1.4, 1), outline=0.003)
    z += 0.045
finish('clasp', sphere((0.016, 0.016, 0.044)), (0, 0, z + 0.025), METAL, key, outline=0.004)
torus('clasp_ring', (0, 0, z + 0.085), 0.02, 0.006, key, METAL, rot=(math.pi / 2, 0, math.pi / 2), outline=0.003)
root['keyring_top_z'] = 0.5 + key.location.z + z + 0.105
# 게임(web/src/character.js)이 읽는 값: 볼 빵빵 자리(머리 기준, Y가 위), 체인이 늘어지는 각도, 외곽선 색
root['cheek_pos'] = [0.145, 0.205, 0.185]
root['chain_drape'] = [1.5, 0.3, 0.3, 0.4, 0.55]
root['line_color'] = '#4a3230'

os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), 'sheep.blend'))
