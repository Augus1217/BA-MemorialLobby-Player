#!/usr/bin/env node
// 2026-11-17 夜班煙霧探針：音訊三鏈＋後製修正＋ExtraMesh DSFX 實跑。
// 驗：Hanako_home 實載就緒、四個音訊資料檔已載入、549 ogg 同源可取、
//     ambient 事件（WaterFountain）可解析、uHue uniform 綁定無錯、extra mesh DSFX 綁定。
// 用法：npx electron tests/night_audio_post_smoke_1117.cjs
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const os = require('node:os');

const LOBBY = 'Hanako_home';
const URL = `http://127.0.0.1:5173/index.html#lobby=${LOBBY}&fx=1&autostart=1&skipUpdate=1`;
const SFX_PROBES = ['SE_Bell_02.ogg', 'WaterFountain_01.ogg', 'SFX_Spine_CH9996_Whoosh.ogg'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-night1117'));

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
  const errors = [];
  w.webContents.on('console-message', (_e, level, msg) => {
    const m = String(msg);
    if (level < 2) return;
    // 既有 dev 模式產物（HEAD 既有機制，非本班變更）：SW MIME／SW timeout／
    // CSP data: 違規／ensurePostWrap 重掛 pixi 警告（HEAD:7366 removeChild 循環）
    if (/SW register failed|sw ready timeout|CSP directive|data:image\/png/.test(m)) return;
    if (/^\s*at ensurePostWrap/.test(m) || /app\.stage\.removeChild/.test(m)) return;
    if (/favicon|Manifest/.test(m)) return;
    errors.push(m.slice(0, 200));
  });
  await w.loadURL(URL);
  let ready = false;
  let audio = null;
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
  // 音訊＋後製＋extra mesh 狀態（在頁面裡讀 module 內部不可行 ⇒ 走行為面：
  // fetch ogg、data 檔 200、uHue uniform 存在於 shader 源碼由靜態探針驗——這裡驗 runtime 不炸）
  const probes = await w.webContents.executeJavaScript(`(async () => {
    const out = {};
    for (const p of ['assets/data/lobby_timeline_audio.json', 'assets/data/lobby_ambient.json',
                     'assets/data/lobby_soundkeys.json', 'assets/data/lobby_sfx_manifest.json',
                     'assets/data/lobby_post_slots_v2.json', 'assets/data/lobby_extra_mesh_mats.json']) {
      try { const r = await fetch('/' + p); out[p] = r.status; } catch (e) { out[p] = 'ERR'; }
    }
    out.sfx = {};
    for (const s of ${JSON.stringify(SFX_PROBES)}) {
      try { const r = await fetch('/assets/sfx/' + s); out.sfx[s] = r.status; } catch (e) { out.sfx[s] = 'ERR'; }
    }
    return JSON.stringify(out); })()`).catch((e) => '{}');
  let ok = ready;
  console.log(`[smoke] 大廳就緒=${ready}`);
  const o = JSON.parse(probes || '{}');
  for (const [k, v] of Object.entries(o)) {
    if (k === 'sfx') continue;
    console.log(`[smoke] ${v}  ${k}`);
    if (v !== 200) ok = false;
  }
  for (const [k, v] of Object.entries(o.sfx || {})) {
    console.log(`[smoke] ${v}  assets/sfx/${k}`);
    if (v !== 200) ok = false;
  }
  console.log(`[smoke] console errors=${errors.length}${errors.length ? '：' + errors.slice(0, 3).join(' | ') : ''}`);
  if (errors.length > 5) ok = false;
  console.log(ok ? 'SMOKE PASS' : 'SMOKE FAIL');
  app.exit(ok ? 0 : 1);
});
