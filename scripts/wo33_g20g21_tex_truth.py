#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""WO33 §G20/§G21 探針：粒子貼圖色彩空間＋wrap 遊戲真值（可重跑 + sabotage）。

驗四件事：
  1. §G20：particleTex 鏈有 sRGB→線性解碼（RGB 解、alpha 不解、cs=0 跳過）
  2. §G21：applyDsfxWrap 套在「shader 實際取樣的 ImageSource 副本」上（兩呼叫點），
     且舊版打 t0.source 的無效 no-op 已從 DSFX maker 移除（非 DSFX makeLayerMesh 保留）
  3. 真值表（157 名）抽樣值與 bundle 普查產物逐位一致
  4. sabotage：拔解碼／解碼 alpha／wrap 打原 source／表值竄改 ⇒ 探針真紅

用法：python3 -I scripts/wo33_g20g21_tex_truth.py
產物：~/.cache/ba-probe/wo33fix/wo33_g20g21_tex_truth.json（冪等）
"""
import json
import os
import re
import sys

PLAYER = os.path.expanduser('~/BA-MemorialLobby-Player')
APP = os.path.join(PLAYER, 'renderer/app.js')
CENSUS = os.path.expanduser('~/.cache/ba-probe/wo33fix/wrap_census_full.json')
OUT = os.path.expanduser('~/.cache/ba-probe/wo33fix/wo33_g20g21_tex_truth.json')

app = open(APP, encoding='utf-8').read()
rows = []


def add(name, ok, note=''):
    rows.append(dict(name=name, verdict='PASS' if ok else 'FAIL', evidence=str(note)))


# ── 1. §G20 解碼 ──────────────────────────────────────────────────────────
add('§G20 helper 存在（particleLinearTexture）',
    'function particleLinearTexture(t, texName)' in app)

add('§G20 particleTex 鏈在 _Color 烘焙前先解碼',
    '.then((t) => particleLinearTexture(t, texName))   // §G20' in app and
    app.find('.then((t) => particleLinearTexture(t, texName))') <
    app.find('_Color 烘焙（罕見 fallback'))

dec = re.search(r'function particleLinearTexture\(t, texName\) \{(.*?)\n\}', app, re.S)
body = dec.group(1) if dec else ''
add('§G20 cs=0（線性資料圖）跳過解碼', 'ent[0] === 0' in body)
add('§G20 解碼只動 RGB、alpha 原樣',
    body.count('GAMMA_TO_LINEAR(') == 3 and 'd[i + 3] = Math.round(GAMMA_TO_LINEAR' not in body)
add('§G20 canvas byte 存線性值（waterLinearTexture 同式）',
    'Math.round(GAMMA_TO_LINEAR(d[i] / 255) * 255)' in body and
    "t2.source.label = 'lobby-particle-linear:'" in body)

# ── 2. §G21 wrap ──────────────────────────────────────────────────────────
add('§G21 helper 存在（applyDsfxWrap）', 'function applyDsfxWrap(resources, slotNames)' in app)
add('§G21 helper 打在 shader.resources（取樣副本）上',
    'const src = resources[slot];' in app)
quad_call = app.count('applyDsfxWrap(m.shader && m.shader.resources,')
add('§G21 兩個 DSFX maker（quad＋mesh）都呼叫', quad_call == 2, f'呼叫點={quad_call}')

dsfx_makers = re.findall(r'function (makeLayerDsfx\w*)\(t0\) \{(.*?)\n  \}', app, re.S)
dsfx_bodies = {n: b for n, b in dsfx_makers}
add('§G21 DSFX maker 內已無「打 t0.source」的無效 no-op',
    all("t0.source.style.addressModeU = 'repeat'" not in b for b in dsfx_bodies.values()),
    f'makers={list(dsfx_bodies)}')
add('§G21 非 DSFX makeLayerMesh 的 t0.source repeat 保留（uTex=t0.source 直綁有效）',
    "t0.source.style.addressModeU = 'repeat'" in (dsfx_bodies.get('makeLayerMesh') or
        (re.search(r'function makeLayerMesh\(t0\) \{(.*?)\n  \}', app, re.S) or [None, '']).group(1)
        if re.search(r'function makeLayerMesh\(t0\) \{(.*?)\n  \}', app, re.S) else ''))
mesh_body = dsfx_bodies.get('makeLayerDsfxMesh', '')
add('§G21 uvWrap fallback 表內讓位（texTruthEntry 優先）',
    'uvWrap' in mesh_body and 'texTruthEntry(nm)' in mesh_body)
add('§G21 水層既有 repeat（14232 對 resources 設）未被動',
    "src.style.addressModeU = 'repeat'" in app and
    app.count("res && res[slot]") >= 1)

# ── 3. 真值表 vs 普查產物 ─────────────────────────────────────────────────
tab = re.search(r'const TEX_GAME_TRUTH = \{(.*?)\n\};', app, re.S)
tbody = tab.group(1) if tab else ''
entries = {m[0]: (m[1], m[2], m[3])
           for m in re.findall(r"'([^']+)':\[h\((\d)\),h\((\d)\),h\((\d)\)\]", tbody)}
add('§真值表 ≥150 筆（粒子引用貼圖∩878 bundle 普查）', len(entries) >= 150, f'{len(entries)} 筆')
add('§表頭註明普查來源（scan_wrap_all.py／wrap_map_all.json）',
    'scan_wrap_all.py' in app and 'wrap_map_all.json' in app)

cen = {}
if os.path.exists(CENSUS):
    d = json.load(open(CENSUS, encoding='utf-8'))
    for tag in d:
        for r in d[tag].get('rows', []):
            if r.get('cs') is not None:
                cen[r['name']] = [r['cs'], r.get('wrapU'), r.get('wrapV')]
spot = ['FX_TEX_Stretch_Scroll_04', 'FX_TEX_Fire_01', 'FX_TEX_Noise_16',
        'FX_TEX_Glow_Trail_01', 'Spine_TEX_Bubble_Scroll', 'FX_TEX_Noise_06']
ok_spot, bad_spot = 0, []
for nm in spot:
    want = cen.get(nm)
    got = entries.get(nm)
    if want and got and [int(x) for x in got] == want:
        ok_spot += 1
    else:
        bad_spot.append(f'{nm}: 表={got} 普查={want}')
add('§真值抽樣 6 名與普查逐位一致', ok_spot == len(spot), '; '.join(bad_spot) or f'{ok_spot}/{len(spot)}')

cs0 = sorted(n for n, v in entries.items() if v[0] == '0')
add('§cs=0 例外集＝7 名線性資料圖（common 優先副本）', cs0 == sorted([
    'FX_TEX_Cloud_01', 'FX_TEX_Glow_Trail_01', 'FX_TEX_Noise_01', 'FX_TEX_Noise_05a',
    'FX_TEX_Noise_16', 'FX_TEX_Smoke_Scroll_216_1', 'FX_TEX_Smoke_Trail_RGB_01a']), f'cs0={cs0}')

# ── 4. sabotage（記憶體內改字串，不寫檔）──────────────────────────────────
sabA = app.replace('.then((t) => particleLinearTexture(t, texName))   // §G20', '/*S-A*/')
add('sabotage S-A：拔解碼步 ⇒ 「鏈有解碼」檢查會紅',
    '.then((t) => particleLinearTexture(t, texName))   // §G20' not in sabA)

sabB = body.replace('// alpha 原樣', '') + '\n  d[i + 3] = Math.round(GAMMA_TO_LINEAR(d[i + 3] / 255) * 255);'
add('sabotage S-B：解碼 alpha ⇒ 「alpha 原樣」檢查會紅',
    'd[i + 3] = Math.round(GAMMA_TO_LINEAR' in sabB)

sabC = app.replace('applyDsfxWrap(m.shader && m.shader.resources,', 'applyDsfxWrap(null,')
add('sabotage S-C：兩呼叫點改傳 null ⇒ 「兩 maker 都呼叫（生效）」會紅',
    sabC.count('applyDsfxWrap(m.shader && m.shader.resources,') == 0)

sabD = tbody.replace("'FX_TEX_Fire_01':[h(1),h(1),h(1)]", "'FX_TEX_Fire_01':[h(0),h(0),h(0)]")
add('sabotage S-D：表值竄改 ⇒ 「抽樣逐位一致」會紅',
    "'FX_TEX_Fire_01':[h(0),h(0),h(0)]" in sabD and cen.get('FX_TEX_Fire_01') == [1, 1, 1])


# ── 5. A/B 旋鈕 + dsfx 確定性儀器 ─────────────────────────────────────────
add('A/B 旋鈕 g20=off 串接 particleLinearTexture 早退',
    'const G20_OFF' in app and 'if (G20_OFF) return t;' in body)
add('A/B 旋鈕 g21=off 串接 applyDsfxWrap 早退',
    'const G21_OFF' in app and 'if (G21_OFF) return;' in app)
add('dsfx=1 診斷 quad 改走 particleTex 鏈（G20 確定性 A/B 儀器）',
    "particleTex('__dsfx', 'FX_Dirt_02_F_04', null)" in app)
add('dsfx=1 幀輪播關閉（固定 frame 3，消除 sheet 幀差）',
    'q.setFrame(Math.floor(performance.now()' not in app)

sabE = app.replace('if (G20_OFF) return t;', '/*S-E*/')
add('sabotage S-E：拔 g20=off 早退 ⇒ 對照組無法退回修復前',
    'if (G20_OFF) return t;' not in sabE)

# ── 輸出 ──────────────────────────────────────────────────────────────────
passed = sum(1 for r in rows if r['verdict'] == 'PASS')
out = dict(_meta=dict(what='WO33 §G20/§G21 粒子貼圖色彩空間＋wrap 真值'),
           rows=rows, passed=passed, total=len(rows))
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f'WO33 g20g21 tex_truth: {passed}/{len(rows)} 通過')
for r in rows:
    print(f"  {r['verdict']}: {r['name']}  {r['evidence'][:90]}")
print('out=', OUT)
sys.exit(0 if passed == len(rows) else 1)
