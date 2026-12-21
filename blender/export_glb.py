"""mollang.blend → mollang.glb (게임용). 툰/외곽선은 게임 엔진 쪽 셰이더가 담당하므로
여기서는 기본 색(Principled BSDF)만 남기고, 외곽선 모디파이어는 끄고 내보냅니다.
실행: blender -b mollang.blend -P export_glb.py -- <출력 .glb 경로> [최상위 오브젝트 이름, 기본 Mollang]"""
import bpy, sys
args = sys.argv[sys.argv.index('--') + 1:]
out = args[0]
ROOT = args[1] if len(args) > 1 else 'Mollang'  # 내보낼 최상위 오브젝트 이름
for m in bpy.data.materials:
    if not m.use_nodes:
        continue
    nt = m.node_tree
    pbr = nt.nodes.get('GLTF_PBR')
    for n in list(nt.nodes):
        if n.type == 'OUTPUT_MATERIAL':
            nt.nodes.remove(n)
    if pbr:
        o = nt.nodes.new('ShaderNodeOutputMaterial'); o.target = 'ALL'
        nt.links.new(pbr.outputs[0], o.inputs['Surface'])
        o.is_active_output = True
for ob in bpy.data.objects:
    for md in ob.modifiers:
        if md.type == 'SOLIDIFY':
            md.show_viewport = False; md.show_render = False
        if md.type == 'SUBSURF':
            md.levels = min(md.levels, 1)  # 게임용은 한 단계만 (부드러움은 셰이더가 보완)
    if ob.type == 'MESH':
        # 외곽선 재질 슬롯 제거
        while len(ob.data.materials) > 1 and ob.data.materials[-1] and ob.data.materials[-1].get('is_outline'):
            ob.data.materials.pop()
bpy.ops.object.select_all(action='DESELECT')
# ROOT: 이름 하나, 쉼표로 여러 개, 또는 'prop_*' 처럼 접두사
names = [n for n in ROOT.split(',') if n]
roots = [o for o in bpy.data.objects if any(o.name == n or (n.endswith('*') and o.name.startswith(n[:-1])) for n in names)]
for root in roots:
    for ob in [root, *root.children_recursive]:
        ob.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True,
                          export_extras=True, export_yup=True, export_cameras=False, export_lights=False)
print('exported', out)
