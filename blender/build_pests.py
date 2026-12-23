"""방해꾼 모델: prop_bur (가시 밤송이), prop_storm (심술 먹구름), prop_meteor (유성).
실행: blender -b -P build_pests.py -- pests
      blender -b pests/pests.blend -P export_glb.py -- pests/pests.glb 'prop_*'
원점은 몸 한가운데, 얼굴은 -Y (게임에서는 +Z)."""
import bpy, bmesh, math, os, sys
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COLORS = {'burspike': (0.62, 0.72, 0.30), 'burtip': (0.93, 0.90, 0.55), 'burface': (0.80, 0.55, 0.36), 'eyewhite': (1.0, 0.99, 0.95),
          'eye': (0.18, 0.13, 0.15), 'brow': (0.24, 0.17, 0.20), 'storm': (0.47, 0.46, 0.62), 'blush': (1.0, 0.55, 0.55),
          'rock': (0.50, 0.33, 0.36), 'lava': (1.0, 0.62, 0.20)}
MATS = {}
def mat(key):
    if key not in MATS: MATS[key] = toon_material(f'Prop_{key}', COLORS[key], fuzz=0.2, grain=0.3)
    return MATS[key]

def root(name):
    o = bpy.data.objects.new(name, None); scene.collection.objects.link(o); return o

def add(parent, name, bm, key, outline=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    me.materials.append(mat(key)); o.parent = parent
    for p in me.polygons: p.use_smooth = True
    if not outline: o['no_outline'] = 1
    return o

def ball(bm, c, r, sq=(1, 1, 1), sub=3):
    n0 = len(bm.verts); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); bm.verts.ensure_lookup_table()
    for v in bm.verts[n0:]: v.co = Vector((v.co.x * r * sq[0], v.co.y * r * sq[1], v.co.z * r * sq[2])) + Vector(c)

def cone(bm, base, d, r0, r1, h, n=6):
    d = d.normalized(); a = d.orthogonal().normalized(); b = d.cross(a)
    ring = lambda k, r: [bm.verts.new(base + d * k + (a * math.cos(i * math.tau / n) + b * math.sin(i * math.tau / n)) * r) for i in range(n)]
    lo = ring(0, r0); hi = ring(h, r1) if r1 > 0 else None; tip = None if hi else bm.verts.new(base + d * h)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([lo[i], lo[j], hi[j], hi[i]] if hi else [lo[i], lo[j], tip])

def face(parent, R, eye, gap, up, tag, frown):
    """화난 얼굴: 흰 눈, 눈동자, 안쪽으로 처진 눈썹, 삐죽 입. R: 얼굴 면까지의 거리"""
    w, e, br = bmesh.new(), bmesh.new(), bmesh.new()
    for s in (-1, 1):
        ball(w, (s * gap, -R, up), eye, (1, 0.35, 1.05)); ball(e, (s * gap * 0.86, -R - eye * 0.3, up - eye * 0.12), eye * 0.52, (1, 0.4, 1.15))
        a, b = Vector((s * gap * 0.25, -R - eye * 0.38, up + eye * 0.62)), Vector((s * gap * 1.75, -R - eye * 0.2, up + eye * 1.45))
        for k in range(9): ball(br, a.lerp(b, k / 8), eye * 0.27, sub=2)
    for k in range(13): # 삐죽 내려온 입
        u = k / 12 * 2 - 1; ball(e, (u * gap * 0.62, -R - eye * 0.12, up - eye * 1.75 - frown * u * u), eye * 0.17, sub=1)
    add(parent, tag + '_white', w, 'eyewhite', False); add(parent, tag + '_eye', e, 'eye', False); add(parent, tag + '_brow', br, 'brow', False)

# ── 가시 밤송이: 반지름 0.2 몸에 가시. 얼굴 자리는 가시를 비움
bur = root('prop_bur'); R = 0.2
bm = bmesh.new(); ball(bm, (0, 0, 0), R); add(bur, 'bur_body', bm, 'burspike')
bm = bmesh.new(); ball(bm, (0, -0.052, 0), 0.165, (1, 1, 0.92)); add(bur, 'bur_face', bm, 'burface')
sp, tp = bmesh.new(), bmesh.new(); N = 92; FRONT = Vector((0, -1, 0))
for i in range(N):
    z = 1 - 2 * (i + 0.5) / N; a = i * math.pi * (3 - math.sqrt(5)); q = math.sqrt(1 - z * z); d = Vector((q * math.cos(a), q * math.sin(a), z))
    if d.angle(FRONT) < 0.74: continue
    L = 0.115 + 0.03 * math.sin(i * 7.3); cone(sp, d * (R - 0.02), d, 0.034, 0.013, L * 0.66); cone(tp, d * (R - 0.02 + L * 0.66), d, 0.013, 0, L * 0.4)
add(bur, 'bur_spikes', sp, 'burspike'); add(bur, 'bur_tips', tp, 'burtip', False)
face(bur, 0.205, 0.042, 0.062, 0.03, 'bur', -0.022)

# ── 심술 먹구름: 몽글몽글한 덩이를 하나로 합친 몸 (폭 약 1.1)
st = root('prop_storm'); bm = bmesh.new()
for x, y, z, r in [(0, 0, 0.02, 0.30), (-0.29, 0.02, -0.05, 0.22), (0.30, 0.01, -0.04, 0.23), (-0.14, 0.03, 0.19, 0.21), (0.16, 0.04, 0.17, 0.19), (0.47, 0.03, -0.10, 0.13), (-0.46, 0.03, -0.11, 0.13), (0, -0.06, -0.12, 0.22)]:
    ball(bm, (x, y, z), r)
o = add(st, 'storm_body', bm, 'storm')
bpy.context.view_layer.objects.active = o
m = o.modifiers.new('merge', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = 0.035; m.use_smooth_shade = True
s = o.modifiers.new('soft', 'SMOOTH'); s.factor = 0.5; s.iterations = 4
face(st, 0.30, 0.072, 0.115, 0.0, 'storm', -0.03)
bm = bmesh.new()
for s_ in (-1, 1): ball(bm, (s_ * 0.24, -0.225, -0.09), 0.045, (1, 0.4, 0.6))
add(st, 'storm_blush', bm, 'blush', False)

# ── 유성: 울퉁불퉁한 돌덩이(반지름 약 0.3)에 달아오른 구덩이
mt = root('prop_meteor'); bm = bmesh.new(); ball(bm, (0, 0, 0), 0.3)
for v in bm.verts:
    d = v.co.normalized(); v.co *= 1 + 0.10 * math.sin(d.x * 5 + 1) * math.sin(d.y * 6) + 0.07 * math.sin(d.z * 7 + d.x * 4)
add(mt, 'meteor_rock', bm, 'rock')
bm = bmesh.new()
for i in range(9):
    z = 1 - 2 * (i + 0.5) / 9; a = i * 2.4; q = math.sqrt(1 - z * z); d = Vector((q * math.cos(a), q * math.sin(a), z)); r = 0.05 + 0.035 * ((i * 5) % 3) / 2
    k = 1 + 0.10 * math.sin(d.x * 5 + 1) * math.sin(d.y * 6) + 0.07 * math.sin(d.z * 7 + d.x * 4); ball(bm, d * 0.3 * k, r, sub=2)
add(mt, 'meteor_lava', bm, 'lava', False)

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'pests.blend'))
