// 粒子層回歸探針（2026-10-26 第二輪）：載入大廳、開 fx=1，取樣 __particleDebug()
// 兩次（t1/t2）驗證：無 console 錯誤、系統數>0、位置有限、預熱系統有活粒子，
// 並量測「粒子位移」——velmod=0（新速度語意關閉）時位移應明顯小於預設（orbital/
// radial/startSpeed+Z 生效）。這是「特殊效果」離開實驗性標籤的基本夾具。
//
// 用法：LOBBY=Hanako_home,Airi_home electron tests/particles_probe_main.js
//       EXTRA="&velmod=0" 可比對關閉新版速度語意時的行為。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBIES = (process.env.LOBBY || 'Hanako_home').split(',');
const EXTRA = process.env.EXTRA || '';
const WAIT_S = Number(process.env.WAIT_S) || 10;
const WIDTH = Number(process.env.WIDTH) || 1600;
const HEIGHT = Number(process.env.HEIGHT) || 900;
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
  if (why) console.log('[probe] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
// userData 放持久目錄（/tmp 是 tmpfs＝RAM，跑幾次就吃掉幾百 MB）
app.setPath('userData', path.join(require('os').homedir(), '.cache', 'ba-probe', 'particles'));

const errors = [];
const failures = [];

async function sample(tag) {
  const raw = await win.webContents.executeJavaScript(
    'JSON.stringify(window.__particleDebug ? window.__particleDebug() : null)');
  const d = raw ? JSON.parse(raw) : null;
  if (!d) { failures.push(`${tag}: __particleDebug 不存在`); return null; }
  if (!(d.stars || []).length && !(d.others || []).length) {
    const diag = await win.webContents.executeJavaScript(`JSON.stringify({
      hash: location.hash, type: typeof window.__particleDebug,
      canvases: document.querySelectorAll('canvas').length,
      bodyText: (document.body.innerText || '').slice(0, 120)
    })`);
    console.log(`[probe] ${tag} 空結果；診斷 = ${diag}`);
  }
  return d;
}

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: WIDTH, height: HEIGHT, show: true,
                            webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  win.webContents.on('console-message', (_e, level, message) => {
    // 已知無關噪聲：CSP 對 data: PNG 的 connect-src 警告（與粒子無關，基底 app 就會有）
    const known = /Content Security Policy|data:image\/png/.test(message);
    if (!known && (level >= 3 || /Uncaught|TypeError|ReferenceError/.test(message))) errors.push(message.slice(0, 200));
    if (process.env.DEBUG_CONSOLE || message.includes('[particles]')) console.log('[console] ' + message.slice(0, 200));
  });
  win.webContents.on('render-process-gone', (_e, det) => failures.push('renderer gone: ' + JSON.stringify(det)));

  for (const lobby of LOBBIES) {
    // skipUpdate=1：跳過啟動的線上更新檢查（無網路時它會拖十幾秒，見 app.js:8679）
    const url = `${DEV_URL}/#lobby=${lobby}&autostart=1&vignette=0&fx=1&skipUpdate=1${EXTRA}`;
    console.log(`\n[probe] === ${lobby} === ${url}`);
    win.loadURL(url);
    // hash 變更不會重載頁面（app 只在啟動時讀 hash）→ 每一廳強制 reload 一次
    await new Promise((r) => setTimeout(r, 400));
    win.webContents.reload();
    // 就緒等待：canvas 出現且粒子層已有系統（上限 WAIT_S 秒）
    const t0 = Date.now();
    let ready = false;
    while (Date.now() - t0 < WAIT_S * 1000) {
      await new Promise((r) => setTimeout(r, 1000));
      const st = await win.webContents.executeJavaScript(`JSON.stringify((() => {
        const d = window.__particleDebug ? window.__particleDebug() : null;
        const arr = d ? [...d.stars, ...d.others] : [];
        return { c: document.querySelectorAll('canvas').length, s: arr.length,
                 live: arr.reduce((a, x) => a + (x.live || 0), 0), lobby: d ? d.lobby : null }; })())`);
      const o = JSON.parse(st);
      // 就緒條件必須含「當前大廳＝要求的大廳」（否則會量到上一廳殘留的粒子）＋活粒子>0
      const key = lobby.toLowerCase().replace(/_?home$/, '');
      if (o.c > 0 && o.s > 0 && o.live > 0 && (o.lobby || '').toLowerCase().startsWith(key)) { ready = true; break; }
    }
    console.log(`[probe] 就緒=${ready}（${((Date.now() - t0) / 1000).toFixed(1)}s）`);
    const a = await sample(lobby + '@t1');
    await new Promise((r) => setTimeout(r, 2500));
    const b = await sample(lobby + '@t2');
    if (!a || !b) continue;
    const all = [...(a.stars || []), ...(a.others || [])];
    const all2 = [...(b.stars || []), ...(b.others || [])];
    const live = all.reduce((s, x) => s + (x.live || 0), 0);
    const live2 = all2.reduce((s, x) => s + (x.live || 0), 0);
    console.log(`[probe] 系統數=${all.length} 活粒子 t1=${live} t2=${live2}`);
    // 速度量測：用粒子穩定 id 跨取樣配對同一顆粒子（質心/逐索引在生死變動下無意義）。
    // 粒子的 parts 欄位＝[gx, gy, alpha, id]。
    const byId = new Map();
    for (const s of all2) {
      for (const p of s.parts || []) if (p[3]) byId.set(p[3], { n: s.name, x: p[0], y: p[1] });
    }
    let nMatch = 0, maxPxS = 0, worst = null;
    const perSystem = new Map();
    for (const s of all) {
      for (const p of s.parts || []) {
        const b = p[3] ? byId.get(p[3]) : null;
        if (!b) continue;
        nMatch++;
        const pxS = Math.hypot(b.x - p[0], b.y - p[1]) / 2.5;   // 取樣間隔 2.5s
        if (pxS > maxPxS) { maxPxS = pxS; worst = `${s.name}`; }
        const cur = perSystem.get(s.name) || { max: 0, n: 0 };
        cur.max = Math.max(cur.max, pxS); cur.n++;
        perSystem.set(s.name, cur);
      }
    }
    const rows = [...perSystem.entries()].sort((a, b) => b[1].max - a[1].max)
      .map(([n, v]) => `${n}=${v.max.toFixed(0)}px/s`);
    console.log(`[probe] 同粒子配對 ${nMatch} 顆；最大速度 ${maxPxS.toFixed(0)}px/s（${worst || '-'}）`);
    console.log(`[probe] 逐系統最大速度：${rows.length ? rows.join(' ') : '（無配對樣本）'}`);
    // 合理上界：環境粒子不應超過 4000px/s（≈40 世界單位/秒）
    if (maxPxS > 4000) failures.push(`${lobby}: 粒子速度異常 ${maxPxS.toFixed(0)}px/s（${worst}）`);
    if (!all.length) failures.push(`${lobby}: 零系統`);
    if ((a.lobby || '').toLowerCase().replace(/_?home$/, '') !== lobby.toLowerCase().replace(/_?home$/, ''))
      failures.push(`${lobby}: 量到的是別廳（${a.lobby}）`);
    if (live2 === 0) failures.push(`${lobby}: t2 活粒子=0`);
    for (const s of [...all, ...all2]) {
      if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) failures.push(`${lobby}/${s.name}: 位置非有限值`);
      if (Math.abs(s.x) > 20000 || Math.abs(s.y) > 20000) failures.push(`${lobby}/${s.name}: 位置爆走 (${s.x},${s.y})`);
    }
  }
  console.log('\n[probe] console 錯誤:', errors.length ? errors.slice(0, 6) : '無');
  if (errors.length) failures.push(`${errors.length} 個 console 錯誤`);
  if (failures.length) {
    console.log('[probe] FAIL:');
    for (const f of failures) console.log('   - ' + f);
    return finish(1);
  }
  console.log('[probe] PASS');
  finish(0);
});
