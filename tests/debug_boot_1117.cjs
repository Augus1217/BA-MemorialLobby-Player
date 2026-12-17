#!/usr/bin/env node
// 快速 boot 除錯：載入頁面 25 秒，抓 console error 與 boot 卡點。
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const os = require('node:os');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-debugboot'));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
  const logs = [];
  w.webContents.on('console-message', (_e, level, msg, line, src) => {
    logs.push(`L${level} ${String(msg).slice(0, 1500)} (${String(src).split('/').pop()}:${line})`);
  });
  await w.loadURL('http://127.0.0.1:5173/index.html#lobby=Hanako_home&fx=1&autostart=1&skipUpdate=1');
  for (let i = 0; i < 25; i++) {
    await sleep(1000);
  }
  const st = await w.webContents.executeJavaScript(`JSON.stringify({
    canvases: document.querySelectorAll('canvas').length,
    lobby: (window.__particleDebug ? window.__particleDebug().lobby : null),
    bootText: document.body ? document.body.innerText.slice(0, 300) : '' })`).catch((e) => `{"err":"${String(e).slice(0, 120)}"}`);
  console.log('=== STATE ===');
  console.log(st);
  console.log('=== ERRORS/WARNINGS (last 25) ===');
  for (const l of logs.filter((x) => /初始化失敗|compile|shader|Shader|GLSL|post filter|extra mesh|sfx|Ambient/.test(x)).slice(-15)) console.log(l.slice(0, 600));
  app.exit(0);
});
