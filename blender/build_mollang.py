"""몰랑이(말랑한 인형 키링) Blender 모델 생성 스크립트.

실행: blender -b -P build_mollang.py -- <출력폴더>
(Blender 5.x. 단위는 Blender 기준 1 = 1m지만 인형 전체 높이를 약 1.45로 잡았습니다.
 게임에서 쓸 때 원하는 크기로 스케일하세요.)
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix, Euler

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))

PAL = {
    'line': (0.227, 0.165, 0.180), 'skin': (1.0, 0.89, 0.81), 'blush': (1.0, 0.62, 0.62),
    'hair': (0.478, 0.322, 0.251), 'eye': (0.18, 0.133, 0.149), 'mouth': (0.71, 0.33, 0.36),
    'top': (0.66, 0.784, 0.902), 'collar': (1.0, 0.98, 0.94), 'bottom': (0.953, 0.93, 0.886),
    'stitch': (0.85, 0.66, 0.56), 'loop': (0.94, 0.55, 0.55), 'metal': (0.78, 0.8, 0.84),
    'white': (1, 1, 1),
}

def srgb_to_lin(c):
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

# ───────────────────────── 재질
SHADE_TINT = ((0.74, 0.62, 0.68), (0.92, 0.86, 0.88), (1.0, 1.0, 1.0))  # 선형값  # 그림자에 분홍빛

def toon_material(name, color, fuzz=1.0, grain=1.0, levels=None, flat=False):
    """EEVEE 툰 재질 + 펠트 결 + 솜털 가장자리. glTF 내보내기용 Principled BSDF도 함께 둠."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new
    lin = (*srgb_to_lin(color), 1.0)
    out = N('ShaderNodeOutputMaterial'); out.location = (900, 0); out.target = 'EEVEE'
    pbr = N('ShaderNodeBsdfPrincipled'); pbr.name = 'GLTF_PBR'; pbr.location = (600, -400)
    pbr.inputs['Base Color'].default_value = lin
    pbr.inputs['Roughness'].default_value = 1.0
    out_all = N('ShaderNodeOutputMaterial'); out_all.location = (900, -400); out_all.target = 'CYCLES'
    L(pbr.outputs[0], out_all.inputs['Surface'])
    base = N('ShaderNodeRGB'); base.location = (-600, 200); base.outputs[0].default_value = lin
    if flat:
        em = N('ShaderNodeEmission'); em.location = (600, 0)
        L(base.outputs[0], em.inputs['Color'])
        L(em.outputs[0], out.inputs['Surface'])
        m['toon_flat'] = True
        return m
    dif = N('ShaderNodeBsdfDiffuse'); dif.location = (-600, -100)
    s2r = N('ShaderNodeShaderToRGB'); s2r.location = (-400, -100)
    ramp = N('ShaderNodeValToRGB'); ramp.location = (-200, -100)
    ramp.color_ramp.interpolation = 'CONSTANT'
    els = ramp.color_ramp.elements
    lv = [((l,) * 3 if isinstance(l, (int, float)) else l) for l in (levels or SHADE_TINT)]
    els[0].position = 0.0; els[0].color = (*lv[0], 1)
    els[1].position = 0.17; els[1].color = (*lv[1], 1)
    e3 = els.new(0.4); e3.color = (*lv[2], 1)
    L(dif.outputs[0], s2r.inputs[0]); L(s2r.outputs['Color'], ramp.inputs['Fac'])
    shade = N('ShaderNodeMix'); shade.data_type = 'RGBA'; shade.blend_type = 'MULTIPLY'; shade.location = (100, 100)
    shade.inputs['Factor'].default_value = 1.0
    L(base.outputs[0], shade.inputs[6]); L(ramp.outputs['Color'], shade.inputs[7])
    # 펠트 결
    tc = N('ShaderNodeTexCoord'); tc.location = (-800, -450)
    noise = N('ShaderNodeTexNoise'); noise.location = (-600, -450)
    noise.inputs['Scale'].default_value = 260.0; noise.inputs['Detail'].default_value = 1.0
    L(tc.outputs['Object'], noise.inputs['Vector'])
    grainmap = N('ShaderNodeMapRange'); grainmap.location = (-400, -450)
    grainmap.inputs['To Min'].default_value = 1.0 - 0.09 * grain; grainmap.inputs['To Max'].default_value = 1.0
    L(noise.outputs['Fac'], grainmap.inputs['Value'])
    gmul = N('ShaderNodeMix'); gmul.data_type = 'RGBA'; gmul.blend_type = 'MULTIPLY'; gmul.location = (300, 100)
    gmul.inputs['Factor'].default_value = 1.0
    L(shade.outputs[2], gmul.inputs[6]); L(grainmap.outputs['Result'], gmul.inputs[7])
    # 솜털 가장자리
    lw = N('ShaderNodeLayerWeight'); lw.location = (-400, -700); lw.inputs['Blend'].default_value = 0.5
    fz = N('ShaderNodeMapRange'); fz.location = (-200, -700)
    fz.inputs['From Min'].default_value = 0.55; fz.inputs['From Max'].default_value = 0.95
    fz.inputs['To Max'].default_value = 0.7 * fuzz
    L(lw.outputs['Facing'], fz.inputs['Value'])
    light = N('ShaderNodeMix'); light.data_type = 'RGBA'; light.blend_type = 'SCREEN'; light.location = (100, -300)
    light.inputs['Factor'].default_value = 0.35
    L(base.outputs[0], light.inputs[6]); light.inputs[7].default_value = (1, 1, 1, 1)
    rim = N('ShaderNodeMix'); rim.data_type = 'RGBA'; rim.location = (500, 100)
    L(fz.outputs['Result'], rim.inputs['Factor']); L(gmul.outputs[2], rim.inputs[6]); L(light.outputs[2], rim.inputs[7])
    em = N('ShaderNodeEmission'); em.location = (700, 100)
    L(rim.outputs[2], em.inputs['Color'])
    L(em.outputs[0], out.inputs['Surface'])
    return m

def outline_material():
    m = bpy.data.materials.new('Outline')
    m.use_nodes = True
    nt = m.node_tree
    em = nt.nodes['Principled BSDF']
    nt.nodes.remove(em)
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*srgb_to_lin(PAL['line']), 1)
    nt.links.new(e.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    m.use_backface_culling = True
    m['is_outline'] = True
    return m

# ───────────────────────── 장면
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
OUTLINE = outline_material()
MATS = {}
def mat(key, **kw):
    k = key + str(sorted(kw.items()))
    if k not in MATS:
        MATS[k] = toon_material(f'Plush_{key}', PAL[key], **kw)
    return MATS[k]

def empty(name, loc, parent=None):
    o = bpy.data.objects.new(name, None)
    o.empty_display_type = 'PLAIN_AXES'; o.empty_display_size = 0.05
    scene.collection.objects.link(o)
    if parent: o.parent = parent
    o.location = loc
    return o

def finish(o, material, parent, subsurf=2, outline=0.0075, smooth=True):
    o.data.materials.append(material)
    if smooth:
        for p in o.data.polygons: p.use_smooth = True
    if subsurf:
        s = o.modifiers.new('Subsurf', 'SUBSURF'); s.levels = subsurf; s.render_levels = subsurf
    if outline:
        o.data.materials.append(OUTLINE)
        sol = o.modifiers.new('Outline', 'SOLIDIFY')
        sol.thickness = outline; sol.offset = 1.0; sol.use_flip_normals = True
        sol.material_offset = 1; sol.use_rim = False
    o.parent = parent
    return o

def mesh_obj(name, bm):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    return o

def ellipsoid(name, center, radii, parent, material, rot=(0, 0, 0), seg=24, rings=14, seam=None, **kw):
    """center는 parent 기준. seam=(축, 깊이): 축 평면 위 정점을 안쪽으로 당겨 바느질 홈을 만듦."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    if seam:
        axis, depth = seam
        idx = 'xyz'.index(axis)
        for v in bm.verts:
            if abs(v.co[idx]) < 1e-4:
                v.co *= 1.0 - depth
    S = Matrix.Diagonal((*radii, 1.0))
    R = Euler(rot).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=R @ S, verts=bm.verts)
    o = mesh_obj(name, bm)
    o.location = center
    return finish(o, material, parent, **kw)

def torus(name, center, R, r, parent, material, rot=(0, 0, 0), scale=(1, 1, 1), **kw):
    bm = bmesh.new()
    segs, rs = 32, 12
    verts = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        row = []
        for j in range(rs):
            b = 2 * math.pi * j / rs
            p = Vector(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
            row.append(bm.verts.new(p))
        verts.append(row)
    for i in range(segs):
        for j in range(rs):
            bm.faces.new((verts[i][j], verts[(i + 1) % segs][j], verts[(i + 1) % segs][(j + 1) % rs], verts[i][(j + 1) % rs]))
    bmesh.ops.transform(bm, matrix=Euler(rot).to_matrix().to_4x4() @ Matrix.Diagonal((*scale, 1)), verts=bm.verts)
    o = mesh_obj(name, bm)
    o.location = center
    return finish(o, material, parent, **kw)

def stitches(name, points_dirs, parent, length=0.02, radius=0.0055):
    """(위치, 접선) 목록을 받아 작은 실밥 캡슐들을 하나의 메시로."""
    bm = bmesh.new()
    for pos, tan in points_dirs:
        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=8, v_segments=5, radius=1.0)
        q = Vector((0, 0, 1)).rotation_difference(tan.normalized())
        M = Matrix.Translation(pos) @ q.to_matrix().to_4x4() @ Matrix.Diagonal((radius, radius, length / 2, 1))
        bmesh.ops.transform(tmp, matrix=M, verts=tmp.verts)
        me = bpy.data.meshes.new('tmp'); tmp.to_mesh(me); tmp.free()
        bm.from_mesh(me); bpy.data.meshes.remove(me)
    o = mesh_obj(name, bm)
    return finish(o, mat('stitch', flat=True), parent, subsurf=0, outline=0)

# ───────────────────────── 인형
root = empty('Mollang', (0, 0, 0))
hips = empty('hips', (0, 0, 0), root)

# 다리: 원점이 엉덩이 관절
for side, nm in ((1, 'L'), (-1, 'R')):
    leg = empty(f'leg_{nm}', (0.085 * side, 0, 0.2), hips)
    ellipsoid(f'leg_{nm}_mesh', (0.01 * side, -0.01, -0.1), (0.083, 0.083, 0.118), leg, mat('bottom'), rot=(0, -0.08 * side, 0))

# 몸통 (상의 + 바지), 옆선 바느질 홈
ellipsoid('body', (0, 0, 0.31), (0.2, 0.172, 0.21), hips, mat('top'), seg=32, rings=18, seam=('y', 0.035))
ellipsoid('pants', (0, 0, 0.2), (0.207, 0.182, 0.13), hips, mat('bottom'), seg=32, rings=16, seam=('y', 0.035))
torus('collar', (0, -0.012, 0.5), 0.1, 0.03, hips, mat('collar'), rot=(-0.15, 0, 0))
ellipsoid('pocket', (0, -0.152, 0.3), (0.07, 0.022, 0.055), hips, mat('collar'), outline=0.005)
pts = []
for i in range(16):
    a = 2 * math.pi * i / 16
    p = Vector((math.cos(a) * 0.055, -0.174, 0.3 + math.sin(a) * 0.042))
    pts.append((p, Vector((-math.sin(a), 0, math.cos(a) * 0.76))))
stitches('pocket_stitch', pts, hips, length=0.011, radius=0.004)

# 인형 택 (옆구리 솔기에 끼운 작은 천 라벨)
tag = ellipsoid('tag', (-0.205, 0.02, 0.27), (0.012, 0.035, 0.05), hips, mat('collar'), rot=(0, 0.15, 0), subsurf=1, outline=0.004)

# 팔: 원점이 어깨 관절
for side, nm in ((1, 'L'), (-1, 'R')):
    arm = empty(f'arm_{nm}', (0.16 * side, 0, 0.42), hips)
    arm.rotation_euler = (0, -0.45 * side, 0)
    # 팔을 조금 길고 크게: 캡슐을 두 손으로 잡고 비틀 수 있게 (예전: 소매 0.1, 손 0.056)
    ellipsoid(f'sleeve_{nm}', (0, 0, -0.115), (0.068, 0.068, 0.138), arm, mat('top'))
    ellipsoid(f'hand_{nm}', (0, -0.004, -0.232), (0.066, 0.066, 0.066), arm, mat('skin'))

# 머리: 원점이 목
head = empty('head', (0, 0, 0.5), hips)
HC, HR, SX, SY, SZ = 0.3, 0.33, 1.08, 0.95, 0.95   # SY는 앞뒤, SZ는 위아래
ellipsoid('face', (0, 0, HC), (HR * SX, HR * SY, HR * SZ), head, mat('skin'), seg=40, rings=24, seam=('y', 0.03))
for side, nm in ((1, 'L'), (-1, 'R')):
    ellipsoid(f'ear_{nm}', (0.355 * side, 0.0, HC - 0.02), (0.03, 0.045, 0.055), head, mat('skin'))

def surf(x, z):
    dx, dz = x / (HR * SX), (z - HC) / (HR * SZ)
    return -math.sqrt(max(1 - dx * dx - dz * dz, 0)) * HR * SY   # 앞쪽(-Y) 표면 y

def face_normal(x, y, z):
    return Vector((x / (HR * SX) ** 2, y / (HR * SY) ** 2, (z - HC) / (HR * SZ) ** 2)).normalized()

# 머리카락: 뒤로 밀린 큰 덩어리 + 둥근 앞머리 + 정수리 꼬임
ellipsoid('hair', (0, 0.07, HC + 0.07), ((HR + 0.025) * SX, (HR + 0.025) * SY, (HR + 0.025) * SZ), head, mat('hair', fuzz=0.45), seg=40, rings=24)
for i, (x, z, tilt) in enumerate([(-0.215, 0.43, 0.5), (-0.105, 0.475, 0.22), (0.015, 0.49, -0.05), (0.13, 0.475, -0.25), (0.23, 0.425, -0.5)]):
    y = surf(x, z) + 0.035
    ellipsoid(f'bang_{i}', (x, y, z), (0.092, 0.05, 0.118), head, mat('hair', fuzz=0.45), rot=(0.35, tilt, -x * 0.9))
ellipsoid('tuft', (0.06, -0.02, HC + 0.355), (0.032, 0.032, 0.068), head, mat('hair', fuzz=0.45), rot=(0, 0.6, 0))

# 얼굴 (수놓은 듯 평면 색)
def on_face(name, x, z, radii, material, push=-0.003, outline=0):
    y = surf(x, z)
    n = face_normal(x, y, z)
    o = ellipsoid(name, Vector((x, y, z)) + n * push, radii, head, material, subsurf=1, outline=outline)
    o.rotation_mode = 'QUATERNION'
    o.rotation_quaternion = Vector((0, -1, 0)).rotation_difference(n)
    return o
for side, nm in ((1, 'L'), (-1, 'R')):
    on_face(f'eye_{nm}', 0.125 * side, HC - 0.04, (0.034, 0.011, 0.046), mat('eye', flat=True))
    hi = on_face(f'eye_hi_{nm}', 0.125 * side - 0.012 * side, HC - 0.04 + 0.018, (0.012, 0.005, 0.012), mat('white', flat=True), push=0.006)
    on_face(f'blush_{nm}', 0.2 * side, HC - 0.11, (0.048, 0.006, 0.026), mat('blush', flat=True), push=-0.001)
# 입: 작은 웃는 호
mp = []
for i in range(9):
    a = math.pi * (i / 8)
    x = math.cos(a) * 0.024
    z = HC - 0.12 - math.sin(a) * 0.016
    mp.append((Vector((x, surf(x, z) - 0.002, z)), Vector((-math.sin(a), 0, -math.cos(a)))))
stitches('mouth', mp, head, length=0.011, radius=0.0062)
bpy.data.objects['mouth'].data.materials[0] = mat('mouth', flat=True)

# 머리 옆 솔기 실밥 (머리카락에 덮이지 않는 아래쪽만)
pts = []
for i in range(48):
    a = 2 * math.pi * i / 48
    x = math.cos(a) * HR * SX * 1.012
    z = HC + math.sin(a) * HR * SZ * 1.012
    if z > HC + 0.12:  # 머리카락 아래
        continue
    pts.append((Vector((x, 0.0, z)), Vector((-math.sin(a) * SX, 0, math.cos(a) * SZ))))
stitches('face_seam_stitch', pts, head)
# 몸통 옆선 실밥
pts = []
for i in range(40):
    a = 2 * math.pi * i / 40
    x = math.cos(a) * 0.2 * 1.02; z = 0.31 + math.sin(a) * 0.21 * 1.02
    if 0.23 < z < 0.47:
        pts.append((Vector((x, 0, z)), Vector((-math.sin(a) * 0.2, 0, math.cos(a) * 0.21))))
stitches('body_seam_stitch', pts, hips, length=0.016, radius=0.005)

# 키링: 천 고리 → 금속 링 → 체인 → 고리
key = empty('keyring', (0, 0.05, HC + 0.07 + (HR + 0.025) * SZ - 0.025), head)
metal = toon_material('Metal', PAL['metal'], fuzz=0, grain=0, levels=((0.45, 0.47, 0.55), (0.8, 0.82, 0.88), (1.2, 1.2, 1.2)))
torus('fabric_loop', (0, 0, 0.035), 0.035, 0.013, key, mat('loop'), rot=(math.pi / 2, 0, 0), outline=0.005)
torus('split_ring', (0, 0, 0.105), 0.05, 0.007, key, metal, rot=(math.pi / 2, 0, math.pi / 2), subsurf=0, outline=0.004)
z = 0.17
for i in range(3):
    torus(f'chain_{i}', (0, 0, z), 0.02, 0.0055, key, metal, rot=(math.pi / 2, 0, (math.pi / 2) * (i % 2 == 0)), scale=(1, 1.4, 1), subsurf=0, outline=0.003)
    z += 0.045
ellipsoid('clasp', (0, 0, z + 0.025), (0.016, 0.016, 0.044), key, metal, subsurf=1, outline=0.004)
torus('clasp_ring', (0, 0, z + 0.085), 0.02, 0.006, key, metal, rot=(math.pi / 2, 0, math.pi / 2), subsurf=0, outline=0.003)
root['keyring_top_z'] = 0.5 + key.location.z + z + 0.105

# ───────────────────────── 렌더 설정 (미리보기용)
world = bpy.data.worlds.new('Paper'); scene.world = world
world.use_nodes = True
wn = world.node_tree.nodes; wl = world.node_tree.links
bg = wn['Background']; bg.inputs['Color'].default_value = (*srgb_to_lin((0.957, 0.914, 0.839)), 1)
# 배경색은 카메라에만 보이고 조명에는 쓰지 않음 (툰 명암을 또렷하게)
lp = wn.new('ShaderNodeLightPath'); dark = wn.new('ShaderNodeBackground'); dark.inputs['Strength'].default_value = 0
mix = wn.new('ShaderNodeMixShader')
wl.new(lp.outputs['Is Camera Ray'], mix.inputs[0]); wl.new(dark.outputs[0], mix.inputs[1]); wl.new(bg.outputs[0], mix.inputs[2])
wl.new(mix.outputs[0], wn['World Output'].inputs['Surface'])
scene.render.engine = 'BLENDER_EEVEE'
scene.view_settings.view_transform = 'Standard'
scene.render.film_transparent = False
sun = bpy.data.objects.new('Sun', bpy.data.lights.new('Sun', 'SUN'))
sun.data.energy = 3.0
sun.data.use_shadow = False  # 외곽선 껍질이 그림자를 드리우지 않게
sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
scene.collection.objects.link(sun)
cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera'))
cam.data.lens = 85
scene.collection.objects.link(cam)
scene.camera = cam
tgt = empty('CameraTarget', (0, 0, 0.68))
tc = cam.constraints.new('TRACK_TO'); tc.target = tgt
scene.render.resolution_x = 900; scene.render.resolution_y = 1000

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'mollang.blend'))
print('saved', os.path.join(OUT, 'mollang.blend'))
