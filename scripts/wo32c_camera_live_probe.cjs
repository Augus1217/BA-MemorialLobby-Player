#!/usr/bin/env node
// WO32c 鏡頭偏掉診斷：讀 dev 視窗的 __layout() 逐幀數值。
// 用法：xvfb-run -a npx electron scripts/wo32c_camera_live_probe.cjs
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const OUT = path.join(os.homedir(), '.cache/ba-probe/wo32c/camera_live.json');
app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe/wo32c/userData'));
const URL = 'http://127.0.0.1:5173/index.html#lobby=Hanako_home&fx=1&autostart=1&LAYOUT=1';
const SAMPLES = [4000, 6000, 9000, 13000, 17000, 21000];
const t0 = Date.now();

const EXPR = `(() => { try {
  const L = typeof window.__layout === 'function' ? window.__layout() : null;
  return {
    ready: !!L,
    lobby: L && L.lobby,
    vw: L && L.vw, vh: L && L.vh,
    charScale: L && L.charScale,
    cameraTargetY: L && L.cameraTargetY,
    cameraBoneName: L && L.cameraBoneName,
    cameraBoneWorldY: L && L.cameraBoneWorldY,
    sceneBiasY: L && L.sceneBiasY,
    sceneBiasYScale: L && L.sceneBiasYScale,
    spinePos: L && L.spinePos,
    spineBox: L && L.spineBox,
    bars: L && L.bars,
  };
  } catch (e) { return { jsError: String(e), layoutType: typeof window.__layout }; }
})()`;

app.disableHardwareAcceleration();

async function run() {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false,
    webPreferences: { nodeIntegration: false, contextIsolation: true } });
  await w.loadURL(URL);
  const samples = [];
  for (const at of SAMPLES) {
    const wait = at - (Date.now() - t0);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    let s;
    try {
      s = await w.webContents.executeJavaScript(EXPR, true);
    } catch (e) {
      s = { error: String((e && e.message) || e) };
    }
    samples.push({ at, ...s });
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ url: URL, samples }, null, 2));
  console.log(JSON.stringify(samples, null, 1));
}

app.whenReady().then(run).then(() => app.exit(0)).catch((e) => {
  console.error('FATAL', e);
  app.exit(1);
});
