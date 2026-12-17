#!/usr/bin/env node
// 對拍錄影：idle 期連續 capturePage 抓 PNG 序列（無損像素），供 ffmpeg 拼成 5s 片段。
// 用法：
//   LOBBY=Hanako_home W=1920 H=1046 HUD=0 WAIT_S=20 FRAMES=150 \
//     xvfb-run -a npx electron tests/wo32c_record_idle.cjs
// 輸出：<OUT>/f_%04d.png + record_meta.json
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
const N = Number(process.env.N || process.env.FRAMES) || 150;   // 150 幀 ≈ 5s @30fps
const WAIT_S = Number(process.env.WAIT_S) || 20;                // 等 intro（15.33s）結束＋餘裕
const HUD = process.env.HUD === '0' ? '&hud=0' : '';
const OUT = process.env.OUT || path.join(os.homedir(), '.cache', 'ba-probe', 'wo32c', 'vidcmp', 'ours');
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
  if (why) console.log('[rec] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-rec'));

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  fs.mkdirSync(OUT, { recursive: true });
  win = new BrowserWindow({ width: W, height: H, show: true, useContentSize: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true } });
  const url = `${DEV_URL}/index.html#lobby=${LOBBY}&fx=1&autostart=1${HUD}`;
  // hud=0 在 renderer 沒有 consumer（grep 證實）⇒ 真正的隱藏由錄影器自己做：
  // 注入 CSS 蓋掉 UI chrome（#hud 上列／#btnStudents 浮動鈕／#sidePanel 側欄）。
  // 只動測試工具，不碰產品碼；letterbox lb* 是佈局不是 HUD，維持原樣。
  // ⚠️ app.js:8204 開機會「拿不到快取 → location.reload() 一次」，會把注入的樣式
  // 連同文件一起清掉 ⇒ 掛 did-finish-load 每次重載後自動補打＋錄製中每 10 幀守門。
  const HIDE_CSS = '#hud,#btnStudents,#sidePanel{display:none!important}';
  let hudReinjects = 0;
  const hudState = () => win.webContents.executeJavaScript(`(() => {
    return ['#hud','#btnStudents','#sidePanel'].map((x) => {
      const el = document.querySelector(x);
      if (!el) return x + ':absent';
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return x + ':' + cs.display + '/' + (r.width | 0) + 'x' + (r.height | 0);
    }).join(' ');
  })()`);
  const hudAllHidden = () => win.webContents.executeJavaScript(
    `['#hud','#btnStudents','#sidePanel'].every((x) => {` +
    ` const el = document.querySelector(x); return !el || getComputedStyle(el).display === 'none'; })`);
  const hudInject = async () => {
    await win.webContents.executeJavaScript(
      `(() => { if (document.getElementById('ba-rec-hide-hud')) return;` +
      ` const s = document.createElement('style'); s.id = 'ba-rec-hide-hud';` +
      ` s.textContent = ${JSON.stringify(HIDE_CSS)}; document.head.appendChild(s); })()`);
  };
  if (HUD) win.webContents.on('did-finish-load', () => { hudInject().catch(() => {}); });
  await win.loadURL(url);
  if (HUD) {
    await hudInject();
    console.log('[rec] HUD 已注入隱藏樣式：' + await hudState());
  }
  console.log('[rec] 等待 intro 完成 ' + WAIT_S + 's …');
  await sleep(WAIT_S * 1000);
  if (HUD) {
    if (!(await hudAllHidden())) {
      await hudInject(); hudReinjects++;
      console.log('[rec] HUD 被頁面重載清掉，已重新注入：' + await hudState());
    }
    console.log('[rec] 開錄前複查：' + await hudState());
  }

  const times = [];
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    if (HUD && i % 10 === 0 && !(await hudAllHidden())) {
      await hudInject(); hudReinjects++;
    }
    const img = await win.webContents.capturePage();
    const buf = img.toPNG();
    fs.writeFileSync(path.join(OUT, 'f_' + String(i).padStart(4, '0') + '.png'), buf);
    times.push(Date.now() - t0);
  }
  const dur = times[times.length - 1];
  const fps = N / (dur / 1000);
  fs.writeFileSync(path.join(OUT, 'record_meta.json'), JSON.stringify({
    lobby: LOBBY, w: W, h: H, frames: N, span_ms: dur, avg_fps: fps,
    url, wait_s: WAIT_S, hud: HUD || '(預設)', hud_reinjects: hudReinjects,
  }, null, 1));
  console.log('[rec] 完成：' + N + ' 幀 / ' + dur + 'ms ≈ ' + fps.toFixed(2) + ' fps → ' + OUT);
  finish(0);
}).catch((e) => { console.error('[rec] FATAL', e); finish(1); });
