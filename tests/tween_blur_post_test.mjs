// tween_blur_post_test.mjs — TweenAlpha／背景模糊／後製深度 三車道落地回歸探針。
// 純 node（不開 Electron／瀏覽器）。判定表來源唯讀：
//   /home/augus/BA-Agent-Output39/data/prep/{tweenalpha,spineblur,post_depth}_verdict.json
// 做法沿用 tests/clamp_magnitude_test.mjs：從 app.js 原文抽函式（new Function），
// 直接 import renderer/backdrop-blur.js（該模組不 import pixi，可被 node 載入）。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import {
  BACKDROP_BLUR_HALLS, BLUR_CS_KERNEL, backdropBlurConfigFor,
  backdropBlurLevels, blurWeightAt,
} from '../renderer/backdrop-blur.js';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const shaderSrc = fs.readFileSync(path.join(root, 'renderer/dsfx-shader.js'), 'utf8');
const KIT = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_ui_kit_v4.json'), 'utf8'));
const PREP = '/home/augus/BA-Agent-Output39/data/prep';
const TA = JSON.parse(fs.readFileSync(path.join(PREP, 'tweenalpha_verdict.json'), 'utf8'));
const BLUR = JSON.parse(fs.readFileSync(path.join(PREP, 'spineblur_verdict.json'), 'utf8'));
const POST = JSON.parse(fs.readFileSync(path.join(PREP, 'post_depth_verdict.json'), 'utf8'));

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// ---------------------------------------------------------------------------
// 從 app.js 抽 TweenAlpha 取樣函式（唯一真源，不複製公式）
// ---------------------------------------------------------------------------
const taStart = src.indexOf('function taCurveAt(');
const taEnd = src.indexOf('// ---- /TweenAlpha Hermite');
assert.ok(taStart > 0 && taEnd > taStart, '找不到 TweenAlpha 取樣函式區塊');
const { taCurveAt, taAlphaAt, taTimeAt } = new Function(
  src.slice(taStart, taEnd) + '\nreturn { taCurveAt, taAlphaAt, taTimeAt };'
)();

// ---------------------------------------------------------------------------
// 1. TweenAlpha（PARTIAL）：用真實實例驗 t=0/0.5/1 的曲線取樣
// ---------------------------------------------------------------------------
{
  ok(TA.verdict === 'PARTIAL', `TweenAlpha verdict 應為 PARTIAL，實際 ${TA.verdict}`);
  ok(TA.player_renders === true, 'player_renders 應為 true（氣球 Sprite 上有 enabled TweenAlpha 且 Player 渲染）→ 必須落地，不能走「無需實作」');

  // 挑出真實的氣球 Sprite 實例（2-key 曲線，from=0.01/to=1/dur=0.4）
  const sprites = TA.instances.filter(x =>
    x.gameobject && /Sprite/.test(x.gameobject.name || '') &&
    x.animationCurve && x.animationCurve.len === 2 &&
    near(parseFloat(x.from), 0.01) && near(parseFloat(x.to), 1) && near(parseFloat(x.duration), 0.4)
  );
  ok(sprites.length >= 900, `真實氣球 Sprite 2-key 實例應 ≥900，實際 ${sprites.length}`);
  const inst = sprites[0];
  const keys = inst.animationCurve.keys;
  const k0 = keys[0], k1 = keys[1];

  // t=0 / t=1 端點（m_PreInfinity/m_PostInfinity=2 ClampForever → 端點 key 值）
  ok(near(taCurveAt(keys, 0), parseFloat(k0.value)), `t=0 曲線值應等於首 key(${k0.value})，實際 ${taCurveAt(keys, 0)}`);
  ok(near(taCurveAt(keys, 1), parseFloat(k1.value)), `t=1 曲線值應等於末 key(${k1.value})，實際 ${taCurveAt(keys, 1)}`);
  // 2-key (0,0,out=2)→(1,1,in=0) → 引擎三次 Hermite 化簡 2t−t²；t=0.5 → 0.75
  const dt = parseFloat(k1.time) - parseFloat(k0.time);
  const u = 0.5, u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  const expectMid = h00 * parseFloat(k0.value) + h10 * dt * parseFloat(k0.outSlope)
                  + h01 * parseFloat(k1.value) + h11 * dt * parseFloat(k1.inSlope);
  ok(near(expectMid, 0.75), `Hermite 化簡中點應為 0.75，實際 ${expectMid}`);
  ok(near(taCurveAt(keys, 0.5), expectMid), `t=0.5 取樣應等於 Hermite(${expectMid})，實際 ${taCurveAt(keys, 0.5)}`);

  // alpha = from + curve(t)*(to−from)：t=0.5 → 0.01+0.99*0.75 = 0.7525（與 verdict.css_vs_game 對上）
  const aMid = taAlphaAt(keys, parseFloat(inst.from), parseFloat(inst.to), 0.5);
  ok(near(aMid, 0.7525), `氣球 alpha@0.5 應=0.7525，實際 ${aMid}`);
  ok(near(aMid, TA.curve_interpolation.css_vs_game['0.5'].game_alpha),
    `alpha@0.5 應等於判定表 game_alpha(${TA.curve_interpolation.css_vs_game['0.5'].game_alpha})`);
  ok(near(taAlphaAt(keys, 0.01, 1, 0), 0.01), 'alpha@0 起點應=from=0.01');
  ok(near(taAlphaAt(keys, 0.01, 1, 1), 1), 'alpha@1 終點應=to=1');

  // 正規化時間：clamp((now−start−delay)/duration, 0, 1)
  ok(near(taTimeAt(0, 0, 0, 0.4), 0), 'taTimeAt@0 應=0');
  ok(near(taTimeAt(0.2, 0, 0, 0.4), 0.5), 'taTimeAt@0.2/0.4 應=0.5');
  ok(near(taTimeAt(1, 0, 0, 0.4), 1), 'taTimeAt 應夾在 1');
  ok(near(taTimeAt(-1, 0, 0, 0.4), 0), 'taTimeAt 應夾在 0');

  // from/to 無 -1 sentinel（[Range(0,1)] 常值；verdict negative_one_sentinel_count=0）
  ok(TA.distribution.negative_one_sentinel_count === 0, 'from/to 的 -1 sentinel 數應為 0');
  ok(TA.instances.every(x => parseFloat(x.from) >= 0 && parseFloat(x.to) >= 0), '所有實例 from/to 應 ≥0（無 -1）');

  // 落地痕跡：app.js 有 rAF 取樣、index.html 有 ta-live 規則（opt-in，不改已驗收 CSS 預設）
  ok(/taCurveAt\(|taAlphaAt\(/.test(src), 'app.js 應含 Hermite 取樣函式');
  ok(/\bta=1\b/.test(src) && /ta-live/.test(src), 'app.js 應有 ta=1 opt-in 與 ta-live 類別');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  ok(/#chatDialog\.ta-live\s*\{\s*transition:\s*none/.test(html), 'index.html 應有 ta-live 關掉 CSS transition 的規則');
  ok(/transition:\s*opacity\s*\.4s\s+ease/.test(html), '預設 CSS ease 規則仍在（opt-in 不破壞既有）');
  console.log(`  TweenAlpha：真實實例 ${sprites.length} 個；取樣 t=0/0.5/1 = ${taCurveAt(keys, 0)}/${taCurveAt(keys, 0.5)}/${taCurveAt(keys, 1)}；alpha@0.5=${aMid}`);
}

// ---------------------------------------------------------------------------
// 2. 背景模糊（PROVEN）：7 廳面板參數讀入 + kernel/趟數等於抽到的值
// ---------------------------------------------------------------------------
{
  ok(BLUR.verdict === 'PROVEN', `背景模糊 verdict 應為 PROVEN，實際 ${BLUR.verdict}`);
  ok(BLUR.panels.length === 7, `panels 應有 7 廳，實際 ${BLUR.panels.length}`);
  ok(Object.keys(BACKDROP_BLUR_HALLS).length === 7, `BACKDROP_BLUR_HALLS 應有 7 廳，實際 ${Object.keys(BACKDROP_BLUR_HALLS).length}`);

  // 逐一核對：模組逐廳 alpha 等於判定表 panels 的 uipanel_alpha
  for (const p of BLUR.panels) {
    const v = BACKDROP_BLUR_HALLS[p.hall_key];
    ok(v !== undefined, `模組缺少 ${p.hall_key} 的 alpha 設定`);
    ok(near(v, p.uipanel_alpha), `${p.hall_key} alpha 應=${p.uipanel_alpha}，實際 ${v}`);
  }
  // 與 Player 的資料檔交叉核對（lobby_ui_kit_v4.json 的 SpineBlurPanel）
  for (const p of BLUR.panels) {
    const hall = 'Lobby' + p.hall_key.split('_')[0].replace(/^./, c => c.toUpperCase());
    const kitHall = Object.keys(KIT).find(k => k.toLowerCase() === hall.toLowerCase());
    if (kitHall) {
      const panel = (KIT[kitHall].panels || []).find(x => x.go === 'SpineBlurPanel');
      if (panel) ok(near(panel.alpha, p.uipanel_alpha), `資料檔 ${kitHall} alpha 應=${p.uipanel_alpha}，實際 ${panel.alpha}`);
    }
  }

  // 至少 2 廳不同值（0.35 / 0.30 / 0.40）
  const alphas = new Set(Object.values(BACKDROP_BLUR_HALLS));
  ok(alphas.size >= 2, `alpha 應至少 2 種不同值，實際 ${[...alphas]}`);
  ok(alphas.has(0.35) && alphas.has(0.30) && alphas.has(0.40), `應含 0.35/0.30/0.40，實際 ${[...alphas]}`);

  // FxComputeBlur kernel 實值：9-tap [1,8,28,56,70,56,28,8,1]/256、iteration=4、4 趟 pyramid
  const fcb = BLUR.panels[0].fx_compute_blur;
  ok(BLUR.panels.every(p => p.fx_compute_blur.iteration === 4), '7 廳 iteration 應全=4');
  ok(BLUR.panels.every(p => p.fx_compute_blur.blurPerFrame === 1), '7 廳 blurPerFrame 應全=1');
  ok(BLUR.panels.every(p => p.fx_compute_blur.shader_pathid === -6700570094459659086), '7 廳 shader pathid 應一致');
  ok(BLUR.blur_algorithm.iterations === 4 && BLUR.blur_algorithm.pass_count === 4, '判定表演算法應 4 趟');
  ok(BLUR.blur_algorithm.kernel_size.includes('9 taps'), '判定表 kernel 應為 9 taps');
  ok(near(BLUR.blur_algorithm.radius_source.includes('ceil') ? 1 : 0, 1), '半徑為執行期衍生（ceil(camera.pixel/8)）');

  assert.deepEqual([...BLUR_CS_KERNEL.weights], [1, 8, 28, 56, 70, 56, 28, 8, 1], 'kernel 權重應為 [1,8,28,56,70,56,28,8,1]');
  ok(BLUR_CS_KERNEL.weightSum === 256, '權重和應=256');
  ok(BLUR_CS_KERNEL.taps === 9 && BLUR_CS_KERNEL.radius === 4, '9 taps / radius 4');
  ok(near(BLUR_CS_KERNEL.sigma, Math.SQRT2), 'σ 應=√2');
  ok(BLUR_CS_KERNEL.iteration === 4 && backdropBlurLevels() === 4, 'iteration/層數應=4');
  assert.deepEqual([...BLUR_CS_KERNEL.downsampleSizes], [2, 4, 8, 16], 'pyramid 應為 2/4/8/16');
  ok(near(BLUR_CS_KERNEL.weights.reduce((s, w) => s + w, 0) / 256, 1), '權重歸一化和應=1');
  ok(Array.from({ length: 9 }, (_, i) => blurWeightAt(i)).reduce((s, w) => s + w, 0) > 0.999, 'blurWeightAt 加總應≈1');

  // 查表函式：7 廳有設定、非 7 廳回 null
  const cfg = backdropBlurConfigFor('zunko_home');
  ok(cfg && near(cfg.panelAlpha, 0.4) && cfg.depth === -10, 'zunko_home 應 alpha=0.4/depth=-10');
  ok(backdropBlurConfigFor('hanako_home') === null, '非 7 廳應回 null（無 SpineBlurPanel）');

  // 接線痕跡：app.js import 模組並在進廳時 consult
  ok(/from '\.\/backdrop-blur\.js'/.test(src), 'app.js 應 import backdrop-blur.js');
  ok(/syncBackdropBlurConfig\(\)/.test(src) && /backdropBlurConfigFor\(currentLobby\)/.test(src), 'app.js 應逐廳查 blur 設定');
  ok(!/bgBlurFilter\.strength\s*=\s*BG_BLUR\s*\*\s*\(\s*activeBackdropBlur/.test(src), '不應未校準就把逐廳 alpha 塞進 live strength（sigma 未量測）');
  console.log(`  Blur：7 廳 alpha=${[...alphas].join('/')}；kernel 9-tap/256、iteration=4、pyramid 2/4/8/16`);
}

// ---------------------------------------------------------------------------
// 3. Bloom／ZTest／ZWrite（PROVEN、無需實作）：判定記錄 + 現行值未被改動
// ---------------------------------------------------------------------------
{
  ok(POST.verdict === 'PROVEN', `後製 verdict 應為 PROVEN，實際 ${POST.verdict}`);
  const sub = POST.subitems;
  ok(sub.bloom_039.verdict === 'PROVEN' && sub.bloom_039.connection === '不該接', '0.39 Bloom 應判 PROVEN/不該接');
  ok(sub.high_quality_filtering.verdict === 'PROVEN' && sub.high_quality_filtering.equivalent === false, 'HQ filtering 應 PROVEN 且不等價');
  ok(sub.ztest_zwrite.verdict === 'PROVEN' && sub.ztest_zwrite.need_consume === false, 'ZTest/ZWrite 應 PROVEN/無需消費');
  ok(/無需實作/.test(sub.bloom_039.implementation + sub.high_quality_filtering.implementation + sub.ztest_zwrite.implementation),
    '三子項 implementation 應為無需實作');

  // 現行值未被改動：Bloom 維守 MXBloomSettings（uThr=1.0/int=1.7/13-tap prefilter）
  ok(/__setBloom\?\.\(\s*('|")thr\1\s*,\s*1\.0/.test(src) || /num\('bloomThr',\s*1\.0\)/.test(src), 'Player uThr 應維持 1.0');
  // 2026-12-25 UI 2.15：點擊特效改為 DOM 覆蓋層自帶上游 MXFinalBloomRebuilt（unity-scene.json bloom
  // threshold 1 / intensity 1.7）；大廳 Pixi bloom 不再被 Stage 5 打開（__setBloom('int',1.7) 已移除）。
  ok(/__setBloom\?\.\(\s*('|")int\1\s*,\s*1\.7/.test(src)
    || /"intensity":\s*1\.7/.test(fs.readFileSync(path.join(root, 'vendor/blue-archive-touch-effect/unity-scene.json'), 'utf8')),
    'Player 擴散 int 應維持 1.7（大廳維持無泛光；1.7 由上游 Touch-Effect unity-scene.json bloom 提供）');
  ok(/13-tap/.test(src), 'Player 13-tap prefilter 註記應還在（未加 single-tap 分支）');
  ok(!/volume.*0\.39|0\.39.*volume/i.test(src.split('function ')[0]), '不應把 volume 的 0.39 接進後製');

  // ZTest/ZWrite 維持宣告但 no-op：dsfx-shader.js 預設值未變（4 / 0）
  ok(/_ZWrite_Mode:\s*0,/.test(shaderSrc), 'dsfx-shader.js _ZWrite_Mode 應維持 0');
  ok(/_ZTest_Mode:\s*4,/.test(shaderSrc), 'dsfx-shader.js _ZTest_Mode 應維持 4');
  ok(/_ZWrite_Mode:\s*f\._ZWrite_Mode\s*\?\?\s*0/.test(src), 'app.js _ZWrite_Mode 預設應維持 0');
  ok(/_ZTest_Mode:\s*f\._ZTest_Mode\s*\?\?\s*0/.test(src), 'app.js _ZTest_Mode 預設應維持 0');
  console.log('  PostDepth：三子項 PROVEN/無需實作；uThr=1.0/int=1.7/13-tap、_ZTest=4/_ZWrite=0 未變');
}

console.log(`\nPASS：tween_blur_post_test.mjs 共 ${pass} 項斷言`);
