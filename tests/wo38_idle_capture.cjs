#!/usr/bin/env node
// WO38：抓「我們端」大廳 idle 單幀（可選 ba_debug.setChroma 覆寫做 CA A/B）。
// 沿用 wo35_intro_capture.cjs 的「單幀／單 Electron」紀律（連續 capturePage 會卡死）。
//
// 用法：
//   OUT=<dir> LOBBY=Hanako_home W=1920 H=1046 HUD=0 SETTLE_S=15 [CHROMA=0] TAG=caoff \
//     xvfb-run -a npx electron tests/wo38_idle_capture.cjs
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const W = Number(process.env.W) || 1920;
const H = Number(process.env.H) || 1046;
const OUT = process.env.OUT || path.join(os.homedir(), '.cache', 'ba-probe', 'wo38_idle');
const SETTLE_S = Number(process.env.SETTLE_S || 15);   // 進入 idle 後再等的秒數
const INTRO_GATE = Number(process.env.INTRO_GATE || 12.5); // intro 結束門檻（各廳 intro 長度不同：Hanako 12.83/Kayoko 13.8/Yuuka 7.4667）
const MAX_WAIT_S = Number(process.env.MAX_WAIT_S || 90);
const CHROMA = process.env.CHROMA;                     // 未設＝不動；設 0＝關 CA
const TAG = process.env.TAG || (CHROMA === '0' ? 'caoff' : 'caon');
const HUD = process.env.HUD === '0' ? '&hud=0' : '';
const URL = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1${HUD}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const POLL = `JSON.stringify((() => { try {
  const f = window.ba_debug && window.ba_debug.flash;
  const sys = window.__particleSystemsRef ? window.__particleSystemsRef() : null;
  return { introTime: f && f.introTime ? f.introTime() : null,
           nSys: sys ? sys.length : 0,
           live: sys ? sys.reduce((a, x) => a + (x.live || 0), 0) : 0 };
} catch (e) { return { err: String(e) }; } })())`;

let done = false;
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[wo38-idle] ' + why);
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', `ud-wo38-idle-${TAG}-${String(SETTLE_S)}`));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({ width: W, height: H, show: false, useContentSize: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  // loadURL 偶發 ERR_ABORTED（WO35 同型 reload 競態）⇒ 重試 3 次
  let loaded = false;
  for (let i = 0; i < 3 && !loaded; i++) {
    try { await win.loadURL(URL); loaded = true; }
    catch (e) { console.log('[wo38-idle] loadURL retry', i, e.code || e.message); await sleep(1200); }
  }
  if (!loaded) return finish(4, 'loadURL 三次失敗');
  await sleep(400);
  win.webContents.reload();

  // 等 intro 武裝（introTime>=0 && nSys>0），再等 intro 結束（>13s 或 -1）＋ SETTLE_S
  const t0 = Date.now();
  let st = null;
  while (Date.now() - t0 < MAX_WAIT_S * 1000) {
    const raw = await win.webContents.executeJavaScript(POLL, true).catch((e) => 'exec-err:' + e.message);
    try { st = JSON.parse(raw); } catch { st = null; }
    if (st && st.nSys > 0 && st.introTime !== null && st.introTime >= 0) break;
    await sleep(200);
  }
  if (!st || st.nSys === 0 || st.introTime === null)
    return finish(3, `intro 未武裝（最後 ${JSON.stringify(st)}）`);
  // 等 intro 真的結束：必須先觀察到 introTime > 13.5，其後的 -1 才算「結束後 disarm」
  // （實測：intro 剛武裝的競態下 introTime 也可能瞬間 -1 ⇒ 提前退出會抓到 intro 中段）
  const t1 = Date.now();
  let seenPast = false;
  while (Date.now() - t1 < MAX_WAIT_S * 1000) {
    const raw = await win.webContents.executeJavaScript(POLL, true).catch(() => null);
    try { st = JSON.parse(raw); } catch { st = null; }
    if (st && st.introTime !== null) {
      if (st.introTime > INTRO_GATE) seenPast = true;
      if (seenPast && (st.introTime < 0 || st.introTime > INTRO_GATE)) break;
    }
    await sleep(200);
  }
  if (!seenPast) return finish(5, `intro 未觀察到 >${INTRO_GATE}（最後 ${st ? st.introTime : 'null'}）`);
  await sleep(SETTLE_S * 1000);
  if (CHROMA !== undefined) {
    await win.webContents.executeJavaScript(
      `JSON.stringify(window.ba_debug && window.ba_debug.setChroma ? window.ba_debug.setChroma(${CHROMA}) : 'NO_DEBUG')`, true)
      .catch((e) => console.log('[wo38-idle] setChroma err:', e.message));
    await sleep(600);
  }
  const img = await win.webContents.capturePage();
  const f = path.join(OUT, `idle_${TAG}.png`);
  fs.writeFileSync(f, img.toPNG());
  const meta = { tag: TAG, settle_s: SETTLE_S, chroma: CHROMA === undefined ? null : Number(CHROMA),
    introTime_last: st ? st.introTime : null, nSys: st ? st.nSys : null, live: st ? st.live : null,
    file: path.basename(f), size: img.getSize() };
  fs.writeFileSync(path.join(OUT, `idle_${TAG}.json`), JSON.stringify(meta, null, 1));
  console.log(`[wo38-idle] TAG=${TAG} chroma=${meta.chroma} live=${st ? st.live : '?'} → ${meta.file}`);
  finish(0);
}).catch((e) => { console.error('FATAL', e); finish(1); });
