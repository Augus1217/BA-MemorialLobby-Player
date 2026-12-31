// ui_polish_probe_main.js — 2026-12-22 六項回報的真 Electron 行為探針（items 2–6；item 1 專注模式已於 2026-12-23 刪除）
//   xvfb-run -a ./node_modules/.bin/electron tests/ui_polish_probe_main.js
//
// 流程（全新 userData，不帶 autostart → 走真正的第一次啟動）：
//   A. 開場畫面（item 6）：標題 logo／Ver-Region／公告-MENU／TAP TO START 白帶藍字／版權／15+／載入指示器；
//      點公告→公告面板（不觸發 TAP）；點 MENU→設定面板開在標題畫面上方；Esc 關；再點 TAP TO START 進大廳。
//   B. 統計詢問（item 3）：首次進大廳出現頁面內 #statsPrompt（非 #appConfirm 模態）；按「參加」→ optin=1。
//   C. 設定面板（item 2）：開啟過程與穩定後 #settingsPanel 背景透明（無黑色長方形）、backdrop 全螢幕。
//   D. 濾鏡（2026-12-23 移至設定→視覺效果 #setPostCk；無 #btnCtlPost、無 #postPanel、無 ba_post_user、遊戲原值）。
//   E. HUD 分散化（item 5）：無 #hudNav；膠囊 3＋右上列 3＋左欄 3＋右下匯出 1；皆可見且不重疊。
// 截圖輸出：~/.cache/ba-probe/ui27/
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('mute-audio');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

const ROOT = path.resolve(__dirname, '..');
const DEV_URL = 'http://127.0.0.1:5173';
const OUT = path.join(os.homedir(), '.cache', 'ba-probe', 'ui27');
let vite = null, win = null, done = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`[ui27] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`); };
const pageErrors = [];

function probeDevUrl(timeout = 800) {
  return new Promise((resolve) => {
    const req = http.get(DEV_URL, { timeout }, (res) => { res.destroy(); resolve(true); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}
async function ensureVite() {
  if (await probeDevUrl()) return;
  vite = spawn('node', [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js')],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('vite 逾時')), 20000);
    const onData = (d) => { if (d.toString().includes('Local:')) { clearTimeout(t); resolve(); } };
    vite.stdout.on('data', onData); vite.stderr.on('data', onData);
    vite.on('exit', () => reject(new Error('vite 退出')));
  });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[ui27] ' + why);
  try { if (vite) vite.kill(); } catch {}
  try { const fails = results.filter((r) => !r.ok); console.log(`[ui27] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`); } catch {}
  app.exit(code);
}
const ud = path.join(os.homedir(), '.cache', 'ba-probe', 'ud-ui27');
try { fs.rmSync(ud, { recursive: true, force: true }); } catch {}
app.setPath('userData', ud);
const js = (code) => win.webContents.executeJavaScript(code);
async function shot(name) {
  try {
    const img = await win.webContents.capturePage();
    const fn = path.join(OUT, name + '.png');
    fs.writeFileSync(fn, img.toPNG());
    console.log('[ui27] 拍下', fn);
  } catch (e) { console.log('[ui27] 截圖失敗', e.message); }
}
async function clickAt(x, y) {
  win.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(x), y: Math.round(y) });
  win.webContents.sendInputEvent({ type: 'mouseDown', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
  await sleep(60);
  win.webContents.sendInputEvent({ type: 'mouseUp', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
}

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  fs.mkdirSync(OUT, { recursive: true });
  win = new BrowserWindow({ width: 1920, height: 1040, useContentSize: true, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  try { win.webContents.setAudioMuted(true); } catch {}
  win.webContents.on('console-message', (_e, level, message) => {
    const msg = String(message);
    if (msg.includes("Connecting to 'data:image/") || msg.includes('Fetch API cannot load data:image/')) return;
    if (level >= 3) pageErrors.push(msg.slice(0, 300));
  });
  win.loadURL(`${DEV_URL}/#lobby=Hanako_home&skipUpdate=1`);

  // 等 TAP TO START 出現
  let tapReady = false;
  for (let i = 0; i < 45; i++) {
    await sleep(1000);
    const st = await js(`(() => { const t = document.getElementById('tapToStart'); const ls = document.getElementById('loadingScreen');
      return { vis: !!t && getComputedStyle(t).display !== 'none', lsVis: !!ls && getComputedStyle(ls).display !== 'none', title: document.title }; })()`).catch(() => ({}));
    if (st.vis) { tapReady = true; break; }
  }
  if (!tapReady) return finish(2, 'TAP TO START 未出現');
  await sleep(500);
  await shot('01_title');

  // A. 開場畫面幾何與元素
  const title = await js(`(() => {
    const q = (s) => document.querySelector(s);
    const r = (s) => { const el = q(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const tts = q('#tapToStart'); const span = q('#tapToStart > span'); const cs = getComputedStyle(tts); const scs = getComputedStyle(span);
    const logo = q('#titleLogo');
    const ind = q('#loadingIndicator');
    return {
      logo: logo ? { nw: logo.naturalWidth, nh: logo.naturalHeight, src: logo.getAttribute('src'), rect: r('#titleLogo') } : null,
      ver: q('#titleVer')?.textContent, region: q('#titleRegion')?.textContent,
      menuBtns: [...document.querySelectorAll('#titleMenuBtns button')].map((b) => b.textContent.trim()),
      noticeBtn: r('#titleNoticeBtn'), menuBtn: r('#titleMenuBtn'),
      copyrightGone: !q('#titleCopyright'), ratingGone: !q('#titleRating'),
      tts: { rect: r('#tapToStart'), display: cs.display, bg: cs.backgroundImage, text: span?.textContent, color: scs.color, fs: parseFloat(scs.fontSize), ls: scs.letterSpacing },
      indicator: ind ? { rect: r('#loadingIndicator'), spinner: q('#loadingSpinner') ? { src: q('#loadingSpinner').getAttribute('src'), anim: getComputedStyle(q('#loadingSpinner')).animationName } : null, text: q('#bootLoadingText')?.textContent } : null,
      logoVisible: !!logo && logo.getBoundingClientRect().width > 10,
    };
  })()`);
  console.log('[ui27] title=' + JSON.stringify(title));
  const tRect = title.tts.rect;
  check('title-logo-loaded', title.logo && title.logo.nw === 1024 && title.logo.nh === 256 && /title_logo_tw\.png/.test(title.logo.src), title.logo);
  check('title-ver-region', /^Ver : \d+\.\d+\.\d+/.test(title.ver || '') && title.region === 'Region : TW', { ver: title.ver, region: title.region });
  check('title-menu-buttons', title.menuBtns.join(',') === '公告,MENU', title.menuBtns);
  check('title-copyright-and-rating-removed', title.copyrightGone === true && title.ratingGone === true, { copyrightGone: title.copyrightGone, ratingGone: title.ratingGone });
  check('title-tap-band-geometry', tRect && Math.abs(tRect.w - 820) <= 2 && Math.abs(tRect.h - 44) <= 2 && Math.abs(tRect.x - 550) <= 2 && Math.abs(tRect.y - 876) <= 2, tRect);
  check('title-tap-band-style', title.tts.display === 'flex' && /gradient/.test(title.tts.bg) && title.tts.text === 'TAP TO START' && title.tts.color === 'rgb(92, 131, 187)', { display: title.tts.display, color: title.tts.color, text: title.tts.text, fs: title.tts.fs });
  check('title-loading-spinner-restored', !!title.indicator && title.indicator.spinner && /assets\/loading\/spinner\.png/.test(title.indicator.spinner.src || '') && /spin/.test(title.indicator.spinner.anim || '') && title.indicator.text === '檢查更新中……', title.indicator);

  // 公告按鈕（不觸發 TAP）＋ 2026-12-23：公告視窗比照設定視窗有彈窗動畫（遮罩淡入＋baPopupMove／baPopupAlpha）
  await clickAt(title.noticeBtn.x + title.noticeBtn.w / 2, title.noticeBtn.y + title.noticeBtn.h / 2);
  await sleep(40);
  const noticeAnim = await js(`(() => { const el = document.getElementById('titleNotice'); const box = el.querySelector('.tn-box');
    return { overlayAnim: getComputedStyle(el).animationName, boxAnim: box ? getComputedStyle(box).animationName : '', boxTf: box ? getComputedStyle(box).transform : '',
      names: box ? box.getAnimations().map((a) => a.animationName) : [] }; })()`);
  check('title-notice-animates-like-settings', /spFadeIn/.test(noticeAnim.overlayAnim) && /baPopupMove/.test(noticeAnim.boxAnim) && /baPopupAlpha/.test(noticeAnim.boxAnim)
    && noticeAnim.names.includes('baPopupMove') && noticeAnim.names.includes('baPopupAlpha'), noticeAnim);
  await sleep(310);
  const noticeOpen = await js(`(() => { const n = document.getElementById('titleNotice'); const ls = document.getElementById('loadingScreen');
    return { open: !!n && !n.hidden, body: (document.getElementById('titleNoticeBody')?.textContent || '').slice(0, 30), lsHidden: ls?.classList.contains('hidden'), lsFade: ls?.classList.contains('fade-out') }; })()`);
  check('title-notice-opens-without-tap', noticeOpen.open && !noticeOpen.lsHidden && !noticeOpen.lsFade, noticeOpen);
  await shot('02_title_notice');
  await js(`document.getElementById('titleNoticeOk').click()`);
  await sleep(200);
  check('title-notice-closes', await js(`document.getElementById('titleNotice').hidden === true`), {});

  // MENU → 設定面板開在標題畫面上方（2026-12-23：且必須播與大廳設定視窗同一套彈窗動畫）
  await clickAt(title.menuBtn.x + title.menuBtn.w / 2, title.menuBtn.y + title.menuBtn.h / 2);
  await sleep(40);
  const menuAnim = await js(`(() => { const fr = document.querySelector('#settingsPanel .sp-frame');
    return { names: fr ? fr.getAnimations().map((a) => a.animationName) : [], dur: fr ? getComputedStyle(fr).animationDuration : '', tf: fr ? getComputedStyle(fr).transform : '' }; })()`);
  check('title-menu-settings-animates', menuAnim.names.includes('baPopupMove') && menuAnim.names.includes('baPopupAlpha') && /0\.3333s/.test(menuAnim.dur), menuAnim);
  await sleep(460);
  const menuOpen = await js(`(() => { const sp = document.getElementById('settingsPanel'); const ls = document.getElementById('loadingScreen');
    return { open: sp.classList.contains('open'), cls: document.body.classList.contains('title-menu-open'), lsZ: getComputedStyle(ls).zIndex, spZ: getComputedStyle(sp).zIndex, bg: getComputedStyle(sp).backgroundColor }; })()`);
  check('title-menu-opens-settings-above', menuOpen.open && menuOpen.cls && Number(menuOpen.lsZ) < Number(menuOpen.spZ) && menuOpen.bg === 'rgba(0, 0, 0, 0)', menuOpen);
  await shot('03_title_menu_settings');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await sleep(400);
  const menuClosed = await js(`({ open: document.getElementById('settingsPanel').classList.contains('open'), cls: document.body.classList.contains('title-menu-open'), lsHidden: document.getElementById('loadingScreen').classList.contains('hidden') })`);
  check('title-menu-esc-restores', !menuClosed.open && !menuClosed.cls && !menuClosed.lsHidden, menuClosed);

  // 點 TAP TO START 進大廳（dev 無 preload → ba-web 會跑 SW 首次接管重載一次；這裡先設旗標跳過，
  // 避免重載後回到標題畫面；正式 app 有 preload 不觸發此分支）
  await js(`sessionStorage.setItem('ba_forceReloaded', '1')`);
  await clickAt(tRect.x + tRect.w / 2, tRect.y + tRect.h / 2);
  await sleep(1200);
  const afterTap = await js(`(() => { const ls = document.getElementById('loadingScreen'); return { cls: ls.className, hidden: ls.classList.contains('hidden'), fade: ls.classList.contains('fade-out'), tts: getComputedStyle(document.getElementById('tapToStart')).display }; })()`);
  console.log('[ui27] after tap=', JSON.stringify(afterTap));
  let lobbyReady = false;
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    const ok = await js(`(() => { const ls = document.getElementById('loadingScreen'); const hud = document.getElementById('hud');
      const fade = document.getElementById('fade');
      if (ls && !ls.classList.contains('hidden')) return false;
      if (fade && (fade.classList.contains('on') || parseFloat(getComputedStyle(fade).opacity) > 0.05)) return false;
      return !!hud && parseFloat(getComputedStyle(hud).opacity) > 0.5; })()`).catch(() => false);
    if (ok) { lobbyReady = true; break; }
  }
  if (!lobbyReady) {
    const st = await js(`(() => ({ body: document.body.className, fade: document.getElementById('fade')?.className, fadeOp: getComputedStyle(document.getElementById('fade')).opacity, ls: document.getElementById('loadingScreen')?.className, hudOp: getComputedStyle(document.getElementById('hud')).opacity, hudCls: document.getElementById('hud')?.className, err: document.getElementById('err')?.textContent, confirm: document.getElementById('appConfirm')?.classList.contains('show'), msg: document.getElementById('appConfirmMsg')?.textContent, state: (window.ba_debug?.state?.() || null) }))()`).catch((e) => ({ e: String(e) }));
    console.log('[ui27] not ready state=', JSON.stringify(st), 'errors=', JSON.stringify(pageErrors.slice(0, 5)));
    return finish(2, '點 TAP 後大廳未就緒');
  }

  // B. 統計詢問（item 3）
  let promptShown = false;
  for (let i = 0; i < 20; i++) {
    await sleep(500);
    promptShown = await js(`!!document.getElementById('statsPrompt')?.classList.contains('show')`).catch(() => false);
    if (promptShown) break;
  }
  const sp = await js(`(() => { const el = document.getElementById('statsPrompt'); const ac = document.getElementById('appConfirm'); const cs = getComputedStyle(el); const b = el.getBoundingClientRect();
    return { shown: el.classList.contains('show'), confirmShow: ac?.classList.contains('show'), pos: cs.position, display: cs.display, rect: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) },
      title: document.getElementById('statsPromptTitle')?.textContent, yes: document.getElementById('statsPromptYes')?.textContent, no: document.getElementById('statsPromptNo')?.textContent,
      asked: localStorage.getItem('ba_stats_asked'), optin: localStorage.getItem('ba_stats_optin') }; })()`);
  console.log('[ui27] statsPrompt=' + JSON.stringify(sp));
  check('stats-prompt-in-page', sp.shown && !sp.confirmShow && sp.pos === 'fixed' && sp.rect.w > 200 && sp.rect.h > 80, sp);
  await shot('04_stats_prompt');
  await js(`document.getElementById('statsPromptYes').click()`);
  await sleep(300);
  const spAfter = await js(`({ shown: document.getElementById('statsPrompt').classList.contains('show'), optin: localStorage.getItem('ba_stats_optin'), asked: localStorage.getItem('ba_stats_asked'), checked: document.getElementById('setStatsCk')?.checked, confirmShow: document.getElementById('appConfirm')?.classList.contains('show') })`);
  check('stats-prompt-join', !spAfter.shown && spAfter.optin === '1' && spAfter.asked === '1' && spAfter.checked === true && !spAfter.confirmShow, spAfter);

  // C. 設定面板開啟無黑色長方形（item 2）
  await js(`document.getElementById('btnCtlSettings').click()`);
  const bgSamples = [];
  for (let i = 0; i < 8; i++) {
    await sleep(35);
    bgSamples.push(await js(`(() => { const el = document.getElementById('settingsPanel'); const cs = getComputedStyle(el); const bd = document.getElementById('settingsBackdrop');
      return { bg: cs.backgroundColor, anim: cs.animationName, bd: getComputedStyle(bd).display }; })()`));
  }
  await sleep(500);
  const settled = await js(`(() => { const el = document.getElementById('settingsPanel'); const cs = getComputedStyle(el); const r = el.getBoundingClientRect(); const bd = document.getElementById('settingsBackdrop').getBoundingClientRect();
    return { bg: cs.backgroundColor, anim: cs.animationName, bdW: Math.round(bd.width), bdH: Math.round(bd.height), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; })()`);
  await shot('05_settings');
  const allTransparent = bgSamples.every((s) => s.bg === 'rgba(0, 0, 0, 0)') && settled.bg === 'rgba(0, 0, 0, 0)';
  const noBgDim = bgSamples.every((s) => !/baPopupBgDim/.test(s.anim)) && !/baPopupBgDim/.test(settled.anim);
  check('settings-no-black-rect', allTransparent && noBgDim && settled.bdW === 1920 && settled.bdH === 1040, { settled, sample0: bgSamples[0], sample3: bgSamples[3] });
  await js(`document.getElementById('setCloseX').click()`);
  await sleep(300);

  // D. 濾鏡（2026-12-23 移入設定→視覺效果 #setPostCk；不再有 #btnCtlPost／#postPanel）
  const post = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    try { localStorage.removeItem('ba_post_user'); localStorage.setItem('ba_post', '1'); } catch {}
    const out = { btnGone: !document.getElementById('btnCtlPost'), panelGone: !document.getElementById('postPanel') };
    document.getElementById('btnCtlSettings').click(); await sleep(500);
    document.getElementById('setTabBtnMain')?.click(); await sleep(150);
    const ck = document.getElementById('setPostCk');
    out.ckExists = !!ck;
    const on = () => !!window.ba_debug.post.status.on;
    if (ck && !ck.checked) { ck.click(); await sleep(150); }   // 正規化：前次執行可能停在 off
    out.on0 = ck?.checked; out.active0 = on();
    ck.click(); await sleep(200);
    out.off = { checked: ck.checked, stored: localStorage.getItem('ba_post'), active: on() };
    ck.click(); await sleep(200);
    out.back = { checked: ck.checked, stored: localStorage.getItem('ba_post'), active: on() };
    out.userStored = localStorage.getItem('ba_post_user');
    document.getElementById('setCloseX').click(); await sleep(250);
    return out;
  })()`);
  check('filter-setting-toggle', post.btnGone && post.panelGone && post.ckExists && post.on0 && post.active0
    && !post.off.checked && post.off.stored === '0' && !post.off.active
    && post.back.checked && post.back.stored === '1' && post.back.active && post.userStored === null, post);

  // E. HUD 分散化＋對齊遊戲原圖（UI 2.8：膠囊 top 2.5vh、右上列同款斜切鈕、左欄 2 欄格、右下任務鈕）
  const hud = await js(`(() => {
    const r = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const vis = (el) => { const c = getComputedStyle(el); const b = el.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && parseFloat(c.opacity) >= 0.05 && b.width >= 2 && b.height >= 2; };
    return {
      hudNavGone: !document.getElementById('hudNav'),
      cap: r('#hudCapsule'), capBtns: [...document.querySelectorAll('#hudCapsule .cap-btn')].filter(vis).map((b) => b.id),
      left: r('#hudLeft'), sideBtns: [...document.querySelectorAll('#navBar .side-btn')].filter(vis).map((b) => b.id),
      topBtns: [...document.querySelectorAll('#hudTopBtns > *')].filter(vis).map((b) => b.id),
      bottomBtns: [...document.querySelectorAll('#navBar button')].filter(vis).map((b) => b.id),
      exportRect: r('#btnCtlExport'),
      capOrdered: (() => { const bs = [...document.querySelectorAll('#hudCapsule .cap-btn')];
        return bs.length === 3 && bs.every((b, i) => i === 0 || bs[i - 1].offsetLeft + bs[i - 1].offsetWidth <= b.offsetLeft + 1); })(),
      btnRects: Object.fromEntries(['btnStudents','btnCtlRank','hudCapsule','btnInfo','btnSkip','btnHudHide','btnCtlExport'].map((id) => [id, r('#' + id)])),
    };
  })()`);
  console.log('[ui27] hud=' + JSON.stringify(hud));
  const overlap = (a, b) => a && b && a.w > 1 && b.w > 1 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const rects = hud.btnRects;
  const overlaps = [];
  const ids = Object.keys(rects);
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (overlap(rects[ids[i]], rects[ids[j]])) overlaps.push(ids[i] + '/' + ids[j]);
  check('hud-scattered-layout', hud.hudNavGone && hud.capBtns.length === 3 && hud.capOrdered && hud.sideBtns.length === 2
    && hud.topBtns.includes('btnInfo') && hud.topBtns.length >= 1 && hud.topBtns.length <= 2 && hud.bottomBtns.length === 3
    && hud.cap && hud.cap.x > 1500 && Math.abs(hud.cap.y - 26) <= 3 && hud.left && hud.left.w === 0 && hud.left.h === 0
    && hud.exportRect && hud.exportRect.x > 1500 && hud.exportRect.y + hud.exportRect.h >= 900
    && overlaps.length === 0, { hudNavGone: hud.hudNavGone, cap: hud.capBtns, capOrdered: hud.capOrdered, side: hud.sideBtns, top: hud.topBtns, bottom: hud.bottomBtns, capRect: hud.cap, leftRect: hud.left, overlaps, exportRect: hud.exportRect });
  await shot('06_lobby_hud');
  check('no-console-errors', pageErrors.length === 0, pageErrors.slice(0, 3));

  finish(results.every((r) => r.ok) ? 0 : 1);
});
