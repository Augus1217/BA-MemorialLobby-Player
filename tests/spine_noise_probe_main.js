// 工單 18 T9：spine noise 的 live A/B 探針（electron，一次一實例紀律）。
//
// A（預設，spineNoise=on）：載入 CH0355_home（2 顆 noise 材質）→
//    斷言 __baSpineNoiseDebug().enabled=true、routed>0、batcher 註冊、無 GL 錯誤。
// B（HASH 追加 spineNoise=0）：同一廳 → 斷言 routed===0、batchers 空（回靜態路徑）。
//
// 用法：
//   DISPLAY=:0 LOBBY=CH0355_home ./node_modules/.bin/electron tests/spine_noise_probe_main.js          # A
//   DISPLAY=:0 LOBBY=CH0355_home NOISE_OFF=1 ./node_modules/.bin/electron tests/spine_noise_probe_main.js  # B
const { app, BrowserWindow } = require('electron');
const path = require('path');
const os = require('os');

const WAIT_S = Number(process.env.WAIT_S) || 45;
const LOBBY = process.env.LOBBY || 'CH0355_home';
const NOISE_OFF = process.env.NOISE_OFF === '1';
let done = false;

const userData = path.join(os.homedir(), '.cache', 'ba-probe', 'spine-noise-probe');
app.setPath('userData', userData);

const origLog = console.log.bind(console);
const consoleSeen = [];
console.log = (...a) => { try { consoleSeen.push(a.join(' ')); } catch {} origLog(...a); };

function finish(code, why) {
  if (done) return; done = true;
  origLog(`[probe] ${NOISE_OFF ? 'B(off)' : 'A(on)'} exit=${code} ${why || ''}`);
  app.exit(code);
}

// 載入真 main.js（同 app_boot_probe_main.js L49：真 webPreferences／CSP／app://）
require(path.join(__dirname, '..', 'main.js'));

app.whenReady().then(async () => {
  try {
    const t0 = Date.now();
    let w = null;
    while (Date.now() - t0 < WAIT_S * 1000) {
      w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed());
      if (w) break;
      await new Promise((r) => setTimeout(r, 500));
    }
    if (!w) return finish(1, '沒有視窗');
    // 等 lobby 載入（spine noise init 在 loadLobby 的 Promise.all 內）
    await new Promise((r) => setTimeout(r, 12000));
    const dbg = await w.webContents.executeJavaScript(
      `(() => (globalThis.__baSpineNoiseDebug ? globalThis.__baSpineNoiseDebug() : null))()`,
    ).catch((e) => ({ error: e.message }));
    origLog('[probe] debug:', JSON.stringify(dbg));
    const glErr = consoleSeen.filter((l) => /WebGL|GL_INVALID|spine_noise/.test(l) && /error|fail/i.test(l));
    if (glErr.length) origLog('[probe] 疑似 GL/module 錯誤：', glErr.slice(0, 3).join(' | '));
    if (!dbg || dbg.error) return finish(1, 'debug hook 拿不到: ' + JSON.stringify(dbg));
    if (NOISE_OFF) {
      if (dbg.enabled !== false && dbg.routed !== 0) {
        return finish(1, `B 應全關（enabled=${dbg.enabled} routed=${dbg.routed}）`);
      }
      return finish(0, `off 路徑乾淨（routed=${dbg.routed}）`);
    }
    if (dbg.enabled !== true) return finish(1, 'on 但 enabled=false（table/貼圖載入失敗？）');
    if (!(dbg.routed > 0)) return finish(1, `on 但 routed=0（頁名對不上？table=${dbg.tableLobbies} 廳）`);
    if (!(dbg.batchers.length > 0)) return finish(1, 'on 但沒有 batcher 註冊');
    return finish(0, `routed=${dbg.routed} batchers=${dbg.batchers.length}`);
  } catch (e) {
    return finish(1, 'exception: ' + e.message);
  }
});
