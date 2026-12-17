// trail_ab_probe_main.js — 同相位 Trail A/B（頁內切換，不重載）
//
// 為什麼不用 ?trail=0：重載會讓大廳動畫時鐘重來，兩次跑的鏡頭相位不同，
// 截圖無法逐像素對照（T3b 的教訓）。本夾具在同一次載入內用
// window.__baSetTrail(on) 切換拖尾層，連拍 on→off→on 三張，
// 前後兩張可驗證「切回來就回到原狀」，中間那張才是乾淨的 A/B。
//
// 用法：
//   DISPLAY=:0 LOBBY=CH0172_home OUT_DIR=/path/ab npx electron tests/trail_ab_probe_main.js
// 產物：OUT_DIR/<LOBBY>_ab_on0.png / _off.png / _on1.png + <LOBBY>_ab.json
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');
const fs = require('fs');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'CH0172_home';
const WAIT_S = Number(process.env.WAIT_S) || 40;
const SETTLE_S = process.env.SETTLE_S === undefined ? 8 : Number(process.env.SETTLE_S);
const OUT_DIR = process.env.OUT_DIR || path.join(os.homedir(), '.cache', 'ba-probe', 'trail-ab');
const lateKey = (s) => String(s || '').toLowerCase();
let vite = null, win = null, done = false, watchdog = null;

function finish(code, summary) {
  if (done) return; done = true;
  if (watchdog) clearTimeout(watchdog);
  if (summary) console.log('SUMMARY_JSON ' + JSON.stringify(summary));
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'trail-ab'));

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

async function shot(tag) {
  const file = path.join(OUT_DIR, `${LOBBY}_ab_${tag}.png`);
  let bytes = 0;
  try {
    const img = await win.webContents.capturePage();
    const png = img.toPNG();
    fs.writeFileSync(file, png);
    bytes = png.length;
  } catch (e) { console.log('[shot]', tag, 'failed:', e.message); }
  let snap = null;
  try {
    snap = JSON.parse(await win.webContents.executeJavaScript(`JSON.stringify((() => {
      const all = window.__particleTraceFrame ? window.__particleTraceFrame() : [];
      return all.filter((s) => s.live > 0).map((s) => ({
        name: s.name, path_id: s.path_id, clock: s.clock, live: s.live,
        parts: s.parts.map((p) => ({ id: p.id, age: p.age, x: p.x, y: p.y,
          w: p.w, h: p.h, alpha: p.alpha, frame: p.frame })),
      }));
    })())`));
  } catch (e) { snap = null; }
  return { tag, file, bytes, systems: snap };
}

app.whenReady().then(async () => {
  watchdog = setTimeout(() => finish(3, { hall: LOBBY, status: 'FAIL', note: 'watchdog' }),
    (WAIT_S + SETTLE_S + 60) * 1000);
  try { await ensureVite(); } catch (e) { return finish(2, { hall: LOBBY, status: 'FAIL', note: 'vite: ' + e.message }); }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  win = new BrowserWindow({ width: 1280, height: 800, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  win.loadURL(`${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1&trace=1&trail=1`);
  await new Promise((r) => setTimeout(r, 400));
  win.webContents.reload();

  const t0 = Date.now();
  let loaded = false;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await new Promise((r) => setTimeout(r, 1000));
    let st;
    try {
      st = JSON.parse(await win.webContents.executeJavaScript(`JSON.stringify({
        d: !!window.__particleDebug,
        lobby: (window.__particleDebug ? window.__particleDebug().lobby : null) })`));
    } catch { continue; }
    if (st.d && st.lobby && lateKey(st.lobby) === lateKey(LOBBY)) { loaded = true; break; }
  }
  if (!loaded) return finish(2, { hall: LOBBY, status: 'FAIL', note: 'load timeout' });
  if (SETTLE_S > 0) await new Promise((r) => setTimeout(r, SETTLE_S * 1000));

  const hasToggle = await win.webContents.executeJavaScript('typeof window.__baSetTrail');
  if (hasToggle !== 'function') {
    return finish(2, { hall: LOBBY, status: 'FAIL', note: 'no __baSetTrail hook' });
  }

  // 凍結 ticker → 兩張截圖的場景狀態完全相同，唯一差別是拖尾層可見度。
  await win.webContents.executeJavaScript(`(() => {
    window.__baApp.ticker.stop();
    return 'stopped';
  })()`);
  await new Promise((r) => setTimeout(r, 120));

  await win.webContents.executeJavaScript(`(() => {
    window.__baSetTrail(false);
    try { window.__baApp.render(); } catch (e) { window.__baApp.renderer.render(window.__baApp.stage); }
    return 'off';
  })()`);
  await new Promise((r) => setTimeout(r, 120));
  const off = await shot('off');

  await win.webContents.executeJavaScript(`(() => {
    window.__baSetTrail(true);
    try { window.__baApp.render(); } catch (e) { window.__baApp.renderer.render(window.__baApp.stage); }
    return 'on';
  })()`);
  await new Promise((r) => setTimeout(r, 120));
  const on = await shot('on');

  await win.webContents.executeJavaScript('window.__baApp.ticker.start(); "ok"');

  const out = path.join(OUT_DIR, `${LOBBY}_ab.json`);
  fs.writeFileSync(out, JSON.stringify({ meta: {
    lobby: LOBBY, waitS: WAIT_S, settleS: SETTLE_S, frozen: true,
    capturedAt: new Date().toISOString(),
  }, shots: [off, on] }, null, 1));
  finish(0, { hall: LOBBY, status: 'OK', shots: 2, frozen: true, out, dir: OUT_DIR });
}).catch((e) => finish(2, { hall: LOBBY, status: 'FAIL', note: String(e && e.message || e) }));
