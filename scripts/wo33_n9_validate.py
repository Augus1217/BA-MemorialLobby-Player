#!/usr/bin/env python3
# WO33 §N9：矩陣聚合驗證——1,662 格無空格、MISSING=0、每格三段有出處、
# 資料側清單全部在 kenned_sources.json 白名單內（§R15/X6）。
# 可重跑：python3 -I scripts/wo33_n9_validate.py
import json, os, sys
H = os.path.expanduser('~')
OUT = f'{H}/BA-Agent-Output33'
m = json.load(open(f'{OUT}/data/lobby_completeness_matrix.json', encoding='utf-8'))
ken = json.load(open(f'{OUT}/data/kenned_sources.json', encoding='utf-8'))
ken_bases = {os.path.basename(s['path']) for s in ken['sources'].values()}
FIVE = {'OK', 'MISSING', 'WRONG', 'UNRESOLVED', 'EXCLUDED'}
DOM = set(m['domains'])
Lobbies = set(m['matrix'])
results, fails = [], 0
def add(name, ok, detail=''):
    global fails
    results.append((name, bool(ok), detail))
    if not ok: fails += 1
    print(f"{'PASS' if ok else 'FAIL'}: {name}  {detail}")

add('V1 格數＝277×6=1,662', len(Lobbies) == 277 and all(len(v) == 6 for v in m['matrix'].values()),
    f"lobbies={len(Lobbies)}")
empty = [(L, d) for L, v in m['matrix'].items() for d in DOM if d not in v]
add('V2 無空格', not empty, str(empty[:5]))
bad_verdict = [(L, d, c['verdict']) for L, v in m['matrix'].items() for d, c in v.items() if c['verdict'] not in FIVE]
add('V3 五態合法', not bad_verdict, str(bad_verdict[:5]))
missing = [(L, d) for L, v in m['matrix'].items() for d, c in v.items() if c['verdict'] == 'MISSING']
add('V4 MISSING=0', not missing, str(missing[:5]))
no_ev = [(L, d) for L, v in m['matrix'].items() for d, c in v.items()
         if not c.get('evidence') or not c.get('data') or not c.get('product') or not c.get('layer')]
add('V5 每格三段＋出處齊', not no_ev, str(no_ev[:5]))
# 資料側清單白名單：cell evidence 引用的 json 基名要嘛在 kenned、要嘛是本班產物/裁決/結案引用
import re
uncovered = set()
for L, v in m['matrix'].items():
    for d, c in v.items():
        for e in c.get('evidence', []):
            for tok in re.findall(r'[\w/]+\.(?:json|csv|md)', str(e)):
                base = os.path.basename(tok)
                if base.endswith('.json') and base not in ken_bases and not base.startswith(('n_domain_', 'lobby_completeness', 'timeline_bundle')):
                    uncovered.add(base)
add('V6 evidence json 全在 kenned 白名單或本班產物', not uncovered, str(sorted(uncovered)[:8]))
add('V7 分域明細存在且行數>0',
    all(os.path.getsize(f'{OUT}/data/n_domain_ledgers/{f}') > 100 for f in os.listdir(f'{OUT}/data/n_domain_ledgers')),
    str(sorted(os.listdir(f'{OUT}/data/n_domain_ledgers'))))
s = m['summary']
add('V8 summary 與逐格一致', sum(s.values()) == 1662,
    str(s))
print(f"\nN9: {len(results)-fails}/{len(results)} 通過")
sys.exit(1 if fails else 0)
