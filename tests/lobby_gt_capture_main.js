// 對拍用擷取器：以指定解析度渲染某廳，存 PNG 供與遊戲錄影逐幀比對。
//
// 為什麼需要（2026-10-31）：粒子層的驗收一直是「有亮像素」而不是「跟遊戲一樣」。
// 使用者提供了一段遊戲 Hanako 大廳錄影（1920×1046），這支探針用**同樣的像素尺寸**
// 與**同樣的 idle 狀態**抓我們的畫面，兩張圖就能比。
//
// 用法：
//   LOBBY=Hanako_home W=1920 H=1046 N=3 WAIT_S=22 \
//     xvfb-run -a npx electron tests/lobby_gt_capture_main.js
// 輸出：~/.cache/ba-probe/gt/ours_<i>.png（＋ours_debug.json）
//   HUD=0 會把 UI 收起來（只留渲染），方便與遊戲畫面直接相減。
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
const N = Number(process.env.N) || 3;
const WAIT_S = Number(process.env.WAIT_S) || 22;
const GAP_MS = Number(process.env.GAP_MS) || 1200;
const HUD = process.env.HUD === '0' ? '&hud=0' : '';
const OUT = process.env.OUT || path.join(os.homedir(), '.cache', 'ba-probe', 'gt');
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
  if (why) console.log('[gt] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-gt'));

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  fs.mkdirSync(OUT, { recursive: true });
  win = new BrowserWindow({
    width: W, height: H, show: true, frame: false, useContentSize: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false },
  });
  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1${HUD}`;
  console.log(`[gt] ${url}（${W}×${H}）`);
  win.loadURL(url);
  await sleep(400);
  win.webContents.reload();
  await sleep(WAIT_S * 1000);
  const dims = await win.webContents.executeJavaScript(
    'JSON.stringify({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio })');
  console.log('[gt] 內容尺寸', dims);
  for (let i = 0; i < N; i++) {
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, `ours_${i}.png`);
    fs.writeFileSync(f, img.toPNG());
    console.log(`[gt] ${f} ${JSON.stringify(img.getSize())}`);
    await sleep(GAP_MS);
  }
  const dbg = await win.webContents.executeJavaScript(
    'JSON.stringify({ stats: window.__dsfxStats || null, sys: window.__particleSystemsRef ? window.__particleSystemsRef() : null })');
  fs.writeFileSync(path.join(OUT, 'ours_debug.json'), dbg || 'null');
  console.log('[gt] debug →', path.join(OUT, 'ours_debug.json'));
  finish(0);
});
