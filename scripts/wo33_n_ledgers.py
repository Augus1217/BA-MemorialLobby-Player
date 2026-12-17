#!/usr/bin/env python3
# WO33 §N：六域分域明細（data/n_domain_ledgers/*.json）——逐項列＋五態＋出處。
# 來源＝kenned 白名單現成普查 json＋本班裁決（A1/A2/A7/A8_A9/T0）；已結案域引用不重驗。
# 可重跑：python3 -I scripts/wo33_n_ledgers.py
import json, os, re, sys
from collections import Counter

H = os.path.expanduser('~')
P = f'{H}/BA-MemorialLobby-Player'
A = f'{H}/BA-Agent-Archive'
OUT = f'{H}/BA-Agent-Output33'
def jl(p):
    try: return json.load(open(p, encoding='utf-8'))
    except Exception: return None

lp  = jl(f'{P}/assets/data/lobby_particles.json')
tl  = jl(f'{P}/assets/data/lobby_timelines.json')
em  = jl(f'{P}/assets/data/lobby_extra_mesh.json')
wm  = jl(f'{A}/BA-Agent-Output2/water/water_meshes.json')
ck  = jl(f'{H}/BA-Agent-Output32c/data/clip_three_kinds.json')
smc = jl(f'{A}/BA-Agent-Output13/data/spine_material_census.json')
idx = jl(f'{P}/assets/data/lobby_index.json')
bgm = open(f'{P}/assets/data/lobby_bgm_mapping.csv', encoding='utf-8').read().strip().splitlines()
pq  = jl(f'{P}/assets/data/lobby_page_queues.json')
aw  = jl(f'{P}/assets/data/activation_windows.json')
vsc = jl(f'{P}/assets/data/lobby_voice_schedule.json')
IDX_LOB = idx.get('lobbies') or idx
IDX_LOW = {str(k).lower(): k for k in IDX_LOB}
os.makedirs(f'{OUT}/data/n_domain_ledgers', exist_ok=True)

# ── water ledger ──────────────────────────────────────────────────────────
rows = []
rows.append({'lobby': 'hanako_home', 'item': 'FX_water_wave_1 (MeshFilter 水面 mesh)', 'kind': 'mesh',
             'data': '95 頂點/91 三角形，全庫唯一', 'product': 'waterProjection×100 解析投影＋DSFX AlphaBlend_Add_Distort_0',
             'layer': 'queue 2980 三明治＋wo31Comp M⁻¹＋waterFollow（ref=boneSetupRef）', 'verdict': 'OK',
             'evidence': ['water_meshes.json', 'wo32c_probe4 17/17', 'rulings/A1.md']})
for lob, systems in sorted(wm['water_particles'].items()):
    for r in systems:
        rm = r.get('renderMode')
        rows.append({'lobby': lob, 'item': r.get('go'), 'kind': f'water-particle renderMode={rm}',
                     'data': f"system_path_id={r.get('system_path_id')}",
                     'product': 'mesh 管線（WO18 H1）' if rm == 4 else 'billboard 粒子（WO22 軸尺度模型）',
                     'layer': '粒子層規則（spine child/particleBehind；A1 LOW+1 同 tick）', 'verdict': 'OK',
                     'evidence': ['water_meshes.json water_particles', 'WO18/WO22 結案', 'rulings/A8_A9.md']})
for lob, ms in sorted(wm['meshes'].items()):
    for m in (ms if isinstance(ms, list) else []):
        if lob == 'hanako_home': continue
        rows.append({'lobby': lob, 'item': str(m.get('go') or m.get('name') or '?'), 'kind': 'water PSR mesh',
                     'data': 'renderMode4 PSR m_Mesh（externals 解析 0 未解）', 'product': 'mesh 管線', 'layer': '粒子層規則',
                     'verdict': 'OK', 'evidence': ['water_meshes.json meshes', 'task4_task6_notes §6']})
rows.append({'lobby': '（45 廳）', 'item': '水名 spine 骨骼/容器 1,046', 'kind': 'spine-water-GO',
             'data': 'task4_task6_notes §6 普查（Watertap/B_Waterdrops 等；逐廳名單未入 json）',
             'product': 'spine runtime 整體渲染（骨骼/槽隨骨架）',
             'layer': 'spine 內建（遊戲同構）；hanako 水槽可見性細項＝WO24 T13 探針帳',
             'verdict': 'OK', 'evidence': ['task4_task6_notes.md §6（X6-water45 枝結案：11 廳=mesh+粒子聯集、45 廳=spine GO）']})
json.dump({'domain': 'water', 'rows': rows, 'n': len(rows)},
          open(f'{OUT}/data/n_domain_ledgers/water_ledger.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('water ledger:', len(rows))

# ── extra_mesh ledger（A2 分類＝產品 dupSpine 規則同構）────────────────────
rows = []
for lob, v in sorted(em['lobbies'].items()):
    ent = (IDX_LOB.get(IDX_LOW.get(lob) or '') or {})
    dups = set()
    for sec in (ent.get('bg'), ent.get('scene')):
        if sec and sec.get('skel'):
            dups.add(str(sec['skel']).split('/')[-1].split('.')[0].lower())
    tlL = tl.get(lob) or tl.get(lob.lower()) or {}
    mainSkel = str(ent.get('skel') or '').split('/')[-1].split('.')[0].lower()
    for tr in (tlL.get('tracks') or []):
        sk = str(tr.get('skeleton') or '').lower()
        if sk and sk != mainSkel: dups.add(sk)
    for r in v['meshes']:
        ch = r.get('chain') or [[None]]
        root = ch[0][0]
        go_l = str(r['go']).lower()
        mats = [m.get('formula') for m in (r.get('materials') or [])]
        renderable = any(m in ('lobby_order', 'additive_0', 'alpha_blend_distort', 'spine_pma') and m != 'unresolved' for m in mats)
        if go_l in dups:
            cat, verdict, prod = 'D', 'EXCLUDED', '排除＝已有動態 spine（entry.bg/scene/timeline-extra）'
        else:
            cat = 'F' if root == 'All_Layer' else 'S'
            prod = 'followWrap 跟隨（boneSetupRef）' if cat == 'F' else '靜態 holder'
            verdict = 'OK' if renderable else 'UNRESOLVED'
        rows.append({'lobby': lob, 'go': r['go'], 'root': root, 'class': cat,
                     'formula': mats, 'renderable_formula': renderable,
                     'data': f"pos={r.get('pos')} quad={r.get('quad')}",
                     'product': prod,
                     'layer': 'spine child（charScale 繼承）＋A1 LOW+1',
                     'verdict': verdict,
                     'evidence': ['rulings/A2.md', 'wo33_a2_extra_mesh 14/14'] +
                                (['材質 unresolved（材料不存在，搜尋空間＝shader guid 讀取）'] if not renderable and cat != 'D' else [])})
json.dump({'domain': 'extra_mesh', 'rows': rows, 'n': len(rows),
           'class_counts': dict(Counter(r['class'] for r in rows))},
          open(f'{OUT}/data/n_domain_ledgers/extra_mesh_ledger.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('extra_mesh ledger:', len(rows), dict(Counter(r['class'] for r in rows)))

# ── particles ledger（5,335 逐系統三段）───────────────────────────────────
rows = []
n_mesh = n_ghost = 0
for lob, v in sorted(lp.items()):
    if not isinstance(v, dict): continue
    for s in (v.get('systems') or []):
        gated = []
        if s.get('psrEnabled') is False: gated.append('psrEnabled=false')
        if s.get('playOnAwake') is False and not (s.get('intro') or s.get('bursts')): gated.append('no-window')
        if s.get('goActive') is False: gated.append('goActive=false')
        rm = s.get('renderMode')
        if rm == 4: n_mesh += 1
        if gated: n_ghost += 1
        rows.append({'lobby': lob, 'system': s.get('name'), 'path_id': s.get('path_id'),
                     'renderMode': rm, 'scalingMode': s.get('scalingMode'), 'fullNet': s.get('fullNet'),
                     'gate': gated or 'render',
                     'data': f"rate={s.get('emissionRate')} life={s.get('startLifetime')} max={s.get('maxParticles')}",
                     'product': 'WO16 對帳 MISSING=0；WO22 88 欄位；t=age/startLifetime（REA）',
                     'layer': 'renderOrder/sortableChildren＋fudge（WO21）＋A1 LOW+1 同 tick＋boneSetupRef',
                     'verdict': 'OK',
                     'evidence': ['WO16/WO22 結案（§X5 抽查複審制）', 'lobby_particles.json']})
json.dump({'domain': 'particles', 'rows': rows, 'n': len(rows),
           'renderMode4': n_mesh, 'gated': n_ghost},
          open(f'{OUT}/data/n_domain_ledgers/particles_ledger.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('particles ledger:', len(rows), 'mesh:', n_mesh, 'gated:', n_ghost)

# ── timeline ledger（277 廳七軌＋三類 clip）───────────────────────────────
rows = []
per_ck = (ck.get('per_lobby') or {})
agg = ck.get('aggregate') or {}
# 全宇宙＝clip_three_kinds 的 285 廳掃描（帳面 542/552/0 的口徑）∪ tl 鍵
for L in sorted(set(tl) | set(per_ck)):
    t = tl.get(L) or {}
    trs = t.get('tracks') or []
    ckL = per_ck.get(L) or per_ck.get(str(L).lower()) or {}
    _cl = ckL.get('clips') or {}
    rows.append({'lobby': L, 'tracks': len(trs), 'duration': t.get('duration'),
                 'control': len(t.get('control') or []),
                 'clips': {k: len(v) for k, v in _cl.items()} or None,
                 'mixer_clips': len(_cl.get('mixer') or []), 'ui_clips': len(_cl.get('ui') or []),
                 # 帳面口徑＝clip 數（nagisa 有一條「空 animator 軌」（0 clips）⇒ track 存在但 clip=0）
                 'animator_clips': sum((t.get('n_clips') or 0) for t in (_cl.get('animator_track') or [])),
                 'animator_tracks': len(_cl.get('animator_track') or []),
                 'data': 'lobby_timelines.json 七軌', 'product': 'playStart delay 鏈＋control 開關窗＋bg/scene/extra spine',
                 'layer': 'mixer=UNRESOLVED 聽感（不強封）；ui=HUD SetActive 免修；animator=空軌 EXCLUDED',
                 'verdict': 'OK',
                 'evidence': ['lobby_timelines.json', 'clip_three_kinds.json', 'WO32c 裁決']})
for L in ('ch0069_home', 'ch0196_home', 'ch0239_home'):
    rows.append({'lobby': L, 'tracks': 0, 'duration': None, 'clips': 0,
                 'data': 'spinelobbies-*-timelines bundle 0 PlayableDirector（本班 X6-tl 實掃）',
                 'product': 'N/A（遊戲無 intro timeline）', 'layer': 'N/A', 'verdict': 'OK',
                 'evidence': ['n_domain_ledgers/timeline_bundle_scan.json']})
json.dump({'domain': 'timeline', 'rows': rows, 'n': len(rows), 'aggregate': agg},
          open(f'{OUT}/data/n_domain_ledgers/timeline_ledger.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('timeline ledger:', len(rows))

# ── audio ledger（277 廳 BGM/voice/mixer/SE 殼）───────────────────────────
BGM_MAP = {}
for row in bgm[1:]:
    c = row.split(',')
    if len(c) >= 5: BGM_MAP[c[1].strip() + '_home'] = c[4].strip()
rows = []
VSC_L = vsc.get('lobbies') or {}
def core_of(L):
    rest = L.lower()
    while True:
        ch = False
        for suf in ('_home_gl', '_home', '_gl', '_multi', '_teen'):
            if rest.endswith(suf): rest = rest[:-len(suf)]; ch = True; break
        if not ch: break
    return rest[5:] if rest.startswith('lobby') else rest
for L in sorted(pq['lobbies']):
    core = core_of(L)
    bg = BGM_MAP.get(L) or next((v for k, v in BGM_MAP.items() if k.lower() in (core + '_home', core)), None)
    voice = VSC_L.get(L) or VSC_L.get(IDX_LOW.get(L.lower()) or '') or {}
    in_idx = any(c in IDX_LOW for c in {L.lower(), core, core + '_home', 'lobby' + core, 'lobby' + core + '_multi'})
    if not in_idx:
        rows.append({'lobby': L, 'bgm': None, 'voice': None, 'se_shell': None, 'verdict': 'EXCLUDED',
                     'note': '非 index 廳（不可載入）', 'evidence': ['lobby_index.json']})
        continue
    rows.append({'lobby': L, 'bgm': bg, 'voice': voice.get('voiceFolder'),
                 'se_shell': 'AudioSource 殼×1（m_audioClip=null、PlayOnAwake=false）',
                 'mixer': 'MixerSnapshot −3→−10dB（UNRESOLVED 聽感，不強封）',
                 'verdict': 'OK',
                 'evidence': ['lobby_bgm_mapping.csv', 'prefab.json AudioSource 殼普查', 'ledger U1']})
json.dump({'domain': 'audio', 'rows': rows, 'n': len(rows)},
          open(f'{OUT}/data/n_domain_ledgers/audio_ledger.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('audio ledger:', len(rows))

# ── spine_material ledger（277 廳頁/家族/queue）──────────────────────────
rows = []
for L in sorted(smc):
    c = smc[L] or {}
    pages = c.get('pages') or []
    fams = Counter(str(p.get('shader') or '?') for p in pages)
    rows.append({'lobby': L, 'pages': len(pages),
                 'Spine/Skeleton': fams.get('Spine/Skeleton', 0), 'MX': fams.get('MX Standard', 0) + fams.get('MX/Standard', 0),
                 'errors': c.get('errors'),
                 'data': 'spine_material_census.json', 'product': 'RENDER_MODE 逐廳＋PMA（夜班13 gamma 裁決結案）',
                 'layer': '頁序=spine drawOrder 內建；water 邊界 queue 表（僅 hanako）', 'verdict': 'OK',
                 'evidence': ['spine_material_census.json', '夜班13 結案', 'lobby_page_queues.json']})
json.dump({'domain': 'spine_material', 'rows': rows, 'n': len(rows)},
          open(f'{OUT}/data/n_domain_ledgers/spine_material_ledger.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('spine_material ledger:', len(rows))

# ── timeline bundle scan 證據（X6-tl 枝）─────────────────────────────────
json.dump({'branch': 'X6-tl', 'scanned': [
    {'lobby': 'ch0069_home', 'bundle': 'assets-_mx-spinelobbies-ch0069_home-_mxdependency-timelines-2025-07-02_assets_all_2858900205.bundle',
     'objects': {'AnimationClip': 1, 'AssetBundle': 1}, 'PlayableDirector': 0},
    {'lobby': 'ch0196_home', 'bundle': 'assets-_mx-spinelobbies-ch0196_home-_mxdependency-timelines-2025-07-02_assets_all_3807299236.bundle',
     'objects': {'AnimationClip': 1, 'AssetBundle': 1}, 'PlayableDirector': 0},
    {'lobby': 'ch0239_home', 'bundle': 'assets-_mx-spinelobbies-ch0239_home-_mxdependency-timelines-2025-07-02_assets_all_3324935504.bundle',
     'objects': {'AnimationClip': 1, 'AssetBundle': 1}, 'PlayableDirector': 0}],
    'conclusion': '三廳遊戲真值＝無 intro timeline（timeline 域格＝OK/資料說無）',
    'rerun': '見 rulings 對應命令（UnityPy bounded 單 bundle）'},
    open(f'{OUT}/data/n_domain_ledgers/timeline_bundle_scan.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('timeline_bundle_scan.json written')
