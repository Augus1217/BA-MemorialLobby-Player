// particle_visual_probe_main.js — 目視夾具：定時截圖 + 粒子位置 dump（唯讀，一次一廳）
//
// 用法：
//   DISPLAY=:0 LOBBY=CH0172_home OUT_DIR=/path/shots TRAIL=1 \
//     npx electron tests/particle_visual_probe_main.js
//   DISPLAY=:0 LOBBY=CH0172_home OUT_DIR=/path/shots TRAIL=0 ...（A/B 對照）
//
// 環境：
//   WAIT_S=35     載入等待
//   SETTLE_S=6    載入後穩定
//   FRAMES=6      截圖張數
//   INTERVAL_MS=500 截圖間隔
//   SYSTEMS=Oil_01,Oil_02  只 dump 這些系統的粒子（空＝全部）
//   CROP=x,y,w,h  只截這一塊（像素，原點左上；空＝整個視窗）
//
// 輸出：
//   OUT_DIR/<LOBBY>_trail<TRAIL>_f<i>.png  截圖
//   OUT_DIR/<LOBBY>_trail<TRAIL>.json      meta + 每幀系統/粒子狀態（螢幕座標、尺寸、alpha）
//
// 用途：Trail 逐段精靈近似（非 ribbon mesh）是否有可見接縫／加法重疊；以及
// intro/過場 moveWithTransform 粒子是否跟容器走。純目視夾具，不判定。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');
const fs = require('fs');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'CH0172_home';
const TRAIL = process.env.TRAIL === undefined ? '1' : String(process.env.TRAIL);
const WAIT_S = Number(process.env.WAIT_S) || 35;
const SETTLE_S = process.env.SETTLE_S === undefined ? 6 : Number(process.env.SETTLE_S);
const FRAMES = Math.max(1, Math.min(60, Number(process.env.FRAMES) || 6));
const INTERVAL_MS = Math.max(50, Number(process.env.INTERVAL_MS) || 500);
const SYSTEMS = (process.env.SYSTEMS || '').split(',').map((s) => s.trim()).filter(Boolean);
const CROP = (process.env.CROP || '').split(',').map(Number).filter((n) => Number.isFinite(n));
const OUT_DIR = process.env.OUT_DIR || path.join(os.homedir(), '.cache', 'ba-probe', 'visual');
const lateKey = (s) => String(s || '').toLowerCase();
let vite = null, win = null, done = false, watchdog = null;

function finish(code, summary) {
  if (done) return; done = true;
  if (watchdog) clearTimeout(watchdog);
  if (summary) console.log('SUMMARY_JSON ' + JSON.stringify(summary));
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'visual-probe'));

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
  const totalS = WAIT_S + SETTLE_S + (FRAMES * INTERVAL_MS) / 1000;
  watchdog = setTimeout(() => finish(3, { hall: LOBBY, status: 'FAIL', note: 'watchdog' }),
    (totalS + 40) * 1000);
  try { await ensureVite(); } catch (e) { return finish(2, { hall: LOBBY, status: 'FAIL', note: 'vite: ' + e.message }); }
  fs.mkdirSync(OUT_DIR, { recursive: true });
  win = new BrowserWindow({ width: 1280, height: 800, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  win.webContents.on('console-message', (e, level, message) => {
    const msg = (e && e.message) || message || '';
    if (/uncaught|exception/i.test(msg)) console.log('[renderer]', msg);
  });
  const q = `lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1&trace=1&trail=${TRAIL}`
    + (process.env.EXTRA || '');
  win.loadURL(`${DEV_URL}/#${q}`);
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
        lobby: (window.__particleDebug ? window.__particleDebug().lobby : null),
        n: (window.__particleSystemsRef ? window.__particleSystemsRef().length : 0) })`));
    } catch { continue; }
    if (st.d && st.lobby && lateKey(st.lobby) === lateKey(LOBBY)) { loaded = true; break; }
  }
  if (!loaded) {
    let diag = 'diag unavailable';
    try {
      diag = await win.webContents.executeJavaScript(`JSON.stringify({
        title: document.title,
        text: (document.body && document.body.innerText || '').slice(0, 600),
        hasDebug: typeof window.__particleDebug,
        lobby: (window.__particleDebug ? window.__particleDebug().lobby : null) })`);
    } catch (e) { diag = 'diag failed: ' + e.message; }
    console.log('DIAG ' + diag);
    return finish(2, { hall: LOBBY, status: 'FAIL', note: 'load timeout' });
  }
  if (SETTLE_S > 0) await new Promise((r) => setTimeout(r, SETTLE_S * 1000));

  const filter = JSON.stringify(SYSTEMS);
  const shots = [];
  const records = [];
  for (let i = 0; i < FRAMES; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, INTERVAL_MS));
    const file = path.join(OUT_DIR, `${LOBBY}_trail${TRAIL}_f${i}.png`);
    let png = null;
    try {
      const img = CROP.length === 4
        ? await win.webContents.capturePage({ x: CROP[0], y: CROP[1], width: CROP[2], height: CROP[3] })
        : await win.webContents.capturePage();
      png = img.toPNG();
      fs.writeFileSync(file, png);
    } catch (e) {
      console.log('[shot]', i, 'failed:', e.message);
    }
    let snap = null;
    try {
      snap = JSON.parse(await win.webContents.executeJavaScript(`JSON.stringify((() => {
        const all = window.__particleTraceFrame ? window.__particleTraceFrame() : [];
        const f = ${filter}.length ? all.filter((s) => ${filter}.includes(s.name)) : all;
        return f.map((s) => ({
          name: s.name, path_id: s.path_id, clock: s.clock, live: s.live,
          parts: s.parts.map((p) => ({ id: p.id, age: p.age, x: p.x, y: p.y,
            w: p.w, h: p.h, alpha: p.alpha, frame: p.frame })),
        }));
      })())`));
    } catch (e) { snap = null; }
    shots.push({ i, file: png ? file : null, bytes: png ? png.length : 0 });
    records.push({ i, t: Date.now(), systems: snap });
  }

  const outJson = path.join(OUT_DIR, `${LOBBY}_trail${TRAIL}.json`);
  const meta = {
    lobby: LOBBY, trail: TRAIL, waitS: WAIT_S, settleS: SETTLE_S, frames: FRAMES,
    intervalMs: INTERVAL_MS, systemsFilter: SYSTEMS, crop: CROP.length === 4 ? CROP : null,
    capturedAt: new Date().toISOString(), shots,
  };
  fs.writeFileSync(outJson, JSON.stringify({ meta, records }, null, 1));
  finish(0, { hall: LOBBY, trail: TRAIL, status: 'OK', shots: shots.filter((s) => s.file).length,
    out: outJson, dir: OUT_DIR });
}).catch((e) => finish(2, { hall: LOBBY, status: 'FAIL', note: String(e && e.message || e) }));
