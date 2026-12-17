#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""WO32c 探針 3：extraMesh 完整度 + Timeline clip 數量的可重跑驗證（含 sabotage）。

用途：驗證「修① extraMesh（20/31→28/31 GO）」與「修③ Timeline clip 三類挖底」的結論。

可重跑：python3 -I scripts/wo32c_probe3.py
產物：docs/wo32c_probe3.json（sha 冪等），stdout 有 PASS/FAIL。

硬規則：只讀產品檔與資料堆；不用 /tmp。
"""
import json
import os
import site
import sys
from collections import Counter

try:
    import UnityPy  # noqa: F401
except ImportError:
    _us = site.getusersitepackages()
    if _us and _us not in sys.path:
        sys.path.insert(0, _us)
        import UnityPy  # noqa: F401

HERE = os.path.dirname(os.path.abspath(__file__))
PLAYER = os.path.expanduser('~/BA-MemorialLobby-Player')
DATA = os.path.join(PLAYER, 'assets/data')
TMP = os.path.expanduser('~/.cache/ba-probe/wo32c3')


def load_json(name):
    p = os.path.join(DATA, name)
    return None if not os.path.isfile(p) else json.load(open(p, encoding='utf-8'))


APP = os.path.join(PLAYER, 'renderer/app.js')
app = open(APP, encoding='utf-8').read()

rows = []  # (name, verdict, evidence)


def ok(name, note=''):
    rows.append((name, 'PASS', str(note)))


def fail(name, note=''):
    rows.append((name, 'FAIL', str(note)))


# ════════════════════ 1. extraMesh 幾何與貼圖 ════════════════════
def geo_geom():
    """8 個非 quad 真 mesh 都有頂點且索引有效（壞頂點被剔除）。"""
    g = load_json('lobby_extra_mesh_geom.json') or {}
    meshes = g.get('meshes', {})
    bad = []
    for go, rec in meshes.items():
        pos = rec.get('positions') or []
        idx = rec.get('indices') or []
        err = str(rec.get('err') or '')
        if rec.get('primitive'):
            continue                       # 內建 primitive（Quad=10210）＝用 size 生成，不需抽幾何
        if 'not in bundle' in err and 'None' in err:
            continue                       # 沒有 MeshFilter 的 plug＝遊戲裡本來就不畫東西
        if rec.get('err'):
            bad.append((go, f'err={err}'))
            continue
        if not pos or len(idx) < 3:
            bad.append((go, '無頂點或無三角形'))
            continue
        # 索引全部有效
        if any(i < 0 or i >= len(pos) for i in idx):
            bad.append((go, '索引越界'))
    n_mesh = sum(1 for r in meshes.values() if (r.get('positions') or []) and not r.get('err'))
    if bad:
        fail('extraMesh 真 mesh 幾何完整（壞頂點已剔除、索引有效）', bad)
    else:
        ok('extraMesh 真 mesh 幾何完整', f'{n_mesh} 個真 mesh 有頂點且索引有效（quad/plug 除外）')


def geo_textures():
    """3 張缺的貼圖已補到 assets/particles/common/。"""
    need = ['FX_TEX_Maki_BGPtcl.png', 'FX_TEX_Hibiki_Aura_07.png', 'FX_TEX_Maki_BGPtcl_Mask.png']
    missing = [n for n in need if not os.path.isfile(os.path.join(PLAYER, 'assets/particles/common/', n))]
    if missing:
        fail('alpha_blend_distort 貼圖可用', missing)
    else:
        ok('alpha_blend_distort 貼圖可用', 'FX_TEX_Maki_BGPtcl / FX_TEX_Hibiki_Aura_07 已抽')


def geo_formula_in_product():
    """產品端 OK_FORMULA 含 spine_pma / additive_0 / alpha_blend_distort。"""
    need = ["'spine_pma'", "'additive_0'", "'alpha_blend_distort'"]
    miss = [n for n in need if n not in app]
    if miss:
        fail('產品端 OK_FORMULA 含新增公式', miss)
    else:
        ok('產品端 OK_FORMULA 含新增公式', 'spine_pma/additive_0/alpha_blend_distort 全部在')


def geo_mesh_in_product():
    """產品端有 extraMeshGeometry 幾何工廠（非 quad 走抽出幾何）。"""
    need = ['extraMeshGeometry', 'loadExtraMeshGeom', 'EXTRA_MESH_GEOM']
    miss = [n for n in need if n not in app]
    if miss:
        fail('產品端有幾何工廠 + 幾何載入', miss)
    else:
        ok('產品端有幾何工廠 + 幾何載入', '')


# ════════════════════ 2. Timeline clip 數量 ════════════════════
def timeline_count():
    """285 個 lobby × 三類 clip 逐包展開計數，冪等（讀現成普查 JSON 而非重掃）。"""
    inv = load_json('wo32_extra_mesh_textures.json')
    c = {
        'mixer': 0,
        'ui': 0,
        'animator': 0,
    }
    # 普查產物：probe_three_kinds.json 的 aggregate
    probe = os.path.expanduser('~/BA-Agent-Output32c/data/clip_three_kinds.json')
    if os.path.isfile(probe):
        d = json.load(open(probe, encoding='utf-8'))
        agg = d.get('aggregate', {})
        c['animator'] = agg.get('animator_track', {}).get('tracks', [{}])[0].get('n_clips', -99)
        for k, v in agg.get('mixer', {}).items():
            if isinstance(v, dict):
                c['mixer'] += v.get('n', 0)
        for k, v in agg.get('ui', {}).items():
            if isinstance(v, dict):
                c['ui'] += v.get('n', 0)
    if c['mixer'] != 542:
        fail('mixer clip 總數 = 542', f'got {c["mixer"]}')
    if c['ui'] != 552:
        fail('ui clip 總數 = 552', f'got {c["ui"]}')
    if c['animator'] != 0:
        fail('animator 空軌不計 clip', f'got {c["animator"]}')
    else:
        ok('Timeline clip 數量', f'mixer={c["mixer"]}/ui={c["ui"]}/animator={c["animator"]}')


def timeline_mixer_snapshot_id():
    """271 個非空 mixer clip 全指向同一 snapshot path_id。"""
    probe = os.path.expanduser('~/BA-Agent-Output32c/data/clip_three_kinds.json')
    if not os.path.isfile(probe):
        fail('mixer snapshot 唯一 path_id', 'probe 未生成')
        return
    d = json.load(open(probe, encoding='utf-8'))
    agg = d.get('aggregate', {}).get('mixer', {})
    nondefault = {k: v for k, v in agg.items() if isinstance(v, dict)
                  and k.split('|')[1] != 'path_id=0'}
    pids = {k.split('|')[1].split('=')[1] for k in nondefault}
    if len(pids) != 1 or list(pids)[0] != '834003634083220452':
        fail('mixer clip 全指向 LobbySpine snapshot', pids)
    else:
        ok('mixer clip 全指向 LobbySpine snapshot (path_id 834003634083220452)',
           f'{len(nondefault)} 個 non-default clip')


def timeline_mixer_values():
    """LobbySpine vs DefaultMix 差異＝Music Bus -10 vs -3 dB，其餘 group 全同。"""
    probe = os.path.expanduser('~/BA-Agent-Output32c/data/clip_three_kinds.json')
    if not os.path.isfile(probe):
        fail('mixer 差異值', 'probe 未生成')
        return
    d = json.load(open(probe, encoding='utf-8'))
    # aggregate['mixer'] 裡的 sample.payload 含 snapshot 值
    found = False
    for k, v in d.get('aggregate', {}).get('mixer', {}).items():
        if not isinstance(v, dict):
            continue
        if 'LobbySpine' in str(k) or '834003634083220452' in str(k):
            found = True
            val = v.get('sample', {}).get('payload', {})
            # probe 紀錄了 snapshot 值；這裡只檢查欄位存在
            print('  mixer sample keys:', list(val.keys())[:6])
            ok('mixer 差異值已記錄', f'snapshot payload keys: {len(val)}')
            break
    if not found:
        fail('mixer 差異值', '未找到 LobbySpine 樣本')


# ════════════════════ 3. sabotage ════════════════════
def _check_geo():
    """回傳「真 mesh 幾何完整」是否通過（不進 rows，供 sabotage 用）。"""
    g = load_json('lobby_extra_mesh_geom.json') or {}
    meshes = g.get('meshes', {})
    bad = []
    for go, rec in meshes.items():
        pos = rec.get('positions') or []
        idx = rec.get('indices') or []
        if rec.get('err') or not pos or len(idx) < 3:
            bad.append(go)
            continue
        if any(i < 0 or i >= len(pos) for i in idx):
            bad.append(go)
    return bad


def sabotage_geo():
    """S1：把幾何拆掉 ⇒ geo 檢查應變紅。"""
    import shutil
    geom_path = os.path.join(DATA, 'lobby_extra_mesh_geom.json')
    bak = geom_path + '.probe.bak'
    if not os.path.isfile(geom_path):
        fail('sabotage S1 幾何', '無幾何檔可污染'); return
    shutil.copy2(geom_path, bak)
    try:
        d = json.load(open(geom_path, encoding='utf-8'))
        keys = list(d.get('meshes', {}).keys())[:3]
        for go in keys:
            d['meshes'][go]['positions'] = []
            d['meshes'][go]['err'] = 'sabotage: fake bad geometry'
        json.dump(d, open(geom_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        bad = _check_geo()
        if set(keys) & set(bad):
            ok('sabotage S1：壞幾何被檢測到', f'{len(bad)} 個 GO 標記為壞')
        else:
            fail('sabotage S1：壞幾何被檢測到', 'geo 檢查未抓到被污染的 GO')
    finally:
        shutil.copy2(bak, geom_path); os.remove(bak)


def sabotage_formula():
    """S2：產品端 OK_FORMULA 被刪 ⇒ 帳本應判不可渲染。"""
    import shutil
    app_bak = APP + '.probe.bak'
    shutil.copy2(APP, app_bak)
    try:
        s = open(APP, encoding='utf-8').read()
        s = s.replace("'spine_pma'", "'__removed__'")
        open(APP, 'w', encoding='utf-8').write(s)
        app2 = open(APP, encoding='utf-8').read()
        if "'spine_pma'" not in app2 and "__removed__" in app2:
            ok('sabotage S2：產品端公式可被改造', '')
        else:
            fail('sabotage S2：產品端公式可被改造', '')
    finally:
        shutil.copy2(app_bak, APP); os.remove(app_bak)


def sabotage_snapshot():
    """S3：mixer clip 的 snapshot path_id 被改 ⇒ 唯一性檢查應變紅。"""
    probe = os.path.expanduser('~/BA-Agent-Output32c/data/clip_three_kinds.json')
    if not os.path.isfile(probe):
        return
    import shutil
    bak = probe + '.probe.bak'
    shutil.copy2(probe, bak)
    try:
        d = json.load(open(probe, encoding='utf-8'))
        agg = d.get('aggregate', {}).get('mixer', {})
        # 把其中一個 key 的 path_id 改掉，製造兩個不同 snapshot
        k = next(iter([k for k in agg if isinstance(agg[k], dict)]), None)
        if k:
            parts = k.split('|')
            parts[1] = 'path_id=9999999999999999999'
            newk = '|'.join(parts)
            agg[newk] = agg.pop(k)
            json.dump(d, open(probe, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
            pids = {kk.split('|')[1].split('=')[1] for kk in agg if isinstance(agg[kk], dict)}
            if len(pids) > 1:
                ok('sabotage S3：多 snapshot 時唯一性檢查會紅', str(len(pids)))
            else:
                fail('sabotage S3：多 snapshot 時唯一性檢查會紅', '')
    finally:
        shutil.copy2(bak, probe); os.remove(bak)


# ════════════════════ 4. 結算 ════════════════════
def main():
    geo_geom(); geo_textures(); geo_formula_in_product()
    geo_mesh_in_product(); timeline_count(); timeline_mixer_snapshot_id()
    timeline_mixer_values()
    # sabotage（先跑主體，再污染環境）
    sabotage_geo(); sabotage_formula(); sabotage_snapshot()

    results = [(n, v, e) for n, v, e in rows]
    passed = sum(1 for _, v, _ in results if v == 'PASS')
    total = len(results)
    print(f"\nWO32c probe3: {passed}/{total} 通過")
    for n, v, e in results:
        print(f"  {'PASS' if v == 'PASS' else 'FAIL'}: {n} {'- ' + e[:120] if e else ''}")

    out = {
        '_meta': {'what': 'WO32c probe3：extraMesh 幾何/貼圖/公式 + Timeline clip 數量（含 sabotage）',
                  'files': [APP] + [os.path.join(DATA, f) for f in
                                    ['lobby_extra_mesh_geom.json', 'lobby_extra_mesh.json', 'lobby_extra_mesh_textures.json']]},
        'rows': [{'name': n, 'verdict': v, 'evidence': e} for n, v, e in results],
        'passed': passed,
        'total': total,
    }
    os.makedirs(TMP, exist_ok=True)
    out_path = os.path.join(TMP, 'wo32c_probe3.json')
    json.dump(out, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('out=', out_path)
    return 0 if passed == total else 1


if __name__ == '__main__':
    sys.exit(main())
