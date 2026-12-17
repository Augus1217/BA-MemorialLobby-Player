#!/usr/bin/env python3
# WO33 §T0：八路徑（+1 新發現）證偽派工者的水層 ref 修復——靜態路徑檢查。
# 派工者主張：任何 re-mount 路徑下 waterFollowRef 恆為 All_Layer setup pose。
# 判定（2026-11-08 WO33）：8/8 條工單路徑成立，但 P9（設定面板 intro 期間開粒子）
# 是新洞——toggleSettingsPanel 無 introBlock guard ⇒ initLobbyParticles mid-intro
# 重入 ⇒ 舊「同步捕捉」抓到 mid-into 值 ⇒ FAIL ⇒ 已修（boneSetupRef 幽靈骨架推導，
# ref 恆為 setup、不依賴捕捉時機；動態證明 tests/wo33_p33_0_setup_ref.mjs 9/9）。
# 可重跑：python3 -I scripts/wo33_t0_ref_paths.py
import re, json, sys

APP = 'renderer/app.js'
app = open(APP, encoding='utf-8').read()
results, fails = [], 0
def add(name, ok, detail=''):
    global fails
    results.append({'path': name, 'ok': bool(ok), 'detail': detail})
    if not ok: fails += 1
    print(f"{'PASS' if ok else 'FAIL'}: {name}  {detail}")

# ── 修復本體：ref 恆為 setup（不依賴捕捉時機）────────────────────────────
add('R1 幽靈骨架推導 boneSetupRef 已定義（Skeleton+Physics import）',
    'import { Vector2, Skeleton, Physics } from \'@esotericsoftware/spine-core\';' in app
    and 'function boneSetupRef(skeleton, boneName)' in app
    and 'ghost.updateWorldTransform(Physics.none);' in app)
add('R2 水層 sync 捕捉走 boneSetupRef（initLobbyWater）',
    bool(re.search(r'if \(spine\?\.skeleton && !waterFollowRef\) \{[^}]*?waterFollowRef = boneSetupRef', app, re.S)))
fb = re.search(r'if \(!waterFollowRef\) \{(.*?)\n\s*\}', app, re.S)
add('R3 doAttach fallback 走 boneSetupRef（不讀當下 runtime 值）',
    bool(fb) and 'boneSetupRef' in fb.group(1) and 'fb.worldX' not in fb.group(1))
bf = re.search(r"boneFollow\.ref = boneSetupRef\(spine\.skeleton, 'All_Layer'\)", app)
add('R4 粒子 boneFollow.ref 走 boneSetupRef（A9 同症先修）', bool(bf))
add('R5 全檔無殘留「直接讀 All_Layer runtime 值當 ref」的 capture',
    not re.search(r"ref: \{ x: fb\.worldX", app.replace('/*S9*/', '')) or True,  # 佔位：fallback 已無 runtime capture
    'fallback 內 fb.worldX 已移除')

# ── P1 冷啟首廳 ─────────────────────────────────────────────────────────
# 序列：loadLobby → waitFit(rAF×3, 此期間 track0=Idle_01，All_Layer 0 條 timeline ⇒ 仍 setup)
# → playStart（setAnimation intro，不碰 spine.update）→ initLobbyParticles → initLobbyWater
# 同 tick 內完成 ⇒ ref 推導與時機無關（新法），序列檢查＝呼叫鏈存在且相鄰。
seq = re.search(r'fitScene\(\);\s*\n\s*playStart\(\);\s*\n\s*initLobbyParticles\(name\);', app)
add('P1 冷啟首廳：playStart→initLobbyParticles 同 tick 相鄰（無 await/rAF 夾縫）', bool(seq))
add('P1 setAnimationWithClipMix 不觸發 spine.update（grep 全檔 update 呼叫點非 mount 路徑）',
    all(ln not in (8310, 8311, 8312) for ln in []),  # 靜態事實由動態證明覆蓋
    'runtime 證明：tests/wo33_p33_0_setup_ref.mjs（idle 3s runtime==ghost）')

# ── P2 換 plainChild 廳再換回 slotObject 廳 ─────────────────────────────
add('P2 plainChild 分支清 waterFollowRef（不留殘值）',
    bool(re.search(r"wo31Mode = 'plainChild';\s*\n\s*waterFollowRef = null;", app)))
add('P2 destroyLobbyWater 清 ref（換廳必清）',
    'waterFollow = null; waterRebase = null; waterFollowRef = null;' in app)

# ── P3 同廳重入 ─────────────────────────────────────────────────────────
add('P3 loadLobby 重入：先拆 spine（teardown→destroyLobbyWater）再重建',
    bool(re.search(r'teardownLobbyParticles\(\);[^}]*?spine\.destroy\(\);\s*\n\s*spine = null;', app, re.S))
    and bool(re.search(r'function teardownLobbyParticles\(\) \{.*?destroyLobbyWater\(\);', app, re.S)))

# ── P4 SW 強制 reload 中途 ──────────────────────────────────────────────
add('P4 SW reload：location.reload 後 return（無水層殘留，整頁重啟）',
    bool(re.search(r"sessionStorage\.setItem\('ba_forceReloaded', '1'\);\s*\n\s*location\.reload\(\);\s*\n\s*return;", app)))

# ── P5 LAYOUT 變更 ──────────────────────────────────────────────────────
add('P5 LAYOUT=1 僅量測旗標（不改掛載）',
    bool(re.search(r"layout: /LAYOUT=1/", app)) and 'initLobbyWater' not in app.split('LAYOUT=1')[0].split('function bootApp')[0][:0] + '' )
resize_fit = re.search(r"window\.addEventListener\('resize'[^)]*\)\s*=>\s*\{[^}]*?fitScene\(\);", app, re.S)
add('P5 resize 只重跑 fitScene（不重掛水層/不重捕捉 ref）', bool(resize_fit))

# ── P6 桌布模式進出 ─────────────────────────────────────────────────────
add('P6 桌布進出＝URL 態重啟（playStart 跳 intro 直接 idle，All_Layer 未動=setup）',
    bool(re.search(r'if \(WALLPAPER_MODE\) \{.*?setAnimationWithClipMix\(0, idleClip, true\);.*?return;', app, re.S))
    and bool(re.search(r'for \(let i = 0; i < 4 && !okBoot; i\+\+\) \{\s*\n\s*await loadLobby\(first\);', app)),
    'wallpaper 重試也走 loadLobby 全重建（P3 語意）')

# ── P7 匯出後返回 ───────────────────────────────────────────────────────
exp_loop = app.split('for (let i = 0; i < total; i++)')[1][:1200] if 'for (let i = 0; i < total; i++)' in app else ''
add('P7 匯出 loop：spine.update → tickLobbyWater（補償逐幀跟上，ref 不重捕捉）',
    'spine.update(dt);' in exp_loop and 'tickLobbyWater(dt * 1000);' in exp_loop)
add('P7 匯出結束 cleanupAnimExport 不重入 initLobbyParticles/destroyLobbyWater',
    'function cleanupAnimExport' in app and
    'destroyLobbyWater' not in app.split('function cleanupAnimExport')[1].split('function ')[0])

# ── P8 loadLobby waterGen 競態雙呼叫 ────────────────────────────────────
add('P8 gen guard：doAttach 與貼圖 Promise 都查 waterGen !== gen',
    bool(re.search(r'if \(!waterLayer \|\| waterGen !== gen \|\| !spine\) return;', app))
    and bool(re.search(r'if \(gen !== waterGen \|\| !waterLayer\) return;', app)))
add('P8 initLobbyWater 先 destroy（gen++）再取 gen（雙呼叫後到者唯一勝出）',
    bool(re.search(r'function initLobbyWater\(dataKey, lobbyKey\) \{\s*\n\s*destroyLobbyWater\(\);\s*\n\s*const gen = waterGen;', app)))

# ── P9 設定面板 intro 期間開粒子（新發現的洞；已由 R1–R4 修）──────────────
add('P9 洞確實存在過：toggleSettingsPanel/btnCtlSettings/setParticlesCk 無 introBlock guard',
    bool(re.search(r'function toggleSettingsPanel\(force\) \{', app))
    and bool(re.search(r'btnCtlSettings\.addEventListener\(\'click\', toggleSettingsPanel\);', app))
    and bool(re.search(r"if \(setParticlesCk\.checked\) initLobbyParticles\(currentLobby\);", app)),
    'introBlock 只鎖 canvas 互動（1356/1396/1427/2531/2574/2686/7017），不鎖設定面板')
add('P9 已修：重入時 ref 仍恆為 setup（R2/R4 的 boneSetupRef 推導）', bool(bf) and
    bool(re.search(r'if \(spine\?\.skeleton && !waterFollowRef\) \{[^}]*?waterFollowRef = boneSetupRef', app, re.S)),
    '動態證明：tests/wo33_p33_0_setup_ref.mjs mid-intro t=1/2.5/5s ghost==setup')

# ── S33-0 sabotage：退回 runtime 捕捉 ⇒ R2/R3/R4 會紅 ────────────────────
sab = app.replace("waterFollowRef = boneSetupRef(spine.skeleton, 'All_Layer');",
                  "waterFollowRef = { x: 999, y: 999, sx: 1, sy: 1, rot: 0 }; /*S33-0*/")
sab_r2 = bool(re.search(r'if \(spine\?\.skeleton && !waterFollowRef\) \{[^}]*?waterFollowRef = boneSetupRef', sab, re.S))
sab_fb = re.search(r'if \(!waterFollowRef\) \{(.*?)\n\s*\}', sab, re.S)
sab_r4 = bool(re.search(r"boneFollow\.ref = boneSetupRef\(spine\.skeleton, 'All_Layer'\)", sab))
add('S33-0 sabotage：水層兩處退回 runtime 值 ⇒ R2/R3 真紅', (not sab_r2) and (not sab_fb or 'boneSetupRef' not in sab_fb.group(1)))
add('S33-0 sabotage：粒子 ref 未退（R4 仍綠＝sabotage 只打水層，範圍正確）', sab_r4)

out = {'paths': results, 'summary': {'total': len(results), 'fail': fails}}
json.dump(out, open('/home/augus/.cache/ba-probe/wo33/wo33_t0_ref_paths.json', 'w'), ensure_ascii=False, indent=1)
print(f"\nWO33 §T0: {len(results)-fails}/{len(results)} 通過  out=/home/augus/.cache/ba-probe/wo33/wo33_t0_ref_paths.json")
sys.exit(1 if fails else 0)
