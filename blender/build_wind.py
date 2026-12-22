# 바람: 만화처럼 끝이 돌돌 말린 납작한 바람 띠 3종(gust_0~2) + 길게 휘어진 바람 줄기 2종(streak_0~1)
# 띠는 X 방향으로 흐르고 끝(+X)에서 위로 말려 올라감. 게임에서 흰색 반투명으로 칠하고 늘였다 줄였다 함
import bpy, math, sys, os
out = sys.argv[sys.argv.index('--') + 1]
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def ribbon(name, pts, width, loc):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.extrude = width; cu.bevel_depth = 0.0; cu.use_fill_caps = False
    cu.twist_mode = 'Z_UP'
    sp = cu.splines.new('NURBS'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*p, 1)
        sp.points[i].radius = 0.35 + 0.65 * math.sin(math.pi * min(1, i / (len(pts) - 1) * 1.15)) if i < len(pts) - 1 else 0.3
    sp.use_endpoint_u = True; sp.order_u = 4; sp.resolution_u = 10
    o = bpy.data.objects.new(name, cu); scene.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object
    o.location = loc
    bpy.ops.object.shade_smooth()
    return o

def curl_path(length, curl_r, turns, wave, seed):
    pts = []
    n = 14
    for i in range(n):
        u = i / (n - 1)
        x = u * length
        y = math.sin(u * math.pi * 2 + seed) * wave
        pts.append((x, y, 0.0))
    # 끝에서 위로 돌돌 말림 (나선이 점점 작아짐)
    cx, cz = length, curl_r
    m = int(10 * turns)
    for k in range(1, m + 1):
        a = -math.pi / 2 + k / m * turns * math.pi * 2
        rr = curl_r * (1 - 0.55 * k / m)
        pts.append((cx + math.cos(a) * rr, pts[-1][1] * 0.9, cz + math.sin(a) * rr))
    return pts

specs = [(1.6, 0.22, 1.1, 0.12, 0.0), (1.2, 0.17, 1.3, 0.08, 1.7), (2.0, 0.26, 0.95, 0.16, 3.1)]
for k, (L, cr, tu, wv, sd) in enumerate(specs):
    ribbon(f'gust_{k}', curl_path(L, cr, tu, wv, sd), 0.05 + 0.01 * k, (0, k * 0.8, 0))
for k in range(2):
    L = 2.2 + k * 0.6
    pts = [(u / 12 * L, math.sin(u / 12 * math.pi * 1.5 + k) * 0.18, math.sin(u / 12 * math.pi) * 0.12) for u in range(13)]
    ribbon(f'streak_{k}', pts, 0.025, (0, 2.6 + k * 0.6, 0))

mat = bpy.data.materials.new('Wind'); mat.diffuse_color = (1, 1, 1, 0.8)
for o in scene.objects:
    if o.type == 'MESH':
        o.data.materials.append(mat)
        # 원점을 시작점(왼쪽 끝)에 둠
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, 'wind.blend'))
bpy.ops.export_scene.gltf(filepath=os.path.join(out, 'wind.glb'), export_format='GLB', use_selection=False, export_apply=True)
print('saved', [o.name for o in scene.objects])
