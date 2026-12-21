"""몰랑이와 소품이 함께 쓰는 Blender 툰 재질·외곽선 도우미."""
import bpy, math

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

def outline_material(line=None):
    m = bpy.data.materials.new('Outline')
    m.use_nodes = True
    nt = m.node_tree
    em = nt.nodes['Principled BSDF']
    nt.nodes.remove(em)
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Color'].default_value = (*srgb_to_lin(line or PAL['line']), 1)
    nt.links.new(e.outputs[0], nt.nodes['Material Output'].inputs['Surface'])
    m.use_backface_culling = True
    m['is_outline'] = True
    return m

