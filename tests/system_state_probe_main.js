// system_state_probe_main.js — 印出指定系統的 __particleSystemsRef 狀態
// 用法：LOBBY=CH0294_home MATCH=F_boke_6 DISPLAY=:0 npx electron tests/system_state_probe_main.js
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'CH0294_home';
const MATCH = process.env.MATCH || 'F_boke_6';
const WAIT_S = Number(process.env.WAIT_S) || 30;
const SETTLE_S = Number(process.env.SETTLE_S) || 5;
let vite = null, win = null, done = false;
function finish(code, obj) {
  if (done) return; done = true;
  if (obj) console.log('SUMMARY_JSON ' + JSON.stringify(obj));
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'sys-state'));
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
  win.loadURL(`${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1&trace=1`);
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
  const dump = JSON.parse(await win.webContents.executeJavaScript(
    `JSON.stringify(window.__particleSystemsRef().filter((s) => s.name.includes(${JSON.stringify(MATCH)})))`));
  finish(0, { lobby: LOBBY, match: MATCH, systems: dump });
}).catch((e) => finish(2, { status: 'FAIL', note: String(e && e.message || e) }));
