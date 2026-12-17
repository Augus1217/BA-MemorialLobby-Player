#!/usr/bin/env node
// 對拍錄影 v2：真實時間軸（x11grab 錄 Xvfb 屏）＋專注模式（無 HUD）。
// 用法（需自行先起 Xvfb :99 1920x1046）：
//   DISPLAY=:99 xvfb-run -a npx electron tests/wo32c_record_idle_v2.cjs
//   另一個 shell：DISPLAY=:99 ffmpeg -f x11grab ... （由本腳本內 spawn）
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

const ROOT = path.join(__dirname, '..');
const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const W = Number(process.env.W) || 1920;
const H = Number(process.env.H) || 1046;
const WAIT_S = Number(process.env.WAIT_S) || 15;     // 啟動頁起算的基礎等待（之後靠輪詢）
const MAX_WAIT_S = Number(process.env.MAX_WAIT_S) || 150;  // 輪詢上限
const REC_S = Number(process.env.REC_S) || 5;
const OUT = process.env.OUT || path.join(os.homedir(), '.cache', 'ba-probe', 'wo32c', 'vidcmp');
let vite = null, win = null, ff = null, done = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function probeDevUrl(timeout = 1000) {
  return new Promise((resolve) => {
    const req = http.get(DEV_URL, { timeout }, (res) => { res.destroy(); resolve(true); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}
const http = require('http');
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
  if (why) console.log('[rec2] ' + why);
  try { ff && ff.kill('SIGINT'); } catch {}
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-rec2'));

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ x: 0, y: 0, width: W, height: H, show: true, useContentSize: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true } });
  await win.loadURL(`${DEV_URL}/index.html#lobby=${LOBBY}&fx=1&autostart=1&LAYOUT=1`);
  await sleep(WAIT_S * 1000);

  // 輪詢等「真正進入大廳」（__layout 出現且 lobby 正確）——不猜固定秒數：
  // X11 軟渲染下「檢查更新中」可能卡遠超固定等待。
  const POLL = `(() => {
    try { const L = window.__layout && window.__layout(); return L && L.lobby ? L.lobby : null; }
    catch { return null; }
  })()`;
  let lobbyName = null;
  const t0 = Date.now();
  while (Date.now() - t0 < MAX_WAIT_S * 1000) {
    lobbyName = await win.webContents.executeJavaScript(POLL, true).catch(() => null);
    if (lobbyName) break;
    await sleep(3000);
  }
  if (!lobbyName) return finish(3, '輪詢超時：未進入大廳');
  console.log('[rec2] 進入大廳:', lobbyName, '@' + Math.round((Date.now() - t0) / 1000) + 's');
  // intro（Start_Idle_01）15.33s，留餘量
  await sleep(17000);

  // 專注模式：點應用自己的按鈕（body.focusMode 隱藏 #hud/側欄/設定），驗證真上 class
  let focus = 'no-btn';
  for (let i = 0; i < 5 && focus !== 'on'; i++) {
    focus = await win.webContents.executeJavaScript(
      `(() => { const b = document.getElementById('btnCtlFocus'); if (!b) return 'no-btn'; b.click(); return document.body.classList.contains('focusMode') ? 'on' : 'off'; })()`
    , true).catch(e => 'err:' + e.message);
    if (focus !== 'on') await sleep(2000);
  }
  console.log('[rec2] focus mode →', focus);
  if (focus !== 'on') return finish(4, '專注模式沒開成');
  await sleep(800);   // 等 CSS 過渡

  // x11grab 錄屏：真實時間軸、真實 fps。lossless VP9（交付檔）
  const raw = path.join(OUT, 'ours_focus_raw.webm');
  fs.mkdirSync(OUT, { recursive: true });
  ff = spawn('ffmpeg', ['-y', '-v', 'error',
    '-f', 'x11grab', '-video_size', `${W}x${H}`, '-framerate', '30', '-i', ':99.0+0,0',
    '-t', String(REC_S), '-c:v', 'libvpx-vp9', '-lossless', '1', '-an', raw],
    { stdio: ['ignore', 'inherit', 'inherit'] });
  await new Promise((res) => ff.on('exit', res));
  console.log('[rec2] 錄完 →', raw);
  finish(0);
}).catch((e) => { console.error('[rec2] FATAL', e); finish(1); });
