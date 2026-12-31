// export_lock_probe_main.js — 匯出影片期間「鎖定互動」實機探針
// 直接 require ../main.js（真 preload／真 IPC／真 ffmpeg），用 CDP 真點擊走完整匯出流程：
//  1. 匯出中：window capture 攔截鍵盤（dispatch keydown 到 body，window bubble listener 收不到）
//  2. 匯出中：CDP 點 #btnStudents 原座標 → document pointerdown 收不到、側欄不開
//  3. 匯出中：CDP 點 #recStop → 放行、匯出中止、body.recording 移除、recBadge 隱藏
//  4. 中止後解鎖：keydown 恢復、CDP 點 #btnStudents 可開側欄
//  5. 正常完整匯出：Idle clip 跑完 → 檔案寫出（EXPORT_DIR）、recording 解除、解鎖
// 用法：DISPLAY=:0 ./node_modules/.bin/electron tests/export_lock_probe_main.js
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(os.homedir(), '.cache', 'ba-probe', 'export-lock-out');
const WAIT_S = Number(process.env.WAIT_S) || 60;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let done = false;
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`[exp-lock] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`);
};
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[exp-lock] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[exp-lock] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  try { for (const w of BrowserWindow.getAllWindows()) w.destroy(); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 1500);
}
process.on('uncaughtException', (e) => { console.error('[exp-lock] uncaught', e); try { app.exit(1); } catch { process.exit(1); } });

app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-export-lock'));
process.env.EXPORT_DIR = OUT_DIR;
process.env.HASH = 'lobby=Hanako_home&autostart=1&skipUpdate=1';
try { fs.rmSync(OUT_DIR, { recursive: true, force: true }); } catch {}
fs.mkdirSync(OUT_DIR, { recursive: true });

require(path.join(ROOT, 'main.js'));

app.whenReady().then(async () => {
  try {
    let win = null;
    for (let i = 0; i < 80 && !win; i++) { await sleep(500); win = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed()); }
    if (!win) return finish(2, '沒有建立視窗');
    try { win.webContents.setAudioMuted(true); } catch {}
    const js = (c) => win.webContents.executeJavaScript(c);
    let ready = false;
    for (let i = 0; i < WAIT_S; i++) {
      await sleep(1000);
      ready = await js(`!!window.__baClickFxTouch && !!document.getElementById('btnCtlExport')`).catch(() => false);
      if (ready) break;
    }
    if (!ready) return finish(3, '頁面未就緒');
    for (let i = 0; i < WAIT_S; i++) {
      const inLobby = await js(`(() => { const ls = document.getElementById('loadingScreen'); const lsVis = ls && getComputedStyle(ls).display !== 'none' && parseFloat(getComputedStyle(ls).opacity) > 0.05 && !ls.classList.contains('hidden'); const fade = document.getElementById('fade'); return !lsVis && !(fade && fade.classList.contains('on')); })()`).catch(() => false);
      if (inLobby) break;
      if (i === 12 || i === 25) { await js(`document.getElementById('btnSkip')?.click()`).catch(() => {}); await sleep(300); await js(`document.getElementById('skipYes')?.click()`).catch(() => {}); }
      await sleep(1000);
    }
    await sleep(1200);

    const dbg = win.webContents.debugger;
    dbg.attach('1.3');
    const click = async (x, y) => {
      await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1 });
      await sleep(10);
      await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0 });
    };
    const centerOf = async (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()`);
    const waitFor = async (cond, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await js(cond).catch(() => false)) return true; await sleep(100); } return false; };

    // 匯出前：量 #btnStudents 座標、註冊探針 listener（window bubble keydown／document capture pointerdown/click）
    const stuXY = await centerOf('#btnStudents');
    await js(`(() => { window.__lockProbe = { kd: 0, pd: 0, cl: 0 };
      window.addEventListener('keydown', () => window.__lockProbe.kd++);
      document.addEventListener('pointerdown', () => window.__lockProbe.pd++, true);
      document.addEventListener('click', () => window.__lockProbe.cl++, true); })()`);

    // 開匯出面板 → 設 fps=60（延長匯出時間，讓中段互動測試有餘裕）→ 按開始
    const expXY = await centerOf('#btnCtlExport');
    await click(expXY[0], expXY[1]);
    const panelOpen = await waitFor(`document.getElementById('exportPanel')?.classList.contains('open')`, 5000);
    if (!panelOpen) return finish(4, '匯出面板沒開');
    await sleep(700);   // 等彈窗開場動畫（baPopupMove 333ms）跑完，座標才穩定
    await js(`(() => { const n = document.getElementById('expFpsN'); n.value = '60'; n.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await js(`(() => { window.__rej = []; window.__err2 = [];
      window.addEventListener('unhandledrejection', (e) => window.__rej.push(String((e.reason && (e.reason.stack || e.reason)) || e.reason)));
      window.addEventListener('error', (e) => window.__err2.push(String(e.message))); })()`);
    const startXY = await centerOf('#expStart');
    const hitStart = await js(`(() => { const e = document.elementFromPoint(${startXY[0]}, ${startXY[1]}); return e ? (e.id || e.tagName + '.' + e.className) : null; })()`);
    await click(startXY[0], startXY[1]);
    const recOn = await waitFor(`document.body.classList.contains('recording') && document.getElementById('recBadge')?.classList.contains('show')`, 20000);
    check('匯出開始（body.recording＋REC 徽章顯示）', recOn === true, { recOn });
    if (!recOn) {
      const diag = await js(`({ rej: window.__rej, err: window.__err2, toast: document.getElementById('toast')?.textContent, panelOpen: document.getElementById('exportPanel')?.classList.contains('open'), recording: document.body.classList.contains('recording') })`).catch((e) => ({ e: e.message }));
      console.log('[exp-lock] diag', JSON.stringify({ startXY, hitStart, ...diag }));
      return finish(5, '匯出未開始');
    }

    // 1. 匯出中：dispatch keydown 到 body → window bubble listener 不應收到
    await js(`window.__lockProbe.kd = 0; window.__lockProbe.pd = 0; window.__lockProbe.cl = 0;`);
    await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(120);
    const kdDuring = await js(`window.__lockProbe.kd`);
    check('匯出中鍵盤被鎖（window bubble keydown listener 收不到）', kdDuring === 0, { kd: kdDuring });

    // 2. 匯出中：CDP 點 #btnStudents 原座標 → document pointerdown 收不到、側欄不開
    await click(stuXY[0], stuXY[1]);
    await sleep(300);
    const afterClick = await js(`({ pd: window.__lockProbe.pd, open: document.getElementById('sidePanel')?.classList.contains('open') })`);
    check('匯出中點擊大廳/UI 被鎖（document pointerdown 收不到、側欄不開）', afterClick.pd === 0 && afterClick.open === false, afterClick);

    // 3. 匯出中：點停止鈕 → 放行並中止匯出
    const stopXY = await centerOf('#recStop');
    await click(stopXY[0], stopXY[1]);
    const recOff = await waitFor(`!document.body.classList.contains('recording') && !document.getElementById('recBadge')?.classList.contains('show')`, 8000);
    const stopState = await js(`({ cl: window.__lockProbe.cl, pd: window.__lockProbe.pd })`);
    check('匯出中點 #recStop 放行並中止匯出（recording 解除、徽章隱藏）', recOff === true && stopState.cl >= 1, { recOff, ...stopState });

    // 4. 解鎖：keydown 恢復、CDP 點 #btnStudents 可開側欄
    await js(`window.__lockProbe.kd = 0; window.__lockProbe.pd = 0;`);
    await js(`document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
    await sleep(120);
    const kdAfter = await js(`window.__lockProbe.kd`);
    await click(stuXY[0], stuXY[1]);
    const sideOpen = await waitFor(`document.getElementById('sidePanel')?.classList.contains('open')`, 2500);
    const pdAfter = await js(`window.__lockProbe.pd`);
    await js(`document.getElementById('btnStudents')?.click()`);   // JS 關回
    await sleep(300);
    check('中止後解鎖（keydown 恢復、CDP 點 #btnStudents 可開側欄）', kdAfter >= 1 && sideOpen === true && pdAfter >= 1, { kdAfter, sideOpen, pdAfter });

    // 5. 正常完整匯出：Idle clip（fps 30）跑完 → 檔案存在、recording 解除、解鎖
    await sleep(900);
    await js(`(() => { const n = document.getElementById('expFpsN'); n.value = '30'; n.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const expXY2 = await centerOf('#btnCtlExport');
    await click(expXY2[0], expXY2[1]);
    await waitFor(`document.getElementById('exportPanel')?.classList.contains('open')`, 5000);
    await sleep(700);   // 等彈窗開場動畫跑完
    const startXY2 = await centerOf('#expStart');
    await click(startXY2[0], startXY2[1]);
    const recOn2 = await waitFor(`document.body.classList.contains('recording')`, 20000);
    let recOff2 = false;
    if (recOn2) recOff2 = await waitFor(`!document.body.classList.contains('recording') && !document.getElementById('recBadge')?.classList.contains('show')`, 120000);
    await sleep(600);
    const files = fs.readdirSync(OUT_DIR).filter((f) => /\.(mp4|webm)$/i.test(f)).map((f) => ({ f, size: fs.statSync(path.join(OUT_DIR, f)).size }));
    const big = files.filter((x) => x.size > 50000);
    check('正常完整匯出跑完（recording 解除、EXPORT_DIR 有輸出檔）', recOn2 === true && recOff2 === true && big.length >= 1, { recOn2, recOff2, files });

    // 解鎖後仍可操作 UI
    await js(`window.__lockProbe.pd = 0;`);
    await click(stuXY[0], stuXY[1]);
    const sideOpen2 = await waitFor(`document.getElementById('sidePanel')?.classList.contains('open')`, 2500);
    check('完整匯出後解鎖（CDP 點 #btnStudents 可開側欄）', sideOpen2 === true, { sideOpen2 });

    try { dbg.detach(); } catch {}
    finish(0);
  } catch (e) {
    console.error('[exp-lock] STAGE ERROR', e && e.stack || e);
    finish(9);
  }
});
