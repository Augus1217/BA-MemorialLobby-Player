// 骨骼跟隨驗證 harness（2026-10-25）：採樣 __particleDebug 的星點螢幕位置
// 用法：MODE=static|follow ./node_modules/.bin/electron /tmp/opencode/starfollow_main.js
// 輸出：/tmp/opencode/bf/<MODE>.jsonl + 兩張截圖（intro 期 + idle 期）
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

const REPO = '/home/augus/BA-MemorialLobby-Player';
const DEV_URL = 'http://127.0.0.1:5173';
const MODE = process.env.MODE || 'static';
const DUR_S = Number(process.env.DUR_S || 70);
const OUTDIR = '/tmp/opencode/bf';
let vite = null, win = null, done = false;
const lines = [];
const shots = [];

function probeDevUrl(timeout = 1000) {
  return new Promise((resolve) => {
    const req = http.get(DEV_URL, { timeout }, (res) => { res.destroy(); resolve(true); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}
async function ensureVite() {
  if (await probeDevUrl()) return;
  vite = spawn('node', [path.join(REPO, 'node_modules', 'vite', 'bin', 'vite.js')],
    { cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('vite timeout')), 20000);
    const onData = (d) => { if (d.toString().includes('Local:')) { clearTimeout(t); resolve(); } };
    vite.stdout.on('data', onData); vite.stderr.on('data', onData);
    vite.on('exit', () => reject(new Error('vite exit')));
  });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[bf] ' + why);
  try { fs.writeFileSync(`${OUTDIR}/${MODE}.jsonl`, lines.join('\n') + '\n'); } catch {}
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', `/tmp/bq/ud-bf-${MODE}-${process.pid}`);

const SAMPLE_JS = `(() => {
  const d = window.__particleDebug ? window.__particleDebug() : null;
  const f = window.ba_debug && window.ba_debug.flash;
  let t = null; try { t = f ? f.introTime() : null; } catch (e) {}
  const err = (document.getElementById("err") || ({ textContent: null })).textContent;
  const ls = (document.getElementById("loadingScreen") || ({ className: "-" })).className;
  return { wall: Date.now(), t, d, err, ls };
})()`;

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite failed: ' + e.message); }
  fs.mkdirSync(OUTDIR, { recursive: true });
  win = new BrowserWindow({ width: 1920, height: 1046, useContentSize: true, show: true, webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  const extra = MODE === 'follow' ? '&boneFollow=1' : '';
  win.loadURL(`${DEV_URL}/#lobby=Hanako_home&autostart=1&vignette=0&starOk=1${extra}`);
  const t0 = Date.now();
  let introT0 = 0;                 // introSeen 時刻（截圖錨點）
  const shotOffsets = [3, 10, 35]; // intro 期兩張 + idle 一張
  const shotDone = new Set();
  const tick = setInterval(async () => {
    if (done) return;
    const el = (Date.now() - t0) / 1000;
    let r = null;
    try { r = await win.webContents.executeJavaScript(SAMPLE_JS, true); } catch (e) { return; }
    if (!r || !r.d) { return; }
    const seen = typeof r.t === 'number' && r.t >= 0;
    if (seen && !introT0) { introT0 = Date.now(); console.log(`[bf] intro armed at el=${el.toFixed(1)}`); }
    lines.push(JSON.stringify({ el: +el.toFixed(2), t: r.t, introSeen: !!introT0, err: r.err, ls: r.ls,
      spineOrigin: r.d.spineOrigin, allLayerBone: r.d.allLayerBone, allLayerScale: r.d.allLayerScale,
      stars: (r.d.stars || []).map((s) => ({ n: s.name, x: s.x, y: s.y, live: s.live, intro: s.intro,
        parts: (s.parts || []).slice(0, 4) })) }));
    if (introT0) {
      const since = (Date.now() - introT0) / 1000;
      for (const off of shotOffsets) {
        if (since >= off && !shotDone.has(off)) {
          shotDone.add(off);
          try {
            const img = await win.webContents.capturePage();
            fs.writeFileSync(`${OUTDIR}/${MODE}_intro+${off}.png`, img.toPNG());
            console.log(`[bf] shot intro+${off}`);
          } catch (e) { console.log('[bf] capture fail: ' + e.message); }
        }
      }
    }
    if (el > DUR_S) finish(0, `done (${lines.length} samples)`);
  }, 500);
  setTimeout(() => finish(2, 'hard timeout'), (DUR_S + 30) * 1000);
});
