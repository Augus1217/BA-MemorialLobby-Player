// bone_motion_probe_main.js — 量 All_Layer 骨骼/粒子層在 idle 的實際位移
// 用法：LOBBY=Hanako_home DISPLAY=:0 npx electron tests/bone_motion_probe_main.js
// 輸出：每 100ms 一筆 allLayerBone/spineOrigin，最後 SUMMARY_JSON（dx/dy/路徑長）。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const WAIT_S = Number(process.env.WAIT_S) || 30;
const SETTLE_S = Number(process.env.SETTLE_S) || 12;
const DURATION_S = Number(process.env.DURATION_S) || 3;
let vite = null, win = null, done = false;
function finish(code, summary) {
  if (done) return; done = true;
  if (summary) console.log('SUMMARY_JSON ' + JSON.stringify(summary));
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'bone-motion'));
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
    const t = setTimeout(() => reject(new Error('vite timeout')), 20000);
    const onData = (d) => { if (d.toString().includes('Local:')) { clearTimeout(t); resolve(); } };
    vite.stdout.on('data', onData); vite.stderr.on('data', onData);
    vite.on('exit', () => reject(new Error('vite exit')));
  });
}
app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, { status: 'FAIL', note: 'vite: ' + e.message }); }
  win = new BrowserWindow({ width: 1280, height: 800, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  win.loadURL(`${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1`);
  await new Promise((r) => setTimeout(r, 400));
  win.webContents.reload();
  const t0 = Date.now();
  let ok = false;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const st = JSON.parse(await win.webContents.executeJavaScript(`JSON.stringify({
        d: !!window.__particleDebug,
        lobby: (window.__particleDebug ? window.__particleDebug().lobby : null) })`));
      if (st.d && st.lobby && st.lobby.toLowerCase() === LOBBY.toLowerCase()) { ok = true; break; }
    } catch {}
  }
  if (!ok) return finish(2, { status: 'FAIL', note: 'load timeout' });
  if (SETTLE_S > 0) await new Promise((r) => setTimeout(r, SETTLE_S * 1000));
  const samples = [];
  const n = Math.max(1, Math.round(DURATION_S * 10));
  for (let i = 0; i < n; i++) {
    const d = JSON.parse(await win.webContents.executeJavaScript('JSON.stringify(window.__particleDebug())'));
    samples.push({ t: i * 100, bone: d.allLayerBone, spine: d.spineOrigin, scale: d.allLayerScale });
    await new Promise((r) => setTimeout(r, 100));
  }
  let pathLen = 0, dx = 0, dy = 0, maxStep = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1].bone, b = samples[i].bone;
    if (!a || !b) continue;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    pathLen += d; maxStep = Math.max(maxStep, d);
    dx = b[0] - samples[0].bone[0]; dy = b[1] - samples[0].bone[1];
  }
  finish(0, { lobby: LOBBY, status: 'OK', samples: samples.length, dx: +dx.toFixed(2), dy: +dy.toFixed(2),
    pathLen: +pathLen.toFixed(2), maxStep: +maxStep.toFixed(2),
    first: samples[0], last: samples[samples.length - 1] });
}).catch((e) => finish(2, { status: 'FAIL', note: String(e && e.message || e) }));
