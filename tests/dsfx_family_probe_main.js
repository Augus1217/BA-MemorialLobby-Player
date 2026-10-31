// 單一族群的粒子存活探針：載入大廳、開 fx=1，逐系統印出 live 顆數。
// 用途：新接一個 shader 家族後，確認「那幾顆真的有在生粒子」——像素探針只看整體
// 亮暗，分不出是背景貼圖還是新家族在亮。
//
// 用法：LOBBY=Airi_home FILTER=Cherry,particle npx electron tests/dsfx_family_probe_main.js
//   LOBBY   大廳鍵（大小寫要跟 lobby_index 一致）
//   FILTER  逗號分隔的系統名子字串（留空＝全部系統）
//   WAIT_S  等多久（預設 25）
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Airi_home';
const FILTER = (process.env.FILTER || '').split(',').map((s) => s.trim()).filter(Boolean);
const WAIT_S = Number(process.env.WAIT_S) || 25;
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
  if (why) console.log('[family] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', `ud-family-${LOBBY}`));

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: 1600, height: 900, show: true,
                            webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3 && !/Content Security Policy|data:image\/png/.test(message)) errors.push(message.slice(0, 160));
  });
  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1`;
  console.log(`[family] ${url}`);
  win.loadURL(url);
  await sleep(400);
  win.webContents.reload();

  // 一次性的特效（looping=false 的櫻花瓣／火焰）在 26 秒時早就死光了，
  // 所以從 4 秒開始每 2 秒取樣，記「每個系統的歷史最大值」。
  const peak = new Map();
  let samples = 0;
  const t0 = Date.now();
  while (Date.now() - t0 < WAIT_S * 1000) {
    await sleep(2000);
    const raw = await win.webContents.executeJavaScript(
      'JSON.stringify(window.__particleDebug ? window.__particleDebug() : null)');
    const d = raw ? JSON.parse(raw) : null;
    if (!d) continue;
    samples++;
    for (const s of [...(d.stars || []), ...(d.others || [])]) {
      const prev = peak.get(s.name) || { live: 0, dsfx: false };
      peak.set(s.name, { live: Math.max(prev.live, s.live || 0), dsfx: !!s.dsfx });
    }
  }

  const rows = [...peak.entries()]
    .filter(([name]) => !FILTER.length || FILTER.some((f) => name.includes(f)))
    .sort((a, b) => b[1].live - a[1].live);
  let liveSum = 0;
  for (const [name, v] of rows) {
    liveSum += v.live;
    console.log(`[family] peak ${String(v.live).padStart(4)}  ${name}${v.dsfx ? '  (dsfx)' : ''}`);
  }
  console.log(`[family] 取樣 ${samples} 次｜系統 ${rows.length} / 峰值活粒子合計 ${liveSum}｜console 錯誤 ${errors.length}`);
  if (process.env.DUMP_SYS) {
    const raw2 = await win.webContents.executeJavaScript(
      'JSON.stringify(window.__particleSystemsRef ? window.__particleSystemsRef() : null)');
    const arr = raw2 ? JSON.parse(raw2) : null;
    if (arr) for (const r of arr) {
      if (!FILTER.length || FILTER.some((f) => (r.name || '').includes(f))) console.log('[family] sys ' + JSON.stringify(r));
    }
  }
  if (errors.length) { for (const e of errors.slice(0, 3)) console.log('[family] ! ' + e); }
  if (process.env.SPAWN_TEST) {
    for (const f of process.env.SPAWN_TEST.split(',')) {
      const r = await win.webContents.executeJavaScript(
        `JSON.stringify(window.__spawnTest ? window.__spawnTest(${JSON.stringify(f)}) : null)`);
      console.log('[family] spawn ' + f + ' → ' + r);
    }
  }
  if (!rows.length) return finish(1, '沒有符合 FILTER 的系統');
  if (!liveSum) return finish(1, '符合的系統從頭到尾都沒有活粒子');
  finish(0);
});
