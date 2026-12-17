#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""抽出「未渲染 18 個 extra mesh GO」的真 mesh 幾何 + 材質 shader 資訊。

背景：`lobby_extra_mesh.json` 的 `mesh_path_id` 是 **prefab 內的 GO/MeshFilter
節點 path_id**，不是 Mesh 資產本身的 path_id，而且 bundle 名不含廳名
（全是 `ui-uilobbyelement-_mxload-prefabs-...`），所以必須逐包掃 GO 樹反查。

做法（有界）：
  1. 只掃 294 個 `ui-uilobbyelement-*prefabs*` bundle（不碰 26,565 全庫）
  2. 每包建 GameObject / MeshFilter / Mesh 的 path_id 表
  3. 用 GO 名稱（如 `Akari_bg`）定位 → MeshFilter.m_Mesh → Mesh 資產
  4. 抽頂點 / UV0 / 索引 / AABB
  5. 一次一包、讀完 del + gc，禁 /tmp（暫存 ~/.cache/ba-probe/wo32c/）

用法：python3 -I scripts/extract_extra_mesh_geom.py
產物：assets/data/lobby_extra_mesh_geom.json
"""
import gc
import json
import math
import os
import site
import struct
import sys

try:
    import UnityPy  # noqa: F401
except ImportError:
    # `-I` 隔離模式會把 user site-packages 從 sys.path 移除，而 UnityPy 裝在
    # ~/.local/lib/python3.14/site-packages。手動加回來（仍保持 -I 的 cwd 隔離）。
    _us = site.getusersitepackages()
    if _us and _us not in sys.path:
        sys.path.insert(0, _us)
        import UnityPy  # noqa: F401

def stride_of(vd):
    """每個頂點佔幾個 byte。

    最權威的值就是 Unity 自己給的 `len(m_DataSize) / m_VertexCount`——
    它等於 Σ(dimension × 每分量 byte)，其中 format 決定每分量大小：
      Float32=4 / Float16=2 / UNorm8=1 / UNorm16=2 / UInt32=4 …
    ⚠️ 2026-11-08 我第一版把 VAF_BYTES 當成「每通道 byte」且忘了乘 dimension，
    在 Akari_bg（ch0=Pos3×f32、ch3=Color4×u8、ch4=UV2×f32）算出 12 而實際是 24
    ⇒ 每兩個頂點只讀到一個（471→236）、索引全越界；連 CH0060BG 的「4e31 壞頂點」
    也只是 stride 串位的假象。直接用 Unity 的總長反推，不再自己加總。
    """
    raw = vd.m_DataSize
    nv = vd.m_VertexCount
    if not raw or nv <= 0:
        return 0
    s = len(raw) // nv
    # 自檢：stride 必須 ≥ 所有 channel 的 (offset + dim×每分量 byte)
    VAF_BYTES = {0: 4, 1: 2, 2: 1, 3: 1, 4: 2, 5: 2, 6: 2, 7: 1, 8: 1, 9: 1, 10: 4, 11: 4}
    need = max((c.offset + c.dimension * VAF_BYTES.get(c.format, 4)) for c in vd.m_Channels if c.dimension)
    return s if s >= need else need


# Unity 內建 mesh 的固定 path_id（它們不在 bundle 裡，是引擎資源）。
# Quad=10210 是本專案 7 個 quad 類 GO 用的那個 ⇒ 幾何可由 size 直接生成，不必讀 bundle。
PRIMITIVE_PIDS = {10202: 'Cube', 10206: 'Cylinder', 10207: 'Sphere',
                  10209: 'Capsule', 10210: 'Quad', 10211: 'Plane'}

PLAYER = os.path.expanduser('~/BA-MemorialLobby-Player')
EM = os.path.join(PLAYER, 'assets/data/lobby_extra_mesh.json')
OUT = os.path.join(PLAYER, 'assets/data/lobby_extra_mesh_geom.json')
BUNDLE_ROOT = os.path.expanduser('~/JP_Bundles_Unzipped')
CACHE = os.path.expanduser('~/.cache/ba-probe/wo32c')


def load_targets():
    d = json.load(open(EM, encoding='utf-8'))
    tgt = {}
    for lobby, v in (d.get('lobbies') or {}).items():
        for r in (v.get('meshes') or []):
            ok = r.get('renderable') and r.get('quad') and any(
                m.get('formula') == 'lobby_order' and m.get('texture_available')
                for m in (r.get('materials') or []))
            if ok:
                continue
            tgt.setdefault(r.get('go'), []).append(
                dict(lobby=lobby, quad=r.get('quad'), size=r.get('size'),
                     category=r.get('category'), chain=r.get('chain'),
                     materials=r.get('materials')))
    return tgt


def prefab_bundles():
    cp = os.path.join(CACHE, 'prefab_bundles.txt')
    if os.path.isfile(cp):
        return [l.strip() for l in open(cp) if l.strip()]
    os.makedirs(CACHE, exist_ok=True)
    out = []
    for dirpath, _d, names in os.walk(BUNDLE_ROOT):
        for n in names:
            if 'prefabs' in n and 'uilobbyelement' in n:
                out.append(os.path.join(dirpath, n))
    open(cp, 'w').write('\n'.join(out))
    return out


def _aabb(b):
    """UnityPy 的 Vector3f 是小寫 x/y/z（不是 Unity C# 的 X/Y/Z）。"""
    def g(v, k):
        return float(getattr(v, k, getattr(v, k.upper(), 0.0)))
    return dict(min=[round(g(b.m_Center, 'x') - g(b.m_Extent, 'x'), 6),
                     round(g(b.m_Center, 'y') - g(b.m_Extent, 'y'), 6)],
                max=[round(g(b.m_Center, 'x') + g(b.m_Extent, 'x'), 6),
                     round(g(b.m_Center, 'y') + g(b.m_Extent, 'y'), 6)])


def read_positions(m):
    """m_Vertices 在新版 Unity mesh 上是 **None**（UnityPy 只給 m_VertexData.m_DataSize
    原始 bytes）⇒ 必須自己按 channel 0（Position, dim 3, float32）解。
    第一版直接讀 m_Vertices 就是這裡炸的。"""
    vd = m.m_VertexData
    chs = list(vd.m_Channels)
    stride = stride_of(vd)
    raw = vd.m_DataSize
    nv = vd.m_VertexCount
    if not raw or nv <= 0:
        return []
    off = chs[0].offset
    out = []
    for i in range(nv):
        x, y, _z = struct.unpack_from('<3f', raw, i * stride + off)
        # 剔除壞頂點（NaN/Inf/離譜量級）。CH0060BG_home 有一個 4.0e31 的頂點會把
        # bbox 撐爆成 4e34 ⇒ 整塊背景畫到視窗外，等於沒畫。
        if not (math.isfinite(x) and math.isfinite(y)) or abs(x) > 1e6 or abs(y) > 1e6:
            continue
        out.append([round(x, 6), round(y, 6)])
    return out


def read_uv0(m):
    """UV0。Unity 的 ChannelInfo **本身就有 offset 欄位**，不要自己累加 dimension
    （第一版自己算 stride 偏移，在 channel 1/2 dim=0 的 mesh 上會算錯）。
    Channel 索引 4 = UV0，dimension 2，format 0 = float32。"""
    vd = m.m_VertexData
    chs = list(vd.m_Channels)
    stride = stride_of(vd)
    uv = chs[4]
    if uv.dimension == 0 or not vd.m_DataSize:
        return []          # 這個 mesh 沒有 UV0（純色/裝飾用），呼叫端要能接受
    off = uv.offset
    raw = vd.m_DataSize
    nv = vd.m_VertexCount
    out = []
    for i in range(nv):
        u, v = struct.unpack_from('<2f', raw, i * stride + off)
        out.append([round(u, 6), round(v, 6)])
    return out


def read_indices(m):
    """IndexBuffer 在 UnityPy 1.25 回傳的是**原始 bytes 的 list**，不是解析好的
    int list（直接 max() 會得到 255＝位元組最大值，看起來像壞資料）。要自己 unpack。
    m_IndexFormat: 0=UInt16, 1=UInt32。"""
    raw = bytes(m.m_IndexBuffer)
    if not raw:
        return []
    sz = 2 if m.m_IndexFormat == 0 else 4
    n = len(raw) // sz
    fmt = '<%d%s' % (n, 'H' if sz == 2 else 'I')
    idx = list(struct.unpack_from(fmt, raw, 0))
    nv = m.m_VertexData.m_VertexCount
    # 自檢：索引必須全部落在頂點範圍內，否則寧可回空也不要送出壞幾何
    return idx if all(0 <= i < nv for i in idx) else []


def filter_bad_vertices(positions, indices):
    """去掉壞頂點並重建 index（把被去掉的三角形整個丟掉，不重映射）。
    回傳 (positions, indices, n_dropped)。"""
    good = [i for i, p in enumerate(positions)
            if math.isfinite(p[0]) and math.isfinite(p[1])
            and abs(p[0]) <= 1e6 and abs(p[1]) <= 1e6]
    if len(good) == len(positions):
        return positions, indices, 0
    remap = {old: new for new, old in enumerate(good)}
    newpos = [positions[i] for i in good]
    newidx = []
    for t in range(0, len(indices) - 2, 3):
        tri = indices[t:t + 3]
        if all(v in remap for v in tri):
            newidx.extend(remap[v] for v in tri)
    return newpos, newidx, len(positions) - len(good)


def main():
    targets = load_targets()
    names = set(targets)
    print(f'目標 GO 名 {len(names)} 個')
    bundles = prefab_bundles()
    print(f'prefab bundle {len(bundles)} 個')

    found = {}
    for i, bp in enumerate(bundles):
        names_left = names - set(found)
        if not names_left:
            break
        try:
            env = UnityPy.load(bp)
        except Exception as e:
            print(f'  skip {os.path.basename(bp)}: {e}')
            continue
        objs = list(env.objects)
        by_type = {}
        for o in objs:
            by_type.setdefault(o.type.name, []).append(o)
        hit = []
        for o in (by_type.get('GameObject') or []):
            try:
                d = o.read()
            except Exception:
                continue
            if d.m_Name in names_left:
                hit.append((o, d))
        if hit:
            print(f'[{i+1}/{len(bundles)}] {os.path.basename(bp)[:60]} '
                  f'命中 {[d.m_Name for _, d in hit]}')
            # path_id 可能是 int 也可能是 str（不同 UnityPy 路徑），一律 int() 後比對
            mf_by_pid = {int(o.path_id): o for o in (by_type.get('MeshFilter') or [])}
            mesh_by_pid = {int(o.path_id): o for o in (by_type.get('Mesh') or [])}
            for _o, d in hit:
                rec = dict(bundle=os.path.basename(bp))
                try:
                    for c in d.m_Component:
                        ptr = c.component if hasattr(c, 'component') else c
                        if getattr(ptr, 'type', None) is not None and ptr.type.name == 'MeshFilter':
                            mfo = mf_by_pid.get(int(ptr.path_id))
                            if mfo is None:
                                rec['err'] = 'MeshFilter not found'
                                continue
                            mfd = mfo.read()
                            mesh_pid = int(mfd.m_Mesh.m_PathID) if mfd.m_Mesh else None
                            rec['mesh_asset_pid'] = str(mesh_pid)
                            mo = mesh_by_pid.get(mesh_pid)
                            if mo is None:
                                # by_type 用 ObjectReader.path_id，可能與 PPtr.m_PathID 型別不同
                                for o2 in (by_type.get('Mesh') or []):
                                    if int(o2.path_id) == mesh_pid:
                                        mo = o2
                                        break
                            if mo is None:
                                if mesh_pid in PRIMITIVE_PIDS:
                                    # 內建 Unity primitive（Quad=10210 等）不在 bundle 裡，
                                    # 幾何由引擎提供 ⇒ 產品端用 size 自行生成四邊形即可。
                                    rec['primitive'] = PRIMITIVE_PIDS[mesh_pid]
                                    rec['err'] = None
                                    found.setdefault(d.m_Name, rec)
                                    continue
                                rec['err'] = f'Mesh asset {mesh_pid} not in bundle'
                                continue
                            mm = mo.read()
                            if mm.m_VertexData is None or not mm.m_VertexData.m_VertexCount:
                                rec['err'] = ('Mesh 存在但無 CPU 頂點資料'
                                              '（m_VertexData 為 None：GPU-only / 內建 primitive）')
                                # 內建 Unity primitive（Cube=10202 / Sphere=10207 / Quad=10210…）
                                if mesh_pid in PRIMITIVE_PIDS:
                                    rec['primitive'] = PRIMITIVE_PIDS[mesh_pid]
                                    rec['err'] = None if False else rec['err']
                                continue
                            b = mm.m_LocalAABB
                            _pos = read_positions(mm)
                            _uv = read_uv0(mm)
                            _idx = read_indices(mm)
                            _pos, _idx, _ndrop = filter_bad_vertices(_pos, _idx)
                            rec.update(
                                mesh_name=mm.m_Name,
                                positions=_pos,
                                uvs=_uv,
                                indices=_idx,
                                n_bad_vertices=_ndrop,
                                bounds=_aabb(b),
                            )
                            break
                except Exception as e:
                    rec['err'] = repr(e)
                found.setdefault(d.m_Name, rec)
        del env, objs, by_type
        gc.collect()

    missing = sorted(names - set(found))
    res = {
        '_meta': {
            'what': '未渲染 18 個 extra mesh GO 的真 mesh 幾何（WO32c 修①）',
            'source': EM, 'n_targets': len(targets), 'n_found': len(found),
            'n_missing': len(missing), 'bundle_root': BUNDLE_ROOT,
            'note': '只抽幾何/uv/index；貼圖沿用 assets/particles/common/*.png',
        },
        'meshes': found,
        'targets': targets,
        'MISSING': missing,
    }
    json.dump(res, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f'\n找到 {len(found)}/{len(targets)}，缺 {missing}')
    for k, v in found.items():
        print(f"  {k:28s} verts={len(v.get('positions') or [])} "
              f"idx={len(v.get('indices') or [])} err={v.get('err')}")
    print('out=', OUT)
    return 0


if __name__ == '__main__':
    sys.exit(main())
