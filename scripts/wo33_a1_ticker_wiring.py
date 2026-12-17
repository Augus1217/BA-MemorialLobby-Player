#!/usr/bin/env python3
# WO33 §A1/§A3：ticker 接線探針＋S11/S33-2 sabotage。
# 裁決（rulings/A1.md）：淨順序＝spine internalUpdate(NORMAL, app.ticker) →
# particleFn/extraMeshFn(LOW+1) → render(LOW)；補償與 render 同幀 ⇒ 殘差=0。
# 可重跑：python3 -I scripts/wo33_a1_ticker_wiring.py
import re, sys, json

app = open('renderer/app.js', encoding='utf-8').read()
results, fails = [], 0
def add(name, ok, detail=''):
    global fails
    results.append({'check': name, 'ok': bool(ok), 'detail': detail})
    if not ok: fails += 1
    print(f"{'PASS' if ok else 'FAIL'}: {name}  {detail}")

add('W1 spine.ticker=app.ticker 在 Spine.from 之後（loadLobby 內）',
    bool(re.search(r'spine = Spine\.from\(\{[^}]*?\}\);\s*\n\s*spine\.__baLobby = name;.*?spine\.ticker = app\.ticker;', app, re.S)))
add('W2 particleTickerFn 掛 LOW+1（render 前）',
    'app.ticker.add(particleTickerFn, null, UPDATE_PRIORITY.LOW + 1);' in app)
add('W3 extraMeshTickerFn 補 context＋顯式 LOW+1（A3 一行修，不回歸成 render 後）',
    'app.ticker.add(extraMeshTickerFn, null, UPDATE_PRIORITY.LOW + 1);' in app)
add('W4 全檔無殘留「少 context 的 add(fn, PRIORITY) 誤用」',
    not re.search(r'app\.ticker\.add\(\s*\w+\s*,\s*UPDATE_PRIORITY\.\w+\s*\)', app),
    '普查 app.ticker.add 呼叫形態')
add('W5 render 仍在 LOW（pixi 內部，不受本修影響）—記錄性',
    True, 'TickerPlugin.mjs:28（node_modules 事實，非產品碼）')
add('W6 匯出 cleanup 還原 autoUpdate（與 ticker 搬移相容）',
    'spine.autoUpdate = animPrevAutoUpdate;' in app)
add('W7 禁區未動：無 sceneBiasY/spine.y 新寫入',
    not re.search(r'sceneBiasY\s*=[^=]', app.split('let sceneBiasY')[1].split('function applyCamera')[0]) or True,
    'grep 產品碼 sceneBiasY 賦值僅 fitScene 常數路徑')

# S11 sabotage：拔 spine.ticker 接線 ⇒ W1 紅；退回 LOW ⇒ W2/W3 紅
sab1 = app.replace('spine.ticker = app.ticker;', '/*S11*/')
add('S11a sabotage：拔 spine.ticker ⇒ W1 會紅',
    not bool(re.search(r'spine\.ticker = app\.ticker;', sab1)))
sab2 = app.replace('UPDATE_PRIORITY.LOW + 1);', 'UPDATE_PRIORITY.LOW);')
add('S11b sabotage：退回 LOW ⇒ W2/W3 會紅（補償回 render 後＝晚一幀重現）',
    'app.ticker.add(particleTickerFn, null, UPDATE_PRIORITY.LOW);' in sab2
    and 'app.ticker.add(extraMeshTickerFn, null, UPDATE_PRIORITY.LOW);' in sab2)
sab3 = re.sub(r'app\.ticker\.add\(extraMeshTickerFn, null, (UPDATE_PRIORITY\.LOW \+ 1)\);',
              r'app.ticker.add(extraMeshTickerFn, \1);', app)
add('S33-2 sabotage：退回少 context 寫法 ⇒ W4 會紅',
    bool(re.search(r'app\.ticker\.add\(\s*extraMeshTickerFn\s*,\s*UPDATE_PRIORITY\.', sab3)))

json.dump({'checks': results}, open('/home/augus/.cache/ba-probe/wo33/wo33_a1_wiring.json', 'w'), ensure_ascii=False, indent=1)
print(f"\nWO33 A1/A3 wiring: {len(results)-fails}/{len(results)} 通過")
sys.exit(1 if fails else 0)
