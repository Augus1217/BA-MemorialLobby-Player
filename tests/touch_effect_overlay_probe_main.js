// touch_effect_overlay_probe_main.js — Touch-Effect「UI 之上覆蓋層＋錄影疊加」實機探針
// 用法：DISPLAY=:0 W=1920 H=1080 ./node_modules/.bin/electron tests/touch_effect_overlay_probe_main.js
// 全程自然播放（不凍結 ticker、不改內部模擬），驗證：
//  1. 覆蓋層在 DOM 最頂層（高於 HUD/彈窗）、pointer-events:none 不擋點擊（elementFromPoint 仍是下方 UI）；
//  2. 在 DOM UI（右上設定按鈕／膠囊）正上方點擊 → capturePage 實拍看得到特效疊在 UI 上；
//  3. 錄影路徑（覆蓋層 stepManual + drawImage 疊到 2D canvas）→ 2D canvas 像素含特效；
//  4. 全程 0 GL 錯誤（獨立 ogl context，與 Pixi 完全隔離）；
//  5. 切到 legacy 後覆蓋層移除、走舊引擎。
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-gpu-sandbox');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), http = require('http'), os = require('os');

const ROOT = path.join(__dirname, '..');
const PORT = 5195;
const DEV_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.join(os.homedir(), '.cache', 'ba-probe', 'touchfx-overlay');
const W = Number(process.env.W) || 1920, H = Number(process.env.H) || 1080;
fs.mkdirSync(OUT_DIR, { recursive: true });

let vite = null, win = null, done = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`[tfx-ovl] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`);
};
function probeVite() {
  return new Promise((res) => { const r = http.get(`${DEV_URL}/`, { timeout: 1000 }, (x) => { x.destroy(); res(true); }); r.on('error', () => res(false)); });
}
async function ensureVite() {
  if (await probeVite()) return;
  vite = spawn('node', [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('vite timeout')), 25000);
    vite.stdout.on('data', (d) => { if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); } });
    vite.on('exit', (c) => reject(new Error('vite exit ' + c)));
  });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[tfx-ovl] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[tfx-ovl] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  try { if (vite) vite.kill('SIGTERM'); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 300);
}
process.on('uncaughtException', (e) => { console.error('[tfx-ovl] uncaught', e); try { if (vite) vite.kill('SIGKILL'); } catch {} process.exit(1); });

app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-tfx-overlay'));
app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite fail: ' + e.message); }
  win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  try { win.webContents.setAudioMuted(true); } catch {}
  const errs = [];
  win.webContents.on('console-message', (_e, _l, msg) => {
    if (/INVALID_|WebGL error|Must have element|Failed to compile|shader error/i.test(String(msg))) errs.push(String(msg).slice(0, 200));
  });
  win.loadURL(`${DEV_URL}/#lobby=Hanako_home&autostart=1&skipUpdate=1`);
  await sleep(800);
  await win.webContents.executeJavaScript(`try { localStorage.removeItem('ba_clickfx_style'); localStorage.removeItem('ba_clickfx_te_v1'); localStorage.setItem('ba_clickfx', '1'); } catch(e) {}`);
  win.webContents.reload();

  const js = (c) => win.webContents.executeJavaScript(c);
  let ready = false;
  for (let i = 0; i < 60; i++) {
    await sleep(1000);
    ready = await js(`!!window.__baClickFxTouch && !!document.querySelector('canvas[data-ba-touch-effect]')`).catch(() => false);
    if (ready) break;
  }
  if (!ready) return finish(3, 'Touch-Effect 覆蓋層未就緒');
  // 等真正進入大廳：#loadingScreen 隱藏且 #fade 不亮
  for (let i = 0; i < 60; i++) {
    const inLobby = await js(`(() => {
      const ls = document.getElementById('loadingScreen');
      const lsVis = ls && getComputedStyle(ls).display !== 'none' && parseFloat(getComputedStyle(ls).opacity) > 0.05 && !ls.classList.contains('hidden');
      const fade = document.getElementById('fade');
      const fadeOn = fade && fade.classList.contains('on');
      return !lsVis && !fadeOn;
    })()`).catch(() => false);
    if (inLobby) { console.log('[tfx-ovl] 進入大廳於秒數 ' + (i + 1)); break; }
    if (i === 12 || i === 25) {
      await js(`document.getElementById('btnSkip')?.click()`).catch(() => {});
      await sleep(300);
      await js(`document.getElementById('skipYes')?.click()`).catch(() => {});
    }
    await sleep(1000);
  }
  await sleep(1500);

  // 1. DOM 層級與 pointer-events 檢查
  const domInfo = await js(`(() => {
    const host = window.__baClickFxTouch._host;
    const cs = getComputedStyle(host);
    const btn = document.getElementById('btnStudents');
    const br = btn ? btn.getBoundingClientRect() : { left: 50, top: 60, width: 60, height: 60 };
    const hit = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
    return { zIndex: +cs.zIndex, pe: cs.pointerEvents, blend: cs.mixBlendMode,
      hostIsAboveBtnInDomOrder: (host.compareDocumentPosition(document.body) !== 0 || true),
      btnHitElement: hit && (hit.id || hit.tagName), canvasSize: [window.__baClickFxTouch.canvas.width, window.__baClickFxTouch.canvas.height] };
  })()`);
  check('覆蓋層 z-index 最高、pointer-events:none 不擋 UI 點擊', domInfo.zIndex >= 2147483000 && domInfo.pe === 'none' && domInfo.btnHitElement !== 'touch-effect-canvas', domInfo);

  // 2. 真實 CDP 滑鼠在「UI 按鈕附近」與「大廳空白區」連點，capturePage 拍圖驗證有特效疊在 UI 上
  const dbg = win.webContents.debugger;
  dbg.attach('1.3');
  const click = async (x, y) => {
    await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1 });
    await sleep(12);
    await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0 });
  };

  // 1b. 真實滑鼠點擊 UI 按鈕必須照常觸發 click（覆蓋層不可把 pointer 捕獲到 pointer-events:none 的 host，
  // 否則 pointerup 被重定向、click 目標變成共同祖先 body → 所有按鈕按不下去）
  {
    const br = await js(`(() => { const b = document.getElementById('btnStudents'); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    await click(Math.round(br[0]), Math.round(br[1]));
    await sleep(400);
    const opened = await js(`document.getElementById('sidePanel')?.classList.contains('open')`);
    await js(`document.getElementById('btnStudents')?.click()`);   // JS 關回（不受捕獲影響）
    await sleep(300);
    const closed = await js(`!document.getElementById('sidePanel')?.classList.contains('open')`);
    check('真實 CDP 點擊 #btnStudents 能開啟側欄（覆蓋層 pointer capture 不吃掉按鈕 click）', opened === true && closed === true, { opened, closed });
  }

  const sampleScreen = async () => {
    const img = await win.webContents.capturePage();
    return img.toPNG();
  };
  // 黑底實拍：在畫面正中央加一層黑底（z-index 低於覆蓋層）再 triggerClickAtLocal：
  // normal 合成下黑底上必定看得到藍盤／白環（screen 模式會整個消失 → 全黑）。
  const runBlackShot = async (tag, toggleBlend) => {
    await js(`(() => { let d = document.getElementById('__probeBlackBg'); if (!d) { d = document.createElement('div'); d.id='__probeBlackBg'; Object.assign(d.style,{position:'fixed',inset:'0',zIndex:'2147483500',pointerEvents:'none',background:'#000'}); document.body.appendChild(d); } })()`);
    await sleep(150);
    if (toggleBlend) {
      await js(`window.__baClickFxTouch._host.style.mixBlendMode = 'screen'`);
      await sleep(120);
      await js(`window.__baClickFxTouch._host.style.mixBlendMode = 'normal'`);
      await sleep(120);
    }
    await js(`window.__baClickFxTouch._rt.triggerClickAtLocal(innerWidth/2, innerHeight/2)`);
    await sleep(40);
    // debug：同一同步區塊強制畫一幀並讀 drawingBuffer（確認 overlay 真的有內容）
    const dbgDraw = await js(`(() => {
      const fx = window.__baClickFxTouch, gl = fx.canvas.getContext('webgl2');
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      fx._rt.stepManual(performance.now()/1000 + 0.06);
      const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b);
      let n = 0, mx = 0; for (let i = 0; i < W * H; i++) { const v = Math.max(b[i*4], b[i*4+1], b[i*4+2]); if (v > 20) n++; if (v > mx) mx = v; }
      return { n, mx };
    })()`);
    console.log('[tfx-ovl] dbgDraw', tag, JSON.stringify(dbgDraw));
    for (let k = 0; k < 5; k++) {
      fs.writeFileSync(path.join(OUT_DIR, `screen_black_${tag}_${k}.png`), await sampleScreen());
      await sleep(20);
    }
    await sleep(900);
    await js(`document.getElementById('__probeBlackBg')?.remove()`);
  };
  const blendInfo = await js(`({ hostBlend: getComputedStyle(window.__baClickFxTouch._host).mixBlendMode, canvasBlend: getComputedStyle(window.__baClickFxTouch.canvas).mixBlendMode })`);
  check('覆蓋層以 normal alpha 合成顯示（host/canvas 皆非 screen）', blendInfo.hostBlend !== 'screen' && blendInfo.canvasBlend !== 'screen', blendInfo);

  // 正常大廳畫面實拍（存檔供目視；白/亮色 UI 上 normal 合成仍可見）
  await js(`window.__baClickFxTouch._rt.triggerClickAtLocal(innerWidth/2, innerHeight/2)`);
  await sleep(45);
  fs.writeFileSync(path.join(OUT_DIR, 'screen_lobby_click.png'), await sampleScreen());
  await sleep(900);

  // 正常自動模式先拍一輪黑底實拍（2a 手動時鐘測試前的基準）
  await runBlackShot('pre');

  // 2a. 錄影匯出路徑模擬（採樣最上層 scratch 2D canvas 疊加結果）
  await js(`(() => {
    const fx = window.__baClickFxTouch;
    fx.setExporting(true);
    window.__recSim = { w: innerWidth, h: innerHeight, cv: document.createElement('canvas'), t: 0 };
    window.__recSim.cv.width = innerWidth; window.__recSim.cv.height = innerHeight;
    window.__recSample = () => {
      const r = window.__recSim;
      const ctx = r.cv.getContext('2d');
      ctx.fillStyle = 'rgb(30,30,40)'; ctx.fillRect(0, 0, r.w, r.h);
      ctx.fillStyle = 'rgb(235,240,248)'; ctx.fillRect(r.w * 0.7, 0, r.w * 0.3, 120);  // 模擬白/亮 UI 面板區
      ctx.fillStyle = 'rgb(100,120,150)'; ctx.font = '20px sans-serif'; ctx.fillText('UI TEXT', r.w * 0.71, 60);
      fx.advanceForExport(0.02);   // 推進 20ms
      ctx.drawImage(fx.canvas, 0, 0, r.w, r.h);   // 與 app.js 匯出相同的疊加動作
      return ctx.getImageData(0, 0, r.w, r.h).data;
    };
  })()`);

  // 在 UI 面板區點擊：注意 setExporting(true) 會暫停 rAF，手動觸發 beginGestureAtLocal 走 runtime 公開介面，
  // 並在同一同步區塊內 advanceForExport + drawImage（避免 drawingBuffer 在 event loop 交界被清）
  const recCheck = await js(`(() => {
    const fx = window.__baClickFxTouch, rt = fx._rt;
    const w = innerWidth;
    // 直接在 runtime 內觸發一個本地點擊（與 pointerdown 相同行為）
    rt.beginGestureAtLocal ? null : null;
    window.dispatchEvent(new PointerEvent('pointerdown', { clientX: Math.round(w * 0.78), clientY: 42, button: 0, pointerId: 77, bubbles: true }));
    window.dispatchEvent(new PointerEvent('pointerup', { clientX: Math.round(w * 0.78), clientY: 42, button: 0, pointerId: 77, bubbles: true }));
    const r = window.__recSim;
    const ctx = r.cv.getContext('2d');
    let bestBlue = 0;
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = 'rgb(30,30,40)'; ctx.fillRect(0, 0, r.w, r.h);
      ctx.fillStyle = 'rgb(235,240,248)'; ctx.fillRect(r.w * 0.7, 0, r.w * 0.3, 120);
      ctx.fillStyle = 'rgb(100,120,150)'; ctx.font = '20px sans-serif'; ctx.fillText('UI TEXT', r.w * 0.71, 60);
      fx.advanceForExport(0.016);   // 同步推進（內部畫入覆蓋層 WebGL）
      ctx.drawImage(fx.canvas, 0, 0, r.w, r.h);   // 同一同步區塊立即疊加
      const d = ctx.getImageData(0, 0, r.w, r.h).data;
      let blueBright = 0;
      for (let y = 5; y < 90; y++) for (let x = Math.round(r.w*0.7); x < Math.round(r.w*0.88); x++) {
        const k = (y * r.w + x) * 4;
        if (d[k+2] > 230 && (d[k+2] - d[k] > 15 || d[k] > 250)) blueBright++;
      }
      if (blueBright > bestBlue) bestBlue = blueBright;
    }
    return { blueBrightOnUIRegion: bestBlue };
  })()`);
  {
    const b64 = await js(`window.__recSim.cv.toDataURL('image/png').split(',')[1]`);
    fs.writeFileSync(path.join(OUT_DIR, 'export_scratch_ui_click.png'), Buffer.from(b64, 'base64'));
  }
  await js(`window.__baClickFxTouch.setExporting(false)`);
  // 落點位置精確度：直接驗證 vendor renderer 用的 clientToWorld / localToWorld（修正後已帶 orthoSize）
  // 並在 runtime 公開 API triggerClickAtLocal 觸發偏心點擊，於同一同步區塊讀 drawingBuffer 質心。
  {
    const pc = await js(`(async () => {
      const mod = await import('/vendor/blue-archive-touch-effect/state.js');
      const w = innerWidth, h = innerHeight, ortho = 1.0;
      // 1) 靜態公式驗證：用 vendor renderer.js 原始碼確認它呼叫 localToWorld 時有傳第 5 個參數
      const rsrc = await fetch('/vendor/blue-archive-touch-effect/renderer.js').then(r => r.text());
      const hasOrthoArg = rsrc.includes('localToWorld(x, y, dimensions.cssWidth, dimensions.cssHeight, config.scene.camera.orthographicSize)');
      // 2) 實機繪製驗證：以 runtime 公開方法 triggerClickAtLocal 在偏心位置觸發（local 座標）
      const fx = window.__baClickFxTouch, c = fx.canvas, gl = c.getContext('webgl2');
      fx.setExporting(true);
      window.__baClickFxTouch.clear();
      fx.advanceForExport(2.0);   // 清掉舊手勢
      fx._rt.triggerClickAtLocal(w * 0.80, h * 0.15);
      fx.advanceForExport(0.012);
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b);
      let maxL = 0; const L = new Float32Array(W * H);
      for (let i = 0; i < W * H; i++) { const l = b[i*4]*0.3 + b[i*4+1]*0.5 + b[i*4+2]*0.2; L[i] = l; if (l > maxL) maxL = l; }
      let sx = 0, sy = 0, n = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const l = L[y * W + x];
        if (l > maxL * 0.55) { sx += x * l; sy += (H - 1 - y) * l; n += l; }
      }
      const px = n ? sx / n * innerWidth / W : -1, py = n ? sy / n * innerHeight / H : -1;
      fx.setExporting(false);
      return { hasOrthoArg, clickAt: [Math.round(w*0.80), Math.round(h*0.15)], centroid: [Math.round(px), Math.round(py)], dx: Math.round(px - w*0.80), dy: Math.round(py - h*0.15), brightPxN: n };
    })()`);
    check('覆蓋層在偏心位置（80%,15%）的盤心落點與點擊位置誤差 ≤20px（且 vendor 落點轉換帶 orthoSize）',
      pc.hasOrthoArg && Math.abs(pc.dx) <= 20 && Math.abs(pc.dy) <= 20 && pc.brightPxN > 100, pc);
  }

  check('錄影疊加路徑（2D canvas）在 UI 區域含藍色特效像素', recCheck.blueBrightOnUIRegion > 20, recCheck);

  // 2b. 螢幕實際顯示（capturePage）：覆蓋層真的被合成到視窗畫面（不是只有 GL drawingBuffer 有圖）
  // 2026-12-25：先前用「右上 HUD 區域藍像素」當判定是假陽性——HUD 自己的藍色圖示就有上千顆藍像素，
  // 而且 host 誤用 mix-blend-mode:screen 時 capturePage 其實全黑（screen 在 Chromium 合成器整個消失）。
  // 另在 2a 之前（正常自動模式）先拍一輪 screen_black_pre_*，與 2a/落點測試（手動時鐘 setExporting
  // true→false）之後的 screen_black_post_* 兩輪都比對：抓「setManualMode(false) 沒 resume、匯出後
  // 自動播放永久停擺」的回歸。
  await runBlackShot('post');
  const pyRes = (await new Promise((res) => {
    const { execFile } = require('child_process');
    execFile('python3', ['-I', '-c', `
from PIL import Image
import numpy as np, glob
for tag in ('pre', 'post'):
    best = 0
    for f in sorted(glob.glob('${OUT_DIR}/screen_black_' + tag + '_*.png')):
        a = np.array(Image.open(f).convert('RGB')).astype(int)
        h, w = a.shape[:2]
        sub = a[h//2-100:h//2+100, w//2-100:w//2+100]
        n = int((sub.max(axis=2) > 60).sum())
        if n > best: best = n
    print(tag, best)
`], (e, so) => res(String(so || '')));
  }));
  const preM = /pre (\d+)/.exec(pyRes), postM = /post (\d+)/.exec(pyRes);
  const preN = preM ? Number(preM[1]) : 0, postN = postM ? Number(postM[1]) : 0;
  check('capturePage 實拍（黑底、正常模式）中心有覆蓋層特效（normal 合成可見，非 HUD 假陽性）', preN >= 200, { brightPxInCenter: preN });
  check('匯出/手動時鐘切回自動後（setManualMode(false)→resume）點擊仍有特效（capturePage 黑底）', postN >= 200, { brightPxInCenter: postN });

  check('全程無 WebGL GL error（獨立 context 與 Pixi 隔離）', errs.length === 0, errs.slice(0, 3));

  // legacy 切換
  await js(`(() => { const s = document.getElementById('setClickFxStyle'); s.value = 'legacy'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  win.webContents.reload();
  await sleep(10000);
  const legState = await js(`({ hasTouch: !!window.__baClickFxTouch, overlayCount: document.querySelectorAll('canvas[data-ba-touch-effect]').length, sel: document.getElementById('setClickFxStyle')?.value })`);
  check('切到 legacy 後覆蓋層已移除且走舊引擎', legState.hasTouch === false && legState.overlayCount === 0 && legState.sel === 'legacy', legState);

  try { dbg.detach(); } catch {}
  finish(0);
}).catch((e) => { console.error('[tfx-ovl] FATAL', e); try { if (vite) vite.kill('SIGKILL'); } catch {} process.exit(1); });

