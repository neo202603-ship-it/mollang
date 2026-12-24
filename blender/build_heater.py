"""온풍기 모델: prop_heater (손에 드는 작은 온풍기. 앞의 열선이 빨갛게 빛나고, 눈과 얼음으로 된 장애물을 녹임).
실행: blender -b -P build_heater.py -- heater
      blender -b heater/heater.blend -P export_glb.py -- heater/heater.glb 'prop_*'
원점은 손잡이 끝, 앞면은 -Y (게임에서는 +Z). 손에 쥐는 자리는 build_props.py 의 송풍기와 같습니다."""
import bpy, bmesh, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from toon_materials import toon_material

OUT = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
COLORS = {'heatbody': (1.0, 0.60, 0.42), 'heatrim': (1.0, 0.96, 0.88), 'heatdark': (0.36, 0.22, 0.28),
          'heatcoil': (1.0, 0.42, 0.16), 'heathandle': (0.86, 0.40, 0.36), 'heatknob': (1.0, 0.82, 0.30)}
root = bpy.data.objects.new('prop_heater', None); scene.collection.objects.link(root)
_m = {}

def add(name, bm, key, outline=True, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.smooth = smooth
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); o.parent = root
    if key not in _m: _m[key] = toon_material(f'Prop_{key}', COLORS[key], fuzz=0.2, grain=0.3)
    me.materials.append(_m[key])
    if not outline: o['no_outline'] = 1

def lathe_y(name, key, prof, z, outline=True, n=36):
    """옆모습 (반지름, y)을 앞뒤 축으로 한 바퀴 돌린 모양. 가운데 높이 z"""
    bm = bmesh.new()
    rings = [[bm.verts.new((r * math.cos(i * 2 * math.pi / n), y, z + r * math.sin(i * 2 * math.pi / n))) for i in range(n)] for r, y in prof]
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    add(name, bm, key, outline)

def tube(name, key, path, r, outline=False, n=8):
    """점을 이은 관"""
    bm = bmesh.new(); rings = []
    for i, p in enumerate(path):
        a, b = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
        d = [b[k] - a[k] for k in range(3)]; L = math.sqrt(sum(q * q for q in d)) or 1; dx, dz = d[0] / L, d[2] / L
        rings.append([bm.verts.new((p[0] - dz * r * math.cos(t), p[1] + r * math.sin(t), p[2] + dx * r * math.cos(t))) for t in [k * 2 * math.pi / n for k in range(n)]])
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    add(name, bm, key, outline)

Z = 0.25
lathe_y('heater_body', 'heatbody', [(0.045, 0.085), (0.085, 0.075), (0.108, 0.045), (0.115, 0.0), (0.112, -0.045)], Z)
lathe_y('heater_rim', 'heatrim', [(0.100, -0.036), (0.122, -0.040), (0.126, -0.055), (0.120, -0.070), (0.100, -0.072), (0.096, -0.060)], Z)
lathe_y('heater_inside', 'heatdark', [(0.100, -0.050), (0.098, -0.058)], Z, False)
# 빨갛게 달아오른 열선: 물결 세 줄
for k, z in enumerate((-0.045, 0.0, 0.045)):
    w = math.sqrt(0.088 ** 2 - z * z) - 0.008
    tube(f'heater_coil{k}', 'heatcoil', [(-w + 2 * w * i / 28, -0.066, Z + z + 0.011 * math.sin(i / 28 * math.pi * 6)) for i in range(29)], 0.0075)
# 손잡이와 다이얼
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=0.027, radius2=0.031, depth=0.15)
bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs(e.verts[0].co.z - e.verts[1].co.z) < 1e-5], offset=0.009, segments=3, profile=0.5, affect='EDGES')
bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, 0.075)); add('heater_handle', bm, 'heathandle')
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=0.014)
bmesh.ops.translate(bm, verts=bm.verts, vec=(0, -0.028, 0.105)); add('heater_knob', bm, 'heatknob', False)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'heater.blend'))
