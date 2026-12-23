"""라일라 Blender 모델 생성 스크립트 (파스텔 톤의 날씬한 인형).

실행: blender -b -P build_lilac.py -- <출력폴더>
몰랑이, 마시멜로와 전체 높이, 관절 위치와 이름이 같아서 같은 움직임 코드(web/src/character.js)를 그대로 씁니다.
머리카락과 치마의 색 번짐은 꼭짓점 색(Color)으로 넣습니다.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Euler
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material, outline_material, srgb_to_lin

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))


def rgb(h): return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


LINE = '5c4676'
PINK, LAV, SKY = rgb('ffd2e2'), rgb('d6c2f7'), rgb('b4dafb')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
OUTLINE = outline_material(rgb(LINE))


def plush(name, color, **kw): return toon_material(name, rgb(color), **kw)


def painted(name):
    """꼭짓점 색을 쓰는 툰 재질"""
    m = toon_material(name, (1, 1, 1), fuzz=0.5)
    nt = m.node_tree
    at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'Color'
    base = next(n for n in nt.nodes if n.type == 'RGB')
    for l in list(base.outputs[0].links): nt.links.new(at.outputs[0], l.to_socket)
    nt.links.new(at.outputs[0], nt.nodes['GLTF_PBR'].inputs['Base Color'])
    return m


SKIN = plush('Plush_skin', 'fff0e7')
HAIR, SKIRT = painted('Plush_hair'), painted('Plush_skirt')
CARDI = plush('Plush_top', 'cffbe8')      # 꾸미기 색은 가디건에 물듦
TRIM, BLOUSE = plush('Plush_trim', 'f4fffa'), plush('Plush_blouse', 'fffaf5')
BOW, SHOE = plush('Plush_bow', 'ffc3d3'), plush('Plush_shoe', 'ffb9cc')
SOCK, GOLD, MINT = plush('Plush_sock', 'ffffff'), plush('Plush_gold', 'ffe58f'), plush('Plush_mint', 'bff0df')
LOOP = plush('Plush_loop', 'f08c8c')
METAL = toon_material('Metal', (0.78, 0.8, 0.84), fuzz=0, grain=0, levels=((0.45, 0.47, 0.55), (0.8, 0.82, 0.88), (1.2, 1.2, 1.2)))
LASH, IRIS = plush('Plush_eye_lash', '4b3563', flat=True), plush('Plush_eye_iris', '6fa8e0', flat=True)
GLOW, PUPIL = plush('Plush_eye_glow', 'aeeaf0', flat=True), plush('Plush_eye_pupil', '3b3a78', flat=True)
WHITE, BLUSH = plush('Plush_white', 'ffffff', flat=True), plush('Plush_blush', 'ffb0bd', flat=True)
MOUTH, BROW = plush('Plush_mouth', 'c2566f', flat=True), plush('Plush_eye_brow', 'c98fb8', flat=True)


def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.05
    scene.collection.objects.link(o)
    o.parent = parent; o.location = loc
    return o


def finish(name, bm, center, material, parent, outline=0.006, paint=None):
    """paint(점) → 색: 꼭짓점 색 (물체 기준 좌표)"""
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    me.materials.append(material)
    for p in me.polygons: p.use_smooth = True
    if paint:
        ca = me.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        for v, d in zip(me.vertices, ca.data): d.color = (*srgb_to_lin(paint(v.co)), 1)
    if outline:
        me.materials.append(OUTLINE)
        sol = o.modifiers.new('Outline', 'SOLIDIFY')
        sol.thickness = outline; sol.offset = 1.0; sol.use_flip_normals = True
        sol.material_offset = 1; sol.use_rim = False
    o.parent = parent; o.location = center
    return o


def mix(a, b, t): return tuple(x + (y - x) * t for x, y in zip(a, b))
def sstep(a, b, x):
    t = min(max((x - a) / (b - a), 0), 1)
    return t * t * (3 - 2 * t)


def skin_rows(rows, close=True):
    """고리 모양으로 놓인 점들을 면으로 이음"""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in r] for r in rows]
    n = len(vs[0])
    for a, b in zip(vs, vs[1:]):
        for j in range(n): bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    if close: bm.faces.new(vs[0]); bm.faces.new(vs[-1])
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
    f = t * (len(vals) - 1); i = min(int(f), len(vals) - 2)
    return vals[i] + (vals[i + 1] - vals[i]) * sstep(0, 1, f - i)


def lathe(profile, ys=1.0, seg=48, mod=None, n=5):
    """profile: (반지름, 높이) 점들을 부드럽게 이어 돌린 모양. mod(각도, 진행 0~1, 점) → 점"""
    c = curve([Vector((r, 0, z)) for r, z in profile], n)
    rows = []
    for i, p in enumerate(c):
        row = []
        for j in range(seg):
            a = 2 * math.pi * j / seg
            q = Vector((max(p.x, 0.0005) * math.sin(a), -max(p.x, 0.0005) * math.cos(a) * ys, p.z))  # a=0이 앞
            row.append(mod(a, i / (len(c) - 1), q) if mod else q)
        rows.append(row)
    return skin_rows(rows)


def ribbon(points, widths, thick, normal, n=7, segs=10):
    """납작한 관: 머리카락 가닥, 테두리, 끈. normal(점) → 납작한 면이 보는 방향"""
    c = curve([Vector(p) for p in points], n)
    rows = []
    for i, p in enumerate(c):
        t = (c[min(i + 1, len(c) - 1)] - c[max(i - 1, 0)]).normalized()
        nn = normal(p) if callable(normal) else Vector(normal)
        side = t.cross(nn).normalized(); up = side.cross(t).normalized()
        w = at(widths, i / (len(c) - 1)); h = thick * min(1, w / max(widths) * 1.4 + 0.05)
        rows.append([p + side * math.cos(b) * w + up * math.sin(b) * h for b in (2 * math.pi * k / segs for k in range(segs))])
    return skin_rows(rows)


def sphere(radii, seg=24, rings=14):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*radii, 1)), verts=bm.verts)
    return bm


def torus(name, center, R, r, parent, material, rot=(0, 0, 0), scale=(1, 1, 1), outline=0.004):
    segs, rs = 32, 12
    bm = bmesh.new()
    v = [[bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
          for b in (2 * math.pi * j / rs for j in range(rs))] for a in (2 * math.pi * i / segs for i in range(segs))]
    for i in range(segs):
        for j in range(rs):
            bm.faces.new((v[i][j], v[(i + 1) % segs][j], v[(i + 1) % segs][(j + 1) % rs], v[i][(j + 1) % rs]))
    bmesh.ops.transform(bm, matrix=Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1)), verts=bm.verts)
    return finish(name, bm, center, material, parent, outline=outline)


def star(name, center, r, parent, material, normal, roll=0.0, depth=0.4, outline=0.004):
    """모서리가 통통한 별"""
    bm = bmesh.new()
    rim = [Vector((k * r * math.sin(a), 0, k * r * math.cos(a))) for a, k in ((math.pi * i / 5, 1 if i % 2 == 0 else 0.56) for i in range(10))]
    f, b = bm.verts.new((0, -r * depth, 0)), bm.verts.new((0, r * depth, 0))
    vs = [bm.verts.new(p) for p in rim]
    for i in range(10):
        bm.faces.new((f, vs[i], vs[(i + 1) % 10])); bm.faces.new((b, vs[(i + 1) % 10], vs[i]))
    bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=2, use_grid_fill=True)
    bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    o = finish(name, bm, center, material, parent, outline=outline)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, -1, 0)).rotation_difference(Vector(normal)) @ Euler((0, roll, 0)).to_quaternion()
    return o


# ───────────────────────── 몸 (점들은 바닥이 0인 높이)
root = empty('Mollang', (0, 0, 0))
hips = empty('hips', (0, 0, 0), root)
TY = 0.84  # 앞뒤로 얇은 정도
finish('body', lathe([(0.0, 0.29), (0.09, 0.29), (0.096, 0.35), (0.108, 0.41), (0.108, 0.46), (0.07, 0.5), (0.045, 0.53), (0.0, 0.54)], TY), (0, 0, 0), BLOUSE, hips)
finish('neck', lathe([(0.0, 0.46), (0.045, 0.47), (0.043, 0.52), (0.045, 0.57), (0, 0.58)], 1, 24), (0, 0, 0), SKIN, hips)

# 치마: 주름이 아래로 갈수록 깊어지고, 라벤더에서 하늘색으로
PLEATS = 16
def pleat(a, t, p):
    k = sstep(0.25, 0.13, p.z) * (1 if t < 0.72 else 0.6)
    w = abs(((a * PLEATS / (2 * math.pi)) % 1) * 2 - 1)
    f = 1 + 0.12 * k * (w - 0.5)
    return Vector((p.x * f, p.y * f, p.z))
def skirt_color(p):
    a = math.atan2(p.x, -p.y / 0.92) % (2 * math.pi)
    w = abs(((a * PLEATS / (2 * math.pi)) % 1) * 2 - 1)
    c = mix(rgb('a9d8f6'), rgb('d6c4fa'), sstep(0.10, 0.32, p.z))
    if 0.120 < p.z < 0.137: c = (1, 1, 1)
    return mix(c, mix(c, rgb('8f86dc'), 0.42), 1 - sstep(0.1, 0.55, w))
finish('skirt', lathe([(0.0, 0.375), (0.092, 0.375), (0.103, 0.35), (0.120, 0.29), (0.145, 0.21), (0.172, 0.138), (0.183, 0.100), (0.170, 0.099), (0.06, 0.19), (0.0, 0.21)],
                      0.92, PLEATS * 8, pleat, 6), (0, 0, 0), SKIRT, hips, paint=skirt_color)
def lace(a, t, p):
    return p + Vector((0, 0, -0.008 * abs(math.sin(a * PLEATS)))) if 0.3 < t < 0.75 else p
finish('skirt_lace', lathe([(0.0, 0.19), (0.14, 0.15), (0.170, 0.098), (0.175, 0.085), (0.163, 0.086), (0.05, 0.16), (0.0, 0.18)], 0.92, PLEATS * 8, lace, 4), (0, 0, 0), SOCK, hips)

# 가디건: 앞이 열린 겉옷 (앞쪽은 몸 안으로 숨김)
CARD = [(0.0, 0.215), (0.10, 0.225), (0.146, 0.226), (0.134, 0.28), (0.110, 0.345), (0.117, 0.41), (0.120, 0.455), (0.092, 0.498), (0.055, 0.512), (0.0, 0.51)]
def opening(z): return 0.05 + 0.028 * sstep(0.36, 0.24, z) + 0.006 * sstep(0.42, 0.5, z)
def open_front(a, t, p):
    k = sstep(1.0, 0.8, abs(p.x) / opening(p.z)) if p.y < 0 else 0
    return Vector((p.x, p.y * (1 - 0.45 * k), p.z))
CY = 0.9
finish('cardigan', lathe(CARD, CY, 96, open_front, 6), (0, 0, 0), CARDI, hips)
def card_r(z):
    c = [p for p in curve([Vector((r, 0, h)) for r, h in CARD], 12)][20:]
    q = min(c, key=lambda p: abs(p.z - z)); return q.x
def front_edge(s, z):
    x, r = opening(z), card_r(z)
    return Vector((s * x, -math.sqrt(max(r * r - x * x, 0)) * CY - 0.002, z))
for s in (1, -1):
    nm = 'L' if s > 0 else 'R'
    finish(f'trim_{nm}', ribbon([front_edge(s, z) for z in (0.228, 0.275, 0.32, 0.37, 0.42, 0.46, 0.488)], [0.0105] * 3, 0.008, (0, -1, 0)), (0, 0, 0), TRIM, hips, outline=0.004)
    for i, z in enumerate((0.262, 0.302)):
        star(f'button_{nm}{i}', front_edge(s, z) + Vector((0, -0.009, 0)), 0.012, hips, GOLD, (0, -1, 0), outline=0.0025)
# 밑단 (앞은 열려 있음)
hem = [Vector((0.147 * math.sin(a), -0.147 * CY * math.cos(a), 0.228)) for a in (math.radians(36 + i * 14.4) for i in range(21))]
finish('trim_hem', ribbon(hem, [0.0115] * 3, 0.009, lambda p: Vector((p.x, p.y, 0)).normalized(), 3), (0, 0, 0), TRIM, hips, outline=0.004)

# 옷깃과 리본
for s in (1, -1):
    nm = 'L' if s > 0 else 'R'
    finish(f'collar_{nm}', ribbon([(0.074 * s, -0.020, 0.515), (0.062 * s, -0.076, 0.504), (0.026 * s, -0.108, 0.474)], [0.014, 0.026, 0.010], 0.010, (0.3 * s, -0.75, 0.6)), (0, 0, 0), SOCK, hips, outline=0.004)
    finish(f'bow_{nm}', ribbon([(0.004 * s, -0.108, 0.452), (0.028 * s, -0.114, 0.457), (0.056 * s, -0.108, 0.456), (0.064 * s, -0.104, 0.455)], [0.009, 0.021, 0.028, 0.012], 0.014, (0, -1, 0)), (0, 0, 0), BOW, hips, outline=0.004)
    finish(f'bow_tail_{nm}', ribbon([(0.004 * s, -0.104, 0.448), (0.016 * s, -0.108, 0.415), (0.022 * s, -0.103, 0.382)], [0.008, 0.013, 0.015], 0.006, (0, -1, 0)), (0, 0, 0), BOW, hips, outline=0.004)
star('bow_star', (0, -0.122, 0.453), 0.017, hips, GOLD, (0, -1, 0), outline=0.003)

# 팔다리
for s, nm in ((1, 'L'), (-1, 'R')):
    leg = empty(f'leg_{nm}', (0.062 * s, 0, 0.2), hips)
    finish(f'leg_{nm}_mesh', lathe([(0, -0.15), (0.03, -0.15), (0.033, -0.1), (0.037, -0.04), (0.036, 0.02), (0, 0.04)], 1, 24, n=3), (0, 0, 0), SKIN, leg)
    finish(f'leg_{nm}_sock', lathe([(0, -0.17), (0.034, -0.17), (0.035, -0.12), (0.043, -0.112), (0.043, -0.098), (0.034, -0.093), (0, -0.094)], 1, 24, n=3), (0, 0, 0), SOCK, leg, outline=0.004)
    def shoe(a, t, p):  # 앞코가 둥글고 긴 구두
        return Vector((p.x, p.y * (1.5 if p.y < 0 else 1.0), p.z - (0.012 * sstep(0, -0.08, p.y) if p.z > -0.16 else 0)))
    finish(f'leg_{nm}_shoe', lathe([(0, -0.199), (0.042, -0.199), (0.049, -0.18), (0.046, -0.155), (0.037, -0.143), (0, -0.142)], 1.05, 28, shoe, 4), (0, -0.004, 0), SHOE, leg)
    star(f'leg_{nm}_star', (0, -0.062, -0.152), 0.016, leg, GOLD, (0, -0.75, 0.66), outline=0.003)

    arm = empty(f'arm_{nm}', (0.118 * s, 0, 0.45), hips)
    arm.rotation_euler = (0, -0.42 * s, 0)
    finish(f'arm_{nm}_mesh', lathe([(0, 0.032), (0.03, 0.024), (0.041, -0.01), (0.039, -0.08), (0.040, -0.15), (0.044, -0.188), (0.034, -0.196), (0, -0.196)], 0.95, 28, n=4), (0, 0, 0), CARDI, arm)
    finish(f'sleeve_{nm}', lathe([(0, -0.182), (0.041, -0.184), (0.046, -0.196), (0.041, -0.209), (0, -0.208)], 0.95, 28, n=3), (0, 0, 0), TRIM, arm, outline=0.004)
    finish(f'hand_{nm}_mesh', sphere((0.031, 0.030, 0.035)), (0, -0.002, -0.23), SKIN, arm)
    empty(f'hand_{nm}', (0, -0.004, -0.236), arm)  # 도구를 쥐는 자리

# ───────────────────────── 머리 (원점은 목)
HC = 0.315
HR = Vector((0.292, 0.268, 0.286))
C = Vector((0, 0, HC))
head = empty('head', (0, 0, 0.5), hips)
def face_shape(d):
    """단위 방향 → 얼굴 겉면 (머리 중심 기준). 턱으로 갈수록 갸름함"""
    k = 1 - 0.2 * sstep(-0.15, -0.95, d.z)
    return Vector((d.x * HR.x * k, d.y * HR.y * (1 - 0.06 * sstep(-0.3, -1, d.z)), d.z * HR.z))
bm = sphere((1, 1, 1), 56, 40)
for v in bm.verts: v.co = face_shape(v.co.normalized())
finish('face', bm, C, SKIN, head)
def surf(x, z):
    """얼굴 앞면 위의 점과 바깥 방향"""
    def hit(x, z):
        lo, hi = 0.0, 1.0
        dz = z / HR.z; dx = x / HR.x / (1 - 0.2 * sstep(-0.15, -0.95, dz))
        return face_shape(Vector((dx, -math.sqrt(max(1 - dx * dx - dz * dz, 0)), dz)))
    e = 1e-3
    p = hit(x, z); n = (hit(x + e, z) - hit(x - e, z)).cross(hit(x, z + e) - hit(x, z - e)).normalized()
    return p, (n if n.y < 0 else -n)
def on_face(name, bm, x, z, push, material, parent=None):
    p, n = surf(x, z)
    o = finish(name, bm, C + p + n * push, material, head, outline=0)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, -1, 0)).rotation_difference(n)
    return o
def layer(name, bm, x, y, z, material, parent):
    """눈 위에 겹치는 조각. 눈의 자식이라 깜빡일 때 함께 눌림"""
    bmesh.ops.scale(bm, vec=(ES, 1, ES), verts=bm.verts)
    return finish(name, bm, (x * ES, y, z * ES), material, parent, outline=0)

EX, EZ, ES = 0.110, -0.060, 1.15  # 눈 자리와 크기
for s, nm in ((1, 'L'), (-1, 'R')):
    eye = on_face(f'eye_{nm}', sphere((0.040 * ES, 0.010, 0.050 * ES), 28, 16), EX * s, EZ, -0.001, LASH)
    layer(f'eye_iris_{nm}', sphere((0.0335, 0.008, 0.042), 28, 16), 0, -0.0045, -0.003, IRIS, eye)
    layer(f'eye_glow_{nm}', sphere((0.025, 0.006, 0.017), 24, 12), 0, -0.0075, -0.023, GLOW, eye)
    layer(f'eye_pupil_{nm}', sphere((0.0165, 0.006, 0.022), 24, 12), 0, -0.0085, 0.002, PUPIL, eye)
    layer(f'eye_dot_{nm}', sphere((0.006, 0.003, 0.007), 14, 8), 0.013, -0.0125, -0.021, WHITE, eye)
    # 속눈썹: 위 눈꺼풀을 따라 바깥으로 살짝 올라감
    arc = [Vector((s * x, y, z)) for x, y, z in ((-0.036, -0.006, 0.020), (-0.022, -0.009, 0.043), (0.004, -0.010, 0.053), (0.030, -0.007, 0.040), (0.050, 0.002, 0.030), (0.063, 0.010, 0.036))]
    layer(f'eye_lash_{nm}', ribbon(arc, [0.003, 0.008, 0.010, 0.010, 0.007, 0.001], 0.005, (0, -1, 0), 6, 8), 0, 0, 0, LASH, eye)
    on_face(f'eye_hi_{nm}', sphere((0.0115, 0.004, 0.0145), 16, 10), EX * s - 0.014, EZ + 0.022, 0.0125, WHITE)
    on_face(f'blush_{nm}', sphere((0.036, 0.005, 0.019)), 0.170 * s, EZ - 0.078, -0.002, BLUSH)
    pts = []
    for u in (-1, -0.3, 0.4, 1):
        p, n = surf(s * (EX + 0.004 + u * 0.034), EZ + 0.088 + 0.007 * (1 - u * u) - 0.004 * u); pts.append(p + n * 0.001)
    finish(f'eye_brow_{nm}', ribbon(pts, [0.002, 0.0055, 0.005, 0.001], 0.004, (0, -1, 0), 5, 8), C, BROW, head, outline=0)
pts = []
for i in range(7):
    u = i / 3 - 1; p, n = surf(u * 0.027, EZ - 0.089 + 0.012 * u * u); pts.append(p + n * 0.0005)
finish('mouth', ribbon(pts, [0.0025, 0.0052, 0.0052, 0.0025], 0.005, (0, -1, 0), 3, 8), C, MOUTH, head, outline=0)

# ───────────────────────── 머리카락 (좌표는 머리 중심 기준)
KR = Vector((0.325, 0.312, 0.335))
KC = Vector((0, 0.012, 0.025))
def hair_color(p, lo=-0.42):
    z = p.z
    c = mix(LAV, PINK, sstep(-0.22, 0.12, z))
    return mix(SKY, c, sstep(lo, -0.2, z))
bm = sphere((1, 1, 1), 72, 52)
for v in bm.verts:
    d = v.co.normalized()
    q = Vector((d.x * KR.x, d.y * KR.y, d.z * KR.z)) + KC
    # 얼굴 자리는 머리 안쪽으로 숨김: 앞머리선 아래, 앞쪽
    b = 0.42 * sstep(0.25, -0.35, d.z)
    k = sstep(-0.18 + b, -0.42 + b, d.y) * sstep(0.60, 0.44, d.z)
    k = max(k, sstep(-0.62, -0.8, d.z))
    v.co = q * (1 - 0.3 * k)
finish('hair', bm, C, HAIR, head, paint=hair_color)
def on_hair(az, el, out=1.0):
    """az: 앞이 0, 오른쪽(+x)이 양수 (도). el: 위가 90"""
    a, e = math.radians(az), math.radians(el)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    return KC + Vector((d.x * KR.x, d.y * KR.y, d.z * KR.z)) * out
def outward(p): return Vector(((p.x - KC.x) / KR.x, (p.y - KC.y) / KR.y, (p.z - KC.z) / KR.z * 0.6)).normalized()
def lock(name, pts, widths, thick, normal=outward, n=7):
    finish(name, ribbon(pts, widths, thick, normal, n, 12), C, HAIR, head, outline=0.005, paint=hair_color)
# 앞머리: 가르마에서 갈라져 눈썹 위로
for i, (a0, a1, el, w) in enumerate(((-16, -58, -12, 0.066), (16, 60, -12, 0.066), (-9, -35, -1, 0.064), (10, 38, -1, 0.064), (-4, -13, 3, 0.058), (4, 13, 2, 0.058))):
    pts = [on_hair(a0, 72, 0.985), on_hair(a0 + (a1 - a0) * 0.45, 52, 1.03), on_hair(a0 + (a1 - a0) * 0.85, 28, 1.05), on_hair(a1, el, 1.02)]
    lock(f'bang_{i}', pts, [0.018, w * 0.9, w, w * 0.74, 0.005], 0.022)
for s in (1, -1):
    k = 0 if s > 0 else 1
    # 옆머리: 볼을 감싸고 가슴 앞까지
    lock(f'hair_side_{k}', [on_hair(40 * s, 74, 0.97), on_hair(66 * s, 42, 1.02), on_hair(70 * s, 8, 1.045), Vector((0.300 * s, -0.150, -0.12)), Vector((0.245 * s, -0.165, -0.235)), Vector((0.215 * s, -0.150, -0.33)), Vector((0.232 * s, -0.135, -0.42))],
         [0.01, 0.036, 0.050, 0.050, 0.044, 0.032, 0.004], 0.026, lambda p, s=s: Vector((0.75 * s, -0.66, 0)))
    # 긴 옆 뒷머리: 팔 뒤로 물결치며 치마까지 (등은 가방 자리라 비워 둠)
    lock(f'hair_long_{k}', [on_hair(95 * s, 80, 0.93), on_hair(95 * s, 44, 0.985), on_hair(98 * s, -5, 1.03), Vector((0.300 * s, 0.09, -0.26)), Vector((0.262 * s, 0.105, -0.37)), Vector((0.292 * s, 0.10, -0.47)), Vector((0.262 * s, 0.09, -0.57))],
         [0.006, 0.040, 0.100, 0.102, 0.080, 0.054, 0.004], 0.046, lambda p, s=s: Vector((0.55 * s, 0.83, 0)))
# 뒷머리: 어깨까지 물결
for i, (az, w, z) in enumerate(((132, 0.08, -0.36), (-132, 0.08, -0.36), (156, 0.076, -0.33), (-156, 0.076, -0.33), (180, 0.08, -0.35))):
    a = math.radians(az); x, y = math.sin(a), -math.cos(a)
    lock(f'hair_back_{i}', [on_hair(az, 78, 0.955), on_hair(az, 45, 1.0), on_hair(az, 5, 1.025), Vector((x * 0.315, y * 0.30, -0.13)), Vector((x * 0.285, y * 0.255, -0.24)), Vector((x * 0.27, y * 0.235, z))],
         [0.01, w * 0.75, w * 1.05, w * 1.05, w * 0.85, 0.005], 0.034)
# 별 머리핀 (라일라 기준 오른쪽 이마 옆)
for nm, az, el, r, m, roll in (('pin_star', -47, 31, 0.047, GOLD, 0.25), ('pin_mint', -33, 45, 0.027, MINT, -0.2)):
    p = on_hair(az, el, 1.12); star(nm, C + p, r, head, m, outward(p), roll, 0.34)

# ───────────────────────── 키링 (다른 인형과 같은 구조와 이름)
key = empty('keyring', (0, 0, HC + KC.z + KR.z - 0.015), head)
torus('fabric_loop', (0, 0, 0.035), 0.035, 0.013, key, LOOP, rot=(math.pi / 2, 0, 0), outline=0.005)
torus('split_ring', (0, 0, 0.105), 0.05, 0.007, key, METAL, rot=(math.pi / 2, 0, math.pi / 2))
z = 0.17
for i in range(3):
    torus(f'chain_{i}', (0, 0, z), 0.02, 0.0055, key, METAL, rot=(math.pi / 2, 0, (math.pi / 2) * (i % 2 == 0)), scale=(1, 1.4, 1), outline=0.003)
    z += 0.045
finish('clasp', sphere((0.016, 0.016, 0.044)), (0, 0, z + 0.025), METAL, key, outline=0.004)
torus('clasp_ring', (0, 0, z + 0.085), 0.02, 0.006, key, METAL, rot=(math.pi / 2, 0, math.pi / 2), outline=0.003)
root['keyring_top_z'] = 0.5 + key.location.z + z + 0.105
# 게임(web/src/character.js)이 읽는 값: 볼 빵빵 자리, 체인이 늘어지는 각도, 외곽선 색
root['cheek_pos'] = [0.135, 0.165, 0.165]
root['cheek_size'] = 0.68
root['chain_drape'] = [1.5, 0.5, 0.45, 0.45, 0.5]
root['line_color'] = '#' + LINE

os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), 'lilac.blend'))
