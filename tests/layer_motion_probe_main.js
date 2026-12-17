// layer_motion_probe_main.js — 分離「粒子自身」與「骨隨層」的運動（除錯用）
// 用法：LOBBY=Hanako_home WAIT_S=45 npx electron tests/layer_motion_probe_main.js
// 取 __particleDebug 兩次，算：
//   - allLayerBone 位移（層）
//   - 每系統 container 位移（層＋系統容器）
//   - 每系統第一顆粒子 global 位移、以及 (global - container) 位移（粒子自身）
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const WAIT_S = Number(process.env.WAIT_S) || 45;
const SETTLE_S = Number(process.env.SETTLE_S) || 0;
const GAP_MS = Number(process.env.GAP_MS) || 2500;
let vite = null, win = null, done = false;
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[probe] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'layer'));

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
const sample = async () => {
  const raw = await win.webContents.executeJavaScript('JSON.stringify(window.__particleDebug())');
  return JSON.parse(raw);
};

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: 1280, height: 800, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1`;
  win.loadURL(url);
  await new Promise((r) => setTimeout(r, 400));
  win.webContents.reload();
  const t0 = Date.now();
  let ready = false;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await new Promise((r) => setTimeout(r, 1000));
    const st = await win.webContents.executeJavaScript(`JSON.stringify({
      d: !!window.__particleDebug, s: (window.__particleSystemsRef ? window.__particleSystemsRef().length : 0),
      live: (window.__particleSystemsRef ? window.__particleSystemsRef().reduce((a,x)=>a+(x.live||0),0) : 0) })`);
    const o = JSON.parse(st);
    if (o.d && o.s > 0 && o.live > 0) { ready = true; break; }
  }
  if (!ready) return finish(2, '就緒逾時');
  if (SETTLE_S > 0) {
    console.log(`[probe] settle ${SETTLE_S}s（等 intro 結束進 idle）`);
    await new Promise((r) => setTimeout(r, SETTLE_S * 1000));
  }
  const a = await sample();
  await new Promise((r) => setTimeout(r, GAP_MS));
  const b = await sample();
  const dt = GAP_MS / 1000;
  const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  console.log(`[layer] spineOrigin ${JSON.stringify(a.spineOrigin)} -> ${JSON.stringify(b.spineOrigin)}  ` +
    `${a.spineOrigin && b.spineOrigin ? (dist(a.spineOrigin, b.spineOrigin) / dt).toFixed(1) : '?'} px/s`);
  console.log(`[layer] allLayerBone ${JSON.stringify(a.allLayerBone)} -> ${JSON.stringify(b.allLayerBone)}  ` +
    `${a.allLayerBone && b.allLayerBone ? (dist(a.allLayerBone, b.allLayerBone) / dt).toFixed(1) : '?'} px/s` +
    `  scale ${JSON.stringify(a.allLayerScale)}`);
  const bById = new Map();
  for (const r of [...(b.stars || []), ...(b.others || [])]) {
    for (const p of (r.parts || [])) bById.set(`${r.name}|${p[3]}`, { r, p });
  }
  for (const r of [...(a.stars || []), ...(a.others || [])]) {
    for (const p of (r.parts || [])) {
      const m = bById.get(`${r.name}|${p[3]}`);
      if (!m) continue;
      const r2 = m.r, p2 = m.p;
      const cMove = dist([r.x, r.y], [r2.x, r2.y]) / dt;
      const gMove = dist([p[0], p[1]], [p2[0], p2[1]]) / dt;
      const l1 = [p[0] - r.x, p[1] - r.y], l2 = [p2[0] - r2.x, p2[1] - r2.y];
      const lMove = dist(l1, l2) / dt;
      console.log(`[${r.name}#${p[3]}] container=${cMove.toFixed(1)}px/s  particleGlobal=${gMove.toFixed(1)}px/s  particleLocal=${lMove.toFixed(1)}px/s`);
    }
  }
  finish(0);
});
