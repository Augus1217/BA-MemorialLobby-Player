#!/usr/bin/env node
// 用 Electron 自己的 capturePage 存全畫面 PNG（CUA 截圖通道在本機不穩定時的替代）。
// 用法：xvfb-run -a npx electron scripts/wo32c_capture.cjs <out.png> [wait_ms]
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const OUT = path.resolve(process.argv[2] || path.join(
  require('node:os').homedir(), '.cache/ba-probe/wo32c/shot.png'));
const WAIT = Number(process.argv[3] || 16000);
const URL = 'http://127.0.0.1:5173/index.html#lobby=Hanako_home&fx=1&autostart=1';

async function run() {
  const w = new BrowserWindow({ width: 1600, height: 900, show: true,
    webPreferences: { nodeIntegration: false, contextIsolation: true } });
  await w.loadURL(URL);
  await new Promise(r => setTimeout(r, WAIT));
  const img = await w.webContents.capturePage();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, img.toPNG());
  console.log('saved', OUT, img.getSize());
}
app.whenReady().then(run).then(() => app.exit(0)).catch(e => {
  console.error('FATAL', e); app.exit(1);
});
