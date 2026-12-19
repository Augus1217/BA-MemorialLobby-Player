// BGM 換廳迴歸探針（2026-12-20）：切換大廳時，上一個大廳的 BGM 必須停掉（不可被 .ogg→.m4a 回退復活）。
// 用法：DISPLAY=:0 LOBBY=Hanako_home TARGET=Asuna_home ./node_modules/.bin/electron tests/bgm_switch_probe_main.js
// 原理：在頁面攔截 HTMLMediaElement.prototype.play/pause 記錄呼叫；用 ba_debug.selectLobby 切廳，
// 斷言①切廳後只有新 BGM 在播（playing 元素數＝1）②舊 BGM 被 pause ③沒有任何 play 呼叫指向舊 BGM 檔名（回退復活的指紋）。
// exit：0 全過／1 有 FAIL／2 環境失敗。輸出到 stdout，不寫檔。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const ROOT = path.join(__dirname, '..');
const LOBBY = process.env.LOBBY || 'Hanako_home';
const TARGET = process.env.TARGET || 'Asuna_home';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  vite = spawn('node', [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('vite timeout')), 20000);
    const onData = (d) => { if (d.toString().includes('Local:')) { clearTimeout(t); resolve(); } };
    vite.stdout.on('data', onData); vite.stderr.on('data', onData);
    vite.on('exit', () => reject(new Error('vite exit')));
  });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[bgmprobe] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(require('os').homedir(), '.cache', 'ba-probe', 'ud-bgm'));
const js = (code) => win.webContents.executeJavaScript(code);

async function waitSwitch(target, timeoutMs = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    await sleep(400);
    const st = await js(`({ lobby: window.ba_debug.lobbyKey(), fadeOn: document.body.classList.contains('fade-on') })`);
    if (st.lobby === target && !st.fadeOn) return true;
  }
  return false;
}

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: 1600, height: 900, show: true, webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3 && !/Content Security Policy|data:image\/png/.test(message)) errors.push(message.slice(0, 160));
  });
  win.loadURL(`${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1&lang=tw`);
  await sleep(400);
  win.webContents.reload();
  const t0 = Date.now();
  let ready = false;
  while (Date.now() - t0 < 60000) {
    await sleep(1000);
    const ok = await js(`!!(window.__particleDebug && (() => { const d = window.__particleDebug(); return (d.stars.length + d.others.length) > 0; })())`);
    if (ok) { ready = true; break; }
  }
  if (!ready) return finish(2, '就緒=false');
  await sleep(3000);

  // 攔截 play/pause（含舊元素的 pause 呼叫與任何復活的 play 呼叫）
  await js(`(() => {
    window.__bgmTrace = []; window.__mediaEls = [];
    const P = HTMLMediaElement.prototype;
    const origPlay = P.play, origPause = P.pause;
    P.play = function () {
      window.__bgmTrace.push({ t: Date.now(), op: 'play', src: String(this.src) });
      if (!window.__mediaEls.includes(this)) window.__mediaEls.push(this);
      return origPlay.apply(this, arguments);
    };
    P.pause = function () {
      window.__bgmTrace.push({ t: Date.now(), op: 'pause', src: String(this.src) });
      return origPause.apply(this, arguments);
    };
    return true;
  })()`);

  const snap = () => js(`({
    bgm: window.ba_debug.bgm(),
    trace: window.__bgmTrace.slice(),
    els: window.__mediaEls.map(el => ({ src: String(el.src).split('/').pop(), paused: el.paused, ended: el.ended })),
  })`);

  let fails = 0, ran = 0;
  async function checkSwitch(tag, target) {
    const before = await js(`window.ba_debug.bgm()`);
    const mark = await js(`window.__bgmTrace.length`);
    await js(`window.ba_debug.selectLobby(${JSON.stringify(target)})`);
    const okSwitch = await waitSwitch(target);
    await sleep(1500);
    const s = await snap();
    const tr = s.trace.slice(mark);
    const plays = tr.filter((e) => e.op === 'play');
    const playing = s.els.filter((e) => !e.paused && !e.ended);
    const oldBase = String(before.file || '').replace(/\.(ogg|m4a)$/i, '');   // 舊檔名去副檔名（回退會變 .m4a）
    const oldStopped = tr.some((e) => e.op === 'pause' && e.src.includes(oldBase))
      || !playing.some((e) => e.src.includes(oldBase));
    const revivedOld = plays.some((e) => e.src.includes(oldBase));       // 回退復活的指紋（舊檔 .m4a 被重播）
    const newPlaying = s.bgm && s.bgm.file && s.bgm.paused === false && playing.length === 1 && playing[0].src.startsWith(String(s.bgm.file).replace(/\.(ogg|m4a)$/i, ''));
    const checks = [
      ['switch', okSwitch],
      ['diffBgm', !!before.file && !!s.bgm.file && before.file !== s.bgm.file],
      ['oldStopped', oldStopped],
      ['noRevive', !revivedOld && plays.length === 1],
      ['onePlayingNew', !!newPlaying],
    ];
    for (const [name, ok] of checks) {
      ran += 1; if (!ok) fails += 1;
      console.log(`[bgmprobe] ${tag} ${name.padEnd(14)} ${ok ? 'PASS' : 'FAIL'}`);
    }
    console.log(`[bgmprobe] ${tag} before=${JSON.stringify(before)} after=${JSON.stringify(s.bgm)} plays=${JSON.stringify(plays.map((p) => p.src.split('/').pop()))} playing=${JSON.stringify(playing.map((p) => p.src))}`);
  }

  await checkSwitch('s1', TARGET);
  await checkSwitch('s2', LOBBY);
  console.log('[bgmprobe] console 錯誤:', errors.length ? errors.join(' | ') : '無');
  console.log(`[bgmprobe] 結果：${ran} 項，FAIL ${fails} → ${(fails === 0 && errors.length === 0) ? 'PASS' : 'FAIL'}`);
  finish(fails === 0 && errors.length === 0 ? 0 : 1);
});
