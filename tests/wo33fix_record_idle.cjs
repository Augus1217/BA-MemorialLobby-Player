#!/usr/bin/env node
// §G20/§G21 G11 複測用：idle 幀序列（N 幀 @GAP_MS），FLAGS 追加 URL 旗標。
// 用法：OUT=/path FLAGS='g20=off' N=60 GAP_MS=500 WAIT_S=22 \
//   xvfb-run -a npx electron tests/wo33fix_record_idle.cjs
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const OUT = process.env.OUT || path.join(os.homedir(), '.cache/ba-probe/wo33fix/oseq');
const N = Number(process.env.N || 60);
const GAP_MS = Number(process.env.GAP_MS || 500);
const WAIT_S = Number(process.env.WAIT_S || 22);
const MAX_WAIT_S = Number(process.env.MAX_WAIT_S || 120);
const LOBBY = process.env.LOBBY || 'Hanako_home';
const FLAGS = process.env.FLAGS || '';
const URL = `http://127.0.0.1:5173/index.html#lobby=${LOBBY}&fx=1&autostart=1&LAYOUT=1${FLAGS ? '&' + FLAGS : ''}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const POLL = `JSON.stringify((() => { try { const L = window.__layout && window.__layout();
  return { lobby: L && L.lobby ? L.lobby : null }; } catch (e) { return { lobby: 'ERR:' + e.message }; } })())`;

app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-wo33fix-seq'));

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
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
  if (!lobby) { console.log('[seq] 進大廳失敗'); app.exit(3); return; }
  console.log('[seq] 進大廳:', lobby, '| flags:', FLAGS || '(fix)', '@', Math.round((Date.now()-t0)/1000)+'s');
  await sleep(WAIT_S * 1000);   // 等進 idle（intro 17s）
  fs.mkdirSync(OUT, { recursive: true });
  for (let i = 0; i < N; i++) {
    const img = await w.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, `ours_${i}.png`), img.toPNG());
    if (i % 15 === 0) console.log(`[seq] ${i+1}/${N}`);
    if (i < N - 1) await sleep(GAP_MS);
  }
  console.log('[seq] done', OUT, N, 'frames');
  app.exit(0);
}).catch((e) => { console.error('FATAL', e); app.exit(1); });
