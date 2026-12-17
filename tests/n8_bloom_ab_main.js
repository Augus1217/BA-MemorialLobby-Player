// N8 亮部光暈 A/B 取樣器：Hanako 大廳，預設(bloom off) vs ?bloomInt=1(bloom on)。
//
// 一次只跑一個 variant（一次一個 Electron 實例，跑完外面 pkill -x electron + pgrep 驗證）。
// 用法：
//   VARIANT=off WAIT_S=25 SETTLE_S=10 DISPLAY=:0 \
//     ./node_modules/.bin/electron tests/n8_bloom_ab_main.js
//   VARIANT=on  ... (同)
// 輸出：OUT/ours_bloom_off.png 或 ours_bloom_on.png（OUT 預設 BA-Agent-Output39/data/prep/n8_vis）
//
// 注意（讀 app.js 得到的限制，見 renderer/app.js:11040-11051、11043）：本專案的 bloom
// 鏈只對 ClickFX 的 HDR rt 生效（prefilter 來源切成 fx.rt()），大廳本體不泛光；
// 所以 ?bloomInt=1 對 idle Hanako 大廳可能完全不改變像素——本探針只如實 capture，
// 是否真的有差異交給 python 分析判定，不在這裡假設。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const VARIANT = process.env.VARIANT === 'on' ? 'on' : 'off';
const WAIT_S = Number(process.env.WAIT_S) || 25;
const SETTLE_S = Number(process.env.SETTLE_S) || 10;
const W = Number(process.env.W) || 960;
const H = Number(process.env.H) || 432;
const OUT = process.env.OUT || path.join(os.homedir(), 'BA-Agent-Output39', 'data', 'prep', 'n8_vis');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let vite = null, win = null, done = false;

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
  if (done) return;
  done = true;
  if (why) console.log(`[n8-${VARIANT}] ${why}`);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}

app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', `ud-n8-bloom-${VARIANT}`));

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  fs.mkdirSync(OUT, { recursive: true });
  win = new BrowserWindow({
    width: W, height: H, show: true, frame: false, useContentSize: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false },
  });
  win.webContents.on('console-message', (_e, _l, msg) => {
    if (msg.includes('[n8]') || msg.includes('[lobby]') || msg.includes('error')) console.log('[console] ' + msg.slice(0, 220));
  });
  // bloomInt 由 app.js:10561-10572 從 location.search + location.hash 解析。
  // on variant 用 query string ?bloomInt=1（hash 前有 ?），off variant 不加 → 預設 int=0。
  const bloomPart = VARIANT === 'on' ? '?bloomInt=1&' : '?';
  const url = `${DEV_URL}/${bloomPart}#lobby=${LOBBY}&autostart=1&vignette=0&fx=0&skipUpdate=1`;
  console.log(`[n8-${VARIANT}] url: ${url} (${W}×${H}, wait=${WAIT_S}s settle=${SETTLE_S}s)`);
  win.loadURL(url);
  await sleep(WAIT_S * 1000);
  // 讓呈現穩定：SETTLE_S 期間不動作，再 capture（SETTLE_S 可為 0）。
  if (SETTLE_S > 0) await sleep(SETTLE_S * 1000);
  try {
    const gate = await win.webContents.executeJavaScript(
      'JSON.stringify({gate: (window.__bloomGate ? window.__bloomGate() : "NO-HOOK"), ' +
      'stats: (window.__hdrStats || null), dims: {w: innerWidth, h: innerHeight, dpr: devicePixelRatio}})');
    console.log(`[n8-${VARIANT}] gate/stats: ${gate}`);
    fs.writeFileSync(path.join(OUT, `ours_bloom_${VARIANT}_debug.json`), gate);
    const img = await win.webContents.capturePage();
    const file = path.join(OUT, `ours_bloom_${VARIANT}.png`);
    fs.writeFileSync(file, img.toPNG());
    console.log(`[n8-${VARIANT}] saved ${file} ${JSON.stringify(img.getSize())}`);
    finish(0);
  } catch (e) {
    finish(2, 'capture 失敗: ' + e.message);
  }
});
