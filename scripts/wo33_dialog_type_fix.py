#!/usr/bin/env python3
# WO33 §T dialog 樣式修復探針＋sabotage（R10）。
# 真因：lobby_dialog_types.json 鍵＝<charId>_MemorialLobby…（CharacterDialogExcel），
#       語音 voiceId＝<CharName>_MemorialLobby…（spine 事件名）⇒ dialogTypeFor 永不命中，
#       98 行（94 Think＋4 UITalk）一律退 'Talk'＝氣泡樣式錯。
# 修法：bgm csv 建 角色名→charId 對照；dialogTypeFor 未直擊時轉鍵重試。
# 可重跑：python3 -I scripts/wo33_dialog_type_fix.py && node tests/wo33_dialog_join.mjs
import re, json, sys

app = open('renderer/app.js', encoding='utf-8').read()
results, fails = [], 0
def add(name, ok, detail=''):
    global fails
    results.append({'check': name, 'ok': bool(ok), 'detail': detail})
    if not ok: fails += 1
    print(f"{'PASS' if ok else 'FAIL'}: {name}  {detail}")

add('P1 CHAR_ID_BY_NAME 宣告＋csv 填充',
    'const CHAR_ID_BY_NAME = new Map();' in app
    and 'CHAR_ID_BY_NAME.set(cols[1].trim().toLowerCase(), cols[2].trim());' in app)
add('P2 dialogTypeFor 未直擊時走 名稱→id 轉鍵重試',
    'const m = /^(.+?)_MemorialLobby_/i.exec(voiceId);' in app
    and 'const k2 = id + voiceId.slice(m[1].length);' in app)
add('P3 直擊優先（原名命中的行為不變）',
    'let v = DIALOG_TYPES[voiceId] ?? DIALOG_TYPES[voiceId.toLowerCase()];' in app)
add('P4 最終 fallback 仍 \'Talk\'（缺表/缺鍵行為不變）',
    "return v ?? 'Talk';" in app)

json.dump({'checks': results}, open('/home/augus/.cache/ba-probe/wo33/wo33_dialog_fix.json', 'w'), ensure_ascii=False, indent=1)
print(f"\nstatic: {len(results)-fails}/{len(results)}")
sys.exit(1 if fails else 0)
