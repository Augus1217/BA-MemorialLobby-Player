// 專注模式回歸探針（2026-12-22）。
//
// 專注模式的用意（使用者 2026-12-22 確認）：把播放器外殼全部拿掉、只當「遊戲大廳畫面」看——
// 畫面上只留 Spine 角色、場景、粒子、對話氣泡；互動／語音照常；Esc 退出。
//
// 背景（2026-12-22 修）：UI 2.0 把底部導覽列搬成 body 直屬的 #hudBottom（不再是 #hud 的子樹），
// 而 focusMode 的 CSS 還只寫舊的 #hud／#btnStudents → 進專注模式整條底列（音樂/全螢幕/專注/匯出/
// 設定/排行/濾鏡）都還在；recording／wallpaperMode 兩個同型清單也漏了 #hudBottom。
//
// 這支用真 Electron 跑：
//   A. 一般畫面：#hud／#hudBottom 都在（基準）
//   B. 按 #btnCtlFocus → 專注模式：#hud、#hudBottom、底列按鈕、所有播放器 UI 全不可見；
//      #chatDialog 沒被 CSS 藏掉；toast 被抑制（showToast 早退＋CSS）
//   C. 開著彈窗時進專注模式 → 彈窗被關掉（不留在背景搶焦點）
//   D. Esc → 退出、HUD 回來
//   E. body.recording／body.wallpaperMode 也不得露出 #hudBottom
// 截圖輸出：~/.cache/ba-probe/focus/
// 用法：xvfb-run -a ./node_modules/.bin/electron tests/focus_mode_probe_main.js
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('mute-audio');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const W = Number(process.env.W) || 1600, H = Number(process.env.H) || 900;
const OUT = path.join(os.homedir(), '.cache', 'ba-probe', 'focus');
let vite = null, win = null, done = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`[focus] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`); };
const pageErrors = [];

function probeDevUrl(timeout = 1000) {
  return new Promise((resolve) => {
    const req = http.get(DEV_URL, { timeout }, (res) => { res.destroy(); resolve(true); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}
async function ensureVite() {
  if (await probeDevUrl()) return;
  vite = spawn('node', [path.join(__dirname, '..', 'node_modules', 'vite', 'bin', 'vite.js')],
    { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('vite 逾時')), 20000);
    const onData = (d) => { if (d.toString().includes('Local:')) { clearTimeout(t); resolve(); } };
    vite.stdout.on('data', onData); vite.stderr.on('data', onData);
    vite.on('exit', () => reject(new Error('vite 退出')));
  });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[focus] ' + why);
  try { if (vite) vite.kill(); } catch {}
  try { const fails = results.filter((r) => !r.ok); console.log(`[focus] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-focus'));
const js = (code) => win.webContents.executeJavaScript(code);

async function shot(name) {
  try {
    const img = await win.webContents.capturePage();
    const fn = path.join(OUT, name + '.png');
    fs.writeFileSync(fn, img.toPNG());
    console.log('[focus] 拍下', fn);
  } catch (e) { console.log('[focus] 截圖失敗', e.message); }
}

// 玩家 UI：專注模式裡必須全部不可見
const CHROME_IDS = ['hud', 'hudTop', 'hudCapsule', 'hudLeft', 'hudBottom', 'btnStudents', 'btnCtlFocus',
  'sidePanel', 'exportPanel', 'settingsPanel', 'settingsBackdrop', 'skipConfirm',
  'infoPanel', 'rankPanel', 'volPanel', 'previewBar', 'spHelpPop', 'spFilterPop', 'toast', 'statsPrompt'];

// 列出「目前真的看得到」的 body 直屬元素 + HUD 按鈕（computed display/visibility/opacity/rect，往上檢查祖先）
const VIS_JS = `(() => {
  const vis = (el) => {
    if (!el) return null;
    const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return null;
    if (r.width < 2 || r.height < 2) return null;
    let p = el.parentElement;
    while (p && p !== document.body) {
      const c = getComputedStyle(p);
      if (c.display === 'none' || c.visibility === 'hidden' || parseFloat(c.opacity) < 0.05) return null;
      p = p.parentElement;
    }
    return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y), pe: cs.pointerEvents };
  };
  const ids = ['hud','hudTop','hudCapsule','hudLeft','hudBottom','btnStudents','sidePanel','exportPanel','settingsPanel','settingsBackdrop','skipConfirm','appConfirm','infoPanel','rankPanel','volPanel','previewBar','rotateHint','toast','statsPrompt','err','chatDialog','loadingScreen','loading','whiteflash','fade','recBadge','spHelpPop','spFilterPop'];
  const out = {};
  for (const id of ids) { const el = document.getElementById(id); if (el) { const v = vis(el); if (v) out[id] = v; } }
  const btns = [...document.querySelectorAll('#hudBottom button')].filter((b) => vis(b)).map((b) => b.id);
  const hudBtns = [...document.querySelectorAll('#hud button')].filter((b) => vis(b)).map((b) => b.id);
  const allBtns = [...document.querySelectorAll('#hud button, #hudBottom button')].filter((b) => vis(b)).map((b) => b.id);
  const chat = document.getElementById('chatDialog');
  return { focusMode: document.body.classList.contains('focusMode'), visible: out, visibleHudBottomBtns: btns, visibleHudBtns: hudBtns, visibleAllHudBtns: allBtns,
    chatDisplay: chat ? getComputedStyle(chat).display : null };
})()`;

const esc = async () => {
  win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  await sleep(500);
};

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  fs.mkdirSync(OUT, { recursive: true });
  win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  try { win.webContents.setAudioMuted(true); } catch {}
  win.webContents.on('console-message', (_e, level, message) => {
    const msg = String(message);
    if (msg.includes("Connecting to 'data:image/") || msg.includes('Fetch API cannot load data:image/')) return;
    if (level >= 3) pageErrors.push(msg.slice(0, 300));
  });
  win.loadURL(`${DEV_URL}/#lobby=Hanako_home&autostart=1&vignette=0&fx=1&skipUpdate=1`);
  await sleep(400);
  win.webContents.reload();

  let ready = false;
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    const ok = await js(`(() => {
      const ls = document.getElementById('loadingScreen');
      if (ls) { const cs = getComputedStyle(ls); if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05) return false; }
      const fade = document.getElementById('fade');
      if (fade && (fade.classList.contains('on') || parseFloat(getComputedStyle(fade).opacity) > 0.05)) return false;
      const hud = document.getElementById('hud');
      return !!hud && (parseFloat(getComputedStyle(hud).opacity) || 0) > 0.5;
    })()`).catch(() => false);
    if (ok) { ready = true; break; }
  }
  if (!ready) return finish(2, 'App 未就緒');
  for (let i = 0; i < 60; i++) {
    const s = await js(`window.ba_debug?.state?.() || {}`).catch(() => ({}));
    if (s.introBlock === false) break;
    await sleep(500);
  }
  await sleep(1200);
  await shot('01-normal');

  // A. 一般畫面基準（HUD 分散化：膠囊 3＋右上列 3＋左欄 3＋右下匯出 1＝10 顆；#hud 本身 fixed inset 0）
  const before = await js(VIS_JS);
  check('normal-hud-visible', !!before.visible.hud && before.visibleAllHudBtns.length >= 9, { hud: !!before.visible.hud, btns: before.visibleAllHudBtns.length });
  check('normal-hud-btns-visible', before.visibleHudBtns.length >= 8 && before.visibleHudBottomBtns.length === 1, { hudBtns: before.visibleHudBtns, bottom: before.visibleHudBottomBtns });

  // B. 進專注模式
  await js(`document.getElementById('btnCtlFocus').click()`);
  await sleep(900);
  const inFocus = await js(VIS_JS);
  await shot('02-focus');
  const leakIds = CHROME_IDS.filter((id) => inFocus.visible[id]);
  console.log('[focus] 專注模式仍可見:', JSON.stringify(inFocus.visible), '洩漏=', JSON.stringify(leakIds));
  check('focus-mode-entered', inFocus.focusMode === true, { focusMode: inFocus.focusMode });
  check('focus-hud-hidden', !inFocus.visible.hud && inFocus.visibleHudBtns.length === 0, { hud: inFocus.visible.hud, hudBtns: inFocus.visibleHudBtns });
  check('focus-hudBottom-hidden', !inFocus.visible.hudBottom && inFocus.visibleHudBottomBtns.length === 0,
    { hudBottom: inFocus.visible.hudBottom, btns: inFocus.visibleHudBottomBtns });
  check('focus-no-player-chrome-visible', leakIds.length === 0, { leaks: leakIds });
  check('focus-chatDialog-not-hidden', inFocus.chatDisplay && inFocus.chatDisplay !== 'none', { display: inFocus.chatDisplay });

  // B2. toast 在專注模式被抑制（showToast 早退：沒有 .show，也看不到）
  await js(`window.ba_debug.ui.toast('focus probe toast')`);
  await sleep(250);
  const toastState = await js(`(() => { const el = document.getElementById('toast'); const cs = getComputedStyle(el);
    return { show: el.classList.contains('show'), display: cs.display, text: el.textContent }; })()`);
  check('focus-toast-suppressed', toastState.show === false && toastState.display === 'none', toastState);

  // C. 開著彈窗時進專注模式 → 彈窗被關掉（先 Esc 退出、開音量彈窗、再按專注）
  await esc();
  await js(`document.getElementById('btnCtlBgm').click()`);
  await sleep(450);
  const volBefore = await js(`document.getElementById('volPanel').classList.contains('open')`);
  check('precondition-volPanel-open', volBefore === true, { open: volBefore });
  await js(`document.getElementById('btnCtlFocus').click()`);
  await sleep(500);
  const panelAfter = await js(`(() => { const v = document.getElementById('volPanel'); const cs = getComputedStyle(v); const r = v.getBoundingClientRect();
    return { focusMode: document.body.classList.contains('focusMode'), open: v.classList.contains('open'), display: cs.display,
      visible: cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.05 && r.width >= 2 && r.height >= 2 }; })()`);
  check('focus-closes-open-panel', panelAfter.focusMode === true && panelAfter.open === false && panelAfter.visible === false, panelAfter);
  const inFocus2 = await js(VIS_JS);
  const leak2 = CHROME_IDS.filter((id) => inFocus2.visible[id]);
  check('focus-no-leak-after-panel-close', leak2.length === 0, { leaks: leak2 });
  await shot('03-focus-after-panel-close');

  // D. Esc 退出
  await esc();
  const outFocus = await js(VIS_JS);
  check('esc-exits-focus', outFocus.focusMode === false, { focusMode: outFocus.focusMode });
  check('esc-restores-hud', !!outFocus.visible.hud && outFocus.visibleAllHudBtns.length >= 9, { hud: !!outFocus.visible.hud, btns: outFocus.visibleAllHudBtns.length });
  // 1. 專注模式開啟又關閉後，按鈕不得變半透明（不可殘留 .off）
  const focusBtnAfter = await js(`(() => { const b = document.getElementById('btnCtlFocus'); return { op: getComputedStyle(b).opacity, cls: b.className }; })()`);
  check('focus-btn-not-semitransparent-after-toggle', focusBtnAfter.op === '1' && !/\\boff\\b/.test(focusBtnAfter.cls), focusBtnAfter);
  await shot('04-after-esc');

  // E. recording／wallpaperMode 也不得露出底列（UI 2.0 同型漏清單）
  const modeChecks = await js(`(async () => {
    const vis = (el) => { if (!el) return false; const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) >= 0.05 && r.width >= 2 && r.height >= 2; };
    const out = {};
    for (const cls of ['recording', 'wallpaperMode']) {
      document.body.classList.add(cls);
      await new Promise((r) => setTimeout(r, 80));
      out[cls] = { visible: vis(document.getElementById('hudBottom')), btns: [...document.querySelectorAll('#hudBottom button')].filter(vis).length,
        hudBtns: [...document.querySelectorAll('#hud button')].filter(vis).length };
      document.body.classList.remove(cls);
      await new Promise((r) => setTimeout(r, 80));
    }
    return out;
  })()`);
  check('recording-hides-hudBottom', modeChecks.recording.visible === false && modeChecks.recording.btns === 0 && modeChecks.recording.hudBtns === 0, modeChecks.recording);
  check('wallpaper-hides-hudBottom', modeChecks.wallpaperMode.visible === false && modeChecks.wallpaperMode.btns === 0 && modeChecks.wallpaperMode.hudBtns === 0, modeChecks.wallpaperMode);
  check('no-console-errors', pageErrors.length === 0, pageErrors.slice(0, 3));

  finish(results.every((r) => r.ok) ? 0 : 1);
});
