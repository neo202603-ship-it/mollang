"""에너지 음료 캔 모델: prop_drink (마시면 체력 30%).
실행: blender -b -P build_drink.py -- drink
      blender -b drink/drink.blend -P export_glb.py -- drink/drink.glb 'prop_*'
원점은 캔 가운데, 앞면은 -Y (게임에서는 +Z). 앞뒤에 도톰한 번개 무늬가 있습니다."""
import bpy, bmesh, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COLORS = {'canbody': (1.0, 0.42, 0.60), 'canband': (1.0, 0.95, 0.86), 'cantin': (0.80, 0.80, 0.90), 'canbolt': (1.0, 0.78, 0.18), 'canstraw': (0.36, 0.82, 0.86)}
root = bpy.data.objects.new('prop_drink', None); scene.collection.objects.link(root)

def add(name, bm, key, outline=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    me.materials.append(toon_material(f'Prop_{key}', COLORS[key], fuzz=0.2, grain=0.3)); o.parent = root
    for p in me.polygons: p.use_smooth = True
    if not outline: o['no_outline'] = 1

def lathe(name, key, prof, outline=True, n=32):
    """옆모습 (반지름, 높이)을 한 바퀴 돌린 모양"""
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(i * 2 * math.pi / n), r * math.sin(i * 2 * math.pi / n), z)) for i in range(n)] for r, z in prof]
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    add(name, bm, key, outline)

R = 0.085
lathe('drink_can', 'canbody', [(0.062, -0.13), (0.078, -0.122), (R, -0.105), (R, 0.095), (0.080, 0.110), (0.066, 0.122)])
lathe('drink_top', 'cantin', [(0.069, 0.118), (0.072, 0.124), (0.070, 0.133), (0.060, 0.133), (0.058, 0.127)])
lathe('drink_band', 'canband', [(R + 0.0005, -0.062), (R + 0.004, -0.058), (R + 0.004, 0.056), (R + 0.0005, 0.060)], False)

# 번개: 캔 곡면을 따라 감싼 도톰한 무늬
BOLT = [(0.012, 0.050), (-0.036, -0.008), (-0.006, -0.008), (-0.016, -0.050), (0.036, 0.012), (0.006, 0.012)]
for side in (0, 1):
    bm = bmesh.new(); base = side * math.pi - math.pi / 2
    def at(x, z, r): return bm.verts.new((r * math.cos(base + x / R), r * math.sin(base + x / R), z))
    f = [at(x, z, R + 0.012) for x, z in BOLT]; b = [at(x, z, R + 0.002) for x, z in BOLT]
    bmesh.ops.triangulate(bm, faces=[bm.faces.new(f)])
    for i in range(len(BOLT)): j = (i + 1) % len(BOLT); bm.faces.new([f[i], f[j], b[j], b[i]])
    add(f'drink_bolt{side}', bm, 'canbolt', False)

# 구부러진 빨대
bm = bmesh.new(); path = [(0.025, 0.10), (0.025, 0.20), (0.030, 0.215), (0.075, 0.245)]; rings = []
for i, (x, z) in enumerate(path):
    x0, z0 = path[max(i - 1, 0)]; x1, z1 = path[min(i + 1, 3)]; a = math.atan2(z1 - z0, x1 - x0)
    rings.append([bm.verts.new((x - 0.011 * math.sin(a) * math.cos(t), 0.011 * math.sin(t), z + 0.011 * math.cos(a) * math.cos(t))) for t in [k * math.pi / 5 for k in range(10)]])
for a, b in zip(rings, rings[1:]):
    for i in range(10): bm.faces.new([a[i], a[(i + 1) % 10], b[(i + 1) % 10], b[i]])
bm.faces.new(rings[0]); bm.faces.new(rings[-1])
add('drink_straw', bm, 'canstraw')

bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'drink.blend'))
