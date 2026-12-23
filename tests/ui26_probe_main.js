// UI 2.6 回歸探針（2026-12-20）：實玩班 bug/UX 修正＋語音試播舞台。
// 覆蓋：S01-F1/S02-F2/S06-F5/S07-F6（ensurePostWrap warning 消失）、S02-F1/S04-F1/S05-F3/S08-F2（aria-hidden 同步）、
//      S03-F1/S04-F2/S07-F2（focus trap/移入/歸還）、S07-F3（對話框可及名稱）、S07-F4（h1/h2/h3＋main/nav）、
//      S03-F2/S07-F1（多語「全部隨機」不裁切）、S05-F1（全螢幕鈕 i18n）、S06-F1（FPS 框回寫）、
//      S03-F4（長名字 s4 不截斷）、S04-F4（引言引號）、S04-F3/S04-F5（試播舞台/關面板必停/intro disabled）、
//      S06-F3/S06-F4（Idle 語音勾選/Talk 對話框可見）、S05-F2（fx URL 覆寫下手切粒子開關）、
//      S02-F3（hudRestore 首擊提示）、S03-F3（滑鼠點卡後不殘留焦點）、S08-F1（autostart 手勢不再重播 PV 音軌）。
// 用法：DISPLAY=:0 W=1920 H=1040 LOBBY=Hanako_home WAIT_S=40 ./node_modules/.bin/electron tests/ui26_probe_main.js
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('mute-audio');   // 啟動即靜音（視窗建立後另有 setAudioMuted雙保險）
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const WAIT_S = Number(process.env.WAIT_S) || 40;
const W = Number(process.env.W) || 1920, H = Number(process.env.H) || 1040;
let vite = null, win = null, done = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`[ui26] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`); };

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
  if (why) console.log('[ui26] ' + why);
  try { if (vite) vite.kill(); } catch {}
  try { const fails = results.filter((r) => !r.ok); console.log(`[ui26] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(require('os').homedir(), '.cache', 'ba-probe', 'ud-ui26'));

const js = (code) => win.webContents.executeJavaScript(code);
const keyEsc = () => js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
const keyTab = (shift) => js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, shiftKey: ${shift ? 'true' : 'false'} }))`);

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  try { win.webContents.setAudioMuted(true); } catch {}   // 測試一律靜音
  const warns = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 2) warns.push(String(message).slice(0, 300));
  });
  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1`;
  win.loadURL(url);
  await sleep(400);
  win.webContents.reload();

  // 等開機完成（loadingScreen 消失、HUD 可見、fade 不在）
  let ready = false;
  for (let i = 0; i < WAIT_S; i++) {
    await sleep(1000);
    const ok = await js(`(() => {
      const ls = document.getElementById('loadingScreen');
      if (ls) { const cs = getComputedStyle(ls); if (cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05) return false; }
      if (!document.querySelector('#hudCapsule')) return false;
      const fade = document.getElementById('fade');
      if (fade && (fade.classList.contains('on') || parseFloat(getComputedStyle(fade).opacity) > 0.05)) return false;
      const hud = document.getElementById('hud');
      return hud && (parseFloat(getComputedStyle(hud).opacity) || 0) > 0.5;
    })()`).catch(() => false);
    if (ok) { ready = true; break; }
  }
  if (!ready) return finish(2, 'App 未就緒');
  await sleep(1200);

  // ── 0) S08-F1：autostart 下第一個手勢不可重建 pv-a 音軌（在發任何 keydown/pointerdown 之前測）──
  const bgm = await js(`(async () => {
    window.__audioLog = [];
    const Orig = window.Audio;
    window.Audio = function (src) { try { window.__audioLog.push(String(src)); } catch (e) {} return new Orig(src); };
    window.Audio.prototype = Orig.prototype;
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 500));
    const pv = window.__audioLog.filter((s) => /pv-a/i.test(s));
    return { newAudios: window.__audioLog.slice(0, 5), pvNew: pv.length };
  })()`);
  check('ui26-no-double-bgm', bgm.pvNew === 0, bgm);

  // ── 1) 等 intro 結束（info 播放鈕可用）──
  for (let i = 0; i < 50; i++) {
    const ib = await js(`window.ba_debug?.state?.().introBlock`).catch(() => true);
    if (ib === false) break;
    await sleep(500);
  }
  await sleep(200);

  // ── 2) 文件結構／可及名稱（S07-F3、S07-F4）──
  const struct = await js(`(() => {
    const ds = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')];
    return {
      h1: document.querySelectorAll('h1').length,
      h2: document.querySelectorAll('h2.sp-title').length,
      h3: document.querySelectorAll('h3').length,
      main: document.querySelectorAll('main').length,
      nav: document.querySelectorAll('nav').length,
      dialogs: ds.length,
      dialogsNoName: ds.filter((d) => !(d.getAttribute('aria-label') || d.getAttribute('aria-labelledby'))).map((d) => d.id || d.className),
    };
  })()`);
  check('ui26-landmarks-headings', struct.h1 >= 1 && struct.h2 >= 8 && struct.h3 >= 2 && struct.main >= 1 && struct.nav >= 1, struct);
  check('ui26-dialog-names', struct.dialogs >= 10 && struct.dialogsNoName.length === 0, struct);

  // ── 3) 模態開關：aria-hidden 同步＋焦點移入/trap/歸還（S02-F1/S04-F1/S05-F3/S08-F2、S03-F1/S04-F2/S07-F2）──
  const modalDefs = [
    ['settingsPanel', 'btnCtlSettings'], ['rankPanel', 'btnCtlRank'], ['exportPanel', 'btnCtlExport'],
    ['volPanel', 'btnCtlBgm'], ['infoPanel', 'btnInfo'],
  ];
  const modalOut = {};
  for (const [pid, bid] of modalDefs) {
    const r = await js(`(async () => {
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const panel = document.getElementById('${pid}');
      const trigger = document.getElementById('${bid}');
      trigger.click(); await sleep(450);
      const focusables = [...panel.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
        .filter((n) => { const c = getComputedStyle(n); const b = n.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && b.width > 0 && b.height > 0; });
      const out = { open: panel.classList.contains('open'), ariaOpen: panel.getAttribute('aria-hidden'),
        focusInside: panel.contains(document.activeElement), nFocus: focusables.length };
      // trap：焦點移到最後一個可聚焦元素 → Tab 應回到第一個；焦點在 panel 外 → Tab 應拉回 panel
      if (focusables.length >= 2) {
        focusables[focusables.length - 1].focus();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
        out.wrapToFirst = document.activeElement === focusables[0];
        trigger.focus();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
        out.pullBack = panel.contains(document.activeElement);
      }
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(350);
      out.closed = !panel.classList.contains('open'); out.ariaClosed = panel.getAttribute('aria-hidden');
      out.focusReturned = document.activeElement && document.activeElement.id === '${bid}';
      return out;
    })()`);
    modalOut[pid] = r;
  }
  const modalOk = modalDefs.every(([pid]) => {
    const r = modalOut[pid];
    return r.open && r.ariaOpen === 'false' && r.focusInside && r.wrapToFirst && r.pullBack
      && r.closed && r.ariaClosed === 'true' && r.focusReturned;
  });
  check('ui26-modal-aria-focus', modalOk, modalOut);

  // ── 4) 學生介紹：引號（S04-F4）、試播舞台（S04-F3/F5）、Esc 分層、關面板必停試播 ──
  const infoOut = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const q = (s) => document.querySelector(s);
    const out = {};
    document.getElementById('btnInfo').click(); await sleep(450);
    out.ariaOpen = document.getElementById('infoPanel').getAttribute('aria-hidden');
    out.status = q('#infoStatus')?.textContent || '';
    const play0 = q('#infoLines .line .play');
    out.playDisabledLate = play0 ? play0.disabled : 'none';
    if (!play0) return out;
    play0.click(); await sleep(550);
    out.stage = document.body.classList.contains('preview-stage');
    out.infoOpacity = getComputedStyle(document.getElementById('infoPanel')).opacity;
    out.infoAriaDuring = document.getElementById('infoPanel').getAttribute('aria-hidden');
    out.barDisplay = getComputedStyle(document.getElementById('previewBar')).display;
    out.pbText = q('#pbText')?.textContent || '';
    out.pbIdx = q('#pbIdx')?.textContent || '';
    out.activeDuring = document.activeElement?.id || '';
    out.busyDuring = window.ba_debug.state().busy;
    // 回台詞清單
    q('#pbBack').click(); await sleep(450);
    out.stageAfterBack = document.body.classList.contains('preview-stage');
    out.infoOpenAfterBack = document.getElementById('infoPanel').classList.contains('open');
    out.infoAriaAfterBack = document.getElementById('infoPanel').getAttribute('aria-hidden');
    out.busyAfterBack = window.ba_debug.state().busy;
    out.focusAfterBack = document.activeElement?.className || '';
    // 再播 → Esc 只停試播、回清單
    q('#infoLines .line .play')?.click(); await sleep(450);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(450);
    out.stageAfterEsc = document.body.classList.contains('preview-stage');
    out.infoOpenAfterEsc = document.getElementById('infoPanel').classList.contains('open');
    out.busyAfterEsc = window.ba_debug.state().busy;
    // 再播 → 直接按面板 ✕（toggleInfoPanel(false)）→ 必須 stopPreview（S04-F3）
    q('#infoLines .line .play')?.click(); await sleep(450);
    q('#infoClose')?.click(); await sleep(450);
    out.infoOpenAfterX = document.getElementById('infoPanel').classList.contains('open');
    out.stageAfterX = document.body.classList.contains('preview-stage');
    out.busyAfterX = window.ba_debug.state().busy;
    out.chatShowAfterX = document.getElementById('chatDialog').classList.contains('show');
    return out;
  })()`);
  const infoOk = infoOut.ariaOpen === 'false' && /『色色』/.test(infoOut.status || '')
    && infoOut.playDisabledLate === false
    && infoOut.stage && infoOut.infoOpacity === '0' && infoOut.infoAriaDuring === 'true'
    && infoOut.barDisplay === 'flex' && !!infoOut.pbText && (infoOut.pbIdx || '').startsWith('01')
    && infoOut.activeDuring === 'pbBack' && infoOut.busyDuring === 'preview'
    && infoOut.stageAfterBack === false && infoOut.infoOpenAfterBack && infoOut.infoAriaAfterBack === 'false'
    && infoOut.busyAfterBack === null && /play/.test(infoOut.focusAfterBack || '')
    && infoOut.stageAfterEsc === false && infoOut.infoOpenAfterEsc === true && infoOut.busyAfterEsc === null
    && infoOut.infoOpenAfterX === false && infoOut.stageAfterX === false && infoOut.busyAfterX === null && infoOut.chatShowAfterX === false;
  check('ui26-info-voice-preview', infoOk, infoOut);

  // ── 5) 值日生彈窗：trap（S03-F1）＋長名字（S03-F4）＋滑鼠點卡不留焦點（S03-F3）──
  const pickerOut = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    document.getElementById('btnStudents').click(); await sleep(500);
    const sp = document.getElementById('sidePanel');
    out.ariaOpen = sp.getAttribute('aria-hidden');
    out.focusInside = sp.contains(document.activeElement);
    // 全部卡片名字是否溢出
    const names = [...document.querySelectorAll('#sbList .sp-card .sp-plate > span')];
    const clipped = names.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => ({ key: n.closest('.sp-card')?.dataset.key, t: n.textContent, cls: n.className, sw: n.scrollWidth, cw: n.clientWidth }));
    out.nameN = names.length; out.nameClipped = clipped.slice(0, 5);
    const longCard = document.querySelector('#sbList .sp-card[data-key="CH0098_home"] .sp-plate > span');
    out.longCls = longCard ? longCard.className : null;
    // 滑鼠點卡（detail>0）後焦點不留在卡片
    const first = document.querySelector('#sbList .sp-card');
    let cardFocusAfter = null, selBefore = null, selAfter = null;
    if (first) {
      selBefore = document.querySelectorAll('#sbList .sp-card.sel').length;
      first.focus();
      first.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      await sleep(120);
      cardFocusAfter = document.activeElement && document.activeElement.classList.contains('sp-card');
      selAfter = document.querySelectorAll('#sbList .sp-card.sel').length;
    }
    out.cardFocusAfter = cardFocusAfter; out.selDelta = (selAfter ?? 0) - (selBefore ?? 0);
    // tab trap
    const fs = [...sp.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')]
      .filter((n) => { const c = getComputedStyle(n); const b = n.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && b.width > 0 && b.height > 0; });
    if (fs.length >= 2) {
      fs[fs.length - 1].focus();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      out.wrapToFirst = document.activeElement === fs[0];
    }
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(400);
    out.closed = !sp.classList.contains('open');
    out.focusReturned = document.activeElement && document.activeElement.id === 'btnStudents';
    return out;
  })()`);
  const pickerOk = pickerOut.ariaOpen === 'false' && pickerOut.focusInside
    && pickerOut.nameN > 200 && pickerOut.nameClipped.length === 0
    && pickerOut.longCls === 's4' && pickerOut.cardFocusAfter === false && pickerOut.selDelta === 1
    && pickerOut.wrapToFirst && pickerOut.closed && pickerOut.focusReturned;
  check('ui26-picker-a11y-longname', pickerOk, pickerOut);

  // ── 6) 多語：全部隨機不裁切（S03-F2/S07-F1）＋全螢幕鈕 i18n（S05-F1）──
  const langOut = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    document.getElementById('btnCtlSettings').click(); await sleep(450);
    const setLang = (lang) => { const b = [...document.querySelectorAll('#setLangSegs button')].find((x) => x.dataset.lang === lang); if (b) b.click(); };
    setLang('en'); await sleep(500);
    out.fullEn = document.querySelector('#btnCtlFull .tt')?.textContent;
    out.fullTitleEn = document.getElementById('btnCtlFull')?.title;
    out.bgmEn = document.querySelector('#btnCtlBgm .tt')?.textContent;
    setLang('jp'); await sleep(500);
    out.fullJp = document.querySelector('#btnCtlFull .tt')?.textContent;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(350);
    document.getElementById('btnStudents').click(); await sleep(500);
    const btn = document.getElementById('spRandom'), inner = btn?.querySelector('.sp-in'), sw = document.getElementById('spSw');
    const br = btn.getBoundingClientRect(), sr = sw.getBoundingClientRect();
    out.randomJp = { btnW: br.width, innerScroll: inner?.scrollWidth, innerClient: inner?.clientWidth, swRight: sr.right, btnRight: br.right, txt: btn?.querySelector('.sp-random-txt')?.textContent };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(350);
    document.getElementById('btnCtlSettings').click(); await sleep(450);
    setLang('tw'); await sleep(450);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(350);
    return out;
  })()`);
  const langOk = langOut.fullEn === 'Fullscreen' && /Fullscreen/.test(langOut.fullTitleEn || '') && langOut.bgmEn === 'Music'
    && langOut.fullJp === 'フルスクリーン'
    && langOut.randomJp && langOut.randomJp.innerScroll <= langOut.randomJp.innerClient + 1
    && langOut.randomJp.swRight <= langOut.randomJp.btnRight + 0.5 && langOut.randomJp.txt === '全体ランダム';
  check('ui26-i18n-fullscreen-random', langOk, langOut);

  // ── 7) 匯出面板：FPS 框回寫（S06-F1）＋Idle 語音勾選/ Talk 對話框（S06-F3/F4）──
  const expOut = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const q = (s) => document.querySelector(s);
    const out = {};
    document.getElementById('btnCtlExport').click(); await sleep(500);
    out.idleVoice = { disabled: q('#expVoice')?.disabled, checked: q('#expVoice')?.checked, disCls: q('#expVoice')?.closest('.ck')?.classList.contains('dis') };
    const n = q('#expFpsN');
    n.value = '999'; n.dispatchEvent(new Event('change', { bubbles: true })); await sleep(80);
    out.fps999 = { r: q('#expFpsR').value, n: q('#expFpsN').value };
    n.value = '5'; n.dispatchEvent(new Event('change', { bubbles: true })); await sleep(80);
    out.fps5 = { r: q('#expFpsR').value, n: q('#expFpsN').value };
    n.value = '30'; n.dispatchEvent(new Event('change', { bubbles: true })); await sleep(80);
    document.getElementById('expX').click(); await sleep(350);
    document.getElementById('btnCtlExport').click(); await sleep(450);
    out.fpsReopen = { r: q('#expFpsR').value, n: q('#expFpsN').value };
    q('#expClip button[data-k="talk"]')?.click(); await sleep(450);
    const ck = q('#expDialogCk'), body = q('#exportPanel .exp-body');
    const cr = ck.getBoundingClientRect(), br = body.getBoundingClientRect();
    out.talk = { voiceDisabled: q('#expVoice')?.disabled, voiceChecked: q('#expVoice')?.checked,
      dialogVisible: cr.top >= br.top - 1 && cr.bottom <= br.bottom + 1, scrollTop: body.scrollTop };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(300);
    return out;
  })()`);
  const expOk = expOut.idleVoice.disabled === true && expOut.idleVoice.checked === false && expOut.idleVoice.disCls === true
    && expOut.fps999.r === '60' && expOut.fps999.n === '60' && expOut.fps5.r === '10' && expOut.fps5.n === '10'
    && expOut.fpsReopen.r === '30' && expOut.fpsReopen.n === '30'
    && expOut.talk.voiceDisabled === false && expOut.talk.voiceChecked === true && expOut.talk.dialogVisible === true;
  check('ui26-export-fps-idle-talk', expOk, expOut);

  // ── 7b) 濾鏡（2026-12-22 使用者裁決）：全部套遊戲值、只留點擊按鈕開關（不再有彈窗／滑桿倍率）──
  const postOut = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const probePost = () => { try { return window.ba_debug.post.test([120, 130, 140]); } catch (e) { return null; } };
    const out = {};
    try { localStorage.removeItem('ba_post_user'); localStorage.setItem('ba_post', '1'); } catch {}
    out.panelGone = !document.getElementById('postPanel');
    const btn = document.getElementById('btnCtlPost');
    const onState = () => !!window.ba_debug.post.status.on;
    if (!btn.classList.contains('on')) { btn.click(); await sleep(150); }   // 正規化：前次執行可能停在 off
    out.on0 = btn?.classList.contains('on'); out.off0 = btn?.classList.contains('off'); out.active0 = onState();
    out.base = probePost();
    btn.click(); await sleep(200);
    out.afterOff = { on: btn.classList.contains('on'), off: btn.classList.contains('off'), stored: localStorage.getItem('ba_post'), active: onState() };
    btn.click(); await sleep(200);
    out.afterOn = { on: btn.classList.contains('on'), off: btn.classList.contains('off'), stored: localStorage.getItem('ba_post'), active: onState(), cfg: probePost() };
    out.userStored = localStorage.getItem('ba_post_user');
    return out;
  })()`);
  const jpost = (x) => x ? JSON.stringify(x.cfg ? { ch: x.cfg.ch, e: x.cfg.e, s: x.cfg.s, p: x.cfg.p } : null) : '';
  const postOk = postOut.panelGone && postOut.on0 === true && postOut.off0 === false && postOut.active0 === true
    && postOut.afterOff.on === false && postOut.afterOff.off === false && postOut.afterOff.stored === '0' && postOut.afterOff.active === false
    && postOut.afterOn.on === true && postOut.afterOn.off === false && postOut.afterOn.stored === '1' && postOut.afterOn.active === true
    && jpost(postOut.afterOn.cfg) === jpost(postOut.base) && postOut.userStored === null;
  check('ui26-post-toggle-game-values', postOk, postOut);

  // ── 7c) REC 徽章（S06-F6）：recDur 只由 showRecBadge 設總時長，不再被幀計數覆寫 ──
  const recSrc = await js(`fetch('/renderer/app.js').then((r) => r.text()).then((s) => ({
    badBacktick: /recDur\.textContent\s*=\s*\x60/.test(s),
    hasFmt: s.includes('recDur.textContent = fmtClock(duration)'),
  }))`);
  check('ui26-rec-duration-static', recSrc.badBacktick === false && recSrc.hasFmt === true, recSrc);

  // ── 8) fx=1 URL 覆寫下手動切粒子開關（S05-F2）──
  const fxOut = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const q = (s) => document.querySelector(s);
    const out = {};
    document.getElementById('btnCtlSettings').click(); await sleep(450);
    document.getElementById('setTabBtnExp')?.click(); await sleep(300);
    out.init = { checked: q('#setParticlesCk')?.checked, ls: localStorage.getItem('ba_particles') };
    q('#setParticlesCk').click(); await sleep(250);
    out.after = { checked: q('#setParticlesCk')?.checked, ls: localStorage.getItem('ba_particles') };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(350);
    document.getElementById('btnCtlSettings').click(); await sleep(450);
    document.getElementById('setTabBtnExp')?.click(); await sleep(300);
    out.reopen = { checked: q('#setParticlesCk')?.checked, ls: localStorage.getItem('ba_particles') };
    q('#setParticlesCk').click(); await sleep(200);
    out.restored = { checked: q('#setParticlesCk')?.checked, ls: localStorage.getItem('ba_particles') };
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(350);
    return out;
  })()`);
  const fxOk = fxOut.init.checked === true && fxOut.after.checked === false && fxOut.after.ls === '0'
    && fxOut.reopen.checked === false && fxOut.reopen.ls === '0' && fxOut.restored.checked === true && fxOut.restored.ls === '1';
  check('ui26-fx-toggle', fxOk, fxOut);

  // ── 9) S02-F3：hudRestore 首擊提示（data-hint＋title 含連點）──
  const hudOut = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    document.getElementById('btnHudHide')?.click(); await sleep(300);
    const rb = document.getElementById('hudRestore');
    out.title = rb?.title || '';
    rb?.click(); await sleep(100);
    out.hint = rb?.dataset?.hint || ''; out.flash = rb?.classList.contains('flash');
    out.stillHidden = document.getElementById('hud')?.classList.contains('hud-manual-hidden');
    rb?.click(); await sleep(500);
    out.restored = !document.getElementById('hud')?.classList.contains('hud-manual-hidden');
    return out;
  })()`);
  const hudOk = /連點/.test(hudOut.title || '') && !!hudOut.hint && hudOut.flash === true && hudOut.stillHidden === true && hudOut.restored === true;
  check('ui26-hud-restore-hint', hudOk, hudOut);

  // ── 10) console：ensurePostWrap warning 應消失；無 error ──
  const ppWarn = warns.filter((w) => /ensurePostWrap/.test(w));
  const errWarn = warns.filter((w) => /^\[?(error|pageerror)/i.test(w));
  check('ui26-no-postwrap-warning', ppWarn.length === 0 && errWarn.length === 0, { postWrap: ppWarn.slice(0, 2), errors: errWarn.slice(0, 2), warnN: warns.length });

  console.log('[ui26] warns=' + JSON.stringify(warns.slice(0, 12)));
  const fails = results.filter((r) => !r.ok);
  finish(fails.length ? 1 : 0, fails.length ? '' : 'ALL PASS');
}).catch((e) => finish(3, 'EXC ' + (e && e.stack ? e.stack : e)));
