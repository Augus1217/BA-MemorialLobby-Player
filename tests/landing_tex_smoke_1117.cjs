#!/usr/bin/env node
// 2026-11-17 落地煙霧探針：Hanako_home 實載＋4 張落地貼圖 URL 從 dev 伺服器 200 可取。
// 用法：npx electron tests/landing_tex_smoke_1117.cjs
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const os = require('node:os');

const LOBBY = 'Hanako_home';
const URL = `http://127.0.0.1:5173/index.html#lobby=${LOBBY}&fx=1&autostart=1&skipUpdate=1`;
const LANDED = [
  'assets/particles/common/FX_TEX_Waterwave_01.png',
  'assets/particles/common/FX_TEX_Waterwave_02.png',
  'assets/particles/common/FX_TEX_Hibiki_Noise_17b.png',
  'assets/particles/common/FX_TEX_Lobby_Dirt 1.png',
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-landingtex'));

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
  await w.loadURL(URL);
  // 等大廳就緒（粒子 debug hook 有活粒子，上限 60s）
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    await sleep(1000);
    const st = await w.webContents.executeJavaScript(`JSON.stringify((() => {
      const d = window.__particleDebug ? window.__particleDebug() : null;
      const arr = d ? [...d.stars, ...d.others] : [];
      return { c: document.querySelectorAll('canvas').length, s: arr.length,
               live: arr.reduce((a, x) => a + (x.live || 0), 0),
               lobby: d ? d.lobby : null }; })())`).catch(() => '{}');
    const o = JSON.parse(st);
    if (o.c > 0 && o.s > 0 && o.live > 0 && String(o.lobby || '').toLowerCase().startsWith('hanako')) ready = true;
  }
  console.log(`[smoke] 大廳就緒=${ready}`);
  // 4 張落地貼圖從同一 URL 空間 fetch（loader 的 assetUrl 基底同源）
  const fetches = await w.webContents.executeJavaScript(`(async () => {
    const out = [];
    for (const p of ${JSON.stringify(LANDED)}) {
      try { const r = await fetch('/' + p); out.push([p, r.status]); }
      catch (e) { out.push([p, 'ERR:' + e.message]); }
    }
    return JSON.stringify(out); })()`).catch((e) => '[]');
  for (const [p, s] of JSON.parse(fetches || '[]')) console.log(`[smoke] ${s}  ${p}`);
  const allOk = JSON.parse(fetches || '[]').every(([p, s]) => s === 200) && ready;
  console.log(allOk ? 'SMOKE PASS' : 'SMOKE FAIL');
  app.exit(allOk ? 0 : 1);
});
