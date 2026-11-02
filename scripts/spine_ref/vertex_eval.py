#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
工單 15 · T3 — 獨立頂點位置／UV／頂點色評估器（Python）。

從 skel_parsed（T1）＋ atlas（atlas_parser，獨立解析）＋ anim_eval（T2 骨骼世界變換）
逐 slot 算出：
  · region attachment：四角世界頂點（offset）＋ UV（含 rotate 90）
  · mesh attachment：worldVertices（含 deform、weighted）＋ UV（regionUVs 映射到頁 rect，含 rotate）
  · 頂點色：sk × slot × att（straight），再依頁家族分流得「應該的 8-bit byte」：
      - official 頁（含 multiply/screen 之官方頁）：rgb→G2L 三項式後 round（alpha 不 G2L）
      - MX Standard 頁：直通 round（不 G2L）
    G2L 常數取自 Output13 spec §C.1（編譯 ESSL）：0.305306017/0.682171106/0.0125228781 的
    冪近似由 app.js GAMMA_TO_LINEAR 決定；本班用 app.js:457 的同式做「應該值」。
  · 頁家族查 Output13/data/spine_material_census.json（頁名→shader）。

用法：
    python3 vertex_eval.py <skel_parsed.json> <atlas.json> <census_lobby.json> <anim> <t> <out.json> [--skin NAME]
輸出與 runtime_dump_core.js 同 schema（slots[].attachment.vertices/uvs/triangles + straightVertexColor + expectedByteColor）。
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import anim_eval as A  # noqa: E402

# app.js:457 GAMMA_TO_LINEAR（class sRGB，與 runtime 同源同式）
def gamma_to_linear(x):
    return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4

# 遊戲真值 G2L＝UnityCG GammaToLinearSpace fast-path（編譯 ESSL official_skeleton_gles3.glsl:45-52）。
# 完整運算：t = x*(0.3053·x+0.68217)+0.0125228；result = t·x  → 三次式
#   = x³·0.305306017 + x²·0.682171106 + x·0.0125228781  （x=0.5→0.2149，正是 sRGB G2L）
def gamma_to_linear_game_poly(x):
    x = max(x, 0.0)
    return x * (x * (x * 0.305306017 + 0.682171106) + 0.0125228781)

# app.js night14 packSpineSlotColor：vcG2lActive 且 official/multiply → pow G2L；mx → 直通
def runtime_byte(straight, fam, parent_tint=None):
    r, g, b, a = straight
    if parent_tint is not None:
        r *= (parent_tint & 0xFF) / 255
        g *= ((parent_tint >> 8) & 0xFF) / 255
        b *= ((parent_tint >> 16) & 0xFF) / 255
    if fam == 'mx':
        R, G, B = (round(max(v, 0) * 255) for v in (r, g, b))
    else:  # official / multiply / None(保守) → pow G2L
        R, G, B = (round(gamma_to_linear(max(v, 0)) * 255) for v in (r, g, b))
    A = round(a * 255)
    return [min(255, max(0, R)), min(255, max(0, G)), min(255, max(0, B)), min(255, max(0, A))]

# 遊戲真值 byte：official→poly G2L；MX→直通
def game_byte(straight, fam):
    r, g, b, a = straight
    if fam == 'mx':
        R, G, B = (round(max(v, 0) * 255) for v in (r, g, b))
    else:
        R, G, B = (round(gamma_to_linear_game_poly(max(v, 0)) * 255) for v in (r, g, b))
    return [min(255, max(0, R)), min(255, max(0, G)), min(255, max(0, B)), min(255, max(0, round(a * 255)))]

# runtime 家族路由來源＝night14 spine_page_family.json（app.js:473）
def runtime_family_of(page_family_table, page_name, mixed_default):
    """page_name＝png 檔名；回傳 'official'|'mx'|'multiply'|None。"""
    if not page_family_table:
        return None
    if page_name and page_name in page_family_table.get('pages', {}):
        return page_family_table['pages'][page_name]
    return page_family_table.get('default_family')


def find_region(atlas_regions, name, page_hint=None):
    """attachment.path／name → atlas region。找不到回 None（runtime 會 throw；本班記 UNRESOLVED）。"""
    for r in atlas_regions:
        if r['name'] == name:
            return r
    return None


def fam_from_page(census_pages, page_name):
    """回傳 'official' | 'mx' | 'other'。census_pages: [{material_name, shader, ...}]。
    以貼圖 main_tex.name 對應 page_name（atlas page 名＝png 檔名）。"""
    for pg in census_pages:
        mt = pg.get('main_tex') or {}
        if mt.get('name') == page_name or pg.get('material_name', '').endswith('_' + page_name.replace('.png', '')):
            sh = pg.get('shader', '')
            if 'MX Standard' in sh:
                return 'mx'
            if sh == 'Spine/Skeleton':
                return 'official'
            return 'other'
    return None


def expected_bytes(straight, fam):
    r, g, b, a = straight
    if fam == 'mx':
        rb = (min(255, max(0, round(r * 255))), min(255, max(0, round(g * 255))), min(255, max(0, round(b * 255))))
    else:  # official / multiply / 未知：G2L（保守＝app.js 行為）
        rb = tuple(min(255, max(0, round(gamma_to_linear(max(v, 0.0)) * 255))) for v in (r, g, b))
    ab = min(255, max(0, round(a * 255)))
    return list(rb) + [ab]


def region_uvs(reg):
    """TS RegionAttachment.updateRegion（degrees 90 分支）＋ offset 8 頂點。"""
    return reg


def compute_region_verts(att, reg, bone):
    """回傳 (worldVerts[8], uvs[8])，照 TS RegionAttachment.updateRegion + computeWorldVertices。"""
    width, height = att['width'], att['height']
    scX, scY = att['scaleX'], att['scaleY']
    x, y = att['x'], att['y']
    rotation = att['rotation']
    # regionScaleX/Y（offset 語意）
    regionScaleX = width / reg['originalWidth'] * scX if reg['originalWidth'] else scX
    regionScaleY = height / reg['originalHeight'] * scY if reg['originalHeight'] else scY
    localX = -width / 2 * scX + reg['offsetX'] * regionScaleX
    localY = -height / 2 * scY + reg['offsetY'] * regionScaleY
    localX2 = localX + reg['width'] * regionScaleX
    localY2 = localY + reg['height'] * regionScaleY
    radians = rotation * A.DEG_RAD
    cos, sin = math.cos(radians), math.sin(radians)
    lxc = localX * cos + x
    lxs = localX * sin
    lyc = localY * cos + y
    lys = localY * sin
    lx2c = localX2 * cos + x
    lx2s = localX2 * sin
    ly2c = localY2 * cos + y
    ly2s = localY2 * sin
    offset = [lxc - lys, lyc + lxs,      # br
              lxc - ly2s, ly2c + lxs,    # bl
              lx2c - ly2s, ly2c + lx2s,  # ul
              lx2c - lys, lyc + lx2s]    # ur
    u, v, u2, v2 = reg['u'], reg['v'], reg['u2'], reg['v2']
    if reg['degrees'] == 90:
        uvs = [u2, v2, u, v2, u, v, u2, v]
    else:
        uvs = [u, v2, u, v, u2, v, u2, v2]
    a, b, c, d = bone.a, bone.b, bone.c, bone.d
    wx, wy = bone.worldX, bone.worldY
    # 4 點（br, bl, ul, ur）＝bone.world × offset
    world = []
    for i in range(0, 8, 2):
        ox, oy = offset[i], offset[i + 1]
        world.extend([ox * a + oy * b + wx, ox * c + oy * d + wy])
    return world, uvs


def compute_mesh_uvs(att, reg):
    """MeshAttachment.updateRegion：regionUVs 映射到頁 rect，含 rotate 90/180/270。"""
    regionUVs = att['regionUVs']
    pw, ph = reg['page_size']
    u, v = reg['u'], reg['v']
    deg = reg['degrees']
    out = [0.0] * len(regionUVs)
    n = len(regionUVs)
    if deg == 90:
        uu = u - (reg['originalHeight'] - reg['offsetY'] - reg['height']) / pw
        vv = v - (reg['originalWidth'] - reg['offsetX'] - reg['width']) / ph
        w = reg['originalHeight'] / pw
        h = reg['originalWidth'] / ph
        for i in range(0, n, 2):
            out[i] = uu + regionUVs[i + 1] * w
            out[i + 1] = vv + (1 - regionUVs[i]) * h
        return out
    if deg == 180:
        uu = u - (reg['originalWidth'] - reg['offsetX'] - reg['width']) / pw
        vv = v - reg['offsetY'] / ph
        w = reg['originalWidth'] / pw
        h = reg['originalHeight'] / ph
        for i in range(0, n, 2):
            out[i] = uu + (1 - regionUVs[i]) * w
            out[i + 1] = vv + (1 - regionUVs[i + 1]) * h
        return out
    if deg == 270:
        uu = u - reg['offsetY'] / pw
        vv = v - reg['offsetX'] / ph
        w = reg['originalHeight'] / pw
        h = reg['originalWidth'] / ph
        for i in range(0, n, 2):
            out[i] = uu + (1 - regionUVs[i + 1]) * w
            out[i + 1] = vv + regionUVs[i] * h
        return out
    # 0
    uu = u - reg['offsetX'] / pw
    vv = v - (reg['originalHeight'] - reg['offsetY'] - reg['height']) / ph
    w = reg['originalWidth'] / pw
    h = reg['originalHeight'] / ph
    for i in range(0, n, 2):
        out[i] = uu + regionUVs[i] * w
        out[i + 1] = vv + regionUVs[i + 1] * h
    return out


def compute_weighted_world_verts(att, slot, sk_bones):
    """VertexAttachment.computeWorldVertices 通用版（deform 為偏移）。"""
    bones = att.get('bones')
    verts = att['vertices']
    deform = slot.deform if slot.deform else []
    wvl = att['worldVerticesLength']
    if not bones:
        src = deform if len(deform) > 0 else verts
        bone = slot.bone
        x, y = bone.worldX, bone.worldY
        a, b, c, d = bone.a, bone.b, bone.c, bone.d
        out = []
        for v in range(0, wvl, 2):
            vx, vy = src[v], src[v + 1]
            out.extend([vx * a + vy * b + x, vx * c + vy * d + y])
        return out
    # weighted
    out = []
    v = 0
    b_idx = 0
    f_idx = 0
    total = wvl // 2
    while len(out) < wvl:
        wx = wy = 0.0
        bn = bones[v]
        v += 1
        for _ in range(bn):
            bi = bones[v]
            v += 1
            bo = sk_bones[bi]
            if deform:
                vx = verts[b_idx] + deform[f_idx]
                vy = verts[b_idx + 1] + deform[f_idx + 1]
            else:
                vx = verts[b_idx]
                vy = verts[b_idx + 1]
            weight = verts[b_idx + 2]
            wx += (vx * bo.a + vy * bo.b + bo.worldX) * weight
            wy += (vx * bo.c + vy * bo.d + bo.worldY) * weight
            b_idx += 3
            f_idx += 2
        out.extend([wx, wy])
    return out


def main():
    args = sys.argv[1:]
    if len(args) < 6 or '--skin' in args and len(args) < 7:
        print(__doc__)
        sys.exit(2)
    pj, aj, cj, anim_name, t_str, out_path = args[:6]
    skin_name = None
    if '--skin' in args:
        skin_name = args[args.index('--skin') + 1]
    t = float(t_str)
    skel_data = json.load(open(pj))
    atlas = json.load(open(aj))
    census = json.load(open(cj)) if os.path.exists(cj) else {'pages': []}
    lobby_key = census.get('lobby') or os.path.basename(cj).replace('.json', '')
    # runtime 家族路由（night14 spine_page_family.json）——若 repo 有就載入
    # 預設相對本檔（scripts/spine_ref/ → repo 根），可用 BA_SPINE_PAGE_FAMILY 覆寫
    _repo = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    pf_path = os.environ.get('BA_SPINE_PAGE_FAMILY',
                             os.path.join(_repo, 'assets', 'data', 'spine_page_family.json'))
    pf_table = None
    if os.path.exists(pf_path):
        try:
            pf_table = json.load(open(pf_path)).get('lobbies', {}).get(lobby_key)
        except Exception:
            pf_table = None
    atlas_regions = atlas['regions']
    sk = A.build_skeleton(skel_data, skin_name)
    sk.get_attachment = lambda si, nm: A.skeleton_get_attachment(sk, si, nm)
    anim = skel_data['animations'].get(anim_name)
    if anim is None:
        print('animation not found', anim_name, file=sys.stderr)
        sys.exit(3)
    sk.set_to_setup_pose()
    A.apply_timelines(sk, anim, t)
    sk.update_world_transform(0)

    # region 名 → atlas region（含 attachment.path）
    regions_by_name = {r['name']: r for r in atlas_regions}
    out_slots = []
    unresolved = []
    for s in sk.slots:
        att = s.attachment
        rec = {'name': s.data['name'], 'bone': s.bone.data['name'],
               'blendMode': s.data['blendMode'], 'color': list(s.color),
               'skeletonColor': [1.0, 1.0, 1.0, 1.0],
               'attachmentColor': list(att['color']) if att and 'color' in att else None,
               'attachmentName': s.data['attachmentName'],
               'currentAttachment': att['name'] if att else None,
               'straightVertexColor': None, 'attachment': None}
        if att is None:
            out_slots.append(rec)
            continue
        # straight vertex color
        ac = att.get('color', [1, 1, 1, 1])
        straight = [ac[0] * s.color[0], ac[1] * s.color[1], ac[2] * s.color[2], ac[3] * s.color[3]]
        rec['straightVertexColor'] = straight
        reg = regions_by_name.get(att.get('path') or att['name'])
        if reg is None and att['type'] in ('region', 'mesh'):
            unresolved.append((s.data['name'], att['name'], att.get('path')))
        page = reg['page'] if reg else None
        fam = fam_from_page(census.get('pages', []), page) if page else None   # 資料推導（本班独立）
        rec['page'] = page
        rec['family'] = fam
        # runtime 家族路由（night14 spine_page_family.json）＋兩套 byte（pow vs 遊戲 poly）
        fam_rt = runtime_family_of(pf_table, page, None) if page else None
        rec['runtimeFamily'] = fam_rt
        rec['familyMatch'] = (fam == fam_rt)
        rec['expectedByteColor'] = expected_bytes(straight, fam) if fam else None
        rec['runtimeByte'] = runtime_byte(straight, fam_rt)
        rec['gameByte'] = game_byte(straight, fam if fam else 'official')
        # 幾何
        geo = {'name': att['name'], 'type': att['type']}
        if att['type'] == 'region' and reg is not None:
            wv, uvs = compute_region_verts(att, reg, s.bone)
            geo['worldVerticesLength'] = 8
            geo['vertices'] = wv
            geo['uvs'] = uvs
            rec['attachment'] = geo
        elif att['type'] == 'mesh' and reg is not None:
            geo['type'] = 'mesh-weighted' if att.get('bones') else 'mesh'
            geo['worldVerticesLength'] = att['worldVerticesLength']
            geo['vertices'] = compute_weighted_world_verts(att, s, sk.bones)
            geo['uvs'] = compute_mesh_uvs(att, reg)
            geo['triangles'] = att.get('triangles')
            rec['attachment'] = geo
        elif att['type'] == 'path':
            geo['worldVerticesLength'] = att['worldVerticesLength']
            geo['vertices'] = compute_weighted_world_verts(att, s, sk.bones)
            rec['attachment'] = geo
        elif att['type'] == 'clipping':
            geo['worldVerticesLength'] = att['worldVerticesLength']
            geo['vertices'] = compute_weighted_world_verts(att, s, sk.bones)
            geo['endSlotIndex'] = att.get('endSlotIndex')
            rec['attachment'] = geo
        else:
            rec['attachment'] = geo
        out_slots.append(rec)
    result = {'meta': {'skel': pj, 'atlas': aj, 'animation': anim_name, 't': t, 'skin': skin_name,
                       'evaluator': 'vertex_eval.py (independent)', 'duration': anim['duration'],
                       'unresolved_regions': unresolved[:50]},
              'bones': [{'name': b.data['name'], 'world': {'x': b.worldX, 'y': b.worldY,
                         'a': b.a, 'b': b.b, 'c': b.c, 'd': b.d}} for b in sk.bones],
              'slots': out_slots,
              'drawOrder': [s.data['name'] for s in sk.drawOrder]}
    with open(out_path, 'w') as f:
        json.dump(result, f, ensure_ascii=False)
    print(f'written {out_path} slots={len(out_slots)} unresolved_regions={len(unresolved)}')


if __name__ == '__main__':
    main()
