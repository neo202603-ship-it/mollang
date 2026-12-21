"""깊은 바다 공간의 해파리 소품 모델.
실행: blender -b -P build_jelly.py -- <출력폴더>
원점은 갓 중심, 갓 지름 약 0.6. 게임에서 갓 오므림과 촉수 물결은 코드(셰이더)로 움직입니다."""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material, outline_material, srgb_to_lin

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))
COL = {
    'bell': (0.66, 0.85, 1.0), 'inner': (1.0, 0.72, 0.86), 'arm': (0.98, 0.78, 0.92),
    'tentacle': (0.78, 0.9, 1.0), 'spot': (1.0, 1.0, 1.0), 'eye': (0.18, 0.13, 0.15), 'blush': (1.0, 0.6, 0.7),
}
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
OUTLINE = outline_material((0.16, 0.22, 0.32))

def mat(name, key, **kw):
    m = toon_material(f'Jelly_{name}', COL[key], **kw)
    return m

def obj_from_bm(name, bm, parent=None):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    if parent: o.parent = parent
    return o

def finish(o, m, subsurf=2, outline=0.006):
    o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    if subsurf:
        s = o.modifiers.new('Subsurf', 'SUBSURF'); s.levels = subsurf; s.render_levels = subsurf
    if outline:
        o.data.materials.append(OUTLINE)
        sol = o.modifiers.new('Outline', 'SOLIDIFY')
        sol.thickness = outline; sol.offset = 1; sol.use_flip_normals = True; sol.material_offset = 1; sol.use_rim = False
    return o

root = bpy.data.objects.new('Jellyfish', None); scene.collection.objects.link(root)

# ── 갓: 회전체 + 물결(스캘럽) 테두리, 아래쪽은 오목하게
SEG = 64
profile = [(0.0, 0.3), (0.09, 0.292), (0.17, 0.262), (0.235, 0.205), (0.28, 0.13), (0.305, 0.05), (0.312, -0.01),
           (0.3, -0.035), (0.26, -0.03), (0.2, 0.005), (0.12, 0.03), (0.0, 0.04)]
bm = bmesh.new()
rings = []
for i, (r, z) in enumerate(profile):
    ring = []
    for k in range(SEG):
        th = 2 * math.pi * k / SEG
        w = max(0.0, 1 - max(z + 0.04, 0) / 0.14) if r > 0.2 else 0  # 테두리 근처만 물결
        rr = r * (1 + 0.075 * w * math.cos(8 * th))
        ring.append(bm.verts.new((rr * math.cos(th), rr * math.sin(th), z - 0.012 * w * (1 + math.cos(8 * th)))))
    rings.append(ring)
for i in range(len(rings) - 1):
    for k in range(SEG):
        a, b = rings[i][k], rings[i][(k + 1) % SEG]
        c, d = rings[i + 1][(k + 1) % SEG], rings[i + 1][k]
        bm.faces.new((a, d, c, b))
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
bell = finish(obj_from_bm('bell', bm, root), mat('bell', 'bell', fuzz=0.6, grain=0.2))

# 속살 (갓 안의 분홍 네잎 모양)
bm = bmesh.new()
bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=1)
for v in bm.verts:
    th = math.atan2(v.co.y, v.co.x)
    k = 0.13 * (1 + 0.25 * math.cos(4 * th))
    v.co = Vector((v.co.x * k, v.co.y * k, v.co.z * 0.06 + 0.12))
inner = finish(obj_from_bm('inner', bm, root), mat('inner', 'inner', fuzz=0.3), subsurf=1, outline=0)

# 점무늬
for i in range(6):
    th = 2 * math.pi * i / 6 + 0.3
    pr = 0.15 + 0.05 * (i % 2)
    z = next(z0 + (z1 - z0) * (pr - r0) / (r1 - r0) for (r0, z0), (r1, z1) in zip(profile, profile[1:]) if r0 <= pr <= r1) + 0.003
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1)
    n = Vector((math.cos(th) * pr, math.sin(th) * pr, z)).normalized()
    q = Vector((0, 0, 1)).rotation_difference(n)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector((math.cos(th) * pr, math.sin(th) * pr, z))) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((0.03, 0.03, 0.008, 1)), verts=bm.verts)
    finish(obj_from_bm(f'spot_{i}', bm, root), mat('spot', 'spot', flat=True), subsurf=1, outline=0)

# 작은 눈과 볼 (몰랑이와 어울리게, 앞쪽 -Y)
def on_bell(name, x, z, radii, key, push=0.0):
    r_at = 0.0
    for (r0, z0), (r1, z1) in zip(profile, profile[1:]):
        if z1 <= z <= z0:
            r_at = r0 + (r1 - r0) * (z0 - z) / (z0 - z1); break
    y = -math.sqrt(max(r_at ** 2 - x ** 2, 0))
    n = Vector((x, y, (z - 0.0) * 0.6)).normalized()
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=8, radius=1)
    q = Vector((0, -1, 0)).rotation_difference(n)
    bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector((x, y, z)) + n * push) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((*radii, 1)), verts=bm.verts)
    return finish(obj_from_bm(name, bm, root), mat(key, key, flat=True), subsurf=1, outline=0)
for side, nm in ((1, 'L'), (-1, 'R')):
    on_bell(f'eye_{nm}', 0.075 * side, 0.12, (0.018, 0.006, 0.024), 'eye')
    on_bell(f'eye_hi_{nm}', 0.075 * side - 0.006 * side, 0.13, (0.006, 0.003, 0.006), 'spot', push=0.004)
    on_bell(f'blush_{nm}', 0.13 * side, 0.085, (0.024, 0.004, 0.012), 'blush', push=0.001)
bpy.data.objects['eye_hi_L'].data.materials[0] = bpy.data.materials['Jelly_spot']

# ── 촉수와 입팔: 커브에 굵기를 주고 메시로 변환
def tube(name, pts, radius, taper=True, parent=root):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = radius; cu.bevel_resolution = 3; cu.use_fill_caps = True
    sp = cu.splines.new('NURBS'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*p, 1)
        sp.points[i].radius = (1 - 0.75 * i / (len(pts) - 1)) if taper else 1
    sp.use_endpoint_u = True; sp.order_u = 4; sp.resolution_u = 6
    o = bpy.data.objects.new(name, cu); scene.collection.objects.link(o); o.parent = parent
    return o

tents = []
for i in range(12):
    th = 2 * math.pi * i / 12 + 0.13
    r0 = 0.27
    L = 0.55 + 0.15 * ((i * 7) % 3) / 2
    pts = []
    for j in range(8):
        t = j / 7
        sway = 0.04 * math.sin(t * 5 + i)
        rr = r0 * (1 - 0.25 * t) + sway
        pts.append((rr * math.cos(th + 0.15 * t), rr * math.sin(th + 0.15 * t), -0.02 - L * t))
    tents.append(tube(f't{i}', pts, 0.0085))
arms = []
for i in range(4):
    th = 2 * math.pi * i / 4 + math.pi / 4
    pts = []
    for j in range(9):
        t = j / 8
        rr = 0.03 + 0.07 * t
        a = th + math.sin(t * 7) * 0.5
        pts.append((rr * math.cos(a), rr * math.sin(a), 0.03 - 0.42 * t))
    arms.append(tube(f'a{i}', pts, 0.024))

def join_convert(objs, name, m, outline):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name; o.data.name = name
    o.data.materials.clear()
    return finish(o, m, subsurf=0, outline=outline)
join_convert(tents, 'tentacles', mat('tentacle', 'tentacle', fuzz=0.4, grain=0), outline=0.004)
join_convert(arms, 'oral_arms', mat('arm', 'arm', fuzz=0.5, grain=0.3), outline=0.005)

# ── 렌더 설정 (깊은 바다 색)
world = bpy.data.worlds.new('Sea'); scene.world = world; world.use_nodes = True
wn = world.node_tree.nodes; wl = world.node_tree.links
bg = wn['Background']; bg.inputs['Color'].default_value = (*srgb_to_lin((0.055, 0.227, 0.3)), 1)
lp = wn.new('ShaderNodeLightPath'); dark = wn.new('ShaderNodeBackground'); dark.inputs['Strength'].default_value = 0
mix = wn.new('ShaderNodeMixShader')
wl.new(lp.outputs['Is Camera Ray'], mix.inputs[0]); wl.new(dark.outputs[0], mix.inputs[1]); wl.new(bg.outputs[0], mix.inputs[2])
wl.new(mix.outputs[0], wn['World Output'].inputs['Surface'])
scene.render.engine = 'BLENDER_EEVEE'
scene.view_settings.view_transform = 'Standard'
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN')); sun.data.energy = 3.0; sun.data.use_shadow = False
sun.rotation_euler = (math.radians(50), 0, math.radians(-35)); scene.collection.objects.link(sun)
cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera')); cam.data.lens = 85
scene.collection.objects.link(cam); scene.camera = cam
tgt = bpy.data.objects.new('CameraTarget', None); scene.collection.objects.link(tgt); tgt.location = (0, 0, -0.15)
tc = cam.constraints.new('TRACK_TO'); tc.target = tgt
scene.render.resolution_x = 700; scene.render.resolution_y = 900
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'jellyfish.blend'))
print('saved')
