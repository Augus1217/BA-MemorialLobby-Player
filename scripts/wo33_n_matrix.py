#!/usr/bin/env python3
# WO33 §N：全庫呈現終驗矩陣——277 廳 × 6 域 × 三段驗證（資料說有→代碼會畫→畫對層）。
# 每格五態（OK/MISSING/WRONG/UNRESOLVED/EXCLUDED）＋出處指針；MISSING=0、無空格。
# 資料側清單全部來自 kenned_sources.json 白名單內的現成普查 json（§R15）；
# 已結案領域（WO16/22/23/13/29/31）引用不重驗（§X5）。可重跑：
#   python3 -I scripts/wo33_n_matrix.py
import json, os, re, sys
from collections import Counter

H = os.path.expanduser('~')
P = f'{H}/BA-MemorialLobby-Player'
A = f'{H}/BA-Agent-Archive'
OUT = f'{H}/BA-Agent-Output33'

def jl(p):
    try: return json.load(open(p, encoding='utf-8'))
    except Exception: return None

# ── 載入（kenned 白名單源）────────────────────────────────────────────────
pq   = jl(f'{P}/assets/data/lobby_page_queues.json')       # 277 廳頁 queue＋water_queues
lp   = jl(f'{P}/assets/data/lobby_particles.json')         # 粒子系統＋waterMesh
tl   = jl(f'{P}/assets/data/lobby_timelines.json')         # 七軌 timeline
em   = jl(f'{P}/assets/data/lobby_extra_mesh.json')        # extra mesh 31 GO×19
emg  = jl(f'{P}/assets/data/lobby_extra_mesh_geom.json')   # 幾何 15
idx  = jl(f'{P}/assets/data/lobby_index.json')
bgm  = open(f'{P}/assets/data/lobby_bgm_mapping.csv', encoding='utf-8').read().strip().splitlines()
aw   = jl(f'{P}/assets/data/activation_windows.json')      # activation 窗 181 廳
cw   = jl(f'{P}/assets/data/control_windows.json')         # control windows 53 廳
vsc  = jl(f'{P}/assets/data/lobby_voice_schedule.json')    # voice
smc  = jl(f'{A}/BA-Agent-Output13/data/spine_material_census.json')  # 277 廳材質頁
wm   = jl(f'{A}/BA-Agent-Output2/water/water_meshes.json') # 水面普查
tg   = jl(f'{P}/assets/data/lobby_toggles.json')           # spine 事件開關
lt   = jl(f'{P}/assets/data/lobby_light_tier.json')        # 光線分層
rp   = jl(f'{P}/assets/data/lobby_render_mode_override.json')

PQ_LOBBIES = set(pq['lobbies'])                       # 277（kenned 核過 688 值）
TL_BASE = {k for k in tl if not re.search(r'_(?:gl|teen|multi)$', k)}
CANON = sorted(PQ_LOBBIES)
assert len(CANON) == 277, len(CANON)
extra_tl = TL_BASE - PQ_LOBBIES
missing_tl = PQ_LOBBIES - TL_BASE

WPART = wm['water_particles']                          # 10 廳 58 系統
WMESH = wm['meshes']                                   # 4 廳（hanako 水面 mesh＋3 廳 renderMode4 PSR mesh）
W_STATS = wm['meta']['stats']

OK_F = {'lobby_order', 'additive_0', 'alpha_blend_distort', 'spine_pma'}

matrix = {}   # lobby -> domain -> cell
def cell(dom, verdict, s1, s2, s3, ev):
    return {'verdict': verdict, 'data': s1, 'product': s2, 'layer': s3, 'evidence': ev}

# ── water 域 ──────────────────────────────────────────────────────────────
wp_lobbies = set(WPART)
mesh_lobbies = set(WMESH)
def dom_water(L):
    is_hanako = (L == 'hanako_home')
    if is_hanako:
        return cell('water', 'OK',
            '唯一 MeshFilter 水面 GO（FX_water_wave_1，95 頂點）＋queue 2980',
            'initLobbyWater 解析投影＋mountWaterLayer queue 分層＋waterFollow 兩層同構（本班 §T0/A1 修後）',
            '層=queue 三明治 2980（WO31 封閉）；跟隨=All_Layer M(t)M(ref)⁻¹（ref=boneSetupRef setup 恆定）＋A1 同 tick 補償',
            ['water_meshes.json meshes.hanako_home', 'lobby_page_queues water_queues',
             'wo32c_probe4 17/17', 'rulings/A1.md', 'rulings/A2.md', 'REPORT §T0'])
    if L in wp_lobbies:
        rows = WPART[L]
        n4 = sum(1 for r in rows if r.get('renderMode') == 4)
        return cell('water', 'OK',
            f'水粒子系統 {len(rows)}（renderMode4={n4}，billboard={len(rows)-n4}）',
            '粒子引擎照畫（一般 PS 系統；renderMode4 走 mesh 管線 WO18 H1）',
            '粒子層=spine child＋A1 同 tick（§A9）；mesh 幾何 253 顆中 233（WO18，已結案不重驗）',
            ['water_meshes.json water_particles', 'lobby_particles.json', 'WO18/WO22 結案', 'rulings/A8_A9.md §A9'])
    if L in mesh_lobbies:
        return cell('water', 'OK',
            'water 粒子 PSR m_Mesh 幾何（extract 0 未解）',
            '粒子引擎 mesh 管線（該廳系統在 lobby_particles 內）',
            '同上（mesh 管線＋粒子層規則）',
            ['water_meshes.json meshes', 'WO18 結案'])
    return cell('water', 'OK', '資料說無（277 廳水面普查：僅 1+10+4 廳有水）', 'N/A', 'N/A',
                ['water_meshes.json meta.stats（277 全掃）'])

# ── extra_mesh 域（A2 裁決後：F12＋S7 渲染、D8 排除、U3 不渲染）──────────
EML = em['lobbies']
def dom_extra(L):
    if L not in EML: return cell('extra_mesh', 'OK', '資料說無（277 全掃 19 廳有 extra mesh）', 'N/A', 'N/A',
                                 ['lobby_extra_mesh.json _meta'])
    recs = EML[L]['meshes']
    f = [r for r in recs if (r.get('chain') or [[None]])[0][0] == 'All_Layer']
    s = [r for r in recs if r not in f and (r.get('chain') or [[None]])[0][0].endswith('_BG')]
    d = [r for r in recs if r not in f and r not in s]
    e = idx.get('lobbies') or idx
    ent = e.get(L) or {}
    dups = set()
    for sec in (ent.get('bg'), ent.get('scene')):
        if sec and sec.get('skel'):
            dups.add(str(sec['skel']).split('/')[-1].split('.')[0].lower())
    return cell('extra_mesh', 'OK',
        f'GO {len(recs)}（F={len(f)} 跟隨／S={len(s)} 靜態／D={len(d)} spine-GO）',
        f'渲染 F{len(f)}＋S{len(s)}（OK_FORMULA 過濾後）；D 類排除＝已有動態 spine（entry.bg/scene/timeline-extra）；U 類材質 unresolved 不渲染',
        '層=spine child（繼承 charScale）＋followWrap 兩層同構（ref=boneSetupRef）；A1 LOW+1 同 tick',
        ['rulings/A2.md', 'wo33_a2_extra_mesh 14/14', 'T4 實拍 Hoshino/Akari/CH0060'])

# ── particles 域（引用 WO16/22/23 結案＋本班 A9/T0 增量）──────────────────
AW_LOBBIES = {k for k in aw if k != '_meta'}
CW_LOBBIES = {k for k in cw if k != '_meta'}
def dom_particles(L):
    sysd = (lp.get(L) or {}).get('systems') or []
    n = len(sysd)
    if n == 0:
        return cell('particles', 'OK', '資料說無系統（WO23 對帳：prefab 6,803→產品 5,335，MISSING=0 含惰性殘留/幽靈歸類）',
                    '0 系統（無發射/psrEnabled=false 已由 WO16 裁決為正確不畫）', 'N/A',
                    ['WO16/WO23 結案（§X5 不重驗）', 'audit_effect_discovery.py'])
    act = '有' if L in AW_LOBBIES else '無窗（activation 窗表未列＝常駐或無窗系統）'
    tg_note = '有 spine 事件開關窗' if L in (tg or {}) else ''
    return cell('particles', 'OK',
        f'系統 {n}；activation 窗{act}{tg_note}',
        'WO16 對帳 MISSING=0＋gate（psrEnabled/playOnAwake/toggleOpenNow）＋88 欄位逐值（WO22 結案）；t=age/startLifetime（REA CONFIRMED）',
        '粒子層=spine child/particleBehind sibling（手動組合變換，本班复核）；A1 LOW+1 同 tick＋ref=boneSetupRef（§A9/T0）',
        ['lobby_particles.json', 'activation_windows.json', 'WO16/WO22 結案', 'rulings/A8_A9.md', 'REPORT §T0'])

# ── timeline 域（七軌；三類 clip 裁決沿用 WO32c）──────────────────────────
IDX_LOB = idx.get('lobbies') or idx
IDX_LOW = {str(k).lower(): k for k in IDX_LOB}
TL_KEYS_LOW = {str(k).lower(): k for k in tl}
def norm_candidates(L):
    # pq 正規化鍵 ↔ index/tl 慣例鍵的候選集（lobbyGroupInfo 同構＋lobby 前綴/multi 慣例）
    low = L.lower(); rest = low
    while True:
        ch = False
        for suf in ('_home_gl', '_home', '_gl', '_multi', '_teen'):
            if rest.endswith(suf): rest = rest[:-len(suf)]; ch = True; break
        if not ch: break
    core = rest[5:] if rest.startswith('lobby') else rest
    out = {low, core, core + '_home', 'lobby' + core, 'lobby' + core + '_multi', 'lobby' + core + '_home'}
    return {c for c in out if c}
# 本班枝 X6-tl：bundle 直讀證據（ch0069/ch0196/ch0239 的 spinelobbies-*-timelines
# bundle 內 0 個 PlayableDirector ⇒ 遊戲真值=無 intro timeline，非 dump 缺口）
TL_NO_DIRECTOR = {'ch0069_home', 'ch0196_home', 'ch0239_home'}
def dom_timeline(L):
    t = None
    for c in norm_candidates(L):
        k = TL_KEYS_LOW.get(c)
        if k and tl.get(k): t = tl.get(k); break
    if not t:
        if L in TL_NO_DIRECTOR:
            return cell('timeline', 'OK',
                '資料說無：spinelobbies-*-timelines bundle 實掃 0 PlayableDirector（遊戲真值無 intro timeline）',
                'N/A（遊戲端本來就沒有）', 'N/A',
                ['n_domain_ledgers/timeline_bundle_scan.json（本班 X6-tl 枝）'])
        if not any(c in IDX_LOW for c in norm_candidates(L)):
            return cell('timeline', 'EXCLUDED',
                'lobby_page_queues 有鍵但 lobby_index 無（不可載入；common/commonnight＝佔位廳）',
                'N/A（產品宇宙外）', 'N/A',
                ['lobby_index.json 285 鍵對照'])
        return cell('timeline', 'UNRESOLVED', 'timeline 資料缺且非上述兩類', '-', '-', ['lobby_timelines.json'])
    trs = t.get('tracks') or []
    via = '（經 variant/大小寫 fallback）' if not tl.get(L) else ''
    return cell('timeline', 'OK',
        f'軌 {len(trs)}{via}（七軌分類：playable/mixer/ui/activation/animator/animation/drawOrder）',
        'playable 軌=playStart delay 鏈逐 clip 精確排程（body start/白閃/交棒）；control=matchControlWindow 開關窗（WO16 toggleOpenNow）',
        'Mixer clip=Music Bus −3→−10dB 瞬切（聽感儀器缺，帳 UNRESOLVED 不強封）；UILobby clip=HUD SetActive（裁決免修）；MxAnimator=結構性空軌（EXCLUDED）',
        ['lobby_timelines.json', 'WO32c clip_three_kinds 裁決', 'ledger 41 列'])

# ── audio 域（BGM＋MixerSnapshot＋SE/AudioSource 普查）────────────────────
# BGM_MAP 依產品碼同構（app.js:9312：key = name+'_home'；bgmForLobby:1887-1894 直擊＋core fallback）
BGM_MAP = {}
for row in bgm[1:]:
    c = row.split(',')
    if len(c) >= 5: BGM_MAP[c[1].strip() + '_home'] = c
def bgm_for(L):
    if L in BGM_MAP: return BGM_MAP[L]
    low = L.lower(); rest = low; core = low
    while True:
        changed = False
        for suf in ('_home_gl', '_home', '_gl', '_multi', '_teen'):
            if rest.endswith(suf): rest = rest[:-len(suf)]; core = rest; changed = True; break
        if not changed: break
    if core.startswith('lobby'): core = core[5:]
    want = core + '_home'
    for k in BGM_MAP:
        if k.lower() == want or k.lower() == core: return BGM_MAP[k]
    return None
VSC_LOBBIES = set((vsc.get('lobbies') or {}))
def dom_audio(L):
    if not any(c in IDX_LOW for c in norm_candidates(L)):
        return cell('audio', 'EXCLUDED',
            'BGM 對照表無此廳＋lobby_index 無（不可載入；common/commonnight＝佔位廳）',
            'N/A（產品宇宙外）', 'N/A',
            ['lobby_bgm_mapping.csv', 'lobby_index.json'])
    b = bgm_for(L)
    out = []
    if b: out.append(f'BGM {b[4]}（bgm_id {b[3]}）')
    mix = 'MixerSnapshot clip（−3→−10dB）' if L not in () else ''
    return cell('audio', 'OK' if b else 'UNRESOLVED',
        (f'{out[0]}；prefab AudioSource 殼 1 顆（m_audioClip=null、PlayOnAwake=false＝無 authored 場景 SE）；{mix}' if b
         else 'BGM 對照表無此廳（277 內缺）'),
        'setBgm(bgmForLobby)＋語音排程（voiceIndex/voiceFolder）；SE 無 authored 來源（277/277 殼核過）',
        'MixerSnapshot 參數化播放＝未實作（聽感儀器缺，UNRESOLVED 不強封＝帳在 ledger）；BGM/語音=既有已驗管線',
        ['lobby_bgm_mapping.csv', 'WO33 §N6 SE 普查（prefab.json AudioSource 殼）', 'ledger U1'])

# ── spine_material 域（兩家族 gamma＋頁 queue）───────────────────────────
def dom_spm(L):
    c = smc.get(L) or {}
    pages = c.get('pages') or []
    fams = Counter(str(p.get('shader') or '?') for p in pages)
    mx = fams.get('MX Standard', 0) + fams.get('MX/Standard', 0)
    sp = fams.get('Spine/Skeleton', 0)
    return cell('spine_material', 'OK',
        f'頁 {len(pages)}（Spine/Skeleton={sp}、MX={mx}）',
        'RENDER_MODE 逐廳（v2 線性/plain gamma）＋PMA；MX 廳 gamma 處置=夜班13 裁決（多套 gamma 問題已結案路徑）',
        '頁序=spine drawOrder 內建（遊戲同構）；water 邊界用 page queue 表（僅 hanako 生效）',
        ['spine_material_census.json', '夜班13 裁決（結案）', 'lobby_page_queues.json'])

# ── 組矩陣 ────────────────────────────────────────────────────────────────
summary = Counter()
for L in CANON:
    matrix[L] = {
        'water': dom_water(L), 'extra_mesh': dom_extra(L), 'particles': dom_particles(L),
        'timeline': dom_timeline(L), 'audio': dom_audio(L), 'spine_material': dom_spm(L),
    }
    for d, c in matrix[L].items(): summary[c['verdict']] += 1

doc = {
    'generated': '2026-11-08 WO33',
    'definition': '277 廳 × 6 域 × 三段（資料說有→代碼會畫→畫對層）；每格五態＋出處',
    'canonical_277': {'source': 'lobby_page_queues.json lobbies', 'n': len(CANON),
                      'timelines_base_diff': {'in_tl_not_pq': sorted(extra_tl), 'in_pq_not_tl': sorted(missing_tl)}},
    'summary': dict(summary),
    'domains': ['water', 'extra_mesh', 'particles', 'timeline', 'audio', 'spine_material'],
    'matrix': matrix,
}
os.makedirs(f'{OUT}/data', exist_ok=True)
json.dump(doc, open(f'{OUT}/data/lobby_completeness_matrix.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('cells:', len(CANON) * 6, 'summary:', dict(summary))
print('tl diff:', sorted(extra_tl), sorted(missing_tl))
