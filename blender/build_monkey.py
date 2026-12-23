"""몽실이(원숭이 키링 인형) Blender 모델 생성 스크립트.

실행: blender -b -P build_monkey.py -- <출력폴더>
몰랑이, 마시멜로와 관절 위치와 이름이 같아서 같은 움직임 코드(web/src/character.js)를 그대로 씁니다.
이 인형에만 있는 것: tail(살랑거리는 꼬리 관절), banana(바나나 주머니), tuft(머리 위 털)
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


FUR = plush('Plush_fur', 'd2a47c')          # 꾸미기 색은 털에 물듦
CREAM, EAR = plush('Plush_cream', 'ffeedd'), plush('Plush_ear', 'f9b9a6')
RIM = plush('Plush_stitch_rim', 'a97653', flat=True)      # 얼굴과 배 둘레의 박음선
SEAM, TOE = plush('Plush_stitch_seam', 'e3a48e', flat=True), plush('Plush_stitch_toe', 'c98d74', flat=True)
BACKSEAM = plush('Plush_stitch_back', '9c6c4b', flat=True)
EYE, WHITE = plush('Plush_eye', '33211f', flat=True), plush('Plush_white', 'ffffff', flat=True)
NOSE, MOUTH = plush('Plush_mouth_nose', 'a3604c', flat=True), plush('Plush_mouth', '9c4b4a', flat=True)
BLUSH = plush('Plush_blush', 'ffa9a2', flat=True)
STRAP, BANANA = plush('Plush_strap', '7fb7a6'), plush('Plush_banana', 'ffd968')
STEM, ZIP = plush('Plush_stem', '8a5a3c'), plush('Plush_white_zip', 'a8703a', flat=True)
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


def dashes(name, pts, surf, center, parent, material, back=False, r=0.0032, push=0.0015):
    """박음질 땀. pts: 겉면 위 (x, z) 점들, 두 점마다 한 땀"""
    on = [(lambda q: q[0] + q[1] * push)(surf(*p, back)) for p in pts]
    finish(name, merged([tube([a, b], [r, r], 2, 6) for a, b in zip(on[::2], on[1::2])]), center, material, parent, outline=0)


S = 0.00227                                  # 컨셉 그림의 눈금 → 모델 크기
def art(pts): return [(x * S, -y * S) for x, y in pts]

# ───────────────────────── 몸
root = empty('Mollang', (0, 0, 0))
hips = empty('hips', (0, 0, 0), root)
BC = Vector((0, 0, 0.31))
bm = puff((0.205, 0.178, 0.222), 2.5, 0.16)
on_body = Surface(bm)
finish('body', bm, BC, FUR, hips)
TUMMY = [(0, 0.135), (0.082, 0.105), (0.128, 0), (0.112, -0.105), (0, -0.15), (-0.112, -0.105), (-0.128, 0), (-0.082, 0.105)]
finish('tummy_rim', patch(TUMMY, (0, 0), on_body, 0.006, 1.05), BC, RIM, hips, outline=0)
bm = patch(TUMMY, (0, 0), on_body, 0.013)
on_tummy = Surface(bm)
finish('tummy', bm, BC, CREAM, hips, outline=0)['line_back'] = True  # 게임의 외곽선을 조금 뒤로 물림
dashes('tummy_seam', [(0, 0.10 - i * 0.021) for i in range(10)], on_tummy, BC, hips, SEAM)

for s, nm in ((1, 'L'), (-1, 'R')):
    leg = empty(f'leg_{nm}', (0.095 * s, 0, 0.2), hips)
    finish(f'leg_{nm}_mesh', tube([(0, 0, 0.02), (0.006 * s, -0.005, -0.12)], [0.075, 0.068], 6, 24), (0, 0, 0), FUR, leg)
    bm = puff((0.088, 0.108, 0.056), 2.3, 0.1, 32, 18)
    fc = Vector((0.014 * s, -0.034, -0.145))
    on_foot = Surface(bm)
    finish(f'leg_{nm}_foot', bm, fc, CREAM, leg)
    dashes(f'leg_{nm}_toes', [(i * 0.028, z) for i in (-1, 0, 1) for z in (0.018, -0.012)], on_foot, fc, leg, TOE, push=0.001)
    arm = empty(f'arm_{nm}', (0.148 * s, 0, 0.43), hips)
    arm.rotation_euler = (0, -0.42 * s, 0)
    finish(f'arm_{nm}_mesh', tube([(0, 0, 0), (0.012 * s, 0, -0.12), (0, -0.004, -0.24)], [0.055, 0.052, 0.046], 8, 24), (0, 0, 0), FUR, arm)
    finish(f'hand_{nm}_mesh', sphere((0.056, 0.056, 0.062), 28, 18), (-0.002 * s, -0.006, -0.272), CREAM, arm)
    empty(f'hand_{nm}', (0, -0.006, -0.262), arm)  # 도구를 쥐는 자리

# 꼬리: 등 가운데는 가방 자리라 엉덩이에서 나와 옆으로 말려 올라감
tail = empty('tail', (0.03, 0.135, 0.165), hips)
finish('tail_mesh', tube([(-0.02, -0.03, 0.01), (0.10, 0.045, -0.035), (0.25, 0.05, -0.015), (0.365, 0.035, 0.10), (0.36, 0.02, 0.25), (0.265, 0.015, 0.30), (0.20, 0.015, 0.235), (0.235, 0.015, 0.17)],
                         [0.041, 0.038, 0.035, 0.034, 0.033, 0.032, 0.031, 0.030], 9, 18), (0, 0, 0), FUR, tail)

# 바나나 주머니: 끈은 왼쪽 어깨에서 오른쪽 허리로 몸을 한 바퀴 돎
banana = empty('banana', BC, hips)
a, b = Vector((-0.115, 0, 0.17)), Vector((0.175, 0, -0.115))
mid, u = (a + b) / 2, (b - a).normalized()
ring = []
for i in range(64):
    t = 2 * math.pi * i / 64
    d = (u * math.cos(t) + Vector((0, -1, 0)) * math.sin(t)).normalized()
    p, n, _, _ = on_body.bvh.ray_cast(mid + d * 0.6, -d)
    if 0.2 < math.sin(t):  # 앞쪽은 도톰한 배 위로
        q, _, _, _ = on_tummy.bvh.ray_cast(mid + d * 0.6, -d)
        if q is not None and (q - mid).length > (p - mid).length: p = q
    ring.append((p, n if n.dot(d) > 0 else -n))
side = u.cross(Vector((0, -1, 0))).normalized()
ps = [p for p, _ in ring]
ps = [sum((ps[(i + k) % 64] for k in range(-2, 3)), Vector()) / 5 for i in range(64)]
finish('banana_strap', skin_rows([[p + n * 0.006 + side * math.cos(q) * 0.0135 + n * math.sin(q) * 0.007 for q in (2 * math.pi * k / 10 for k in range(10))]
                                 for p, (_, n) in zip(ps, ring)], loop=True), (0, 0, 0), STRAP, banana, outline=0.004)
def on_front(x, z, push):  # 몸 앞면을 따라 휘게
    p, _ = on_body(max(-0.19, min(0.19, x)), z); return p + Vector((0, -push, 0))
BAN = [(0.000, -0.060), (0.034, -0.098), (0.088, -0.112), (0.142, -0.088), (0.172, -0.038)]
finish('banana_body', tube([on_front(x, z, 0.036) for x, z in BAN], [0.013, 0.036, 0.043, 0.036, 0.014], 9, 20), (0, 0, 0), BANANA, banana, outline=0.005)
for i, (p, q) in enumerate((((0.000, -0.060), (-0.012, -0.038)), ((0.172, -0.038), (0.177, -0.012)))):
    finish(f'banana_stem{i}', tube([on_front(*p, 0.036), on_front(*q, 0.034)], [0.0135, 0.0125], 3, 12), (0, 0, 0), STEM, banana, outline=0.004)
zp = curve([on_front(x, z, 0.036) + Vector((0, -r, 0.005)) for (x, z), r in zip(BAN[1:4], (0.0395, 0.0455, 0.0395))], 7)
finish('banana_zip', merged([tube([p, q], [0.0036, 0.0036], 2, 6) for p, q in zip(zp[::2], zp[1::2])]), (0, 0, 0), ZIP, banana, outline=0)
finish('banana_pull', tube([zp[-4] + Vector((0, -0.006, 0.002)), zp[-4] + Vector((0.003, -0.009, -0.026))], [0.0085, 0.007], 3, 10), (0, 0, 0), LOOP, banana, outline=0.003)

# ───────────────────────── 머리 (원점은 목)
HR = Vector((0.345, 0.305, 0.292))
C = Vector((0, 0, 0.295))
head = empty('head', (0, 0, 0.5), hips)
bm = puff(HR, 2.35, 0.05, 72, 48)
on_head = Surface(bm)
finish('head_fur', bm, C, FUR, head)
FACE = art([(0, -48), (-34, -68), (-78, -60), (-103, -20), (-95, 22), (-98, 54), (-70, 84), (0, 94), (70, 84), (98, 54), (95, 22), (103, -20), (78, -60), (34, -68)])
def muzzle(x, z): return 0.034 * math.exp(-(x / 0.10) ** 2 - ((z + 0.105) / 0.07) ** 2)
finish('head_rim', patch(FACE, (0, -0.02), on_head, 0.007, 1.035), C, RIM, head, outline=0)
bm = patch(FACE, (0, -0.02), on_head, 0.014, bump=muzzle, rings=28)
on_face = Surface(bm)
finish('face', bm, C, CREAM, head, outline=0)['line_back'] = True
dashes('head_seam', [(0, 0.235 - i * 0.026) for i in range(18)], on_head, C, head, BACKSEAM, back=True, r=0.0036)


def stick(name, bm, x, z, push, material):
    """얼굴에 붙이는 조각"""
    p, n = on_face(x, z)
    o = finish(name, bm, C + p + n * push, material, head, outline=0)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, -1, 0)).rotation_difference(n)
    return o


EX, EZ = 0.120, 0.002
for s, nm in ((1, 'L'), (-1, 'R')):
    stick(f'eye_{nm}', sphere((0.030, 0.015, 0.041), 28, 18), EX * s, EZ, 0.0, EYE)
    stick(f'eye_hi_{nm}', sphere((0.0105, 0.004, 0.0135), 16, 10), EX * s - 0.010, EZ + 0.016, 0.0138, WHITE)
    stick(f'blush_{nm}', sphere((0.038, 0.005, 0.023)), 0.176 * s, -0.076, -0.0015, BLUSH)
    ear = empty(f'ear_{nm}', (0.345 * s, 0.02, 0.28), head)
    ear.rotation_euler = (0, 0, 0.22 * s)
    finish(f'ear_{nm}_mesh', puff((0.108, 0.048, 0.116), 2.2, 0, 32, 20), (0, 0, 0), FUR, ear)
    finish(f'ear_{nm}_in', sphere((0.069, 0.018, 0.076), 28, 14), (0.006 * s, -0.038, -0.004), EAR, ear, outline=0)
stick('nose', sphere((0.021, 0.012, 0.015), 20, 12), 0, -0.066, 0.002, NOSE)
pts = []
for i in range(9):
    k = i / 4 - 1; p, n = on_face(k * 0.047, -0.133 + 0.022 * k * k); pts.append(p + n * 0.001)
finish('mouth', tube(pts, [0.0056] * 3, 3, 8), C, MOUTH, head, outline=0)

# 머리 위 털 세 가닥 (컨셉처럼 살짝 옆에)
tuft = empty('tuft', C, head)
for i, (x, dx, h) in enumerate(((0.105, -0.045, 0.040), (0.175, 0.060, 0.036), (0.140, -0.012, 0.085))):
    p = on_head.bvh.ray_cast(Vector((x, -0.05, 1)), Vector((0, 0, -1)))[0]
    finish(f'tuft_{i}', tube([p + Vector((0, 0, -0.02)), p + Vector((dx * 0.25, -0.006, h * 0.45)), p + Vector((dx, -0.018, h))], [0.024, 0.020, 0.003], 7, 12), (0, 0, 0), FUR, tuft, outline=0.005)

# ───────────────────────── 키링 (다른 인형과 같은 구조와 이름)
key = empty('keyring', (0, 0, C.z + HR.z - 0.012), head)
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
root['cheek_pos'] = [0.165, 0.215, 0.185]
root['chain_drape'] = [1.5, 0.3, 0.3, 0.4, 0.55]
root['line_color'] = '#4a3230'

os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), 'monkey.blend'))
