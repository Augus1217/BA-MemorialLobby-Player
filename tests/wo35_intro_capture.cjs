#!/usr/bin/env node
// WO35 遠端目視用：抓「我們端」大廳 intro 的**單一時間點**一幀。
//
// 為什麼一次只抓一幀：intro 期連續 capturePage() 會卡死（實測第 2 幀後
// 無回應，外層 timeout 124）。改由 shell 對每個時間點各開一次 Electron，
// 每次只抓一幀就退出，穩定且時間軸由虛擬 intro 時鐘對齊。
//
// 用法（單點）：
//   OUT=<dir> LOBBY=Hanako_home T=2.5 W=1920 H=1046 HUD=0 \
//     xvfb-run -a npx electron tests/wo35_intro_capture.cjs
// 由 scripts/wo35_intro_capture_all.sh 迴圈呼叫。
//
// ⚠️ 不假設兩端秒數相等：遊戲錄影是「劇情→進大廳」的完整過程，大廳進場
// 在 ~21–34s；我們端是純大廳從 introTime=0 起。這是「同一次開場演出的形態
// 對照」，不是逐幀像素等價；逐幀比對需要 E7 使用者目視定相位。
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const W = Number(process.env.W) || 1920;
const H = Number(process.env.H) || 1046;
const OUT = process.env.OUT || path.join(os.homedir(), '.cache', 'ba-probe', 'wo35_intro');
const TARGET = Number(process.env.T || 2.5);       // 目標 intro 虛擬時鐘秒數
const MAX_WAIT_S = Number(process.env.MAX_WAIT_S || 75);
const HUD = process.env.HUD === '0' ? '&hud=0' : '';
const URL = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1${HUD}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const POLL = `JSON.stringify((() => { try {
  const f = window.ba_debug && window.ba_debug.flash;
  const sys = window.__particleSystemsRef ? window.__particleSystemsRef() : null;
  return { introTime: f && f.introTime ? f.introTime() : null,
           nSys: sys ? sys.length : 0,
           live: sys ? sys.reduce((a, x) => a + (x.live || 0), 0) : 0,
           byName: sys ? sys.map(x => [x.name, x.live, x.noEmit]) : [] };
} catch (e) { return { err: String(e) }; } })())`;

let done = false;
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[intro-cap] ' + why);
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', `ud-wo35-intro-${String(TARGET).replace('.', '_')}`));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({ width: W, height: H, show: false, useContentSize: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  await win.loadURL(URL);
  await sleep(400);
  win.webContents.reload();

  // 等 intro 時鐘武裝（開機 ~14–22s），再等到目標 introTime
  const t0 = Date.now();
  let st = null;
  while (Date.now() - t0 < MAX_WAIT_S * 1000) {
    const raw = await win.webContents.executeJavaScript(POLL, true).catch((e) => 'exec-err:' + e.message);
    try { st = JSON.parse(raw); } catch { st = null; }
    if (st && st.nSys > 0 && st.introTime !== null && st.introTime >= TARGET) break;
    await sleep(200);
  }
  if (!st || st.nSys === 0 || st.introTime === null || st.introTime < TARGET)
    return finish(3, `目標 introTime=${TARGET} 未到（最後 ${st ? st.introTime : 'null'}）`);

  const img = await win.webContents.capturePage();
  const tag = String(TARGET).replace('.', '_');
  const f = path.join(OUT, `intro_${tag}s.png`);
  fs.writeFileSync(f, img.toPNG());
  const meta = { t: TARGET, introTime: st.introTime, nSys: st.nSys, live: st.live,
    byName: st.byName, file: path.basename(f), size: img.getSize() };
  fs.writeFileSync(path.join(OUT, `intro_${tag}s.json`), JSON.stringify(meta, null, 1));
  console.log(`[intro-cap] t=${TARGET}s introTime=${st.introTime.toFixed(2)} live=${st.live} → ${meta.file}`);
  finish(0);
}).catch((e) => { console.error('FATAL', e); finish(1); });
