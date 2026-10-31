// UI 主題探針（2026-10-30）：把 HUD／設定面板／匯出面板／確認對話框各拍一張，
// 供「BA 官方 UI 主題層」目視驗收與日後回歸。輸出到 ~/.cache/ba-probe/ui_theme/。
// 用法：DISPLAY=:0 LOBBY=Hanako_home WAIT_S=40 ./node_modules/.bin/electron tests/ui_theme_probe_main.js
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const WAIT_S = Number(process.env.WAIT_S) || 40;
const IDLE_S = Number(process.env.IDLE_S) || 20;
const OUT = path.join(require('os').homedir(), '.cache', 'ba-probe', 'ui_theme');
const W = 1600, H = 900;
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
  vite = spawn('node', [path.join(__dirname, '..', 'node_modules', 'vite', 'bin', 'vite.js')],
    { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('vite 逾時')), 20000);
    const onData = (d) => { if (d.toString().includes('Local:')) { clearTimeout(t); resolve(); } };
    vite.stdout.on('data', onData); vite.stderr.on('data', onData);
    vite.on('exit', () => reject(new Error('vite 退出')));
  });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[ui] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', require('path').join(require('os').homedir(), '.cache', 'ba-probe', 'ud-ui-theme'));

async function shot(name) {
  const img = await win.webContents.capturePage();
  const fn = path.join(OUT, name + '.png');
  fs.writeFileSync(fn, img.toPNG());
  console.log('[ui] 拍下', fn);
}

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  fs.mkdirSync(OUT, { recursive: true });
  win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true,
                            webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3 && !/Content Security Policy|data:image\/png/.test(message)) errors.push(message.slice(0, 160));
  });

  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1`;
  win.loadURL(url);
  await sleep(400);
  win.webContents.reload();

  // 等就緒（canvas + 粒子系統）
  const t0 = Date.now();
  let ready = false;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await sleep(1000);
    const ok = await win.webContents.executeJavaScript(
      `!!(window.__particleDebug && (() => { const d = window.__particleDebug();
         return (d.stars.length + d.others.length) > 0; })())`);
    if (ok) { ready = true; break; }
  }
  console.log('[ui] 就緒=' + ready);
  await sleep(IDLE_S * 1000);

  // 1) HUD（滑鼠移入才顯示控制列 → 先移到畫面中央再等）
  win.webContents.sendInputEvent({ type: 'mouseMove', x: W / 2, y: H / 2 });
  await sleep(1200);
  await shot('01_hud');

  // 2) 設定面板
  await win.webContents.executeJavaScript(`document.getElementById('btnCtlSettings')?.click()`);
  await sleep(900);
  await shot('02_settings');
  const tabs = ['setTabBtnWall', 'setTabBtnSpace'];
  for (const t of tabs) {
    await win.webContents.executeJavaScript(`document.getElementById('${t}')?.click()`);
    await sleep(600);
    await shot('03_' + t);
  }
  await win.webContents.executeJavaScript(`document.getElementById('setTabBtnMain')?.click()`);
  await sleep(400);
  await win.webContents.executeJavaScript(`document.getElementById('setClose')?.click()`);
  await sleep(500);

  // 3) 匯出面板
  await win.webContents.executeJavaScript(`document.getElementById('btnCtlExport')?.click()`);
  await sleep(900);
  await shot('04_export');
  await win.webContents.executeJavaScript(`document.getElementById('expCancel')?.click()`);
  await sleep(500);

  // 4) 學生側欄
  await win.webContents.executeJavaScript(`document.getElementById('btnStudents')?.click()`);
  await sleep(900);
  await shot('05_sidebar');

  console.log('[ui] console 錯誤:', errors.length ? errors.join(' | ') : '無');
  finish(0);
});
