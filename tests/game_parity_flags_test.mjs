// game_parity_flags_test.mjs — 旗標「遊戲怎麼做，我們就怎麼做」接線回歸探針（純 node，不開 Electron）。
//
// 依據（2026-11-20 接線 ask 硬規則 1/2/3/5）：
//   - 旗標審計（flags_audit.json verdict=PROVEN）：22 個 query/localStorage/設定開關中，
//     只有 ba_particles / particlesFxEnabled() 把「遊戲確實存在的行為」預設關掉——
//     它同時關掉環境粒子層（277 廳／5,339 系統／268 廳有系統）與水層
//     （initLobbyWater 在 initLobbyParticles 內、gate 之後）。
//   - 故唯一改預設：ba_particles false → true；保留退路 URL fx=0 / localStorage ba_particles=0。
//   - GAME_NEVER / UNKNOWN 一律不動：本探針逐條比對其原始碼宣告仍為原值（回歸守衛）。
//
// 本探針驗（3 組）：
//   1. 從 app.js 抽出真的 particlesFxEnabled()（exec 原始碼，不重寫邏輯）：
//      無 query ⇒ true（預設開）；fx=0 ⇒ false；fx=1 ⇒ true；
//      localStorage ba_particles=0 ⇒ false（退路）；URL 覆寫優先於 localStorage。
//   2. index.html / index.prod.html 的 setParticlesCk 都帶 checked（首幀語意一致）。
//   3. GAME_NEVER / UNKNOWN 旗標預設值未被改動（逐字宣告比對 + ba_vignette 仍不存在）。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const appSrc = fs.readFileSync(path.join(root, 'renderer', 'app.js'), 'utf8');
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const prodHtml = fs.readFileSync(path.join(root, 'index.prod.html'), 'utf8');

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const contains = (needle, msg) => ok(appSrc.includes(needle), msg);

// ---------------------------------------------------------------------------
// 1. particlesFxEnabled()：從 app.js 抽真碼 exec（不重寫邏輯）
// ---------------------------------------------------------------------------
{
  const fns = [...appSrc.matchAll(/function particlesFxEnabled\(\) \{[\s\S]*?\n\}/g)];
  ok(fns.length === 1, `app.js 應恰有一個 particlesFxEnabled()，實際 ${fns.length}`);
  const fnSrc = fns[0][0];

  // 改為預設開的權威改動 + 退路仍在。
  ok(fnSrc.includes("settingsPref('ba_particles', true)"),
    "particlesFxEnabled 應為 settingsPref('ba_particles', true)（2026-11-20 裁定：預設開）");
  ok(!fnSrc.includes("settingsPref('ba_particles', false)"),
    "particlesFxEnabled 不應再有 ba_particles false 預設");
  ok(fnSrc.includes("if (m) return m[1] === '1';"),
    "fx=1/0 URL 強制覆寫（逃生閘）應保留");
  ok(/2026-11-20/.test(fnSrc), "particlesFxEnabled 註解應載明 2026-11-20 使用者裁定");

  // exec 真碼：stub settingsPref 採 app.js:5903-5907 同語意（值為 '1' 才 true， absent 用 dflt）。
  const makeEnabled = (search, hash, store) => {
    const s = store || {};
    const settingsPref = (key, dflt) => {
      const v = s[key];
      return v === undefined || v === null || v === '' ? dflt : v === '1';
    };
    return new Function('location', 'settingsPref', '_fxUrlIgnored', `${fnSrc}\nreturn particlesFxEnabled();`)(
      { search: search || '', hash: hash || '' }, settingsPref, false); // 2026-12-29：注入模組級 _fxUrlIgnored=false（同 app.js:16454 初值）
  };

  ok(makeEnabled('', '') === true, '不帶 query／無 localStorage → true（預設開）');
  ok(makeEnabled('?fx=0', '') === false, '?fx=0 → false（退路：URL 逃生閘）');
  ok(makeEnabled('', '#fx=0') === false, '#fx=0 → false（hash 亦解析）');
  ok(makeEnabled('?a=1&fx=0', '') === false, '?a=1&fx=0 → false（混排參數）');
  ok(makeEnabled('?fx=0&x=2', '') === false, '?fx=0&x=2 → false（混排參數）');
  ok(makeEnabled('?fx=1', '') === true, '?fx=1 → true（明確開）');
  ok(makeEnabled('?a=1&fx=1', '#x=2') === true, '?a=1&fx=1#x=2 → true（search+hash 拼接）');
  ok(makeEnabled('', '', { ba_particles: '0' }) === false,
    "localStorage ba_particles=0 → false（退路）");
  ok(makeEnabled('', '', { ba_particles: '1' }) === true,
    "localStorage ba_particles=1 → true");
  ok(makeEnabled('?fx=1', '', { ba_particles: '0' }) === true,
    'fx=1 優先於 ba_particles=0（URL 強制覆寫）');
  ok(makeEnabled('?fx=0', '', { ba_particles: '1' }) === false,
    'fx=0 優先於 ba_particles=1（URL 強制覆寫）');
  console.log(`  1) particlesFxEnabled 預設開 + fx=0 / ba_particles=0 退路（${pass} 項）OK`);
}

// ---------------------------------------------------------------------------
// 2. UI 核取方塊 checked（index.html / index.prod.html 首幀語意一致）
// ---------------------------------------------------------------------------
{
  const ckRe = /<input type="checkbox" id="setParticlesCk" checked>/;
  ok(ckRe.test(indexHtml), 'index.html 的 setParticlesCk 應帶 checked（預設開）');
  ok(ckRe.test(prodHtml), 'index.prod.html 的 setParticlesCk 應帶 checked（預設開）');
  ok(/2026-11-20/.test(indexHtml) && /2026-11-20/.test(prodHtml),
    '兩份 HTML 的 setParticlesCk 註解應載明 2026-11-20 裁定');
  ok(/syncSettingsEffectCks/.test(appSrc) && /pck\.checked = particlesFxEnabled\(\)/.test(appSrc),
    'app.js 應仍以 syncSettingsEffectCks() 執行期回填 setParticlesCk');
  console.log('  2) index.html / index.prod.html setParticlesCk checked + 執行期回填 OK');
}

// ---------------------------------------------------------------------------
// 3. GAME_NEVER / UNKNOWN 旗標預設值未被改動（逐字宣告比對）
// ---------------------------------------------------------------------------
{
  // GAME_NEVER——把遊戲沒有的行為關掉；維持原值。
  contains("const DARK_TINT_MODE = /(?:^|[?&])darkTint=on/.test(location.hash + location.search) ? undefined : false;",
    'GAME_NEVER: DARK_TINT_MODE 仍預設 false');
  contains("const BG_BLUR = Number(/(?:[&?#])bgBlur=([\\d.]+)/.exec(location.search + location.hash)?.[1]) || 0;",
    'GAME_NEVER: BG_BLUR 仍預設 0');
  contains("int: num('bloomInt', 0),",
    'GAME_NEVER: bloomInt 仍預設 0');
  contains("try { return localStorage.getItem('ba_stats_optin') === '1'; } catch { return false; }",
    'GAME_NEVER: ba_stats_optin 仍 opt-in 關');
  contains("const WALLPAPER_MODE = /(?:^|[?#&])wallpaper=1/.test(location.search + location.hash);",
    'GAME_NEVER: WALLPAPER_MODE 仍預設 false');

  // UNKNOWN——判定需目視／目前無此開關；維持原值，不據文件誤改。
  contains("on: /(?:[&?#])chain=1/.test(q),",
    'UNKNOWN: HDR_POST.on 仍只在 chain=1 開啟');
  contains("let POST_MODE = 'mild';",
    "UNKNOWN: POST_MODE 仍預設 'mild'");
  ok(!appSrc.includes('ba_vignette'),
    'UNKNOWN: ba_vignette 仍無程式碼開關（文件過期，勿誤判為預設關）');
  contains("if (setCursorCk) setCursorCk.checked = settingsPref('ba_cursor', true);",
    'UNKNOWN: ba_cursor 仍預設 true');
  contains("if (setClickFxCk) setClickFxCk.checked = settingsPref('ba_clickfx', true);",
    'UNKNOWN: ba_clickfx 仍預設 true');
  // 2026-12-24 使用者指定整包換 Touch-Effect：ba_clickfx_style 預設改 'authentic'（上游引擎），
  // 舊版仿製仍可手動選 legacy。原 UNKNOWN 'legacy' 斷言隨決議更新。
  contains("if (setClickFxStyle) setClickFxStyle.value = resolveClickFxStyle();",
    "GAME_HAS_IT（使用者裁示）: ba_clickfx_style 選單與預設統一走 resolveClickFxStyle()（Touch-Effect）");
  contains("if (setJpOnlyCk) setJpOnlyCk.checked = settingsPref('ba_jpOnly', true);",
    'UNKNOWN: ba_jpOnly 仍預設 true');

  // 已預設開、符合遊戲行為的旗標：此輪沒動，順手守衛不被回改。
  contains("const TA_LIVE = !/(?:[&?#])ta=0(?:&|$|#)/.test((location.search || '') + (location.hash || ''));",
    'GAME_HAS_IT（已開）: TA_LIVE 仍預設 true（ta=0 關）');
  contains("const BD_BLUR_ON = !/(?:[&?#])bdBlur=0(?:&|$|#)/.test((location.search || '') + (location.hash || ''));",
    'GAME_HAS_IT（已開）: BD_BLUR_ON 仍預設 true（bdBlur=0 關）');
  contains("let baPostOn = true;",
    'GAME_HAS_IT（已開）: baPostOn 仍預設 true');
  contains("const WSP_OFF = /(?:[&?#])wsp=0/.test(location.search + location.hash);",
    'GAME_HAS_IT（已開）: WSP_OFF 仍預設 false');
  console.log('  3) GAME_NEVER / UNKNOWN + 已開 GAME_HAS_IT 旗標預設值未變 OK');
}

console.log(`\nPASS：game_parity_flags_test.mjs 共 ${pass} 項斷言`);
