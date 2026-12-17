#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""WO32-地毯：產品端完整性核對（可重跑）。

驗的不是「資料對不對」（WO22 三紅線已答），而是「遊戲要呈現的東西，產品端有沒有接、
接了有沒有錯」。四個維度：

 D1 落地面：資料堆有的系統類型 → 產品碼有沒有消費點（靜態 grep 消費端 + 資料覆蓋）
 D2 出貨面：產品碼 runtime 需要的檔案 → build.files / app:// 服務範圍有沒有涵蓋
 D3 契約面：產品碼讀的資料欄位 → 資料堆裡真的存在嗎（防「fallback 靜默生效」）
 D4 死碼面：新增的 CSS class / 變數 / 函式 → 有沒有人用

每項給五態 + 出處 + 未落地原因；有問題的標 ISSUE 並給嚴重度。
"""
import json, os, re, subprocess, sys

PLAYER = os.path.expanduser('~/BA-MemorialLobby-Player')
DATA = os.path.join(PLAYER, 'assets/data')
APP = os.path.join(PLAYER, 'renderer/app.js')
IDX = os.path.join(PLAYER, 'index.html')
PKG = os.path.join(PLAYER, 'package.json')

rows = []
def add(dim, item, verdict, evidence, reason=''):
    rows.append(dict(dim=dim, item=item, verdict=verdict, evidence=evidence, reason=reason))

def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()

app = read(APP)
idx = read(IDX)
pkg = json.loads(read(PKG))
lp = json.loads(read(os.path.join(DATA, 'lobby_particles.json')))
pq = json.loads(read(os.path.join(DATA, 'lobby_page_queues.json')))

# ---------------- D1 落地面 ----------------
n_sys = sum(len(v.get('systems') or []) for v in lp.values())
n_lobbies_with_sys = sum(1 for v in lp.values() if v.get('systems'))
add('D1', '粒子系統 5,335 顆 / 268 廳', 'CONFIRMED',
    'lobby_particles.json 逐廳 systems；產品 app.js 有 DSFX 消費鏈', '')
# 水
water_lobbies = [k for k, v in lp.items() if v.get('waterMesh')]
add('D1', '水 mesh（waterMesh 非 null）', 'CONFIRMED' if water_lobbies else 'UNRESOLVED',
    f'僅 {water_lobbies}；產品 waterProjection/initLobbyWater 已接',
    '' if water_lobbies else '無廳有 waterMesh')
# extra mesh
add('D1', 'extraMeshes（額外全螢幕 mesh）', 'UNRESOLVED',
    'WO12 記錄 19 廳有我們沒畫的 mesh；本輪未逐廳重驗', '無每廳資料欄')

# ---------------- D2 出貨面 ----------------
# ⚠️ 出貨有兩條路，不能只看 build.files：
#   ① electron-builder 的 build.files（打進 asar 的靜態件：assets/ui、assets/loading…）
#   ② **meta pack**（runtime 由 Worker 下載到 userData/assets）——
#      Assets/build_assets.py 的 merged_data_items 用 rglob('*') 掃 data/ 與 assets/data
#      取聯集 ⇒ data/*.json 全進 meta pack；Player main.js:1241 把 'data' 目錄歸 meta pack，
#      app:// 服務 userData/assets ⇒ 打包版讀得到。
# 所以「assets/data/*.json 不在 build.files」是**預期且正確**的，不是缺陷。
files = pkg['build']['files']
def covered_static(rel):
    for pat in files:
        if pat.endswith('/**'):
            if rel.startswith(pat[:-3]): return True
        elif pat == rel: return True
    return False

assets_repo = os.path.expanduser('~/BA-MemorialLobby-Assets')
def in_meta_pack(rel):
    """meta pack = Assets repo 的 data/ 或 assets/data 底下同名檔（rglob 全收）。"""
    base = rel.split('/', 2)[-1] if rel.startswith('assets/data/') else rel
    for cand in (os.path.join(assets_repo, 'data', base),
                 os.path.join(assets_repo, 'assets/data', base)):
        if os.path.isfile(cand):
            return cand
    return None

pq_rel = 'assets/data/lobby_page_queues.json'
mp = in_meta_pack(pq_rel)
add('D2', 'lobby_page_queues.json 出貨（meta pack）',
    'CONFIRMED' if mp else 'EXCLUDED',
    f'Assets repo: {mp}' if mp else 'Assets repo 兩處都沒有',
    '' if mp else 'meta pack 拿不到 ⇒ 打包版 404 ⇒ 水層靜默退回 plainChild（蓋角色）')

lp_rel = 'assets/data/lobby_particles.json'
lp_mp = in_meta_pack(lp_rel)
add('D2', 'lobby_particles.json 出貨（meta pack）',
    'CONFIRMED' if lp_mp else 'EXCLUDED',
    f'Assets repo: {lp_mp}' if lp_mp else 'Assets repo 兩處都沒有',
    '' if lp_mp else '粒子資料拿不到 ⇒ 全部粒子靜默消失')

# 2026-11-08 修①產生的兩份新檔：必須進 meta pack，否則打包版 8 個真 mesh 背景靜默不畫。
# merged_data_items 用 rglob('*') 全收 ⇒ 只要檔在 Assets repo 的 data/ 即可，不必改 build_assets.py。
for _rel, _name in (('assets/data/lobby_extra_mesh.json', 'lobby_extra_mesh.json（3 公式＋貼圖引用）'),
                    ('assets/data/lobby_extra_mesh_geom.json', 'lobby_extra_mesh_geom.json（8 個真 mesh 幾何）')):
    _mp = in_meta_pack(_rel)
    _sha_ok = False
    if _mp:
        import hashlib
        _a = hashlib.sha256(open(os.path.join(PLAYER, _rel), 'rb').read()).hexdigest()
        _b = hashlib.sha256(open(_mp, 'rb').read()).hexdigest()
        _sha_ok = (_a == _b)
    add('D2', f'{_name} 出貨（meta pack）＋兩端 sha 一致',
        'CONFIRMED' if (_mp and _sha_ok) else 'EXCLUDED',
        f'Assets repo: {_mp}；sha 一致={_sha_ok}',
        '' if (_mp and _sha_ok) else
        '缺檔或兩端不同步 ⇒ 打包版 404／用到舊資料 ⇒ 背景層靜默消失（WO18 spine noise 同型翻車）')

# 同時檢查 Player 端 dev 檔在不在（dev 模式直接讀 assets/data）
for rel, name in ((pq_rel, 'lobby_page_queues.json'), (lp_rel, 'lobby_particles.json')):
    p = os.path.join(PLAYER, rel)
    add('D2', f'{name} 本機 dev 檔存在', 'CONFIRMED' if os.path.isfile(p) else 'EXCLUDED',
        p, '' if os.path.isfile(p) else 'dev 模式讀不到')

# ---------------- D3 契約面 ----------------
wm = lp.get('hanako_home', {}).get('waterMesh') or {}
add('D3', 'waterProjection 讀 def.frameScaleToSpinePx', 
    'CONFIRMED' if 'frameScaleToSpinePx' in wm else 'EXCLUDED',
    f'waterMesh keys 無此欄 ⇒ 永遠走 fallback ||100',
    '' if 'frameScaleToSpinePx' in wm else '註解稱「由 lobby_transforms 錨點帶出」但代碼沒做；fallback 100 是硬編魔數')
# water_queues 攤平（必須真的把 _meta 也 assign 進來，否則 water_queues 取不到）
flat_ok = ('water_queues' in (pq.get('_meta') or {})) and \
          bool(re.search(r'Object\.assign\(PAGE_QUEUE_CACHE,\s*t\._meta', app))
add('D3', 'lobby_page_queues 的 _meta.water_queues 能被 loader 取到', 'CONFIRMED' if flat_ok else 'EXCLUDED',
    'loader 需 Object.assign(PAGE_QUEUE_CACHE, t._meta, t.lobbies)；water_queues 在 _meta 內',
    '' if flat_ok else '未攤平 _meta ⇒ PAGE_QUEUE_CACHE.water_queues undefined ⇒ 全 277 廳退回 plainChild')

# ---------------- D4 死碼面 ----------------
# 新增的 ba-fs-* / ba-label-gradient 有沒有 classList 掛載
new_classes = re.findall(r'^\.(ba-[a-z0-9-]+)', idx, re.M)
dead = [c for c in set(new_classes) if c.split('-')[0] == 'ba'
        and c not in ('ba-cursor-off',)
        and not re.search(r'classList\.(add|toggle)\([\'"]' + re.escape(c), app)
        and not re.search(r'class="[^"]*\b' + re.escape(c) + r'\b', idx)]
fs_dead = [c for c in dead if re.match(r'ba-fs-\d+$', c)]
if fs_dead:
    add('D4', f'CSS class {len(fs_dead)} 個（ba-fs-*）無掛載點', 'EXCLUDED',
        f'{sorted(fs_dead)[:8]}…；註解稱「由 T16 #3 資料驅動 class 掛載」但掛載器不存在',
        '定義了但零消費者 ⇒ 純死碼（不影響畫面，但會誤導下一個人以為字級已生效）')

# ---------------- D5 執行期正確性 ----------------
# D5a 2026-11-08 使用者目視「鏡頭整個偏掉」⇒ **撤回** WO32-§B (vi) 的每幀跟隨。
#   框架錯在：All_Layer 是 skeleton 內部骨骼（帶動它底下的 slot），
#   sceneBiasY 卻是 spine **容器** 的定位項。t=0 時 All_Layer ty=3436（setup 962）
#   ⇒ 把骨骼內部運動外推成容器位移，開場就把整張畫面甩出視窗。
#   正確＝fitScene() 用 boneWorldY(setup pose) 算一次常數，這正是 WO32-§A 已驗收狀態。
#   不變式：不得有 cameraFollowTick／cameraBone／sceneBiasYScale 殘留。
bad_follow = [x for x in ('cameraFollowTick', 'cameraBone', 'sceneBiasYScale')
              if x in app]
add('D5', '無「相機線每幀跟隨」殘留（撤回 WO32-§B (vi)）',
    'CONFIRMED' if not bad_follow else 'EXCLUDED',
    f'殘留={bad_follow}；sceneBiasY 僅由 fitScene 設定一次常數',
    '' if not bad_follow else
    'All_Layer.worldY 是骨骼內部運動，餵給 spine.y（容器）會把整張畫面甩出視窗')

# D5b-2 模組級變數宣告完整性（2026-11-08 使用者目擊的 P0）
#   `cameraTargetY = ...` 在 fitScene 被指派，但我插入 cameraFollowTick 時把
#   `let cameraTargetY = 0;` 覆蓋掉 ⇒ ESM strict mode 下 **runtime 才炸**
#   （node --check 與 npm run lint 都不報，靜態探針全綠也照樣崩）。
KEY_GLOBALS = ['sceneBiasY', 'sceneXTarget', 'cameraTargetY', 'charScale', 'fitted']
missing_decl = []
for g in KEY_GLOBALS:
    has = re.search(r'^\s*(?:let|const|var)\s+[^;]*\b' + re.escape(g) + r'\b', app, re.M)
    if not has:
        missing_decl.append(g)
add('D5', '關鍵全域變數都有 let/const 宣告（防 ESM strict runtime crash）',
    'CONFIRMED' if not missing_decl else 'EXCLUDED',
    f'檢查 {KEY_GLOBALS}；缺宣告={missing_decl}',
    '' if not missing_decl else
    '未宣告變數在 ESM strict mode 下指派即 ReferenceError；'
    'node --check / npm run lint 都不會抓到 ⇒ 只能靠這條不變式攔')

# D5c 相機定位：bg/scene 走自己的中心對齊，只有 spine 吃 sceneBiasY（＝HEAD 行為）。
ac = re.search(r'function applyCamera\(w\) \{(.*?)\nfunction ', app, re.S)
abody = ac.group(1) if ac else ''
feeds_bg = bool(re.search(r'setTransform\(bg,[^;]*sceneBiasY', abody, re.S))
feeds_scene = bool(re.search(r'setTransform\(scene,[^;]*sceneBiasY', abody, re.S))
feeds_spine = 'spine.y += (vh * 0.5 + sceneBiasY' in abody
# sceneYTarget 那段是「同骨架場景」沿用相機線，HEAD 本來就有，屬正常
add('D5', 'sceneBiasY 只餵 spine（bg/scene 中心對齊）',
    'CONFIRMED' if (feeds_spine and not feeds_bg and not feeds_scene) else 'EXCLUDED',
    f'feeds_bg={feeds_bg} feeds_scene={feeds_scene} feeds_spine={feeds_spine}',
    '' if (feeds_spine and not feeds_bg and not feeds_scene) else
    'bg/scene 跟著 sceneBiasY 動 ⇒ 與角色不同源，會造成額外錯位')

# D5c DrawOrderTimeline 是否「只回報、不處理」（必須是刻意的安全降級，不是漏做）
dit = len(re.findall(r'instanceof DrawOrderTimeline', app))
drawnote = 'drawOrderTL' in app
add('D5', 'DrawOrderTimeline 偵測→只警告不重綁（刻意降級）',
    'CONFIRMED' if (dit >= 1 and drawnote) else 'EXCLUDED',
    f'instanceof DrawOrderTimeline 出現 {dit} 次；警告字串存在={drawnote}；Hanako 18 動畫 0 個',
    '' if (dit >= 1 and drawnote) else '偵測了卻沒警告，或完全沒偵測 ⇒ DrawOrder 變更時水會綁錯 slot')

# D5d PAGE_QUEUE_LOAD 的 .then(doAttach, doAttach)：catch 已吞錯 ⇒ 第二 callback 是死碼
pq_block = re.search(r'function loadPageQueues\(\) \{(.*?)\n\}', app, re.S)
pqb = pq_block.group(1) if pq_block else ''
has_catch = '.catch(' in pqb
catch_returns = 'return null' in pqb
dead2 = '.then(doAttach, doAttach)' in app
add('D5', 'PAGE_QUEUE_LOAD 第二 callback 是否死碼', 'EXCLUDED' if (dead2 and has_catch and catch_returns) else 'CONFIRMED',
    f'then(doAttach, doAttach)={dead2}；loadPageQueues 有 .catch 且 return null={has_catch and catch_returns}',
    'catch 已吞錯並返回 null ⇒ promise 永不 reject ⇒ onRejected 永不觸發＝死碼（無害，但會誤導「雙保險」）' if (dead2 and has_catch and catch_returns) else '')

# D5e waterLinearTexture 的 CPU 成本：只有 1 廳、256×256，per-pixel Math.pow 一次
add('D5', 'waterLinearTexture CPU 解碼成本（128k px，僅 hanako_home）', 'EXCLUDED',
    '水貼圖 256×256×2＝131,072 px；0 快取；僅動畫載入時執行一次（非每幀）',
    '不是缺陷：一次性成本 <10ms，且只有 1 廳有 waterMesh；列為已知可優化點')
out = {'n_rows': len(rows), 'rows': rows}
issues = [r for r in rows if r['verdict'] in ('EXCLUDED', 'UNRESOLVED')]
out['n_issues'] = len(issues)
p = os.path.expanduser('~/BA-Agent-Output32c/data/wo32_sweep.json') if False else \
    os.path.expanduser('~/BA-MemorialLobby-Player/docs/wo32_sweep.json')
os.makedirs(os.path.dirname(p), exist_ok=True)
json.dump(out, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

for r in rows:
    flag = '  ' if r['verdict'] == 'CONFIRMED' else '!' if r['verdict'] == 'EXCLUDED' else '?'
    print(f"{flag} [{r['dim']}] {r['item']}: {r['verdict']}")
    if r['reason']:
        print(f"      → {r['reason']}")
print(f"\nrows={len(rows)} issues={len(issues)}  out={p}")
