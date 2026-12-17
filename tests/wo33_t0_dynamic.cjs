#!/usr/bin/env node
// WO33 §T0 動態路徑測試：設定面板開關實驗性粒子 ⇒ 水層 ref 重捕捉路徑的 runtime 證明。
//  A 段（P9 修復動態證明）：fx=0 冷啟 → intro 期間（~4s）開啟 setParticlesCk ⇒
//     waterRef 必須仍＝setup (0,−962,sx1,sy1,rot0)（修前這裡會抓到 mid-intro 值）。
//  B 段（重入路徑）：idle 期關閉→再開啟 ⇒ waterRef 再次＝setup（P3 同廳重入語意）。
// 可重跑：xvfb-run -a npx electron tests/wo33_t0_dynamic.cjs
const { app, BrowserWindow } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

const URL = process.env.DYN_URL || 'http://127.0.0.1:5173/index.html#lobby=Hanako_home&autostart=1&LAYOUT=1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SETUP = { x: 0, y: -962, sx: 1, sy: 1, rot: 0 };
const near = (v, w, eps) => Math.abs(v - w) <= eps;

app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-wo33dyn'));

app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
  w.webContents.on('console-message', (_e, level, message) => {
    if (String(message).includes('[wo32]') || String(message).includes('[particles]')) console.log('[page]', String(message).slice(0, 160));
  });
  await w.loadURL(URL);
  const read = async () => JSON.parse(await w.webContents.executeJavaScript(
    `JSON.stringify((() => { try { const L = window.__layout(); return { lobby: L.lobby, waterRef: L.waterRef, waterMode: L.waterMode, allLayer: L.allLayer }; } catch (e) { return { err: e.message }; } })())`, true));
  // 等進大廳
  let st = null;
  for (let i = 0; i < 90; i++) {
    st = await read();
    if (st.lobby) break;
    await sleep(1000);
  }
  if (!st.lobby) { console.log('FAIL: 未進大廳', JSON.stringify(st).slice(0, 200)); app.exit(3); return; }
  const results = [];
  const check = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}  ${detail}`); };
  const isSetup = (r) => r && near(r.x, SETUP.x, 0.01) && near(r.y, SETUP.y, 0.01) && near(r.sx, 1, 0.001) && near(r.sy, 1, 0.001) && near(r.rot, 0, 0.001);

  // A 段：intro 期間（此刻 introBlock 應為 true——載入後立刻開粒子）
  const introState = await w.webContents.executeJavaScript(
    `JSON.stringify((() => { try { const L=window.__layout(); return { intro: L.introBlock ?? 'n/a' }; } catch(e){ return {intro:'err'} } })())`, true);
  await w.webContents.executeJavaScript(
    `(() => { const ck = document.getElementById('setParticlesCk'); if (!ck) return 'no-ck'; ck.checked = true; ck.dispatchEvent(new Event('change', { bubbles: true })); return 'dispatched'; })()`, true);
  // 等 initLobbyWater 完成（sync capture 在 initLobbyParticles 內；貼圖異步但 ref 是同步的）
  await sleep(1500);
  st = await read();
  check('A1 intro 期間開啟粒子 ⇒ waterRef==setup（§T0 P9 修復 runtime 證明）',
    isSetup(st.waterRef), `waterRef=${JSON.stringify(st.waterRef)} waterMode=${st.waterMode} introState=${introState} allLayer=${JSON.stringify(st.allLayer)}`);

  // 等 intro 收斂（introBlock 解除或 20s 上限）
  for (let i = 0; i < 40; i++) {
    const s2 = await read();
    const idleish = s2.allLayer && near(s2.allLayer.y, -962, 1);
    if (idleish) break;
    await sleep(500);
  }
  st = await read();
  check('A2 idle 期 waterRef 仍==setup（無位移累積）', isSetup(st.waterRef), `waterRef=${JSON.stringify(st.waterRef)} allLayer=${JSON.stringify(st.allLayer)}`);

  // C 段：換 plainChild 廳再換回（P2 動態）——ba_debug.selectLobby
  await w.webContents.executeJavaScript(`window.ba_debug.selectLobby('CH0060_home'); 1`, true);
  for (let i = 0; i < 40; i++) { const s2 = await read(); if (s2.lobby === 'CH0060_home') break; await sleep(1000); }
  await sleep(1500);
  st = await read();
  check('C1 切到 plainChild 廳 ⇒ waterRef 清空（plainChild 無跟隨）',
    st.waterRef === null || st.waterRef === undefined, `lobby=${st.lobby} waterRef=${JSON.stringify(st.waterRef)} mode=${st.waterMode}`);
  await w.webContents.executeJavaScript(`window.ba_debug.selectLobby('Hanako_home'); 1`, true);
  for (let i = 0; i < 60; i++) { const s2 = await read(); if (s2.lobby === 'Hanako_home' && s2.waterRef) break; await sleep(1000); }
  await sleep(1500);
  st = await read();
  check('C2 換回 Hanako ⇒ waterRef 重新捕捉且==setup（P2 動態）', isSetup(st.waterRef), `lobby=${st.lobby} waterRef=${JSON.stringify(st.waterRef)} mode=${st.waterMode}`);

  // B 段：關閉→再開啟（重入路徑）
  await w.webContents.executeJavaScript(
    `(() => { const ck = document.getElementById('setParticlesCk'); ck.checked = false; ck.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`, true);
  await sleep(1200);
  st = await read();
  check('B1 關閉後 waterRef 清空（teardown）', st.waterRef === null || st.waterRef === undefined, `waterRef=${JSON.stringify(st.waterRef)} mode=${st.waterMode}`);
  await w.webContents.executeJavaScript(
    `(() => { const ck = document.getElementById('setParticlesCk'); ck.checked = true; ck.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`, true);
  await sleep(1500);
  st = await read();
  check('B2 再開啟 ⇒ waterRef 重新捕捉且==setup（P3 重入語意）', isSetup(st.waterRef), `waterRef=${JSON.stringify(st.waterRef)} mode=${st.waterMode}`);

  // D 段：零間隔雙呼叫（P8 waterGen 競態動態）——同一 tick 兩次 change
  await w.webContents.executeJavaScript(
    `(() => { const ck = document.getElementById('setParticlesCk'); ck.checked = false; ck.dispatchEvent(new Event('change', { bubbles: true }));
      ck.checked = true; ck.dispatchEvent(new Event('change', { bubbles: true }));
      ck.checked = true; ck.dispatchEvent(new Event('change', { bubbles: true })); return 1; })()`, true);
  await sleep(2000);
  st = await read();
  check('D1 同 tick 三連呼叫（off/on/on）⇒ 後到者勝出且 waterRef==setup（P8 gen guard）', isSetup(st.waterRef), `waterRef=${JSON.stringify(st.waterRef)} mode=${st.waterMode}`);

  fs.mkdirSync(path.join(os.homedir(), '.cache/ba-probe/wo33'), { recursive: true });
  fs.writeFileSync(path.join(os.homedir(), '.cache/ba-probe/wo33/wo33_t0_dynamic.json'),
    JSON.stringify({ results, ts: new Date().toISOString() }, null, 1));
  const fails = results.filter(r => !r.ok).length;
  console.log(`\nWO33 §T0 dynamic: ${results.length - fails}/${results.length} 通過`);
  app.exit(fails ? 1 : 0);
}).catch((e) => { console.error('FATAL', e); app.exit(1); });
