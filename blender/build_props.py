"""공간에 놓이는 소품 전부(선물상자, 보석, 도넛, 피라미드, 행성, 수정, 별, 구름, 선인장, 나무, 버섯,
산호, 사탕, 막대사탕, 눈사람, 전나무, 비치볼, 문)를 만드는 Blender 스크립트.
실행: blender -b -P build_props.py -- <출력폴더>
- 소품마다 최상위 빈 오브젝트 이름이 prop_<종류> 입니다. 게임은 이 이름으로 찾아 복제합니다.
- 재질 이름 Prop_c0 / Prop_c1 / Prop_c2 는 게임에서 공간 색으로 물들이는 자리입니다.
- 문(prop_door)의 door_hinge 는 경첩 축이라 게임에서 돌려 문을 엽니다."""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, Matrix, Euler
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material, outline_material, srgb_to_lin

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))
random.seed(7)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
OUTLINE = outline_material()

# 미리보기 색 (c0~c2는 게임에서 공간 색으로 바뀜)
COLORS = {
    'c0': (1.0, 0.7, 0.78), 'c1': (0.66, 0.9, 0.81), 'c2': (1.0, 0.84, 0.62),
    'white': (1, 1, 1), 'cream': (1.0, 0.95, 0.85), 'dough': (0.91, 0.72, 0.47), 'trunk': (0.48, 0.32, 0.21),
    'green': (0.44, 0.68, 0.36), 'pine': (0.25, 0.48, 0.36), 'red': (0.91, 0.45, 0.35), 'yellow': (1.0, 0.89, 0.43),
    'orange': (1.0, 0.6, 0.24), 'coal': (0.2, 0.18, 0.2), 'pink': (1.0, 0.56, 0.69), 'blue': (0.5, 0.8, 1.0),
    'frame': (0.91, 0.86, 1.0), 'panel': (0.56, 0.5, 0.82), 'panel2': (0.47, 0.41, 0.72), 'gold': (1.0, 0.83, 0.43),
    'eye': (0.18, 0.13, 0.15), 'blush': (1.0, 0.6, 0.65), 'sand': (0.95, 0.8, 0.55),
    'steel': (0.78, 0.81, 0.88), 'battbody': (0.32, 0.26, 0.6), 'battglow': (0.45, 1.0, 0.95), 'capglass': (0.86, 0.95, 1.0), 'wood': (0.86, 0.64, 0.42), 'grip': (0.36, 0.32, 0.42), 'duck': (1.0, 0.86, 0.3), 'beak': (1.0, 0.55, 0.2), 'canopy': (0.55, 0.78, 1.0), 'paper': (1.0, 0.45, 0.62), 'toyred': (0.98, 0.42, 0.45), 'mint': (0.55, 0.92, 0.82), 'lilac': (0.78, 0.66, 1.0), 'laserglow': (1.0, 0.35, 0.55), 'carred': (1.0, 0.38, 0.38), 'tire': (0.22, 0.2, 0.26), 'brass': (1.0, 0.78, 0.3), 'rubber': (0.95, 0.3, 0.35), 'iron': (0.55, 0.57, 0.62), 'leather': (0.66, 0.36, 0.2), 'bball': (1.0, 0.52, 0.18), 'seam': (0.16, 0.12, 0.14), 'stitch': (0.9, 0.2, 0.22), 'hole': (0.16, 0.07, 0.28), 'holeglow': (0.7, 0.4, 1.0), 'helm': (0.36, 0.48, 0.98), 'net': (0.95, 0.95, 1.0),
}
FLAT = {'eye', 'blush'}
_mats = {}
def M(key):
    if key not in _mats:
        _mats[key] = toon_material(f'Prop_{key}', COLORS[key], flat=key in FLAT, fuzz=0.6, grain=0.5)
    return _mats[key]

def select_only(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o

def finish(o, key, parent, subsurf=2, outline=0.006, smooth=True, bevel=0.0):
    select_only(o)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.clear(); o.data.materials.append(M(key))
    for p in o.data.polygons: p.use_smooth = smooth
    if bevel:
        b = o.modifiers.new('Bevel', 'BEVEL'); b.width = bevel; b.segments = 3; b.limit_method = 'NONE'
    if subsurf:
        s = o.modifiers.new('Subsurf', 'SUBSURF'); s.levels = subsurf; s.render_levels = subsurf
    if not outline or key in FLAT:
        o['no_outline'] = 1  # 게임에서도 외곽선 없이
    if outline and key not in FLAT:
        o.data.materials.append(OUTLINE)
        sol = o.modifiers.new('Outline', 'SOLIDIFY'); sol.thickness = outline; sol.offset = 1
        sol.use_flip_normals = True; sol.material_offset = 1; sol.use_rim = False
    o.parent = parent
    return o

def prim(kind, name, parent, key, loc=(0, 0, 0), rot=(0, 0, 0), scale=(1, 1, 1), **kw):
    ops = bpy.ops.mesh
    if kind == 'sphere': ops.primitive_uv_sphere_add(segments=kw.pop('seg', 24), ring_count=kw.pop('rings', 14), radius=1)
    elif kind == 'ico': ops.primitive_ico_sphere_add(subdivisions=kw.pop('sub', 1), radius=1)
    elif kind == 'cyl': ops.primitive_cylinder_add(vertices=kw.pop('verts', 24), radius=1, depth=2)
    elif kind == 'cone': ops.primitive_cone_add(vertices=kw.pop('verts', 24), radius1=1, radius2=kw.pop('r2', 0), depth=2)
    elif kind == 'cube': ops.primitive_cube_add(size=2)
    elif kind == 'torus': ops.primitive_torus_add(major_radius=kw.pop('R', 1), minor_radius=kw.pop('r', 0.3), major_segments=kw.pop('ms', 32), minor_segments=kw.pop('ns', 12))
    o = bpy.context.active_object
    o.name = name; o.data.name = name
    o.scale = scale; o.rotation_euler = rot
    finish(o, key, parent, **kw)
    o.location = loc
    return o

def bm_obj(name, bm, parent, key, loc=(0, 0, 0), **kw):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    finish(o, key, parent, **kw); o.location = loc
    return o

def tube(name, pts, radius, parent, key, taper=0.0, **kw):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = radius; cu.bevel_resolution = 3; cu.use_fill_caps = True
    sp = cu.splines.new('NURBS'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*p, 1); sp.points[i].radius = 1 - taper * i / max(len(pts) - 1, 1)
    sp.use_endpoint_u = True; sp.order_u = min(4, len(pts)); sp.resolution_u = 8
    o = bpy.data.objects.new(name, cu); scene.collection.objects.link(o)
    select_only(o); bpy.ops.object.convert(target='MESH'); o = bpy.context.active_object
    finish(o, key, parent, subsurf=kw.pop('subsurf', 0), **kw)
    return o

def join_remesh(objs, name, key, parent, voxel=0.02):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.modifiers.clear(); o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object; o.name = name; o.data.name = name
    r = o.modifiers.new('Remesh', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel
    select_only(o); bpy.ops.object.modifier_apply(modifier='Remesh')
    d = o.modifiers.new('Decimate', 'DECIMATE'); d.ratio = 0.3  # 게임용으로 가볍게
    bpy.ops.object.modifier_apply(modifier='Decimate')
    o.parent = None
    return finish(o, key, parent, subsurf=1)

ROOTS = []
def root(kind, i):
    e = bpy.data.objects.new(f'prop_{kind}', None); scene.collection.objects.link(e)
    e.location = ((i % 6) * 1.25, (i // 6) * 1.6, 0)
    ROOTS.append(e)
    return e

def face(parent, x, z, y, scale=1.0):
    """작은 눈 두 개와 볼터치 (앞쪽 -Y)"""
    for s in (1, -1):
        prim('sphere', 'face_eye', parent, 'eye', loc=(0.055 * s * scale, y, z), scale=(0.018 * scale, 0.008, 0.024 * scale), subsurf=0, seg=12, rings=8)
        prim('sphere', 'face_blush', parent, 'blush', loc=(0.1 * s * scale, y + 0.002, z - 0.03 * scale), scale=(0.024 * scale, 0.005, 0.013 * scale), subsurf=0, seg=12, rings=8)

i = 0
# ── 선물상자 (box)
r = root('box', i); i += 1
prim('cube', 'gift_box', r, 'c0', scale=(0.2, 0.2, 0.2), subsurf=0, smooth=False, bevel=0.03)
prim('cube', 'gift_band_a', r, 'c1', scale=(0.205, 0.045, 0.205), subsurf=0, smooth=False, bevel=0.01, outline=0.004)
prim('cube', 'gift_band_b', r, 'c1', scale=(0.045, 0.205, 0.205), subsurf=0, smooth=False, bevel=0.01, outline=0.004)
for s in (1, -1):
    prim('torus', 'gift_bow', r, 'c1', loc=(0.06 * s, 0, 0.24), rot=(math.pi / 2, 0.5 * s, 0), scale=(1, 1, 0.8), R=0.06, r=0.022, subsurf=1)
prim('sphere', 'gift_knot', r, 'c1', loc=(0, 0, 0.215), scale=(0.035, 0.035, 0.03), subsurf=1)

# ── 보석 (ico)
r = root('ico', i); i += 1
prim('ico', 'gem', r, 'c0', scale=(0.27, 0.27, 0.34), subsurf=0, smooth=False, sub=1)
prim('ico', 'gem_shine', r, 'white', loc=(-0.08, -0.2, 0.1), scale=(0.04, 0.02, 0.05), subsurf=0, smooth=False, outline=0)

# ── 도넛 (torus)
r = root('torus', i); i += 1
prim('torus', 'donut', r, 'dough', R=0.19, r=0.095, subsurf=1)
bm = bmesh.new()
bmesh.ops.create_cone  # noqa (bmesh 사용 표시)
me = bpy.data.objects['donut'].data
bm.from_mesh(me)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < 0.015 + 0.02 * math.sin(math.atan2(v.co.y, v.co.x) * 6)], context='VERTS')
for v in bm.verts: v.co += v.normal * 0.012
bm_obj('donut_icing', bm, r, 'c0', subsurf=1, outline=0.004)
for k in range(16):
    a = random.random() * 6.283; rr = 0.19 + (random.random() - 0.5) * 0.12
    z = math.sqrt(max(0.095 ** 2 - (rr - 0.19) ** 2, 0)) + 0.012
    prim('cyl', 'sprinkle', r, random.choice(['white', 'yellow', 'blue', 'pink']), loc=(math.cos(a) * rr, math.sin(a) * rr, z),
         rot=(math.pi / 2, 0, random.random() * 3), scale=(0.008, 0.008, 0.022), subsurf=0, outline=0, verts=6)

# ── 계단 피라미드 (pyramid)
r = root('pyramid', i); i += 1
for k, (w, z) in enumerate([(0.27, -0.12), (0.2, 0.0), (0.13, 0.12)]):
    prim('cube', f'pyr_step{k}', r, 'c0' if k % 2 == 0 else 'c1', loc=(0, 0, z), scale=(w, w, 0.06), subsurf=0, smooth=False, bevel=0.015)
prim('cone', 'pyr_top', r, 'c2', loc=(0, 0, 0.24), rot=(0, 0, math.pi / 4), scale=(0.09, 0.09, 0.07), subsurf=0, smooth=False, verts=4)

# ── 고리 행성 (sphere)
r = root('sphere', i); i += 1
prim('sphere', 'planet', r, 'c0', scale=(0.21, 0.21, 0.21))
for z in (-0.07, 0.08):
    rr = math.sqrt(0.21 ** 2 - z ** 2)
    prim('torus', 'planet_band', r, 'c2', loc=(0, 0, z), R=rr, r=0.012, subsurf=1, outline=0)
prim('torus', 'planet_ring', r, 'c1', rot=(0.35, 0.2, 0), scale=(1, 1, 0.25), R=0.33, r=0.035, subsurf=1)

# ── 수정 (crystal)
r = root('crystal', i); i += 1
for k, (x, tilt, h) in enumerate([(0, 0, 0.32), (0.09, 0.45, 0.22), (-0.08, -0.4, 0.2)]):
    g = bpy.data.objects.new('crystal_part', None); scene.collection.objects.link(g); g.parent = r
    g.location = (x, 0, -0.15); g.rotation_euler = (0, tilt, 0)
    prim('cyl', 'crystal_body', g, 'c0', loc=(0, 0, h / 2), scale=(0.06, 0.06, h / 2), subsurf=0, smooth=False, verts=6)
    prim('cone', 'crystal_tip', g, 'c1', loc=(0, 0, h + 0.05), scale=(0.06, 0.06, 0.05), subsurf=0, smooth=False, verts=6)

# ── 별 (star) 통통한 별 + 얼굴
r = root('star', i); i += 1
bm = bmesh.new()
pts = [bm.verts.new((math.cos(a) * rr, 0, math.sin(a) * rr)) for k in range(10)
       for a, rr in [((k / 10) * math.tau + math.pi / 2, 0.13 if k % 2 else 0.3)]]
f = bm.faces.new(pts)
res = bmesh.ops.extrude_face_region(bm, geom=[f])
bmesh.ops.translate(bm, vec=(0, 0.1, 0), verts=[e for e in res['geom'] if isinstance(e, bmesh.types.BMVert)])
bmesh.ops.translate(bm, vec=(0, -0.05, 0), verts=bm.verts)
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bm_obj('star_body', bm, r, 'yellow', subsurf=2)
face(r, 0, 0.01, -0.062, 0.9)

# ── 구름 (cloud)
r = root('cloud', i); i += 1
parts = []
for (x, z, rad) in [(0, 0, 0.2), (0.2, -0.04, 0.15), (-0.2, -0.05, 0.14), (0.08, 0.11, 0.14), (-0.09, 0.09, 0.13)]:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=rad, location=(x, 0, z))
    parts.append(bpy.context.active_object)
join_remesh(parts, 'cloud_body', 'white', r, voxel=0.018)

# ── 선인장 (cactus) 원점이 바닥
r = root('cactus', i); i += 1
def ribbed(name, height, rad, loc, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=1)
    for v in bm.verts:
        a = math.atan2(v.co.y, v.co.x); k = 1 - 0.12 * (0.5 + 0.5 * math.cos(a * 8))
        v.co = Vector((v.co.x * rad * k, v.co.y * rad * k, v.co.z * height))
    o = bm_obj(name, bm, r, 'green', loc=loc, subsurf=1)
    o.rotation_euler = rot
    return o
ribbed('cactus_body', 0.3, 0.12, (0, 0, 0.3))
ribbed('cactus_arm_l', 0.1, 0.06, (0.17, 0, 0.42))
ribbed('cactus_arm_l2', 0.07, 0.065, (0.11, 0, 0.33), rot=(0, 1.3, 0))
ribbed('cactus_arm_r', 0.08, 0.055, (-0.16, 0, 0.34))
ribbed('cactus_arm_r2', 0.06, 0.06, (-0.1, 0, 0.27), rot=(0, -1.3, 0))
for k in range(5):
    a = k / 5 * math.tau
    prim('sphere', 'cactus_petal', r, 'pink', loc=(math.cos(a) * 0.035, math.sin(a) * 0.035, 0.6), scale=(0.03, 0.03, 0.015), subsurf=1, outline=0.003)
prim('sphere', 'cactus_flower', r, 'yellow', loc=(0, 0, 0.61), scale=(0.02, 0.02, 0.015), subsurf=1, outline=0)

# ── 나무 (tree)
r = root('tree', i); i += 1
prim('cone', 'tree_trunk', r, 'trunk', loc=(0, 0, 0.2), scale=(0.07, 0.07, 0.2), r2=0.6, verts=12, subsurf=1)
parts = []
for (x, y, z, rad) in [(0, 0, 0.58, 0.26), (0.16, 0.04, 0.5, 0.17), (-0.15, -0.02, 0.52, 0.17), (0.02, 0.06, 0.78, 0.17)]:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=rad, location=(x, y, z)); parts.append(bpy.context.active_object)
join_remesh(parts, 'tree_leaves', 'c0', r, voxel=0.02)
for (x, z) in [(0.12, 0.62), (-0.1, 0.72), (0.2, 0.45)]:
    prim('sphere', 'tree_fruit', r, 'red', loc=(x, -0.2, z), scale=(0.035, 0.035, 0.035), subsurf=1, outline=0.003)

# ── 버섯 (mushroom)
r = root('mushroom', i); i += 1
prim('cyl', 'mush_stem', r, 'cream', loc=(0, 0, 0.15), scale=(0.08, 0.08, 0.15), verts=16, subsurf=1)
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=1)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.05], context='VERTS')
for v in bm.verts: v.co = Vector((v.co.x * 0.25, v.co.y * 0.25, max(v.co.z, 0) * 0.17))
bm_obj('mush_cap', bm, r, 'red', loc=(0, 0, 0.27), subsurf=2)
prim('cyl', 'mush_gill', r, 'cream', loc=(0, 0, 0.27), scale=(0.235, 0.235, 0.012), verts=32, subsurf=0, outline=0)
for (a, d) in [(0.3, 0.12), (2.0, 0.15), (3.8, 0.1), (5.2, 0.16), (1.2, 0.0)]:
    z = 0.27 + 0.17 * math.sqrt(max(1 - (d / 0.25) ** 2, 0))
    n = Vector((math.cos(a) * d / 0.25 ** 2, math.sin(a) * d / 0.25 ** 2, (z - 0.27) / 0.17 ** 2)).normalized()
    o = prim('sphere', 'mush_spot', r, 'white', loc=(math.cos(a) * d, math.sin(a) * d, z), scale=(0.035, 0.035, 0.012), subsurf=1, outline=0)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(n)
face(r, 0, 0.14, -0.08, 0.7)

# ── 산호 (coral)
r = root('coral', i); i += 1
branches = [[(0, 0, 0), (0, 0, 0.2), (0.02, 0, 0.42), (0, 0, 0.6)],
            [(0, 0, 0.18), (0.12, 0, 0.3), (0.18, 0.02, 0.45)],
            [(0, 0, 0.12), (-0.12, 0.02, 0.24), (-0.2, 0, 0.38)],
            [(0.01, 0, 0.36), (-0.08, -0.04, 0.48), (-0.1, -0.05, 0.56)],
            [(0, 0, 0.1), (0.04, -0.12, 0.22), (0.05, -0.16, 0.34)]]
for k, b in enumerate(branches):
    tube(f'coral_branch{k}', b, 0.04 if k == 0 else 0.03, r, 'c0', taper=0.3, outline=0.004)
    prim('sphere', 'coral_tip', r, 'c1', loc=b[-1], scale=(0.035, 0.035, 0.035), subsurf=1, outline=0.003)

# ── 사탕 (candy)
r = root('candy', i); i += 1
prim('sphere', 'candy_body', r, 'c0', scale=(0.17, 0.14, 0.14))
for s in (1, -1):
    prim('cone', 'candy_wrap', r, 'c1', loc=(0.25 * s, 0, 0), rot=(0, -math.pi / 2 * s, 0), scale=(0.11, 0.11, 0.07), verts=10, subsurf=1)
for x in (-0.08, 0, 0.08):
    rr = 0.14 * math.sqrt(max(1 - (x / 0.17) ** 2, 0))
    prim('torus', 'candy_stripe', r, 'white', loc=(x, 0, 0), rot=(0, math.pi / 2, 0), scale=(1, 1.0, 1), R=rr, r=0.012, subsurf=1, outline=0)

# ── 막대사탕 (lolli)
r = root('lolli', i); i += 1
prim('cyl', 'lolli_disc', r, 'white', loc=(0, 0, 0.2), rot=(math.pi / 2, 0, 0), scale=(0.24, 0.24, 0.035), verts=40, subsurf=1)
for side, key in ((-1, 'c0'), (1, 'c1')):
    pts = []
    for k in range(40):
        t = k / 39; a = t * math.tau * 2.5; rr = 0.02 + 0.19 * t
        pts.append((math.cos(a) * rr, side * 0.04, 0.2 + math.sin(a) * rr))
    tube(f'lolli_swirl{side}', pts, 0.022, r, key, outline=0)
prim('cyl', 'lolli_stick', r, 'white', loc=(0, 0, -0.17), scale=(0.018, 0.018, 0.2), verts=10, subsurf=0, outline=0.003)
prim('torus', 'lolli_ribbon', r, 'c2', loc=(0, 0, -0.03), scale=(1, 1, 0.6), R=0.03, r=0.012, subsurf=1, outline=0.003)

# ── 눈사람 (snowman) 원점이 바닥
r = root('snowman', i); i += 1
prim('sphere', 'snow_bottom', r, 'white', loc=(0, 0, 0.24), scale=(0.26, 0.26, 0.24))
prim('sphere', 'snow_top', r, 'white', loc=(0, 0, 0.58), scale=(0.17, 0.17, 0.16))
prim('cone', 'snow_nose', r, 'orange', loc=(0, -0.21, 0.58), rot=(math.pi / 2, 0, 0), scale=(0.03, 0.03, 0.07), verts=10, subsurf=1, outline=0.003)
for s in (1, -1):
    prim('sphere', 'snow_eye', r, 'coal', loc=(0.06 * s, -0.15, 0.63), scale=(0.02, 0.012, 0.022), subsurf=1, outline=0)
    tube('snow_arm', [(0.22 * s, 0, 0.38), (0.33 * s, -0.02, 0.48), (0.4 * s, 0, 0.55)], 0.012, r, 'trunk', outline=0.003)
for z in (0.32, 0.2):
    prim('sphere', 'snow_button', r, 'coal', loc=(0, -0.25 + (0.32 - z) * 0.05, z), scale=(0.022, 0.012, 0.022), subsurf=1, outline=0)
prim('torus', 'snow_scarf', r, 'red', loc=(0, 0, 0.45), scale=(1, 1, 0.8), R=0.15, r=0.04, subsurf=1)
prim('cube', 'snow_scarf_tail', r, 'red', loc=(0.08, -0.15, 0.36), rot=(0.2, 0, 0.3), scale=(0.035, 0.015, 0.08), subsurf=1, outline=0.003)
prim('cyl', 'snow_hat_brim', r, 'coal', loc=(0, 0, 0.73), scale=(0.13, 0.13, 0.012), verts=24, subsurf=0)
prim('cyl', 'snow_hat', r, 'coal', loc=(0, 0, 0.81), scale=(0.085, 0.085, 0.08), verts=24, subsurf=0)

# ── 전나무 (pine) 원점이 바닥
r = root('pine', i); i += 1
prim('cyl', 'pine_trunk', r, 'trunk', loc=(0, 0, 0.1), scale=(0.05, 0.05, 0.1), verts=10, subsurf=0)
for k, (z, rr) in enumerate([(0.34, 0.33), (0.58, 0.26), (0.8, 0.18)]):
    prim('cone', f'pine_layer{k}', r, 'pine', loc=(0, 0, z), scale=(rr, rr, 0.18), verts=16, subsurf=1)
    prim('cone', f'pine_snow{k}', r, 'white', loc=(0, 0, z + 0.1), scale=(rr * 0.55, rr * 0.55, 0.08), verts=16, subsurf=1, outline=0.003)
prim('sphere', 'pine_star', r, 'yellow', loc=(0, 0, 1.0), scale=(0.04, 0.04, 0.04), subsurf=1, outline=0.003)

# ── 비치볼 (ball) 반지름 0.25, 게임에서 크기 조절
r = root('ball', i); i += 1
bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=18, radius=0.25)
ball = bpy.context.active_object; ball.name = 'ball_body'
for key in ('c0', 'white', 'c1'): ball.data.materials.append(M(key))
for p in ball.data.polygons:
    c = p.center
    if abs(c.z) > 0.93 * 0.25: p.material_index = 1
    else: p.material_index = [0, 1, 2][int(((math.atan2(c.y, c.x) + math.pi) / math.tau) * 6) % 3]
    p.use_smooth = True
ball.data.materials.append(OUTLINE)
s = ball.modifiers.new('Subsurf', 'SUBSURF'); s.levels = 1
sol = ball.modifiers.new('Outline', 'SOLIDIFY'); sol.thickness = 0.006; sol.offset = 1; sol.use_flip_normals = True; sol.material_offset = 3; sol.use_rim = False
ball.parent = r
prim('cyl', 'ball_valve', r, 'white', loc=(0, 0, 0.25), scale=(0.02, 0.02, 0.008), subsurf=0, outline=0)

# ── 문 (door) 원점이 바닥 가운데, 앞이 -Y
r = root('door', i); i += 1
for (w, h, x, z) in [(0.06, 0.85, -0.5, 0.85), (0.06, 0.85, 0.5, 0.85), (0.56, 0.06, 0, 1.7)]:
    prim('cube', 'door_frame', r, 'frame', loc=(x, 0, z), scale=(w, 0.07, h), subsurf=0, smooth=False, bevel=0.025)
prim('cube', 'door_sill', r, 'frame', loc=(0, 0, 0.015), scale=(0.56, 0.1, 0.015), subsurf=0, smooth=False, bevel=0.01, outline=0.004)
hinge = bpy.data.objects.new('door_hinge', None); scene.collection.objects.link(hinge)
hinge.parent = r; hinge.location = (-0.44, -0.02, 0)
prim('cube', 'door_panel', hinge, 'panel', loc=(0.43, 0, 0.83), scale=(0.43, 0.025, 0.81), subsurf=0, smooth=False, bevel=0.015)
for z in (0.45, 1.2):
    prim('cube', 'door_inset', hinge, 'panel2', loc=(0.43, -0.03, z), scale=(0.3, 0.008, 0.26 if z < 1 else 0.3), subsurf=0, smooth=False, bevel=0.008, outline=0.003)
prim('sphere', 'door_knob', hinge, 'gold', loc=(0.75, -0.05, 0.83), scale=(0.04, 0.04, 0.04), subsurf=1, outline=0.003)
prim('cube', 'door_window', hinge, 'gold', loc=(0.43, -0.03, 1.48), rot=(0, math.pi / 4, 0), scale=(0.06, 0.008, 0.06), subsurf=0, smooth=False, outline=0.003)


# ══ 가챠 캡슐과 도구 (게임에서 캡슐을 열면 나옴) ══
# ── 가챠 캡슐 (capsule): 아래 반구는 색(c0), 위 반구는 투명 뚜껑(capsule_top), 원점은 바닥
r = root('capsule', i); i += 1
def hemi(name, parent, key, up, rad=0.2):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=rad)
    for v in [v for v in bm.verts if (v.co.z < -1e-4 if up else v.co.z > 1e-4)]: bm.verts.remove(v)
    for v in bm.verts:
        if abs(v.co.z) < 1e-4: v.co.z = 0
    return bm_obj(name, bm, parent, key, subsurf=1, outline=0.005)
hemi('capsule_bottom', r, 'c0', False).location = (0, 0, 0.2)
top = bpy.data.objects.new('capsule_top', None); scene.collection.objects.link(top); top.parent = r; top.location = (0, 0, 0.2)
hemi('capsule_dome', top, 'capglass', True)
prim('torus', 'capsule_band', r, 'white', loc=(0, 0, 0.2), R=0.2, r=0.018, ms=40, ns=8, subsurf=0, outline=0.003)
prim('sphere', 'capsule_q', r, 'c1', loc=(0, 0, 0.27), scale=(0.07, 0.07, 0.07), subsurf=1, outline=0.003)  # 안에 든 동그란 물건

# ── 장난감 망치 (hammer): 원점은 손잡이 끝, 위가 +Z
r = root('hammer', i); i += 1
prim('cyl', 'hammer_handle', r, 'wood', loc=(0, 0, 0.17), scale=(0.024, 0.024, 0.17), subsurf=0, outline=0.004, bevel=0.01)
prim('cyl', 'hammer_grip', r, 'grip', loc=(0, 0, 0.06), scale=(0.03, 0.03, 0.06), subsurf=0, outline=0.004, bevel=0.012)
prim('cyl', 'hammer_head', r, 'red', loc=(0, 0, 0.36), rot=(0, math.pi / 2, 0), scale=(0.068, 0.068, 0.11), subsurf=0, outline=0.005, bevel=0.025, verts=28)
for s_ in (1, -1):
    prim('cyl', 'hammer_cap', r, 'yellow', loc=(0.118 * s_, 0, 0.36), rot=(0, math.pi / 2, 0), scale=(0.072, 0.072, 0.018), subsurf=0, outline=0.004, bevel=0.012, verts=28)

# ── 송곳 (awl): 나무 손잡이 + 금속 바늘, 원점은 손잡이 끝
r = root('awl', i); i += 1
prim('sphere', 'awl_handle', r, 'wood', loc=(0, 0, 0.07), scale=(0.038, 0.038, 0.075), subsurf=1, outline=0.004)
prim('cyl', 'awl_ferrule', r, 'gold', loc=(0, 0, 0.145), scale=(0.022, 0.022, 0.012), subsurf=0, outline=0.003, bevel=0.005)
prim('cone', 'awl_needle', r, 'steel', loc=(0, 0, 0.25), scale=(0.009, 0.009, 0.1), subsurf=0, outline=0.0025, verts=12)

# ── 작은 송풍기 (fan): 손잡이 + 둥근 날개 틀(앞이 -Y) + 도는 날개(fan_blades)
r = root('fan', i); i += 1
prim('cyl', 'fan_handle', r, 'blue', loc=(0, 0, 0.08), scale=(0.026, 0.026, 0.08), subsurf=0, outline=0.004, bevel=0.012)
prim('sphere', 'fan_button', r, 'yellow', loc=(0, -0.026, 0.11), scale=(0.012, 0.008, 0.012), subsurf=1, outline=0)
prim('cyl', 'fan_motor', r, 'white', loc=(0, 0.02, 0.24), rot=(math.pi / 2, 0, 0), scale=(0.035, 0.035, 0.03), subsurf=0, outline=0.004, bevel=0.01)
prim('torus', 'fan_ring', r, 'blue', loc=(0, 0, 0.24), rot=(math.pi / 2, 0, 0), R=0.1, r=0.012, ms=40, ns=8, subsurf=0, outline=0.004)
blades = bpy.data.objects.new('fan_blades', None); scene.collection.objects.link(blades); blades.parent = r; blades.location = (0, -0.01, 0.24)
for k in range(4):
    a = k * math.pi / 2
    o = prim('sphere', 'fan_blade', blades, 'white', loc=(math.cos(a) * 0.05, 0, math.sin(a) * 0.05), rot=(0.35, -a, 0), scale=(0.045, 0.006, 0.022), subsurf=1, outline=0.003)
prim('sphere', 'fan_hub', blades, 'yellow', loc=(0, -0.005, 0), scale=(0.018, 0.012, 0.018), subsurf=1, outline=0.003)

# ── 스프링 신발 (springs): 양발 아래에 붙는 용수철, 원점은 바닥 가운데
r = root('springs', i); i += 1
for s_, nm in ((1, 'L'), (-1, 'R')):
    foot = bpy.data.objects.new(f'spring_{nm}', None); scene.collection.objects.link(foot); foot.parent = r; foot.location = (0.085 * s_, 0, 0)
    pts = [(math.cos(t * 0.5) * 0.045, math.sin(t * 0.5) * 0.045, 0.012 + t * 0.0036) for t in range(0, 26)]
    tube('spring_coil', pts, 0.009, foot, 'steel', outline=0.003)
    prim('cyl', 'spring_pad', foot, 'c0', loc=(0, 0, 0.11), scale=(0.06, 0.07, 0.014), subsurf=0, outline=0.004, bevel=0.01)
    prim('cyl', 'spring_base', foot, 'grip', loc=(0, 0, 0.008), scale=(0.055, 0.055, 0.008), subsurf=0, outline=0.003, bevel=0.006)


# ── 고무 오리 (duck): 쓸모없음. 누르면 삑. 원점은 바닥, 앞이 -Y
r = root('duck', i); i += 1
duck = bpy.data.objects.new('duck_body', None); scene.collection.objects.link(duck); duck.parent = r
prim('sphere', 'duck_belly', duck, 'duck', loc=(0, 0.01, 0.06), scale=(0.075, 0.095, 0.06), subsurf=1, outline=0.004)
prim('sphere', 'duck_tail', duck, 'duck', loc=(0, 0.085, 0.09), rot=(-0.6, 0, 0), scale=(0.035, 0.03, 0.03), subsurf=1, outline=0.003)
prim('sphere', 'duck_head', duck, 'duck', loc=(0, -0.045, 0.14), scale=(0.05, 0.05, 0.05), subsurf=1, outline=0.004)
prim('sphere', 'duck_beak', duck, 'beak', loc=(0, -0.095, 0.13), scale=(0.03, 0.025, 0.012), subsurf=1, outline=0.003)
for s_ in (1, -1):
    prim('sphere', 'duck_eye', duck, 'eye', loc=(0.024 * s_, -0.088, 0.155), scale=(0.008, 0.004, 0.01), subsurf=0, seg=12, rings=8)
    prim('sphere', 'duck_wing', duck, 'duck', loc=(0.068 * s_, 0.015, 0.07), rot=(0.3, 0, 0), scale=(0.015, 0.05, 0.03), subsurf=1, outline=0.003)

# ── 꼬마 우산 (umbrella): 쓸모없음. 실내라 비가 안 옴. 원점은 손잡이 끝, 위가 +Z
r = root('umbrella', i); i += 1
tube('umb_hook', [(0.0, 0, 0.06), (0.0, 0, 0.02), (0.02, 0, -0.005), (0.045, 0, 0.0), (0.05, 0, 0.025)], 0.009, r, 'grip', outline=0.003)
prim('cyl', 'umb_shaft', r, 'steel', loc=(0, 0, 0.2), scale=(0.008, 0.008, 0.15), subsurf=0, outline=0.0025)
canopy = bpy.data.objects.new('umb_canopy', None); scene.collection.objects.link(canopy); canopy.parent = r; canopy.location = (0, 0, 0.34)
prim('cone', 'umb_cloth', canopy, 'canopy', loc=(0, 0, 0.0), scale=(0.2, 0.2, 0.045), subsurf=1, outline=0.004, verts=8, r2=0.02)
prim('sphere', 'umb_tip', canopy, 'white', loc=(0, 0, 0.055), scale=(0.014, 0.014, 0.014), subsurf=1, outline=0.002)
for k in range(8):
    a = k * math.pi / 4 + math.pi / 8
    prim('sphere', 'umb_dot', canopy, 'white', loc=(math.cos(a) * 0.1, math.sin(a) * 0.1, 0.004), rot=(0, -0.42, a), scale=(0.02, 0.02, 0.008), subsurf=1, outline=0)

# ── 파티 피리 (horn): 쓸모없음. 불면 종이가 쭉 펴짐. 원점은 입에 무는 쪽, 앞이 +Z
r = root('horn', i); i += 1
prim('cyl', 'horn_mouth', r, 'white', loc=(0, 0, 0.03), scale=(0.016, 0.016, 0.03), subsurf=0, outline=0.003, bevel=0.005)
prim('cyl', 'horn_band', r, 'gold', loc=(0, 0, 0.065), scale=(0.022, 0.022, 0.008), subsurf=0, outline=0.003, bevel=0.004)
curl = bpy.data.objects.new('horn_curl', None); scene.collection.objects.link(curl); curl.parent = r; curl.location = (0, 0, 0.07)
pts = []
for t in range(0, 30):
    u = t / 29
    rr = 0.05 * (1 - u) + 0.008
    a = u * math.pi * 3.2
    pts.append((0, -math.sin(a) * rr + 0.0, 0.01 + (1 - math.cos(a)) * rr * 0.6 + u * 0.05))
tube('horn_paper', pts, 0.016, curl, 'paper', outline=0.003, taper=0.4)


# ── 구슬공기총 (gun): 장난감 같은 빨간 몸통 + 하늘색 총열 + 위에 구슬 통. 원점은 손잡이 아래, 앞이 -Y
r = root('gun', i); i += 1
prim('cube', 'gun_grip', r, 'grip', loc=(0, 0.015, 0.06), rot=(-0.25, 0, 0), scale=(0.022, 0.03, 0.065), subsurf=1, outline=0.004, bevel=0.012)
prim('cube', 'gun_body', r, 'toyred', loc=(0, -0.04, 0.15), scale=(0.03, 0.1, 0.04), subsurf=1, outline=0.005, bevel=0.016)
prim('cyl', 'gun_barrel', r, 'blue', loc=(0, -0.2, 0.16), rot=(math.pi / 2, 0, 0), scale=(0.02, 0.02, 0.08), subsurf=0, outline=0.004, bevel=0.008)
prim('torus', 'gun_muzzle', r, 'yellow', loc=(0, -0.28, 0.16), rot=(math.pi / 2, 0, 0), R=0.022, r=0.009, ms=24, ns=8, subsurf=0, outline=0.003)
prim('torus', 'gun_guard', r, 'grip', loc=(0, -0.025, 0.095), rot=(0, math.pi / 2, 0), R=0.026, r=0.006, ms=20, ns=6, subsurf=0, outline=0.003)
prim('cube', 'gun_trigger', r, 'yellow', loc=(0, -0.02, 0.1), rot=(0.3, 0, 0), scale=(0.007, 0.006, 0.015), subsurf=0, outline=0.002, bevel=0.003)
prim('cyl', 'gun_neck', r, 'toyred', loc=(0, 0.0, 0.2), scale=(0.016, 0.016, 0.02), subsurf=0, outline=0.003, bevel=0.005)
prim('sphere', 'gun_hopper', r, 'capglass', loc=(0, 0.0, 0.25), scale=(0.045, 0.045, 0.04), subsurf=1, outline=0.004)
for k, (x, y, z, key) in enumerate([(0.015, 0.01, 0.24, 'yellow'), (-0.016, -0.008, 0.245, 'mint'), (0.0, 0.014, 0.265, 'pink'), (0.005, -0.015, 0.232, 'blue')]):
    prim('sphere', 'gun_pellet', r, key, loc=(x, y, z), scale=(0.012, 0.012, 0.012), subsurf=0, outline=0.002, seg=12, rings=8)
prim('cube', 'gun_sight', r, 'yellow', loc=(0, -0.13, 0.195), scale=(0.006, 0.012, 0.008), subsurf=0, outline=0.002, bevel=0.003)

# ── 레이저 총 (laser): 하얀 우주 장난감 총 + 보라 띠 + 앞쪽 분홍 수정 발사구 + 옆 충전 칸. 원점은 손잡이 아래, 앞이 -Y
r = root('laser', i); i += 1
prim('cube', 'laser_grip', r, 'grip', loc=(0, 0.015, 0.06), rot=(-0.25, 0, 0), scale=(0.022, 0.03, 0.065), subsurf=1, outline=0.004, bevel=0.012)
prim('sphere', 'laser_body', r, 'white', loc=(0, -0.05, 0.155), scale=(0.042, 0.13, 0.05), subsurf=1, outline=0.005)
prim('torus', 'laser_band', r, 'lilac', loc=(0, -0.03, 0.155), rot=(math.pi / 2, 0, 0), R=0.044, r=0.01, ms=28, ns=8, subsurf=0, outline=0.003)
prim('torus', 'laser_band', r, 'lilac', loc=(0, -0.1, 0.155), rot=(math.pi / 2, 0, 0), R=0.038, r=0.009, ms=28, ns=8, subsurf=0, outline=0.003)
prim('cone', 'laser_nose', r, 'lilac', loc=(0, -0.2, 0.155), rot=(math.pi / 2, 0, 0), scale=(0.03, 0.03, 0.035), r2=0.4, subsurf=0, outline=0.004, bevel=0.004)
prim('ico', 'laser_gem', r, 'laserglow', loc=(0, -0.245, 0.155), scale=(0.02, 0.026, 0.02), sub=1, subsurf=0, outline=0.003)
for k in range(3):
    prim('cube', 'laser_cell', r, 'laserglow', loc=(0.042, -0.04 - k * 0.03, 0.17), scale=(0.006, 0.011, 0.012), subsurf=0, outline=0.002, bevel=0.003)
prim('sphere', 'laser_fin', r, 'lilac', loc=(0, 0.04, 0.205), rot=(0.5, 0, 0), scale=(0.008, 0.03, 0.03), subsurf=1, outline=0.003)
prim('torus', 'laser_guard', r, 'grip', loc=(0, -0.025, 0.095), rot=(0, math.pi / 2, 0), R=0.026, r=0.006, ms=20, ns=6, subsurf=0, outline=0.003)
mz = bpy.data.objects.new('laser_muzzle', None); scene.collection.objects.link(mz); mz.parent = r; mz.location = (0, -0.27, 0.155)

# ── 미니 자동차 (car): 쓸모없지만 재미. 뒤로 당겼다 놓으면 쌩. 원점은 바닥 가운데, 앞이 -Y
r = root('car', i); i += 1
prim('cube', 'car_body', r, 'carred', loc=(0, 0, 0.05), scale=(0.055, 0.1, 0.03), subsurf=1, outline=0.004, bevel=0.018)
prim('cube', 'car_cabin', r, 'carred', loc=(0, 0.012, 0.09), scale=(0.045, 0.05, 0.026), subsurf=1, outline=0.004, bevel=0.016)
for s_ in (1, -1):
    prim('cube', 'car_window', r, 'capglass', loc=(0.046 * s_, 0.012, 0.092), scale=(0.002, 0.036, 0.015), subsurf=0, outline=0, bevel=0.004)
    prim('sphere', 'car_light', r, 'yellow', loc=(0.032 * s_, -0.1, 0.055), scale=(0.012, 0.006, 0.012), subsurf=1, outline=0.002)
prim('cube', 'car_window', r, 'capglass', loc=(0, -0.038, 0.092), rot=(0.5, 0, 0), scale=(0.038, 0.002, 0.018), subsurf=0, outline=0, bevel=0.004)
for (x, y) in ((0.055, -0.06), (-0.055, -0.06), (0.055, 0.065), (-0.055, 0.065)):
    w = bpy.data.objects.new('car_wheel', None); scene.collection.objects.link(w); w.parent = r; w.location = (x, y, 0.026)
    prim('cyl', 'car_tire', w, 'tire', rot=(0, math.pi / 2, 0), scale=(0.026, 0.026, 0.012), subsurf=0, outline=0.003, bevel=0.006, verts=20)
    prim('cyl', 'car_hub', w, 'white', loc=(0.009 if x > 0 else -0.009, 0, 0), rot=(0, math.pi / 2, 0), scale=(0.011, 0.011, 0.005), subsurf=0, outline=0.0)

# ── 고무 트럼펫 (trumpet): 쓸모없지만 재미. 고무 공을 누르면 빠앙! 원점은 고무 공 쪽 끝, 앞이 +Z
r = root('trumpet', i); i += 1
bulb = bpy.data.objects.new('trumpet_bulb', None); scene.collection.objects.link(bulb); bulb.parent = r; bulb.location = (0, 0, 0.055)
prim('sphere', 'trumpet_rubber', bulb, 'rubber', scale=(0.05, 0.05, 0.055), subsurf=1, outline=0.004)
prim('cyl', 'trumpet_collar', r, 'brass', loc=(0, 0, 0.11), scale=(0.016, 0.016, 0.012), subsurf=0, outline=0.003, bevel=0.004)
tube('trumpet_pipe', [(0, 0, 0.115), (0, 0, 0.16), (0, 0.03, 0.2), (0, 0.0, 0.24), (0, -0.03, 0.27), (0, 0, 0.3)], 0.011, r, 'brass', outline=0.003)
prim('cone', 'trumpet_bell', r, 'brass', loc=(0, 0, 0.335), rot=(math.pi, 0, 0), scale=(0.06, 0.06, 0.04), r2=0.18, subsurf=0, outline=0.004, verts=28)

# ── 호미 (homi): 한국 농기구. 상자를 찍으면 금이 감. 원점은 손잡이 끝, 위가 +Z, 날은 -Y 쪽으로 꺾임
r = root('homi', i); i += 1
prim('cyl', 'homi_handle', r, 'wood', loc=(0, 0, 0.09), scale=(0.022, 0.022, 0.09), subsurf=0, outline=0.004, bevel=0.01)
prim('cyl', 'homi_ferrule', r, 'iron', loc=(0, 0, 0.19), scale=(0.02, 0.02, 0.014), subsurf=0, outline=0.003, bevel=0.005)
tube('homi_neck', [(0, 0, 0.2), (0, 0, 0.26), (0, -0.03, 0.3), (0, -0.08, 0.31)], 0.008, r, 'iron', outline=0.003)
prim('cone', 'homi_blade', r, 'iron', loc=(0, -0.125, 0.27), rot=(-1.15, 0, math.pi / 2), scale=(0.085, 0.06, 0.008), r2=0.0, verts=3, subsurf=0, outline=0.003)

# ── 깜짝 스프링 뱀 (snake): 꽝 상자에서 튀어나옴. snake_spring(빈 객체)을 위아래로 늘이고, snake_top을 그 끝에 둠
r = root('snake', i); i += 1
spr = bpy.data.objects.new('snake_spring', None); scene.collection.objects.link(spr); spr.parent = r
H, R0, TURNS = 0.5, 0.075, 6
seg_n = TURNS * 2
for k in range(seg_n):
    pts = []
    for t in range(9):
        u = (k + t / 8) / seg_n
        a = u * TURNS * math.pi * 2
        pts.append((math.cos(a) * R0, math.sin(a) * R0, u * H))
    tube('snake_coil', pts, 0.022, spr, 'green' if k % 2 == 0 else 'yellow', outline=0.004)
top = bpy.data.objects.new('snake_top', None); scene.collection.objects.link(top); top.parent = r; top.location = (0, 0, H)
prim('sphere', 'snake_neck', top, 'green', loc=(0, 0, 0.03), scale=(0.08, 0.08, 0.06), subsurf=1, outline=0.005)
prim('sphere', 'snake_headball', top, 'green', loc=(0, -0.03, 0.12), scale=(0.11, 0.13, 0.09), subsurf=1, outline=0.006)
for sx in (1, -1):
    prim('sphere', 'snake_eyewhite', top, 'white', loc=(0.055 * sx, -0.06, 0.2), scale=(0.045, 0.04, 0.05), subsurf=1, outline=0.004)
    prim('sphere', 'snake_pupil', top, 'eye', loc=(0.055 * sx, -0.097, 0.205), scale=(0.02, 0.008, 0.026), subsurf=0, seg=12, rings=8)
    prim('sphere', 'snake_nostril', top, 'eye', loc=(0.028 * sx, -0.158, 0.13), scale=(0.008, 0.005, 0.006), subsurf=0, seg=10, rings=6)
    prim('sphere', 'snake_spot', top, 'yellow', loc=(0.075 * sx, -0.02, 0.19), scale=(0.022, 0.022, 0.014), subsurf=0, outline=0, seg=12, rings=8)
prim('sphere', 'snake_mouth', top, 'red', loc=(0, -0.14, 0.085), scale=(0.06, 0.03, 0.02), subsurf=1, outline=0.003)
tube('snake_tongue', [(0, -0.16, 0.08), (0, -0.21, 0.07), (0, -0.25, 0.075)], 0.008, top, 'pink', outline=0.002)
for sx in (1, -1):
    tube('snake_tongue', [(0, -0.25, 0.075), (0.02 * sx, -0.28, 0.085)], 0.006, top, 'pink', outline=0.002)


# ── 스포츠 공들: 반지름 0.25, 원점은 공 가운데 (비치볼과 같게). 속에 스페셜 가챠가 숨어 있음
def seam_ring(name, parent, key, R, rot, r=0.007):
    return prim('torus', name, parent, key, rot=rot, R=R, r=r, ms=48, ns=6, subsurf=0, outline=0)
RB = 0.25
# 야구공: 하얀 공 + 빨간 실밥 두 줄
r = root('sb_baseball', i); i += 1
prim('sphere', 'sb_body', r, 'white', scale=(RB, RB, RB), subsurf=1, outline=0.006, seg=32, rings=16)
for off in (1, -1):
    pts = []
    for k in range(41):
        t = k / 40 * math.tau
        x = math.cos(t) * 0.75 + 0.25 * math.cos(3 * t); y = math.sin(t) * 0.75 - 0.25 * math.sin(3 * t); z = 0.62 * math.sin(2 * t)
        L = math.sqrt(x * x + y * y + z * z); pts.append((x / L * RB * 1.012 * off, y / L * RB * 1.012, z / L * RB * 1.012))
    tube('sb_stitch', pts, 0.0065, r, 'stitch', outline=0)
    break
# 배구공: 노랑·파랑·하양 판이 휘어 돌아감
r = root('sb_volley', i); i += 1
bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=20, radius=RB)
vb = bpy.context.active_object; vb.name = 'sb_body'
for key in ('yellow', 'blue', 'white'): vb.data.materials.append(M(key))
for p in vb.data.polygons:
    c = p.center; ax = max(range(3), key=lambda j: abs(c[j]))
    other = [c[j] for j in range(3) if j != ax]
    band = int((math.atan2(other[0], other[1]) / math.pi + 1) * 1.5) % 3
    p.material_index = (ax + band) % 3; p.use_smooth = True
vb.data.materials.append(OUTLINE)
sv = vb.modifiers.new('Subsurf', 'SUBSURF'); sv.levels = 1
so = vb.modifiers.new('Outline', 'SOLIDIFY'); so.thickness = 0.006; so.offset = 1; so.use_flip_normals = True; so.material_offset = 3; so.use_rim = False
vb.parent = r
# 농구공: 주황 + 검은 줄 4개
r = root('sb_basket', i); i += 1
prim('sphere', 'sb_body', r, 'bball', scale=(RB, RB, RB), subsurf=1, outline=0.006, seg=32, rings=16)
seam_ring('sb_line', r, 'seam', RB * 1.01, (0, 0, 0))
seam_ring('sb_line', r, 'seam', RB * 1.01, (math.pi / 2, 0, 0))
for s_ in (1, -1):
    prim('torus', 'sb_line', r, 'seam', loc=(s_ * RB * 0.55, 0, 0), rot=(0, math.pi / 2, 0), R=RB * 0.84, r=0.007, ms=48, ns=6, subsurf=0, outline=0)
# 축구공: 하양 + 검은 오각 무늬 12개 (정이십면체 꼭짓점 방향)
r = root('sb_soccer', i); i += 1
prim('sphere', 'sb_body', r, 'white', scale=(RB, RB, RB), subsurf=1, outline=0.006, seg=32, rings=16)
phi = (1 + 5 ** 0.5) / 2
for v in [(0, 1, phi), (0, -1, phi), (0, 1, -phi), (0, -1, -phi), (1, phi, 0), (-1, phi, 0), (1, -phi, 0), (-1, -phi, 0), (phi, 0, 1), (-phi, 0, 1), (phi, 0, -1), (-phi, 0, -1)]:
    L = math.sqrt(sum(a * a for a in v)); d = [a / L for a in v]
    o = prim('cyl', 'sb_patch', r, 'seam', loc=tuple(a * RB * 0.968 for a in d), scale=(0.072, 0.072, 0.012), subsurf=0, outline=0, verts=5)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(d))
# 미식축구공: 갈색 럭비공 + 하얀 끈 + 양끝 줄
r = root('sb_football', i); i += 1
prim('sphere', 'sb_body', r, 'leather', scale=(RB * 0.72, RB * 0.72, RB * 1.12), subsurf=1, outline=0.006, seg=32, rings=16)
for k in range(5):
    prim('cube', 'sb_lace', r, 'white', loc=(0, -RB * 0.715, -0.06 + k * 0.03), scale=(0.028, 0.006, 0.006), subsurf=0, outline=0)
prim('cube', 'sb_lace', r, 'white', loc=(0, -RB * 0.72, 0), scale=(0.005, 0.005, 0.085), subsurf=0, outline=0)
for s_ in (1, -1):
    prim('torus', 'sb_stripe', r, 'white', loc=(0, 0, s_ * 0.17), R=RB * 0.52, r=0.01, ms=40, ns=6, subsurf=0, outline=0)

# ── 스페셜 도구들
# 홈런 방망이 (bat): 원점은 손잡이 끝, 위가 +Z
r = root('bat', i); i += 1
prim('sphere', 'bat_knob', r, 'wood', loc=(0, 0, 0.01), scale=(0.03, 0.03, 0.014), subsurf=1, outline=0.004)
prim('cyl', 'bat_grip', r, 'grip', loc=(0, 0, 0.07), scale=(0.02, 0.02, 0.06), subsurf=0, outline=0.004, bevel=0.006)
prim('cone', 'bat_barrel', r, 'wood', loc=(0, 0, 0.27), scale=(0.022, 0.022, 0.14), r2=2.3, subsurf=0, outline=0.004, verts=24)
prim('sphere', 'bat_end', r, 'wood', loc=(0, 0, 0.41), scale=(0.05, 0.05, 0.02), subsurf=1, outline=0.004)
prim('torus', 'bat_band', r, 'red', loc=(0, 0, 0.33), R=0.044, r=0.006, ms=28, ns=6, subsurf=0, outline=0)
# 풍선 다발 (balloons): 원점은 손으로 쥐는 끈 끝, 위가 +Z
r = root('balloons', i); i += 1
for k, (key, x, y, z) in enumerate((('pink', 0, 0, 0.62), ('blue', 0.1, 0.03, 0.55), ('yellow', -0.09, -0.02, 0.53), ('mint', 0.02, 0.09, 0.5))):
    prim('sphere', 'balloon', r, key, loc=(x, y, z), scale=(0.075, 0.075, 0.09), subsurf=1, outline=0.004)
    prim('cone', 'balloon_knot', r, key, loc=(x, y, z - 0.095), scale=(0.012, 0.012, 0.012), subsurf=0, outline=0.002, verts=10)
    tube('balloon_string', [(0, 0, 0.0), (x * 0.3, y * 0.3, 0.2), (x * 0.8, y * 0.8, 0.36), (x, y, z - 0.105)], 0.0025, r, 'white', outline=0)
# 블랙홀 골대 (hoop): 바닥에 세움. 원점은 바닥 가운데, 앞이 -Y
r = root('hoop', i); i += 1
prim('cyl', 'hoop_base', r, 'grip', loc=(0, 0.04, 0.015), scale=(0.09, 0.09, 0.015), subsurf=0, outline=0.004, bevel=0.008)
prim('cyl', 'hoop_pole', r, 'steel', loc=(0, 0.04, 0.3), scale=(0.014, 0.014, 0.3), subsurf=0, outline=0.004)
prim('cube', 'hoop_board', r, 'white', loc=(0, 0.02, 0.62), scale=(0.16, 0.012, 0.11), subsurf=0, outline=0.004, bevel=0.01)
prim('cube', 'hoop_square', r, 'red', loc=(0, 0.006, 0.6), scale=(0.06, 0.003, 0.045), subsurf=0, outline=0, bevel=0.004)
prim('torus', 'hoop_ring', r, 'orange', loc=(0, -0.1, 0.55), R=0.1, r=0.009, ms=36, ns=8, subsurf=0, outline=0.003)
prim('cone', 'hoop_net', r, 'net', loc=(0, -0.1, 0.49), rot=(math.pi, 0, 0), scale=(0.1, 0.1, 0.06), r2=0.65, subsurf=0, outline=0.002, verts=16)
hole = bpy.data.objects.new('hoop_hole', None); scene.collection.objects.link(hole); hole.parent = r; hole.location = (0, -0.1, 0.551)
prim('cyl', 'hoop_vortex', hole, 'hole', scale=(0.092, 0.092, 0.004), subsurf=0, outline=0, verts=32)
prim('torus', 'hoop_glow', hole, 'holeglow', loc=(0, 0, 0.004), R=0.06, r=0.008, ms=28, ns=6, subsurf=0, outline=0)
# 황금 축구화 (boots): 양발에 신음. 원점은 바닥 가운데, 앞이 -Y
r = root('boots', i); i += 1
for s_, nm in ((1, 'L'), (-1, 'R')):
    f = bpy.data.objects.new(f'boot_{nm}', None); scene.collection.objects.link(f); f.parent = r; f.location = (0.085 * s_, 0, 0)
    prim('sphere', 'boot_shoe', f, 'gold', loc=(0, -0.025, 0.035), scale=(0.06, 0.095, 0.04), subsurf=1, outline=0.004)
    prim('cyl', 'boot_cuff', f, 'gold', loc=(0, 0.02, 0.07), scale=(0.05, 0.05, 0.02), subsurf=0, outline=0.004, bevel=0.008)
    prim('cube', 'boot_sole', f, 'grip', loc=(0, -0.025, 0.006), scale=(0.058, 0.092, 0.006), subsurf=0, outline=0.003, bevel=0.005)
    for k in range(3):
        prim('cube', 'boot_lace', f, 'white', loc=(0, -0.065 + k * 0.022, 0.07), scale=(0.025, 0.004, 0.004), subsurf=0, outline=0)
    prim('cone', 'boot_flame', f, 'orange', loc=(0, 0.08, 0.04), rot=(-math.pi / 2, 0, 0), scale=(0.025, 0.025, 0.04), subsurf=0, outline=0.002, verts=10)
# 돌진 헬멧 (helmet): 머리에 씀. 원점은 헬멧 아래 가운데, 앞이 -Y
r = root('helmet', i); i += 1
bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1)
hm = bpy.context.active_object; hm.name = 'helmet_shell'
bm_ = bmesh.new(); bm_.from_mesh(hm.data)
bmesh.ops.delete(bm_, geom=[v for v in bm_.verts if v.co.z < -0.05], context='VERTS'); bm_.to_mesh(hm.data); bm_.free()
hm.scale = (0.25, 0.27, 0.24); finish(hm, 'helm', r, subsurf=1, outline=0.006)
sol2 = hm.modifiers.new('Thick', 'SOLIDIFY'); sol2.thickness = 0.02; sol2.offset = -1
hm.modifiers.move(len(hm.modifiers) - 1, 0)
prim('cube', 'helmet_stripe', r, 'white', loc=(0, 0, 0.235), scale=(0.03, 0.25, 0.01), subsurf=0, outline=0)
for z in (0.0, 0.05):
    tube('helmet_guard', [(-0.18, -0.16, z), (-0.1, -0.26, z), (0.1, -0.26, z), (0.18, -0.16, z)], 0.009, r, 'steel', outline=0.003)
tube('helmet_guard', [(0, -0.265, -0.01), (0, -0.265, 0.06)], 0.009, r, 'steel', outline=0.003)


# 무한 배터리 (battery): 원점은 가운데, 위가 +Z. 보라 몸통, 빛나는 띠, 금빛 단자, 앞에 무한(∞) 무늬
r = root('battery', i); i += 1
prim('cyl', 'batt_body', r, 'battbody', loc=(0, 0, 0), scale=(0.055, 0.055, 0.1), subsurf=0, outline=0.004, bevel=0.01, verts=28)
prim('cyl', 'batt_band', r, 'battglow', loc=(0, 0, 0.0), scale=(0.057, 0.057, 0.03), subsurf=0, outline=0, verts=28)
prim('cyl', 'batt_cap', r, 'gold', loc=(0, 0, 0.11), scale=(0.045, 0.045, 0.012), subsurf=0, outline=0.003, bevel=0.004)
prim('cyl', 'batt_tip', r, 'gold', loc=(0, 0, 0.13), scale=(0.018, 0.018, 0.012), subsurf=0, outline=0.003, bevel=0.004)
prim('cyl', 'batt_base', r, 'gold', loc=(0, 0, -0.105), scale=(0.05, 0.05, 0.008), subsurf=0, outline=0.003, bevel=0.003)
for sx in (-1, 1):
    prim('torus', 'batt_inf', r, 'white', loc=(sx * 0.022, -0.058, 0.055), rot=(math.pi / 2, 0, 0), R=0.02, r=0.0055, ms=24, ns=6, subsurf=0, outline=0.002)

# ── 미리보기 렌더 설정
world = bpy.data.worlds.new('Paper'); scene.world = world; world.use_nodes = True
wn = world.node_tree.nodes; wl = world.node_tree.links
bg = wn['Background']; bg.inputs['Color'].default_value = (*srgb_to_lin((0.957, 0.914, 0.839)), 1)
lp = wn.new('ShaderNodeLightPath'); dark = wn.new('ShaderNodeBackground'); dark.inputs['Strength'].default_value = 0
mix = wn.new('ShaderNodeMixShader')
wl.new(lp.outputs['Is Camera Ray'], mix.inputs[0]); wl.new(dark.outputs[0], mix.inputs[1]); wl.new(bg.outputs[0], mix.inputs[2])
wl.new(mix.outputs[0], wn['World Output'].inputs['Surface'])
scene.render.engine = 'BLENDER_EEVEE'; scene.view_settings.view_transform = 'Standard'
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); sun.data.energy = 3.0; sun.data.use_shadow = False
sun.rotation_euler = (math.radians(50), 0, math.radians(-35)); scene.collection.objects.link(sun)
cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera')); scene.collection.objects.link(cam); scene.camera = cam
cam.data.type = 'ORTHO'; cam.data.ortho_scale = 7.8
cam.location = (3.1, -9, 5.2); cam.rotation_euler = (math.radians(62), 0, 0)
scene.render.resolution_x = 1600; scene.render.resolution_y = 1100
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'props.blend'))
print('saved', [o.name for o in ROOTS])
