// blur_default_test.mjs — 背景模糊「默認開」接線回歸探針（純 node，不開 Electron／瀏覽器）。
//
// 依據（接線 ask 硬規則 1）：BD_BLUR_ON 預設 true，URL 加 bdBlur=0 可關。
//   - 7 廳的 UIPanel alpha（0.35/0.30/0.40）＋ BlurCS 4 級 pyramid 是 native 證實的
//     遊戲行為（spineblur_verdict.json verdict=PROVEN）——「遊戲有、我們不能沒有」的判定。
//   - 等效 σ 未量測：模組如實標 effectiveSigma:'unmeasured'；目視不對用 bdBlur=0 關閉。
// 本探針驗（3 組）：
//   1. 從 app.js 抽出真的 `const BD_BLUR_ON = …`（exec，不重寫邏輯）：
//      不帶 query ⇒ true；帶 bdBlur=0 ⇒ false（含 hash／前後參數混排／bdBlur=10 不誤傷）。
//      並斷言不再殘留舊 bdBlur=1 opt-in 閘（回歸守衛）。
//   2. 7 廳的 config alpha == 資料：backdrop-blur.js 的 BACKDROP_BLUR_HALLS /
//      backdropBlurConfigFor().panelAlpha 對 assets/data/lobby_ui_kit_v4.json
//      的 panels[go=SpineBlurPanel].alpha（repo 內資料權威）逐廳比對；
//      另對 spineblur_verdict.json 的 uipanel_alpha（native 證據原檔）比對。
//   3. app.js 真的呼叫 createBackdropBlur(（createBackdropBlur(app, bg, …) 形式，
//      不是只賦值給 window），且呼叫點在 bg 建立（loadScene）之後的重建路徑。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert';
import {
  BACKDROP_BLUR_HALLS, backdropBlurConfigFor,
} from '../renderer/backdrop-blur.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const appSrc = fs.readFileSync(path.join(root, 'renderer', 'app.js'), 'utf8');
const kitPath = path.join(root, 'assets', 'data', 'lobby_ui_kit_v4.json');
const verdictPath = '/home/augus/BA-Agent-Output39/data/prep/spineblur_verdict.json';

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const near = (a, b, eps = 1e-9) => Math.abs(Number(a) - b) <= eps;

// ---------------------------------------------------------------------------
// 1. BD_BLUR_ON：默認開、bdBlur=0 逃生閘（從 app.js 抽真碼 exec）
// ---------------------------------------------------------------------------
{
  // 抽出宣告行（單行 const），exec 原始碼——不重寫邏輯。
  const m = /const BD_BLUR_ON = .+/g;
  const lines = [...appSrc.matchAll(m)];
  ok(lines.length === 1, `app.js 應恰有一行 const BD_BLUR_ON，實際 ${lines.length}`);
  const decl = lines[0][0];
  // 默認開的形式：對 bdBlur=0 的否定（與 TA_LIVE「ta=0 退回」同構的逃生閘）。逐字比對。
  const expectedDecl =
    "const BD_BLUR_ON = !/(?:[&?#])bdBlur=0(?:&|$|#)/.test((location.search || '') + (location.hash || ''));";
  ok(decl === expectedDecl,
    `BD_BLUR_ON 應為「!/(?:[&?#])bdBlur=0…/」的默認開寫法，實際：${decl}`);

  const BD = (search, hash) =>
    new Function('location', `${decl}\nreturn BD_BLUR_ON;`)({ search: search || '', hash: hash || '' });
  ok(BD('', '') === true, '不帶 query → BD_BLUR_ON true（默認開）');
  ok(BD('?bdBlur=0', '') === false, '?bdBlur=0 → false（逃生閘）');
  ok(BD('?a=1&bdBlur=0', '') === false, '?a=1&bdBlur=0 → false');
  ok(BD('?bdBlur=0&x=2', '') === false, '?bdBlur=0&x=2 → false');
  ok(BD('', '#bdBlur=0') === false, '#bdBlur=0 → false');
  ok(BD('?x=1', '#bdBlur=0') === false, '?x=1#bdBlur=0 → false（search+hash 拼接）');
  ok(BD('?bdBlur=10', '') === true, '?bdBlur=10 不誤傷（需完整 token bdBlur=0）→ true');
  ok(BD('?bdBlur=0.0', '') === true, '?bdBlur=0.0 不誤傷 → true');
  ok(BD('?bdBlur=1', '') === true, '?bdBlur=1（舊 opt-in）→ true（默認開下無副作用）');

  // 回歸守衛：不得殘留舊的 bdBlur=1 opt-in 閘（否則默認開會被悄悄改回 opt-in）。
  ok(!appSrc.includes('bdBlur=1'), 'app.js 不應再殘留 bdBlur=1 opt-in 寫法（默認開 + bdBlur=0 逃生閘）');
  // 默認開要真的接上渲染路徑：loadScene 之後的重建呼叫以 BD_BLUR_ON 為閘。
  const wire = /if \(BD_BLUR_ON && activeBackdropBlur\) rebuildBackdropBlur\(alive\);/.test(appSrc);
  ok(wire, 'app.js 應以 BD_BLUR_ON 閘呼叫 rebuildBackdropBlur(alive)（默認開真的接進渲染路徑）');
  const iWire = appSrc.indexOf('rebuildBackdropBlur(alive)');
  const iLoadScene = appSrc.indexOf('await loadScene(entry)');
  ok(iWire > iLoadScene && iLoadScene > 0, 'BD_BLUR_ON 接線點應在 loadScene（bg 建立）之後');
  // σ 如實 unmeasured（默認開但不冒充校準完成）：log 與 __bdBlur 除錯鉤子都要保留。
  ok(/σ unmeasured/.test(appSrc), 'app.js 的 backdropBlur log 應保留 σ unmeasured 註記');
  ok(/effectiveSigma:\s*liveBackdropBlur\?\.effectiveSigma \?\? 'unmeasured'/.test(appSrc),
    'app.js 的 __bdBlur 除錯鉤子應如實回報 effectiveSigma unmeasured');
  console.log('  1) BD_BLUR_ON 默認開／bdBlur=0 逃生閘（9 種 query 組合 exec）OK，bdBlur=1 殘留 = 0');
}

// ---------------------------------------------------------------------------
// 2. 7 廳 config alpha == 資料（lobby_ui_kit_v4.json 的 SpineBlurPanel；verdict 原檔另比對）
// ---------------------------------------------------------------------------
{
  const HALL_TO_LOBBY = {
    kayoko_home: 'LobbyKayoko', neru_home: 'LobbyNeru', hina_home: 'LobbyHina',
    aru_home: 'LobbyAru', tsurugi_home: 'LobbyTsurugi', zunko_home: 'LobbyZunko',
    hoshino_home: 'LobbyHoshino',
  };
  const kit = JSON.parse(fs.readFileSync(kitPath, 'utf8'));
  ok(Object.keys(BACKDROP_BLUR_HALLS).length === 7, `BACKDROP_BLUR_HALLS 應有 7 廳，實際 ${Object.keys(BACKDROP_BLUR_HALLS).length}`);
  for (const [hall, lobby] of Object.entries(HALL_TO_LOBBY)) {
    const entry = kit[lobby];
    ok(!!entry, `lobby_ui_kit_v4.json 應有 ${lobby}`);
    const panel = entry.panels.find((p) => p && p.go === 'SpineBlurPanel');
    ok(!!panel, `${lobby} 應有 SpineBlurPanel panel`);
    ok(near(BACKDROP_BLUR_HALLS[hall], panel.alpha),
      `${hall} BACKDROP_BLUR_HALLS alpha 應＝資料 ${panel.alpha}，實際 ${BACKDROP_BLUR_HALLS[hall]}`);
    const cfg = backdropBlurConfigFor(hall);
    ok(!!cfg && near(cfg.panelAlpha, panel.alpha),
      `${hall} backdropBlurConfigFor().panelAlpha 應＝資料 ${panel.alpha}`);
    ok(cfg.levels === 4, `${hall} levels 應＝4（iteration=4 pyramid）`);
  }
  // 大小寫正規化（app.js currentLobby 首字母大寫）。
  ok(near(backdropBlurConfigFor('Kayoko_home')?.panelAlpha, 0.35),
    'backdropBlurConfigFor("Kayoko_home") 應正規化查到 0.35');
  // native 證據原檔（external，存在才比對；本機現存則此斷言實跑）。
  if (fs.existsSync(verdictPath)) {
    const verdict = JSON.parse(fs.readFileSync(verdictPath, 'utf8'));
    ok(verdict.verdict === 'PROVEN', 'spineblur_verdict.json verdict 應為 PROVEN');
    for (const p of verdict.panels) {
      ok(near(BACKDROP_BLUR_HALLS[p.hall_key], p.uipanel_alpha),
        `${p.hall_key} alpha 應＝native 證據 ${p.uipanel_alpha}`);
    }
    console.log('  2) 7 廳 alpha == lobby_ui_kit_v4.json 資料 ＋ == spineblur_verdict.json native 值');
  } else {
    console.log('  2) 7 廳 alpha == lobby_ui_kit_v4.json 資料（verdict 原檔不在本機，native 比對略過）');
  }
}

// ---------------------------------------------------------------------------
// 3. app.js 真的呼叫 createBackdropBlur(（不是只賦值給 window）
// ---------------------------------------------------------------------------
{
  ok(/import\s*\{[^}]*createBackdropBlur[^}]*\}\s*from\s*'\.\/backdrop-blur\.js'/.test(appSrc),
    'app.js 應 import createBackdropBlur');
  const calls = [...appSrc.matchAll(/createBackdropBlur\s*\(/g)];
  ok(calls.length >= 1, `app.js 應有 createBackdropBlur( 呼叫點，實際 ${calls.length} 個`);
  ok(/createBackdropBlur\s*\(\s*app\s*,/.test(appSrc),
    'app.js 應以 createBackdropBlur(app, bg, cfg) 真正建立（不是只掛 window）');
  ok(!/window\.\w+\s*=\s*createBackdropBlur\s*\(/.test(appSrc),
    '不應只是把 createBackdropBlur( 結果賦值給 window');
  // 該呼叫落在 rebuildBackdropBlur 內（默認開時由 BD_BLUR_ON 閘觸發的真路徑）。
  const iCall = appSrc.indexOf('createBackdropBlur(app,');
  const iRebuildDef = appSrc.indexOf('async function rebuildBackdropBlur(');
  ok(iRebuildDef >= 0 && iCall > iRebuildDef && iCall < iRebuildDef + 1500,
    'createBackdropBlur(app,…) 呼叫應在 rebuildBackdropBlur 函式內');
  // 換廳 teardown 與每幀 apply 仍在（默認開後這兩條是真會跑的路徑）。
  ok(/teardownBackdropBlur\(\)/.test(appSrc), '應有 teardownBackdropBlur()（換廳 destroy）');
  ok(/liveBackdropBlur\.apply\s*\(/.test(appSrc), '每幀應呼叫 liveBackdropBlur.apply(…)');
  console.log('  3) createBackdropBlur(app, bg, …) 真呼叫＋換廰 teardown＋每幀 apply OK');
}

console.log(`\nPASS：blur_default_test.mjs 共 ${pass} 項斷言`);
