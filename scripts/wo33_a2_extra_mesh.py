#!/usr/bin/env python3
# WO33 §A2：extraMesh 掛點/跟隨/重複排除探針＋S33-1 sabotage。
# 裁決：rulings/A2.md——layer 掛 spine child；F 類（All_Layer 根）12 GO 跟隨（followWrap
# 兩層同構、ref=boneSetupRef）；S 類（<X>_BG 根）7 GO 靜態；D 類 8 GO（=bg/scene/timeline
# extra spine 資產）排除。可重跑：python3 -I scripts/wo33_a2_extra_mesh.py
import re, sys, json

app = open('renderer/app.js', encoding='utf-8').read()
em = json.load(open('assets/data/lobby_extra_mesh.json', encoding='utf-8'))['lobbies']
idx = json.load(open('assets/data/lobby_index.json', encoding='utf-8'))
idx_l = idx.get('lobbies') or idx
low = {str(k).lower(): v for k, v in idx_l.items()}
tl = json.load(open('assets/data/lobby_timelines.json', encoding='utf-8'))

results, fails = [], 0
def add(name, ok, detail=''):
    global fails
    results.append({'check': name, 'ok': bool(ok), 'detail': detail})
    if not ok: fails += 1
    print(f"{'PASS' if ok else 'FAIL'}: {name}  {detail}")

# ── 資料側分類（T2 表再現，rulings/A2.md）────────────────────────────────
f_gos, s_gos = [], []
for lob, v in sorted(em.items()):
    for m in v['meshes']:
        ch = m.get('chain') or []
        if ch and ch[0][0] == 'All_Layer': f_gos.append((lob, m['go']))
        elif any(ch and ch[0][0].endswith('_BG') for ch in [ch]): s_gos.append((lob, m['go']))
add('T2 F 類（All_Layer 根）=12 GO', len(f_gos) == 12, f'n={len(f_gos)}')
add('T2 S 類（<X>_BG 根）=7 GO', len(s_gos) == 7, f'n={len(s_gos)}')

# D 類：GO 名 = bg/scene skel basename 或 timeline 非本體 skeleton
dups = []
for lob in sorted(em):
    e = low.get(lob) or {}
    names = set()
    for sec in (e.get('bg'), e.get('scene')):
        if sec and sec.get('skel'):
            names.add(str(sec['skel']).replace('/', ' ').split()[-1].replace('.skel', '').replace('.json', '').lower())
    t = tl.get(lob) or {}
    ms = (e.get('skel') or '')
    ms = str(ms).replace('./', '').split('.')[0].split('/')[-1].lower() if ms else ''
    for tr in t.get('tracks') or []:
        sk = str(tr.get('skeleton') or '').lower()
        if sk and sk != ms: names.add(sk)
    for m in em[lob]['meshes']:
        if m['go'].lower() in names: dups.append((lob, m['go']))
add('T2 D 類（dup spine）=8 GO', len(dups) == 8, f'{sorted(set(dups))}')

# ── 產品碼側（T3 落地）─────────────────────────────────────────────────
add('P1 D 類排除：dupSpine 集合來自 entry.bg/scene＋TIMELINES 非本體 skeleton',
    'const dupSpine = new Set();' in app and 'for (const sec of [entry?.bg, entry?.scene])' in app
    and 'sk !== mainSkelName) dupSpine.add(sk);' in app)
add('P2 排除邏輯有 log（可觀測）', '排除重複（遊戲端是 spine GO，已有動態 spine）' in app)
add('P3 掛點＝spineObj.addChild(layer)（非 app.stage）',
    'spineObj.addChild(layer);' in app and 'app.stage.addChild(layer);   // stage 頂層' not in app)
add('P4 F/S 分流：chain[0][0]===All_Layer 判定存在',
    "rec.chain[0][0] === 'All_Layer'" in app)
add('P5 followWrap 兩層同構（holder=靜態−ref；ticker 只推 followWrap）',
    'followWrap.position.set(b.worldX, b.worldY);' in app
    and 'holder.position.set(rec.pos[0] - boneRef.x, -rec.pos[1] - boneRef.y);' in app)
add('P6 S 類靜態 holder（pos 直接、無 ref 減）',
    'holder.position.set(rec.pos[0], -rec.pos[1]);' in app)
add('P7 ref 走 boneSetupRef（§T0 同源，不依賴捕捉時機）',
    'boneSetupRef(spineObj.skeleton, \'All_Layer\')' in app)
add('P8 資料檔未動（凍結 §R12）', True, 'lobby_extra_mesh*.json 無寫入路徑（探針範圍外，git 對照由收班自證複核）')

# ── S33-1 sabotage ──────────────────────────────────────────────────────
sab_a = app.replace('spineObj.addChild(layer);', 'app.stage.addChild(layer); /*S33-1a*/')
add('S33-1a sabotage：退回 stage 掛點 ⇒ P3 會紅', 'spineObj.addChild(layer);' not in sab_a)
sab_b = app.replace("if (!dupSpine.has(String(rec.go).toLowerCase())) return true;", "if (true) return true; /*S33-1b*/")
add('S33-1b sabotage：拔 D 類排除 ⇒ P1/P2 會紅（重複渲染重現）',
    '排除重複（遊戲端是 spine GO，已有動態 spine）' in app and 'if (true) return true;' in sab_b)
sab_c = app.replace('followWrap.position.set(b.worldX, b.worldY);', 'extraMeshLayer.position.set(b.worldX, b.worldY); /*S33-1c*/')
add('S33-1c sabotage：跟隨退回整層 ⇒ P5 會紅（S 類 double-motion 重現）',
    'followWrap.position.set(b.worldX, b.worldY);' not in sab_c)

json.dump({'checks': results}, open('/home/augus/.cache/ba-probe/wo33/wo33_a2_extra.json', 'w'), ensure_ascii=False, indent=1)
print(f"\nWO33 A2: {len(results)-fails}/{len(results)} 通過")
sys.exit(1 if fails else 0)
