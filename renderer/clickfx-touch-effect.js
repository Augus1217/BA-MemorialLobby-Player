// clickfx-touch-effect.js — BA UI 觸控特效「原版重製」整包 Touch-Effect（UI 之上覆蓋層）
// ═══════════════════════════════════════════════════════════════════════════
// 使用者定案（2026-12-25）：「整包換」Touch-Effect，且「點擊特效的圖層要在 UI 之上」，
// 錄影匯出也不得缺特效。
//
// 實作方式：
//  - 直接呼叫上游原裝 `createRebuiltTouchFx`（vendor/blue-archive-touch-effect/renderer.js）：
//    原生 ogl.Renderer（自己的 WebGL2 context，與 Pixi 主畫面完全隔離，零 GL 狀態污染）、
//    上游模擬（state.js）、材質 shader（含 TriangleDissolve discard、AlphaBlendAdd、原 Cylinder002 mesh）、
//    上游 MXFinalBloomRebuilt 後處理（post-process.js，Threshold 1.0 / Intensity 1.7）。
//  - 相機正交半高使用遊戲 level1 `UICamera.orthographicSize = 1.0`（上游展示場景為 0.5）。
//    vendor 的 state.js localToWorld 與 shaders 的 uOrthoSize 皆以 1.0 計算 → 1080p 盤直徑 129.6px。
//  - 覆蓋層掛在 `<body>` 最頂層（z-index: 2147483600，pointer-events: none）。
//    ⚠ 2026-12-25：不可用 CSS `mix-blend-mode: screen`——實機探針證實 Chromium/Electron 的
//    合成器在 fixed + 超高 z-index 的覆蓋層上會讓 screen 混合整個不顯示（capturePage 全黑）。
//    改走正常 alpha 合成：上游 copy.frag 已把 alpha 設成 max(r,g,b)（非預乘 RGB 配
//    premultipliedAlpha canvas），在 normal 合成下等效於遊戲的 AlphaBlendAdd（src + dst*(1-a)），
//    黑底上顏色與上游展示頁一致，亮色 UI 上也可見。manageTargetStyle:false 阻止 vendor
//    把 host 的 mix-blend-mode 強制改回 screen。
//  - 錄影匯出：匯出是逐幀抓 Pixi 畫布（app.render() → gl.readPixels），DOM 覆蓋層不在其中。
//    匯出期間由 app.js 呼叫 setExporting(true)，改以影片 dt 呼叫 advanceForExport(dt) 推進，
//    並把覆蓋層 `<canvas>` 以 `drawImage` 疊到匯出 scratch 2D canvas 最上層。

import { createRebuiltTouchFx } from '../vendor/blue-archive-touch-effect/renderer.js';
import { createRebuiltTouchFxConfig } from '../vendor/blue-archive-touch-effect/config.js';

export const GAME_UICAMERA_ORTHO_SIZE = 1.0;
const OVERLAY_Z_INDEX = 2147483600;

export async function initClickFxTouchEffect({ app } = {}) {
  if (window.__baClickFxTouch) return window.__baClickFxTouch;
  if (typeof document === 'undefined' || !app) return null;

  document.querySelectorAll('canvas[data-ba-touch-effect]').forEach((c) => {
    try { c.remove(); } catch {}
  });
  document.querySelectorAll('[data-ba-touch-effect-host]').forEach((c) => {
    try { c.remove(); } catch {}
  });

  const host = document.createElement('div');
  host.dataset.baTouchEffectHost = '1';
  Object.assign(host.style, {
    position: 'fixed', inset: '0', width: '100vw', height: '100vh',
    pointerEvents: 'none', zIndex: String(OVERLAY_Z_INDEX),
    mixBlendMode: 'normal', overflow: 'hidden',
    // Chromium 合成器：fixed + 超高 z-index + 初始 mix-blend-mode:normal 的覆蓋層不會被合成進畫面
    // （capturePage 全黑；要對 host 做過一次 style 變更／層提升才會出現）。will-change:transform
    // 強制建立 composited layer，實機 probe 逐變體驗證（無此項=0 像素，有=14k+ 亮像素）。
    willChange: 'transform',
  });
  document.body.appendChild(host);

  const config = createRebuiltTouchFxConfig();
  config.scene.camera.orthographicSize = GAME_UICAMERA_ORTHO_SIZE;
  config.performance.maxFps = 'display';
  // 2026-12-25：不可讓上游 input-controller 把 pointer 捕獲到覆蓋層 host。
  // host 是 pointer-events:none 的 fixed 層；pointerdown 時 setPointerCapture(host) 會把後續
  // pointerup 重定向到 host，click 的目標變成共同祖先 body → 所有 UI 按鈕都按不下去
  // （實機 probe：CDP 點 #btnStudents 側欄不開；關閉捕獲後正常）。
  // 事件本來就綁在 window（listenTarget），視窗內拖曳不需 capture。
  config.input.pointerCapture = false;

  const rt = createRebuiltTouchFx({
    target: host,
    listenTarget: window,
    autoBindPointer: true,
    manageTargetStyle: false,   // 不讓 vendor 把 host 設成 mix-blend-mode:screen（實機上會整個消失）
    config,
  });
  Object.assign(rt.canvas.style, {
    position: 'fixed', inset: '0', width: '100vw', height: '100vh',
    pointerEvents: 'none', mixBlendMode: 'normal', zIndex: '0',
  });
  rt.canvas.setAttribute('data-ba-touch-effect', '1');

  let exporting = false;
  let exportSimTime = performance.now() / 1000;

  const handle = {
    kind: 'touch-effect',
    canvas: rt.canvas,
    // 供 app.js／探針判斷是否有內容（匯出以繪圖更新即知，平常 DOM 疊加不需要 Pixi bloom）
    hasContent: () => false,
    hasActive: () => false,
    setExporting(on) {
      exporting = !!on;
      rt.setManualMode(exporting);
      if (exporting) exportSimTime = performance.now() / 1000;
    },
    advanceForExport(dtSeconds) {
      if (!exporting) return false;
      const dt = Math.max(0, Number(dtSeconds) || 0);
      exportSimTime += dt;
      // drawFrame 內部以 timeSeconds - instance.startTime 計算 age；stepManual 直接設絕對時間
      return rt.stepManual(exportSimTime);
    },
    getSimTime: () => exportSimTime,
    clear() {
      rt.endAllGestures();
      if (exporting) {
        exportSimTime += 1.5;
        rt.stepManual(exportSimTime);
      } else {
        const gl = rt.canvas.getContext('webgl2') || rt.canvas.getContext('webgl');
        if (gl) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
      }
    },
    resize() { rt.resize(); },
    destroy() {
      try { rt.dispose(); } catch {}
      try { window.removeEventListener('resize', onResize); } catch {}
      try { host.remove(); } catch {}
      if (window.__baClickFxTouch === handle) delete window.__baClickFxTouch;
    },
    _config: config,
    _rt: rt,
    _host: host,
  };

  const onResize = () => { try { rt.resize(); } catch {} };
  window.addEventListener('resize', onResize, { passive: true });
  window.__baClickFxTouch = handle;
  return handle;
}
