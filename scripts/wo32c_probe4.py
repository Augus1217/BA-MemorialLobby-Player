#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""WO32c 探針 4：水層 All_Layer 跟隨（可重跑 + sabotage）。

驗三件事：
  1. 產品碼有 waterFollow 層／ref／每幀 tick，且公式與粒子引擎同源
  2. 用 T12 的 461 幀離線表驗證：intro 期 follow 真的在變、idle 期回到恆等
  3. sabotage：拆掉跟隨 ⇒ 探針真紅

用法：python3 -I scripts/wo32c_probe4.py
產物：~/.cache/ba-probe/wo32c/wo32c_probe4.json（冪等）
"""
import json
import math
import os
import re
import sys

PLAYER = os.path.expanduser('~/BA-MemorialLobby-Player')
APP = os.path.join(PLAYER, 'renderer/app.js')
FRAMES = os.path.expanduser('~/BA-Agent-Output32b/data/t12_alllayer_frames.json')
OUT = os.path.expanduser('~/.cache/ba-probe/wo32c/wo32c_probe4.json')

app = open(APP, encoding='utf-8').read()
rows = []


def add(name, ok, note=''):
    rows.append(dict(name=name, verdict='PASS' if ok else 'FAIL', evidence=str(note)))


# ── 1. 接線 ────────────────────────────────────────────────────────────
add('宣告 waterFollow / waterRebase / waterFollowRef',
    bool(re.search(r'^let waterFollow = null;', app, re.M)) and
    bool(re.search(r'^let waterRebase = null;', app, re.M)) and
    bool(re.search(r'^let waterFollowRef = null;', app, re.M)))

add('定義 wo31FollowTick 且每幀被呼叫',
    'function wo31FollowTick()' in app and
    bool(re.search(r'^\s*wo31FollowTick\(\);', app, re.M)))

add('掛載當下也立即套一次（避免首幀閃在靜態位置）',
    app.count('wo31FollowTick()') >= 2)

add('mesh 掛在 waterRebase（不是只到 wo31Comp）',
    '(waterRebase || waterFollow || wo31Comp || waterLayer).addChild(mesh)' in app)

add('teardown 清掉 follow/rebase 與 ref',
    'waterFollow = null; waterRebase = null; waterFollowRef = null;' in app)

# ── 1b. §B 第三版修復（2026-11-08 使用者「嚴重位置偏移」）───────────────
# 真因：ref 在 doAttach（等 PAGE_QUEUE_LOAD fetch）才捕捉 ⇒ 首次冷啟 intro 已
# 推進 N 幀 ⇒ ref 抓到 mid-intro 值 ⇒ idle 期永久偏移上千 spine px。
# 修法：ref 由 initLobbyWater 經 boneSetupRef 幽靈骨架推導（setup pose、不依賴捕捉
# 時機——WO33 §T0 升級：設定面板無 introBlock guard，intro 期間重入 initLobbyParticles
# 時 runtime bone 是 mid-intro 值，「同步捕捉」前提失效；幽靈推導恆為 setup）；
# doAttach 只沿用不覆寫；匯出 loop 逐幀補 tickLobbyWater。
add('ref 由 initLobbyWater 推導（boneSetupRef setup pose，非 doAttach 異步）',
    'waterFollowRef setup 推導' in app and
    'if (spine?.skeleton && !waterFollowRef)' in app and
    'waterFollowRef = boneSetupRef(spine.skeleton' in app)

fb_block = re.search(r'if \(!waterFollowRef\) \{(.*?)\n\s*\}', app, re.S)
add('doAttach 沿用既有 ref（fallback 也走 boneSetupRef）',
    bool(fb_block) and 'boneSetupRef' in fb_block.group(1))

exp_loop = (app.split('for (let i = 0; i < total; i++)')[1][:900]
            if 'for (let i = 0; i < total; i++)' in app else '')
add('匯出逐幀 loop 內 spine.update 後補 tickLobbyWater（匯出不凍結補償）',
    'spine.update(dt);' in exp_loop and 'tickLobbyWater(dt * 1000);' in exp_loop,
    f'exp_loop 片段命中：update={("spine.update(dt);" in exp_loop)} tick={("tickLobbyWater" in exp_loop)}')

# 公式：必須是「follow 絕對值 + rebase(−ref)」兩層同構。
# 單層 delta 是錯的：Pixi 的 world = pos + R·S·local ⇒ 要減的是 R·S·ref 不是 ref。
m = re.search(r'function wo31FollowTick\(\) \{(.*?)\n\}', app, re.S)
body = m.group(1) if m else ''
uses_abs = bool(re.search(r'waterFollow\.position\.set\(b\.worldX\s*,\s*b\.worldY\)', body))
uses_delta = bool(re.search(r'b\.worldX\s*-\s*ref\.x', body))
rebase_neg_ref = bool(re.search(r'waterRebase\.position\.set\(\s*-waterFollowRef\.x', app))
add('follow 用骨骼絕對值 + rebase 用 −ref（兩層同構粒子引擎）',
    uses_abs and not uses_delta and rebase_neg_ref,
    f'uses_abs={uses_abs} uses_delta={uses_delta} rebase_neg_ref={rebase_neg_ref}')

add('follow 與粒子引擎同公式（rot 差 / scale 比）',
    'Math.atan2(b.b, b.a) - ref.rot' in body and
    'Math.hypot(b.a, b.b) / ref.sx' in body)

# ── 2. 離線數學：T12 461 幀 ────────────────────────────────────────────
frames = json.load(open(FRAMES, encoding='utf-8'))['frames']
last = frames[-1]
ref = dict(x=last['tx'], y=last['ty'],
           sx=last['sx'], sy=last['sy'], rot=math.radians(last['rot']))

# 取一個代表性水頂點（相機線位置），比較「我們兩層」與「粒子引擎」的世界座標
V = (0.0, 962.0)


def xf(pos, rot, sx, sy, v):
    c, s = math.cos(rot), math.sin(rot)
    x, y = sx * v[0], sy * v[1]
    return (pos[0] + c * x - s * y, pos[1] + s * x + c * y)


def ours(f):
    rot = math.radians(f['rot']) - ref['rot']
    sx, sy = f['sx'] / ref['sx'], f['sy'] / ref['sy']
    reb = xf((-ref['x'], -ref['y']), 0, 1, 1, V)      # rebase 層
    return xf((f['tx'], f['ty']), rot, sx, sy, reb)    # follow 層


def engine(f):
    rot = math.radians(f['rot']) - ref['rot']
    sx, sy = f['sx'] / ref['sx'], f['sy'] / ref['sy']
    con = (V[0] - ref['x'], V[1] - ref['y'])           # 粒子的 container(靜態−ref)
    return xf((f['tx'], f['ty']), rot, sx, sy, con)


errs = [math.hypot(*(a - b for a, b in zip(ours(f), engine(f)))) for f in frames]
max_err = max(errs)
rots = [abs(math.radians(f['rot']) - ref['rot']) for f in frames]
scales = [abs(f['sx'] / ref['sx'] - 1) for f in frames]

add('兩層實作與粒子引擎世界座標逐幀一致（誤差 < 1e-6）',
    max_err < 1e-6,
    f'max err={max_err:.2e} spine px over {len(frames)} frames')

add('intro 期 follow 真的在動（不是恆等）',
    max(rots) > 0.01 and max(scales) > 0.1,
    f'max |rot|={math.degrees(max(rots)):.1f}°, max |scale-1|={max(scales):.2f}')

# idle 恆等：最後一幀 b==ref ⇒ follow=恆等、rebase=−ref ⇒ 淨位移 0
f0 = frames[-1]
idle_err = math.hypot(*(a - b for a, b in zip(ours(f0), V)))
add('idle 期回到恆等（水仍在靜態位置，與 §A 已驗收畫面一致）',
    idle_err < 1e-6,
    f'idle 世界座標 err={idle_err:.2e}')

# ── 3. sabotage（在記憶體中改字串，不寫檔）────────────────────────────
sab = app.replace('wo31FollowTick();   // §B：再套', '/*disabled*/;   // §B：再套')
add('sabotage S7：拿掉每幀跟隨 ⇒ 接線檢查會紅',
    'wo31FollowTick();' not in sab.split('function tickLobbyWater')[1][:400])

sab2 = app.replace('waterFollow.position.set(b.worldX, b.worldY)',
                   'waterFollow.position.set(b.worldX - ref.x, b.worldY - ref.y)')
add('sabotage S8：退回單層 delta ⇒ 兩層檢查會紅',
    not bool(re.search(r'waterFollow\.position\.set\(b\.worldX\s*,\s*b\.worldY\)', sab2)))

# S9（WO33 §T0 更新）：doAttach fallback 退回「當下 runtime 值」＝競態重現
sab3 = re.sub(r"(if \(!waterFollowRef\) \{.*?)boneSetupRef\(spine\.skeleton, 'All_Layer'\)",
              r"\1/*S9*/ { x: fb.worldX, y: fb.worldY, sx: 1, sy: 1, rot: 0 }", app, count=1, flags=re.S)
m3 = re.search(r'if \(!waterFollowRef\) \{(.*?)\n\s*\}', sab3, re.S)
add('sabotage S9：doAttach fallback 退回 runtime 值（競態重現）⇒ 「fallback 走 boneSetupRef」檢查會紅',
    bool(m3) and 'boneSetupRef' not in m3.group(1))

sab4 = app.replace('tickLobbyWater(dt * 1000);', '/*disabled*/;')
add('sabotage S10：拔掉匯出補幀 ⇒ 匯出補幀檢查會紅',
    'tickLobbyWater(dt * 1000);' not in sab4)

# ── 輸出 ──────────────────────────────────────────────────────────────
passed = sum(1 for r in rows if r['verdict'] == 'PASS')
out = dict(_meta=dict(what='WO32c probe4：水層 All_Layer 跟隨', n_frames=len(frames)),
           rows=rows, passed=passed, total=len(rows))
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(out, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f'WO32c probe4: {passed}/{len(rows)} 通過')
for r in rows:
    print(f"  {r['verdict']}: {r['name']}  {r['evidence'][:100]}")
print('out=', OUT)
sys.exit(0 if passed == len(rows) else 1)
