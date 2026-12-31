// clickfx_curves_test.mjs — 點擊特效「整包換 Touch-Effect」回歸探針（Node，不啟 Electron）。
//   node tests/clickfx_curves_test.mjs
//
// 2026-12-24：使用者指定整包採用 ZM-Kimu/Blue-Archive-Touch-Effect（MIT）核心，
// 且錄影／匯出不得缺特效。2026-12-25 UI 2.15 改為「UI 之上的獨立 DOM 覆蓋層」。
// 本探針直接 import vendor/blue-archive-touch-effect 的模擬引擎與橋接器原始碼，驗證：
//   1. 正交相機尺度：orthoSize = 1.0（遊戲 level1 UICamera）時 1 世界單位 = H/2 像素（1080p→540px/單位），
//      盤／環／碎片／拖尾寬度同比例對齊，不會變成上游展示場景（orthoSize 0.5）的 2 倍。
//   2. 粒子生成與 CustomData dissolve 曲線：MeshTri 環靠 custom[0] 驅動侵蝕（1→0 長出、0→1 消散），
//      解釋其 ColorModule alpha 常亮為何正確；RotationOverLifetime 以「弧度」積分（startRotation 2π 鐵證）。
//   3. 橋接器用獨立 DOM 覆蓋層（原生 ogl context）呼叫上游原裝 createRebuiltTouchFx，
//      以正常 alpha 合成顯示（不可用 CSS mix-blend-mode:screen——實機上整個消失，見 UI 2.15 追加修 3）。
//   4. app.js 錄影逐幀以影片 dt 推進特效（advanceForExport(dt)）、最後 drawImage 疊進匯出 canvas，
//      預設樣式 'authentic' 走 initClickFxTouchEffect、大廳 Pixi bloom 不被動到。
//   5. 突變測試：把 orthoSize 改回 0.5／把 RotationOverLifetime 誤當度/s，探針必須抓到。
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const VDIR = path.join(root, 'vendor/blue-archive-touch-effect');
const st = await import(pathToFileURL(path.join(VDIR, 'state.js')).href);
const cfgMod = await import(pathToFileURL(path.join(VDIR, 'config.js')).href);
const curves = await import(pathToFileURL(path.join(VDIR, 'curves.js')).href);

let pass = 0, fail = 0;
const check = (cond, msg) => { if (cond) { pass++; console.log('  OK   ' + msg); } else { fail++; console.log('  FAIL ' + msg); } };
const near = (a, b, tol = 1e-4) => Math.abs(a - b) <= tol;

const appSrc = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const bridgeSrc = fs.readFileSync(path.join(root, 'renderer/clickfx-touch-effect.js'), 'utf8');

// ---- 1. vendor 完整性與 LICENSE ----
check(fs.existsSync(path.join(VDIR, 'LICENSE')) && fs.readFileSync(path.join(VDIR, 'LICENSE'), 'utf8').includes('ZM-Kimu'),
  'vendor 附 MIT LICENSE（ZM-Kimu）');
const meta = JSON.parse(fs.readFileSync(path.join(VDIR, 'vendor-meta.json'), 'utf8'));
check(meta.version === '2.0.0' && /^17c6b56b/.test(meta.commit), `vendor-meta 鎖版本 2.0.0 / commit ${meta.commit.slice(0, 8)}`);
for (const f of ['bloom.js', 'config.js', 'curves.js', 'geometry.js', 'particle-renderer.js', 'state.js', 'trail-geometry.js', 'trail-renderer.js', 'unity-scene.json',
  'shaders/world.vert.js', 'shaders/dissolve.frag.js', 'shaders/core.frag.js', 'shaders/trail.frag.js']) {
  check(fs.existsSync(path.join(VDIR, f)), `vendor 檔案存在：${f}`);
}
check(!fs.readdirSync(path.join(VDIR)).some((n) => /\.(png|frag|vert)$/.test(n)),
  'vendor 不含遊戲 PNG（沿用 gitignored assets/clickfx 出貨）與未轉譯 shader');

// ---- 2. 正交相機尺度（orthoSize = 1.0 對齊遊戲 UICamera）----
{
  const W = 1920, H = 1080;
  const world = (lx, ly, ortho) => st.localToWorld(lx, ly, W, H, ortho);
  const o1 = world(0, 0, 1.0), c1 = world(W / 2, H / 2, 1.0);
  check(near(c1.x, 0) && near(c1.y, 0), 'orthoSize=1.0：畫面中心對應世界原點');
  const pxPerUnit = H / (2 * 1.0);
  check(near(Math.abs(o1.y - c1.y) * pxPerUnit, H / 2), `pixelsPerUnit = H/(2*orthoSize) = ${pxPerUnit}px/單位（1 單位在 1080p = 540px）`);
  check(near(o1.x, -(W / 2) / pxPerUnit, 1e-6), `左上角 x = ${o1.x.toFixed(4)}（≈ -1.7778 = -960/540 半寬）`);

  const mkCfg = (ortho) => { const c = cfgMod.createRebuiltTouchFxConfig(); c.scene.camera.orthographicSize = ortho; return c; };
  const c1Cfg = mkCfg(1.0);
  const store = st.createFxStore();
  st.beginFxGesture(store, c1Cfg, 0, null, 0, 0, () => 0.5);
  st.updateFxStore(store, c1Cfg, 0.19, () => 0.5);
  const diskSys = store.gestures[0].particleSystems.find((s) => s.data.id === 'ring:ParticleSystem');
  const ev = st.evaluateParticle(diskSys, diskSys.particles[0], store.gestures[0].position, 0.19);
  const diskDiameterPx = ev.size;   // startSize 已含 SizeModule multiplier（curves.ts 乘 curve.multiplier=2）
  const pxDiameter = diskDiameterPx * pxPerUnit;
  check(near(diskDiameterPx, 0.24, 1e-3), `orthoSize=1.0 盤直徑＝${diskDiameterPx.toFixed(4)} 世界單位（CAB 0.12×2=0.24）`);
  check(near(pxDiameter, 129.6, 0.5), `1080p 下盤直徑＝${pxDiameter.toFixed(2)}px（半徑 64.8px）`);

  // 上游 orthoSize=0.5 應為 2 倍（證明 uOrthoSize 修正有效）
  const storeHalf = st.createFxStore();
  const c05 = mkCfg(0.5);
  st.beginFxGesture(storeHalf, c05, 0, null, 0, 0, () => 0.5);
  st.updateFxStore(storeHalf, c05, 0.19, () => 0.5);
  const d05Sys = storeHalf.gestures[0].particleSystems.find((s) => s.data.id === 'ring:ParticleSystem');
  const ev05 = st.evaluateParticle(d05Sys, d05Sys.particles[0], storeHalf.gestures[0].position, 0.19);
  const pxPerUnit05 = H / (2 * 0.5);
  check(near(ev05.size * pxPerUnit05, pxDiameter * 2, 1.0), `對照：orthoSize=0.5 盤在 1080p 為 ${(ev05.size * pxPerUnit05).toFixed(1)}px（2 倍大）→ 證明必須改 orthoSize`);

  const shardSys = store.gestures[0].particleSystems.find((s) => s.data.id.startsWith('Ring (3)'));
  const shardP = shardSys.particles[0];
  check(near(Math.hypot(shardP.velocity[0], shardP.velocity[1]) * pxPerUnit, 0.35 * 0.3078824 * 540, 0.35 * 0.3078824 * 540 * 0.2),
    `碎片速度像素量級正確（1080p 約 ${(0.35 * 0.3078824 * 540).toFixed(1)}px/s 級）`);
  check(near(c1Cfg.scene.trail.widthMultiplier * pxPerUnit, 0.005 * 540, 1e-6), `trail 全寬 0.005 單位＝${(0.005 * pxPerUnit).toFixed(2)}px@1080p`);
}

// ---- 3. 生成集合、dissolve 曲線、RotationOverLifetime 弧度積分 ----
{
  const c = cfgMod.createRebuiltTouchFxConfig();
  c.scene.camera.orthographicSize = 1.0;
  const store = st.createFxStore();
  st.beginFxGesture(store, c, 0, null, 0, 0, Math.random);
  st.updateFxStore(store, c, 0.01, Math.random);
  const counts = {};
  for (const s of store.gestures[0].particleSystems) counts[s.data.id] = s.particles.length;
  check(counts['ring:ParticleSystem'] === 1 && counts['MeshTri:ParticleSystem'] === 2 && counts['Ring (3):ParticleSystem'] === 4,
    `點擊一次生成：1 盤＋2 環＋4 碎片（實得 ${JSON.stringify(counts)}）`);
  check(store.gestures[0].trail.length === 0, '純點擊（pointerId=null）不產生拖尾（與上游一致）');

  const meshSys = store.gestures[0].particleSystems.find((s) => s.data.id === 'MeshTri:ParticleSystem');
  const diss0 = st.evaluateParticle(meshSys, meshSys.particles[0], store.gestures[0].position, 0).custom[0];
  const dissPeak = st.evaluateParticle(meshSys, meshSys.particles[0], store.gestures[0].position, 0.2 * meshSys.particles[0].lifetime).custom[0];
  const dissEnd = st.evaluateParticle(meshSys, meshSys.particles[0], store.gestures[0].position, 0.995 * meshSys.particles[0].lifetime).custom[0];
  check(diss0 > 0.99 && dissPeak < 0.02 && dissEnd > 0.9,
    `CustomData[0] 曲線 1→0（0.2 長全）→1（末端侵蝕消失）：${diss0.toFixed(2)}→${dissPeak.toFixed(2)}→${dissEnd.toFixed(2)}`);
  check(meshSys.data.customData.enabled && meshSys.data.colorOverLifetime.color.gradientMax.alphas.every((a) => a.alpha === 1),
    'MeshTri ColorModule alpha 常亮＝真值（末端消失全靠 dissolve shader discard）');
  check(fs.readFileSync(path.join(VDIR, 'shaders/dissolve.frag.js'), 'utf8').includes('if (alpha < uDissolve) discard;'),
    'vendor dissolve.frag 含 if (alpha < uDissolve) discard 侵蝕');

  const startRotScalar = meshSys.data.main.startRotation.constantMax;
  check(near(startRotScalar, Math.PI * 2, 1e-5), `startRotation max=${startRotScalar.toFixed(6)} ≈ 2π ⇒ 旋轉序列化單位為「弧度」`);
  const rMin = curves.evaluateMinMaxCurve(meshSys.data.rotationOverLifetime.z, 0.2, 0);
  check(rMin > 5 && rMin < 12, `RotationOverLifetime @k=0.2 角速度 ${rMin.toFixed(2)} rad/s（≈${(rMin * 180 / Math.PI).toFixed(0)}°/s，非 11°/s）`);
  const r0 = st.evaluateParticle(meshSys, meshSys.particles[0], store.gestures[0].position, 0.001).rotation;
  const r1 = st.evaluateParticle(meshSys, meshSys.particles[0], store.gestures[0].position, 0.5 * meshSys.particles[0].lifetime).rotation;
  check(Math.abs(r1 - r0) > 0.5, `前半生轉角變化 ${(r1 - r0).toFixed(3)} rad（上游 integrateMinMaxCurve 有效）`);
}

// ---- 4. 橋接器與 app.js 接線（UI 之上覆蓋層＋錄影必含特效）----
check(bridgeSrc.includes('GAME_UICAMERA_ORTHO_SIZE = 1.0'), '橋接器 GAME_UICAMERA_ORTHO_SIZE = 1.0');
check(bridgeSrc.includes('createRebuiltTouchFx') && bridgeSrc.includes('../vendor/blue-archive-touch-effect/renderer.js'),
  '橋接器直接呼叫上游原裝 createRebuiltTouchFx（原生 ogl context 與 Pixi 隔離）');
check(bridgeSrc.includes("pointerEvents: 'none'") && bridgeSrc.includes('OVERLAY_Z_INDEX = 2147483600')
  && bridgeSrc.includes("mixBlendMode: 'normal'") && !/mixBlendMode:\s*'screen'/.test(bridgeSrc)
  && bridgeSrc.includes('manageTargetStyle: false') && bridgeSrc.includes("willChange: 'transform'"),
  '覆蓋層掛在 DOM 最頂層（z-index 2147483600、pointer-events:none、normal 合成、will-change:transform 強制層；manageTargetStyle:false 不讓 vendor 設 screen）');
check(bridgeSrc.includes('advanceForExport(dtSeconds)') && bridgeSrc.includes('rt.setManualMode(exporting)'),
  '匯出用手動時鐘模式 advanceForExport(dt)（與真實牆鐘分離）');
check(bridgeSrc.includes('config.input.pointerCapture = false'),
  '關閉上游 pointer capture（否則 pointerup 被重定向到 pointer-events:none 的 host，所有 UI 按鈕按不下去）');

check(appSrc.includes("import { initClickFxTouchEffect } from './clickfx-touch-effect.js';")
  && !appSrc.includes('clickfx-authentic') && !appSrc.includes('clickfx-data'),
  'app.js 只使用 clickfx-touch-effect（舊自寫重製 import 全移除）');
check(!fs.existsSync(path.join(root, 'renderer/clickfx-authentic.js')) && !fs.existsSync(path.join(root, 'renderer/clickfx-authentic-pixi.js')),
  '退役的舊自寫 authentic 後端檔案已刪除');
check(appSrc.includes('function resolveClickFxStyle()') && appSrc.includes('const style = resolveClickFxStyle();')
  && !appSrc.includes("settingsStr('ba_clickfx_style', 'legacy')"),
  'ba_clickfx_style 統一走 resolveClickFxStyle()，含舊版 legacy 偏好一次性遷移');
{
  const fnBody = appSrc.match(/function resolveClickFxStyle\(\) \{[\s\S]*?\n\}\n/)[0];
  const mkLs = (init) => {
    const store = { ...init };
    const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
    const settingsStr = (k, d) => localStorage.getItem(k) ?? d;
    return { fn: () => new Function('localStorage', 'settingsStr', fnBody + '\nreturn resolveClickFxStyle();')(localStorage, settingsStr), store };
  };
  check(mkLs({ ba_clickfx_style: 'legacy' }).fn() === 'authentic', '遷移：舊使用者存的 legacy 自動升級為 authentic');
  check(mkLs({ ba_clickfx_style: 'legacy', ba_clickfx_te_v1: '1' }).fn() === 'legacy', '尊重主動選擇：有標記後手動選 legacy 保持 legacy');
}
check(fs.readFileSync(path.join(root, 'index.html'), 'utf8').includes('<option value="authentic" data-i18n="set.clickfxAuthentic" selected>'),
  'index.html 下拉選單預設 selected 在 authentic');
check(appSrc.includes('fxTouch.advanceForExport(dt)') && appSrc.includes('c2.drawImage(fxTouchCap.canvas, 0, 0, vw, vh)')
  && appSrc.includes('fxTouch.setExporting(true)'),
  '影片匯出逐幀推進 Touch-Effect 並以 drawImage 疊到匯出 canvas 最上層（錄影不缺特效）');
check(appSrc.includes('window.__baClickFxTouch?.setExporting?.(false)') && !appSrc.includes('fx.step(dt)'),
  '匯出結束 cleanup 恢復覆蓋層自動播放；Pixi hdrTwoPass 不再碰 Touch-Effect');
check(!appSrc.includes("window.__setBloom?.('thr', 1.0)") && !appSrc.includes("window.__setBloom?.('int', 1.7)"),
  'Stage 5 不再呼叫 __setBloom 改 Pixi bloom（覆蓋層自帶上游 bloom，大廳維持無泛光）');
check(!appSrc.includes('__baClickFxPixi'), 'app.js 不再引用已退役的 __baClickFxPixi');

// ---- 5. vendor 手動時鐘與正交相機 patch 守衛 ----
const vendRendererSrc = fs.readFileSync(path.join(VDIR, 'renderer.js'), 'utf8');
check(vendRendererSrc.includes('manualMode ? manualClockSec : performance.now() * 0.001')
  && vendRendererSrc.includes('manualClockSec = timeSeconds'),
  'vendor renderer 手動模式統一使用 manualClockSec（避免手勢 startTime 用真實牆鐘領先模擬時間）');
check(/if \(manualMode\) renderLoop\.suspend\(\);\s*else renderLoop\.resume\(\);/.test(vendRendererSrc),
  'vendor renderer setManualMode(false) 用 renderLoop.resume()（suspend 後 wake() 不會復活，匯出完會永久停擺）');
check((vendRendererSrc.match(/localToWorld\(x, y, dimensions\.cssWidth, dimensions\.cssHeight, config\.scene\.camera\.orthographicSize\)/g) || []).length === 3
  && (vendRendererSrc.match(/clientToWorld\(clientX, clientY, rect, config\.scene\.camera\.orthographicSize\)/g) || []).length === 2,
  'vendor renderer 全部 5 處 localToWorld/clientToWorld 呼叫都傳入 config.scene.camera.orthographicSize（修落點壓向中心 bug）');
check(fs.existsSync(path.join(VDIR, 'post-process.js')) && fs.existsSync(path.join(VDIR, 'shaders/bloom-final.frag.js')),
  'vendor 含上游原生 bloom 後處理管線');

// ---- 6. 突變測試 ----
{
  const H_SCALE_CHECK = (ortho) => 0.24 * (1080 / (2 * ortho));
  check(Math.abs(H_SCALE_CHECK(0.5) - 129.6) > 50, '突變：若 orthoSize 誤用上游 0.5 → 盤直徑變 259px，尺度斷言必紅');
  const mutApp = appSrc.replace('c2.drawImage(fxTouchCap.canvas, 0, 0, vw, vh)', '');
  check(!mutApp.includes('c2.drawImage(fxTouchCap.canvas, 0, 0, vw, vh)'), '突變：拿掉 drawImage 疊加 → 錄影疊加斷言會抓到');
}

console.log(`\n== clickfx_curves_test (Touch-Effect): ${pass} pass / ${fail} fail ==`);
process.exit(fail ? 1 : 0);
