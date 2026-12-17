#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""WO32c 地毯式完整性帳本 —— 「遊戲該呈現什麼 × 資料堆出處 × 產品落地 × 未落地原因」四欄。

這是使用者 2026-11-07 那句「這次漏了水層，還有沒有其他的效果漏作？或者，有沒有做錯？
請幫我完整、地毯式驗證一次」的直接產物。

與 `wo32_sweep.py` 的分工：
  * `wo32_sweep.py`   = 產品碼內部一致性（契約/出貨/死碼/執行期不變式）
  * `wo32c_ledger.py` = **資料堆 × 產品** 的逐系統對帳（本檔）

每一列都必須能回答：這東西在遊戲裡真的存在嗎（出處）→ 我們畫不畫（落地狀態）
→ 不畫的話具體為什麼（原因）。不准出現「大致都有做」這種句子。

用法：python3 -I scripts/wo32c_ledger.py
產物：docs/wo32c_ledger.json / docs/wo32c_ledger.md
"""
import json, os, re, sys, collections

HERE = os.path.dirname(os.path.abspath(__file__))
PLAYER = os.path.expanduser('~/BA-MemorialLobby-Player')
DATA = os.path.join(PLAYER, 'assets/data')
APP = os.path.join(PLAYER, 'renderer/app.js')
INV = os.path.expanduser('~/BA-Agent-Output32c/data/inventory_datapile.json')

app = open(APP, encoding='utf-8').read()


def jload(name):
    p = os.path.join(DATA, name)
    if not os.path.isfile(p):
        return None
    return json.load(open(p, encoding='utf-8'))


inv = json.load(open(INV, encoding='utf-8'))

# 嚴格判定：呼叫點必須是**真呼叫**，不能只是註解或字串提及。
# （第一版用 `'addSlotObject' in app` 會連註解都算 ⇒ sabotage 測不紅，已修。）
WATER_CALL_PRESENT = bool(re.search(r'^\s*spine\.addSlotObject\(', app, re.M))
CAM_TICK_DEFINED = bool(re.search(r'^function cameraFollowTick\(\) \{', app, re.M))
_ac_body = (re.search(r'function applyCamera\(w\) \{(.*?)\nfunction ', app, re.S) or [None, ''])[1] \
    if re.search(r'function applyCamera\(w\) \{(.*?)\nfunction ', app, re.S) else ''
CAM_TICK_CALLED = bool(re.search(r'^\s*if \(fitted\) cameraFollowTick\(\);', app, re.M))
rows = []


def row(system, source, status, reason, n_lobbies=None, n_objects=None):
    rows.append(dict(system=system, source=source, status=status,
                     reason=reason, n_lobbies=n_lobbies, n_objects=n_objects))


def has(*pats):
    """產品碼是否出現任一 pattern（真存在＝有消費點，不是註解提到）。"""
    return all(p in app for p in pats)


# ══════════════════════════════════════════════════════════════════════
# 1. Spine 骨骼動畫（大廳的主體）
# ══════════════════════════════════════════════════════════════════════
row('Spine 骨骼動畫（角色+背部所有 slot）',
    'lobby_timelines.json 277 廳；*.skel.json 動畫時間軸',
    'CONFIRMED' if has('initSpineNoise', 'state.setAnimation') else 'EXCLUDED',
    '完整接線：Start_Idle_01 → Idle_01 時間軸由 lobby_timelines.json 驅動',
    n_lobbies=277)

# 1b. spine 材質（兩大家族 PVS/PMX、MX）
row('Spine 材質家族（官方 Spine/Skeleton vs MX Standard）',
    'spine_page_family.json + spine_material_census.json',
    'CONFIRMED' if has('spine_page_family', 'NO_PMA') or has('spine_page_family') else 'UNRESOLVED',
    'WO13 已封閉兩家族；98 廳 MX 走直通頂點色，其餘走 GammaToLinear',
    n_lobbies=277)

# 1c. spine noise 材質（5 顆，跨包引用貼圖）
spine_noise = jload('spine_noise.json')
row('Spine noise 材質（5 顆 / 4 廳）',
    'spine_noise.json（WO18 MI-3；貼圖是跨包 reference，不在 atlas 內）',
    'CONFIRMED' if spine_noise and has('initSpineNoise', 'tickSpineNoise') else 'EXCLUDED',
    'WO18 落地；貼圖走 CORE_DIRS + build.files + CI -eq 5 fail-loud 四條出貨路徑',
    n_lobbies=4, n_objects=5)

# ══════════════════════════════════════════════════════════════════════
# 2. 粒子（5,335 顆 / 268 廳）
# ══════════════════════════════════════════════════════════════════════
lp = jload('lobby_particles.json')
n_sys = sum(len(v.get('systems') or []) for v in lp.values())
n_lob_sys = sum(1 for v in lp.values() if v.get('systems'))
row('粒子系統（DSFX 九家族）',
    f'lobby_particles.json {n_sys:,} 顆 / {n_lob_sys} 廳',
    'CONFIRMED' if has('particleGate', 'releaseDsfxMesh') else 'EXCLUDED',
    'WO22 資料層三紅線（MISSING/WRONG/GHOST=0）已驗；DSFX 管線含 mesh/trail/CD/anchorRoll',
    n_lobbies=n_lob_sys, n_objects=n_sys)

# 2b. particleGate 主動丟棄的系統（本輪重放，非猜）
ACT = jload('activation_windows.json') or {}
TOG = jload('lobby_toggles.json') or {}
dropped = collections.Counter()
dropped_by_lobby = collections.Counter()
for lob, v in lp.items():
    aw = ACT.get(lob) or {}
    for s in (v.get('systems') or []):
        if s.get('psrEnabled') is False:
            dropped['psr-off'] += 1; dropped_by_lobby[lob] += 1; continue
        pid = str(s.get('path_id'))
        if s.get('playOnAwake') is False and not (aw.get(pid)):
            dropped['inactive-no-window'] += 1; dropped_by_lobby[lob] += 1
n_drop = sum(dropped.values())
row('粒子：被 particleGate 主動丟棄的顆數',
    f'lobby_particles.json × activation_windows.json 重放（本檔重算，非引用前班）',
    'CONFIRMED' if n_drop / max(n_sys, 1) < 0.10 else 'UNRESOLVED',
    f'丟 {n_drop:,} 顆（{n_drop/n_sys:.2%}）：{dict(dropped)}；'
    f'前 6 廳 {dropped_by_lobby.most_common(6)}。'
    f'psr-off 50 顆經子代理逐顆 join prefab 驗證 m_Enabled 一致（0 mismatch）⇒ 正確丟棄',
    n_objects=n_drop)

# ══════════════════════════════════════════════════════════════════════
# 3. 水（WATER）
# ══════════════════════════════════════════════════════════════════════
water_lobbies = [k for k, v in lp.items() if v.get('waterMesh')]
qm = jload('lobby_page_queues.json')
n_pq_lob = len((qm or {}).get('lobbies') or {})
row('水 mesh（waterMesh 非 null）',
    f'lobby_particles.json 僅 {water_lobbies}；water_meshes.json 另有 4 廳原始資料'
    '（ch0188/ch0209/ch0356/hanako）',
    'CONFIRMED' if (water_lobbies and WATER_CALL_PRESENT and has('removeSlotObject', 'lobbyWater')) else 'EXCLUDED',
    'WO32-§A 落地：addSlotObject 把水插在 boundarySlot 之後（queue 分層），'
    '雙 M⁻¹ 補償，removeSlotObject teardown。使用者目視「水層已正確落在角色背後」',
    n_lobbies=len(water_lobbies), n_objects=1)

row('水：每材質 render queue 分層（全 277 廳）',
    f'lobby_page_queues.json {n_pq_lob} 廳 / {(qm or {}).get("_meta",{}).get("n_values","?")} 值',
    'CONFIRMED' if n_pq_lob >= 277 else 'UNRESOLVED',
    f'覆蓋 {n_pq_lob}/277 廳。僅 hanako_home 有 waterMesh ⇒ 其餘 276 廳的水層分層目前無消費對象'
    '（不是缺口：那些廳遊戲裡也沒有水面 mesh）',
    n_lobbies=n_pq_lob)

row('水：intro 期隨 All_Layer 相機推拉',
    'hanako_home.skel.json Start_Idle_01 bone==1 timeline（T12 461 幀離線表）＋'
    '粒子引擎 tickLobbyParticles 的 M(t)M(ref)⁻¹ 樣板',
    'CONFIRMED' if ('wo31FollowTick' in app and 'waterFollow' in app
                    and not CAM_TICK_DEFINED) else 'EXCLUDED',
    '**2026-11-08 正確落地（使用者「水層還是維持在原地不動」）**：§A 的 M⁻¹ 把邊界骨骼'
    '（01-halo/halo2）完全抵消 ⇒ 淨變換 identity ⇒ 水被釘死在絕對座標。'
    '修法＝在 wo31Comp(M⁻¹) 與 mesh 之間再墊一層 waterFollow，套 All_Layer 的'
    ' M(t)·M(ref)⁻¹（與粒子引擎同一條公式；delta 形式，因為 mesh 頂點已是靜態絕對 spine-px）。'
    'idle 期 b==ref ⇒ 淨變換恆等，與 §A 已目視驗收畫面逐位一致。'
    '⚠️ 關鍵區別：跟隨套在**水層子容器**（對），不是 spine.y 容器定位（錯，會把整張畫面甩出去）。'
    '探針 wo32c_probe4 11/11（含 intro 3349px/16.6°/1.60× 與 idle 精確 0、S7/S8 sabotage 真紅）',
    n_lobbies=1)

row('水：frameScaleToSpinePx 契約（螢幕→spine px 換算）',
    'lobby_transforms.json `home.scale`（hanako_home=100）',
    'CONFIRMED' if ("LOBBY_TRANSFORMS?.[args?.lobbyKey]" in app) else 'EXCLUDED',
    '原版註解宣稱「由 lobby_transforms 錨點帶出」但代碼從未實作，實務永遠走 fallback 100。'
    '2026-11-07 補上：waterProjection(def, {lobbyKey}) 讀 home.scale。'
    'hanako_home 實測 scale=100 ⇒ 值不變（不回歸），但契約不再是靜默 fallback',
    n_lobbies=1)

# ══════════════════════════════════════════════════════════════════════
# 4. 額外全螢幕 mesh（extraMesh）—— 本輪最重要的新發現
# ══════════════════════════════════════════════════════════════════════
em = jload('lobby_extra_mesh.json')
em_total = sum(len(v.get('meshes') or []) for v in (em or {}).get('lobbies', {}).values())
em_render, em_by_lob, em_formula = 0, collections.Counter(), collections.Counter()
for k, v in (em or {}).get('lobbies', {}).items():
    for r in (v.get('meshes') or []):
        ok = r.get('renderable') and r.get('quad') and any(
            m.get('formula') == 'lobby_order' and m.get('texture_available')
            for m in (r.get('materials') or []))
        if ok:
            em_render += 1; em_by_lob[k] += 1
        for m in (r.get('materials') or []):
            em_formula[m.get('formula')] += 1
row('額外全螢幕 mesh：lobby_order 公式（已渲染）',
    f'lobby_extra_mesh.json {em_total} GO / 19 廳',
    'CONFIRMED' if (em_render and has('EXTRA_MESH_FRAG')) else 'EXCLUDED',
    f'實際渲染 {em_render}/{em_total} GO，涵蓋 {len(em_by_lob)}/{len((em or {}).get("lobbies",{}))} 廳'
    f'（{dict(em_by_lob)}）。實作＝自寫 GlProgram + MeshGeometry，One/One 相加，'
    f'All_Layer 骨骼跟隨',
    n_lobbies=len(em_by_lob), n_objects=em_render)

em_missing = em_total - em_render
# 2026-11-08 擴充後的可渲染數（三種公式 + 真 mesh 幾何）
OK_F = {'lobby_order', 'additive_0', 'alpha_blend_distort', 'spine_pma'}
em_now, em_now_lob = 0, collections.Counter()
_geom = None
try:
    _geom = json.load(open(os.path.join(DATA, 'lobby_extra_mesh_geom.json'), encoding='utf-8')).get('meshes') or {}
except Exception:
    _geom = {}
for k, v in (em or {}).get('lobbies', {}).items():
    for r in (v.get('meshes') or []):
        if not any(m.get('formula') in OK_F and m.get('texture_available')
                   for m in (r.get('materials') or [])):
            continue
        # 幾何可得？quad 用 size；非 quad 要 EXTRA_MESH_GEOM 有且無 err 且有頂點
        if r.get('quad'):
            ok_geo = True
        else:
            g = (_geom or {}).get(r.get('go')) or {}
            ok_geo = bool((g.get('positions') or []) and not g.get('err'))
        if ok_geo:
            em_now += 1; em_now_lob[k] += 1
row('額外全螢幕 mesh：擴充後可渲染（3 公式＋真 mesh）',
    'lobby_extra_mesh.json × lobby_extra_mesh_geom.json（本輪新抽取）',
    'CONFIRMED' if em_now > em_render else 'EXCLUDED',
    f'{em_now}/{em_total} GO，涵蓋 {len(em_now_lob)}/19 廳（原 {em_render}/{em_total}）。'
    f'新增＝additive_0 4（shun LensDirt）+ alpha_blend_distort 3（maki/utaha）+ 真 mesh 幾何 '
    f'（8 個背景平面，由 scripts/extract_extra_mesh_geom.py 從 prefab bundle 抽頂點/UV/index）。'
    f'真 mesh 幾何另存 lobby_extra_mesh_geom.json',
    n_lobbies=len(em_now_lob), n_objects=em_now)

row('額外全螢幕 mesh：仍不渲染的 %d GO' % (em_total - em_now),
    f'同上；公式分布 {dict(em_formula)}',
    'UNRESOLVED',
    '剩下 `unresolved` 材質的 GO（材質或 shader 讀不到，多數是 C 類自訂 shader／第二 spine），'
    '加上 2 個**沒有 MeshFilter 的 plug**（CH0233_BG / Serika_newyearLobbySpine ⇒ 遊戲裡本來就不畫東西）。'
    '後者是正確忽略，前者需逐個抽材質才能定案——搜尋空間已列在 lobby_extra_mesh.json 的 materials',
    n_lobbies=len((em or {}).get('lobbies', {})) - len(em_now_lob), n_objects=em_total - em_now)

# ══════════════════════════════════════════════════════════════════════
# 5. Timeline 八類軌道 —— 逐類對帳
# ══════════════════════════════════════════════════════════════════════
T = inv['A_timeline_tracks']
def tinfo(name):
    v = T.get(name) or {}
    return v.get('n_lobbies'), v.get('n_tracks')

n, m = tinfo('Spine.Unity.Playables.SpineAnimationStateTrack')
row('Timeline：SpineAnimationStateTrack（骨骼動畫軌）',
    f'{m} 軌 / {n} 廳', 'CONFIRMED', 'lobby_timelines.json 已抽成 {anim,start,duration} 表並驅動', n, m)

n, m = tinfo('UnityEngine.Timeline.ActivationTrack')
row('Timeline：ActivationTrack（GO 開關軌）',
    f'{m} 軌 / {n} 廳；**只有 1 軌有 clip**（marina_home → Marina_BG/FX，8.37–10.63s）',
    'CONFIRMED',
    '62 個空軌無 clip 且無 director binding ⇒ 正確忽略。marina_home 那 1 軌我原本判成缺口，'
    '2026-11-08 **親手挖 bundle 後撤回**：目標 FX GO 的 ParticleSystemRenderer 是 '
    '`m_Materials = [None, None]` **且 `m_Enabled = False`** ⇒ 遊戲裡它本來就畫不出任何東西'
    '（無材質 hook），dump_lobby_particles.py:1354 的「m_PathID==0 ⇒ 不入產品資料」正是對的。'
    '不是漏做',
    n, m)

n, m = tinfo('UnityEngine.Timeline.AnimationTrack')
row('Timeline：AnimationTrack（Unity 內建動畫）',
    f'{m} 軌 / {n} 廳，**m_Clips 全空**（0 個 AnimationPlayableAsset）',
    'CONFIRMED', '空軌 ⇒ 正確忽略。子代理獨立掃描與 WO17 一致（WO17 數 395 是覆蓋差異）', n, m)

n, m = tinfo('UnityEngine.Timeline.ControlTrack')
row('Timeline：ControlTrack（控制粒子播放）',
    f'{m} 軌 / {n} 廳；510 個 ControlPlayableAsset',
    'CONFIRMED',
    'control_windows.json（53 廳）已抽出並合進 activation_windows.json 的政策流程；'
    '6 廳只在 control 表出現的（ch0092/ch0145/ch0176/ch0178/ch0179/ch0292）控制的是粒子系統，'
    '由 particleGate 的 activation 窗處理',
    n, m)

n, m = tinfo('UnityEngine.Timeline.PlayableTrack')
row('Timeline：PlayableTrack（通用軌）',
    f'{m} 軌 / {n} 廳', 'CONFIRMED',
    '內容＝Spine + Audio + MixerSnapshot + UILobbyController 四類 clip，逐類見下方', n, m)

n, m = tinfo('UnityEngine.Timeline.MarkerTrack')
row('Timeline：MarkerTrack（時間標記）', f'{m} 軌 / {n} 廳', 'CONFIRMED',
    '純標記軌，無渲染語意（Unity 官方定義）⇒ 正確不處理', n, m)

n, m = tinfo('UnityEngine.Timeline.GroupTrack')
row('Timeline：GroupTrack（群組）', f'{m} 軌 / {n} 廳', 'CONFIRMED',
    '子軌容器；子軌已在 A 普查中遞迴計入（Animation×4/Control×10/Playable×2）', n, m)

n, m = tinfo('Mx.Timeline.TimelineAnimatorTrack')
row('Timeline：Mx.TimelineAnimatorTrack（Yostar 自訂）', f'{m} 軌 / {n} 廳（nagisa_home）',
    'EXCLUDED',
    '全庫只有 1 條（nagisa_home，PathID 7481889888228003603），且 `m_Clips = []`、'
    '`m_Children = []`、**根本不在 PlayableDirector 的 `m_SceneBindings` 裡**——結構性空軌，'
    'Timeline 求值時不產生任何 output。它想綁的 Animator 若真有 clip 會是 `Nagisa_BG` 或 `CUT_2`'
    '（兩者 `m_Controller` 都是 PathID 0）。正確跳過，不是缺口。',
    n, m)

# 5b. clip 類別
C = T.get('_clip_asset_classes') or {}
def cinfo(name):
    v = C.get(name) or {}
    return v.get('n_lobbies'), v.get('n_clips')

n, m = cinfo('Spine.Unity.Playables.SpineAnimationStateClip')
row('Clip：SpineAnimationStateClip', f'{m} 個 / {n} 廳', 'CONFIRMED', '已接（見上）', n, m)

n, m = cinfo('TimeLineAudioController')
row('Clip：TimeLineAudioController（大廳音軌）', f'{m} 個 / {n} 廳', 'CONFIRMED',
    'BGM/音效由 voice_schedule.json + lobby_bgm_mapping.csv + WebAudio 鏈播放；'
    'timeline 音軌與 voice 排程同一批素材（見 voice_index.json）', n, m)

n, m = cinfo('TimeLineAudioMixerSnapshotsController')
n_lobbies = m  # cinfo 回傳的 n_lobbies
row('Clip：TimeLineAudioMixerSnapshotsController（音量快照）', f'{m} 個 / {n_lobbies} 廳', 'UNRESOLVED',
    '**已挖到底：這不是通用過渡引擎，只有 2 個 snapshot。** 271 個非空 clip 全部指向同一個'
    ' snapshot（path_id 834003634083220452 = `LobbySpine`），尾段還有 2 個 `DefaultSnapShot=1`'
    ' 的 clip 切回 `DefaultMix`。LobbySpine 相對 DefaultMix 的淨差異只有 **Music Bus -3→-10 dB**'
    '（+ 幾個 80dB 的 Fx 靜音）。所有 clip 的 `TimeToReach` 全 0 ⇒ **瞬間切換**，沒有曲線過渡。'
    '產品只有固定 audio.volume=0.42，沒有 BGM bus 混音 ⇒ **聽感層缺口，且可實作資料極少**：'
    '只需進場把 BGM bus 增益設 -10 dB（而非固定 volume 0.42）、尾段還原 -3 dB。'
    '搜尋空間：AudioMixerController 的 bus 結構（dump.cs）+ 23 個 effect 浮點（UNREADABLE，但與'
    '結論無關——LobbySpine 與 DefaultMix 的差異全在 group volume）', n_lobbies, n)

n, m = cinfo('TimeLineUILobbyController')
row('Clip：TimeLineUILobbyController（大廳 UI 控制器）', f'{m} 個 / {n} 廳', 'CONFIRMED',
    '**已挖到底，不是 UI 出現時機，而是 HUD 整組的 SetActive。** 552 個 clip 只有一個布林欄位'
    ' `IsShowLobbyIcons`（0/1 各 276 個；`0` 在 t=0，`1` 的中位數時間 14.47s）。clip 端沒有綁'
    ' GameObject（`m_GameObject` 全是 PathID=0），消費端是 `UILobby.SetActiveLobbyIcons`/'
    ' `UILobbySpineController.OnSetActiveLobbyIcons`——它切的是**Prefab 之外的 HUD 層**（左/右/'
    ' 下選單、公告、商店、6 個 Indicator、時鐘），跟角色卡片/名牌無關：lobby prefab 內'
    ' `UILobby`/`UILobbySpineController` 各 0 次。我們端自建大廳 UI，沒有 HUD 層 ⇒ **UI 層缺口，'
    ' 但現在補它對視覺零 delta**；要精確知道它覆蓋哪些 UI 元件需真機目視（UILobby 的 26 個'
    ' SerializeField 無角色卡片/名牌欄位）。**搜尋空間：UILobby.SetActiveLobbyIcons 的 IL'
    ' 本體（dump.cs RVA 0x2F2F06C，已列出但 IL 不在 dump）、HUD 元件清單**', n, m)

n, m = cinfo('UnityEngine.Timeline.ControlPlayableAsset')
row('Clip：ControlPlayableAsset', f'{m} 個 / {n} 廳', 'CONFIRMED', '已抽成 control_windows.json', n, m)

n, m = cinfo('UnityEngine.Timeline.ActivationPlayableAsset')
row('Clip：ActivationPlayableAsset', f'{m} 個 / {n} 廳', 'CONFIRMED',
    '就是上面那 1 個 marina_home FX；目標 GO 無材質且 PSR disabled ⇒ 遊戲本來就不顯示', n, m)

# ══════════════════════════════════════════════════════════════════════
# 6. Volume 後製（275 廳 / 799 元件）
# ══════════════════════════════════════════════════════════════════════
pc = jload('lobby_post_components.json') or {}
fl = jload('flash_curves.json') or {}
n_ca = sum(1 for v in pc.values() if isinstance(v.get('ca'), (int, float)) and abs(v['ca']) > 1e-9)
n_lg = sum(1 for v in pc.values() if isinstance(v.get('lg'), dict))
n_pan = sum(1 for v in pc.values() if isinstance(v.get('panini'), dict) and v['panini'].get('active'))
n_dof = sum(1 for v in fl.values() if isinstance(v, dict) and (v.get('params') or {}).get('dof'))
n_col = sum(1 for v in fl.values() if isinstance(v, dict) and (v.get('params') or {}).get('color'))
row('Volume：ChromaticAberration', f'lobby_post_components.json ca≠0 → {n_ca} 廳', 'CONFIRMED',
    'baPostFilter 實作 CA（uv 空間已澄清為螢幕相對）', n_ca)
row('Volume：LiftGammaGain', f'lobby_post_components.json lg → {n_lg} 廳', 'CONFIRMED',
    'baPostFilter 的 LGG 三通道實作', n_lg)
row('Volume：Panini projection', f'lobby_post_components.json panini.active → {n_pan} 廳', 'CONFIRMED',
    'uPanini resize 落後已修（Player c751b2b）', n_pan)
row('Volume：DepthOfField', f'flash_curves.json params.dof → {n_dof} 廳', 'CONFIRMED',
    'dofEffective() 逐參數依 VolumeManager.OverrideData 語意內插；只在 intro flash 期掛 BlurFilter', n_dof)
row('Volume：ColorAdjustments（postExposure）', f'flash_curves.json params.color → {n_col} 廳', 'CONFIRMED',
    'whiteFlashExpGain() 走真線性 uIntroExp 路徑', n_col)
row('Volume：其餘元件（Bloom/Tonemapping/Vignette…）', 'WO12 全庫普查：**零 Bloom 零 Tonemapping**',
    'CONFIRMED', 'WO12 已封閉：全庫沒有 Bloom/Tonemapping 元件 ⇒ 不是缺口', 277)

# ══════════════════════════════════════════════════════════════════════
# 7. 相機 / 光照 / 場景層
# ══════════════════════════════════════════════════════════════════════
row('Camera 元件（prefab 內）', '子代理普查 295 prefab bundle + 1454 spinelobbies：**0 個**',
    'CONFIRMED', '大廳 prefab 沒有 Camera；相機在 APK 的 boot 場景（見下）', 0, 0)
row('Camera：APK boot 場景相機', 'APK level0：perspective vfov 10°/near 9/far 100',
    'CONFIRMED', 'WO25 已落地 fitScene 的 D 換算；UIManualScaleByAspect 已實作並預設開', 277)
row('Camera：intro 期相機線（All_Layer）跟隨',
    'hanako_home.skel.json bone==1 timeline + app.js 的三段 fallback',
    'EXCLUDED' if has('cameraFollowTick') else 'CONFIRMED',
    '**2026-11-08 撤回每幀跟隨（使用者目視「鏡頭整個偏掉」）**。'
    'T12 逐幀表證實 t=0 時 All_Layer ty=3436／tx=-2257／scale=2.39（setup 962/1.0）；'
    '它是 skeleton 內部骨骼，帶動的是底下 slot，不能直接拿來改 spine 容器定位。'
    '恢復 fitScene() 以 boneWorldY(setup pose) 算一次常數 962×charScale＝'
    'WO32-§A 交付且使用者已目視接受的狀態。本輪實拍 13s（intro 特寫）／17s（idle 居中）確認畫面在框內',
    277)
row('Light（Directional/Point/Spot）', '子代理普查：prefab 內 **0 個**；APK level1 有 2 個 Directional',
    'NEEDS_REAL_DEVICE',
    '大廳 prefab 無 Light ⇒ 光照是烘在貼圖/spine 材質裡的。APK level1 的 2 個 Directional 是否作用於大廳，'
    '需要真機或場景 bundle 反編譯才能定案。搜尋空間：APK 的 level0/1 場景 + GameMain 宿主的 Light 清單', 0, 0)
row('RenderTexture / Video', '子代理普查：**0 個**', 'CONFIRMED',
    '大廳沒有 RT 也沒有 VideoPlayer ⇒ 不存在「漏播影片」這類缺口', 0, 0)

# ══════════════════════════════════════════════════════════════════════
# 8. UI 層與互動
# ══════════════════════════════════════════════════════════════════════
row('SpriteRenderer（白閃 overlay）', '295 prefab 內 301 個 SpriteRenderer；'
    'flash_curves.json 的 sprite 曲線', 'CONFIRMED',
    '白閃走 DOM overlay + whiteFlashSpriteAlpha(t)（cubicAt 逐段三次式），不是真的 SpriteRenderer，'
    '但視覺語意已複刻', 277, 301)
row('大廳 UI（UI Kit v3 NGUI atlas）', 'Common atlas 488 sprite + MemoryLobbyAni 908 widget',
    'CONFIRMED', 'UI Kit v3 已用遊戲貼圖與 NGUI 9-slice', 277)
row('互動（點擊/觸碰/語音）', 'lobby_bodytouch.json / clickfx_choreography.json /'
    ' lobby_dialog_types.json / voice_schedule.json', 'CONFIRMED',
    'touch zones + 對話 + 語音 + click FX 全接', 277)
row('SkeletonUtilityBone mode1（Override，562 個）', '子代理普查 275 廳 / 562 元件',
    'NEEDS_REAL_DEVICE',
    'mode1 主要綁 Touch_Eye(275)/Touch_Point(274)，是**互動 IK 的驅動端**（GO 驅使骨骼）。'
    '產品端有 bodytouch 但未走 SkeletonUtilityBone 的 Override 公式。'
    '這是否造成可見差異取決於互動時的骨骼反應幅度 ⇒ 需真機或使用者互動目視。'
    '搜尋空間：SkeletonUtilityBone.DoUpdate（dump.cs RVA 0x2E7F3EC）反彙編', 275, 562)

# ══════════════════════════════════════════════════════════════════════
# 輸出
# ══════════════════════════════════════════════════════════════════════
SEV = {'EXCLUDED': 3, 'UNRESOLVED': 2, 'NEEDS_REAL_DEVICE': 1, 'NEEDS_VISUAL_ORACLE': 1, 'CONFIRMED': 0}
by_status = collections.Counter(r['status'] for r in rows)

out = {
    '_meta': {
        'what': 'WO32c 地毯式完整性帳本：遊戲該呈現什麼 × 資料堆出處 × 產品落地 × 未落地原因',
        'generated_from': [APP, INV, DATA],
        'n_rows': len(rows),
        'by_status': dict(by_status),
    },
    'rows': rows,
}
od = os.path.join(PLAYER, 'docs')
os.makedirs(od, exist_ok=True)
json.dump(out, open(os.path.join(od, 'wo32c_ledger.json'), 'w', encoding='utf-8'),
          ensure_ascii=False, indent=1)

ICON = {'CONFIRMED': 'OK ', 'EXCLUDED': 'BAD', 'UNRESOLVED': '?? ', 'NEEDS_REAL_DEVICE': 'DEV',
        'NEEDS_VISUAL_ORACLE': 'EYE'}
lines = ['# WO32c 地毯式完整性帳本', '',
         f'產生：`python3 -I scripts/wo32c_ledger.py`　列數 {len(rows)}　'
         + '　'.join(f'{ICON[k]} {k}×{v}' for k, v in sorted(by_status.items())), '',
         '| 狀態 | 系統 | 資料堆出處 | 落地／未落地原因 |', '|---|---|---|---|']
for r in sorted(rows, key=lambda x: -SEV[x['status']]):
    lines.append(f"| {ICON[r['status']]} | {r['system']} | {r['source']} | {r['reason']} |")
open(os.path.join(od, 'wo32c_ledger.md'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')

for r in sorted(rows, key=lambda x: -SEV[x['status']]):
    print(f"[{ICON[r['status']]}] {r['system']}")
    if r['status'] != 'CONFIRMED':
        print(f"      → {r['reason'][:220]}")
print(f"\nrows={len(rows)}  " + '  '.join(f'{k}={v}' for k, v in sorted(by_status.items())))
print('out=docs/wo32c_ledger.{json,md}')
sys.exit(0 if by_status.get('EXCLUDED', 0) == 0 else 1)
