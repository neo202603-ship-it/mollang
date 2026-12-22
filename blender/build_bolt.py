# 번개: 하늘에서 내리치는 갈래 번개 4종 + 공 사이를 잇는 짧은 전기 줄기 3종
# 각 번개는 가는 심(_core)과 굵게 번진 빛(_glow) 두 겹의 튜브. 원점은 아래 끝(땅에 닿는 곳).
import bpy, math, random, sys, os
out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/blend/bolt'
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

def tube(name, pts, radius, parent, taper=0.0):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = radius; cu.bevel_resolution = 1; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*p, 1); sp.points[i].radius = max(0.15, 1 - taper * i / max(len(pts) - 1, 1))
    o = bpy.data.objects.new(name, cu); scene.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object; o.parent = parent
    return o

def jag(a, b, n, amp, rnd):
    """a→b 사이를 n 마디로 나누고 옆으로 들쭉날쭉 (끝은 고정)"""
    pts = []
    for i in range(n + 1):
        t = i / n
        p = [a[k] + (b[k] - a[k]) * t for k in range(3)]
        if 0 < i < n:
            w = amp * math.sin(math.pi * t) ** 0.6
            p[0] += rnd.uniform(-w, w); p[1] += rnd.uniform(-w, w); p[2] += rnd.uniform(-w * 0.3, w * 0.3)
        pts.append(tuple(p))
    return pts

def bolt(name, seed, H=7.0, amp=0.55, branches=4):
    rnd = random.Random(seed)
    root = bpy.data.objects.new(name, None); scene.collection.objects.link(root)
    main = jag((0, 0, 0), (rnd.uniform(-0.6, 0.6), rnd.uniform(-0.6, 0.6), H), 22, amp, rnd)
    paths = [(main, 1.0)]
    for _ in range(branches):
        k = rnd.randint(5, 18)
        s = main[k]
        L = rnd.uniform(0.8, 2.2)
        ang = rnd.uniform(0, 6.28)
        e = (s[0] + math.cos(ang) * L, s[1] + math.sin(ang) * L, s[2] - rnd.uniform(0.4, 1.4))
        paths.append((jag(s, e, 8, amp * 0.5, rnd), 0.55))
        if rnd.random() < 0.5:
            k2 = rnd.randint(2, 6); s2 = paths[-1][0][k2]
            e2 = (s2[0] + rnd.uniform(-0.7, 0.7), s2[1] + rnd.uniform(-0.7, 0.7), s2[2] - rnd.uniform(0.3, 0.8))
            paths.append((jag(s2, e2, 5, amp * 0.3, rnd), 0.35))
    for j, (pts, w) in enumerate(paths):
        pts_down = pts if j else pts[::-1]  # 갈래는 줄기에서 바깥으로 가늘어짐
        tube(f'{name}_core', pts, 0.022 * w, root, taper=0.5 if j else 0.0)
        tube(f'{name}_glow', pts, 0.11 * w, root, taper=0.5 if j else 0.0)
    return root

def arc(name, seed, L=1.0):
    """길이 1짜리 가로 전기 줄기 (+X 방향), 게임에서 늘려 씀"""
    rnd = random.Random(seed)
    root = bpy.data.objects.new(name, None); scene.collection.objects.link(root)
    pts = jag((0, 0, 0), (L, 0, 0), 12, 0.12, rnd)
    tube(f'{name}_core', pts, 0.012, root)
    tube(f'{name}_glow', pts, 0.06, root)
    s = pts[rnd.randint(4, 8)]
    br = jag(s, (s[0] + 0.2, s[1] + rnd.uniform(-0.25, 0.25), s[2] + rnd.uniform(-0.2, 0.2)), 4, 0.05, rnd)
    tube(f'{name}_core', br, 0.008, root, taper=0.5)
    tube(f'{name}_glow', br, 0.04, root, taper=0.5)
    return root

roots = [bolt(f'bolt_{i}', 11 + i * 7) for i in range(4)] + [arc(f'arc_{i}', 101 + i * 13) for i in range(3)]
for i, r in enumerate(roots): r.location = (i * 2.2, 0, 0)

# 미리보기용 발광 재질 (심은 흰빛, 번짐은 노란 빛)
def emit(name, col, strength, alpha):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*col, 1); e.inputs['Strength'].default_value = strength
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = alpha
    nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(e.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])
    return m
core = emit('BoltCore', (1, 1, 0.95), 8, 1.0); glow = emit('BoltGlow', (1, 0.95, 0.35), 2.5, 0.35)
for o in scene.objects:
    if o.type == 'MESH': o.data.materials.append(core if o.name.startswith(o.parent.name + '_core') else glow)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, 'bolt.blend'))
print('saved', [r.name for r in roots])
