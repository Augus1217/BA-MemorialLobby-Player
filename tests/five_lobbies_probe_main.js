// 五廳修復回歸探針（2026-12-21）：Aru/Fuuka/Momoi/Wakamo/Yuzu 的本地索引補回本體 skel/atlas 後，
// 真的在 App 裡切過去、開場要播完、不能有未捕捉例外或死貼圖。
// 用法：DISPLAY=:0 W=1600 H=900 ./node_modules/.bin/electron tests/five_lobbies_probe_main.js
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('mute-audio');
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const W = Number(process.env.W) || 1600, H = Number(process.env.H) || 900;
const LOBBIES = ['Aru_home', 'Fuuka_home', 'Momoi_home', 'Wakamo_home', 'Yuzu_home'];
let vite = null, win = null, done = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`[five] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`); };
const pageErrors = [];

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
  if (why) console.log('[five] ' + why);
  try { if (vite) vite.kill(); } catch {}
  try { const fails = results.filter((r) => !r.ok); console.log(`[five] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(require('os').homedir(), '.cache', 'ba-probe', 'ud-five'));
const js = (code) => win.webContents.executeJavaScript(code);

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  try { win.webContents.setAudioMuted(true); } catch {}
  win.webContents.on('console-message', (_e, level, message) => {
    const msg = String(message);
    // 已知噪音（ui26 探針同樣忽略）：CSP 擋 connect-src data:image 的 1×1 探測圖。
    if (msg.includes("Connecting to 'data:image/") || msg.includes('Fetch API cannot load data:image/')) return;
    if (level >= 3) pageErrors.push(msg.slice(0, 300));
  });
  win.loadURL(`${DEV_URL}/#lobby=Hanako_home&autostart=1&vignette=0&fx=1&skipUpdate=1`);
  await sleep(400);
  win.webContents.reload();

  let ready = false;
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    const ok = await js(`(() => {
      const ls = document.getElementById('loadingScreen');
      if (ls) { const cs = getComputedStyle(ls); if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05) return false; }
      const fade = document.getElementById('fade');
      if (fade && (fade.classList.contains('on') || parseFloat(getComputedStyle(fade).opacity) > 0.05)) return false;
      const hud = document.getElementById('hud');
      return !!hud && (parseFloat(getComputedStyle(hud).opacity) || 0) > 0.5;
    })()`).catch(() => false);
    if (ok) { ready = true; break; }
  }
  if (!ready) return finish(2, 'App 未就緒');
  await sleep(1500);

  for (const key of LOBBIES) {
    const before = pageErrors.length;
    await js(`window.ba_debug.selectLobby(${JSON.stringify(key)})`);
    let st = null;
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      st = await js(`(() => {
        const s = window.ba_debug?.state?.() || {};
        const fade = document.getElementById('fade');
        return { introBlock: s.introBlock, busy: s.busy, fadeOn: !!fade && (fade.classList.contains('on') || parseFloat(getComputedStyle(fade).opacity) > 0.05),
          err: document.getElementById('err')?.textContent?.trim() || '', anim: window.ba_debug?.animProbe?.(), dead: window.ba_debug?.deadTexScan?.().dead?.length };
      })()`).catch(() => null);
      if (st && st.introBlock === false && st.busy == null && !st.fadeOn) break;
    }
    await sleep(600);
    const fin = await js(`(() => ({
      err: document.getElementById('err')?.textContent?.trim() || '',
      anim: window.ba_debug?.animProbe?.(),
      dead: window.ba_debug?.deadTexScan?.().dead?.length,
      st: window.ba_debug?.state?.(),
    }))()`);
    check(`five-${key}-loaded`, !!fin.anim && fin.anim[0] && !fin.anim[0].endsWith(':null') && !fin.err, { anim: fin.anim, err: fin.err });
    check(`five-${key}-intro-done`, fin.st && fin.st.introBlock === false, { introBlock: fin.st?.introBlock, busy: fin.st?.busy });
    check(`five-${key}-no-dead-textures`, fin.dead === 0, { dead: fin.dead });
    check(`five-${key}-no-error-console`, pageErrors.length === before, { added: pageErrors.slice(before, before + 2) });
  }
  check('five-all-clean', pageErrors.length === 0, { pageErrors: pageErrors.slice(0, 3) });
  finish(results.every((r) => r.ok) ? 0 : 1);
});
