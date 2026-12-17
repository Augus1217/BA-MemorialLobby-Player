#!/usr/bin/env node
// §G20/§G21 A/B 單張 capture。FLAGS 環境變數追加 URL hash 旗標
// （例：FLAGS='g20=off&g21=off'＝修復前對照組）。
// 用法：FLAGS='g20=off' INTRO_MS=22000 xvfb-run -a npx electron tests/wo33fix_capture_ab.cjs out.png
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const OUT = path.resolve(process.argv[2] || path.join(os.homedir(), '.cache/ba-probe/wo33fix/shot.png'));
const INTRO_MS = Number(process.argv[3] || process.env.INTRO_MS || 22000);
const MAX_WAIT_S = Number(process.env.MAX_WAIT_S || 120);
const LOBBY = process.env.LOBBY || 'Hanako_home';
const FLAGS = process.env.FLAGS || '';
const URL = `http://127.0.0.1:5173/index.html#lobby=${LOBBY}&fx=1&autostart=1&LAYOUT=1${FLAGS ? '&' + FLAGS : ''}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POLL = `JSON.stringify((() => { try { const L = window.__layout && window.__layout();
  return { lobby: L && L.lobby ? L.lobby : null }; } catch (e) { return { lobby: 'ERR:' + e.message }; } })())`;

app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-wo33fix-ab'));

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
  w.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3) console.log('[page-err]', String(message).slice(0, 160));
  });
  console.log('[ab] url:', URL);
  await w.loadURL(URL);
  let lobby = null;
  const t0 = Date.now();
  while (Date.now() - t0 < MAX_WAIT_S * 1000) {
    const last = await w.webContents.executeJavaScript(POLL, true).catch((e) => 'exec-err:' + e.message);
    try { const d = JSON.parse(last);
      if (d.lobby && !String(d.lobby).startsWith('ERR:')) { lobby = d.lobby; break; }
    } catch {}
    await sleep(2000);
  }
  if (!lobby) { console.log('[ab] 進大廳失敗'); app.exit(3); return; }
  console.log('[ab] 進大廳:', lobby, '@', Math.round((Date.now() - t0) / 1000) + 's');
  await sleep(INTRO_MS);
  const img = await w.webContents.capturePage();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, img.toPNG());
  console.log('saved', OUT, JSON.stringify(img.getSize()));
  app.exit(0);
}).catch((e) => { console.error('FATAL', e); app.exit(1); });
