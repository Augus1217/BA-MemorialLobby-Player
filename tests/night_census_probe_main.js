// night_census_probe_main.js — 全廳 runtime 普查（夜班 N5，一次一廳）
// 以 layer_motion_probe_main.js 為基礎。用法：
//   LOBBY=Hanako_home DISPLAY=:0 npx electron tests/night_census_probe_main.js
// 環境：WAIT_S=25、SETTLE_S=10、GAP_MS=500（都有預設，可被 env 覆寫）。
// 量測：對每個系統按 particle id 配對兩次取樣，算最大 local 速度（粒子自身、
//       扣掉容器位移）、live 顆數、容器速度。最後一行 SUMMARY_JSON。
// 狀態：OK / ZERO_LIVE（系統在但無活顆）/ SKIP（無粒子資料）/ FAIL（載入失敗）。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const WAIT_S = Number(process.env.WAIT_S) || 25;
const SETTLE_S = Number(process.env.SETTLE_S) || 10;
const GAP_MS = Number(process.env.GAP_MS) || 500;
const lateKey = (s) => String(s || '').toLowerCase();
let vite = null, win = null, done = false, watchdog = null;
function finish(code, summary) {
  if (done) return; done = true;
  if (watchdog) clearTimeout(watchdog);
  if (summary) console.log('SUMMARY_JSON ' + JSON.stringify(summary));
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
function row(status, systems, live, maxLocal, maxSystem, container, note) {
  return { hall: LOBBY, status, systems, live,
    maxLocal: +Number(maxLocal || 0).toFixed(1), maxSystem: maxSystem || '',
    container: +Number(container || 0).toFixed(1), note: note || '' };
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'night-census'));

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
const sample = async () => JSON.parse(await win.webContents.executeJavaScript('JSON.stringify(window.__particleDebug())'));
const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);

app.whenReady().then(async () => {
  // 硬看門狗：任何掛起都在 (WAIT+SETTLE+30)s 內以 FAIL 收尾，避免卡住整批。
  watchdog = setTimeout(() => finish(3, row('FAIL', 0, 0, 0, '', 0, 'watchdog timeout')), (WAIT_S + SETTLE_S + 30) * 1000);
  try { await ensureVite(); } catch (e) { return finish(2, row('FAIL', 0, 0, 0, '', 0, 'vite 失敗: ' + e.message)); }
  win = new BrowserWindow({ width: 1280, height: 800, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1`;
  win.loadURL(url);
  await new Promise((r) => setTimeout(r, 400));
  win.webContents.reload();

  // 等「載入成功」：__particleDebug 出現且 currentLobby 符合本廳（大小寫不敏感）。
  const t0 = Date.now();
  let loaded = false;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await new Promise((r) => setTimeout(r, 1000));
    let st;
    try {
      st = JSON.parse(await win.webContents.executeJavaScript(`JSON.stringify({
        d: !!window.__particleDebug,
        lobby: (window.__particleDebug ? window.__particleDebug().lobby : null),
        s: (window.__particleSystemsRef ? window.__particleSystemsRef().length : 0),
        live: (window.__particleSystemsRef ? window.__particleSystemsRef().reduce((a,x)=>a+(x.live||0),0) : 0) })`));
    } catch { continue; }
    if (st.d && st.lobby && lateKey(st.lobby) === lateKey(LOBBY)) { loaded = true; break; }
  }
  if (!loaded) return finish(2, row('FAIL', 0, 0, 0, '', 0, '就緒逾時/載入失敗'));

  if (SETTLE_S > 0) await new Promise((r) => setTimeout(r, SETTLE_S * 1000));

  let a, b;
  try { a = await sample(); await new Promise((r) => setTimeout(r, GAP_MS)); b = await sample(); }
  catch (e) { return finish(2, row('FAIL', 0, 0, 0, '', 0, '取樣失敗: ' + e.message)); }

  const sysA = [...(a.stars || []), ...(a.others || [])];
  const systems = sysA.length;
  const live = sysA.reduce((n, r) => n + (r.live || 0), 0);
  if (systems === 0) return finish(0, row('SKIP', 0, 0, 0, '', 0, '無粒子系統（assets/data 無此廳資料）'));
  if (live === 0) return finish(0, row('ZERO_LIVE', systems, 0, 0, '', 0, '系統在但無存活粒子'));

  // b 側索引：particleId -> {r,p}（id 全域遞增且唯一；跨取樣同 id＝同一顆，
  // 不受「同名系統」干擾——Hanako 就有兩個 Star_02 容器）。
  const bById = new Map();
  const bSysAll = [...(b.stars || []), ...(b.others || [])];
  for (const r of bSysAll)
    for (const p of (r.parts || [])) if (p[3] > 0) bById.set(p[3], { r, p });
  // b 側系統依 a 的順序配對（a/b 都照同一 particleSystems 陣列順序序列化）。
  const bSys = [...(b.stars || []), ...(b.others || [])];

  const dt = GAP_MS / 1000;
  let maxLocal = 0, maxSystem = '', maxContainer = 0, matched = 0;
  for (let i = 0; i < sysA.length; i++) {
    const r = sysA[i], r2 = bSys[i] || r;
    let sysMax = 0;
    for (const p of (r.parts || [])) {
      if (!(p[3] > 0)) continue;
      const m = bById.get(p[3]);
      if (!m) continue;
      const pp2 = m.p, cr2 = m.r;
      // local = (particle global - 其所屬容器 global) 的位移速度（扣掉層/容器運動）。
      const l1 = [p[0] - r.x, p[1] - r.y], l2 = [pp2[0] - cr2.x, pp2[1] - cr2.y];
      const lv = dist(l1, l2) / dt;
      matched++;
      if (lv > sysMax) sysMax = lv;
    }
    const cv = dist([r.x, r.y], [r2.x, r2.y]) / dt;
    console.log(`[census] ${r.name} live=${r.live} localMax=${sysMax.toFixed(1)}px/s container=${cv.toFixed(1)}px/s`);
    if (sysMax > maxLocal) { maxLocal = sysMax; maxSystem = r.name; maxContainer = cv; }
  }
  // matched=0 代表 500ms 內全部舊顆死亡/新顆替換，maxLocal 是「沒量到」不是「零運動」。
  const note = matched === 0
    ? `NO_PAIR 配對0顆/${systems}系統（live=${live}，500ms 內全數替換；maxLocal 未量到）`
    : `配對${matched}顆/${systems}系統`;
  finish(0, row('OK', systems, live, maxLocal, maxSystem, maxContainer, note));
});
