# 에너지 회오리: 꼬인 바람 띠 여러 겹 + 깔때기 껍질 + 바닥 소용돌이
import bpy, math, sys, os
out = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/tmp/blend/vortex'
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
H = 3.4

def funnel_r(t):
    # 아래는 좁고 위로 갈수록 벌어지는 깔때기 (살짝 S자)
    return 0.28 + 0.85 * t ** 1.35 + 0.06 * math.sin(t * math.pi * 3)

def make_mesh(name, verts, faces, uvs):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    uvl = me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices:
            uvl.data[li].uv = uvs[me.loops[li].vertex_index]
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for p in me.polygons: p.use_smooth = True
    return ob

root = bpy.data.objects.new('vortex', None); bpy.context.collection.objects.link(root)

# 1) 바람 띠: 깔때기를 따라 감아 오르는 리본 (u: 길이, v: 폭)
def ribbon(name, phase, turns, width, rscale, tilt, segs=160):
    verts, uvs, faces = [], [], []
    for i in range(segs + 1):
        t = i / segs
        a = phase + t * turns * math.pi * 2
        r = funnel_r(t) * rscale
        y = t * H
        w = width * (0.35 + 0.65 * math.sin(math.pi * min(1, t * 1.15)))  # 양 끝이 가늘게
        nx, nz = math.cos(a), math.sin(a)
        # 리본은 바깥쪽으로 살짝 누운 채 위아래 폭을 가짐
        for s in (-1, 1):
            rr = r + s * w * tilt
            verts.append((nx * rr, nz * rr, y + s * w))
            uvs.append((t, (s + 1) / 2))
    for i in range(segs):
        a0 = i * 2
        faces.append((a0, a0 + 2, a0 + 3, a0 + 1))
    ob = make_mesh(name, verts, faces, uvs); ob.parent = root
    return ob

ribbon('vortex_band_0', 0.0, 2.6, 0.16, 1.00, 0.35)
ribbon('vortex_band_1', math.pi * 0.5, 2.3, 0.12, 0.86, 0.5)
ribbon('vortex_band_2', math.pi * 1.0, 2.9, 0.18, 1.10, 0.25)
ribbon('vortex_band_3', math.pi * 1.5, 2.1, 0.10, 0.72, 0.6)
ribbon('vortex_band_4', math.pi * 0.25, 3.3, 0.07, 1.22, 0.3)
ribbon('vortex_band_5', math.pi * 1.25, 1.8, 0.09, 0.60, 0.4)

# 2) 깔때기 껍질 (줄무늬가 흘러갈 바탕)
def shell(name, rscale, segs_a=64, segs_h=24):
    verts, uvs, faces = [], [], []
    for j in range(segs_h + 1):
        t = j / segs_h
        r = funnel_r(t) * rscale
        for i in range(segs_a + 1):
            a = i / segs_a * math.pi * 2
            verts.append((math.cos(a) * r, math.sin(a) * r, t * H))
            uvs.append((i / segs_a, t))
    W = segs_a + 1
    for j in range(segs_h):
        for i in range(segs_a):
            a = j * W + i
            faces.append((a, a + 1, a + W + 1, a + W))
    ob = make_mesh(name, verts, faces, uvs); ob.parent = root
    return ob
shell('vortex_shell_outer', 1.05)
shell('vortex_shell_inner', 0.62)

# 3) 바닥 소용돌이: 나선 팔 4개가 있는 원판 (u: 각도 흐름, v: 반경)
def base(name, arms=4, segs=96, rings=10, R=1.9):
    verts, uvs, faces = [], [], []
    for j in range(rings + 1):
        v = j / rings
        r = 0.15 + v * R
        for i in range(segs + 1):
            u = i / segs
            a = u * math.pi * 2
            verts.append((math.cos(a) * r, math.sin(a) * r, 0.0))
            uvs.append((u, v))
    W = segs + 1
    for j in range(rings):
        for i in range(segs):
            a = j * W + i
            faces.append((a, a + 1, a + W + 1, a + W))
    ob = make_mesh(name, verts, faces, uvs); ob.parent = root
    return ob
base('vortex_base')

# 미리보기용 발광 재질
def emit(col, strength):
    m = bpy.data.materials.new('glow'); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*col, 1); e.inputs['Strength'].default_value = strength
    tr = nt.nodes.new('ShaderNodeBsdfTransparent'); mx = nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value = 0.6
    nt.links.new(tr.outputs[0], mx.inputs[1]); nt.links.new(e.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], o.inputs[0])
    m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
    return m
mb = emit((1.0, 0.55, 0.8), 3); ms = emit((1.0, 0.7, 0.9), 0.8)
for ob in root.children:
    ob.data.materials.append(ms if 'shell' in ob.name or 'base' in ob.name else mb)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, 'vortex.blend'))
print('saved', out)
