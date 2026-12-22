"""마시멜로 몰랑이 Blender 모델 생성 스크립트.

실행: blender -b -P build_marshmallow.py -- <출력폴더>
기존 몰랑이(build_mollang.py)와 전체 높이, 머리·몸통 비율, 관절 위치와 이름이 같아서
같은 움직임 코드(web/src/character.js)를 그대로 쓸 수 있습니다.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material, outline_material, srgb_to_lin

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))

PAL = {
    'marsh': (1.0, 0.972, 0.945), 'bean': (0.105, 0.085, 0.095), 'white': (1, 1, 1),
    'mouth': (0.36, 0.22, 0.2), 'blush': (1.0, 0.74, 0.74),
    'loop': (0.94, 0.55, 0.55), 'metal': (0.78, 0.8, 0.84), 'line': (0.36, 0.26, 0.27),
}
# 그림자도 우유빛이 남도록 기존 몰랑이보다 밝게
MARSH_SHADE = ((0.80, 0.69, 0.72), (0.93, 0.87, 0.875), (1.0, 1.0, 1.0))

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
OUTLINE = outline_material(PAL['line'])
MARSH = toon_material('Plush_marsh', PAL['marsh'], fuzz=0.8, grain=0.5, levels=MARSH_SHADE)
BEAN = toon_material('Plush_eye', PAL['bean'], flat=True)
WHITE = toon_material('Plush_white', PAL['white'], flat=True)
MOUTH = toon_material('Plush_mouth', PAL['mouth'], flat=True)
BLUSH = toon_material('Plush_blush', PAL['blush'], flat=True)
LOOP = toon_material('Plush_loop', PAL['loop'])
METAL = toon_material('Metal', PAL['metal'], fuzz=0, grain=0, levels=((0.45, 0.47, 0.55), (0.8, 0.82, 0.88), (1.2, 1.2, 1.2)))


def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_size = 0.05
    scene.collection.objects.link(o)
    o.parent = parent
    o.location = loc
    return o


def finish(name, bm, center, material, parent, subsurf=1, outline=0.0075):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    me.materials.append(material)
    for p in me.polygons: p.use_smooth = True
    if subsurf:
        s = o.modifiers.new('Subsurf', 'SUBSURF'); s.levels = s.render_levels = subsurf
    if outline:
        me.materials.append(OUTLINE)
        sol = o.modifiers.new('Outline', 'SOLIDIFY')
        sol.thickness = outline; sol.offset = 1.0; sol.use_flip_normals = True
        sol.material_offset = 1; sol.use_rim = False
    o.parent = parent
    o.location = center
    return o


def marshmallow(radii, n=3.2, taper=0.0, dimple=0.0, seg=40, rings=24):
    """마시멜로 한 알: 모서리가 둥근 통통한 원기둥.
    n이 클수록 원기둥, 2면 타원. taper>0이면 위가 좁음. dimple은 윗면 가운데가 눌린 깊이."""
    bm = bmesh.new()
    def point(t, a):
        c, s = math.cos(t), math.sin(t)
        k = (abs(c) ** n + abs(s) ** n) ** (-1 / n)
        r, z = c * k, s * k
        r *= 1 - taper * z
        z -= dimple * math.exp(-(r / 0.42) ** 2) * (1 if z > 0 else 0)
        return Vector((r * math.cos(a) * radii[0], r * math.sin(a) * radii[1], z * radii[2]))
    rows = [[bm.verts.new(point(-math.pi / 2 + math.pi * i / rings, 2 * math.pi * j / seg)) for j in range(seg)]
            for i in range(1, rings)]
    lo, hi = bm.verts.new(point(-math.pi / 2, 0)), bm.verts.new(point(math.pi / 2, 0))
    for a, b in zip(rows, rows[1:]):
        for j in range(seg):
            k = (j + 1) % seg
            bm.faces.new((a[j], a[k], b[k], b[j]))
    for j in range(seg):
        k = (j + 1) % seg
        bm.faces.new((lo, rows[0][k], rows[0][j]))
        bm.faces.new((hi, rows[-1][j], rows[-1][k]))
    return bm


def sphere(radii, seg=24, rings=14):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*radii, 1)), verts=bm.verts)
    return bm


def tube(points, radius, segs=10):
    """점들을 따라가는, 끝이 둥근 관 (입)."""
    bm = bmesh.new()
    rows = []
    tangents = [(points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized() for i in range(len(points))]
    stations = [(points[0] - tangents[0] * radius * k, tangents[0], math.sqrt(1 - k * k)) for k in (0.95, 0.6)]
    stations += [(p, t, 1.0) for p, t in zip(points, tangents)]
    stations += [(points[-1] + tangents[-1] * radius * k, tangents[-1], math.sqrt(1 - k * k)) for k in (0.6, 0.95)]
    for p, t, k in stations:
        u = t.cross(Vector((0, 1, 0))).normalized(); v = t.cross(u)
        rows.append([bm.verts.new(p + (u * math.cos(b) + v * math.sin(b)) * radius * k)
                     for b in (2 * math.pi * j / segs for j in range(segs))])
    for a, b in zip(rows, rows[1:]):
        for j in range(segs):
            k = (j + 1) % segs
            bm.faces.new((a[j], a[k], b[k], b[j]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def torus(name, center, R, r, parent, material, rot=(0, 0, 0), scale=(1, 1, 1), outline=0.004):
    bm = bmesh.new()
    segs, rs = 32, 12
    v = [[bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
          for b in (2 * math.pi * j / rs for j in range(rs))] for a in (2 * math.pi * i / segs for i in range(segs))]
    for i in range(segs):
        for j in range(rs):
            bm.faces.new((v[i][j], v[(i + 1) % segs][j], v[(i + 1) % segs][(j + 1) % rs], v[i][(j + 1) % rs]))
    bmesh.ops.transform(bm, matrix=Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1)), verts=bm.verts)
    return finish(name, bm, center, material, parent, subsurf=0, outline=outline)


# ───────────────────────── 몸
root = empty('Mollang', (0, 0, 0))
hips = empty('hips', (0, 0, 0), root)
finish('body', marshmallow((0.2, 0.18, 0.222), n=3.3, taper=0.06), (0, 0, 0.3), MARSH, hips)
for side, nm in ((1, 'L'), (-1, 'R')):
    leg = empty(f'leg_{nm}', (0.092 * side, 0, 0.2), hips)
    finish(f'leg_{nm}_mesh', marshmallow((0.084, 0.086, 0.125), n=3.5, seg=28, rings=18), (0.006 * side, -0.01, -0.093), MARSH, leg)
    arm = empty(f'arm_{nm}', (0.16 * side, 0, 0.42), hips)
    arm.rotation_euler = (0, -0.45 * side, 0)
    finish(f'arm_{nm}_mesh', marshmallow((0.066, 0.066, 0.15), n=3.4, seg=28, rings=18), (0, -0.002, -0.146), MARSH, arm)
    empty(f'hand_{nm}', (0, -0.004, -0.232), arm)  # 도구를 쥐는 자리

# ───────────────────────── 머리 (원점은 목)
HC, HR = 0.335, (0.372, 0.335, 0.345)
head = empty('head', (0, 0, 0.5), hips)
bm = marshmallow(HR, n=3.1, dimple=0.06, seg=72, rings=48)
EYE_X, EYE_Z, SOCKET = 0.128, -0.035, 0.013
bm.normal_update()
bvh = BVHTree.FromBMesh(bm)
def surf(x, z):
    """머리 앞면 위의 점과 바깥 방향 (머리 중심 기준)"""
    p, n, _, _ = bvh.ray_cast(Vector((x, -2, z)), Vector((0, 1, 0)))
    return p, (n if n.y < 0 else -n)
eye_at = [(s, *surf(EYE_X * s, EYE_Z)) for s in (1, -1)]
mouth_pts = []
for i in range(13):   # 입꼬리가 올라간 작은 미소
    u = i / 6 - 1
    p, n = surf(u * 0.034, EYE_Z - 0.078 + 0.017 * u * u)
    mouth_pts.append(p + n * 0.0005)
blush_at = [(s, *surf(0.205 * s, EYE_Z - 0.07)) for s in (1, -1)]
# 콩을 꾹 박은 자리: 눈 둘레를 안으로 눌러 줌
for v in bm.verts:
    for _, p, n in eye_at:
        d = math.hypot((v.co.x - p.x) / 0.046, (v.co.z - p.z) / 0.058)
        if v.co.y < 0:
            v.co -= n * SOCKET * math.exp(-d ** 4)
finish('face', bm, (0, 0, HC), MARSH, head)


def on_face(name, bm, p, n, push, material, roll=0.0):
    o = finish(name, bm, Vector((0, 0, HC)) + p + n * push, material, head, outline=0)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, -1, 0)).rotation_difference(n) @ Euler((0, roll, 0)).to_quaternion()
    return o

for s, p, n in eye_at:
    nm = 'L' if s > 0 else 'R'
    on_face(f'eye_{nm}', sphere((0.035, 0.026, 0.044)), p, n, -0.008, BEAN)
    # 콩의 윤기
    turn = Vector((0, -1, 0)).rotation_difference(n)
    on_face(f'eye_hi_{nm}', sphere((0.0095, 0.004, 0.012), 16, 10), p + turn @ Vector((-0.011, 0, 0.017)), n, 0.0138, WHITE)
for s, p, n in blush_at:
    on_face(f'blush_{"L" if s > 0 else "R"}', sphere((0.042, 0.005, 0.023)), p, n, -0.002, BLUSH)
finish('mouth', tube(mouth_pts, 0.0058), (0, 0, HC), MOUTH, head, subsurf=0, outline=0)

# ───────────────────────── 키링 (기존 몰랑이와 같은 구조와 이름)
key = empty('keyring', (0, 0, HC + HR[2] * 0.95 - 0.02), head)
torus('fabric_loop', (0, 0, 0.035), 0.035, 0.013, key, LOOP, rot=(math.pi / 2, 0, 0), outline=0.005)
torus('split_ring', (0, 0, 0.105), 0.05, 0.007, key, METAL, rot=(math.pi / 2, 0, math.pi / 2))
z = 0.17
for i in range(3):
    torus(f'chain_{i}', (0, 0, z), 0.02, 0.0055, key, METAL, rot=(math.pi / 2, 0, (math.pi / 2) * (i % 2 == 0)), scale=(1, 1.4, 1), outline=0.003)
    z += 0.045
finish('clasp', sphere((0.016, 0.016, 0.044)), (0, 0, z + 0.025), METAL, key, outline=0.004)
torus('clasp_ring', (0, 0, z + 0.085), 0.02, 0.006, key, METAL, rot=(math.pi / 2, 0, math.pi / 2), outline=0.003)
root['keyring_top_z'] = 0.5 + key.location.z + z + 0.105
# 게임(web/src/character.js)이 읽는 값: 볼 빵빵 위치(머리 기준, Y가 위)와 체인이 평평한 정수리에 걸쳐 늘어지는 각도
root['cheek_pos'] = [0.18, 0.235, 0.205]
root['chain_drape'] = [1.5, 0.1, 0.05, 0.25, 0.75]

# ───────────────────────── 미리보기 장면
world = bpy.data.worlds.new('Paper'); scene.world = world
world.use_nodes = True
wn, wl = world.node_tree.nodes, world.node_tree.links
bg = wn['Background']; bg.inputs['Color'].default_value = (*srgb_to_lin((0.80, 0.86, 0.90)), 1)
lp = wn.new('ShaderNodeLightPath'); dark = wn.new('ShaderNodeBackground'); dark.inputs['Strength'].default_value = 0
mix = wn.new('ShaderNodeMixShader')
wl.new(lp.outputs['Is Camera Ray'], mix.inputs[0]); wl.new(dark.outputs[0], mix.inputs[1]); wl.new(bg.outputs[0], mix.inputs[2])
wl.new(mix.outputs[0], wn['World Output'].inputs['Surface'])
scene.render.engine = 'BLENDER_EEVEE'
scene.view_settings.view_transform = 'Standard'
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
sun.data.energy = 3.0
sun.data.use_shadow = False  # 외곽선 껍질이 그림자를 드리우지 않게
sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
scene.collection.objects.link(sun)
cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
cam.data.lens = 85
cam.location = (0, -5.2, 0.95)
scene.collection.objects.link(cam)
scene.camera = cam
cam.constraints.new('TRACK_TO').target = empty('CameraTarget', (0, 0, 0.75))
scene.render.resolution_x = 900; scene.render.resolution_y = 1000

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(os.path.abspath(OUT), 'marshmallow.blend'))
