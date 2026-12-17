// particle_trace_probe_main.js — 逐粒子 trace 取樣（唯讀，一次一廳）
//
// 用法：
//   LOBBY=ch0184_home OUT=/path/trace.json DISPLAY=:0 npx electron tests/particle_trace_probe_main.js
// 環境：
//   WAIT_S=25   載入等待
//   SETTLE_S=6  載入後穩定
//   DURATION_S=4 記錄長度
//   FPS=10      取樣頻率（trace 資料量＝粒子數×幀數×12 數字）
//   SYSTEMS=dust_2,Star_01  只記這些系統（逗號分隔；空＝全部）
//
// 輸出 JSON：{ meta, spawns, frames }。spawns 是 app.js 在 spawnParticle 記錄的
// 完整出生參數；frames 是每幀每粒子的 [id,age,qx,qy,qz,vx,vy,vz,w,h,alpha,frame]。
// 供 tests/interp_trace_compare.mjs 以同一出生參數重播參考模擬器、逐幀對照。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');
const fs = require('fs');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const WAIT_S = Number(process.env.WAIT_S) || 25;
const SETTLE_S = Number(process.env.SETTLE_S) || 6;
const DURATION_S = Number(process.env.DURATION_S) || 4;
const FPS = Math.max(1, Math.min(60, Number(process.env.FPS) || 10));
const SYSTEMS = (process.env.SYSTEMS || '').split(',').map((s) => s.trim()).filter(Boolean);
const OUT = process.env.OUT || path.join(os.homedir(), '.cache', 'ba-probe', 'trace.json');
const lateKey = (s) => String(s || '').toLowerCase();
let vite = null, win = null, done = false, watchdog = null;

function finish(code, summary) {
  if (done) return; done = true;
  if (watchdog) clearTimeout(watchdog);
  if (summary) console.log('SUMMARY_JSON ' + JSON.stringify(summary));
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'particle-trace'));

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

app.whenReady().then(async () => {
  watchdog = setTimeout(() => finish(3, { hall: LOBBY, status: 'FAIL', note: 'watchdog' }),
    (WAIT_S + SETTLE_S + DURATION_S + 40) * 1000);
  try { await ensureVite(); } catch (e) { return finish(2, { hall: LOBBY, status: 'FAIL', note: 'vite: ' + e.message }); }
  win = new BrowserWindow({ width: 1280, height: 800, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  win.webContents.on('console-message', (e, level, message) => {
    const msg = (e && e.message) || message || '';
    if (/error|fail|uncaught|exception|refused/i.test(msg)) console.log('[renderer]', msg);
  });
  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1&trace=1`;
  win.loadURL(url);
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
        s: (window.__particleSystemsRef ? window.__particleSystemsRef().length : 0) })`));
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
        hasSys: typeof window.__particleSystemsRef,
        lobby: (window.__particleDebug ? window.__particleDebug().lobby : null),
      })`);
    } catch (e) { diag = 'diag failed: ' + e.message; }
    console.log('DIAG ' + diag);
    return finish(2, { hall: LOBBY, status: 'FAIL', note: '就緒逾時/載入失敗' });
  }
  if (SETTLE_S > 0) await new Promise((r) => setTimeout(r, SETTLE_S * 1000));

  // 安裝頁內記錄器（rAF 太密；用 setInterval 固定 FPS）
  const filter = JSON.stringify(SYSTEMS);
  await win.webContents.executeJavaScript(`
    window.__baTraceReset && window.__baTraceReset();
    window.__traceRec = { frames: [] };
    window.__traceSysFilter = ${filter};
    window.__traceTimer = setInterval(() => {
      // 0 粒子系統的廳（7 廳：CH0086/CH0135/Hasumi/Kotama/Kotori/Pina/Shimiko）initLobbyParticles
      // 早退、不裝 trace hooks → __particleTraceFrame/__baTraceSpawns 不存在；視為空陣列。
      const all = (typeof window.__particleTraceFrame === 'function') ? window.__particleTraceFrame() : [];
      const f = ${JSON.stringify(SYSTEMS)}.length
        ? all.filter((s) => ${JSON.stringify(SYSTEMS)}.includes(s.name))
        : all;
      window.__traceRec.frames.push({
        t: performance.now(),
        systems: f.map((s) => ({
          name: s.name, path_id: s.path_id, clock: s.clock, sdt: s.sdt, sdtLog: s.sdtLog,
          floorPx: s.floorPx, capPx: s.capPx, live: s.live, noEmit: s.noEmit,
          parts: s.parts.map((p) => [p.id, +p.age.toFixed(4),
            +p.q[0].toFixed(6), +p.q[1].toFixed(6), +p.q[2].toFixed(6),
            +p.v[0].toFixed(6), +p.v[1].toFixed(6), +p.v[2].toFixed(6),
            +p.w.toFixed(3), +p.h.toFixed(3), +p.alpha.toFixed(4), p.frame]),
        })),
      });
    }, ${Math.round(1000 / FPS)});
    'ok';
  `);
  await new Promise((r) => setTimeout(r, DURATION_S * 1000));
  const dump = await win.webContents.executeJavaScript(`
    clearInterval(window.__traceTimer);
    JSON.stringify({ frames: window.__traceRec.frames, spawns: window.__baTraceSpawns || [] });
  `);
  const parsed = JSON.parse(dump);
  const out = {
    meta: {
      lobby: LOBBY, waitS: WAIT_S, settleS: SETTLE_S, durationS: DURATION_S, fps: FPS,
      systemsFilter: SYSTEMS, appSha: null, capturedAt: new Date().toISOString(),
      frames: parsed.frames.length, spawns: parsed.spawns.length,
    },
    spawns: parsed.spawns,
    frames: parsed.frames,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out));
  const liveLast = parsed.frames.length
    ? parsed.frames[parsed.frames.length - 1].systems.reduce((a, s) => a + s.live, 0) : 0;
  finish(0, { hall: LOBBY, status: 'OK', frames: parsed.frames.length,
    spawns: parsed.spawns.length, liveLast, out: OUT });
}).catch((e) => finish(2, { hall: LOBBY, status: 'FAIL', note: String(e && e.message || e) }));
