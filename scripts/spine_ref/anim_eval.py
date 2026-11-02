#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
工單 15 · T2 — 獨立動畫取樣器（Python）。

給定 T1 的 skel_parsed JSON ＋ 動畫名 ＋ 時間 t，獨立算出每根骨骼的世界變換
（ax..ashearY、a/b/c/d、worldX/worldY）與 slot 狀態（color/attachment/deform/drawOrder）。

公式逐一翻譯自 spine 官方格式語義（CurveTimeline/TranslateTimeline/… 的 apply），
參考實作＝spine-core 4.2.119 dist（只作為格式說明，本檔不 import、不執行它）。
語意固定：單動畫、alpha=1、MixBlend.setup、MixDirection.mixIn、loop（t %= duration）、
Physics.none（physics 約束在 none 下為 no-op——PhysicsConstraint.js:88 case Physics.none return）。

用法：
    python3 anim_eval.py <skel_parsed.json> <animation> <t> <out.json> [--skin NAME]

輸出 JSON：
  {meta, bones:[{name,parent,local:{...},world:{x,y,a,b,c,d}}], slots:[...], drawOrder:[...]}
"""
import json
import math
import sys

# spine-core 4.2.119 Utils.js:159 MathUtils.PI = 3.1415927（float32 π），degRad=PI/180。
# 參考值必須用同款常數，否則 T5 量到的是「我們的精度選擇」而非「演算法差異」。
# 遊戲端（spine-unity C#）PI 是否相同＝T7/T9 獨立項（本檔對照的是 runtime 同款）。
_MATH_PI = 3.1415927  # spine-core MathUtils.PI
DEG_RAD = _MATH_PI / 180.0
RAD_DEG = 180.0 / _MATH_PI
# 約束求解／三角函式一律用 runtime 同款 degRad 折角；純幾何（atan2）不受影響。

# Inherit 模式（BoneData.js）：0 Normal 1 OnlyTranslation 2 NoRotationOrReflection 3 NoScale 4 NoScaleOrReflection
# timeline 資料型別（Animation.js）
MIX_BLEND_SETUP = 0
MIX_DIRECTION_MIXIN = 0


def signum(x):
    return (x > 0) - (x < 0)


# ---------- timeline 取樣核心 ----------

def search(frames_times, target, entries):
    """Timeline.search：回傳「幀索引」i，使 times[i] <= target（i 為 interleaved 起點 ÷ entries）。"""
    n = len(frames_times)
    i = 0
    for j in range(1, n):
        if frames_times[j] > target:
            return j - 1
    return n - 1


def search1(frames_times, target):
    n = len(frames_times)
    for i in range(1, n):
        if frames_times[i] > target:
            return i - 1
    return n - 1


def _bezier_interp(pts, x0, y0, x_next, y_next, time):
    """getBezierValue 的主體：pts＝9 段折線 [x0,y0,...,x8,y8]（18 值），
    x0,y0＝前 key 的 time/value；x_next,y_next＝後 key。"""
    if pts[0] > time:
        return y0 + (time - x0) / (pts[0] - x0) * (pts[1] - y0)
    i = 2
    while i < 18:
        if pts[i] >= time:
            x = pts[i - 2]
            y = pts[i - 1]
            return y + (time - x) / (pts[i] - x) * (pts[i + 1] - y)
        i += 2
    x = pts[16]
    y = pts[17]
    return y + (time - x) / (x_next - x) * (y_next - y)


def get_bezier_value(tl, time, frame, value_idx):
    """getBezierValue：value_idx＝通道（0-based）。"""
    curves = tl['curves']
    c = curves[frame]
    base = c['base']
    pts = tl['beziers'][str(base + value_idx)]['pts']
    times = tl['times']
    vals = tl['values'][value_idx]
    entries = 1 if len(vals) else 1
    # entries＝每幀 float 數；times 為獨立陣列，frame+1 即下一幀
    x0 = times[frame]
    y0 = vals[frame]
    x_next = times[frame + 1]
    y_next = vals[frame + 1]
    return _bezier_interp(pts, x0, y0, x_next, y_next, time)


def get_curve_value(tl, time):
    """CurveTimeline1.getCurveValue（單通道）。"""
    times = tl['times']
    vals = tl['values'][0]
    frame = search(times, time, 1)
    c = tl['curves'][frame]
    if c == 'linear':
        before = times[frame]
        v = vals[frame]
        return v + (time - before) / (times[frame + 1] - before) * (vals[frame + 1] - v)
    if c == 'stepped':
        return vals[frame]
    return get_bezier_value(tl, time, frame, 0)


def get_relative_value(tl, time, blend, current, setup):
    """CurveTimeline1.getRelativeValue（alpha=1，blend=setup）。"""
    times = tl['times']
    if time < times[0]:
        if blend == MIX_BLEND_SETUP:
            return setup
        return current
    value = get_curve_value(tl, time)
    if blend == MIX_BLEND_SETUP:
        return setup + value
    return current + value


def get_absolute_value(tl, time, blend, current, setup):
    times = tl['times']
    if time < times[0]:
        if blend == MIX_BLEND_SETUP:
            return setup
        return current
    value = get_curve_value(tl, time)
    if blend == MIX_BLEND_SETUP:
        return setup + (value - setup)
    return current + (value - current)


def get_scale_value(tl, time, blend, current, setup):
    """CurveTimeline1.getScaleValue（alpha=1, direction=mixIn）。"""
    times = tl['times']
    if time < times[0]:
        if blend == MIX_BLEND_SETUP:
            return setup
        return current
    value = get_curve_value(tl, time) * setup
    if blend == MIX_BLEND_SETUP:
        # alpha==1 → 非 add：value（runtime：if alpha==1 { if add... ; return value; }）
        return value
    return value


def get_curve_percent(tl, time, frame):
    """CurveTimeline.getCurvePercent（DeformTimeline 單通道時間軸曲線）。"""
    c = tl['curves'][frame]
    times = tl['times']
    if c == 'linear':
        x = times[frame]
        return (time - x) / (times[frame + 1] - x)
    if c == 'stepped':
        return 0.0
    base = c['base']
    pts = tl['beziers'][str(base)]['pts']
    if pts[0] > time:
        x = times[frame]
        return pts[1] * (time - x) / (pts[0] - x)
    i = 2
    while i < 18:
        if pts[i] >= time:
            x = pts[i - 2]
            y = pts[i - 1]
            return y + (time - x) / (pts[i] - x) * (pts[i + 1] - y)
        i += 2
    x = pts[16]
    y = pts[17]
    return y + (1 - y) * (time - x) / (times[frame + 1] - x)


def multi_channel_value(tl, time, n_channels):
    """CurveTimeline2 / 多通道（translate/scale/shear/rgba...）：逐通道取樣。"""
    times = tl['times']
    frame = search(times, time, 1)
    c = tl['curves'][frame]
    out = []
    for k in range(n_channels):
        vals = tl['values'][k]
        if c == 'linear':
            before = times[frame]
            v = vals[frame]
            out.append(v + (time - before) / (times[frame + 1] - before) * (vals[frame + 1] - v))
        elif c == 'stepped':
            out.append(vals[frame])
        else:
            out.append(get_bezier_value(tl, time, frame, k))
    return out


# ---------- 骨骼 / 約束模型 ----------

class Bone:
    def __init__(self, data, index, parent, skeleton):
        self.data = data
        self.index = index
        self.parent = parent
        self.children = []
        if parent:
            parent.children.append(self)
        self.skeleton = skeleton
        self.x = data['x']
        self.y = data['y']
        self.rotation = data['rotation']
        self.scaleX = data['scaleX']
        self.scaleY = data['scaleY']
        self.shearX = data['shearX']
        self.shearY = data['shearY']
        self.inherit = INHERIT[data['inherit']]
        self.a = 0.0
        self.b = 0.0
        self.c = 0.0
        self.d = 0.0
        self.worldX = 0.0
        self.worldY = 0.0
        self.ax = 0.0
        self.ay = 0.0
        self.arotation = 0.0
        self.ascaleX = 0.0
        self.ascaleY = 0.0
        self.ashearX = 0.0
        self.ashearY = 0.0
        self.active = True
        self.sorted = False

    def set_to_setup_pose(self):
        d = self.data
        self.x = d['x']
        self.y = d['y']
        self.rotation = d['rotation']
        self.scaleX = d['scaleX']
        self.scaleY = d['scaleY']
        self.shearX = d['shearX']
        self.shearY = d['shearY']
        self.inherit = INHERIT[d['inherit']]

    def is_active(self):
        b = self
        while b is not None:
            if not b.active:
                return False
            b = b.parent
        return True

    def update_world_transform_with(self, x, y, rotation, scaleX, scaleY, shearX, shearY):
        """Bone.updateWorldTransformWith（SkeletonBinary 對應 TS Bone.js:210-330）。"""
        self.ax = x
        self.ay = y
        self.arotation = rotation
        self.ascaleX = scaleX
        self.ascaleY = scaleY
        self.ashearX = shearX
        self.ashearY = shearY
        parent = self.parent
        sk = self.skeleton
        if parent is None:  # root
            sx, sy = sk.scaleX, sk.scaleY
            rx = (rotation + shearX) * DEG_RAD
            ry = (rotation + 90 + shearY) * DEG_RAD
            self.a = math.cos(rx) * scaleX * sx
            self.b = math.cos(ry) * scaleY * sx
            self.c = math.sin(rx) * scaleX * sy
            self.d = math.sin(ry) * scaleY * sy
            self.worldX = x * sx + sk.x
            self.worldY = y * sy + sk.y
            return
        pa, pb, pc, pd = parent.a, parent.b, parent.c, parent.d
        self.worldX = pa * x + pb * y + parent.worldX
        self.worldY = pc * x + pd * y + parent.worldY
        if self.inherit == 0:  # Normal
            rx = (rotation + shearX) * DEG_RAD
            ry = (rotation + 90 + shearY) * DEG_RAD
            la = math.cos(rx) * scaleX
            lb = math.cos(ry) * scaleY
            lc = math.sin(rx) * scaleX
            ld = math.sin(ry) * scaleY
            self.a = pa * la + pb * lc
            self.b = pa * lb + pb * ld
            self.c = pc * la + pd * lc
            self.d = pc * lb + pd * ld
            return
        if self.inherit == 1:  # OnlyTranslation
            rx = (rotation + shearX) * DEG_RAD
            ry = (rotation + 90 + shearY) * DEG_RAD
            self.a = math.cos(rx) * scaleX
            self.b = math.cos(ry) * scaleY
            self.c = math.sin(rx) * scaleX
            self.d = math.sin(ry) * scaleY
        elif self.inherit == 2:  # NoRotationOrReflection
            sx = 1 / sk.scaleX
            sy = 1 / sk.scaleY
            pa *= sx
            pc *= sy
            s = pa * pa + pc * pc
            if s > 0.0001:
                s = abs(pa * pd * sy - pb * sx * pc) / s
                pb = pc * s
                pd = pa * s
                prx = math.atan2(pc, pa) * RAD_DEG
            else:
                pa = 0
                pc = 0
                prx = 90 - math.atan2(pd, pb) * RAD_DEG
            rx = (rotation + shearX - prx) * DEG_RAD
            ry = (rotation + shearY - prx + 90) * DEG_RAD
            la = math.cos(rx) * scaleX
            lb = math.cos(ry) * scaleY
            lc = math.sin(rx) * scaleX
            ld = math.sin(ry) * scaleY
            self.a = pa * la - pb * lc
            self.b = pa * lb - pb * ld
            self.c = pc * la + pd * lc
            self.d = pc * lb + pd * ld
        else:  # NoScale / NoScaleOrReflection
            rotation *= DEG_RAD
            cos = math.cos(rotation)
            sin = math.sin(rotation)
            za = (pa * cos + pb * sin) / sk.scaleX
            zc = (pc * cos + pd * sin) / sk.scaleY
            s = math.sqrt(za * za + zc * zc)
            if s > 0.00001:
                s = 1 / s
            za *= s
            zc *= s
            s = math.sqrt(za * za + zc * zc)
            if self.inherit == 3 and (pa * pd - pb * pc < 0) != (sk.scaleX < 0 != sk.scaleY < 0):
                s = -s
            rotation = math.pi / 2 + math.atan2(zc, za)
            zb = math.cos(rotation) * s
            zd = math.sin(rotation) * s
            shearX *= DEG_RAD
            shearY = (90 + shearY) * DEG_RAD
            la = math.cos(shearX) * scaleX
            lb = math.cos(shearY) * scaleY
            lc = math.sin(shearX) * scaleX
            ld = math.sin(shearY) * scaleY
            self.a = za * la + zb * lc
            self.b = za * lb + zb * ld
            self.c = zc * la + zd * lc
            self.d = zc * lb + zd * ld
        self.a *= sk.scaleX
        self.b *= sk.scaleX
        self.c *= sk.scaleY
        self.d *= sk.scaleY

    def update(self, physics):
        self.update_world_transform_with(self.ax, self.ay, self.arotation,
                                         self.ascaleX, self.ascaleY, self.ashearX, self.ashearY)

    def update_applied_transform(self):
        """Bone.updateAppliedTransform（約束修改 a/b/c/d 後反推 ax..）。"""
        parent = self.parent
        sk = self.skeleton
        if parent is None:
            self.ax = self.worldX - sk.x
            self.ay = self.worldY - sk.y
            self.arotation = math.atan2(self.c, self.a) * RAD_DEG
            self.ascaleX = math.sqrt(self.a * self.a + self.c * self.c)
            self.ascaleY = math.sqrt(self.b * self.b + self.d * self.d)
            self.ashearX = 0
            self.ashearY = math.atan2(self.a * self.b + self.c * self.d,
                                      self.a * self.d - self.b * self.c) * RAD_DEG
            return
        pa, pb, pc, pd = parent.a, parent.b, parent.c, parent.d
        pid = 1 / (pa * pd - pb * pc)
        ia, ib, ic, id = pd * pid, pb * pid, pc * pid, pa * pid
        dx = self.worldX - parent.worldX
        dy = self.worldY - parent.worldY
        self.ax = dx * ia - dy * ib
        self.ay = dy * id - dx * ic
        if self.inherit == 1:  # OnlyTranslation
            ra, rb, rc, rd = self.a, self.b, self.c, self.d
        else:
            if self.inherit == 2:  # NoRotationOrReflection
                s = abs(pa * pd - pb * pc) / (pa * pa + pc * pc)
                pb = -pc * sk.scaleX * s / sk.scaleY
                pd = pa * sk.scaleY * s / sk.scaleX
                pid = 1 / (pa * pd - pb * pc)
                ia = pd * pid
                ib = pb * pid
            elif self.inherit in (3, 4):  # NoScale*
                cos = math.cos(self.rotation * DEG_RAD)
                sin = math.sin(self.rotation * DEG_RAD)
                pa = (pa * cos + pb * sin) / sk.scaleX
                pc = (pc * cos + pd * sin) / sk.scaleY
                s = math.sqrt(pa * pa + pc * pc)
                if s > 0.00001:
                    s = 1 / s
                pa *= s
                pc *= s
                s = math.sqrt(pa * pa + pc * pc)
                if self.inherit == 3 and pid < 0 != (sk.scaleX < 0 != sk.scaleY < 0):
                    s = -s
                r = math.pi / 2 + math.atan2(pc, pa)
                pb = math.cos(r) * s
                pd = math.sin(r) * s
                pid = 1 / (pa * pd - pb * pc)
                ia = pd * pid
                ib = pb * pid
                ic = pc * pid
                id = pa * pid
            ra = ia * self.a - ib * self.c
            rb = ia * self.b - ib * self.d
            rc = id * self.c - ic * self.a
            rd = id * self.d - ic * self.b
        self.ashearX = 0
        self.ascaleX = math.sqrt(ra * ra + rc * rc)
        if self.ascaleX > 0.0001:
            det = ra * rd - rb * rc
            self.ascaleY = det / self.ascaleX
            self.ashearY = -math.atan2(ra * rb + rc * rd, det) * RAD_DEG
            self.arotation = math.atan2(rc, ra) * RAD_DEG
        else:
            self.ascaleX = 0
            self.ascaleY = math.sqrt(rb * rb + rd * rd)
            self.ashearY = 0
            self.arotation = 90 - math.atan2(rd, rb) * RAD_DEG


class Slot:
    def __init__(self, data, bone, index):
        self.data = data
        self.index = index
        self.bone = bone
        c = data['color']
        self.color = [c[0], c[1], c[2], c[3]]
        self.attachment_name = data['attachmentName']
        self.attachment = None
        self.deform = []
        self.sequence_index = -1

    def set_to_setup_pose(self, skeleton):
        self.color = list(self.data['color'])
        if self.data['attachmentName']:
            self.set_attachment(skeleton.get_attachment(self.index, self.data['attachmentName']))
        else:
            self.set_attachment(None)

    def set_attachment(self, att):
        self.attachment = att
        self.attachment_name = att['name'] if att else None
        self.deform = []


INHERIT = {'normal': 0, 'onlyTranslation': 1, 'noRotationOrReflection': 2,
           'noScale': 3, 'noScaleOrReflection': 4}


class Skeleton:
    def __init__(self, skel, skin=None):
        self.data = skel
        self.x = 0.0
        self.y = 0.0
        self.scaleX = 1.0
        self.scaleY = 1.0
        self.color = [1.0, 1.0, 1.0, 1.0]
        self.skin = skin
        self.bones = []
        for b in skel['bones']:
            parent = self.bones[b['parent']] if b['parent'] is not None else None
            self.bones.append(Bone(b, b['index'], parent, self))
        self.slots = []
        for s in skel['slots']:
            self.slots.append(Slot(s, self.bones[s['bone']], s['index']))
        self.drawOrder = list(self.slots)
        self.ik = [IkConstraint(c, i, self) for i, c in enumerate(skel['ik'])]
        self.transform = [TransformConstraint(c, i, self) for i, c in enumerate(skel['transform'])]
        self.path = [PathConstraint(c, i, self) for i, c in enumerate(skel['path'])]
        self.physics = [PhysicsConstraint(c, i, self) for i, c in enumerate(skel['physics'])]
        self._update_cache = []
        self.skin = skin
        self.update_cache()

    def set_attachment(self, slot_index, att):
        pass

    def get_attachment(self, slot_index, name):
        if not name:
            return None
        if self.skin is not None:
            att = self.skin.get_attachment(slot_index, name)
            if att is not None:
                return att
        default = self.data['skins'][0] if self.data['skins'] else None
        if default is not None:
            return default.get_attachment(slot_index, name)
        return None

    def set_to_setup_pose(self):
        for b in self.bones:
            b.set_to_setup_pose()
        for c in self.ik:
            c.set_to_setup_pose()
        for c in self.transform:
            c.set_to_setup_pose()
        for c in self.path:
            c.set_to_setup_pose()
        for c in self.physics:
            c.set_to_setup_pose()
        # slots
        self.drawOrder = list(self.slots)
        for s in self.slots:
            s.set_to_setup_pose(self)

    # ---- update cache（Skeleton.js:139-265） ----
    def update_cache(self):
        cache = self._update_cache
        cache.clear()
        for b in self.bones:
            b.sorted = bool(b.data['skinRequired'])
            b.active = not b.sorted
        if self.skin is not None:
            for bd in self.skin.bones:
                b = self.bones[bd]
                while b is not None:
                    b.sorted = False
                    b.active = True
                    b = b.parent
        n_ik, n_tf, n_pa, n_ph = len(self.ik), len(self.transform), len(self.path), len(self.physics)
        count = n_ik + n_tf + n_pa + n_ph

        def find(order):
            for c in self.ik:
                if c.data['order'] == order:
                    return ('ik', c)
            for c in self.transform:
                if c.data['order'] == order:
                    return ('tf', c)
            for c in self.path:
                if c.data['order'] == order:
                    return ('pa', c)
            for c in self.physics:
                if c.data['order'] == order:
                    return ('ph', c)
            return None
        for i in range(count):
            hit = find(i)
            if hit is None:
                continue
            kind, c = hit
            if kind == 'ik':
                self.sort_ik(c)
            elif kind == 'tf':
                self.sort_tf(c)
            elif kind == 'pa':
                self.sort_path(c)
            else:
                self.sort_physics(c)
        for b in self.bones:
            self.sort_bone(b)

    def sort_bone(self, bone):
        if bone is None or bone.sorted:
            return
        parent = bone.parent
        if parent:
            self.sort_bone(parent)
        bone.sorted = True
        self._update_cache.append(bone)

    def _skin_contains(self, kind, c):
        if self.skin is None:
            return False
        return (kind, c.index) in self.skin.constraint_set

    def sort_ik(self, c):
        cd = c.data
        c.active = self.bones[cd['target']].is_active() and (
            not cd['skinRequired'] or self._skin_contains('ik', c))
        if not c.active:
            return
        self.sort_bone(self.bones[cd['target']])
        bones = c.bones
        parent = bones[0]
        self.sort_bone(parent)
        if len(bones) == 1:
            self._update_cache.append(c)
            self.sort_reset(parent.children)
        else:
            child = bones[-1]
            self.sort_bone(child)
            self._update_cache.append(c)
            self.sort_reset(parent.children)
            child.sorted = True

    def sort_tf(self, c):
        cd = c.data
        c.active = self.bones[cd['target']].is_active() and (
            not cd['skinRequired'] or self._skin_contains('ik', c))
        if not c.active:
            return
        self.sort_bone(self.bones[cd['target']])
        bones = c.bones
        if cd['local']:
            for b in bones:
                self.sort_bone(b.parent)
                self.sort_bone(b)
        else:
            for b in bones:
                self.sort_bone(b)
        self._update_cache.append(c)
        for b in bones:
            self.sort_reset(b.children)
        for b in bones:
            b.sorted = True

    def sort_path(self, c):
        cd = c.data
        slot = self.slots[cd['target']]
        c.active = slot.bone.is_active() and (
            not cd['skinRequired'] or self._skin_contains('path', c))
        if not c.active:
            return
        slot_index = cd['target']
        slot_bone = slot.bone
        if self.skin is not None:
            self.sort_path_attachment(self.skin, slot_index, slot_bone)
        default = self.data['skins'][0] if self.data['skins'] else None
        if default is not None and default is not self.skin:
            self.sort_path_attachment(default, slot_index, slot_bone)
        for skin in self.skin_list():
            self.sort_path_attachment(skin, slot_index, slot_bone)
        att = slot.attachment
        if att and att['type'] == 'path':
            self.sort_path_attachment_with(att, slot_bone)
        bones = c.bones
        for b in bones:
            self.sort_bone(b)
        self._update_cache.append(c)
        for b in bones:
            self.sort_reset(b.children)
        for b in bones:
            b.sorted = True

    def sort_physics(self, c):
        bone = c.bone
        c.active = bone.active and (not c.data['skinRequired'] or self._skin_contains('physics', c))
        if not c.active:
            return
        self.sort_bone(bone)
        self._update_cache.append(c)
        self.sort_reset(bone.children)
        bone.sorted = True

    def skin_list(self):
        return [SkinModel(s) for s in self.data['skins']]

    def sort_path_attachment(self, skin, slot_index, slot_bone):
        att = skin.attachments.get(str(slot_index), {}).get(slot_bone and None)  # placeholder
        # runtime 語意：對該 skin 中此 slot 的所有 path attachment 展開骨骼
        for name, a in skin.attachments.get(str(slot_index), {}).items():
            if a['type'] == 'path':
                self.sort_path_attachment_with(a, slot_bone)

    def sort_path_attachment_with(self, attachment, slot_bone):
        bones = attachment.get('bones')
        if not bones:
            self.sort_bone(slot_bone)
            return
        v = 0
        skip = 0
        for i in range(attachment['worldVerticesLength'] // 2):
            n = bones[v]
            v += n + 1
            skip += n
        sk_bones = self.bones
        for i in range(skip):
            self.sort_bone(sk_bones[bones[i]])

    def sort_reset(self, bones):
        for b in bones:
            b.sorted = False
            self.sort_reset(b.children)

    def update_world_transform(self, physics=0):
        for b in self.bones:
            b.ax = b.x
            b.ay = b.y
            b.arotation = b.rotation
            b.ascaleX = b.scaleX
            b.ascaleY = b.scaleY
            b.ashearX = b.shearX
            b.ashearY = b.shearY
        for item in self._update_cache:
            item.update(physics)


# ---------- 約束 ----------

class IkConstraint:
    def __init__(self, data, index, skeleton):
        self.data = data
        self.index = index
        self.skeleton = skeleton
        self.bones = [skeleton.bones[i] for i in data['bones']]
        self.target = skeleton.bones[data['target']]
        self.mix = data['mix']
        self.softness = data['softness']
        self.bendDirection = data['bendDirection']
        self.compress = data['compress']
        self.stretch = data['stretch']
        self.uniform = data['uniform']
        self.active = False

    def set_to_setup_pose(self):
        d = self.data
        self.mix = d['mix']
        self.softness = d['softness']
        self.bendDirection = d['bendDirection']
        self.compress = d['compress']
        self.stretch = d['stretch']

    def update(self, physics):
        if self.mix == 0:
            return
        if len(self.bones) == 1:
            self.apply1(self.bones[0], self.target.worldX, self.target.worldY,
                        self.compress, self.stretch, self.uniform, self.mix)
        elif len(self.bones) == 2:
            self.apply2(self.bones[0], self.bones[1], self.target.worldX, self.target.worldY,
                        self.bendDirection, self.stretch, self.uniform, self.softness, self.mix)

    def apply1(self, bone, targetX, targetY, compress, stretch, uniform, alpha):
        p = bone.parent
        pa, pb, pc, pd = p.a, p.b, p.c, p.d
        sk = bone.skeleton
        rotationIK = -bone.ashearX - bone.arotation
        tx = ty = 0.0
        if bone.inherit == 1:  # OnlyTranslation
            tx = (targetX - bone.worldX) * signum(sk.scaleX)
            ty = (targetY - bone.worldY) * signum(sk.scaleY)
        elif bone.inherit == 2:  # NoRotationOrReflection
            s = abs(pa * pd - pb * pc) / max(0.0001, pa * pa + pc * pc)
            sa = pa / sk.scaleX
            sc = pc / sk.scaleY
            pb = -sc * s * sk.scaleX
            pd = sa * s * sk.scaleY
            rotationIK += math.atan2(sc, sa) * RAD_DEG
            x = targetX - p.worldX
            y = targetY - p.worldY
            d = pa * pd - pb * pc
            if abs(d) <= 0.0001:
                tx = ty = 0
            else:
                tx = (x * pd - y * pb) / d - bone.ax
                ty = (y * pa - x * pc) / d - bone.ay
        else:
            x = targetX - p.worldX
            y = targetY - p.worldY
            d = pa * pd - pb * pc
            if abs(d) <= 0.0001:
                tx = ty = 0
            else:
                tx = (x * pd - y * pb) / d - bone.ax
                ty = (y * pa - x * pc) / d - bone.ay
        rotationIK += math.atan2(ty, tx) * RAD_DEG
        if bone.ascaleX < 0:
            rotationIK += 180
        if rotationIK > 180:
            rotationIK -= 360
        elif rotationIK < -180:
            rotationIK += 360
        sx, sy = bone.ascaleX, bone.ascaleY
        if compress or stretch:
            if bone.inherit in (3, 4):
                tx = targetX - bone.worldX
                ty = targetY - bone.worldY
            b = bone.data['length'] * sx
            if b > 0.0001:
                dd = tx * tx + ty * ty
                if (compress and dd < b * b) or (stretch and dd > b * b):
                    m = (math.sqrt(dd) / b - 1) * alpha + 1
                    sx *= m
                    if uniform:
                        sy *= m
        bone.update_world_transform_with(bone.ax, bone.ay, bone.arotation + rotationIK * alpha,
                                         sx, sy, bone.ashearX, bone.ashearY)

    def apply2(self, parent, child, targetX, targetY, bendDir, stretch, uniform, softness, alpha):
        if parent.inherit != 0 or child.inherit != 0:
            return
        px, py = parent.ax, parent.ay
        psx, psy, csx = parent.ascaleX, parent.ascaleY, child.ascaleX
        sx, sy = psx, psy
        os1 = s2 = 0
        if psx < 0:
            psx = -psx
            os1 = 180
            s2 = -1
        else:
            os1 = 0
            s2 = 1
        if psy < 0:
            psy = -psy
            s2 = -s2
        if csx < 0:
            csx = -csx
            os2 = 180
        else:
            os2 = 0
        cx = child.ax
        cy = cwx = cwy = 0.0
        a, b, c, d = parent.a, parent.b, parent.c, parent.d
        u = abs(psx - psy) <= 0.0001
        if not u or stretch:
            cy = 0
            cwx = a * cx + parent.worldX
            cwy = c * cx + parent.worldY
        else:
            cy = child.ay
            cwx = a * cx + b * cy + parent.worldX
            cwy = c * cx + d * cy + parent.worldY
        pp = parent.parent
        a, b, c, d = pp.a, pp.b, pp.c, pp.d
        id_ = a * d - b * c
        x = cwx - pp.worldX
        y = cwy - pp.worldY
        id_ = 0 if abs(id_) <= 0.0001 else 1 / id_
        dx = (x * d - y * b) * id_ - px
        dy = (y * a - x * c) * id_ - py
        l1 = math.sqrt(dx * dx + dy * dy)
        l2 = child.data['length'] * csx
        if l1 < 0.0001:
            self.apply1(parent, targetX, targetY, False, stretch, False, alpha)
            child.update_world_transform_with(cx, cy, 0, child.ascaleX, child.ascaleY,
                                              child.ashearX, child.ashearY)
            return
        x = targetX - pp.worldX
        y = targetY - pp.worldY
        tx = (x * d - y * b) * id_ - px
        ty = (y * a - x * c) * id_ - py
        dd = tx * tx + ty * ty
        if softness != 0:
            softness *= psx * (csx + 1) * 0.5
            td = math.sqrt(dd)
            sd = td - l1 - l2 * psx + softness
            if sd > 0:
                p = min(1, sd / (softness * 2)) - 1
                p = (sd - softness * (1 - p * p)) / td
                tx -= p * tx
                ty -= p * ty
                dd = tx * tx + ty * ty
        # outer: u branch
        if u:
            l2 *= psx
            cos = (dd - l1 * l1 - l2 * l2) / (2 * l1 * l2)
            if cos < -1:
                cos = -1
                a2 = math.pi * bendDir
            elif cos > 1:
                cos = 1
                a2 = 0
                if stretch:
                    m = (math.sqrt(dd) / (l1 + l2) - 1) * alpha + 1
                    sx *= m
                    if uniform:
                        sy *= m
            else:
                a2 = math.acos(cos) * bendDir
            aa = l1 + l2 * cos
            bb = l2 * math.sin(a2)
            a1 = math.atan2(ty * aa - tx * bb, tx * aa + ty * bb)
        else:
            aa = psx * l2
            bb = psy * l2
            aa2 = aa * aa
            bb2 = bb * bb
            ta = math.atan2(ty, tx)
            cc = bb2 * l1 * l1 + aa2 * dd - aa2 * bb2
            c1 = -2 * bb2 * l1
            c2 = bb2 - aa2
            disc = c1 * c1 - 4 * c2 * cc
            solved = False
            if disc >= 0:
                q = math.sqrt(disc)
                if c1 < 0:
                    q = -q
                q = -(c1 + q) * 0.5
                r0 = q / c2
                r1 = cc / q
                r = r0 if abs(r0) < abs(r1) else r1
                r0 = dd - r * r
                if r0 >= 0:
                    yy = math.sqrt(r0) * bendDir
                    a1 = ta - math.atan2(yy, r)
                    a2 = math.atan2(yy / psy, (r - l1) / psx)
                    solved = True
            if not solved:
                minAngle = math.pi
                minX = l1 - aa
                minDist = minX * minX
                minY = 0.0
                maxAngle = 0.0
                maxX = l1 + aa
                maxDist = maxX * maxX
                maxY = 0.0
                cc2 = -aa * l1 / (aa2 - bb2)
                if -1 <= cc2 <= 1:
                    cc2 = math.acos(cc2)
                    xx = aa * math.cos(cc2) + l1
                    yy = bb * math.sin(cc2)
                    dd2 = xx * xx + yy * yy
                    if dd2 < minDist:
                        minAngle = cc2
                        minDist = dd2
                        minX = xx
                        minY = yy
                    if dd2 > maxDist:
                        maxAngle = cc2
                        maxDist = dd2
                        maxX = xx
                        maxY = yy
                if dd <= (minDist + maxDist) * 0.5:
                    a1 = ta - math.atan2(minY * bendDir, minX)
                    a2 = minAngle * bendDir
                else:
                    a1 = ta - math.atan2(maxY * bendDir, maxX)
                    a2 = maxAngle * bendDir
        os = math.atan2(cy, cx) * s2
        rotation = parent.arotation
        a1 = (a1 - os) * RAD_DEG + os1 - rotation
        if a1 > 180:
            a1 -= 360
        elif a1 < -180:
            a1 += 360
        parent.update_world_transform_with(px, py, rotation + a1 * alpha, sx, sy, 0, 0)
        rotation = child.arotation
        a2 = ((a2 + os) * RAD_DEG - child.ashearX) * s2 + os2 - rotation
        if a2 > 180:
            a2 -= 360
        elif a2 < -180:
            a2 += 360
        child.update_world_transform_with(cx, cy, rotation + a2 * alpha, child.ascaleX, child.ascaleY,
                                          child.ashearX, child.ashearY)


class TransformConstraint:
    def __init__(self, data, index, skeleton):
        self.data = data
        self.index = index
        self.skeleton = skeleton
        self.bones = [skeleton.bones[i] for i in data['bones']]
        self.target = skeleton.bones[data['target']]
        self.mixRotate = data['mixRotate']
        self.mixX = data['mixX']
        self.mixY = data['mixY']
        self.mixScaleX = data['mixScaleX']
        self.mixScaleY = data['mixScaleY']
        self.mixShearY = data['mixShearY']
        self.active = False
        self.temp = [0.0, 0.0]

    def set_to_setup_pose(self):
        d = self.data
        self.mixRotate = d['mixRotate']
        self.mixX = d['mixX']
        self.mixY = d['mixY']
        self.mixScaleX = d['mixScaleX']
        self.mixScaleY = d['mixScaleY']
        self.mixShearY = d['mixShearY']

    def update(self, physics):
        if (self.mixRotate == 0 and self.mixX == 0 and self.mixY == 0
                and self.mixScaleX == 0 and self.mixScaleY == 0 and self.mixShearY == 0):
            return
        if self.data['local']:
            if self.data['relative']:
                self.apply_relative_local()
            else:
                self.apply_absolute_local()
        else:
            if self.data['relative']:
                self.apply_relative_world()
            else:
                self.apply_absolute_world()

    def local_to_world(self, v):
        t = self.target
        x, y = v
        v[0] = t.a * x + t.b * y + t.worldX
        v[1] = t.c * x + t.d * y + t.worldY

    def apply_absolute_world(self):
        mixR, mixX, mixY = self.mixRotate, self.mixX, self.mixY
        mixSX, mixSY, mixSH = self.mixScaleX, self.mixScaleY, self.mixShearY
        translate = mixX != 0 or mixY != 0
        t = self.target
        ta, tb, tc, td = t.a, t.b, t.c, t.d
        degRadReflect = DEG_RAD if ta * td - tb * tc > 0 else -DEG_RAD
        offsetRotation = self.data['offsetRotation'] * degRadReflect
        offsetShearY = self.data['offsetShearY'] * degRadReflect
        for bone in self.bones:
            if mixR != 0:
                a, b, c, d = bone.a, bone.b, bone.c, bone.d
                r = math.atan2(tc, ta) - math.atan2(c, a) + offsetRotation
                if r > math.pi:
                    r -= 2 * math.pi
                elif r < -math.pi:
                    r += 2 * math.pi
                r *= mixR
                cos, sin = math.cos(r), math.sin(r)
                bone.a = cos * a - sin * c
                bone.b = cos * b - sin * d
                bone.c = sin * a + cos * c
                bone.d = sin * b + cos * d
            if translate:
                temp = [self.data['offsetX'], self.data['offsetY']]
                self.local_to_world(temp)
                bone.worldX += (temp[0] - bone.worldX) * mixX
                bone.worldY += (temp[1] - bone.worldY) * mixY
            if mixSX != 0:
                s = math.sqrt(bone.a * bone.a + bone.c * bone.c)
                if s != 0:
                    s = (s + (math.sqrt(ta * ta + tc * tc) - s + self.data['offsetScaleX']) * mixSX) / s
                bone.a *= s
                bone.c *= s
            if mixSY != 0:
                s = math.sqrt(bone.b * bone.b + bone.d * bone.d)
                if s != 0:
                    s = (s + (math.sqrt(tb * tb + td * td) - s + self.data['offsetScaleY']) * mixSY) / s
                bone.b *= s
                bone.d *= s
            if mixSH > 0:
                b, d = bone.b, bone.d
                by = math.atan2(d, b)
                r = math.atan2(td, tb) - math.atan2(tc, ta) - (by - math.atan2(bone.c, bone.a))
                if r > math.pi:
                    r -= 2 * math.pi
                elif r < -math.pi:
                    r += 2 * math.pi
                r = by + (r + offsetShearY) * mixSH
                s = math.sqrt(b * b + d * d)
                bone.b = math.cos(r) * s
                bone.d = math.sin(r) * s
            bone.update_applied_transform()

    def apply_relative_world(self):
        mixR, mixX, mixY = self.mixRotate, self.mixX, self.mixY
        mixSX, mixSY, mixSH = self.mixScaleX, self.mixScaleY, self.mixShearY
        translate = mixX != 0 or mixY != 0
        t = self.target
        ta, tb, tc, td = t.a, t.b, t.c, t.d
        degRadReflect = DEG_RAD if ta * td - tb * tc > 0 else -DEG_RAD
        offsetRotation = self.data['offsetRotation'] * degRadReflect
        offsetShearY = self.data['offsetShearY'] * degRadReflect
        for bone in self.bones:
            if mixR != 0:
                a, b, c, d = bone.a, bone.b, bone.c, bone.d
                r = math.atan2(tc, ta) + offsetRotation
                if r > math.pi:
                    r -= 2 * math.pi
                elif r < -math.pi:
                    r += 2 * math.pi
                r *= mixR
                cos, sin = math.cos(r), math.sin(r)
                bone.a = cos * a - sin * c
                bone.b = cos * b - sin * d
                bone.c = sin * a + cos * c
                bone.d = sin * b + cos * d
            if translate:
                temp = [self.data['offsetX'], self.data['offsetY']]
                self.local_to_world(temp)
                bone.worldX += temp[0] * mixX
                bone.worldY += temp[1] * mixY
            if mixSX != 0:
                s = (math.sqrt(ta * ta + tc * tc) - 1 + self.data['offsetScaleX']) * mixSX + 1
                bone.a *= s
                bone.c *= s
            if mixSY != 0:
                s = (math.sqrt(tb * tb + td * td) - 1 + self.data['offsetScaleY']) * mixSY + 1
                bone.b *= s
                bone.d *= s
            if mixSH > 0:
                r = math.atan2(td, tb) - math.atan2(tc, ta)
                if r > math.pi:
                    r -= 2 * math.pi
                elif r < -math.pi:
                    r += 2 * math.pi
                b, d = bone.b, bone.d
                r = math.atan2(d, b) + (r - math.pi / 2 + offsetShearY) * mixSH
                s = math.sqrt(b * b + d * d)
                bone.b = math.cos(r) * s
                bone.d = math.sin(r) * s
            bone.update_applied_transform()

    def apply_absolute_local(self):
        mixR, mixX, mixY = self.mixRotate, self.mixX, self.mixY
        mixSX, mixSY, mixSH = self.mixScaleX, self.mixScaleY, self.mixShearY
        t = self.target
        for bone in self.bones:
            rotation = bone.arotation
            if mixR != 0:
                rotation += (t.arotation - rotation + self.data['offsetRotation']) * mixR
            x, y = bone.ax, bone.ay
            x += (t.ax - x + self.data['offsetX']) * mixX
            y += (t.ay - y + self.data['offsetY']) * mixY
            sx, sy = bone.ascaleX, bone.ascaleY
            if mixSX != 0 and sx != 0:
                sx = (sx + (t.ascaleX - sx + self.data['offsetScaleX']) * mixSX) / sx
            if mixSY != 0 and sy != 0:
                sy = (sy + (t.ascaleY - sy + self.data['offsetScaleY']) * mixSY) / sy
            shearY = bone.ashearY
            if mixSH != 0:
                shearY += (t.ashearY - shearY + self.data['offsetShearY']) * mixSH
            bone.update_world_transform_with(x, y, rotation, sx, sy, bone.ashearX, shearY)

    def apply_relative_local(self):
        mixR, mixX, mixY = self.mixRotate, self.mixX, self.mixY
        mixSX, mixSY, mixSH = self.mixScaleX, self.mixScaleY, self.mixShearY
        t = self.target
        for bone in self.bones:
            rotation = bone.arotation + (t.arotation + self.data['offsetRotation']) * mixR
            x = bone.ax + (t.ax + self.data['offsetX']) * mixX
            y = bone.ay + (t.ay + self.data['offsetY']) * mixY
            sx = bone.ascaleX * (((t.ascaleX - 1 + self.data['offsetScaleX']) * mixSX) + 1)
            sy = bone.ascaleY * (((t.ascaleY - 1 + self.data['offsetScaleY']) * mixSY) + 1)
            shearY = bone.ashearY + (t.ashearY + self.data['offsetShearY']) * mixSH
            bone.update_world_transform_with(x, y, rotation, sx, sy, bone.ashearX, shearY)


class PathConstraint:
    """路徑約束（完整翻譯 PathConstraint.js）。"""
    NONE = -1
    BEFORE = -2
    AFTER = -3

    def __init__(self, data, index, skeleton):
        self.data = data
        self.index = index
        self.skeleton = skeleton
        self.bones = [skeleton.bones[i] for i in data['bones']]
        self.target = skeleton.slots[data['target']]
        self.position = data['position']
        self.spacing = data['spacing']
        self.mixRotate = data['mixRotate']
        self.mixX = data['mixX']
        self.mixY = data['mixY']
        self.active = False
        self.spaces = []
        self.lengths = []
        self.positions = []
        self.world = []
        self.curves = []
        self.segments = [0.0] * 10
        self.epsilon = 1e-5

    def set_to_setup_pose(self):
        d = self.data
        self.position = d['position']
        self.spacing = d['spacing']
        self.mixRotate = d['mixRotate']
        self.mixX = d['mixX']
        self.mixY = d['mixY']

    # PathAttachment computeWorldVertices（VertexAttachment.js 通用版）
    def attachment_world_vertices(self, attachment, start, count, out, stride, offset=0):
        bones = attachment.get('bones')
        verts = attachment['vertices']
        sk_bones = self.skeleton.bones
        slot = self.target
        deform = slot.deform
        if not bones:
            src = deform if len(deform) > 0 else verts
            bone = slot.bone
            x, y = bone.worldX, bone.worldY
            a, b, c, d = bone.a, bone.b, bone.c, bone.d
            v = start
            w = offset
            n = start + count
            while v < n:
                vx, vy = src[v], src[v + 1]
                out[w] = vx * a + vy * b + x
                out[w + 1] = vx * c + vy * d + y
                v += 2
                w += stride
            return
        # weighted
        v = 0
        skip = 0
        for _ in range(start // 2):
            bn = bones[v]
            v += bn + 1
            skip += bn
        out_i = offset
        b_idx = skip * 3
        f_idx = skip * 2
        total = count // 2
        for _ in range(total):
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
            out[out_i] = wx
            out[out_i + 1] = wy
            out_i += stride

    def update(self, physics):
        att = self.target.attachment
        if not att or att['type'] != 'path':
            return
        mixR, mixX, mixY = self.mixRotate, self.mixX, self.mixY
        if mixR == 0 and mixX == 0 and mixY == 0:
            return
        data = self.data
        tangents = data['rotateMode'] == 'Tangent'
        scale = data['rotateMode'] == 'ChainScale'
        bones = self.bones
        boneCount = len(bones)
        spacesCount = boneCount if tangents else boneCount + 1
        spaces = self.set_array_size(self.spaces, spacesCount, 0.0)
        lengths = self.set_array_size(self.lengths, boneCount, 0.0) if scale else []
        spacing = self.spacing
        mode = data['spacingMode']
        if mode == 'Percent':
            if scale:
                for i in range(spacesCount - 1):
                    bone = bones[i]
                    sl = bone.data['length']
                    x = sl * bone.a
                    y = sl * bone.c
                    lengths[i] = math.sqrt(x * x + y * y)
            for i in range(spacesCount):
                spaces[i] = spacing
        elif mode == 'Proportional':
            total = 0.0
            i = 0
            while i < spacesCount - 1:
                bone = bones[i]
                sl = bone.data['length']
                if sl < self.epsilon:
                    if scale:
                        lengths[i] = 0
                    spaces[i + 1] = spacing
                    i += 1
                else:
                    x = sl * bone.a
                    y = sl * bone.c
                    L = math.sqrt(x * x + y * y)
                    if scale:
                        lengths[i] = L
                    spaces[i + 1] = L
                    total += L
                    i += 1
            if total > 0:
                total = spacesCount / total * spacing
                for i in range(1, spacesCount):
                    spaces[i] *= total
        else:
            lengthSpacing = mode == 'Length'
            i = 0
            while i < spacesCount - 1:
                bone = bones[i]
                sl = bone.data['length']
                if sl < self.epsilon:
                    if scale:
                        lengths[i] = 0
                    spaces[i + 1] = spacing
                    i += 1
                else:
                    x = sl * bone.a
                    y = sl * bone.c
                    L = math.sqrt(x * x + y * y)
                    if scale:
                        lengths[i] = L
                    spaces[i + 1] = (sl + spacing if lengthSpacing else spacing) * L / sl
                    i += 1
        positions = self.compute_world_positions(att, spacesCount, tangents)
        boneX = positions[0]
        boneY = positions[1]
        offsetRotation = data['offsetRotation']
        tip = False
        if offsetRotation == 0:
            tip = data['rotateMode'] == 'Chain'
        else:
            p = self.target.bone
            offsetRotation *= DEG_RAD if p.a * p.d - p.b * p.c > 0 else -DEG_RAD
        for i in range(boneCount):
            bone = bones[i]
            bone.worldX += (boneX - bone.worldX) * mixX
            bone.worldY += (boneY - bone.worldY) * mixY
            x = positions[3 + i * 3]
            y = positions[4 + i * 3]
            dx = x - boneX
            dy = y - boneY
            if scale:
                L = lengths[i]
                if L != 0:
                    s = (math.sqrt(dx * dx + dy * dy) / L - 1) * mixR + 1
                    bone.a *= s
                    bone.c *= s
            boneX = x
            boneY = y
            if mixR > 0:
                a, b, c, d = bone.a, bone.b, bone.c, bone.d
                r = cos = sin = 0.0
                if tangents:
                    r = positions[3 + i * 3 - 1]
                elif spaces[i + 1] == 0:
                    r = positions[3 + i * 3 + 2]
                else:
                    r = math.atan2(dy, dx)
                r -= math.atan2(c, a)
                if tip:
                    cos = math.cos(r)
                    sin = math.sin(r)
                    sl = bone.data['length']
                    boneX += (sl * (cos * a - sin * c) - dx) * mixR
                    boneY += (sl * (sin * a + cos * c) - dy) * mixR
                else:
                    r += offsetRotation
                if r > math.pi:
                    r -= 2 * math.pi
                elif r < -math.pi:
                    r += 2 * math.pi
                r *= mixR
                cos = math.cos(r)
                sin = math.sin(r)
                bone.a = cos * a - sin * c
                bone.b = cos * b - sin * d
                bone.c = sin * a + cos * c
                bone.d = sin * b + cos * d
            bone.update_applied_transform()

    def set_array_size(self, arr, n, fill=0.0):
        if len(arr) < n:
            arr.extend([fill] * (n - len(arr)))
        del arr[n:]
        return arr

    def compute_world_positions(self, path, spacesCount, tangents):
        target = self.target
        position = self.position
        spaces = self.spaces
        out = self.set_array_size(self.positions, spacesCount * 3 + 2, 0.0)
        world = []
        closed = path['closed']
        verticesLength = path['worldVerticesLength']
        curveCount = verticesLength // 6
        prevCurve = PathConstraint.NONE
        lengths = path.get('lengths') or []
        constant = path['constantSpeed']
        if not constant:
            curveCount -= 1 if closed else 2
            pathLength = lengths[curveCount]
            if self.data['positionMode'] == 'Percent':
                position *= pathLength
            mult = {'Percent': pathLength, 'Proportional': pathLength / spacesCount}.get(self.data['spacingMode'], 1.0)
            world = [0.0] * 8
            curve = 0
            for i in range(spacesCount):
                space = spaces[i] * mult
                position += space
                p = position
                if closed:
                    p %= pathLength
                    if p < 0:
                        p += pathLength
                    curve = 0
                elif p < 0:
                    if prevCurve != PathConstraint.BEFORE:
                        prevCurve = PathConstraint.BEFORE
                        self.attachment_world_vertices(path, 2, 4, world, 2)
                    self.add_before_position(p, world, 0, out, i * 3)
                    continue
                elif p > pathLength:
                    if prevCurve != PathConstraint.AFTER:
                        prevCurve = PathConstraint.AFTER
                        self.attachment_world_vertices(path, verticesLength - 6, 4, world, 2)
                    self.add_after_position(p - pathLength, world, 0, out, i * 3)
                    continue
                while True:
                    L = lengths[curve]
                    if p > L:
                        curve += 1
                        continue
                    if curve == 0:
                        p /= L
                    else:
                        prev = lengths[curve - 1]
                        p = (p - prev) / (L - prev)
                    break
                if curve != prevCurve:
                    prevCurve = curve
                    if closed and curve == curveCount:
                        self.attachment_world_vertices(path, verticesLength - 4, 4, world, 2)
                        self.attachment_world_vertices(path, 0, 4, world, 2, offset=4)
                    else:
                        self.attachment_world_vertices(path, curve * 6 + 2, 8, world, 2)
                o = i * 3
                self.add_curve_position(p, world[0], world[1], world[2], world[3], world[4],
                                        world[5], world[6], world[7], out, o,
                                        tangents or (i > 0 and space == 0))
            return out
        # constant speed branch
        if closed:
            verticesLength += 2
            world = [0.0] * verticesLength
            self.attachment_world_vertices(path, 2, verticesLength - 4, world, 2)
            self.attachment_world_vertices(path, 0, 2, world, verticesLength - 4)
            world[verticesLength - 2] = world[0]
            world[verticesLength - 1] = world[1]
        else:
            curveCount -= 1
            verticesLength -= 4
            world = [0.0] * verticesLength
            self.attachment_world_vertices(path, 2, verticesLength, world, 2)
        curves = self.set_array_size(self.curves, curveCount, 0.0)
        pathLength = 0.0
        x1, y1 = world[0], world[1]
        cx1 = cy1 = cx2 = cy2 = x2 = y2 = 0.0
        tmpx = tmpy = dddfx = dddfy = ddfx = ddfy = dfx = dfy = 0.0
        w = 2
        for i in range(curveCount):
            cx1, cy1 = world[w], world[w + 1]
            cx2, cy2 = world[w + 2], world[w + 3]
            x2, y2 = world[w + 4], world[w + 5]
            tmpx = (x1 - cx1 * 2 + cx2) * 0.1875
            tmpy = (y1 - cy1 * 2 + cy2) * 0.1875
            dddfx = ((cx1 - cx2) * 3 - x1 + x2) * 0.09375
            dddfy = ((cy1 - cy2) * 3 - y1 + y2) * 0.09375
            ddfx = tmpx * 2 + dddfx
            ddfy = tmpy * 2 + dddfy
            dfx = (cx1 - x1) * 0.75 + tmpx + dddfx * 0.16666667
            dfy = (cy1 - y1) * 0.75 + tmpy + dddfy * 0.16666667
            pathLength += math.sqrt(dfx * dfx + dfy * dfy)
            dfx += ddfx
            dfy += ddfy
            ddfx += dddfx
            ddfy += dddfy
            pathLength += math.sqrt(dfx * dfx + dfy * dfy)
            dfx += ddfx
            dfy += ddfy
            pathLength += math.sqrt(dfx * dfx + dfy * dfy)
            dfx += ddfx + dddfx
            dfy += ddfy + dddfy
            pathLength += math.sqrt(dfx * dfx + dfy * dfy)
            curves[i] = pathLength
            x1, y1 = x2, y2
            w += 6
        if self.data['positionMode'] == 'Percent':
            position *= pathLength
        mult = {'Percent': pathLength, 'Proportional': pathLength / spacesCount}.get(self.data['spacingMode'], 1.0)
        segments = self.segments
        curveLength = 0.0
        prevCurve = PathConstraint.NONE
        curve = 0
        segment = 0
        for i in range(spacesCount):
            o = i * 3
            space = spaces[i] * mult
            position += space
            p = position
            if closed:
                p %= pathLength
                if p < 0:
                    p += pathLength
                curve = 0
            elif p < 0:
                self.add_before_position(p, world, 0, out, o)
                continue
            elif p > pathLength:
                self.add_after_position(p - pathLength, world, verticesLength - 4, out, o)
                continue
            while True:
                L = curves[curve]
                if p > L:
                    curve += 1
                    continue
                if curve == 0:
                    p /= L
                else:
                    prev = curves[curve - 1]
                    p = (p - prev) / (L - prev)
                break
            if curve != prevCurve:
                prevCurve = curve
                ii = curve * 6
                x1 = world[ii]
                y1 = world[ii + 1]
                cx1 = world[ii + 2]
                cy1 = world[ii + 3]
                cx2 = world[ii + 4]
                cy2 = world[ii + 5]
                x2 = world[ii + 6]
                y2 = world[ii + 7]
                tmpx = (x1 - cx1 * 2 + cx2) * 0.03
                tmpy = (y1 - cy1 * 2 + cy2) * 0.03
                dddfx = ((cx1 - cx2) * 3 - x1 + x2) * 0.006
                dddfy = ((cy1 - cy2) * 3 - y1 + y2) * 0.006
                ddfx = tmpx * 2 + dddfx
                ddfy = tmpy * 2 + dddfy
                dfx = (cx1 - x1) * 0.3 + tmpx + dddfx * 0.16666667
                dfy = (cy1 - y1) * 0.3 + tmpy + dddfy * 0.16666667
                curveLength = math.sqrt(dfx * dfx + dfy * dfy)
                segments[0] = curveLength
                for ii in range(1, 8):
                    dfx += ddfx
                    dfy += ddfy
                    ddfx += dddfx
                    ddfy += dddfy
                    curveLength += math.sqrt(dfx * dfx + dfy * dfy)
                    segments[ii] = curveLength
                dfx += ddfx
                dfy += ddfy
                curveLength += math.sqrt(dfx * dfx + dfy * dfy)
                segments[8] = curveLength
                dfx += ddfx + dddfx
                dfy += ddfy + dddfy
                curveLength += math.sqrt(dfx * dfx + dfy * dfy)
                segments[9] = curveLength
                segment = 0
            p *= curveLength
            while True:
                L = segments[segment]
                if p > L:
                    segment += 1
                    continue
                if segment == 0:
                    p /= L
                else:
                    prev = segments[segment - 1]
                    p = segment + (p - prev) / (L - prev)
                break
            self.add_curve_position(p * 0.1, x1, y1, cx1, cy1, cx2, cy2, x2, y2, out, o,
                                    tangents or (i > 0 and space == 0))
        return out

    def add_before_position(self, p, temp, i, out, o):
        x1 = temp[i]
        y1 = temp[i + 1]
        dx = temp[i + 2] - x1
        dy = temp[i + 3] - y1
        r = math.atan2(dy, dx)
        out[o] = x1 + p * math.cos(r)
        out[o + 1] = y1 + p * math.sin(r)
        out[o + 2] = r

    def add_after_position(self, p, temp, i, out, o):
        x1 = temp[i + 2]
        y1 = temp[i + 3]
        dx = x1 - temp[i]
        dy = y1 - temp[i + 1]
        r = math.atan2(dy, dx)
        out[o] = x1 + p * math.cos(r)
        out[o + 1] = y1 + p * math.sin(r)
        out[o + 2] = r

    def add_curve_position(self, p, x1, y1, cx1, cy1, cx2, cy2, x2, y2, out, o, tangents):
        if p == 0 or math.isnan(p):
            out[o] = x1
            out[o + 1] = y1
            out[o + 2] = math.atan2(cy1 - y1, cx1 - x1)
            return
        tt = p * p
        ttt = tt * p
        u = 1 - p
        uu = u * u
        uuu = uu * u
        ut = u * p
        ut3 = ut * 3
        uut3 = u * ut3
        utt3 = ut3 * p
        x = x1 * uuu + cx1 * uut3 + cx2 * utt3 + x2 * ttt
        y = y1 * uuu + cy1 * uut3 + cy2 * utt3 + y2 * ttt
        out[o] = x
        out[o + 1] = y
        if tangents:
            if p < 0.001:
                out[o + 2] = math.atan2(cy1 - y1, cx1 - x1)
            else:
                out[o + 2] = math.atan2(y - (y1 * uu + cy1 * ut * 2 + cy2 * tt),
                                        x - (x1 * uu + cx1 * ut * 2 + cx2 * tt))


class PhysicsConstraint:
    """Physics.none 下為 no-op（PhysicsConstraint.js:88 case Physics.none: return）。
    timeline 仍可改參數，但 update 不影響骨骼 → 對照時物理骨骼＝純父鏈＋setup。"""

    def __init__(self, data, index, skeleton):
        self.data = data
        self.index = index
        self.skeleton = skeleton
        self.bone = skeleton.bones[data['bone']]
        self.mix = data['mix']
        self.inertia = data['inertia']
        self.strength = data['strength']
        self.damping = data['damping']
        self.massInverse = data['massInverse']
        self.wind = data['wind']
        self.gravity = data['gravity']
        self.inertiaGlobal = data.get('inertiaGlobal', False)
        self.strengthGlobal = data.get('strengthGlobal', False)
        self.dampingGlobal = data.get('dampingGlobal', False)
        self.massGlobal = data.get('massGlobal', False)
        self.windGlobal = data.get('windGlobal', False)
        self.gravityGlobal = data.get('gravityGlobal', False)
        self.mixGlobal = data.get('mixGlobal', False)
        self.active = False

    def set_to_setup_pose(self):
        d = self.data
        self.mix = d['mix']
        self.inertia = d['inertia']
        self.strength = d['strength']
        self.damping = d['damping']
        self.massInverse = d['massInverse']
        self.wind = d['wind']
        self.gravity = d['gravity']

    def update(self, physics):
        return  # Physics.none


class SkinModel:
    def __init__(self, raw):
        self.name = raw['name']
        self.bones = raw.get('bones', [])
        self.constraint_set = set()
        for c in raw.get('constraints', []):
            k = next(iter(c))
            self.constraint_set.add((k, c[k]))
        self.attachments = raw['attachments']

    def get_attachment(self, slot_index, name):
        return self.attachments.get(str(slot_index), {}).get(name)


# ---------- 動畫套用（alpha=1, blend=setup, mixIn, loop） ----------

def apply_timelines(skel, anim, t):
    duration = anim['duration']
    if duration != 0:
        t = t % duration
    last_time = t  # 單幀凍結：apply 只用 time；events 需 lastTime→ 用 t
    # 正規化：runtime CurveTimeline constructor 令 curves[frameCount-1]=STEPPED
    # （曲線表末幀補一格，使 time>=末鍵時取末值；Python 解析只存 frameCount-1 格）
    for tl in anim['timelines']:
        if 'curves' in tl and tl.get('times'):
            while len(tl['curves']) < len(tl['times']):
                tl['curves'].append('stepped')
    fired = []
    for tl in anim['timelines']:
        kind = tl['kind']
        apply_timeline(skel, tl, t, fired)
    return fired


def apply_timeline(skel, tl, time, fired):
    kind = tl['kind']
    times = tl.get('times')
    # ---- bone ----
    if kind == 'bone_rotate':
        bone = skel.bones[tl['bone']]
        if bone.active:
            bone.rotation = get_relative_value(tl, time, MIX_BLEND_SETUP, bone.rotation, bone.data['rotation'])
    elif kind == 'bone_translate':
        bone = skel.bones[tl['bone']]
        if bone.active:
            if times and time < times[0]:
                bone.x = bone.data['x']
                bone.y = bone.data['y']
            else:
                x, y = multi_channel_value(tl, time, 2)
                bone.x = bone.data['x'] + x
                bone.y = bone.data['y'] + y
    elif kind == 'bone_translatex':
        bone = skel.bones[tl['bone']]
        if bone.active:
            bone.x = get_relative_value(tl, time, MIX_BLEND_SETUP, bone.x, bone.data['x'])
    elif kind == 'bone_translatey':
        bone = skel.bones[tl['bone']]
        if bone.active:
            bone.y = get_relative_value(tl, time, MIX_BLEND_SETUP, bone.y, bone.data['y'])
    elif kind == 'bone_scale':
        bone = skel.bones[tl['bone']]
        if bone.active:
            if times and time < times[0]:
                bone.scaleX = bone.data['scaleX']
                bone.scaleY = bone.data['scaleY']
            else:
                x, y = multi_channel_value(tl, time, 2)
                x *= bone.data['scaleX']
                y *= bone.data['scaleY']
                bone.scaleX = x
                bone.scaleY = y
    elif kind == 'bone_scalex':
        bone = skel.bones[tl['bone']]
        if bone.active:
            bone.scaleX = get_scale_value(tl, time, MIX_BLEND_SETUP, bone.scaleX, bone.data['scaleX'])
    elif kind == 'bone_scaley':
        bone = skel.bones[tl['bone']]
        if bone.active:
            bone.scaleY = get_scale_value(tl, time, MIX_BLEND_SETUP, bone.scaleY, bone.data['scaleY'])
    elif kind == 'bone_shear':
        bone = skel.bones[tl['bone']]
        if bone.active:
            if times and time < times[0]:
                bone.shearX = bone.data['shearX']
                bone.shearY = bone.data['shearY']
            else:
                x, y = multi_channel_value(tl, time, 2)
                bone.shearX = bone.data['shearX'] + x
                bone.shearY = bone.data['shearY'] + y
    elif kind in ('bone_shearx', 'bone_sheary'):
        bone = skel.bones[tl['bone']]
        if bone.active:
            attr = 'shearX' if kind == 'bone_shearx' else 'shearY'
            cur = getattr(bone, attr)
            setattr(bone, attr, get_relative_value(tl, time, MIX_BLEND_SETUP, cur, bone.data[attr]))
    elif kind == 'bone_inherit':
        bone = skel.bones[tl['bone']]
        if not bone.active:
            return
        fr = tl['frames']
        if time < fr[0]['time']:
            bone.inherit = INHERIT[bone.data['inherit']]
        else:
            idx = search1([f['time'] for f in fr], time)
            bone.inherit = INHERIT[fr[idx]['inherit']]
    # ---- slot ----
    elif kind == 'slot_rgba':
        slot = skel.slots[tl['slot']]
        if not slot.bone.active:
            return
        if times and time < times[0]:
            slot.color = list(slot.data['color'])
        else:
            vals = multi_channel_value(tl, time, 4)
            slot.color = vals[:4]
    elif kind == 'slot_rgb':
        slot = skel.slots[tl['slot']]
        if not slot.bone.active:
            return
        setup = slot.data['color']
        if times and time < times[0]:
            slot.color = list(setup)
        else:
            r, g, b = multi_channel_value(tl, time, 3)
            slot.color = [r, g, b, slot.color[3]]
    elif kind == 'slot_alpha':
        slot = skel.slots[tl['slot']]
        if not slot.bone.active:
            return
        setup = slot.data['color']
        if times and time < times[0]:
            slot.color[3] = setup[3]
        else:
            slot.color[3] = get_curve_value(tl, time)
    elif kind in ('slot_rgba2', 'slot_rgb2'):
        # darkColor 遊戲忽略（13 班 T4 結論）；light 部分照常套用
        n = 7 if kind == 'slot_rgba2' else 6
        slot = skel.slots[tl['slot']]
        if not slot.bone.active:
            return
        setup = slot.data['color']
        if times and time < times[0]:
            if kind == 'slot_rgba2':
                slot.color = list(setup)
            else:
                slot.color = [setup[0], setup[1], setup[2], slot.color[3]]
        else:
            vals = multi_channel_value(tl, time, n)
            if kind == 'slot_rgba2':
                slot.color = vals[:4]
            else:
                slot.color = vals[:3] + [slot.color[3]]
    elif kind == 'slot_attachment':
        slot = skel.slots[tl['slot']]
        if not slot.bone.active:
            return
        fr = tl['frames']
        if time < fr[0]['time']:
            name = slot.data['attachmentName']
        else:
            name = fr[search1([f['time'] for f in fr], time)]['attachment']
        att = skel.get_attachment(slot.index, name) if name else None
        slot.set_attachment(att)
    # ---- constraints ----
    elif kind == 'ik':
        c = skel.ik[tl['constraint']]
        if not c.active:
            return
        if times and time < times[0]:
            c.mix = c.data['mix']
            c.softness = c.data['softness']
            c.bendDirection = c.data['bendDirection']
            c.compress = c.data['compress']
            c.stretch = c.data['stretch']
            return
        i = search(times, time, 1)
        # Animation.js:1631-1635：blend==setup、alpha=1 → mix=data.mix+(mix-data.mix)*1＝mix（含 bezier 精確取樣）
        c.mix = sample_ik_mix(c, tl, time, i)
        c.softness = sample_ik_soft(c, tl, time, i)
        c.bendDirection = tl['values'][2][i]
        c.compress = bool(tl['values'][3][i])
        c.stretch = bool(tl['values'][4][i])
    elif kind == 'transform':
        c = skel.transform[tl['constraint']]
        if not c.active:
            return
        setup = c.data
        if times and time < times[0]:
            c.mixRotate = setup['mixRotate']
            c.mixX = setup['mixX']
            c.mixY = setup['mixY']
            c.mixScaleX = setup['mixScaleX']
            c.mixScaleY = setup['mixScaleY']
            c.mixShearY = setup['mixShearY']
            return
        vals = multi_channel_value(tl, time, 6)
        c.mixRotate = vals[0]
        c.mixX = vals[1]
        c.mixY = vals[2]
        c.mixScaleX = vals[3]
        c.mixScaleY = vals[4]
        c.mixShearY = vals[5]
    elif kind in ('path_position', 'path_spacing'):
        c = skel.path[tl['constraint']]
        if c.active:
            setup = c.data['position'] if kind == 'path_position' else c.data['spacing']
            cur = c.position if kind == 'path_position' else c.spacing
            val = get_absolute_value(tl, time, MIX_BLEND_SETUP, cur, setup)
            if kind == 'path_position':
                c.position = val
            else:
                c.spacing = val
    elif kind == 'path_mix':
        c = skel.path[tl['constraint']]
        if not c.active:
            return
        setup = c.data
        if times and time < times[0]:
            c.mixRotate = setup['mixRotate']
            c.mixX = setup['mixX']
            c.mixY = setup['mixY']
            return
        vals = multi_channel_value(tl, time, 3)
        c.mixRotate = vals[0]
        c.mixX = vals[1]
        c.mixY = vals[2]
    # ---- physics（none 下 update no-op，但參數照設） ----
    elif kind.startswith('physics'):
        c = skel.physics[tl['constraint']]
        if not c.active:
            return
        attr = {'physics_inertia': 'inertia', 'physics_strength': 'strength',
                'physics_damping': 'damping', 'physics_mass': 'massInverse',
                'physics_wind': 'wind', 'physics_gravity': 'gravity',
                'physics_mix': 'mix'}.get(kind)
        if attr is None:
            return  # physics_reset：none 下無效果
        setup = c.data[attr]
        cur = getattr(c, attr)
        setattr(c, attr, get_absolute_value(tl, time, MIX_BLEND_SETUP, cur, setup))
    elif kind == 'deform':
        slot = skel.slots[tl['slot']]
        if not slot.bone.active:
            return
        att = slot.attachment
        if not att:
            return
        if att['type'] not in ('mesh', 'linkedmesh', 'path', 'boundingbox', 'clipping'):
            return
        weighted = bool(att.get('bones'))
        vlen = att['worldVerticesLength']
        verts = att['vertices']
        deform_length = (len(verts) // 3 * 2) if weighted else vlen
        fr = tl['deforms']
        times = tl['times']
        if time < times[0]:
            slot.deform = []
            return
        full = [full_deform(att, weighted, deform_length, e) for e in fr]
        if time >= times[-1]:
            slot.deform = full[-1]
            return
        frame = search1(times, time)
        percent = get_curve_percent(tl, time, frame)
        prev, nxt = full[frame], full[frame + 1]
        slot.deform = [p + (n - p) * percent for p, n in zip(prev, nxt)]
    elif kind == 'draworder':
        fr = tl['frames']
        if time < fr[0]['time']:
            skel.drawOrder = list(skel.slots)
        else:
            idx = search1([f['time'] for f in fr], time)
            order = fr[idx]['drawOrder']
            skel.drawOrder = [skel.slots[i] for i in order]
    elif kind == 'event':
        fr = tl['frames']
        for ev in fr:
            if ev['time'] <= time:
                fired.append(dict(ev))
    elif kind == 'sequence':
        slot = skel.slots[tl['slot']]
        if not slot.bone.active:
            return
        fr = tl['frames']
        if time < fr[0]['time']:
            slot.sequence_index = -1


def full_deform(att, weighted, deform_length, entry):
    """DeformTimeline 單幀展開：weighted＝偏移；unweighted＝偏移＋setup（runtime SkeletonBinary.js:1005-1012）。"""
    verts = att['vertices']
    if entry is None:
        if weighted:
            return [0.0] * deform_length
        return list(verts[:deform_length])
    start = entry['start']
    vals = entry['values']
    arr = [0.0] * deform_length
    for j, v in enumerate(vals):
        idx = start + j
        if idx < deform_length:
            arr[idx] = v
    if not weighted:
        for i in range(deform_length):
            arr[i] += verts[i]
    return arr


def deform_interp(att, weighted, deform_length, prev_v, next_v, percent):
    # 相容舊簽名（未使用）
    return None


def sample_ik_mix(c, tl, time, i):
    # 精確取樣（含 bezier）
    vals = tl['values'][0]
    cc = tl['curves'][i]
    times = tl['times']
    if cc == 'linear':
        before = times[i]
        v = vals[i]
        return v + (time - before) / (times[i + 1] - before) * (vals[i + 1] - v)
    if cc == 'stepped':
        return vals[i]
    return get_bezier_value(tl, time, i, 0)


def sample_ik_soft(c, tl, time, i):
    vals = tl['values'][1]
    cc = tl['curves'][i]
    times = tl['times']
    if cc == 'linear':
        before = times[i]
        v = vals[i]
        return v + (time - before) / (times[i + 1] - before) * (vals[i + 1] - v)
    if cc == 'stepped':
        return vals[i]
    return get_bezier_value(tl, time, i, 1)


# ---------- 載入 & 驅動 ----------

def resolve_linked_meshes(skel_data):
    """linked mesh：頂點／三角形／UV 取自 parent（SkeletonBinary.js:291-305），
    path 用自身；inheritTimelines 決定 timelineAttachment＝parent 或 self。"""
    skins = [SkinModel(s) for s in skel_data['skins']]
    n_resolved = 0
    for skin in skins:
        for slot_key, atts in skin.attachments.items():
            for name, att in atts.items():
                if att['type'] != 'linkedmesh':
                    continue
                parent = atts.get(att['parent'])
                if parent is None:
                    raise ValueError(f'linked mesh parent 不存在: skin={skin.name} slot={slot_key} '
                                     f'name={name} parent={att["parent"]}')
                att['bones'] = parent.get('bones')
                att['vertices'] = parent['vertices']
                att['worldVerticesLength'] = parent['worldVerticesLength']
                att['triangles'] = parent['triangles']
                att['regionUVs'] = parent['regionUVs']
                att['hullLength'] = parent['hullLength']
                att['edges'] = parent.get('edges')
                att['_timelineAttachmentName'] = att['parent'] if att.get('inheritTimelines') else name
                att['type'] = 'mesh'  # 對后续邏輯等價 mesh
                n_resolved += 1
    skel_data['_linkedResolved'] = n_resolved


def build_skeleton(skel_data, skin_name=None):
    resolve_linked_meshes(skel_data)
    skins = [SkinModel(s) for s in skel_data['skins']]
    skin = None
    if skin_name is not None:
        for s in skins:
            if s.name == skin_name:
                skin = s
                break
    sk = Skeleton(skel_data, skin=skin)
    # 補 data['skins'] as SkinModel list for get_attachment fallback
    sk._skins = skins
    return sk


def skeleton_get_attachment(self, slot_index, name):
    if not name:
        return None
    if self.skin is not None:
        att = self.skin.attachments.get(str(slot_index), {}).get(name)
        if att is not None:
            return att
    if self._skins:
        return self._skins[0].attachments.get(str(slot_index), {}).get(name)
    return None


def main():
    if len(sys.argv) < 5:
        print(__doc__)
        sys.exit(2)
    path, anim_name, t_str, out_path = sys.argv[1:5]
    skin_name = None
    if '--skin' in sys.argv:
        skin_name = sys.argv[sys.argv.index('--skin') + 1]
    t = float(t_str)
    with open(path) as f:
        skel_data = json.load(f)
    sk = build_skeleton(skel_data, skin_name)
    sk.get_attachment = lambda si, nm: skeleton_get_attachment(sk, si, nm)
    anim = skel_data['animations'].get(anim_name)
    if anim is None:
        print(f'animation not found: {anim_name}', file=sys.stderr)
        sys.exit(3)
    sk.set_to_setup_pose()
    fired = apply_timelines(sk, anim, t)
    sk.update_world_transform(0)
    out = {
        'meta': {'skel': path, 'animation': anim_name, 't': t, 'skin': skin_name,
                 'evaluator': 'anim_eval.py (independent, physics=none no-op)',
                 'duration': anim['duration']},
        'bones': [{'name': b.data['name'],
                   'parent': b.parent.data['name'] if b.parent else None,
                   'local': {'x': b.x, 'y': b.y, 'rotation': b.rotation, 'scaleX': b.scaleX,
                             'scaleY': b.scaleY, 'shearX': b.shearX, 'shearY': b.shearY},
                   'world': {'x': b.worldX, 'y': b.worldY, 'a': b.a, 'b': b.b, 'c': b.c, 'd': b.d}}
                  for b in sk.bones],
        'slots': [{'name': s.data['name'],
                   'bone': s.bone.data['name'],
                   'blendMode': s.data['blendMode'],
                   'color': list(s.color),
                   'attachmentName': s.data['attachmentName'],
                   'currentAttachment': (s.attachment['name'] if s.attachment else None),
                   'deform': s.deform if s.deform else None}
                  for s in sk.slots],
        'constraints': {
            'transform': [{'name': c.data['name'], 'mixRotate': c.mixRotate, 'mixX': c.mixX,
                           'mixY': c.mixY, 'mixScaleX': c.mixScaleX, 'mixScaleY': c.mixScaleY,
                           'mixShearY': c.mixShearY, 'active': c.active} for c in sk.transform],
            'ik': [{'name': c.data['name'], 'mix': c.mix, 'softness': c.softness,
                    'bendDirection': c.bendDirection, 'compress': c.compress,
                    'stretch': c.stretch, 'active': c.active} for c in sk.ik],
            'path': [{'name': c.data['name'], 'position': c.position, 'spacing': c.spacing,
                      'mixRotate': c.mixRotate, 'mixX': c.mixX, 'mixY': c.mixY,
                      'active': c.active} for c in sk.path],
        },
        'drawOrder': [s.data['name'] for s in sk.drawOrder],
    }
    with open(out_path, 'w') as f:
        json.dump(out, f, ensure_ascii=False)
    print(f'written {out_path} bones={len(out["bones"])} slots={len(out["slots"])} fired_events={len(fired)}')


if __name__ == '__main__':
    main()
