#!/usr/bin/env node
// 對拍錄影 v3：offscreen rendering + paint 事件 → ffmpeg rawvideo → lossless VP9。
// 為什麼：x11grab 需要窗口落在 Xvfb，但 Xvfb 無 GPU ⇒ WebGL blocklisted／GPU process 崩；
// capturePage 每幀 ~220ms（4.5fps，時間軸失真）。offscreen paint 每幀由合成器推進，
// 真實時間軸 + GPU 渲染 + 無損 BGRA 直灌 ffmpeg。
//
// 用法：npx electron tests/wo32c_record_idle_v3.cjs
// 輸出：<OUT>/ours_focus_raw.webm（lossless）＋ ours_focus_meta.json
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const W = Number(process.env.W) || 1920;
const H = Number(process.env.H) || 1046;
const REC_S = Number(process.env.REC_S) || 5;
const DELAY_S = Number(process.env.DELAY_S) || 0;   // 進 idle 後再等多久才開錄（抓不同相位）
const FPS = Number(process.env.FPS) || 60;
const MAX_WAIT_S = Number(process.env.MAX_WAIT_S) || 150;
const OUT = process.env.OUT || path.join(os.homedir(), '.cache', 'ba-probe', 'wo32c', 'vidcmp');
let vite = null, win = null, done = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function probeDevUrl(timeout = 1000) {
  return new Promise((resolve) => {
    const req = http.get(DEV_URL, { timeout }, (res) => { res.destroy(); resolve(true); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}
async function ensureVite() {
  if (await probeDevUrl()) return;
  vite = spawn('node', [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('vite 逾時')), 20000);
    const onData = (d) => { if (d.toString().includes('Local:')) { clearTimeout(t); resolve(); } };
    vite.stdout.on('data', onData); vite.stderr.on('data', onData);
    vite.on('exit', () => reject(new Error('vite 退出')));
  });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[rec3] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-rec3'));
// 不 disable GPU：offscreen 與 GPU 加速相容（shared texture 推幀）；
// 上一輪加了之後 WebGL 變軟件路徑，pixi 初始化失敗 ⇒ 輪詢永不超時。

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({
    width: W, height: H, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true },
  });
  await win.loadURL(`${DEV_URL}/index.html#lobby=${LOBBY}&fx=1&autostart=1&LAYOUT=1`);

  // 輪詢等真正進大廳（X11 教訓：不猜固定秒數）
  const POLL = `JSON.stringify({
    layout: (() => { try { const L = window.__layout && window.__layout(); return L && L.lobby ? L.lobby : null; } catch (e) { return 'ERR:' + e.message; } })(),
    baApp: !!window.__baApp, title: document.title,
    bodyClass: document.body ? document.body.className : null,
  })`;
  let lobbyName = null;
  const t0 = Date.now();
  let lastDiag = '';
  while (Date.now() - t0 < MAX_WAIT_S * 1000) {
    lastDiag = await win.webContents.executeJavaScript(POLL, true).catch(e => 'execJS-ERR:' + e.message);
    try {
      const d = JSON.parse(lastDiag);
      // 只認「真的拿到 lobby 名」：ERR:* / null 都繼續輪詢（__layout 在 pixi init 前
      // 調用會拋 app.renderer undefined，那是正常的，等 init 完）。
      if (d.layout && !String(d.layout).startsWith('ERR:')) { lobbyName = d.layout; break; }
    } catch {}
    await sleep(3000);
  }
  if (!lobbyName) { console.log('[rec3] 最後診斷:', lastDiag); return finish(3, '輪詢超時：未進入大廳'); }
  if (!lobbyName) return finish(3, '輪詢超時：未進入大廳');
  console.log('[rec3] 進入大廳:', lobbyName, '@' + Math.round((Date.now() - t0) / 1000) + 's');
  await sleep(17000);   // intro 15.33s＋餘量

  await sleep(DELAY_S * 1000);
  // 專注模式（重試到 'on'）
  let focus = 'no-btn';
  for (let i = 0; i < 5 && focus !== 'on'; i++) {
    focus = await win.webContents.executeJavaScript(
      `(() => { const b = document.getElementById('btnCtlFocus'); if (!b) return 'no-btn'; b.click(); return document.body.classList.contains('focusMode') ? 'on' : 'off'; })()`
    , true).catch(e => 'err:' + e.message);
    if (focus !== 'on') await sleep(2000);
  }
  console.log('[rec3] focus mode →', focus);
  if (focus !== 'on') return finish(4, '專注模式沒開成');
  await sleep(800);

  // ffmpeg rawvideo（bgra）→ lossless VP9
  fs.mkdirSync(OUT, { recursive: true });
  const raw = path.join(OUT, `ours_focus_d${DELAY_S}_${REC_S}s.webm`);
  const ff = spawn('ffmpeg', ['-y', '-v', 'error',
    '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${W}x${H}`, '-r', String(FPS),
    '-i', 'pipe:0', '-c:v', 'libvpx-vp9', '-lossless', '1', '-an', raw],
    { stdio: ['pipe', 'inherit', 'inherit'] });
  let n = 0, err0 = null;
  const tR = Date.now();
  const onPaint = (_e, _dirty, image) => {
    if (done) return;
    if (n === 0) {
      const sz = image.getSize();
      if (sz.width !== W || sz.height !== H) { finish(5, `幀尺寸 ${sz.width}x${sz.height} ≠ ${W}x${H}`); return; }
    }
    const b = image.getBitmap();
    if (b.length >= W * H * 4) {
      // stride 可能大於 w*4：逐行 copy
      const stride = b.length / image.getSize().height;
      if (stride === W * 4) ff.stdin.write(b.subarray(0, W * H * 4));
      else {
        const out = Buffer.allocUnsafe(W * H * 4);
        for (let y = 0; y < H; y++) b.copy(out, y * W * 4, y * stride, y * stride + W * 4);
        ff.stdin.write(out);
      }
      n++;
    }
    if ((Date.now() - tR) >= REC_S * 1000) {
      win.webContents.off('paint', onPaint);
      ff.stdin.end();
    }
  };
  win.webContents.on('paint', onPaint);

  await new Promise((res) => {
    ff.on('exit', res);
    setTimeout(() => { try { ff.stdin.end(); } catch {} }, (REC_S + 15) * 1000);
  });
  const span = Date.now() - tR;
  const meta = { lobby: lobbyName, w: W, h: H, frames: n, span_ms: span,
    avg_fps: n / (span / 1000), focus, rec_s: REC_S, url: `${DEV_URL}/index.html#lobby=${LOBBY}&fx=1&autostart=1&LAYOUT=1` };
  fs.writeFileSync(path.join(OUT, `ours_focus_d${DELAY_S}_${REC_S}s_meta.json`), JSON.stringify(meta, null, 1));
  console.log('[rec3] 完成：', JSON.stringify(meta));
  finish(0);
}).catch((e) => { console.error('[rec3] FATAL', e); finish(1); });
