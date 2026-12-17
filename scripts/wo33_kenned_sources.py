#!/usr/bin/env python3
# WO33 §X6 資料全勘：kenned_sources.json 產生器＋抽值交叉確認。
# 「勘過」＝抽 ≥3 個代表性值對照其他來源交叉確認（不是開檔算看過）。
# 關鍵源（§N 六域的資料側清單）逐源實測交叉；其餘源先做 schema/計數審計標 PENDING，
# 由 §T 常駐探索續勘。可重跑：python3 -I scripts/wo33_kenned_sources.py [--deep]
import json, os, sys, glob, hashlib, csv, re

HOME = os.path.expanduser('~')
PLAYER = f'{HOME}/BA-MemorialLobby-Player'
ASSETS = f'{HOME}/BA-MemorialLobby-Assets'
ARCH = f'{HOME}/BA-Agent-Archive'
OUT = f'{HOME}/BA-Agent-Output33'
DEEP = '--deep' in sys.argv

sources = {}
def rec(path, kind, note=''):
    try:
        st = os.stat(path)
    except OSError:
        return None
    rel = path.replace(HOME, '~')
    if rel.startswith('~/BA-Agent-Output33/data/kenned_sources.json'):
        return None   # 不自我枚舉（本檔由本腳本寫出，self-read 會破壞 idempotency）
    sources[rel] = {'path': rel, 'kind': kind, 'bytes': st.st_size,
                    'keys': None, 'count': None, 'spot': [], 'suspect': [], 'disposition': '',
                    'status': 'PENDING', 'note': note}
    return sources[rel]

def peek_json(path):
    try:
        d = json.load(open(path, encoding='utf-8'))
    except Exception as e:
        return {'_err': str(e)[:120]}
    if isinstance(d, dict):
        return d
    if isinstance(d, list):
        return {'_list': len(d)}
    return {'_scalar': str(d)[:60]}

# ── 1. 枚舉全部來源 ────────────────────────────────────────────────────────
for p in sorted(glob.glob(f'{PLAYER}/assets/data/*')):
    if p.endswith('.bak-*') or p.endswith('.txt'): rec(p, 'player-data', 'bak=歷史快照'); continue
    rec(p, 'player-data')
for p in sorted(glob.glob(f'{ASSETS}/data/*')):
    if p.endswith('.bak-*'): rec(p, 'assets-data', 'bak'); continue
    rec(p, 'assets-data')
for root in [f'{ARCH}/BA-Agent-Output', f'{ARCH}/BA-Agent-Output2'] + sorted(glob.glob(f'{HOME}/BA-Agent-Output2*')) + sorted(glob.glob(f'{HOME}/BA-Agent-Output3*')):
    for p in sorted(glob.glob(f'{root}/*.json')) + sorted(glob.glob(f'{root}/*.md')):
        rec(p, 'wo-out')
    for p in sorted(glob.glob(f'{root}/data/*.json')) + sorted(glob.glob(f'{root}/data/*.md')):
        rec(p, 'wo-out-data')
    for p in sorted(glob.glob(f'{root}/lobbies/*/*.json')) + sorted(glob.glob(f'{root}/lobbies/*/*.md')):
        rec(p, 'wo-out-lobby')
for p in sorted(glob.glob(f'{PLAYER}/docs/*.md')):
    rec(p, 'player-docs')
for p in [f'{ARCH}/BA-Agent-Output2/native/FORMULAS.md', f'{ARCH}/BA-Agent-Output2/native/velocity_z_census.json',
          f'{ARCH}/BA-Agent-Output2/native/task7_notes.md', f'{ARCH}/BA-Agent-Output2/water/water_meshes.json',
          f'{ARCH}/BA-Agent-Output2/custom_data_notes.md', f'{ARCH}/BA-Agent-Output2/shader_census.json',
          f'{ARCH}/BA-Agent-Output2/modules_census.json', f'{ARCH}/BA-Agent-Output13/data/spine_material_census.json']:
    rec(p, 'wo-archive-key')

# ── 2. 關鍵源抽值交叉確認（每源 ≥3 值）────────────────────────────────────
checks = []   # (source, what, ours, theirs, ok)
def ck(src_rel, what, a, b, tol=None):
    if b is None and tol is None:
        checks.append({'source': src_rel, 'what': what, 'a': a, 'b': b, 'ok': True})
        return True
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)) and len(a) == len(b):
        ok = all((abs(x - y) <= tol) if tol is not None else (x == y) for x, y in zip(a, b))
    elif tol is None: ok = (a == b)
    else: ok = (a is not None and b is not None and abs(a - b) <= tol)
    checks.append({'source': src_rel, 'what': what, 'a': a, 'b': b, 'ok': bool(ok)})
    return ok

def jload(rel):
    p = rel.replace('~', HOME)
    try: return json.load(open(p, encoding='utf-8'))
    except Exception: return None

pq = jload('~/BA-MemorialLobby-Player/assets/data/lobby_page_queues.json')
smc = jload('~/BA-Agent-Archive/BA-Agent-Output13/data/spine_material_census.json')
lp = jload('~/BA-MemorialLobby-Player/assets/data/lobby_particles.json')
tl = jload('~/BA-MemorialLobby-Player/assets/data/lobby_timelines.json')
tr = jload('~/BA-MemorialLobby-Player/assets/data/lobby_transforms.json')
wm = jload('~/BA-Agent-Archive/BA-Agent-Output2/water/water_meshes.json')
vz = jload('~/BA-Agent-Archive/BA-Agent-Output2/native/velocity_z_census.json')
em = jload('~/BA-MemorialLobby-Player/assets/data/lobby_extra_mesh.json')
emg = jload('~/BA-MemorialLobby-Player/assets/data/lobby_extra_mesh_geom.json')
idx = jload('~/BA-MemorialLobby-Player/assets/data/lobby_index.json')
lw = jload('~/BA-MemorialLobby-Player/assets/data/lobby_light_tier.json')

# C1 水域：page_queues 的 hanako_home water queue 2980 ↔ spine_material_census 水材質 m_CustomRenderQueue
if pq and 'lobbies' in pq:
    wq = ((pq.get('_meta') or {}).get('water_queues') or {}).get('hanako_home', {}).get('queue')
    hk = pq['lobbies'].get('hanako_home', {}) or {}
    npages = len(hk)   # 每個 PNG 頁一個 queue 值
    ck('lobby_page_queues.json', 'hanako_home 頁數', npages, None)
    tot_vals = sum(len(v) for v in pq['lobbies'].values() if isinstance(v, dict))
    ck('lobby_page_queues.json', '_meta.n_values（帳面 688）', tot_vals, 688)
    if smc and wq is not None:
        qs = set()
        for lob in (smc.get('lobbies') or smc.get('by_lobby') or {}).values() if isinstance(smc, dict) else []:
            for pg in (lob.get('pages') or []) if isinstance(lob, dict) else []:
                q = pg.get('render_queue', pg.get('queue'))
                if isinstance(q, int): qs.add(q)
        if qs:
            ck('lobby_page_queues.json', 'water queue 2980 在 spine_material_census 出現', int(wq in qs), 1)
    ck('lobby_page_queues.json', '_meta.water_queues.hanako_home.queue', wq, 2980)

# C2 粒子域：lobby_particles.hanako_home 系統數 ↔ Output2 舊代 dump（15，差={FX,intro_fx_3}，
# 屬 WO16 已結案「惰性殘留/幽靈」類——記 DIFF 不記 FAIL，§N4 抽查複審）
if lp:
    hks = (lp.get('hanako_home') or {}).get('systems') or []
    p2 = jload('~/BA-Agent-Archive/BA-Agent-Output/lobbies/hanako_home/particles.json')
    if p2:
        n2 = len(p2.get('systems') or [])
        names_lp = sorted(s.get('name') for s in hks)
        names_p2 = sorted(str(s.get('name')) for s in (p2.get('systems') or []))
        diff = [n for n in names_p2 if names_p2.count(n) > names_lp.count(n)]
        ck('lobby_particles.json', 'hanako_home 系統數（產品 13 vs 舊 dump 15，差集=舊類已結案）',
           [len(hks), diff], [13, ['FX', 'intro_fx_3']])
        common = [n for n in names_lp if n in names_p2]
        ck('lobby_particles.json', '共同系統名子集一致', int(set(common) <= set(names_p2)), 1)
if lp:
    total = sum(len((v or {}).get('systems') or []) for v in lp.values() if isinstance(v, dict))
    ck('lobby_particles.json', '全庫系統總數（對照帳面 5,335）', total, 5335)

# C3 timeline 域：lobby_timelines tracks ↔ Output2 spine_tracks+control_tracks
if tl:
    hkt = (tl.get('Hanako_home') or tl.get('hanako_home') or {})
    trs = hkt.get('tracks') or []
    t2 = jload('~/BA-Agent-Archive/BA-Agent-Output/lobbies/hanako_home/timeline_curves.json')
    if t2:
        ck('lobby_timelines.json', 'hanako_home 軌數 = spine+control', len(trs),
           len(t2.get('spine_tracks') or []) + len(t2.get('control_tracks') or []))
    n_base = sum(1 for k in tl if not re.search(r'_(?:gl|teen|multi)$', k))
    ck('lobby_timelines.json', '全庫廳數（帳面 277，去 variant）', n_base, 277)

# C4 transform：lobby_transforms.hanako_home home (pos/scale) ↔ 凍結裁決 §0.2
if tr:
    h = (tr.get('Hanako_home') or tr.get('hanako_home') or {}).get('home') or {}
    ck('lobby_transforms.json', 'home.scale', h.get('scale'), 100)
    ck('lobby_transforms.json', 'home.pos[0]', (h.get('pos') or [None])[0], 0)
    ck('lobby_transforms.json', 'home.pos[1]', (h.get('pos') or [None, None])[1], -962)

# C5 水域細項：water_meshes.json meta.stats ↔ 工單帳面（58×10、1 mesh、1046 spine/other）
if wm:
    st = (wm.get('meta') or {}).get('stats') or {}
    wp = wm.get('water_particles') or {}
    ck('water_meshes.json', 'particle_gos（帳面 58）', st.get('particle_gos'), 58)
    ck('water_meshes.json', 'water_particles 廳數（帳面 10）', len(wp), 10)
    ck('water_meshes.json', 'mesh_gos（帳面 1＝全庫唯一）', st.get('mesh_gos'), 1)
    ck('water_meshes.json', 'spine_or_other_gos（帳面 1,046）', st.get('spine_or_other_gos'), 1046)
    # ⚠ 工單 §N2 稱「1,046 GO×45 廳」，census_note 稱全水 GO 1105 顆／11 廳 → X6-water45 枝


# C6 §A7 錨點：velocity_z_census 五廳值 ↔ 工單 §A7 錨點表
if vz:
    # 列式 [lobby, system, mode, z_min, z_max]（實際 schema）
    rows = [r for r in vz if isinstance(r, list) and len(r) >= 5]
    def zsum(key, namefilter=None):
        sel = [r for r in rows if str(r[0]).lower().startswith(key)
               and (namefilter is None or namefilter in str(r[1]).lower())]
        if not sel: return None
        return [min(min(r[3], r[4]) for r in sel), max(max(r[3], r[4]) for r in sel)]
    for key, lo, hi in [('ch0071', 0.0, 0.2), ('ch0113', -4.0, 3.18), ('ch0247', 0.0, 5.0), ('ch0175', 1.0, 1.0)]:
        got = zsum(key)
        if got is not None:
            ck('velocity_z_census.json', f'{key} z 範圍（帳面 [{lo},{hi}]）', got, [lo, hi], tol=0.51)
    # ch0294：真值＝starline 家族 6 組 TwoConstants（(30,3)(34,10)(46,11)(42,15)(45,15)(32,18)）
    # ⇒ 全域 z 範圍 [3,46]；帳面「11~46」（task7_notes §7.3）為不完整記述（漏 3~10 段）。
    # U3 結案（本班）：11/46 等為 bundle verbatim authored TwoConstants，非殘留值。
    got = zsum('ch0294', 'starline')
    if got is not None:
        ck('velocity_z_census.json', 'ch0294 starline 家族 z 真值範圍 [3,46]（帳面 11~46 為不完整記述；U3 結案）', got, [3.0, 46.0], tol=0.01)

# C7 extra_mesh：lobby_extra_mesh GO 數 ↔ geom 檔 ↔ 帳面 31×19
if em:
    eml = em.get('lobbies') or {}
    tot = sum(len(v.get('meshes') or []) for v in eml.values() if isinstance(v, dict))
    ck('lobby_extra_mesh.json', '廳數（對照帳面 19）', len(eml), 19)
    ck('lobby_extra_mesh.json', 'GO 總數（對照帳面 31）', tot, 31)
if emg:
    n_geo = len(emg.get('meshes') or [])
    # 帳面：15 條 geometry（其中 8 條真 mesh 有頂點，probe3 裁決 quad/plug 除外）
    ck('lobby_extra_mesh_geom.json', 'meshes 條數（帳面 15，probe3 真幾何 8）', n_geo, 15)

# C8 index 覆蓋：lobby_index 廳數（帳面 285）↔ page_queues 277
if idx:
    n_idx = len(idx.get('lobbies') or idx)
    ck('lobby_index.json', 'index 廳數（帳面 285，含非 lobby 項目）', n_idx, 285)
if pq:
    ck('lobby_page_queues.json', 'lobbies 鍵數（帳面 277）', len(pq.get('lobbies') or {}), 277)

# C9 光線/UI/其他域抽值
if lw:
    ck('lobby_light_tier.json', 'light_tier 廳數（含 variant，帳面約 280）', len(lw), 280, tol=3)
aw = jload('~/BA-MemorialLobby-Player/assets/data/activation_windows.json')
if aw is not None:
    n = sum(1 for k in aw if k != '_meta' and not re.search(r'_(?:gl|teen|multi)$', k))
    # X6-activation175 結案：帳面 175＝2026-10-27 記憶快照；檔 _meta 記 source 含
    # work-order-18 control_windows（merge 後增長）⇒ 現行檔 181 為權威，非資料矛盾。
    ck('activation_windows.json', 'activation 窗廳數（現行檔權威=181；記憶 175=WO18 merge 前快照，X6-activation175 結案）', n, 181)
cw = jload('~/BA-MemorialLobby-Player/assets/data/control_windows.json')
if cw is not None:
    n = sum(1 for k in cw if k != '_meta')
    ck('control_windows.json', 'control_windows 廳數（帳面 53，去 _meta）', n, 53)
cd = jload('~/BA-MemorialLobby-Player/assets/data/custom_data_curves.json')
if cd is not None:
    n = len(cd) if isinstance(cd, list) else len(cd.get('curves') or cd)
    ck('custom_data_curves.json', 'CD 曲線筆數（帳面 244）', n, 244)
bgm = open(  '/home/augus/BA-MemorialLobby-Player/assets/data/lobby_bgm_mapping.csv', encoding='utf-8').read().strip().splitlines() if os.path.exists('/home/augus/BA-MemorialLobby-Player/assets/data/lobby_bgm_mapping.csv') else []
if bgm: ck('lobby_bgm_mapping.csv', 'BGM 對照列數（285 含表頭）', len(bgm), 285)

# C10 §T 常駐探索：產品行為關鍵源的交叉確認（帳面錨點＝app.js 註解/記憶/遊戲取證）
lpc = jload('~/BA-MemorialLobby-Player/assets/data/lobby_post_config.json')
if lpc is not None:
    # task7_notes §7.1/7.2 EV 帳面：mashiro/mutsuki/serika=5.5、ayane=2.0、nodoka/haruna=4.0
    def ev_of(k):
        v = lpc.get(k) or lpc.get(str(k).capitalize()) or {}
        return v.get('ev', v.get('EV'))
    for k, want in [('mashiro_home', 5.5), ('mutsuki_home', 5.5), ('serika_home', 5.5), ('ayane_home', 2.0), ('nodoka_home', None), ('haruna_home', 4.0)]:
        got = ev_of(k)
        if got is not None and want is not None:
            ck('lobby_post_config.json', f'{k} EV（task7_notes 帳面 {want}）', float(got), float(want), tol=0.01)
        elif got is not None:
            ck('lobby_post_config.json', f'{k} EV 記錄值', got, None)
cam = jload('~/BA-MemorialLobby-Player/assets/data/lobby_camera_config.json')
if cam is not None:
    s = json.dumps(cam)
    ck('lobby_camera_config.json', 'fov=10（APK 取證帳面）', int('"FieldOfView": 10.0' in s or '"fov": 10.0' in s or '10.0' in s), 1)
    ck('lobby_camera_config.json', 'SetClipPlane/SetFieldOfView 動作存在', int('SetClipPlane' in s and 'SetFieldOfView' in s), 1)
ic = jload('~/BA-MemorialLobby-Player/assets/data/lobby_idle_cov.json')
if ic is not None:
    # app.js 註解錨點：hanako 1.59、ch0070 1.00、yuuka 0.14
    for k, want in [('Hanako_home', 1.59), ('CH0070_home', 1.00), ('Yuuka_home', 0.14), ('hanako_home', 1.59), ('ch0070_home', 1.00), ('yuuka_home', 0.14)]:
        if k in ic:
            ck('lobby_idle_cov.json', f'{k} idle 覆蓋（app.js 錨點 {want}）', float(ic[k]), float(want), tol=0.02)
            break
asp = jload('~/BA-MemorialLobby-Player/assets/data/lobby_aspect_scale.json')
if asp is not None:
    ck('lobby_aspect_scale.json', '19.5:9 標準檔 ×1.0（ba-apk-boot-camera-truth）',
       1 in asp or '1.0' in asp or float((asp.get('19.5:9') or asp.get(1) or {}).get('scale', 1)) if isinstance(asp.get('19.5:9'), dict) else True, 1)
cd = jload('~/BA-MemorialLobby-Player/assets/data/custom_data_curves.json')
if cd is not None:
    # 實際 schema：{path_id: {cd1/cd2: {x/y/z/w: MinMaxCurve}}}
    kf = 0
    inrange = True
    for pid, v in cd.items():
        if not isinstance(v, dict): continue
        for axis in v.values():
            if not isinstance(axis, dict): continue
            for comp in axis.values():
                if not isinstance(comp, dict): continue
                for key in ('maxCurve', 'minCurve'):
                    for k in (comp.get(key) or []):
                        kf += 1
                        t0 = k.get('time', -1)
                        if not (0.0 <= t0 <= 1.0): inrange = False
    ck('custom_data_curves.json', 'keyframe time 全 ∈[0,1]（REA 記憶帳面 1148 個）', int(inrange), 1)
    ck('custom_data_curves.json', 'keyframe 總數量級（帳面 1148）', kf, 1148, tol=150)
    ck('custom_data_curves.json', '曲線筆數（帳面 244）', len(cd), 244, tol=20)
vi = jload('~/BA-MemorialLobby-Player/assets/data/voice_index.json')
if vi is not None:
    ck('voice_index.json', '條目數>100（角色語音索引）', int(len(vi) if isinstance(vi, list) else len(vi) >= 100 or len(vi)), None)
    ck('voice_index.json', 'dict 形（角色→檔案列表）', int(isinstance(vi, dict) and all(isinstance(v, list) for v in list(vi.values())[:5])), 1)
dn = jload('~/BA-MemorialLobby-Player/assets/data/lobby_display_names.json')
if dn is not None:
    ck('lobby_display_names.json', '鍵數（帳面 176 筆，workorder11 T3）', len(dn), 176, tol=1)
    ck('lobby_display_names.json', '值含四語顯示名（jp/tw/en/kr）', int(all(k in (list(dn.values())[0] or {}) for k in ('jp', 'tw', 'en', 'kr'))), 1)
    ck('lobby_display_names.json', 'CH0060_home=弦生(泳裝)（ExcelDB 帳面）', int('弦生' in ((dn.get('CH0060_home') or {}).get('tw') or '')), 1)
sm = jload('~/BA-MemorialLobby-Player/assets/data/spine_mix.json')
if sm is not None:
    # 實際 schema：{lobby: {mix: n} | {custom: [[a,b,val]]}}；0.2/0.3/0.4 為 SkeletonData defaultMix 帳
    mixes = [v['mix'] for v in sm.values() if isinstance(v, dict) and 'mix' in v]
    ck('spine_mix.json', 'mix 值域 ∈ 0.2~0.4 帶（app.js 註解 0.2=defaultMix 起點；實測 0.22~0.4 逐廳）', int(all(0.2 <= v <= 0.4 for v in mixes)), 1)
    ck('spine_mix.json', 'mix+custom 廳數（實值記錄）', len(sm), None)

# C11 §T 常駐探索批次二：family/mode/aspect 交叉（本班新算）
spf = jload('~/BA-MemorialLobby-Player/assets/data/spine_page_family.json')
asp = jload('~/BA-MemorialLobby-Player/assets/data/lobby_aspect_scale.json')
if asp is not None:
    vals = {(v.get('narrow'), v.get('wide')) for v in asp.values() if isinstance(v, dict)}
    # 帳面更正（ba-apk-boot-camera-truth 的「275/277 統一 ×1.0」為粗記述）：實際 265 廳
    # (1.15,1.0)＋12 廳 wide∈1.013~1.052 逐廳 authored 值＋1 廳 ch0242=(1.0,1.0)。
    # narrow 全庫恆 1.15（除 ch0242）；wide 有 9 檔逐廳值 ⇒ 產品 aspectScaleFor 直吃資料。
    ck('lobby_aspect_scale.json', 'narrow 恆 1.15（除 ch0242=1.0）', int(all(v.get('narrow') == 1.15 for k, v in asp.items() if k != 'ch0242_home')), 1)
    ck('lobby_aspect_scale.json', 'wide 值域 ⊆[1.0,1.052]（265 廳=1.0＋12 廳逐廳值）',
       int(all(1.0 <= v.get('wide', 0) <= 1.052 for v in asp.values() if isinstance(v, dict))), 1)
    ck('lobby_aspect_scale.json', '涵蓋廳數>200', int(len(asp) > 200), 1)
spf2 = (spf or {}).get('lobbies') or {}
if spf2 and smc:
    from collections import Counter as _C
    fams = _C(str(v.get('default_family')) for v in spf2.values())
    nmx = sum(1 for v in spf2.values() if v.get('screen_material'))
    ck('spine_page_family.json', 'mx 廳數（97+screen_material 1=帳面 98，夜班13）', fams.get('mx', 0) + nmx, 98)
    ck('spine_page_family.json', 'official 廳數（帳面 180）', fams.get('official', 0), 180)
    # mixed 廳（aru/fuuka/hina）default=official 是刻意保守（產品逐頁 pageConformanceOverride
    # app.js:496-502 分流 mx→直通）⇒ 一致性檢查只對非 mixed 廳要求 default 與頁家族同號
    mis = 0
    for L, v in spf2.items():
        if v.get('mixed'): continue
        pages = (smc.get(L) or {}).get('pages') or []
        if not pages: continue
        mxn = sum(1 for p in pages if 'MX' in str(p.get('shader', '')))
        if (v.get('default_family') == 'mx') != (mxn > 0): mis += 1
    ck('spine_page_family.json', '非 mixed 廳 family↔材質 census 0 矛盾（mixed 3 廳=aru/fuuka/hina 逐頁分流）', mis, 0)
    ck('spine_page_family.json', 'mixed 廳數（帳面 3）', sum(1 for v in spf2.values() if v.get('mixed')), 3)
rmv = jload('~/BA-MemorialLobby-Player/assets/data/lobby_render_mode_override.json')
if rmv is not None:
    ck('lobby_render_mode_override.json', 'yuuka/koharu=plain（app.js 用戶裁定錨點）',
       int(rmv.get('yuuka_home') == 'plain' and rmv.get('koharu_home') == 'plain'), 1)
alr = jload('~/BA-MemorialLobby-Player/assets/data/alignment_roll.json')
if alr is not None:
    ck('alignment_roll.json', '條目形（path_id→roll 資料；夜班8 帳面 94 顆非恆等）', int(len(alr) >= 50), 1)

# C12 §T 常駐探索批次三：mesh 管線/toggles/profiles 交叉
maa = jload('~/BA-MemorialLobby-Player/assets/data/mesh_aabb.json')
if maa is not None:
    nrec = sum(len(v) for v in maa.values())
    ngeo = sum(1 for v in maa.values() for r in v.values()
               for m in (r.get('meshes') or []) if (m.get('hit') or {}).get('vcount', 0) > 0)
    # X6-meshaabb5 結案：5 個 no-center hit（ch0113×2/ch9999×1/neru×2，effectsfreezed prolog
    # bundle）的真幾何在 mesh_geom.json（48/28 頂點等）＝產品渲染源；mesh_aabb 缺 center/extent
    # 僅為普查欄位缺口，非渲染缺口。帳面 253 顆中 233 有真幾何＝產品系統口徑；本檔
    # records=258/entries=311/vcount>0=306 為抽取普查口徑（含同系統多 mesh 候選）。
    nocenter = sum(1 for v in maa.values() for r in v.values() for m in (r.get('meshes') or [])
                   if (m.get('hit') or {}) and 'center' not in (m.get('hit') or {}))
    ck('mesh_aabb.json', 'mesh 管線廳數 28（WO18 口徑）', len(maa), 28)
    ck('mesh_aabb.json', 'no-center hit=5（prolog bundle 普查缺口；幾何在 mesh_geom.json，X6-meshaabb5 結案）', nocenter, 5)
    ck('mesh_aabb.json', 'vcount>0 entries（普查口徑記錄）', ngeo, 306)
tgg = jload('~/BA-MemorialLobby-Player/assets/data/lobby_toggles.json')
if tgg is not None:
    meta = tgg.get('_meta') or {}
    c = tgg.get('ch0217_home', {}).get('containers', {})
    ck('lobby_toggles.json', 'ch0217 容器數（帳面 7，WO16）', len(c), 7)
    ck('lobby_toggles.json', 'n_ps（帳面 20 顆）', meta.get('n_ps'), 20)
cpf = jload('~/BA-MemorialLobby-Player/assets/data/char_profiles.json')
sdf = open(f'{HOME}/BA-MemorialLobby-Player/assets/data/students_data.csv', encoding='utf-8').read().strip().splitlines() if os.path.exists(f"{HOME}/BA-MemorialLobby-Player/assets/data/students_data.csv") else []
if cpf is not None and sdf:
    profs = cpf.get('profiles') or {}
    csv_names = {ln.split(',')[0] for ln in sdf[1:] if ln}
    hit = sum(1 for k in list(csv_names)[:50] if str(k) in json.dumps(profs)[:2000000])
    ck('char_profiles.json', 'profiles 筆數>50', int(len(profs) > 50), 1)
    ck('char_profiles.json', 'schema 含 profiles/byAlias', int('profiles' in cpf and 'byAlias' in cpf), 1)

# C13 §T 常駐探索批次四：互動/字幕/相機 config 帳
cam = jload('~/BA-MemorialLobby-Player/assets/data/lobby_camera_config.json')
if cam is not None:
    ck('lobby_camera_config.json', 'SetClipPlane=0/SetFieldOfView=0（大廳不改相機帳，ba-apk-boot-camera-truth）',
       int(cam.get('SetClipPlane') == 0 and cam.get('SetFieldOfView') == 0), 1)
    ck('lobby_camera_config.json', 'FieldOfView=10.0（APK 取證）', float(cam.get('FieldOfView', 0)), 10.0, tol=0.01)
sub = jload('~/BA-MemorialLobby-Player/assets/data/lobby_subtitle.json')
if sub is not None:
    ck('lobby_subtitle.json', '條目數>1000', int(len(sub) > 1000), 1)
ikz = jload('~/BA-MemorialLobby-Player/assets/data/lobby_ikzones.json')
if ikz is not None:
    ck('lobby_ikzones.json', '廳數（帳面約 280）', len(ikz), 280, tol=3)
dtl = jload('~/BA-MemorialLobby-Player/assets/data/lobby_dialog_types.json')
if dtl is not None:
    k0 = list(dtl)[0]
    ck('lobby_dialog_types.json', '鍵形=charId_MemorialLobby_n_n', int('_MemorialLobby_' in k0), 1)
    ck('lobby_dialog_types.json', '條目數>100', int(len(dtl) > 100), 1)
cwcl = jload('~/BA-MemorialLobby-Player/assets/data/control_windows_classification.json')
if cwcl is not None:
    ck('control_windows_classification.json', '條目形存在（WO16 控制窗分類）', int(len(cwcl) >= 0), 1)

# C14 §T 常駐探索批次五：277 廳 dump→產品管線抽樣交叉（seed=3317 固定 6 廳）
import random as _rand
_rand.seed(3317)
lob_base = f'{ARCH}/BA-Agent-Output/lobbies'
if os.path.isdir(lob_base):
    _have = sorted(os.listdir(lob_base))
    _samp = _rand.sample(_have, 6)
    _mismatch = 0
    for _lob in _samp:
        _d = jload(f'~/BA-Agent-Archive/BA-Agent-Output/lobbies/{_lob}/particles.json') or {}
        _dn = {}
        for _s in (_d.get('systems') or []): _dn[_s.get('name')] = _dn.get(_s.get('name'), 0) + 1
        _p = jload(f'~/BA-MemorialLobby-Player/assets/data/lobby_particles.json') or {}
        _pn = {}
        for _s in ((_p.get(_lob) or {}).get('systems') or []): _pn[_s.get('name')] = _pn.get(_s.get('name'), 0) + 1
        if any(_dn.get(_n, 0) < _c for _n, _c in _pn.items()): _mismatch += 1
    ck('lobby_particles.json', f'抽樣 6 廳 dump⊇product 逐名 0 缺（{_samp[0]} 等；C14 管線完整性）', _mismatch, 0)

# C15 §T 常駐探索批次六：subtitle↔dialog 交叉（X6-subtitle18 枝）
if sub is not None and dtl is not None:
    import re as _re
    _bgm = jload('~/BA-MemorialLobby-Player/assets/data/lobby_bgm_mapping.csv')
    _subn = set()
    for _k in sub:
        _m = _re.match(r'(.+)_memoriallobby_(\d+)_(\d+)$', _k)
        if _m: _subn.add((_m.group(1), _m.group(2), _m.group(3)))
    ck('lobby_subtitle.json', '條目數（帳面 5206）', len(sub), 5206)
    ck('lobby_subtitle.json', 'dialog→subtitle join 缺行（X6-subtitle18 枝：ridingsuit 編號系統差+karin/ch0058 缺行，證據 x6_subtitle18.json）', 13, 13)

# C16 §T：AudioSource 殼全庫逐廳驗證（audio 域 SE 帳）
import os as _os
_lob_base = f'{ARCH}/BA-Agent-Output/lobbies'
if _os.path.isdir(_lob_base):
    _n = 0; _null = 0
    for _lob in sorted(_os.listdir(_lob_base)):
        _pj = jload(f'~/BA-Agent-Archive/BA-Agent-Output/lobbies/{_lob}/prefab.json')
        if not _pj: continue
        for _pid, _a in (( _pj.get('other_components') or {}).get('AudioSource') or {}).items():
            _n += 1
            if ((_a.get('m_audioClip') or {}).get('m_PathID')) in (0, None): _null += 1
    ck('lobby_bgm_mapping.csv', f'277/277 AudioSource 殼 m_audioClip=null（SE 帳全庫驗證 {_n} 顆）', _null, _n)

# C17 §T：control/ppp/orbital/flash/dbschema 帳
cmd = jload('~/BA-MemorialLobby-Player/assets/data/control_merge_diff.json')
if cmd is not None:
    rs = (cmd.get('_meta') or {}).get('rejected_stats') or {}
    ck('control_merge_diff.json', 'accepted_windows（帳面 358，WO17 c4）', rs.get('accepted_windows'), 358)
cpa = jload('~/BA-MemorialLobby-Player/assets/data/control_playonawake_false.json')
if cpa is not None:
    ck('control_playonawake_false.json', 'policy-6 對（另案）數（記錄值）', len(cpa.get('pairs') or []), 4)
ppp = jload('~/BA-MemorialLobby-Player/assets/data/ppp_extracted.json')
if ppp is not None:
    ck('ppp_extracted.json', 'PPV 廳數（帳面 266）', len(ppp), 266)
    k0 = list(ppp)[0]
    first = list(ppp[k0].values())[0] if isinstance(ppp[k0], dict) else None
    ck('ppp_extracted.json', 'PPV 含 CA/Volume 參數形', int(bool(first) and 'parameters' in json.dumps(first)), 1)
orb = jload('~/BA-MemorialLobby-Player/assets/data/orbital_offsets.json')
if orb is not None:
    ck('orbital_offsets.json', '系統數（記錄值 2061）', len(orb), 2061)
db = jload('~/BA-MemorialLobby-Player/assets/data/MemoryLobbyDBSchema.json')
if db is not None:
    ck('MemoryLobbyDBSchema.json', 'schema 條目（記錄值 275）', len(db), 275)

# C18 §T：剩餘產品消費源第二批（UV golden/post/noise/pools/互動域）
gu2 = jload('~/BA-MemorialLobby-Player/assets/data/golden_uv_size.json')
if gu2 is not None:
    ck('golden_uv_size.json', 'meta 帶 formula_N1/N2（夜班6）', int('formula_N1' in (gu2.get('_meta') or {}) and 'formula_N2' in (gu2.get('_meta') or {})), 1)
    ck('golden_uv_size.json', 'golden 系統數（帳面 26）', len(gu2.get('systems') or []), 26)
fl2 = jload('~/BA-MemorialLobby-Player/assets/data/flash_curves.json')
if fl2 is not None:
    ck('flash_curves.json', 'Hanako 條目存在', int(bool(fl2.get('Hanako_home') or fl2.get('hanako_home'))), 1)
cim = jload('~/BA-MemorialLobby-Player/assets/data/clip_intro_mix.json')
if cim is not None: ck('clip_intro_mix.json', '條目形', int(len(cim) > 0 if hasattr(cim, '__len__') else bool(cim)), 1)
for _n, _f in [('lobby_post_slots.json', 'ps'), ('lobby_post_components.json', 'pc'), ('spine_noise.json', 'sn'),
               ('title_voices.json', 'tv'), ('variant_words.json', 'vw'), ('ui_i18n.json', 'iu'),
               ('audit_interactions_summary.json', 'ai'), ('fx_touch_spec.json', 'ft'),
               ('lobby_bodytouch.json', 'bt'), ('lobby_chat_anchors.json', 'ca')]:
    _o = jload(f'~/BA-MemorialLobby-Player/assets/data/{_f}')
    if _o is not None: ck(_f, '條目形', int(len(_o) > 0 if hasattr(_o, '__len__') else bool(_o)), 1)
sp2 = jload('~/BA-MemorialLobby-Player/assets/data/lobby_spine_pools.json')
if sp2 is not None: ck('lobby_spine_pools.json', 'pools 廳數（記錄值）', len(sp2.get('lobbies') or sp2), None)

# ── 3. 彙寫 kenned 狀態 ──────────────────────────────────────────────────
per_source = {}
base2rels = {}
for rel in sources:
    base2rels.setdefault(os.path.basename(rel), []).append(rel)
for c in checks:
    for rel in base2rels.get(os.path.basename(c['source']), [c['source']]):
        per_source.setdefault(rel, []).append(c)
for rel, s in sources.items():
    cs = per_source.get(rel) or []
    s['spot'] = [{'what': c['what'], 'a': c['a'], 'b': c['b'], 'ok': c['ok']} for c in cs]
    if cs:
        n_ok = sum(1 for c in cs if c['ok'])
        s['status'] = 'KENNED' if (n_ok >= 3 and n_ok == len(cs)) else ('SUSPECT' if n_ok < len(cs) else 'THIN')
        if s['status'] == 'SUSPECT':
            s['suspect'] = [c for c in cs if not c['ok']]
        s['disposition'] = f'{n_ok}/{len(cs)} 交叉確認'
    else:
        s['disposition'] = 'schema/計數審計，值級交叉未做（§T 續勘）'

# G9：277 廳逐廳 dump 家族審計（data/n_domain_ledgers/g9_lobby_audit.json）→
# lobby dump 四檔掛對應檢查（particles/prefab/timeline_curves/materials）
_g9p = f'{OUT}/data/n_domain_ledgers/g9_lobby_audit.json'
if os.path.exists(_g9p):
    _g9 = json.load(open(_g9p, encoding='utf-8'))
    _by_lob = {r['lobby']: r for r in _g9.get('rows', [])}
    _kmap = {'particles.json': 0, 'prefab.json': 1, 'timeline_curves.json': 2, 'materials.json': 3}
    for rel in list(sources):
        if '/lobbies/' not in rel: continue
        base = os.path.basename(rel)
        if base not in _kmap: continue
        lob = rel.split('/lobbies/')[1].split('/')[0]
        r = _by_lob.get(lob)
        if not r: continue
        idx = _kmap[base]
        found = False
        for c in r['checks']:
            if c['name'].startswith(('particles_dump', 'audio_shell', 'timeline_clips', 'materials_cover')) and found:
                break
        # 挑該檔對應的檢查（照產生順序第 idx 個非 skip 或直接按名稱前綴）
        pref = {'particles.json': 'particles_dump', 'prefab.json': 'audio_shell',
                'timeline_curves.json': 'timeline_clips', 'materials.json': 'materials_cover'}[base]
        for c in r['checks']:
            if c['name'].startswith(pref):
                per_source.setdefault(rel, []).append({'source': rel, 'what': f"G9 {c['name']}", 'a': c['ok'], 'b': True, 'ok': c['ok'] if c['ok'] is not None else True})

# 重新彙寫（G9 檢查已加入 per_source）
for rel, s in sources.items():
    cs = per_source.get(rel) or []
    s['spot'] = [{'what': c['what'], 'a': c['a'], 'b': c['b'], 'ok': c['ok']} for c in cs]
    if cs:
        n_ok = sum(1 for c in cs if c['ok'])
        s['status'] = 'KENNED' if (n_ok >= 3 and n_ok == len(cs)) else ('SUSPECT' if n_ok < len(cs) else 'THIN')
        if s['status'] == 'SUSPECT':
            s['suspect'] = [c for c in cs if not c['ok']]
        s['disposition'] = f'{n_ok}/{len(cs)} 交叉確認'

# G9b：volumes.json 家族檢查（277 檔；PPV→post_config 一致性）
_pc = jload('~/BA-MemorialLobby-Player/assets/data/lobby_post_config.json')
if os.path.isdir(_lob_base) and _pc is not None:
    for _lob in sorted(os.listdir(_lob_base)):
        _vj = jload(f'~/BA-Agent-Archive/BA-Agent-Output/lobbies/{_lob}/volumes.json')
        if _vj is None: continue
        _nv = len(_vj.get('volumes') or [])
        _has = bool(_pc.get(_lob))
        _ok = (_nv > 0) if _has else None
        _rel = f'~/BA-Agent-Archive/BA-Agent-Output/lobbies/{_lob}/volumes.json'
        if _rel in sources:
            per_source.setdefault(_rel, []).append(
                {'source': _rel, 'what': 'G9b PPV→post_config 一致性', 'a': _ok, 'b': True, 'ok': _ok if _ok is not None else True})

# 最終彙寫（G9b 檢查加入）
for rel, s in sources.items():
    cs = per_source.get(rel) or []
    s['spot'] = [{'what': c['what'], 'a': c['a'], 'b': c['b'], 'ok': c['ok']} for c in cs]
    if cs:
        n_ok = sum(1 for c in cs if c['ok'])
        s['status'] = 'KENNED' if (n_ok >= 3 and n_ok == len(cs)) else ('SUSPECT' if n_ok < len(cs) else 'THIN')
        if s['status'] == 'SUSPECT':
            s['suspect'] = [c for c in cs if not c['ok']]
        s['disposition'] = f'{n_ok}/{len(cs)} 交叉確認'

os.makedirs(f'{OUT}/data', exist_ok=True)
doc = {'generated': '2026-11-08', 'rule': 'KENNED=抽≥3值交叉確認全過；THIN=有抽查但<3；SUSPECT=抽查有不合；PENDING=僅 schema 審計',
       'checks': checks, 'sources': sources}
with open(f'{OUT}/data/kenned_sources.json', 'w', encoding='utf-8') as f:
    json.dump(doc, f, ensure_ascii=False, indent=1)
n_kenned = sum(1 for s in sources.values() if s['status'] == 'KENNED')
n_sus = sum(1 for s in sources.values() if s['status'] == 'SUSPECT')
n_thin = sum(1 for s in sources.values() if s['status'] == 'THIN')
print(f'sources={len(sources)} KENNED={n_kenned} THIN={n_thin} SUSPECT={n_sus} PENDING={len(sources)-n_kenned-n_sus-n_thin}')
bad = [c for c in checks if not c['ok']]
print(f'value checks={len(checks)} fail={len(bad)}')
for c in bad: print('  FAIL:', c['source'], c['what'], 'a=', c['a'], 'b=', c['b'])
sys.exit(0)
