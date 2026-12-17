// backdrop_blur_test.mjs — 背景模糊「接線」回歸探針（純 node，不開 Electron／瀏覽器）。
// 驗證.task 要求的四組斷言：
//   1) 7 廳 config 的 alpha 等於資料（≥3 廳、值不同）。
//   2) BLUR_CS_TAPS kernel 9 個權重總和 == 1.0（1e-9）且對稱。
//   3) createBackdropBlur 可呼叫（假 pixi app smoke：apply(0.35)/destroy() 不拋錯）。
//   4) app.js 原始碼確實有 createBackdropBlur( 呼叫點（不是只賦值給 window）。
// 另加上接線語意斷言：换厅 destroy/重建、每幀 apply、TweenAlpha KEEP_FLAG 註記、sigma unmeasured。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import {
  BACKDROP_BLUR_HALLS, BLUR_CS_KERNEL, BLUR_CS_TAPS, backdropBlurConfigFor,
  blurWeightAt, createBackdropBlur,
} from '../renderer/backdrop-blur.js';

const root = path.resolve(import.meta.dirname, '..');
const appSrc = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const blurSrc = fs.readFileSync(path.join(root, 'renderer/backdrop-blur.js'), 'utf8');
let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

// ---------------------------------------------------------------------------
// 1. 7 廳 config alpha 等於資料（至少 3 廳、值不同）
// ---------------------------------------------------------------------------
{
  const expected = {
    kayoko_home: 0.35, neru_home: 0.30, hina_home: 0.35, aru_home: 0.35,
    tsurugi_home: 0.30, zunko_home: 0.40, hoshino_home: 0.30,
  };
  ok(Object.keys(BACKDROP_BLUR_HALLS).length === 7, `BACKDROP_BLUR_HALLS 應有 7 廳，實際 ${Object.keys(BACKDROP_BLUR_HALLS).length}`);
  for (const [hall, v] of Object.entries(expected)) {
    ok(near(BACKDROP_BLUR_HALLS[hall], v), `${hall} alpha 應=${v}，實際 ${BACKDROP_BLUR_HALLS[hall]}`);
    const cfg = backdropBlurConfigFor(hall);
    ok(cfg && near(cfg.panelAlpha, v), `${hall} backdropBlurConfigFor().panelAlpha 應=${v}`);
  }
  // 大小寫正規化：app.js 的 currentLobby 首字母大寫（Kayoko_home），須與小寫 key 查到同一值。
  ok(near(backdropBlurConfigFor('Kayoko_home')?.panelAlpha, 0.35),
    '首字母大寫 currentLobby（Kayoko_home）應查到 0.35（大小寫正規化）');
  ok(backdropBlurConfigFor('hanako_home') === null, '非 7 廳應回 null');
  const distinct = new Set(Object.values(BACKDROP_BLUR_HALLS));
  ok(distinct.size >= 3, `alpha 應至少 3 種不同值，實際 ${distinct.size}（${[...distinct]}）`);
  ok([...distinct].every(v => [0.30, 0.35, 0.40].includes(v)), `alpha 值應只含 0.30/0.35/0.40，實際 ${[...distinct]}`);
  console.log(`  1) 7 廳 alpha=${[...distinct].sort().join('/')}（含大寫 currentLobby 正規化）`);
}

// ---------------------------------------------------------------------------
// 2. kernel 9 個權重總和 == 1.0（1e-9）且對稱
// ---------------------------------------------------------------------------
{
  const { weights, offsets, integerWeights } = BLUR_CS_TAPS;
  ok(Array.isArray(weights) && weights.length === 9, `BLUR_CS_TAPS.weights 應有 9 個，實際 ${weights?.length}`);
  const sum = weights.reduce((s, w) => s + w, 0);
  ok(near(sum, 1.0, 1e-9), `kernel 權重總和應=1.0（1e-9），實際 ${sum}`);
  ok(near(BLUR_CS_TAPS.integerWeights.reduce((s, w) => s + w, 0) / BLUR_CS_TAPS.weightSum, 1.0, 1e-9),
    '整數權重 /256 總和應=1.0');
  ok(near(BLUR_CS_KERNEL.weights.reduce((s, w) => s + w, 0) / BLUR_CS_KERNEL.weightSum, 1.0, 1e-9),
    'BLUR_CS_KERNEL 權重歸一化總和應=1.0');
  // 對稱：w[i] === w[8-i]
  for (let i = 0; i < 9; i++) {
    ok(near(weights[i], weights[8 - i]), `weights[${i}] 應等於 weights[${8 - i}]`);
    ok(near(offsets[i], -offsets[8 - i]), `offsets[${i}] 應等於 -offsets[${8 - i}]（對稱）`);
    ok(near(blurWeightAt(i), weights[i]), `blurWeightAt(${i}) 應等於 BLUR_CS_TAPS.weights[${i}]`);
  }
  assert.deepEqual([...integerWeights], [1, 8, 28, 56, 70, 56, 28, 8, 1], '整數權重應為 [1,8,28,56,70,56,28,8,1]');
  ok(near(weights[4], 70 / 256), `中心權重應=70/256，實際 ${weights[4]}`);
  console.log(`  2) kernel 9-tap sum=${sum}，對稱 OK，中心=${weights[4]}(70/256)`);
}

// ---------------------------------------------------------------------------
// 3. createBackdropBlur 可呼叫（假 pixi app smoke test）
// ---------------------------------------------------------------------------
// pixi 的 GlProgram.from() 在建構時會摸 DOMAdapter.createCanvas()；node 給一個最小 shim
// （getContext 回 null → pixi 退回 mediump，不影響 API 建立）。真 WebGL 渲染不在此純 node 探針範圍。
{
  ok(typeof createBackdropBlur === 'function', 'createBackdropBlur 應是可呼叫的函式');
  globalThis.document = globalThis.document || {
    createElement: () => ({ width: 0, height: 0, getContext: () => null }),
    baseURI: '',
  };
  const fakeApp = {
    renderer: { width: 800, height: 600, render() {} },
    screen: { width: 800, height: 600 },
  };
  let api = null;
  try {
    api = await createBackdropBlur(fakeApp, null, { alpha: 0.35, levels: 4 });
    ok(!!api && typeof api.apply === 'function' && typeof api.destroy === 'function',
      'createBackdropBlur 應回傳含 apply/destroy 的物件');
    ok(api.levels === 4, `levels 應=4，實際 ${api.levels}`);
    ok(api.sigma_measured === false && api.effectiveSigma === 'unmeasured',
      'σ 應如實標 unmeasured（不冒充等價）');
    ok(api.apply(0.35) === false, '無 bg 時 apply 應平安回 false（不拋錯）');
    ok(near(api.overlaySprite.alpha, 0.35), `overlaySprite.alpha 應=0.35，實際 ${api.overlaySprite.alpha}`);
    api.apply(0.9);
    ok(near(api.overlaySprite.alpha, 0.9), `apply(0.9) 後 alpha 應=0.9，實際 ${api.overlaySprite.alpha}`);
    api.destroy();
    api = null;
    ok(true, 'destroy() 不拋錯');
  } catch (e) {
    ok(false, `createBackdropBlur smoke test 拋錯：${e?.message || e}`);
    try { api?.destroy(); } catch {}
  }
  console.log('  3) createBackdropBlur smoke：apply(0.35)/apply(0.9)/destroy() 均不拋錯');
}

// ---------------------------------------------------------------------------
// 4. app.js 確實有呼叫點（不是只賦值給 window）
// ---------------------------------------------------------------------------
{
  // import 了 createBackdropBlur，且有真正的函式呼叫 createBackdropBlur(...)（不是 createBackdropBlur =）。
  ok(/import\s*\{[^}]*createBackdropBlur[^}]*\}\s*from\s*'\.\/backdrop-blur\.js'/.test(appSrc),
    'app.js 應 import createBackdropBlur');
  const callRe = /createBackdropBlur\s*\(/g;
  const calls = [...appSrc.matchAll(callRe)];
  ok(calls.length >= 1, `app.js 應有 createBackdropBlur( 呼叫點，實際 ${calls.length} 個`);
  // 排除「只賦值給 window」：呼叫必須出現在 createBackdropBlur(app, ...) 形式（live 渲染路徑）。
  ok(/createBackdropBlur\s*\(\s*app\s*,/.test(appSrc),
    'app.js 應以 createBackdropBlur(app, bg, cfg) 真正建立（不是只掛 window）');
  ok(!/window\.\w+\s*=\s*createBackdropBlur\s*\(/.test(appSrc),
    '不應只是把 createBackdropBlur( 結果賦值給 window');

  // 接線語意：建立點、換厅 destroy/重建、每幀 apply 都要存在。
  ok(/rebuildBackdropBlur\s*\(/.test(appSrc), '應有重建函式呼叫（換厅 destroy/重建）');
  ok(/teardownBackdropBlur\s*\(\)/.test(appSrc), '換厅應 destroy 舊疊層');
  ok(/liveBackdropBlur\.apply\s*\(/.test(appSrc), '每幀應呼叫 liveBackdropBlur.apply(...)');
  // 建立點的「呼叫」在 bg 建立／layerRoot 排序之後（loadScene 之後）——避免只掛 config 假接線。
  // 注意 createBackdropBlur(app, bg, ...) 寫在 rebuildBackdropBlur 函式定義裡（檔案前段），
  // 真正的重建設呼叫點是 rebuildBackdropBlur(alive)，它在 loadScene 之後才觸發。
  const iRebuildCall = appSrc.indexOf('rebuildBackdropBlur(alive)');
  const iLoadScene = appSrc.indexOf('await loadScene(entry)');
  ok(iRebuildCall > iLoadScene && iLoadScene > 0, 'rebuildBackdropBlur 呼叫點應在 loadScene(bg 建立) 之後');

  // TweenAlpha＝KEEP_FLAG：註記決策理由且 CSS ease 預設未被默默改掉。
  ok(/KEEP_FLAG/.test(appSrc), 'app.js 應註記 TweenAlpha 決策 KEEP_FLAG（不准默默不動又不寫理由）');
  ok(/TA_LIVE\s*=/.test(appSrc) && /ta=1/.test(appSrc), 'TweenAlpha 應維持 ta=1 opt-in 旗標');
  ok(/KEEP_FLAG/.test(blurSrc) === false, 'backdrop-blur.js 不需要 TweenAlpha 註記（合理性檢查）');

  // sigma 如實 unmeasured：唔好把 σ 數字塞進 live strength。
  ok(/effectiveSigma:\s*'unmeasured'/.test(blurSrc), '模組應標 effectiveSigma: unmeasured');
  ok(!/bgBlurFilter\.strength\s*=\s*activeBackdropBlur/.test(appSrc),
    '不應把未校準模糊塞進既有 BG_BLUR strength');
  console.log('  4) app.js createBackdropBlur(app, bg, ...) 呼叫點 + 换厅重建 + 每幀 apply + KEEP_FLAG 註記 OK');
}

console.log(`\nPASS：backdrop_blur_test.mjs 共 ${pass} 項斷言`);
