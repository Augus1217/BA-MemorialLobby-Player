#!/usr/bin/env node
// 帶輪詢的單張 capture（重現水層偏移用）。
// 等真正進大廳（__layout().lobby）→ 等 intro 17s → capturePage 存 PNG。
// 用法：xvfb-run -a npx electron tests/wo32c_capture_race.cjs <out.png> [intro_wait_ms]
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const OUT = path.resolve(process.argv[2] || path.join(os.homedir(), '.cache/ba-probe/wo32c/fix/shot.png'));
const INTRO_MS = Number(process.argv[3] || 17000);
const MAX_WAIT_S = Number(process.env.MAX_WAIT_S || 120);
const LOBBY = process.env.LOBBY || 'Hanako_home';
const URL = `http://127.0.0.1:5173/index.html#lobby=${LOBBY}&fx=1&autostart=1&LAYOUT=1`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POLL = `JSON.stringify((() => { try { const L = window.__layout && window.__layout();
  return { lobby: L && L.lobby ? L.lobby : null }; } catch (e) { return { lobby: 'ERR:' + e.message }; } })())`;

app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-caprace'));

app.whenReady().then(async () => {
  const CAP_W = Number(process.env.CAP_W || 1600);
const CAP_H = Number(process.env.CAP_H || 900);
const w = new BrowserWindow({ width: CAP_W, height: CAP_H, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
  if (process.env.SHOW_CONSOLE) {
    w.webContents.on('console-message', (_e, level, message, line, sourceId) => {
      if (level >= 2) console.log('[page]', level, String(message).slice(0, 200), sourceId + ':' + line);
    });
  }
  await w.loadURL(URL);
  let lobby = null;
  const t0 = Date.now();
  let last = '';
  while (Date.now() - t0 < MAX_WAIT_S * 1000) {
    last = await w.webContents.executeJavaScript(POLL, true).catch((e) => 'exec-err:' + e.message);
    try { const d = JSON.parse(last);
      if (d.lobby && !String(d.lobby).startsWith('ERR:')) { lobby = d.lobby; break; }
    } catch {}
    await sleep(2000);
  }
  if (!lobby) { console.log('[caprace] 最後診斷:', last); app.exit(3); return; }
  console.log('[caprace] 進大廳:', lobby, '@', Math.round((Date.now() - t0) / 1000) + 's');
  await sleep(INTRO_MS);
  const img = await w.webContents.capturePage();
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, img.toPNG());
  console.log('saved', OUT, JSON.stringify(img.getSize()));
  app.exit(0);
}).catch((e) => { console.error('FATAL', e); app.exit(1); });
