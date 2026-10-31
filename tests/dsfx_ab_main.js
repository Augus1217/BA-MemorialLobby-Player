// DSFX 綁定 A/B 探針（2026-10-30）：同一廳、同一時序，分別用
//   dsfx=off     → Sprite 路徑（舊近似）
//   dsfx=legacy  → 只認舊 4 個硬編材質（390 顆）
//   （預設）auto → 資料驅動：Additive_0 全綁（4,643 系統）
// 各拍 4 張（間隔 1.5s）＋量 FPS，輸出到 ~/.cache/ba-probe/dsfx_ab/（不用 /tmp：tmpfs 吃 RAM）。
// 用法：LOBBY=Hanako_home DISPLAY=:0 WAIT_S=45 MODES=off,auto \
//         ./node_modules/.bin/electron tests/dsfx_ab_main.js
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const WAIT_S = Number(process.env.WAIT_S) || 45;
const IDLE_S = Number(process.env.IDLE_S) || 6;      // 就緒後再等（避開 intro 尾聲）
const MODES = (process.env.MODES || 'off,auto').split(',');
const SHOTS = Number(process.env.SHOTS) || 4;
const WIDTH = Number(process.env.WIDTH) || 1920;
const HEIGHT = Number(process.env.HEIGHT) || 1046;
const OUT = path.join(require('os').homedir(), '.cache', 'ba-probe', 'dsfx_ab');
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
  if (why) console.log('[ab] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', require('path').join(require('os').homedir(), '.cache', 'ba-probe', 'ud-dsfx-ab'));

const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitReady() {
  const t0 = Date.now();
  while (Date.now() - t0 < WAIT_S * 1000) {
    await sleep(1000);
    const st = await win.webContents.executeJavaScript(`JSON.stringify((() => {
      const d = window.__particleDebug ? window.__particleDebug() : null;
      const arr = d ? [...d.stars, ...d.others] : [];
      return { c: document.querySelectorAll('canvas').length, s: arr.length,
               live: arr.reduce((a, x) => a + (x.live || 0), 0), lobby: d ? d.lobby : null,
               dsfx: arr.filter((x) => x.dsfx).length }; })())`);
    const o = JSON.parse(st);
    const key = LOBBY.toLowerCase().replace(/_?home$/, '');
    if (o.c > 0 && o.s > 0 && o.live > 0 && (o.lobby || '').toLowerCase().startsWith(key)) {
      return { ready: true, secs: (Date.now() - t0) / 1000, dsfx: o.dsfx, systems: o.s, live: o.live };
    }
  }
  return { ready: false, secs: WAIT_S };
}

async function fps() {
  return win.webContents.executeJavaScript(`new Promise((r) => {
    let n = 0; const t0 = performance.now();
    function f() { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f);
                   else r(+(n / ((performance.now() - t0) / 1000)).toFixed(1)); }
    requestAnimationFrame(f);
  })`);
}

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  fs.mkdirSync(OUT, { recursive: true });
  win = new BrowserWindow({ width: WIDTH, height: HEIGHT, useContentSize: true, show: true,
                            webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  win.webContents.on('console-message', (_e, level, message) => {
    const known = /Content Security Policy|data:image\/png/.test(message);
    if (!known && (level >= 3 || /Uncaught|TypeError|ReferenceError/.test(message))) errors.push(message.slice(0, 200));
    if (process.env.DEBUG_CONSOLE || message.includes('[particles]')) console.log('[console] ' + message.slice(0, 200));
  });

  for (const mode of MODES) {
    const q = mode === 'auto' ? '' : `&dsfx=${mode}`;
    const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1${q}`;
    console.log(`\n[ab] === ${mode} === ${url}`);
    win.loadURL(url);
    await sleep(400);
    win.webContents.reload();
    const r = await waitReady();
    console.log(`[ab] 就緒=${r.ready}（${r.secs.toFixed(1)}s）系統=${r.systems} 活粒子=${r.live} DSFX=${r.dsfx}`);
    if (!r.ready) continue;
    await sleep(IDLE_S * 1000);
    const f = await fps();
    console.log(`[ab] FPS=${f}`);
    for (let i = 0; i < SHOTS; i++) {
      const img = await win.webContents.capturePage();
      const fn = path.join(OUT, `${LOBBY}_${mode}_${i}.png`);
      fs.writeFileSync(fn, img.toPNG());
      console.log(`[ab] 拍下 ${fn}`);
      if (i < SHOTS - 1) await sleep(1500);
    }
  }
  console.log(`\n[ab] console 錯誤: ${errors.length ? errors.join(' | ') : '無'}`);
  finish(errors.length ? 1 : 0);
});
