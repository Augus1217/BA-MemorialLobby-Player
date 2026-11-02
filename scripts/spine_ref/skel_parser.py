#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
工單 15 · T1 — 獨立 spine 4.2 binary (.skel) 解析器（Python 實作）。

規格來源：spine 4.2 binary 官方格式（對照 spine-core 4.2.119 SkeletonBinary.js 逐節實作，
但程式碼為獨立 Python 重寫，不 import 也不呼叫 runtime）——解析結果用來當「資料說應該
是多少」的獨立參考值，與 runtime（spine-pixi-v8 4.2.119）實際算出的中間值對照。

用途：
    python3 skel_parser.py <in.skel> [out.json]
    python3 skel_parser.py --summary <in.skel>        # 印 T1 驗收四問

輸出 JSON 結構（工單 §2.T1）：
    { meta, strings, bones, slots, ik, transform, path, physics,
      skins: { <skin>: { <slotIndex>: { <attachment>: {...} } } },
      events, animations: { <name>: { duration, timeline_count, timelines: [...] } } }
"""
import json
import struct
import sys

# --- 常數（SkeletonBinary.js 尾端） ---
BONE_ROTATE, BONE_TRANSLATE, BONE_TRANSLATEX, BONE_TRANSLATEY = 0, 1, 2, 3
BONE_SCALE, BONE_SCALEX, BONE_SCALEY, BONE_SHEAR, BONE_SHEARX, BONE_SHEARY = 4, 5, 6, 7, 8, 9
BONE_INHERIT = 10
SLOT_ATTACHMENT, SLOT_RGBA, SLOT_RGB, SLOT_RGBA2, SLOT_RGB2, SLOT_ALPHA = 0, 1, 2, 3, 4, 5
ATTACHMENT_DEFORM, ATTACHMENT_SEQUENCE = 0, 1
PATH_POSITION, PATH_SPACING, PATH_MIX = 0, 1, 2
PHYSICS_INERTIA, PHYSICS_STRENGTH, PHYSICS_DAMPING = 0, 1, 2
PHYSICS_MASS, PHYSICS_WIND, PHYSICS_GRAVITY, PHYSICS_MIX, PHYSICS_RESET = 4, 5, 6, 7, 8
CURVE_LINEAR, CURVE_STEPPED, CURVE_BEZIER = 0, 1, 2
ATTACHMENT_TYPES = {0: 'region', 1: 'boundingbox', 2: 'mesh', 3: 'linkedmesh', 4: 'path', 5: 'point', 6: 'clipping'}
POSITION_MODES = ['Fixed', 'Percent']
SPACING_MODES = ['Length', 'Fixed', 'Percent', 'Proportional']
ROTATE_MODES = ['Tangent', 'Chain', 'ChainScale']
INHERIT_MODES = ['normal', 'onlyTranslation', 'noRotationOrReflection', 'noScale', 'noScaleOrReflection']
SEQUENCE_MODES = ['hold', 'once', 'loop', 'pingpong']


class BinaryInput:
    """spine BinaryInput 的 Python 對應（varint / utf-8 字串 / LE float32）。"""

    def __init__(self, data: bytes):
        self.data = data
        self.idx = 0
        self.strings = []

    def byte(self) -> int:  # signed
        v = struct.unpack_from('<b', self.data, self.idx)[0]
        self.idx += 1
        return v

    def ubyte(self) -> int:
        v = self.data[self.idx]
        self.idx += 1
        return v

    def boolean(self) -> bool:
        return self.byte() != 0

    def int32(self) -> int:
        # spine BinaryInput 用 DataView.getInt32(idx)＝**big-endian**（未給 littleEndian）
        v = struct.unpack_from('>i', self.data, self.idx)[0]
        self.idx += 4
        return v

    def float32(self) -> float:
        v = struct.unpack_from('>f', self.data, self.idx)[0]
        self.idx += 4
        return v

    def varint(self, optimize_positive=True) -> int:
        b = self.ubyte()
        result = b & 0x7F
        shift = 7
        while b & 0x80:
            b = self.ubyte()
            result |= (b & 0x7F) << shift
            shift += 7
        if optimize_positive:
            return result
        return (result >> 1) ^ -(result & 1)

    def string_ref(self):
        i = self.varint()
        return None if i == 0 else self.strings[i - 1]

    def string(self):
        n = self.varint()
        if n == 0:
            return None
        if n == 1:
            return ''
        n -= 1
        raw = self.data[self.idx:self.idx + n]
        self.idx += n
        return raw.decode('utf-8')

    def float_array(self, n, scale=1.0):
        return [self.float32() * scale for _ in range(n)]

    def short_array(self, n):
        return [self.varint() for _ in range(n)]


def rgba8888(v: int):
    return [((v >> 24) & 0xFF) / 255.0, ((v >> 16) & 0xFF) / 255.0, ((v >> 8) & 0xFF) / 255.0, (v & 0xFF) / 255.0]


def rgb888(v: int):
    return [((v >> 16) & 0xFF) / 255.0, ((v >> 8) & 0xFF) / 255.0, (v & 0xFF) / 255.0]


def read_sequence(inp: BinaryInput):
    return {'index': inp.varint(), 'start': inp.varint(), 'digits': inp.varint(), 'setupIndex': inp.varint()}


def read_vertices(inp: BinaryInput, scale, weighted):
    vertex_count = inp.varint()
    if vertex_count > len(inp.data):
        raise ValueError(f'vertex_count 爆量={vertex_count} @{inp.idx}——解析器漂移，拒吃 RAM')
    if not weighted:
        return {'vertices': inp.float_array(vertex_count * 2, scale), 'bones': None, 'count': vertex_count}
    weights, bones = [], []
    for _ in range(vertex_count):
        bone_count = inp.varint()
        bones.append(bone_count)
        for _ in range(bone_count):
            bones.append(inp.varint())
            weights.extend([inp.float32() * scale, inp.float32() * scale, inp.float32()])
    return {'vertices': weights, 'bones': bones, 'count': vertex_count}


def read_attachment(inp: BinaryInput, skel, slot_index, name, nonessential, scale, linked_meshes):
    flags = inp.ubyte()
    name2 = inp.string_ref() if (flags & 8) else name
    ttype = flags & 0b111
    base = {'type': ATTACHMENT_TYPES[ttype], 'name': name2}
    if ttype == 0:  # region
        path = inp.string_ref() if (flags & 16) else None
        color = inp.int32() if (flags & 32) else 0xFFFFFFFF
        sequence = read_sequence(inp) if (flags & 64) else None
        rotation = inp.float32() if (flags & 128) else 0.0
        x, y, scaleX, scaleY, width, height = (inp.float32() for _ in range(6))
        base.update({
            'path': path if path is not None else name2,
            'color': rgba8888(color), 'sequence': sequence,
            'rotation': rotation, 'x': x * scale, 'y': y * scale,
            'scaleX': scaleX, 'scaleY': scaleY,
            'width': width * scale, 'height': height * scale,
        })
        return base
    if ttype == 1:  # bounding box
        verts = read_vertices(inp, scale, bool(flags & 16))
        base.update({'vertices': verts['vertices'], 'bones': verts['bones'], 'worldVerticesLength': verts['count'] * 2})
        if nonessential:
            base['color'] = rgba8888(inp.int32())
        return base
    if ttype == 2:  # mesh
        path = inp.string_ref() if (flags & 16) else name2
        color = inp.int32() if (flags & 32) else 0xFFFFFFFF
        sequence = read_sequence(inp) if (flags & 64) else None
        hull_length = inp.varint()
        verts = read_vertices(inp, scale, bool(flags & 128))
        uvs = inp.float_array(verts['count'] * 2, 1)
        # runtime: readShortArray(input, (vertices.length - hullLength - 2) * 3)，vertices.length＝float 長度＝count*2
        triangles = inp.short_array((verts['count'] * 2 - hull_length - 2) * 3)
        edges, width, height = [], 0.0, 0.0
        if nonessential:
            edges = inp.short_array(inp.varint())
            width, height = inp.float32(), inp.float32()
        base.update({
            'path': path if path is not None else name2,
            'color': rgba8888(color), 'sequence': sequence,
            'hullLength': hull_length * 2,
            'vertices': verts['vertices'], 'bones': verts['bones'],
            'worldVerticesLength': verts['count'] * 2,
            'triangles': triangles, 'regionUVs': uvs,
            'edges': edges, 'width': width * scale, 'height': height * scale,
        })
        return base
    if ttype == 3:  # linked mesh
        path = inp.string_ref() if (flags & 16) else name2
        color = inp.int32() if (flags & 32) else 0xFFFFFFFF
        sequence = read_sequence(inp) if (flags & 64) else None
        inherit_timelines = bool(flags & 128)
        skin_index = inp.varint()
        parent = inp.string_ref()
        width = height = 0.0
        if nonessential:
            width, height = inp.float32(), inp.float32()
        base.update({
            'path': path, 'color': rgba8888(color), 'sequence': sequence,
            'inheritTimelines': inherit_timelines, 'skinIndex': skin_index,
            'parent': parent, 'width': width * scale, 'height': height * scale,
        })
        linked_meshes.append((skin_index, slot_index, parent))
        return base
    if ttype == 4:  # path
        closed = bool(flags & 16)
        constant_speed = bool(flags & 32)
        verts = read_vertices(inp, scale, bool(flags & 64))
        # runtime: lengths 數＝vertices.length / 6（float 長度）＝count*2/6
        lengths = [inp.float32() * scale for _ in range(verts['count'] * 2 // 6)]
        base.update({
            'closed': closed, 'constantSpeed': constant_speed,
            'vertices': verts['vertices'], 'bones': verts['bones'],
            'worldVerticesLength': verts['count'] * 2, 'lengths': lengths,
        })
        if nonessential:
            base['color'] = rgba8888(inp.int32())
        return base
    if ttype == 5:  # point
        rotation, x, y = inp.float32(), inp.float32(), inp.float32()
        base.update({'rotation': rotation, 'x': x * scale, 'y': y * scale})
        if nonessential:
            base['color'] = rgba8888(inp.int32())
        return base
    if ttype == 6:  # clipping
        end_slot_index = inp.varint()
        verts = read_vertices(inp, scale, bool(flags & 16))
        base.update({
            'endSlotIndex': end_slot_index,
            'vertices': verts['vertices'], 'bones': verts['bones'],
            'worldVerticesLength': verts['count'] * 2,
        })
        if nonessential:
            base['color'] = rgba8888(inp.int32())
        return base
    raise ValueError(f'未知 attachment type {ttype} @ {inp.idx}')


def read_skin(inp: BinaryInput, skel, default_skin, nonessential, scale, linked_meshes):
    if default_skin:
        slot_count = inp.varint()
        if slot_count == 0:
            return None
        skin = {'name': 'default', 'bones': [], 'constraints': [], 'attachments': {}}
    else:
        skin_name = inp.string()
        skin = {'name': skin_name, 'color': None, 'bones': [], 'constraints': [], 'attachments': {}}
        if nonessential:
            skin['color'] = rgba8888(inp.int32())
        skin['bones'] = [inp.varint() for _ in range(inp.varint())]
        for _ in range(inp.varint()):
            skin['constraints'].append({'ik': inp.varint()})
        for _ in range(inp.varint()):
            skin['constraints'].append({'transform': inp.varint()})
        for _ in range(inp.varint()):
            skin['constraints'].append({'path': inp.varint()})
        for _ in range(inp.varint()):
            skin['constraints'].append({'physics': inp.varint()})
        slot_count = inp.varint()
    for _ in range(slot_count):
        slot_index = inp.varint()
        atts = skin['attachments'].setdefault(str(slot_index), {})
        for _ in range(inp.varint()):
            name = inp.string_ref()
            att = read_attachment(inp, skel, slot_index, name, nonessential, scale, linked_meshes)
            atts[name] = att
    return skin


def set_bezier(inp: BinaryInput, beziers: dict, frame, value, time1, time2, v1, v2, scale):
    """spine setBezier：把貝茲曲線以 0.03 步長取樣成 9 段折線。
    樣本依讀入順序存進 beziers[str(seq)]；seq 同時是取樣時的查表鍵（與 runtime 的
    curves 陣列連續儲存一一對應：value k 用 base+k）。"""
    cx1, cy1, cx2, cy2 = inp.float32(), inp.float32() * scale, inp.float32(), inp.float32() * scale
    tmpx = (time1 - cx1 * 2 + cx2) * 0.03
    tmpy = (v1 - cy1 * 2 + cy2) * 0.03
    dddx = ((cx1 - cx2) * 3 - time1 + time2) * 0.006
    dddy = ((cy1 - cy2) * 3 - v1 + v2) * 0.006
    ddx = tmpx * 2 + dddx
    ddy = tmpy * 2 + dddy
    dx = (cx1 - time1) * 0.3 + tmpx + dddx * 0.16666667
    dy = (cy1 - v1) * 0.3 + tmpy + dddy * 0.16666667
    x = time1 + dx
    y = v1 + dy
    pts = []
    for _ in range(9):
        pts.extend([x, y])
        dx += ddx
        dy += ddy
        ddx += dddx
        ddy += dddy
        x += dx
        y += dy
    beziers[str(len(beziers))] = {'frame': frame, 'value': value, 'pts': pts}


def read_bezier(inp: BinaryInput, beziers: dict, frame, value, time1, time2, v1, v2, scale):
    """讀 4 個控制點數值並建 bezier 樣本（供只有時間軸語意的 deform 用：值必讀、樣本可丟）。"""
    set_bezier(inp, beziers, frame, value, time1, time2, v1, v2, scale)


def read_timeline_n(inp: BinaryInput, n_values, scale, frame_last):
    """CurveTimeline1/2 的讀法（1 或 2 個值通道）。
    curves[f]：'linear' / 'stepped' / {'type':'bezier','base':N}；value k 用 beziers[str(base+k)]。"""
    times, values = [], [[] for _ in range(n_values)]
    curves = []
    beziers = {}
    t = inp.float32()
    vs = [inp.float32() * scale for _ in range(n_values)]
    frame = 0
    while True:
        times.append(t)
        for k in range(n_values):
            values[k].append(vs[k])
        if frame == frame_last:
            break
        t2 = inp.float32()
        vs2 = [inp.float32() * scale for _ in range(n_values)]
        c = inp.ubyte()
        if c == CURVE_STEPPED:
            curves.append('stepped')
        elif c == CURVE_BEZIER:
            base = len(beziers)
            for k in range(n_values):
                set_bezier(inp, beziers, frame, k, t, t2, vs[k], vs2[k], scale)
            curves.append({'type': 'bezier', 'base': base})
        else:
            curves.append('linear')
        t, vs = t2, vs2
        frame += 1
    return {'times': times, 'values': values, 'curves': curves, 'beziers': beziers}


def read_color_timeline(inp: BinaryInput, n_channels, frame_last):
    """slot 色彩 timeline（RGBA/RGB/RGBA2/RGB2/ALPHA）：每幀 time(float) + n×ubyte/255。
    幀間 curve byte：stepped / bezier（控制點＝n×4 個 float，值域 scale=1）。"""
    times, values = [], [[] for _ in range(n_channels)]
    curves = []
    beziers = {}
    t = inp.float32()
    vs = [inp.ubyte() / 255.0 for _ in range(n_channels)]
    frame = 0
    while True:
        times.append(t)
        for k in range(n_channels):
            values[k].append(vs[k])
        if frame == frame_last:
            break
        t2 = inp.float32()
        vs2 = [inp.ubyte() / 255.0 for _ in range(n_channels)]
        c = inp.ubyte()
        if c == CURVE_STEPPED:
            curves.append('stepped')
        elif c == CURVE_BEZIER:
            base = len(beziers)
            for k in range(n_channels):
                set_bezier(inp, beziers, frame, k, t, t2, vs[k], vs2[k], 1)
            curves.append({'type': 'bezier', 'base': base})
        else:
            curves.append('linear')
        t, vs = t2, vs2
        frame += 1
    return {'times': times, 'values': values, 'curves': curves, 'beziers': beziers}


def parse_animation(inp: BinaryInput, skel, name, scale, sink: bool = False):
    """sink=True：summary 輕量模式——照讀位元組但丟掉 timeline 明細（記憶體減量）。"""
    import os
    dbg = os.environ.get('BA15_DEBUG')
    tl_counts = {'slot': 0, 'bone': 0, 'ik': 0, 'transform': 0, 'path': 0, 'physics': 0, 'deform': 0, 'sequence': 0}
    timelines = []

    max_dur = [0.0]

    def track(kind, **kw):
        key = 'slot' if kind.startswith('slot') else kind.split('_')[0]
        tl_counts[key] = tl_counts.get(key, 0) + 1
        # 每條 timeline 的尾端時間（frames/times 的最後一筆）
        tail = 0.0
        if 'times' in kw and kw['times']:
            tail = kw['times'][-1]
        elif 'frames' in kw and kw['frames']:
            tail = kw['frames'][-1].get('time', 0.0) if isinstance(kw['frames'][-1], dict) else 0.0
        if tail > max_dur[0]:
            max_dur[0] = tail
        if not sink:
            kw['kind'] = kind
            timelines.append(kw)

    inp.varint()  # timeline 總數（冗餘）
    # Slot timelines
    for _ in range(inp.varint()):
        slot_index = inp.varint()
        for _ in range(inp.varint()):
            tt = inp.ubyte()
            frame_count = inp.varint()
            if frame_count > len(inp.data):
                raise ValueError(f'frame_count 爆量={frame_count}（檔案僅 {len(inp.data)} bytes）'
                                 f' tt={tt} @{inp.idx}——解析器漂移，拒吃 RAM')
            frame_last = frame_count - 1
            if tt == SLOT_ATTACHMENT:
                frames = []
                for _ in range(frame_count):
                    t = inp.float32()
                    att = inp.string_ref()
                    frames.append({'time': t, 'attachment': att})
                track('slot_attachment', slot=slot_index, frames=frames)
            elif tt == SLOT_RGBA:
                inp.varint()  # bezierCount
                d = read_color_timeline(inp, 4, frame_last)
                track('slot_rgba', slot=slot_index, **d)
            elif tt == SLOT_RGB:
                inp.varint()  # bezierCount
                d = read_color_timeline(inp, 3, frame_last)
                track('slot_rgb', slot=slot_index, **d)
            elif tt == SLOT_RGBA2:
                inp.varint()  # bezierCount
                d = read_color_timeline(inp, 7, frame_last)
                track('slot_rgba2', slot=slot_index, **d)
            elif tt == SLOT_RGB2:
                inp.varint()  # bezierCount
                d = read_color_timeline(inp, 6, frame_last)
                track('slot_rgb2', slot=slot_index, **d)
            elif tt == SLOT_ALPHA:
                inp.varint()  # bezierCount
                d = read_color_timeline(inp, 1, frame_last)
                track('slot_alpha', slot=slot_index, **d)
            else:
                raise ValueError(f'未知 slot timeline type {tt} @ {inp.idx}')
    # Bone timelines
    for _ in range(inp.varint()):
        bone_index = inp.varint()
        for _ in range(inp.varint()):
            bt = inp.ubyte()
            frame_count = inp.varint()
            if frame_count > len(inp.data):
                raise ValueError(f'frame_count 爆量={frame_count} @{inp.idx}——解析器漂移，拒吃 RAM')
            if bt == BONE_INHERIT:
                frames = []
                for _ in range(frame_count):
                    t = inp.float32()
                    frames.append({'time': t, 'inherit': INHERIT_MODES[inp.ubyte()]})
                track('bone_inherit', bone=bone_index, frames=frames)
                continue
            bezier_count = inp.varint()
            n, sc = {BONE_ROTATE: (1, 1), BONE_TRANSLATE: (2, scale), BONE_TRANSLATEX: (1, scale),
                     BONE_TRANSLATEY: (1, scale), BONE_SCALE: (2, 1), BONE_SCALEX: (1, 1),
                     BONE_SCALEY: (1, 1), BONE_SHEAR: (2, 1), BONE_SHEARX: (1, 1), BONE_SHEARY: (1, 1)}[bt]
            kind = {BONE_ROTATE: 'bone_rotate', BONE_TRANSLATE: 'bone_translate', BONE_TRANSLATEX: 'bone_translatex',
                    BONE_TRANSLATEY: 'bone_translatey', BONE_SCALE: 'bone_scale', BONE_SCALEX: 'bone_scalex',
                    BONE_SCALEY: 'bone_scaley', BONE_SHEAR: 'bone_shear', BONE_SHEARX: 'bone_shearx',
                    BONE_SHEARY: 'bone_sheary'}[bt]
            d = read_timeline_n(inp, n, sc, frame_count - 1)
            track(kind, bone=bone_index, **d)
    # IK
    for _ in range(inp.varint()):
        index = inp.varint()
        frame_count = inp.varint()
        if frame_count > len(inp.data):
            raise ValueError(f'frame_count 爆量={frame_count} @{inp.idx}——解析器漂移，拒吃 RAM')
        frame_last = frame_count - 1
        bezier_count = inp.varint()
        flags = inp.ubyte()
        t = inp.float32()
        mix = (inp.float32() if (flags & 2) else 1.0) if (flags & 1) else 0.0
        softness = inp.float32() * scale if (flags & 4) else 0.0
        bend_dir = 1 if (flags & 8) else -1
        compress = bool(flags & 16)
        stretch = bool(flags & 32)
        times, mixes, softnesses, curves, beziers = [t], [mix], [softness], [], {}
        # 每幀的 bend/compress/stretch（runtime frames ENTRIES=6：time,mix,soft,bend,compress,stretch）
        bends = [bend_dir]
        compresses = [1 if compress else 0]
        stretches = [1 if stretch else 0]
        frame = 0
        while True:
            if frame == frame_last:
                break
            flags = inp.ubyte()
            t2 = inp.float32()
            mix2 = (inp.float32() if (flags & 2) else 1.0) if (flags & 1) else 0.0
            soft2 = inp.float32() * scale if (flags & 4) else 0.0
            bends.append(1 if (flags & 8) else -1)
            compresses.append(1 if (flags & 16) else 0)
            stretches.append(1 if (flags & 32) else 0)
            if flags & 64:
                curves.append('stepped')
            elif flags & 128:
                base = len(beziers)
                set_bezier(inp, beziers, frame, 0, t, t2, mix, mix2, 1)
                set_bezier(inp, beziers, frame, 1, t, t2, softness, soft2, scale)
                curves.append({'type': 'bezier', 'base': base})
            else:
                curves.append('linear')
            times.append(t2)
            mixes.append(mix2)
            softnesses.append(soft2)
            t, mix, softness = t2, mix2, soft2
            frame += 1
        track('ik', constraint=index, times=times, values=[mixes, softnesses, bends, compresses, stretches],
              curves=curves, beziers=beziers)
    # Transform
    for _ in range(inp.varint()):
        index = inp.varint()
        frame_count = inp.varint()
        if frame_count > len(inp.data):
            raise ValueError(f'frame_count 爆量={frame_count} @{inp.idx}——解析器漂移，拒吃 RAM')
        frame_last = frame_count - 1
        inp.varint()  # bezierCount
        t = inp.float32()
        vals = [inp.float32() for _ in range(6)]
        times, vlist, curves, beziers = [t], [list(vals)], [], {}
        bezier_i = 0
        frame = 0
        while True:
            if frame == frame_last:
                break
            t2 = inp.float32()
            vals2 = [inp.float32() for _ in range(6)]
            c = inp.ubyte()
            if c == CURVE_STEPPED:
                curves.append('stepped')
            elif c == CURVE_BEZIER:
                base = len(beziers)
                for k in range(6):
                    set_bezier(inp, beziers, frame, k, t, t2, vals[k], vals2[k], 1)
                curves.append({'type': 'bezier', 'base': base})
            else:
                curves.append('linear')
            times.append(t2)
            vlist.append(vals2)
            t, vals = t2, vals2
            frame += 1
        # 轉通道主序（與 read_timeline_n/read_color_timeline 一致，供 multi_channel_value 使用）
        vals_cm = [[row[k] for row in vlist] for k in range(6)]
        track('transform', constraint=index, times=times, values=vals_cm, curves=curves, beziers=beziers)
    # Path
    for _ in range(inp.varint()):
        index = inp.varint()
        data = skel['path'][index]
        for _ in range(inp.varint()):
            pt = inp.ubyte()
            frame_count = inp.varint()
            if frame_count > len(inp.data):
                raise ValueError(f'frame_count 爆量={frame_count} @{inp.idx}——解析器漂移，拒吃 RAM')
            inp.varint()  # bezierCount
            if pt == PATH_MIX:
                frame_last = frame_count - 1
                t = inp.float32()
                vals = [inp.float32() for _ in range(3)]
                times, vlist, curves, beziers = [t], [list(vals)], [], {}
                frame = 0
                while True:
                    if frame == frame_last:
                        break
                    t2 = inp.float32()
                    vals2 = [inp.float32() for _ in range(3)]
                    c = inp.ubyte()
                    if c == CURVE_STEPPED:
                        curves.append('stepped')
                    elif c == CURVE_BEZIER:
                        base = len(beziers)
                        for k in range(3):
                            set_bezier(inp, beziers, frame, k, t, t2, vals[k], vals2[k], 1)
                        curves.append({'type': 'bezier', 'base': base})
                    else:
                        curves.append('linear')
                    times.append(t2)
                    vlist.append(vals2)
                    t, vals = t2, vals2
                    frame += 1
                vals_cm = [[row[k] for row in vlist] for k in range(3)]
                track('path_mix', constraint=index, times=times, values=vals_cm, curves=curves, beziers=beziers)
            else:
                sc = scale if ((pt == PATH_POSITION and data['positionMode'] == 'Fixed') or
                               (pt == PATH_SPACING and data['spacingMode'] in ('Length', 'Fixed'))) else 1
                kind = 'path_position' if pt == PATH_POSITION else 'path_spacing'
                d = read_timeline_n(inp, 1, sc, frame_count - 1)
                track(kind, constraint=index, **d)
    # Physics
    for _ in range(inp.varint()):
        index = inp.varint() - 1
        for _ in range(inp.varint()):
            pt = inp.ubyte()
            frame_count = inp.varint()
            if frame_count > len(inp.data):
                raise ValueError(f'frame_count 爆量={frame_count} @{inp.idx}——解析器漂移，拒吃 RAM')
            if pt == PHYSICS_RESET:
                frames = [{'time': inp.float32()} for _ in range(frame_count)]
                track('physics_reset', constraint=index, frames=frames)
                continue
            inp.varint()  # bezierCount
            kind = {PHYSICS_INERTIA: 'physics_inertia', PHYSICS_STRENGTH: 'physics_strength',
                    PHYSICS_DAMPING: 'physics_damping', PHYSICS_MASS: 'physics_mass',
                    PHYSICS_WIND: 'physics_wind', PHYSICS_GRAVITY: 'physics_gravity',
                    PHYSICS_MIX: 'physics_mix'}[pt]
            d = read_timeline_n(inp, 1, 1, frame_count - 1)
            track(kind, constraint=index, **d)
    # Deform / Sequence
    for _ in range(inp.varint()):
        skin_index = inp.varint()
        skin = skel['skins'][skin_index]
        for _ in range(inp.varint()):
            slot_index = inp.varint()
            for _ in range(inp.varint()):
                attachment_name = inp.string_ref()
                att_type = inp.ubyte()
                frame_count = inp.varint()
                if frame_count > len(inp.data):
                    raise ValueError(f'frame_count 爆量={frame_count} @{inp.idx}——解析器漂移，拒吃 RAM')
                frame_last = frame_count - 1
                if att_type == ATTACHMENT_DEFORM:
                    inp.varint()  # bezierCount
                    times, deforms, curves = [], [], []
                    frame = 0
                    t = inp.float32()  # 首幀時間（runtime：迴圈外讀一次，之後用上一輪 time2）
                    while True:
                        end = inp.varint()
                        if end > len(inp.data):
                            raise ValueError(f'deform end 爆量={end} @{inp.idx}——解析器漂移')
                        if end == 0:
                            deform = None  # 全 zero（weighted）或 setup（unweighted）
                        else:
                            start = inp.varint()
                            vals = [inp.float32() * scale for _ in range(end)]
                            deform = {'start': start, 'values': vals}
                        times.append(t)
                        deforms.append(deform)
                        if frame == frame_last:
                            break
                        t2 = inp.float32()
                        c = inp.ubyte()
                        curves.append('stepped' if c == CURVE_STEPPED else ('bezier' if c == CURVE_BEZIER else 'linear'))
                        if c == CURVE_BEZIER:
                            # deform 的 bezier 只有時間軸（0→1 的 t 取樣曲線）：4 個控制點必讀、樣本即棄
                            read_bezier(inp, {}, frame, 0, t, t2, 0, 1, 1)
                        t = t2
                        frame += 1
                    track('deform', skin=skin_index, slot=slot_index, attachment=attachment_name,
                          times=times, deforms=deforms, curves=curves)
                else:  # sequence
                    frames = []
                    for _ in range(frame_count):
                        t = inp.float32()
                        mode_and_index = inp.int32()
                        frames.append({'time': t, 'mode': SEQUENCE_MODES[mode_and_index & 0xF],
                                       'index': mode_and_index >> 4, 'delay': inp.float32()})
                    track('sequence', skin=skin_index, slot=slot_index, attachment=attachment_name, frames=frames)
    # Draw order
    draw_order_count = inp.varint()
    if draw_order_count > 0:
        slot_count = len(skel['slots'])
        frames = []
        for _ in range(draw_order_count):
            t = inp.float32()
            offset_count = inp.varint()
            if offset_count > len(inp.data):
                raise ValueError(f'drawOrder offset_count 爆量={offset_count} @{inp.idx}——解析器漂移')
            unchanged = []
            original_index = 0
            draw_order = [-1] * slot_count   # runtime: drawOrder[originalIndex+offset]=originalIndex（位置→setup索引）
            for _ in range(offset_count):
                slot_index = inp.varint()
                while original_index != slot_index:
                    unchanged.append(original_index)
                    original_index += 1
                offset = inp.varint()
                pos = original_index + offset
                if 0 <= pos < slot_count:
                    draw_order[pos] = original_index
                original_index += 1
            while original_index < slot_count:
                unchanged.append(original_index)
                original_index += 1
            ui = len(unchanged)
            for ii in range(slot_count - 1, -1, -1):
                if draw_order[ii] == -1:
                    ui -= 1
                    draw_order[ii] = unchanged[ui]
            frames.append({'time': t, 'drawOrder': draw_order})
        track('draworder', frames=frames)
    # Events
    event_count = inp.varint()
    if event_count > 0:
        frames = []
        for _ in range(event_count):
            t = inp.float32()
            ev_index = inp.varint()
            ev = {'time': t, 'event': ev_index,
                  'intValue': inp.varint(False), 'floatValue': inp.float32(), 'stringValue': inp.string()}
            if ev['stringValue'] is None:
                ev['stringValue'] = skel['events'][ev_index]['stringValue']
            if skel['events'][ev_index]['audioPath']:
                ev['volume'] = inp.float32()
                ev['balance'] = inp.float32()
            frames.append(ev)
        track('event', frames=frames)
    duration = max_dur[0]
    total_count = sum(tl_counts.values())
    return {'name': name, 'duration': duration, 'timeline_count': total_count,
            'counts': {k: v for k, v in tl_counts.items() if v}, 'timelines': timelines}


def parse_skel(path: str, store_timelines: bool = True) -> dict:
    """store_timelines=False：summary 用輕量模式——動畫只存 name/duration/timeline_count/counts，
    不存 timeline 明細（大檔可省數 GB dict 記憶體）。"""
    data = open(path, 'rb').read()
    inp = BinaryInput(data)
    scale = 1.0
    low, high = inp.int32(), inp.int32()
    version = inp.string()
    meta = {'file': path, 'hash': f'{high:08x}{low:08x}', 'version': version,
            'x': inp.float32(), 'y': inp.float32(), 'width': inp.float32(), 'height': inp.float32(),
            'referenceScale': inp.float32() * scale}
    nonessential = inp.boolean()
    if nonessential:
        meta['fps'] = inp.float32()
        meta['imagesPath'] = inp.string()
        meta['audioPath'] = inp.string()
    strings = []
    for _ in range(inp.varint()):
        strings.append(inp.string())
    inp.strings = strings
    skel = {'meta': meta, 'strings': strings,
            'bones': [], 'slots': [], 'ik': [], 'transform': [], 'path': [], 'physics': [],
            'skins': [], 'events': [], 'animations': {}}
    # Bones
    for i in range(inp.varint()):
        name = inp.string()
        parent = None if i == 0 else inp.varint()
        b = {'index': i, 'name': name, 'parent': parent,
             'rotation': inp.float32(), 'x': inp.float32() * scale, 'y': inp.float32() * scale,
             'scaleX': inp.float32(), 'scaleY': inp.float32(),
             'shearX': inp.float32(), 'shearY': inp.float32(),
             'length': inp.float32() * scale, 'inherit': INHERIT_MODES[inp.ubyte()],
             'skinRequired': inp.boolean()}
        if nonessential:
            b['color'] = rgba8888(inp.int32())
            b['icon'] = inp.string()
            b['visible'] = inp.boolean()
        skel['bones'].append(b)
    # Slots
    for i in range(inp.varint()):
        slot_name = inp.string()
        bone_index = inp.varint()
        s = {'index': i, 'name': slot_name, 'bone': bone_index,
             'color': rgba8888(inp.int32())}
        dark = inp.int32()
        s['darkColor'] = rgb888(dark) if dark != -1 else None
        s['attachmentName'] = inp.string_ref()
        s['blendMode'] = ['normal', 'additive', 'multiply', 'screen'][inp.varint()]
        if nonessential:
            s['visible'] = inp.boolean()
        skel['slots'].append(s)
    # IK
    for _ in range(inp.varint()):
        name = inp.string()
        c = {'name': name, 'order': inp.varint(),
             'bones': [inp.varint() for _ in range(inp.varint())],
             'target': inp.varint()}
        flags = inp.ubyte()
        c['skinRequired'] = bool(flags & 1)
        c['bendDirection'] = 1 if (flags & 2) else -1
        c['compress'] = bool(flags & 4)
        c['stretch'] = bool(flags & 8)
        c['uniform'] = bool(flags & 16)
        c['mix'] = (inp.float32() if (flags & 64) else 1.0) if (flags & 32) else 0.0
        c['softness'] = inp.float32() * scale if (flags & 128) else 0.0
        skel['ik'].append(c)
    # Transform
    for _ in range(inp.varint()):
        name = inp.string()
        c = {'name': name, 'order': inp.varint(),
             'bones': [inp.varint() for _ in range(inp.varint())],
             'target': inp.varint()}
        flags = inp.ubyte()
        c['skinRequired'] = bool(flags & 1)
        c['local'] = bool(flags & 2)
        c['relative'] = bool(flags & 4)
        c['offsetRotation'] = inp.float32() if (flags & 8) else 0.0
        c['offsetX'] = inp.float32() * scale if (flags & 16) else 0.0
        c['offsetY'] = inp.float32() * scale if (flags & 32) else 0.0
        c['offsetScaleX'] = inp.float32() if (flags & 64) else 0.0
        c['offsetScaleY'] = inp.float32() if (flags & 128) else 0.0
        flags = inp.ubyte()
        c['offsetShearY'] = inp.float32() if (flags & 1) else 0.0
        c['mixRotate'] = inp.float32() if (flags & 2) else 0.0
        c['mixX'] = inp.float32() if (flags & 4) else 0.0
        c['mixY'] = inp.float32() if (flags & 8) else 0.0
        c['mixScaleX'] = inp.float32() if (flags & 16) else 0.0
        c['mixScaleY'] = inp.float32() if (flags & 32) else 0.0
        c['mixShearY'] = inp.float32() if (flags & 64) else 0.0
        skel['transform'].append(c)
    # Path
    for _ in range(inp.varint()):
        name = inp.string()
        c = {'name': name, 'order': inp.varint(), 'skinRequired': inp.boolean(),
             'bones': [inp.varint() for _ in range(inp.varint())],
             'target': inp.varint()}
        flags = inp.ubyte()
        c['positionMode'] = POSITION_MODES[flags & 1]
        c['spacingMode'] = SPACING_MODES[(flags >> 1) & 3]
        c['rotateMode'] = ROTATE_MODES[(flags >> 3) & 3]
        c['offsetRotation'] = inp.float32() if (flags & 128) else 0.0
        c['position'] = inp.float32()
        if c['positionMode'] == 'Fixed':
            c['position'] *= scale
        c['spacing'] = inp.float32()
        if c['spacingMode'] in ('Length', 'Fixed'):
            c['spacing'] *= scale
        c['mixRotate'] = inp.float32()
        c['mixX'] = inp.float32()
        c['mixY'] = inp.float32()
        skel['path'].append(c)
    # Physics
    for _ in range(inp.varint()):
        name = inp.string()
        c = {'name': name, 'order': inp.varint(), 'bone': inp.varint()}
        flags = inp.ubyte()
        c['skinRequired'] = bool(flags & 1)
        c['x'] = inp.float32() if (flags & 2) else 0.0
        c['y'] = inp.float32() if (flags & 4) else 0.0
        c['rotate'] = inp.float32() if (flags & 8) else 0.0
        c['scaleX'] = inp.float32() if (flags & 16) else 0.0
        c['shearX'] = inp.float32() if (flags & 32) else 0.0
        c['limit'] = (inp.float32() if (flags & 64) else 5000.0) * scale
        c['step'] = 1 / inp.ubyte()
        c['inertia'] = inp.float32()
        c['strength'] = inp.float32()
        c['damping'] = inp.float32()
        c['massInverse'] = inp.float32() if (flags & 128) else 1.0
        c['wind'] = inp.float32()
        c['gravity'] = inp.float32()
        flags = inp.ubyte()
        for bit, key in [(1, 'inertiaGlobal'), (2, 'strengthGlobal'), (4, 'dampingGlobal'),
                         (8, 'massGlobal'), (16, 'windGlobal'), (32, 'gravityGlobal'), (64, 'mixGlobal')]:
            if flags & bit:
                c[key] = True
        c['mix'] = inp.float32() if (flags & 128) else 1.0
        skel['physics'].append(c)
    # Skins（default 先）
    linked_meshes = []
    default_skin = read_skin(inp, skel, True, nonessential, scale, linked_meshes)
    if default_skin:
        skel['skins'].append(default_skin)
    for _ in range(inp.varint()):
        skin = read_skin(inp, skel, False, nonessential, scale, linked_meshes)
        if skin is None:
            raise ValueError('readSkin 回 None（非 default skin 不允許）')
        skel['skins'].append(skin)
    skel['linkedMeshes'] = []
    for skin_index, slot_index, parent_name in linked_meshes:
        skel['linkedMeshes'].append({'skin': skin_index, 'slot': slot_index, 'parent': parent_name})
    # Events
    for _ in range(inp.varint()):
        name = inp.string()
        e = {'name': name, 'intValue': inp.varint(False), 'floatValue': inp.float32(),
             'stringValue': inp.string(), 'audioPath': inp.string()}
        if e['audioPath']:
            e['volume'] = inp.float32()
            e['balance'] = inp.float32()
        skel['events'].append(e)
    # Animations
    for _ in range(inp.varint()):
        anim_name = inp.string()
        if store_timelines:
            skel['animations'][anim_name] = parse_animation(inp, skel, anim_name, scale)
        else:
            # 輕量：照樣消費位元組，但丟掉明細（只留 duration/count）
            skip = {'n': 0}
            a = parse_animation(inp, skel, anim_name, scale, sink=True)
            skel['animations'][anim_name] = {'name': anim_name, 'duration': a['duration'],
                                             'timeline_count': a['timeline_count'], 'counts': a['counts']}
    if inp.idx != len(data):
        meta['trailing_bytes'] = len(data) - inp.idx
    return skel


def peak_mb() -> float:
    import resource
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    flags = {a for a in sys.argv[1:] if a.startswith('--')}
    if not args:
        print(__doc__)
        sys.exit(2)
    skel = parse_skel(args[0], store_timelines=('--summary' not in flags))
    if '--summary' in flags:
        # T1 驗收四問：root setup rotation / slot 數 / Idle_01 timeline 數 / physics 條數
        root = skel['bones'][0]
        idle = skel['animations'].get('Idle_01')
        print(f"version={skel['meta']['version']} hash={skel['meta']['hash']}")
        print(f"bones={len(skel['bones'])} root={root['name']!r} rootRotation={root['rotation']}")
        print(f"slots={len(skel['slots'])} ik={len(skel['ik'])} transform={len(skel['transform'])} "
              f"path={len(skel['path'])} physics={len(skel['physics'])}")
        print(f"animations={len(skel['animations'])} idle01_timelines={idle['timeline_count'] if idle else 'N/A'} "
              f"idle01_duration={idle['duration'] if idle else 'N/A'}")
        print(f"skinDefaultSlots={list(skel['skins'][0]['attachments'].keys()) if skel['skins'] else '[]'}")
        names = sorted(skel['animations'])
        print(f"animation_names={names[:8]}{'...' if len(names) > 8 else ''}")
        return
    out = args[1] if len(args) > 1 else (args[0].rsplit('.', 1)[0] + '.parsed.json')
    with open(out, 'w') as f:
        json.dump(skel, f, ensure_ascii=False, separators=(',', ':'))
    import os
    print(f'written {out} ({os.path.getsize(out)} bytes, peak RSS {peak_mb():.0f} MB)')


if __name__ == '__main__':
    main()
