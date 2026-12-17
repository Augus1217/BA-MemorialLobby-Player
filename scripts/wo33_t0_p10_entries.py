#!/usr/bin/env python3
# WO33 §T0-P10+（NOTE-002 §1 強制枚舉）：設定面板/快速鍵/URL/hash 全入口 intro 期安全性。
# 方法（靜態，純 Python）：頂層函式本體抽樣（brace matching）→ hazard 集＝re-init sink
# （selectLobby/loadLobby/initLobbyExtraMesh/initLobbyParticles/mountWaterLayer/
# initLobbyWater）的傳遞閉包 → 115 個 addEventListener 註冊逐個抽 handler 呼叫 span，
# 標注是否觸及 hazard＋路徑上（entry 及直接 hazard 呼叫者）有無 introBlock guard。
# 近似項（如實記錄）：guard 判定看 handler 本體＋sink 直接呼叫者兩層；inline 多層閉包
# 中的中段函式 guard 不展開（P9 型修復全部落在 handler/直接呼叫者層，近似即可抓）。
# 可重跑：python3 -I scripts/wo33_t0_p10_entries.py
import json, os, re, sys

APP = os.path.expanduser('~/BA-MemorialLobby-Player/renderer/app.js')
OUTP = os.path.expanduser('~/.cache/ba-probe/wo33/wo33_p10_entries.json')
src = open(APP, encoding='utf-8').read()
lines = src.split('\n')

# ---- 1. 頂層函式本體（indent 0，brace matching；字串/註解/regex literal 跳過）----
def skip_string(src, j):
    """j 在引號字元上；回傳跳過整個字串（含 template 的 ${} 內碼）後的位置。"""
    q = src[j]; j += 1
    while j < len(src):
        c = src[j]
        if c == '\\': j += 2; continue
        if c == q: return j + 1
        if q == '`' and c == '$' and j + 1 < len(src) and src[j+1] == '{':
            depth = 1; j += 2
            while j < len(src) and depth > 0:
                c2 = src[j]
                if c2 == '\\': j += 2; continue
                if c2 in '"\'`': j = skip_string(src, j); continue
                if c2 == '{': depth += 1
                elif c2 == '}': depth -= 1
                j += 1
            continue
        j += 1
    return j

def skip_regex(src, j):
    """j 在 '/' 上（已判定為 regex literal 起點）；回傳 regex 結尾後位置。"""
    j += 1; in_cls = False
    while j < len(src):
        c = src[j]
        if c == '\\': j += 2; continue
        if c == '[': in_cls = True
        elif c == ']': in_cls = False
        elif c == '/' and not in_cls:
            j += 1
            while j < len(src) and src[j].isalpha(): j += 1  # flags
            return j
        j += 1
    return j

def body_end(src, i):
    """i 在 '{' 上；回傳配對 '}' 位置。regex literal 起點判斷＝前個非空白 token。"""
    depth = 0; j = i; prev_tok = ''
    while j < len(src):
        c = src[j]
        if c in ' \t\n\r': j += 1; continue
        if c in '"\'`': j = skip_string(src, j); prev_tok = 'str'; continue
        if src.startswith('//', j):
            j = src.find('\n', j)
            continue
        if src.startswith('/*', j):
            j = src.find('*/', j) + 2
            continue
        if c == '/':
            prev2 = prev_tok
            if prev2 in ('', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', ';', 'return', '=>'):
                j = skip_regex(src, j); prev_tok = 'regex'; continue
            prev_tok = '/'; j += 1; continue
        if c == '{': depth += 1; prev_tok = '{'
        elif c == '}':
            depth -= 1
            if depth == 0: return j
            prev_tok = '}'
        elif c == '(' or c == ')': prev_tok = c
        elif c.isalnum() or c in '_$':
            k = j
            while k < len(src) and (src[k].isalnum() or src[k] in '_$'): k += 1
            prev_tok = src[j:k]
            j = k; continue
        else:
            prev_tok = c
        j += 1
    return len(src) - 1

funcs = {}  # name -> (start_line, body_text)
for m in re.finditer(r'^(?:async )?function (\w+)\s*\([^)]*\)\s*\{', src, re.M):
    name = m.group(1)
    i = m.end() - 1  # at '{'
    j = body_end(src, i)
    funcs[name] = (src[:m.start()].count('\n') + 1, src[i:j+1])

SINKS = ['selectLobby', 'loadLobby', 'initLobbyExtraMesh', 'initLobbyParticles',
         'mountWaterLayer', 'initLobbyWater']
# ---- 2. hazard 閉包（誰呼叫 sink）----
callers = {}
for fn, (_, body) in funcs.items():
    calls = set(re.findall(r'\b(\w+)\s*\(', body)) - {fn}
    for s in SINKS:
        if s in calls:
            callers.setdefault(fn, set()).add(s)
# 多層：hazard = 任何（傳遞）會呼叫 sink 的函式
hazard = set(SINKS)
for _ in range(6):
    grew = False
    for fn, (_, body) in funcs.items():
        calls = set(re.findall(r'\b(\w+)\s*\(', body))
        if calls & hazard and fn not in hazard:
            hazard.add(fn); grew = True
    if not grew: break

# ---- 3. 入口註冊逐個抽 handler span ----
results = []
for m in re.finditer(r'addEventListener\(\s*[\'"](\w+)[\'"]\s*,\s*', src):
    ev = m.group(1)
    i = m.end() - 1
    # 從 handler 起點抓到呼叫的右括號（單層括號配對，字串跳過）
    depth = 1; j = i + 1
    while j < len(src) and depth > 0:
        c = src[j]
        if c == '(': depth += 1
        elif c == ')': depth -= 1
        elif c in '"\'`':
            q = c; j += 1
            while j < len(src) and src[j] != q:
                if src[j] == '\\': j += 1
                j += 1
        j += 1
    span = src[i:j]
    body = span  # handler 可能是函式名或箭頭本體
    handler_name = None
    hm = re.match(r'\s*(\w+)\s*[,)]', span)
    if hm and not span.rstrip().endswith('=>'):
        cand = hm.group(1)
        if cand in funcs: handler_name = cand
        body = funcs[cand][1] if cand in funcs else span
    ln = src[:m.start()].count('\n') + 1
    # 取註冊行前後，找元素歸屬（前面最近的一行 var xxx = getElementById / 常數名）
    ctx = '\n'.join(lines[max(0, ln-3):ln])
    el = re.findall(r'(?:const|let|var)\s+(\w+)\s*=\s*document\.getElementById\([\'"]([^\'"]+)[\'"]\)', ctx)
    touched = sorted(set(re.findall(r'\b(\w+)\s*\(', body)) & hazard)
    guard_inline = 'introBlock' in body
    # hazard 直接呼叫者是否有 guard
    guard_path = guard_inline
    for t in touched:
        if t in funcs and 'introBlock' in funcs[t][1]:
            guard_path = True
        for cfn, ss in callers.items():
            if t in ss and 'introBlock' in funcs[cfn][1]:
                guard_path = True
    results.append({'line': ln, 'event': ev, 'element': el[0][1] if el else '?',
                    'handler': handler_name or '(inline)', 'reaches': touched,
                    'guard': 'inline' if guard_inline else ('path' if guard_path else 'NONE'),
                    'reinit': bool(touched)})

params = sorted(set(re.findall(r'(?:[?&])(hdr|vcg2l|darkTint|wallpaper|spineNoise|mode|hdrOnly|pmaBake|plain|lobby|fx|wall|autostart|lang|debug|bar|voice|autoTalk|sub|nofx|skipintro|intro)(?:=|\b)', src)))

doc = {'n_addEventListener': len(re.findall(r'addEventListener\(', src)),
       'n_functions': len(funcs), 'n_hazard_closure': len(hazard),
       'entries_all': results,
       'entries_touching_reinit': [r for r in results if r['reinit']],
       'unguarded': [r for r in results if r['guard'] == 'NONE' and r['reinit']],
       'hazard_closure': sorted(hazard),
       'keydown_lines': [m3.start() for m3 in re.finditer(r"addEventListener\('keydown'", src)],
       'hashchange_listeners': len(re.findall(r"addEventListener\('(hashchange|popstate)'", src)),
       'url_params_top_level': params}
json.dump(doc, open(OUTP, 'w'), ensure_ascii=False, indent=1)
print(f"addEventListener 註冊={doc['n_addEventListener']} 頂層函式={len(funcs)} hazard 閉包={len(hazard)}")
print(f"觸及 re-init 的入口={len(results)}；無 guard={len(doc['unguarded'])}")
for r in results:
    if r['reinit']:
        print(f"  :{r['line']:>5} {r['event']:<12} {r['element']:<22} {r['handler']:<28} → {','.join(r['reaches'])}  guard={r['guard']}")
print(f"hashchange listeners={doc['hashchange_listeners']} keydown={len(doc['keydown_lines'])} URL params={params}")
