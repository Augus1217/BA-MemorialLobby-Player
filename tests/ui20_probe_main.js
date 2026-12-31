// UI 2.0 探針（2026-12-17）：BA 風格 UI/UX 重寫的目視＋結構回歸。
// 把 2.0 的每一面各拍一張（HUD／設定各分頁／匯出／選擇值日生彈窗／角色介紹／確認框），
// 並斷言 2.0 的結構存在（底列 #hudNav、名牌 #titleCap、設定標題帶 .u20-head、
// 彈窗標題 #sidePanel .sp-title、設定關閉鈕 #setCloseX）。
// UI 2.5（2026-12-19）：「選擇值日生」彈窗的幾何（換成遊戲 2960×1665 單位比對）＋互動流程＋確認寫回。
// 輸出到 ~/.cache/ba-probe/ui20/。
// 用法：DISPLAY=:0 LOBBY=Hanako_home WAIT_S=40 ./node_modules/.bin/electron tests/ui20_probe_main.js
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('mute-audio');   // 啟動即靜音（視窗建立後另有 setAudioMuted雙保險）
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const WAIT_S = Number(process.env.WAIT_S) || 40;
const IDLE_S = Number(process.env.IDLE_S) || 8;
const OUT = path.join(require('os').homedir(), '.cache', 'ba-probe', 'ui20');
const W = Number(process.env.W) || 1600, H = Number(process.env.H) || 900;
const OUT_TAG = process.env.OUT_TAG || '';
let vite = null, win = null, done = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
  if (why) console.log('[ui20] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(require('os').homedir(), '.cache', 'ba-probe', 'ud-ui20'));

async function shot(name) {
  const img = await win.webContents.capturePage();
  const fn = path.join(OUT, name + OUT_TAG + '.png');
  fs.writeFileSync(fn, img.toPNG());
  console.log('[ui20] 拍下', fn);
}
const js = (code) => win.webContents.executeJavaScript(code);

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  fs.mkdirSync(OUT, { recursive: true });
  win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  try { win.webContents.setAudioMuted(true); } catch {}   // 測試一律靜音（避免 BGM/語音從喇叭播出來）
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3 && !/Content Security Policy|data:image\/png/.test(message)) errors.push(message.slice(0, 160));
  });

  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1&lang=${process.env.UI_LANG || 'tw'}`;
  win.loadURL(url);
  await sleep(400);
  win.webContents.reload();

  const t0 = Date.now();
  let ready = false;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await sleep(1000);
    const ok = await js(`!!(window.__particleDebug && (() => { const d = window.__particleDebug();
      return (d.stars.length + d.others.length) > 0; })())`);
    if (ok) { ready = true; break; }
  }
  console.log('[ui20] 就緒=' + ready);
  // 等 intro 白閃結束（#whiteflash opacity 連續 2.5 秒 <0.02）；FHD 較慢時 01_hud 會拍到全白
  let calm = 0;
  for (let i = 0; i < 60; i++) {
    const op = await js(`parseFloat(getComputedStyle(document.getElementById('whiteflash')).opacity) || 0`);
    if (op < 0.02) calm += 1; else calm = 0;
    if (calm >= 5) break;
    await sleep(500);
  }
  await sleep(IDLE_S * 1000);

  // 結構斷言（2.0 的骨架）
  const checks = await js(`(() => {
    const q = (s) => !!document.querySelector(s);
    const cs = (s, p) => { const el = document.querySelector(s); return el ? getComputedStyle(el)[p] : null; };
    return {
      hudCapsule: q('#hudCapsule'),
      hudLeft: q('#hudLeft'),
      hudBottom: q('#hudBottom'),
      hudNavGone: !q('#hudNav'),
      navItems: document.querySelectorAll('#navBar .ctl-btn').length,
      titleCap: q('#titleBlock #titleCap'),
      titleHidden: cs('#titleBlock', 'display') === 'none',
      settingsHead: q('#settingsPanel .sp-title'),   // UI 2.5g：u20-head → 遊戲彈窗標題帶 .sp-title
      setCloseX: q('#setCloseX'),
      // UI 2.5：側欄已改成遊戲「選擇值日生」彈窗（標題帶 .sp-title＋外框 .sp-frame）
      spTitle: q('#sidePanel .sp-title') && q('#sidePanel .sp-frame'),
      grid: cs('#settingsPanel', 'display') === 'none' ? 'closed' : cs('#settingsPanel', 'display'),
    };
  })()`);
  console.log('[ui20] 結構=' + JSON.stringify(checks));
  const structOk = checks.hudCapsule && checks.hudLeft && checks.hudBottom && checks.hudNavGone && checks.navItems === 5
    && checks.titleCap && checks.titleHidden && checks.settingsHead && checks.setCloseX && checks.spTitle;
  console.log('[ui20] 結構斷言=' + (structOk ? 'PASS' : 'FAIL'));

  // UI 2.0 追加：介面字體（TW=Noto Sans TC；JP/KR/EN=Malgun）＋ UI 音效檔可取得
  const fontInfo = await js(`(() => ({ body: getComputedStyle(document.body).fontFamily,
    tc: document.fonts.check('16px "BA NotoSansTC"'), mg: document.fonts.check('16px "BA MalgunGothic"') }))()`);
  console.log('[ui20] font=' + JSON.stringify(fontInfo));
  const fontOk = /BA NotoSansTC/.test(fontInfo.body) && fontInfo.tc && fontInfo.mg;
  console.log('[ui20] 字體斷言=' + (fontOk ? 'PASS' : 'FAIL'));
  const sfx = await js(`(async () => { const out = {};
    for (const f of ['ui_button_touch','ui_button_back','ui_loading']) {
      try { const r = await fetch('assets/ui/' + f + '.ogg'); out[f] = r.ok; } catch (e) { out[f] = false; }
    } return out; })()`);
  const sfxOk = Object.values(sfx).every(Boolean);
  console.log('[ui20] ui-sfx=' + JSON.stringify(sfx) + ' → ' + (sfxOk ? 'PASS' : 'FAIL'));

  // UI 音效真值對齊（2026-12-18）：pointerdown 即播、click 不播、btnSkip 無聲、back=UI_Button_Back、
  // 音量 -2 dB（Fx UI 0 dB 疊 Fx Bus -2 dB）、且不再引用 open/confirm/error 三檔。
  await js(`(() => {
    window.__uiSfx = { durs: [], gains: [], recs: [] };
    try {
      const _start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function () {
        try { window.__uiSfx.durs.push(this.buffer ? this.buffer.duration : -1); } catch (e) {}
        try { window.__uiSfx.recs.push({ dur: this.buffer ? this.buffer.duration : -1, rate: this.playbackRate.value }); } catch (e) {}
        return _start.apply(this, arguments);
      };
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        const _cg = AC.prototype.createGain;
        AC.prototype.createGain = function () {
          const g = _cg.apply(this, arguments);
          window.__uiSfx.gains.push(g);
          return g;
        };
      }
    } catch (e) { window.__uiSfx.err = String(e); }
  })()`);
  const pd = (id) => js(`(() => { const el = document.getElementById('${id}');
    if (!el) return false;
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
    return true; })()`);
  const near = (a, b) => Math.abs(a - b) < 0.012;
  await pd('btnCtlSettings');
  await sleep(900);
  const d1 = await js(`window.__uiSfx.durs.slice()`);
  await js(`document.getElementById('setTabBtnMain')?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))`);
  await sleep(450);
  const d2 = await js(`window.__uiSfx.durs.slice()`);
  await pd('btnSkip');
  await sleep(450);
  const d3 = await js(`window.__uiSfx.durs.slice()`);
  await pd('setCloseX');
  await sleep(900);
  const d4 = await js(`window.__uiSfx.durs.slice()`);
  const nClick1 = d1.filter((x) => near(x, 0.0442)).length;
  const nClick2 = d2.filter((x) => near(x, 0.0442)).length;
  const nClick3 = d3.filter((x) => near(x, 0.0442)).length;
  const nBack4 = d4.filter((x) => near(x, 0.0707)).length;
  const gainOk = await js(`window.__uiSfx.gains.some(g => Math.abs(g.gain.value - Math.pow(10, -2/20)) < 0.002)`);
  const urls = await js(`performance.getEntriesByType('resource').map(e => e.name)`);
  const gotClick = urls.some((u) => /ui_button_touch\.ogg/.test(u));
  const gotBack = urls.some((u) => /ui_button_back\.ogg/.test(u));
  const src = await js(`fetch('/renderer/app.js').then(r => r.text())`);
  const removedGone = !/ui_notice|ui_complete_check|ui_error_neg/.test(src);
  const sfxBehavior = { nClick1, nClick2, nClick3, nBack4, gainOk, gotClick, gotBack, removedGone };
  const sfxBehaviorOk = nClick1 >= 1 && nClick2 === nClick1 && nClick3 === nClick1 && nBack4 >= 1
    && gainOk && gotClick && gotBack && removedGone;
  console.log('[ui20] ui-sfx-behavior=' + JSON.stringify(sfxBehavior) + ' → ' + (sfxBehaviorOk ? 'PASS' : 'FAIL'));

  // 1) HUD（滑鼠移入才顯示）
  win.webContents.sendInputEvent({ type: 'mouseMove', x: W / 2, y: H / 2 });
  await sleep(900);
  await shot('01_hud');

  // 2) 設定面板（BA 選項版面：左側分頁＋右內容）
  await js(`document.getElementById('btnCtlSettings')?.click()`);
  await sleep(900);
  await shot('02_settings_main');
  const grid = await js(`getComputedStyle(document.getElementById('settingsPanel')).display`);
  console.log('[ui20] 設定面板 display=' + grid + (grid === 'flex' ? ' PASS' : ' FAIL'));
  // UI 2.5g（P05）：設定面板＝遊戲「選項」視窗（S07 006/024/025 實測：外框 2090×1085u＋陰影 23、左分頁欄 412u #c6e9ff、選中白底、分頁高 133u、內容 #eeeeed）
  const stg = await js(`(() => {
    const narrow = innerWidth / innerHeight <= 1.2 + 1e-6;
    const u = narrow ? Math.min(innerWidth * 0.94 / 2090, innerHeight / 1600) : Math.min(innerWidth / 2960, innerHeight / 1600);
    const q = (s) => document.querySelector(s);
    const r = (s) => { const el = q(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    const frame = r('#settingsPanel .sp-frame'), ti = r('#settingsPanel .sp-title'), xb = r('#setCloseX'), tb = r('#settingsPanel .sp-titleband');
    const tabs = r('#settingsPanel .set-tabs'), pane = r('#settingsPanel #setTabMain');
    const btn = q('#setTabBtnMain'), onBtn = q('#settingsPanel .set-tabs button.on'), offBtn = q('#setTabBtnAbout');
    const cs = (s, p) => { const el = q(s); return el ? getComputedStyle(el)[p] : ''; };
    const fs = (s) => { const el = q(s); return el ? parseFloat(getComputedStyle(el).fontSize) / u : 0; };
    return {
      open: document.getElementById('settingsPanel')?.classList.contains('open'),
      w: frame ? frame.w / u : 0, h: frame ? frame.h / u : 0,
      centeredX: frame ? Math.abs(frame.x + frame.w / 2 - innerWidth / 2) < 1.5 : false,
      centeredY: frame ? Math.abs(frame.y + frame.h / 2 - innerHeight / 2) < 1.5 : false,
      title: q('#settingsPanel .sp-title')?.textContent?.trim(), titleFs: fs('#settingsPanel .sp-title'),
      titleY: (ti && frame) ? (ti.y + ti.h / 2 - frame.y) / u : 0, bandH: tb ? tb.h / u : 0,
      xR: (xb && frame) ? (frame.x + frame.w - xb.x - xb.w / 2) / u : 0, xY: (xb && frame) ? (xb.y + xb.h / 2 - frame.y) / u : 0,
      tabsW: tabs ? tabs.w / u : 0, tabsH: tabs ? tabs.h / u : 0, tabsBg: cs('#settingsPanel .set-tabs', 'backgroundColor'),
      tabH: btn ? btn.getBoundingClientRect().height / u : 0, tabFs: fs('#settingsPanel .set-tabs button'),
      onBg: onBtn ? getComputedStyle(onBtn).backgroundColor : '', onColor: onBtn ? getComputedStyle(onBtn).color : '',
      offColor: offBtn ? getComputedStyle(offBtn).color : '',
      paneW: pane ? pane.w / u : 0, paneH: pane ? pane.h / u : 0, paneBg: cs('#settingsPanel #setTabMain', 'backgroundColor'),
      closeHidden: (() => { const b = q('#settingsPanel .panel-btns'); return !b || getComputedStyle(b).display === 'none'; })(),
      nTabs: document.querySelectorAll('#settingsPanel .set-tabs button').length,
      bg: !!q('#settingsPanel .sp-bg'), deco: !!q('#settingsPanel .sp-deco.top') && !!q('#settingsPanel .sp-deco.bottom'),
    };
  })()`);
  const nearS = (a, b, tol) => Math.abs(a - b) <= tol;
  const stgOk = stg.open && nearS(stg.w, 2090, 2) && nearS(stg.h, 1108, 2) && stg.centeredX && stg.centeredY
    && stg.title === '設定' && nearS(stg.titleFs, 70, 1) && nearS(stg.titleY, 63, 1) && nearS(stg.bandH, 130, 1)
    && nearS(stg.xR, 79.5, 2) && nearS(stg.xY, 61, 1)
    && nearS(stg.tabsW, 410, 2) && nearS(stg.tabsH, 881, 3) && stg.tabsBg === 'rgb(198, 233, 255)'
    && nearS(stg.tabH, 133, 2) && nearS(stg.tabFs, 46, 1)
    && stg.onBg === 'rgb(255, 255, 255)' && stg.onColor === 'rgb(44, 69, 99)' && stg.offColor === 'rgb(0, 94, 134)'
    && nearS(stg.paneW, 1577, 3) && nearS(stg.paneH, 881, 3) && stg.paneBg === 'rgb(238, 238, 237)'
    && stg.closeHidden && stg.nTabs >= 4 && stg.bg && stg.deco;
  console.log('[ui20] ui25g-settings=' + JSON.stringify(stg) + ' → ' + (stgOk ? 'PASS' : 'FAIL'));
  // 六分頁逐一可切、分頁文字不裁
  const stgTabs = await js(`(() => {
    const out = { panes: {}, clipped: [] };
    const btns = [...document.querySelectorAll('#settingsPanel .set-tabs button')];
    for (const b of btns) {
      b.click();
      const id = 'setTab' + b.id.replace(/^setTabBtn/, '');
      const p = document.getElementById(id);
      out.panes[id] = !!p && getComputedStyle(p).display !== 'none';
      if (b.scrollWidth > b.clientWidth + 1) out.clipped.push(b.id);
    }
    document.getElementById('setTabBtnMain')?.click();
    out.count = btns.length; out.allShown = Object.values(out.panes).every(Boolean) && Object.keys(out.panes).length === btns.length;
    return out;
  })()`);
  const stgTabsOk = stgTabs.allShown && stgTabs.clipped.length === 0;
  console.log('[ui20] ui25g-settings-tabs=' + JSON.stringify(stgTabs) + ' → ' + (stgTabsOk ? 'PASS' : 'FAIL'));
  for (const [btn, name] of [['setTabBtnSpace', '03_settings_space'], ['setTabBtnRank', '03_settings_rank'],
                             ['setTabBtnExp', '03_settings_exp'], ['setTabBtnAbout', '03_settings_about']]) {
    const has = await js(`!!document.getElementById('${btn}')`);
    if (!has) continue;
    await js(`document.getElementById('${btn}')?.click()`);
    await sleep(600);
    await shot(name);
  }
  // 回設定頁，測試新加的 #setCloseX 真的能關
  await js(`document.getElementById('setTabBtnMain')?.click()`);
  await sleep(300);
  await js(`document.getElementById('setCloseX')?.click()`);
  await sleep(500);
  const closed = await js(`getComputedStyle(document.getElementById('settingsPanel')).display`);
  console.log('[ui20] #setCloseX 關閉=' + (closed === 'none' ? 'PASS' : 'FAIL(' + closed + ')'));
  // UI 2.5h（P09）：排行榜獨立彈窗（遊戲「顯示設定」視窗 S02 021：外框 2760×1377u、標題帶 #f0f3f4 130u、✕ 37.8/60.9）
  await js(`document.getElementById('btnCtlRank')?.click()`);
  await sleep(700);
  await shot('03b_rank');
  const rank = await js(`(() => {
    const narrow = innerWidth / innerHeight <= 1.2 + 1e-6;
    const u = narrow ? Math.min(innerWidth * 0.94 / 2760, innerHeight / 1600) : Math.min(innerWidth / 2960, innerHeight / 1600);
    const q = (s) => document.querySelector(s);
    const r = (s) => { const el = q(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    const frame = r('#rankPanel .sp-frame'), ti = r('#rankPanel .sp-title'), xb = r('#rankCloseX'), tb = r('#rankPanel .sp-titleband');
    const body = r('#rankPanel .rank-body');
    const fs = (s) => { const el = q(s); return el ? parseFloat(getComputedStyle(el).fontSize) / u : 0; };
    return {
      open: document.getElementById('rankPanel')?.classList.contains('open'),
      settingsClosed: !document.getElementById('settingsPanel')?.classList.contains('open'),
      w: frame ? frame.w / u : 0, h: frame ? frame.h / u : 0,
      centeredX: frame ? Math.abs(frame.x + frame.w / 2 - innerWidth / 2) < 1.5 : false,
      centeredY: frame ? Math.abs(frame.y + frame.h / 2 - innerHeight / 2) < 1.5 : false,
      title: q('#rankPanel .sp-title')?.textContent?.trim(), titleFs: fs('#rankPanel .sp-title'),
      titleY: (ti && frame) ? (ti.y + ti.h / 2 - frame.y) / u : 0, bandH: tb ? tb.h / u : 0,
      xR: (xb && frame) ? (frame.x + frame.w - xb.x - xb.w / 2) / u : 0, xY: (xb && frame) ? (xb.y + xb.h / 2 - frame.y) / u : 0,
      bodyW: body ? body.w / u : 0, bodyH: body ? body.h / u : 0,
      tabInPanel: !!q('#rankPanel #setTabRank') && !q('#settingsPanel #setTabRank'),
      noRankTabBtn: !q('#setTabBtnRank'),
      rankSegs: !!q('#rankPanel #setRankSegs') && !!q('#rankPanel #setRankList') && !!q('#rankPanel #setRankRefresh'),
      closeBtn: !!q('#rankPanel #rankClose'), bg: !!q('#rankPanel .sp-bg'),
    };
  })()`);
  const nearR = (a, b, tol) => Math.abs(a - b) <= tol;
  const uNR = (W / H <= 1.2 + 1e-6) ? Math.min(W * 0.94 / 2760, H / 1600) : Math.min(W / 2960, H / 1600);
  const expRankTitleFs = Math.max(70, 18 / uNR);   // 窄視窗會頂到 18px 下限
  const rankOk = rank.open && rank.settingsClosed && nearR(rank.w, 2760, 2) && nearR(rank.h, 1400, 2) && rank.centeredX && rank.centeredY
    && rank.title === '人氣排行' && nearR(rank.titleFs, expRankTitleFs, 1) && nearR(rank.titleY, 62, 1) && nearR(rank.bandH, 130, 1)
    && nearR(rank.xR, 38, 2) && nearR(rank.xY, 61, 1)
    && nearR(rank.bodyW, 2688, 3) && rank.tabInPanel && rank.noRankTabBtn && rank.rankSegs && rank.closeBtn && rank.bg;
  console.log('[ui20] ui25h-rank=' + JSON.stringify(rank) + ' → ' + (rankOk ? 'PASS' : 'FAIL'));
  const rankIx = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const open = () => document.getElementById('rankPanel')?.classList.contains('open');
    const out = {};
    document.getElementById('rankCloseX')?.click(); await sleep(250); out.xClose = !open();
    document.getElementById('btnCtlRank')?.click(); await sleep(350); out.reopen = open();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(250); out.escClose = !open();
    document.getElementById('btnCtlRank')?.click(); await sleep(350);
    document.getElementById('rankClose')?.click(); await sleep(250); out.btnClose = !open();
    return out;
  })()`);
  const rankIxOk = rankIx.xClose && rankIx.reopen && rankIx.escClose && rankIx.btnClose;
  console.log('[ui20] ui25h-rank-ix=' + JSON.stringify(rankIx) + ' → ' + (rankIxOk ? 'PASS' : 'FAIL'));
  await sleep(200);

  // 3) 匯出面板（UI 2.5c：遊戲「選項」視窗文法＋顯示設定底部雙鈕；S07 006/024/025 實測）
  await js(`document.getElementById('btnCtlExport')?.click()`);
  await sleep(800);
  await shot('04_export');
  // 幾何（單位＝min(內寬/2960, 內高/1600)；窄視窗改 94% 寬 → min(內寬×0.94/2090, 內高/1600)）
  const exp = await js(`(() => {
    const narrow = innerWidth / innerHeight <= 1.2 + 1e-6;
    const u = narrow ? Math.min(innerWidth * 0.94 / 2090, innerHeight / 1600) : Math.min(innerWidth / 2960, innerHeight / 1600);
    const q = (s) => document.querySelector(s);
    const r = (s) => { const el = q(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    const frame = r('#exportPanel .sp-frame');
    const cards = [...document.querySelectorAll('#exportPanel .exp-card')].filter((el) => el.offsetParent !== null);
    const cr = cards.map((el) => { const b = el.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: b.height }; });
    const btns = [...document.querySelectorAll('#exportPanel #expBtns .sp-bigbtn')].map((el) => { const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; });
    const ti = r('#exportPanel .sp-title'), xb = r('#expX'), tb = r('#exportPanel .sp-titleband');
    const radio = r('#exportPanel #expClip button.on .exp-radio'), ck = r('#expVoice');
    const fs = (s) => { const el = q(s); return el ? parseFloat(getComputedStyle(el).fontSize) / u : 0; };
    return {
      open: document.getElementById('exportPanel')?.classList.contains('open'),
      w: frame ? frame.w / u : 0, h: frame ? frame.h / u : 0,
      centeredX: frame ? Math.abs(frame.x + frame.w / 2 - innerWidth / 2) < 1.5 : false,
      centeredY: frame ? Math.abs(frame.y + frame.h / 2 - innerHeight / 2) < 1.5 : false,
      title: q('#exportPanel .sp-title')?.textContent?.trim(), titleFs: fs('#exportPanel .sp-title'),
      titleY: (ti && frame) ? (ti.y + ti.h / 2 - frame.y) / u : 0,
      bandH: tb ? tb.h / u : 0,
      xR: (xb && frame) ? (frame.x + frame.w - xb.x - xb.w / 2) / u : 0, xY: (xb && frame) ? (xb.y + xb.h / 2 - frame.y) / u : 0,
      char: document.getElementById('expChar')?.textContent || '',
      cards: cards.length, cardH: cr.length ? cr[0].h / u : 0,
      gap: cr.length > 1 ? (cr[1].top - cr[0].bottom) / u : 0,
      headFs: fs('#exportPanel .exp-head'),
      btns: btns.length, btnW: btns.length ? btns[0].w / u : 0, btnH: btns.length ? btns[0].h / u : 0,
      btnGap: btns.length === 2 ? (btns[1].x - btns[0].x - btns[0].w) / u : 0,
      btnTop: (btns.length && frame) ? (btns[0].y - frame.y) / u : 0,
      cancelTxt: document.getElementById('expCancel')?.textContent?.trim(), startTxt: document.getElementById('expStart')?.textContent?.trim(),
      radioW: radio ? radio.w / u : 0, ckW: ck ? ck.w / u : 0, ckChecked: !!document.getElementById('expVoice')?.checked,
      ckDisabledIdle: !!document.getElementById('expVoice')?.disabled,   // UI 2.6（S06-F3）：Idle 不含語音 → 禁用且不預勾
      bg: !!q('#exportPanel .sp-bg'), deco: !!q('#exportPanel .sp-deco.top') && !!q('#exportPanel .sp-deco.bottom'),
      bgmInSettings: !!q('#settingsPanel #expBgm') && !q('#exportPanel #expBgm'),
      slider: !!q('#exportPanel .exp-slider input[type=range]'),
    };
  })()`);
  const nearE = (a, b, tol) => Math.abs(a - b) <= tol;
  const expOk = exp.open && nearE(exp.w, 2090, 2) && nearE(exp.h, 1470, 2) && exp.centeredX && exp.centeredY
    && exp.title === '匯出動畫' && nearE(exp.titleFs, 70, 1) && nearE(exp.titleY, 63, 1) && nearE(exp.bandH, 130, 1)
    && nearE(exp.xR, 79.5, 2) && nearE(exp.xY, 61, 1) && !!exp.char
    && exp.cards === 6 && nearE(exp.cardH, 156, 2) && nearE(exp.gap, 12, 2) && nearE(exp.headFs, 46, 1)
    && exp.btns === 2 && nearE(exp.btnW, 527, 2) && nearE(exp.btnH, 160, 2) && nearE(exp.btnGap, 55, 2) && nearE(exp.btnTop, 1255, 3)
    && exp.cancelTxt === '取消' && exp.startTxt === '開始匯出'
    && nearE(exp.radioW, 60, 2) && nearE(exp.ckW, 100, 3) && !exp.ckChecked && exp.ckDisabledIdle
    && exp.bg && exp.deco && exp.bgmInSettings && exp.slider;
  console.log('[ui20] ui25c-export=' + JSON.stringify(exp) + ' → ' + (expOk ? 'PASS' : 'FAIL'));
  // 互動：✕ 關、點遮罩關、Esc 關、取消關（都不啟動匯出）；Talk clip 卡只在 Talk 出現且內容可捲
  const expIx = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const open = () => document.getElementById('exportPanel')?.classList.contains('open');
    const exporting = () => window.ba_debug?.dbgExport?.().exporting === true;
    const clickOpen = () => { document.getElementById('btnCtlExport')?.click(); };
    const out = {};
    document.getElementById('expX')?.click(); await sleep(250); out.xClose = !open() && !exporting();
    clickOpen(); await sleep(350); out.reopen1 = open();
    document.getElementById('exportPanel').click(); await sleep(250); out.backdropClose = !open() && !exporting();
    clickOpen(); await sleep(350);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(250); out.escClose = !open() && !exporting();
    clickOpen(); await sleep(350);
    document.querySelector('#expClip button[data-k="talk"]')?.click(); await sleep(250);
    const row = document.getElementById('expTalkRow');
    out.talkShown = !!row && getComputedStyle(row).display !== 'none';
    const body = document.querySelector('#exportPanel .exp-body');
    out.scrollable = !!body && body.scrollHeight > body.clientHeight + 2;
    return out;
  })()`);
  await shot('04b_export_talk');   // Talk clip 卡出現（內容可捲）
  const expIx2 = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    const row = document.getElementById('expTalkRow');
    document.querySelector('#expClip button[data-k="idle"]')?.click(); await sleep(200);
    out.talkHidden = !!row && getComputedStyle(row).display === 'none';
    document.getElementById('expCancel')?.click(); await sleep(250);
    out.cancelClose = !document.getElementById('exportPanel')?.classList.contains('open') && window.ba_debug?.dbgExport?.().exporting !== true;
    return out;
  })()`);
  Object.assign(expIx, expIx2);
  const expIxOk = expIx.xClose && expIx.reopen1 && expIx.backdropClose && expIx.escClose && expIx.talkShown && expIx.scrollable && expIx.talkHidden && expIx.cancelClose;
  console.log('[ui20] ui25c-export-ix=' + JSON.stringify(expIx) + ' → ' + (expIxOk ? 'PASS' : 'FAIL'));
  await sleep(200);

  // 4) 選擇值日生彈窗（UI 2.5：學遊戲 UICharacterSelectPopup；原學生側欄）
  await js(`(() => { try { localStorage.removeItem('ba_duty'); localStorage.setItem('ba_dutyRandom', '0'); localStorage.removeItem('ba_sbDir'); } catch {} })()`);
  await js(`document.getElementById('btnStudents')?.click()`);
  await sleep(800);
  await shot('05_sidebar');
  // UI 2.5 斷言（2026-12-19）：外框與分帶照遊戲實玩量測（GAME_UI_SPEC.md §3–§4，1920×1040 ＝ 2960×1665 NGUI 單位）。
  // 單位 u＝min(內寬/2960, 內高/1600)，幾何一律換成單位比對，任何視窗大小都成立。
  const pk = await js(`(() => {
    // 主彈窗的單位：一般視窗＝min(內寬/2960, 內高/1600)；窄視窗（長寬比 ≤ 6:5）改吃滿 94% 寬 → min(內寬×0.94/1653, 內高/1600)
    // （＝CSS 的 min(0.0569vw, 0.0625vh)；2026-12-19 更正：CSS 曾誤寫 0.00057vw，面板只剩 6.8px，這裡要能抓到）
    const u = innerWidth / innerHeight <= 1.2 + 1e-6
      ? Math.min(innerWidth * 0.94 / 1653, innerHeight / 1600)
      : Math.min(innerWidth / 2960, innerHeight / 1600);
    const q = (s) => !!document.querySelector(s);
    const rect = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    const cs = (s, p) => { const el = document.querySelector(s); return el ? getComputedStyle(el)[p] : null; };
    const f = rect('#sidePanel .sp-frame'), g = rect('#sidePanel .sp-gridwrap'), t = rect('#sidePanel .sp-titleband');
    const tb = rect('#sidePanel .sp-toolbar'), ft = rect('#sidePanel .sp-footer');
    const ok = rect('#sidePanel #spOk'), ca = rect('#sidePanel #spCancel'), ti = rect('#sidePanel #spTitle');
    const hp = rect('#sidePanel #spHelp'), sb = rect('#sidePanel #sbSort'), rn = rect('#sidePanel #spRandom');
    const od = rect('#sidePanel #spOrder'), se = rect('#sidePanel #spSearchBtn');
    const U = (px) => px / u;                        // px → 單位
    const bodyH = f ? f.h - 23 * u : 0;              // 外框含底部 23 單位陰影帶；本體 1335（866px）
    const xb = rect('#sidePanel #sbClose'), tw = rect('#sidePanel .sp-titlewrap'), to = rect('#sidePanel .sp-tools'), cnt = rect('#sidePanel #spCountWrap');
    const near = (a, b, tol) => Math.abs(a - b) <= tol;
    // 斜切盒（skewX）的外框矩形會變寬 h·tan(θ)：先扣回去，得到的才是遊戲量到的盒寬
    const T10 = Math.tan(12 * Math.PI / 180), T9 = Math.tan(12 * Math.PI / 180);   // 斜切角實測 12°（上下緣位移 12px／57px）
    const skewW = (r, t) => r ? U(r.w) - U(r.h) * t : 0;
    const maskA = (() => { const m = /rgba?\\(([^)]+)\\)/.exec(getComputedStyle(document.getElementById('sidePanel'), '::before').backgroundColor || ''); return m ? parseFloat(m[1].split(',')[3]) : NaN; })();
    const cards = [...document.querySelectorAll('#sbList .sp-card')];
    const nums = () => cards.filter((c) => c.classList.contains('sel')).map((c) => c.querySelector('.sp-num')?.textContent).join(',');
    return {
      open: document.getElementById('sidePanel').classList.contains('open'),
      display: cs('#sidePanel', 'display'),
      // 幾何（單位）：外框 1653×1358（本體 1335＋陰影 23）、標題帶 133、工具列 129、灰區寬 1613／高 770、底部區 303
      frameW: f ? U(f.w) : 0, frameBodyH: bodyH / u, titleBandH: t ? U(t.h) : 0, toolH: tb ? U(tb.h) : 0,
      gridW: g ? U(g.w) : 0, gridH: g ? U(g.h) : 0, gridTop: (g && f) ? U(g.y - f.y) : 0, footerH: ft ? U(ft.h) : 0,
      centeredX: f ? near(f.x + f.w / 2, innerWidth / 2, 1.5) : false,
      // 位置（單位，相對外框左上）＝遊戲實測換算：✕ 中心 (1447,122)、? 鈕中心 (1084,125)、「選擇中」左緣 455／中心 y 207.5、
      // 工具列盒頂 176、右緣到排序盒約 18px；外框在 1920×1040 應落在 (424,80)～(1496,946)
      frameX: f ? f.x : 0, frameY: f ? f.y : 0, frameBottom: f ? f.y + f.h - 23 * u : 0,
      xR: (xb && f) ? U(f.x + f.w - xb.x - xb.w / 2) : 0, xY: (xb && f) ? U(xb.y + xb.h / 2 - f.y) : 0,
      titleY: (tw && f) ? U(tw.y + tw.h / 2 - f.y) : 0, helpX: (hp && f) ? U(hp.x + hp.w / 2 - f.x) : 0,
      cntL: (cnt && f) ? U(cnt.x - f.x) : 0, cntY: (cnt && f) ? U(cnt.y + cnt.h / 2 - f.y) : 0,
      toolTop: (to && f) ? U(to.y - f.y) : 0, toolR: (to && f) ? U(f.x + f.w - to.x - to.w) : 0,
      randL: (rn && f) ? U(rn.x - f.x) : 0, dropL: (sb && f) ? U(sb.x - f.x) : 0,
      footTop: (ft && f) ? U(ft.y - f.y) : 0,
      // 零件（單位）：按鈕本體 512×160、間距 74、上緣距外框頂 1090；標題字級 74；「?」80×77；下拉盒 415×90、全部隨機 290、排序方向 172、搜尋 100
      // （大按鈕的底圖畫在 ::before、按鈕本身不變形 → 外框矩形就是盒寬；工具列的斜切盒才要扣 h·tan(θ)）
      okW: ok ? U(ok.w) : 0, okH: ok ? U(ok.h) : 0,
      btnGap: (ok && ca) ? U(ok.x - (ca.x + ca.w)) : 0, btnTop: (ok && f) ? U(ok.y - f.y) : 0,
      titleFs: ti ? U(parseFloat(cs('#sidePanel #spTitle', 'fontSize'))) : 0,
      helpW: hp ? U(hp.w) : 0, helpH: hp ? U(hp.h) : 0, sortW: skewW(sb, T9), sortH: sb ? U(sb.h) : 0,
      randW: skewW(rn, T9), orderW: skewW(od, T9), searchW: skewW(se, T9),
      maskA,
      colors: {
        band: cs('#sidePanel .sp-titleband', 'backgroundColor'), tool: cs('#sidePanel .sp-toolbar', 'backgroundColor'),
        grid: cs('#sidePanel .sp-gridwrap', 'backgroundColor'), plate: cs('#sidePanel .sp-card .sp-plate', 'backgroundColor'),
      },
      title: document.getElementById('spTitle')?.textContent, count: document.getElementById('spCountWrap')?.textContent,
      hash0: location.hash,
      sw: document.getElementById('spSw')?.textContent, okDisabled: document.getElementById('spOk')?.disabled,
      cards: cards.length, sel: document.querySelectorAll('#sbList .sp-card.sel').length,
      sidePanelOld: q('#sidePanel .sb-item'),
    };
  })()`);
  const nearU = (a, b, tol) => Math.abs(a - b) <= tol;
  // 位置真值（單位）：✕ 中心距右 76.6／距頂 65（實測 (1428..1466,103..141)）；? 鈕中心距左 1017.5；「選擇中」左 47.8／中心 y 196.8；
  // 工具列盒頂 148。2026-12-19 校正：外框本體原本誤用含陰影的 1356，比遊戲高 21 單位、整個上移 7px。
  const placeOk = nearU(pk.xR, 76.6, 2.5) && nearU(pk.xY, 66, 4) && nearU(pk.titleY, 68, 1.5) && nearU(pk.helpX, 1017.5, 4)
    && nearU(pk.cntL, 47.8, 3) && nearU(pk.cntY, 196.8, 4) && nearU(pk.toolTop, 148, 2) && nearU(pk.footTop, 1032, 2)
    // 四盒中線（實測 x）：全部隨機 801–989、下拉 1084–1353、排序右緣 1473 ⇒ 外框矩形左緣（含斜切外擴）572／1009、右距 35
    && nearU(pk.randL, 572, 3) && nearU(pk.dropL, 1009, 3) && nearU(pk.toolR, 35, 2)
    && (W !== 1920 || H !== 1040 || (nearU(pk.frameX, 424, 2) && nearU(pk.frameY, 80, 1.5) && nearU(pk.frameBottom, 946, 2)));
  const geo = pk.display === 'flex' && pk.open && nearU(pk.frameW, 1653, 2) && nearU(pk.frameBodyH, 1335, 2)
    && nearU(pk.titleBandH, 133, 1) && nearU(pk.toolH, 129, 1) && nearU(pk.gridW, 1613, 2) && nearU(pk.gridH, 770, 2)
    && nearU(pk.gridTop, 262, 2) && nearU(pk.footerH, 303, 2) && pk.centeredX && placeOk
    && nearU(pk.okW, 512, 2) && nearU(pk.okH, 160, 2) && nearU(pk.btnGap, 74, 2) && nearU(pk.btnTop, 1090, 3)
    && nearU(pk.titleFs, 74, 1) && nearU(pk.helpW, 80, 1) && nearU(pk.helpH, 77, 1)
    && nearU(pk.sortW, 415, 2) && nearU(pk.sortH, 90, 1) && nearU(pk.randW, 290, 2) && nearU(pk.orderW, 172, 2) && nearU(pk.searchW, 100, 2);
  console.log('[ui20] ui25-picker-geom=' + JSON.stringify(pk) + ' → ' + (geo ? 'PASS' : 'FAIL'));
  // 互動：點卡＝勾選（號碼 1,2,3 → 取消第 1 張後重編 1,2）→ 隨機（「隨機選擇中」ON、選取框全消失）→
  //       搜尋列（展開、預設字「請輸入學生名稱」、輸入後卡片變少）→ 顯示設定（點下拉開、✕ 關）→ 排序方向 → ? 說明（4 頁、翻頁、Esc 先關說明）
  //       → ✕ 取消（草稿丟棄：重開回到 0/10）→ 確認（寫回 ba_duty、彈窗關閉、左右緣箭頭出現）
  const click = (sel) => js(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return false; el.click(); return true; })()`);
  const st = () => js(`(() => ({ open: document.getElementById('sidePanel').classList.contains('open'),
    count: document.getElementById('spCountWrap')?.textContent, sw: document.getElementById('spSw')?.textContent,
    okDisabled: document.getElementById('spOk')?.disabled, sel: document.querySelectorAll('#sbList .sp-card.sel').length,
    nums: [...document.querySelectorAll('#sbList .sp-card.sel')].map((c) => c.querySelector('.sp-num')?.textContent).join(','),
    cards: document.querySelectorAll('#sbList .sp-card').length, hash: location.hash,
    searchShown: getComputedStyle(document.getElementById('spSearchRow')).display !== 'none',
    ph: document.getElementById('sbSearch')?.placeholder, desc: document.getElementById('spOrder')?.classList.contains('desc'),
    help: document.getElementById('spHelpPop')?.classList.contains('open'), dots: document.querySelectorAll('#spHelpDots i').length,
    dotOn: [...document.querySelectorAll('#spHelpDots i')].findIndex((d) => d.classList.contains('on')),
    filter: document.getElementById('spFilterPop')?.classList.contains('open'), sortLbl: document.getElementById('spSortLabel')?.textContent,
    nextDisabled: document.getElementById('spHelpNext')?.disabled,
    arrows: !document.getElementById('lobbyArrows')?.hidden,
    // 已選卡的選取框有沒有真的畫出來（全部隨機時遊戲把框全部收掉、號碼保留）
    frame: (() => { const c = document.querySelector('#sbList .sp-card.sel'); return c ? getComputedStyle(c, '::before').content !== 'none' : null; })(),
    duty: localStorage.getItem('ba_duty'), firstKey: document.querySelector('#sbList .sp-card')?.dataset.key }))()`);
  const step = {};
  await click('#sbList .sp-card:nth-of-type(1)'); await sleep(250); step.s1 = await st();
  await click('#sbList .sp-card:nth-of-type(2)'); await sleep(250); step.s2 = await st();
  await click('#sbList .sp-card:nth-of-type(3)'); await sleep(250); step.s3 = await st();
  await click('#sbList .sp-card:nth-of-type(1)'); await sleep(250); step.s4 = await st();     // 取消第 1 張 → 重編 1,2
  await shot('05b_picker_selected');
  await click('#sidePanel #spRandom'); await sleep(250); step.rand = await st();
  await shot('05c_picker_random');
  await click('#sidePanel #spRandom'); await sleep(250); step.randOff = await st();
  await click('#sidePanel #spSearchBtn'); await sleep(350); step.searchOn = await st();
  await js(`(() => { const el = document.getElementById('sbSearch'); el.value = 'zzzzqq'; el.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await sleep(450); step.searchFiltered = await st();
  await shot('05d_picker_search');
  await click('#sidePanel #spSearchBtn'); await sleep(350); step.searchOff = await st();
  await click('#sidePanel #sbSort'); await sleep(450); step.filterOn = await st();
  await shot('05e_picker_filter');
  await click('#spFilterPop #spTabSort'); await sleep(200); await shot('05f_picker_filter_sort');
  await click('#spFilterClose'); await sleep(300); step.filterOff = await st();
  await click('#sidePanel #spOrder'); await sleep(250); step.order = await st();
  await click('#sidePanel #spHelp'); await sleep(450); step.helpOn = await st();
  await shot('05g_picker_help');
  await click('#spHelpNext'); await sleep(350); step.help2 = await st();
  await js(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`); await sleep(250); step.escHelp = await st();
  await click('#sbClose'); await sleep(300); step.cancelled = await st();
  await click('#btnStudents'); await sleep(700); step.reopen = await st();
  await shot('05h_picker_reopen');
  const numSeqOk = step.s1?.nums === '1' && step.s2?.nums === '1,2' && step.s3?.nums === '1,2,3' && step.s4?.nums === '1,2'
    && step.s1?.count?.includes('1/10') && step.s3?.count?.includes('3/10') && step.s4?.count?.includes('2/10')
    && step.s1?.okDisabled === false && step.s1?.open && step.s1?.hash === pk.hash0 && step.s3?.frame === true;
  const interactOk = numSeqOk
    && step.rand?.count === '隨機選擇中' && step.rand?.sw === 'ON' && step.rand?.frame === false && step.rand?.nums === '1,2'
    && step.randOff?.count?.includes('2/10') && step.randOff?.sel === 2 && step.randOff?.frame === true
    && step.searchOn?.searchShown === true && step.searchOn?.ph === '請輸入學生名稱'
    && step.searchFiltered?.cards === 0 && step.searchOff?.searchShown === false && step.searchOff?.cards === pk.cards
    && step.filterOn?.filter === true && step.filterOff?.filter === false && step.filterOff?.open === true
    && step.order?.desc === !step.filterOff?.desc      // 排序方向：點一下就反向（起始值是上次留下的，不假設方向）
    && step.helpOn?.help === true && step.helpOn?.dots === 4 && step.helpOn?.dotOn === 0 && step.help2?.dotOn === 1
    && step.escHelp?.help === false && step.escHelp?.open === true
    && step.cancelled?.open === false && step.reopen?.count?.includes('0/10') && step.reopen?.sel === 0 && step.reopen?.okDisabled === true;
  const brief = (s, ks) => s ? Object.fromEntries(ks.map((k) => [k, s[k]])) : s;
  console.log('[ui20] ui25-picker-interact=' + JSON.stringify({ s1: brief(step.s1, ['count', 'nums', 'okDisabled', 'open']),
    s3: brief(step.s3, ['count', 'nums']), s4: brief(step.s4, ['count', 'nums']), rand: brief(step.rand, ['count', 'sw', 'frame', 'nums']),
    randOff: brief(step.randOff, ['count', 'sel', 'frame']), searchOn: brief(step.searchOn, ['searchShown', 'ph']),
    searchFiltered: brief(step.searchFiltered, ['cards']), searchOff: brief(step.searchOff, ['searchShown', 'cards']),
    filterOn: brief(step.filterOn, ['filter', 'open']), filterOff: brief(step.filterOff, ['filter', 'open']),
    order: brief(step.order, ['desc']), helpOn: brief(step.helpOn, ['help', 'dots', 'dotOn']), help2: brief(step.help2, ['dotOn', 'nextDisabled']),
    escHelp: brief(step.escHelp, ['help', 'open']), cancelled: brief(step.cancelled, ['open']), reopen: brief(step.reopen, ['count', 'sel', 'okDisabled']) })
    + ' → ' + (interactOk ? 'PASS' : 'FAIL'));
  // 確認：第一位選「目前大廳」（不觸發切換／下載）、第二位選別人 → ba_duty 寫回、彈窗關閉、箭頭出現、仍停在原大廳。
  // 每次點擊後都重新查元素（第一次點擊會更新卡片狀態）。
  const confirm = await js(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const hash0 = location.hash;
    const cur = (location.hash.match(/lobby=([^&]+)/) || [])[1];
    const all = () => [...document.querySelectorAll('#sbList .sp-card')];
    const curCard = all().find((c) => c.dataset.key === cur) || all()[0];
    const firstKey = curCard.dataset.key;
    curCard.click(); await wait(200);
    const other = all().find((c) => c.dataset.key !== firstKey);
    other.click(); await wait(200);
    document.getElementById('spOk').click();
    await wait(500);
    return { hash0, hash1: location.hash, open: document.getElementById('sidePanel').classList.contains('open'),
      duty: JSON.parse(localStorage.getItem('ba_duty') || '[]'), arrows: !document.getElementById('lobbyArrows').hidden,
      keys: [curCard.dataset.key, other.dataset.key], studentsIcon: document.getElementById('btnStudents').classList.contains('is-open') };
  })()`);
  const confirmOk = confirm.open === false && confirm.hash1 === confirm.hash0 && confirm.arrows === true
    && JSON.stringify(confirm.duty) === JSON.stringify(confirm.keys) && confirm.studentsIcon === false;
  console.log('[ui20] ui25-picker-confirm=' + JSON.stringify(confirm) + ' → ' + (confirmOk ? 'PASS' : 'FAIL'));
  await shot('05i_picker_confirmed');
  const pickerOk = geo && interactOk && confirmOk;

  // 5) 角色介紹面板（UI 2.5d：遊戲「學生介紹」彈窗文法；S05 053/055 實測）
  await js(`document.getElementById('btnInfo')?.click()`);
  await sleep(700);
  await shot('06_info');
  const info = await js(`(() => {
    const narrow = innerWidth / innerHeight <= 1.2 + 1e-6;
    const u = narrow ? Math.min(innerWidth * 0.94 / 2078, innerHeight / 1600) : Math.min(innerWidth / 2960, innerHeight / 1600);
    const q = (s) => document.querySelector(s);
    const r = (s) => { const el = q(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    const frame = r('#infoPanel .sp-frame');
    const ti = r('#infoPanel .sp-title'), xb = r('#infoClose'), tb = r('#infoPanel .sp-titleband');
    const icon = r('#infoIcon'), right = r('#infoPanel .info-right');
    const rows = [...document.querySelectorAll('#infoPanel .info-meta .row')];
    const bands = [...document.querySelectorAll('#infoPanel .info-band')];
    const lines = [...document.querySelectorAll('#infoPanel #infoLines .line')];
    const play = q('#infoPanel #infoLines .line .play');
    const fs = (s) => { const el = q(s); return el ? parseFloat(getComputedStyle(el).fontSize) / u : 0; };
    const cs = (s, p) => { const el = q(s); return el ? getComputedStyle(el)[p] : ''; };
    const body = q('#infoBody');
    return {
      open: document.getElementById('infoPanel')?.classList.contains('open'),
      w: frame ? frame.w / u : 0, h: frame ? frame.h / u : 0,
      centeredX: frame ? Math.abs(frame.x + frame.w / 2 - innerWidth / 2) < 1.5 : false,
      centeredY: frame ? Math.abs(frame.y + frame.h / 2 - innerHeight / 2) < 1.5 : false,
      title: q('#infoPanel .sp-title')?.textContent?.trim(), titleFs: fs('#infoPanel .sp-title'),
      titleY: (ti && frame) ? (ti.y + ti.h / 2 - frame.y) / u : 0, bandH: tb ? tb.h / u : 0,
      xR: (xb && frame) ? (frame.x + frame.w - xb.x - xb.w / 2) / u : 0, xY: (xb && frame) ? (xb.y + xb.h / 2 - frame.y) / u : 0,
      iconW: icon ? icon.w / u : 0, iconH: icon ? icon.h / u : 0,
      nameFs: fs('#infoName'), name: document.getElementById('infoName')?.textContent || '',
      bandN: bands.length, bandH2: bands.length ? bands[0].getBoundingClientRect().height / u : 0, bandBg: cs('#infoPanel .info-band', 'backgroundColor'),
      rightW: right ? right.w / u : 0, rightBg: cs('#infoPanel .info-right', 'backgroundColor'),
      metaN: rows.length, rowH: rows.length ? rows[0].getBoundingClientRect().height / u : 0,
      lineN: lines.length, lineH: lines.length ? lines[0].getBoundingClientRect().height / u : 0,
      lineBar: lines.length ? getComputedStyle(lines[0], '::before').width : '', playW: play ? play.getBoundingClientRect().width / u : 0,
      scrollable: !!body && body.scrollHeight > body.clientHeight + 2,
      hudRight: document.getElementById('hudBottom') ? getComputedStyle(document.getElementById('hudBottom')).right : '',
      bg: !!q('#infoPanel .sp-bg'), deco: !!q('#infoPanel .sp-deco.top') && !!q('#infoPanel .sp-deco.bottom'),
    };
  })()`);
  const nearI = (a, b, tol) => Math.abs(a - b) <= tol;
  const infoOk = info.open && nearI(info.w, 2078, 2) && nearI(info.h, 1450, 2) && info.centeredX && info.centeredY
    && info.title === '學生介紹' && nearI(info.titleFs, 70, 1) && nearI(info.titleY, 63, 1) && nearI(info.bandH, 130, 1)
    && nearI(info.xR, 39.5, 2) && nearI(info.xY, 64.8, 1)
    && nearI(info.iconW, 262, 2) && nearI(info.iconH, 293, 2) && nearI(info.nameFs, 86, 1) && !!info.name
    && info.bandN === 2 && nearI(info.bandH2, 71, 1) && info.bandBg === 'rgb(45, 76, 114)'
    && nearI(info.rightW, 795, 2) && info.rightBg === 'rgb(248, 252, 255)'
    && info.metaN >= 4 && nearI(info.rowH, 91, 1)
    && info.lineN >= 1 && info.lineH >= 100 - 1 && nearI(info.playW, 90, 2) && info.scrollable
    && info.hudRight === '0px' && info.bg && info.deco;
  console.log('[ui20] ui25d-info=' + JSON.stringify(info) + ' → ' + (infoOk ? 'PASS' : 'FAIL'));
  // 迴歸（2026-12-20 使用者回報：「旁邊的字換行排版炸掉了」）：meta 長值換行時列要變高、不可壓到下一列；單行列維持 91u
  const infoWrap = await js(`(() => {
    const rows = [...document.querySelectorAll('#infoPanel .info-meta .row')];
    if (rows.length < 3) return { ok: false, why: 'rows<3' };
    const r1 = rows[1], r2 = rows[2];
    const tn = r1.lastChild;
    if (!tn || tn.nodeType !== 3) return { ok: false, why: 'no text node' };
    const old = tn.nodeValue;
    const h0 = r1.getBoundingClientRect().height;
    tn.nodeValue = '收集佩洛洛商品、購物、與人談心，還有更多更多的內容會換行';
    const b1 = r1.getBoundingClientRect();
    const b2 = r2.getBoundingClientRect();
    const h1 = b1.height, gap = b2.top - b1.bottom;
    const over = b1.bottom - b2.bottom;   // >0 表示第一列壓到第二列
    tn.nodeValue = old;
    const hBack = r1.getBoundingClientRect().height;
    return { h0, h1, gap, over, hBack };
  })()`);
  const infoWrapOk = infoWrap.h1 > infoWrap.h0 + 20 && infoWrap.gap >= -0.5 && Math.abs(infoWrap.hBack - infoWrap.h0) < 0.5;
  console.log('[ui20] ui25d-info-wrap=' + JSON.stringify(infoWrap) + ' → ' + (infoWrapOk ? 'PASS' : 'FAIL'));
  // 互動：✕ 關、再開、點遮罩關、Esc 關（Esc 行為沿用原 toggleInfoPanel）
  const infoIx = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const open = () => document.getElementById('infoPanel')?.classList.contains('open');
    const out = {};
    document.getElementById('infoClose')?.click(); await sleep(250); out.xClose = !open();
    document.getElementById('btnInfo')?.click(); await sleep(350); out.reopen = open();
    document.getElementById('infoPanel').click(); await sleep(250); out.backdropClose = !open();
    document.getElementById('btnInfo')?.click(); await sleep(350);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(250); out.escClose = !open();
    return out;
  })()`);
  const infoIxOk = infoIx.xClose && infoIx.reopen && infoIx.backdropClose && infoIx.escClose;
  console.log('[ui20] ui25d-info-ix=' + JSON.stringify(infoIx) + ' → ' + (infoIxOk ? 'PASS' : 'FAIL'));
  await sleep(200);

  // 6) 確認對話框（設定→管理空間→刪全部大廳包：只開框、按取消，不刪）
  await js(`document.getElementById('btnCtlSettings')?.click()`);
  await sleep(500);
  await js(`document.getElementById('setTabBtnSpace')?.click()`);
  await sleep(1500);
  await js(`document.getElementById('setSpaceDelLobbies')?.click()`);
  await sleep(600);
  const confirmShown = await js(`document.getElementById('appConfirm')?.classList.contains('show')`);
  console.log('[ui20] 確認框=' + (confirmShown ? 'PASS' : 'FAIL'));
  // UI 2.5b：確認框＝遊戲「通知」框 (540,184,838,666)＝1292×1027；✕；按鈕 527×160（外框 364 扣斜切外擴）、間距 55、上緣距外框頂 774；標題「通知」
  const dlg = await js(`(() => {
    const u = Math.min(innerWidth / 2960, innerHeight / 1600);
    const r = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    const box = r('#appConfirmBox'), yes = r('#appConfirmYes'), no = r('#appConfirmNo');
    const ti = r('#appConfirmTitle'), xb = r('#appConfirmX'), msg = r('#appConfirmMsg'), band = r('#appConfirmBox .sp-titleband');
    const fs = (s) => { const el = document.querySelector(s); return el ? parseFloat(getComputedStyle(el).fontSize) / u : 0; };
    return { w: box ? box.w / u : 0, h: box ? (box.h - 23 * u) / u : 0, yesW: yes ? yes.w / u : 0, yesH: yes ? yes.h / u : 0,
      gap: (yes && no) ? (yes.x - no.x - no.w) / u : 0, top: (yes && box) ? (yes.y - box.y) / u : 0,
      x: !!document.getElementById('appConfirmX'), title: document.getElementById('appConfirmTitle')?.textContent,
      msg: document.getElementById('appConfirmMsg')?.textContent, ok: document.getElementById('appConfirmYes')?.textContent,
      centered: box ? Math.abs(box.x + box.w / 2 - innerWidth / 2) < 1.5 : false,
      // 位置（單位，相對外框左上）＝遊戲實測換算：標題盒中心 64（墨心 65.5）、✕ 中心距右 77／距頂 68、本文中心 460、標題帶 133、字級 62／70
      titleY: (ti && box) ? (ti.y + ti.h / 2 - box.y) / u : 0, titleFs: fs('#appConfirmTitle'),
      xR: (xb && box) ? (box.x + box.w - xb.x - xb.w / 2) / u : 0, xY: (xb && box) ? (xb.y + xb.h / 2 - box.y) / u : 0,
      msgY: (msg && box) ? (msg.y + msg.h / 2 - box.y) / u : 0, msgFs: fs('#appConfirmMsg'), bandH: band ? band.h / u : 0,
      boxY: box ? box.y : 0, boxBottom: box ? box.y + box.h - 23 * u : 0 };
  })()`);
  // 外框在畫面垂直置中（遊戲實測 (540,184)～(1378,850)：比「含陰影置中」低 3.5px，Canvas 可視位移無法單憑一張圖定案，照置中做）
  const uN = Math.min(W / 2960, H / 1600);
  // 字級有可讀下限（max(18px, 70 單位)／max(14px, 62 單位)）：窄視窗會顶到下限，期望值要跟著取 max
  const dlgPlace = nearU(dlg.titleY, 64, 1) && nearU(dlg.titleFs, Math.max(70, 18 / uN), 1) && nearU(dlg.xR, 77, 2) && nearU(dlg.xY, 68, 1)
    && nearU(dlg.msgY, 460, 2) && nearU(dlg.msgFs, Math.max(62, 14 / uN), 1) && nearU(dlg.bandH, 133, 1)
    && nearU((dlg.boxY - (H - 1050 * uN) / 2) / uN, 0, 1);
  const dlgOk = nearU(dlg.w, 1292, 2) && nearU(dlg.h, 1027, 2) && nearU(dlg.yesW, 527, 2) && nearU(dlg.yesH, 160, 2)
    && nearU(dlg.gap, 55, 2) && nearU(dlg.top, 774, 3) && dlg.x && dlg.title === '通知' && dlg.centered && !!dlg.msg && dlgPlace;
  console.log('[ui20] ui25b-dialog=' + JSON.stringify(dlg) + ' → ' + (dlgOk ? 'PASS' : 'FAIL'));
  await shot('07_confirm');
  await js(`document.getElementById('appConfirmNo')?.click()`);
  await sleep(300);
  // 與遊戲「通知」框原型同文對照（S07：是否結束？→ 取消／確認藍鈕）。焦點環不入鏡：遊戲用滑鼠開框沒有這種狀態
  // app.js 是 module，拿不到 showConfirm；每次開框都會重設文字，這裡直接填 DOM 只為截圖
  const notifyShown = await js(`(() => { const q = (id) => document.getElementById(id); if (!q('appConfirm')) return false;
    q('appConfirmTitle').textContent = '通知'; q('appConfirmMsg').textContent = '是否結束？';
    q('appConfirmYes').textContent = '確認'; q('appConfirmYes').classList.remove('danger'); q('appConfirmNo').textContent = '取消';
    q('appConfirm').classList.add('show'); return true; })()`);
  await sleep(400); await shot('07b_notify');
  await js(`document.getElementById('appConfirmNo')?.click()`);
  await sleep(300);
  // 跳過開場確認框（同一型；只開給截圖看，不按確認）
  await js(`document.getElementById('skipConfirm')?.classList.add('show')`);
  await sleep(400); await shot('07c_skip');
  await js(`document.getElementById('skipConfirm')?.classList.remove('show')`);
  await sleep(200);
  console.log('[ui20] 通知框同文截圖=' + (notifyShown ? 'PASS' : 'FAIL(缺 #appConfirm)'));
  await js(`document.getElementById('setCloseX')?.click()`);
  await sleep(300);

  // UI 2.1 精緻化斷言（2026-12-18）：全部圖示 inline SVG、字級已放大（使用者回饋）
  const polish = await js(`(() => {
    const cs = (sel, prop) => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : ''; };
    const hasSvg = (sel) => !!document.querySelector(sel + ' svg');
    // UI 2.12（2026-12-23）：左欄兩顆改用遊戲原版 sprite（不再 inline SVG）
    const sideImg = (sel) => { const el = document.querySelector(sel); if (!el) return ''; const c = getComputedStyle(el); return (c.backgroundImage || '') + ' ' + (c.webkitMaskImage || c.maskImage || ''); };
    const sideSprites = sideImg('#btnStudents .side-student').includes('icon_student') && sideImg('#btnCtlRank .side-rank').includes('icon_rank');
    // 其餘 UI 2.13 改回遊戲原版 sprite 的圖示：mask／background URL 必須指向對應 icon_*.png
    const iconImg = (sel) => { const el = document.querySelector(sel); if (!el) return ''; const c = getComputedStyle(el); return (c.backgroundImage || '') + ' ' + (c.webkitMaskImage || c.maskImage || ''); };
    const gameIcons = [
      ['#btnCtlBgm .cap-sound-on', 'icon_full'], ['#btnCtlSettings .cap-gear', 'icon_option'],
      ['#icoInfo', 'icon_info'], ['#icoSkip', 'icon_skip'], ['#btnCtlExport .task-ico', 'icon_video'],
      ['#infoClose .sp-xico', 'icon_close'], ['#btnHudHide .hud-hide-ico', 'icon_hide'], ['#hudRestore .hud-restore-ico', 'icon_restore'],
      ['#lobbyPrev .la-ico', 'icon_chevron'], ['#spHelpNext .sp-nav-ico', 'icon_chevron'],
      ['#spSearchBtn .sp-ico-search', 'icon_search'], ['#sbSort .sp-funnel-ico', 'icon_filter'],
      ['#spOrder .sp-ico-order', 'icon_order'], ['#spReset .sp-reset-ico', 'icon_change'],
      ['#spFJpOnly + .sp-ckbox .sp-ckcheck', 'icon_check'],
    ];
    const gameIconsOk = gameIcons.every(([sel, tok]) => iconImg(sel).includes(tok));
    // 剩下只有無遊戲原版對應者維持 inline SVG（btnCtlFull 全螢幕、recStop 錄影停止）
    const svgIds = ['#btnCtlFull .ico', '#recStop'];
    const svgLeft = document.querySelectorAll('svg').length;
    const noGlyph = ['infoClose','sbClose','setCloseX','recStop'].every((id) => {
      const el = document.getElementById(id); return el && el.textContent.trim() === '';
    });
    return {
      svgs: svgIds.every(hasSvg), sideSprites, gameIconsOk, svgLeft, noGlyph,
      navFont: parseFloat(cs('#navBar .side-btn .tt', 'fontSize')) || 0,
      titleHidden: cs('#titleBlock', 'display') === 'none',
      titleCap: parseFloat(cs('#titleCap', 'fontSize')) || 0,
      // UI 2.5 起卡名字級照遊戲（36 單位，5 字以上逐級縮）：取前 40 張的最大字級當「一般名字」的字級
      sbItem: Math.max(0, ...[...document.querySelectorAll('#sbList .sp-plate > span')].slice(0, 40).map((el) => parseFloat(getComputedStyle(el).fontSize) || 0)),
      setLbl: parseFloat(cs('#settingsPanel .panel-row .lbl', 'fontSize')) || 0,
      setTab: parseFloat(cs('#settingsPanel .set-tabs button', 'fontSize')) || 0,
      setHead: parseFloat(cs('#settingsPanel .set-head', 'fontSize')) || 0,
      infoLine: parseFloat(cs('#infoLines .line', 'fontSize')) || 0,
      expLbl: parseFloat(cs('#exportPanel .exp-head', 'fontSize')) || 0,
      dlgTitle: parseFloat(cs('#appConfirmTitle', 'fontSize')) || 0,
      selBg: (cs('#setSpaceSort', 'backgroundImage') || '').slice(0, 48),
    };
  })()`);
  const desk = W >= 1000;
  const polishOk = polish.svgs && polish.sideSprites && polish.gameIconsOk && polish.noGlyph && polish.titleHidden
    && polish.navFont >= (desk ? 16 : 11)
    && polish.sbItem >= (desk ? 17 : 11)      // 卡名字級照遊戲單位縮放：1920 寬 23px、1600 寬 19px、窄窗下限 11px
    && polish.setHead >= (desk ? 22 : 12) && polish.infoLine >= (desk ? 22 : 12) && polish.expLbl >= (desk ? 22 : 12) && polish.dlgTitle >= (desk ? 22 : 16)
    && polish.setLbl >= (desk ? 22 : 12) && polish.setTab >= (desk ? 22 : 12)
    && /^url\(/.test(polish.selBg || '');
  console.log('[ui20] ui21-polish=' + JSON.stringify(polish) + ' → ' + (polishOk ? 'PASS' : 'FAIL'));

  // UI 2.8（2026-12-23 使用者裁決）：HUD 對齊遊戲原圖（S03 002_tap.png 實測，1920×1040）
  //   · 右上膠囊：斜切白膠囊（skewX(-10deg)）＋斜分隔線＋3 顆單色深藍 #466398 圖示；bbox 右 1.67vw／上 2.5vh／高 5.58vh／寬 16.98vw
  //   · 第二列：與 ⤡ 同款斜切白灰鈕（skewX(-8deg)、#e6e8e7、墨 #466398）；intro 結束後 btnSkip display:none
  //   · 左側 2 欄格：3 顆彩色貼紙圖示＋深藍標籤（停在中線前，不與左緣箭頭重疊）
  //   · 右下匯出鈕：遊戲「任務」鈕幾何（左 11.5° 斜切＋亮藍斜楔、貼螢幕右緣）；z-index 10 不被白閃/氣泡蓋
  const fog = await js(`(() => {
    const r = (s) => { const el = document.querySelector(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
    // UI 2.12：左欄 2 顆＝遊戲原版 sprite（學生 Common_Icon_Student／排行 PermanentRaid_Icon_PersonalRank）
    const sideImg2 = (sel) => { const el = document.querySelector(sel); if (!el) return ''; const c = getComputedStyle(el); return (c.backgroundImage || '') + ' ' + (c.webkitMaskImage || c.maskImage || ''); };
    const sideStudentBg = sideImg2('#btnStudents .side-student'), sideRankMask = sideImg2('#btnCtlRank .side-rank');
    const sideSprites2 = sideStudentBg.includes('icon_student') && sideRankMask.includes('icon_rank');
    const leftSvgCount = document.querySelectorAll('#navBar .side-btn .ico svg').length;
    const monoIds = ['btnCtlBgm','btnCtlFull','btnCtlSettings','btnInfo','btnHudHide'];
    const mono = monoIds.map((id) => { const el = document.getElementById(id); if (!el) return { id, color: null, bad: 1 };
      const c = getComputedStyle(el).color; const svg = el.querySelector('svg');
      const iconEl = el.querySelector('.cap-ico, .cap-gear, .ico-mask, .hud-hide-ico, .hud-restore-ico');
      const badSvg = svg ? [...svg.querySelectorAll('[fill],[stroke]')].filter((n) => { for (const a of ['fill','stroke']) { const v = n.getAttribute(a); if (v && v !== 'none' && v !== 'currentColor') return true; } return false; }).length : (iconEl ? 0 : 1);
      return { id, color: c, bad: badSvg }; });
    const fullIn = getComputedStyle(document.querySelector('#btnCtlFull svg.fs-in')).display;
    const fullOut = getComputedStyle(document.querySelector('#btnCtlFull svg.fs-out')).display;
    const cap = r('#hudCapsule'), left = r('#hudLeft'), exp = r('#btnCtlExport');
    const expBefore = getComputedStyle(document.getElementById('btnCtlExport'), '::before');
    const expSvgFilter = getComputedStyle(document.querySelector('#btnCtlExport .task-ico')).filter;
    const capCs = getComputedStyle(document.getElementById('hudCapsule'));
    const voiceInSettings = !!document.querySelector('#settingsPanel #ctlVoiceSegs') && !document.querySelector('#hud #ctlVoiceSegs');
    const prev = r('#lobbyPrev'), next = r('#lobbyNext');
    const hit = (p, q) => p && q && p.w > 1 && q.w > 1 && p.x < q.right && q.x < p.right && p.y < q.bottom && q.y < p.bottom;
    const arrowHit = [...document.querySelectorAll('#navBar .side-btn')].filter((b) => hit(b.getBoundingClientRect(), prev) || hit(b.getBoundingClientRect(), next)).length;
    return {
      hudNavGone: !document.getElementById('hudNav'),
      capBtns: document.querySelectorAll('#hudCapsule .cap-btn').length,
      sideBtns: document.querySelectorAll('#navBar .side-btn').length,
      topBtns: document.querySelectorAll('#hudTopBtns > *').length,
      bottomBtns: document.querySelectorAll('#navBar button').length,
      cap: cap ? { rightVw: (innerWidth - cap.right) / innerWidth * 100, topVh: cap.y / innerHeight * 100, hVh: cap.h / innerHeight * 100, wVw: cap.w / innerWidth * 100, skew: capCs.transform } : null,
      left: left ? { leftVw: left.x / innerWidth * 100, topVh: left.y / innerHeight * 100, bottom: left.bottom } : null,
      exp: exp ? { rightVw: (innerWidth - exp.right) / innerWidth * 100, bottomVh: (innerHeight - exp.bottom) / innerHeight * 100, wVw: exp.w / innerWidth * 100, hVh: exp.h / innerHeight * 100,
        wedge: /gradient/.test(expBefore.backgroundImage || ''), skew: expBefore.transform, svgGlowCount: (expSvgFilter.match(/drop-shadow/g) || []).length } : null,
      sideSprites2, leftSvgCount, sideStudentBg: sideStudentBg.slice(0, 70), sideRankMask: sideRankMask.slice(0, 70), voiceInSettings, mono, fullIn, fullOut, arrowHit,
      zBottom: getComputedStyle(document.getElementById('hudBottom')).zIndex,
      zChat: getComputedStyle(document.getElementById('chatDialog')).zIndex, zFlash: getComputedStyle(document.getElementById('whiteflash')).zIndex,
    };
  })()`);
  const nearHud = (a, b, tol) => Math.abs(a - b) <= tol;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const capCssW = clamp(W * 0.1635, 232, 360), capCssH = clamp(H * 0.0538, 42, 64) + 2;   // +2px 邊框
  const expCapW = (capCssW + capCssH * Math.tan(10 * Math.PI / 180)) / W * 100;
  const expCapR = (W * 0.0193 - capCssH / 2 * Math.tan(10 * Math.PI / 180)) / W * 100;
  const expCapH = capCssH / H * 100;
  const expExpW = clamp(W * 0.112, 160, 240) / W * 100;
  const expExpH = clamp(H * 0.0577, 50, 70) / H * 100;
  const fogOk = fog.hudNavGone && fog.capBtns === 3 && fog.sideBtns === 2 && fog.topBtns === 2 && fog.bottomBtns === 3
    && fog.voiceInSettings && fog.sideSprites2 && fog.leftSvgCount === 0
    && fog.mono.every((m) => m.color === 'rgb(70, 99, 152)' && m.bad === 0)
    && fog.fullIn === 'block' && fog.fullOut === 'none'
    && fog.cap && nearHud(fog.cap.rightVw, expCapR, 0.45) && nearHud(fog.cap.topVh, 2.5, 0.4) && nearHud(fog.cap.hVh, expCapH, 0.4)
    && nearHud(fog.cap.wVw, expCapW, 0.8) && /matrix\(1, 0, -0\.1763/.test(fog.cap.skew)
    && fog.left && fog.left.w === 0 && fog.left.h === 0
    && fog.arrowHit === 0
    && fog.exp && nearHud(fog.exp.rightVw, 2.5, 0.8) && nearHud(fog.exp.wVw, 43.75, 0.8) && nearHud(fog.exp.hVh, 7.31, 0.5) && nearHud(fog.exp.bottomVh, 1.4, 0.5)
    && fog.exp.svgGlowCount === 1
    && Number(fog.zBottom) === 10 && Number(fog.zBottom) > Number(fog.zChat) && Number(fog.zBottom) > Number(fog.zFlash);
  console.log('[ui20] ui28-hud=' + JSON.stringify(fog) + ' → ' + (fogOk ? 'PASS' : 'FAIL'));

  // UI 2.5j（P16）：旋轉提示＝遊戲「通知」框縮小版（1066×520u＋陰影 23；標題「通知」＋✕＋本文＋單顆「確認」）
  await js(`document.getElementById('rotateHint')?.classList.add('open')`);
  // 2026-12-21：等開啟動畫跑完再量（baPopupMove 0% 是 scaleY(.5)＋位移 1552u；有一次執行在量測當下
  // 動畫仍停在 0%，vol 高度量到 544（應 1088）、rotate 量到 0。斷言不變，只等 animation finished）。
  await js(`(async () => {
    const el = document.getElementById('rotateHint');
    const as = el && el.getAnimations ? el.getAnimations({ subtree: true }) : [];
    await Promise.race([Promise.all(as.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 900))]);
  })()`);
  await sleep(80);
  await shot('08_rotate');
  const rot = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const el = document.getElementById('rotateHint');
    const u = Math.min(innerWidth * 0.00088, innerHeight * 0.000625);
    const r = (s) => { const q = el.querySelector(s); if (!q) return null; const b = q.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    const frame = r('.sp-frame');
    const out = {
      w: frame ? frame.w / u : 0, h: frame ? frame.h / u : 0,
      centered: frame ? Math.abs(frame.x + frame.w / 2 - innerWidth / 2) < 1.5 && Math.abs(frame.y + frame.h / 2 - innerHeight / 2) < 1.5 : false,
      title: el.querySelector('.sp-title')?.textContent?.trim(), msg: el.querySelector('#rotateMsg')?.textContent?.trim(),
      okTxt: el.querySelector('#rotateOk')?.textContent?.trim(), hasX: !!el.querySelector('#rotateX'), hasBg: !!el.querySelector('.sp-bg'),
    };
    el.querySelector('#rotateOk')?.click(); await sleep(200);
    out.closed = !el.classList.contains('open');
    return out;
  })()`);
  const rotOk = rot.w > 0 && Math.abs(rot.w - 1066) <= 2 && Math.abs(rot.h - 543) <= 2 && rot.centered
    && rot.title === '通知' && rot.okTxt === '確認' && rot.hasX && rot.hasBg && rot.closed && !!rot.msg;
  console.log('[ui20] ui25j-rotate=' + JSON.stringify(rot) + ' → ' + (rotOk ? 'PASS' : 'FAIL'));

  // UI 2.5k（P12）：提示氣泡＝遊戲通知氣泡（右上、#426382 白字、左尖尾、0.5s 淡出）；錯誤改開通知框（單顆確認）
  const p12 = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    window.ba_debug.ui.toast('測試提示');
    await sleep(150);
    const el = document.getElementById('toast');
    const cs = getComputedStyle(el), pb = getComputedStyle(el, '::before');
    const b = el.getBoundingClientRect();
    out.bg = cs.backgroundColor; out.color = cs.color; out.top = +(b.top / innerHeight * 100).toFixed(1);
    out.right = +((innerWidth - b.right) / innerWidth * 100).toFixed(1); out.h = +(b.height / innerHeight * 100).toFixed(1);
    out.w = +(b.width / innerWidth * 100).toFixed(1); out.tail = pb.borderRightColor; out.tailW = +(parseFloat(pb.borderRightWidth) || 0).toFixed(1);
    out.trans = cs.transitionDuration; out.shown = el.classList.contains('show');
    const _ce = console.error; console.error = () => {};   // 測試用的 showErr 會 console.error，這裡靜音免得觸發探針的 console 錯誤閘
    window.ba_debug.ui.err('測試錯誤');
    await sleep(150);
    console.error = _ce;
    out.errOpen = document.getElementById('appConfirm')?.classList.contains('show');
    out.errMsg = document.getElementById('appConfirmMsg')?.textContent;
    out.errNoHidden = getComputedStyle(document.getElementById('appConfirmNo')).display === 'none';
    out.errYes = document.getElementById('appConfirmYes')?.textContent;
    document.getElementById('appConfirmYes')?.click(); await sleep(150);
    out.errClosed = !document.getElementById('appConfirm')?.classList.contains('show');
    el.classList.remove('show');
    return out;
  })()`);
  const p12Ok = p12.bg === 'rgb(66, 99, 130)' && p12.color === 'rgb(255, 255, 255)' && Math.abs(p12.top - 18.8) <= 1 && Math.abs(p12.right - 1.6) <= 0.5
    && p12.h >= 5.5 && p12.w >= 10.5 && p12.tail === 'rgb(66, 99, 130)' && p12.tailW >= 5 && p12.trans === '0.5s' && p12.shown
    && p12.errOpen && p12.errMsg === '測試錯誤' && p12.errNoHidden && p12.errYes === '確認' && p12.errClosed;
  console.log('[ui20] ui25k-p12=' + JSON.stringify(p12) + ' → ' + (p12Ok ? 'PASS' : 'FAIL'));

  // UI 2.5l（P11）：音量彈窗＝遊戲「選項→音量」分頁（4 滑桿＋靜音核選＋基本值；點底列不再直接靜音）
  const vol = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const narrow = innerWidth / innerHeight <= 1.2 + 1e-6;
    const u = narrow ? Math.min(innerWidth * 0.94 / 2090, innerHeight / 1600) : Math.min(innerWidth / 2960, innerHeight / 1600);
    const q = (s) => document.querySelector(s);
    const r = (s) => { const el = q(s); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height }; };
    const out = {};
    try { localStorage.removeItem('ba_vol'); } catch {}
    document.getElementById('btnCtlBgm')?.click();
    await (async () => {
      const el = document.getElementById('volPanel');
      const as = el && el.getAnimations ? el.getAnimations({ subtree: true }) : [];
      await Promise.race([Promise.all(as.map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 900))]);
    })();
    await sleep(80);
    const vp = document.getElementById('volPanel');
    out.open = vp?.classList.contains('open');
    out.bgmBtnOff0 = document.getElementById('btnCtlBgm')?.classList.contains('off');
    const frame = r('#volPanel .sp-frame'), tb = r('#volPanel .sp-titleband'), ti = r('#volPanel .sp-title'), xb = r('#volCloseX');
    out.w = frame ? frame.w / u : 0; out.h = frame ? frame.h / u : 0;
    out.title = q('#volPanel .sp-title')?.textContent?.trim();
    out.titleFs = q('#volPanel .sp-title') ? parseFloat(getComputedStyle(q('#volPanel .sp-title')).fontSize) / u : 0;
    out.bandH = tb ? tb.h / u : 0;
    out.xR = (xb && frame) ? (frame.x + frame.w - xb.x - xb.w / 2) / u : 0;
    out.xY = (xb && frame) ? (xb.y + xb.h / 2 - frame.y) / u : 0;
    out.sliders = [...document.querySelectorAll('#volPanel input[type=range]')].map((el) => el.value);
    out.muteChecked0 = document.getElementById('volMute')?.checked;
    const bgmS = document.getElementById('volBgm');
    bgmS.value = '40'; bgmS.dispatchEvent(new Event('input', { bubbles: true })); await sleep(80);
    out.bgmLabel = document.getElementById('volBgmV')?.textContent;
    out.saved = JSON.parse(localStorage.getItem('ba_vol') || 'null');
    const mute = document.getElementById('volMute');
    mute.checked = true; mute.dispatchEvent(new Event('change', { bubbles: true })); await sleep(80);
    out.muteOnBtnOff = document.getElementById('btnCtlBgm')?.classList.contains('off');
    mute.checked = false; mute.dispatchEvent(new Event('change', { bubbles: true })); await sleep(80);
    out.muteOffBtnOff = document.getElementById('btnCtlBgm')?.classList.contains('off');
    document.getElementById('volReset')?.click(); await sleep(80);
    out.afterReset = [...document.querySelectorAll('#volPanel input[type=range]')].map((el) => el.value);
    out.savedAfterReset = JSON.parse(localStorage.getItem('ba_vol') || 'null');
    document.getElementById('volCloseX')?.click(); await sleep(250); out.xClose = !vp.classList.contains('open');
    document.getElementById('btnCtlBgm')?.click(); await sleep(300);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await sleep(250); out.escClose = !vp.classList.contains('open');
    return out;
  })()`);
  const nearV = (a, b, tol) => Math.abs(a - b) <= tol;
  const volOk = vol.open && vol.bgmBtnOff0 === false && nearV(vol.w, 2090, 2) && nearV(vol.h, 1088, 2)
    && vol.title === '音訊' && nearV(vol.titleFs, 70, 1) && nearV(vol.bandH, 130, 1) && nearV(vol.xR, 79.5, 2) && nearV(vol.xY, 61, 1)
    && JSON.stringify(vol.sliders) === JSON.stringify(['100', '100', '100', '100']) && vol.muteChecked0 === false
    && vol.bgmLabel === '40' && vol.saved && nearV(vol.saved.bgm, 0.4, 0.01)
    && vol.muteOnBtnOff === true && vol.muteOffBtnOff === false
    && JSON.stringify(vol.afterReset) === JSON.stringify(['100', '100', '100', '100'])
    && vol.savedAfterReset && nearV(vol.savedAfterReset.bgm, 1, 0.001)
    && vol.xClose && vol.escClose;
  console.log('[ui20] ui25l-vol=' + JSON.stringify(vol) + ' → ' + (volOk ? 'PASS' : 'FAIL'));
  await js(`document.getElementById('btnCtlBgm')?.click()`);
  await sleep(400);
  await shot('09_vol');
  await js(`document.getElementById('volCloseX')?.click()`);
  await sleep(200);

  // UI 2.10（2026-12-23 使用者裁決）：濾鏡效果移入「設定→視覺效果」勾選項（#setPostCk）；全部套遊戲值，不開彈窗／滑桿倍率
  const post = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const out = {};
    try { localStorage.removeItem('ba_post_user'); localStorage.setItem('ba_post', '1'); } catch {}
    out.btnGone = !document.getElementById('btnCtlPost');
    out.panelGone = !document.getElementById('postPanel');
    const onState = () => !!window.ba_debug.post.status.on;
    const probe = () => { try { return window.ba_debug.post.test([120, 130, 140]); } catch (e) { return null; } };
    document.getElementById('btnCtlSettings').click(); await sleep(500);
    document.getElementById('setTabBtnMain')?.click(); await sleep(150);
    const ck = document.getElementById('setPostCk');
    out.ckExists = !!ck;
    out.syncedToState = ck ? (ck.checked === onState()) : false;
    if (ck && !ck.checked) { ck.click(); await sleep(150); }   // 正規化：前次執行可能停在 off
    out.on0 = ck?.checked; out.active0 = onState();
    out.base = probe();
    ck.click(); await sleep(220);
    out.afterOff = { checked: ck.checked, stored: localStorage.getItem('ba_post'), active: onState() };
    ck.click(); await sleep(220);
    out.afterOn = { checked: ck.checked, stored: localStorage.getItem('ba_post'), active: onState(), cfg: probe() };
    out.userStored = localStorage.getItem('ba_post_user');
    document.getElementById('setCloseX')?.click(); await sleep(250);
    return out;
  })()`);
  const jpost = (x) => x ? JSON.stringify(x.cfg ? { ch: x.cfg.ch, e: x.cfg.e, s: x.cfg.s, p: x.cfg.p } : null) : '';
  const postOk = post.btnGone && post.panelGone && post.ckExists && post.syncedToState === true && post.on0 === true && post.active0 === true
    && post.afterOff.checked === false && post.afterOff.stored === '0' && post.afterOff.active === false
    && post.afterOn.checked === true && post.afterOn.stored === '1' && post.afterOn.active === true
    && jpost(post.afterOn.cfg) === jpost(post.base) && post.userStored === null;
  console.log('[ui20] ui210-post-setting=' + JSON.stringify(post) + ' → ' + (postOk ? 'PASS' : 'FAIL'));
  await shot('10_post_toggle_off');
  await js(`(() => { const ck = document.getElementById('setPostCk'); if (ck && !ck.checked) ck.click(); })()`);
  await sleep(150);

  // UI 2.5n（P13）：換頁黑場＝Now Loading（2026-12-19 像素重測：卡亮框 (374,219,1172,596)、框 3px #b2ddec、漸層 #bfe5f4→#eae7ed、
  // Tip! 在卡上緣上方奶白＋天藍描邊、Now Loading 白字 3px #06539b 描邊斜體；body.fade-on 期間 #loading 必須隱藏）
  // UI 2.5r：固定 tip #12（＝遊戲截圖 011_013_back_to_lobby 的 LoadingImage_12_tw）讓版面與像素層斷言可重現
  await js(`window.ba_debug.ui.nlTipFixed(12)`);
  await js(`window.ba_debug.ui.fadeIn()`);
  await sleep(500);
  // UI 2.5p：Now Loading 動畫＝遊戲 UIAni_Repeat 1（2.4167s loop：字串 alpha 脈動／三點彈跳／圖示 scaleX 翻轉）
  const nlAnim = await js(`(() => {
    const g = (s) => document.querySelector(s);
    const nm = (s) => { const c = getComputedStyle(g(s)); return { name: c.animationName, dur: c.animationDuration, ease: c.animationTimingFunction, iter: c.animationIterationCount }; };
    const out = {
      word: nm('#nlWord'), dots: [nm('#nlDot1'), nm('#nlDot2'), nm('#nlDot3')],
      icon: nm('#nlAronaImg'), halo: nm('#nlHalo'), halo2: nm('#nlHalo2'),
      sprites: document.querySelectorAll('#nlNow img').length,
      nAnim: document.getAnimations().filter(a => a.animationName && /^nl/.test(a.animationName)).length,
    };
    // 凍結在 t=0（靜止版面）讓後面的像素量測與先前常數一致
    for (const a of document.getAnimations()) { if (a.animationName && /^nl/.test(a.animationName)) { a.pause(); a.currentTime = 0; } }
    return out;
  })()`);
  await sleep(80);
  await shot('11_nowloading');
  const nl = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const fade = document.getElementById('fade');
    const out = {};
    const cardEl = document.getElementById('nlCard');
    const card = cardEl?.getBoundingClientRect();
    out.card = card ? { x: Math.round(card.left), y: Math.round(card.top), w: Math.round(card.width), h: Math.round(card.height) } : null;
    const cs = getComputedStyle(cardEl);
    out.border = cs.borderTopWidth + ' ' + cs.borderTopColor; out.radius = cs.borderTopLeftRadius;
    out.cardBg = cs.backgroundImage; out.cardShadow = cs.boxShadow;
    out.tipImg = !!cardEl?.classList.contains('nl-tipimg');
    const ti = document.getElementById('nlTipImg');
    out.tipImgInfo = ti ? { w: ti.naturalWidth, h: ti.naturalHeight, src: ti.getAttribute('src'), disp: getComputedStyle(ti).display, fit: getComputedStyle(ti).objectFit } : null;
    const tl = getComputedStyle(document.getElementById('nlTipLabel'));
    out.tip = { fs: parseFloat(tl.fontSize), color: tl.color, stroke: tl.getPropertyValue('-webkit-text-stroke-color').trim(), italic: tl.fontStyle, display: tl.display };
    out.tipTextDisplay = getComputedStyle(document.getElementById('nlTipText')).display;
    const nw = getComputedStyle(document.getElementById('nlNow'));
    out.now = { imgs: document.querySelectorAll('#nlNow img').length, label: document.getElementById('nlNow')?.getAttribute('aria-label'), fallback: document.getElementById('nlNow')?.classList.contains('nl-fallback'), pos: nw.position };
    out.bg = getComputedStyle(fade).backgroundColor;
    out.transOn = getComputedStyle(fade).transitionDuration;
    out.nowText = document.getElementById('nlText')?.textContent?.trim();
    out.tipText = document.getElementById('nlTipText')?.textContent?.trim();
    out.tipLabel = document.getElementById('nlTipLabel')?.textContent?.trim();
    out.fadeOn = document.body.classList.contains('fade-on');
    out.tipInfo = window.ba_debug.ui.nlTipInfo();
    const ld = document.getElementById('loading');
    ld.classList.add('show'); out.loadingHidden = getComputedStyle(ld).display === 'none'; ld.classList.remove('show');
    fade.classList.remove('on'); await sleep(60);
    out.transOff = getComputedStyle(fade).transitionDuration;
    await sleep(500);
    window.ba_debug.ui.fadeOut();
    out.fadeOnAfter = document.body.classList.contains('fade-on');
    // 2026-12-25：Tip 改文字提示後不再有 .nl-tipimg（原 2.5r 真圖模式停用）
    cardEl.classList.remove('nl-tipimg'); await sleep(40);
    const fb = cardEl.getBoundingClientRect();
    out.fallbackCard = { x: Math.round(fb.left), y: Math.round(fb.top), w: Math.round(fb.width), h: Math.round(fb.height) };
    out.fallbackTipDisplay = getComputedStyle(document.getElementById('nlTipLabel')).display;
    return out;
  })()`);
  const nearN = (a, b, tol) => Math.abs(a - b) <= tol;
  // 幾何期望（2026-12-25 起 Tip 改文字提示，走 CSS 卡框 19.48vw／21.06vh／61.04vw×57.31vh，不再顯示 loading_tip 原圖）
  const nlFbExp = { x: Math.round(W * 0.1948), y: Math.round(H * 0.2106), w: Math.round(W * 0.6104), h: Math.round(H * 0.5731) };
  const nlOk = !!nl.card && nearN(nl.card.x, nlFbExp.x, 2) && nearN(nl.card.y, nlFbExp.y, 2) && nearN(nl.card.w, nlFbExp.w, 2) && nearN(nl.card.h, nlFbExp.h, 2)
    && nl.tipImg === false && nl.tipInfo && nl.tipInfo.key == null
    && nl.tip.display !== 'none' && nl.tipTextDisplay !== 'none' && nl.tipLabel === 'Tip!'
    && !!nl.tipText && /(下載|載入)/.test(nl.tipText) && !/^(點角色身體|按住頭髮|拖曳眼睛)/.test(nl.tipText)
    && nl.now.imgs === 16 && nl.now.label === 'Now Loading...' && nl.now.fallback === false
    && nl.bg === 'rgb(0, 0, 0)' && nl.transOn === '0.05s' && nl.transOff === '0.4s'
    && nl.nowText === 'Now Loading...'
    && nl.fadeOn && nl.loadingHidden && nl.fadeOnAfter === false;
  // UI 2.5r：Now Loading 事件音＝UIAudioPlay → UI_Loading（0.2029s、playbackRate 0.7、gain 0.3×-2dB）
  const nlSfx = await js(`(() => {
    const s = window.__uiSfx;
    const load = s.recs.some(r => Math.abs(r.dur - 0.2029) < 0.02 && Math.abs(r.rate - 0.7) < 1e-6);
    const gain = s.gains.some(g => Math.abs(g.gain.value - 0.3 * Math.pow(10, -2/20)) < 0.002);
    return { load, gain, nRecs: s.recs.length };
  })()`);
  const nlSfxOk = nlSfx.load && nlSfx.gain;
  console.log('[ui20] ui25r-nlsfx=' + JSON.stringify(nlSfx) + ' → ' + (nlSfxOk ? 'PASS' : 'FAIL'));
  console.log('[ui20] ui25n-nowloading=' + JSON.stringify(nl) + ' → ' + (nlOk ? 'PASS' : 'FAIL'));
  const hasAnim = (s, names) => s && typeof s.name === 'string' && names.every((n) => s.name.split(',').map((x) => x.trim()).includes(n));
  const animOk = (s) => {
    if (!s) return false;
    const easeN = s.ease.replace(/\s/g, ''), one = 'cubic-bezier(0.33,0,0.67,1)';
    return s.dur.split(',').every((d) => d.trim() === '2.4167s') && (easeN === one || easeN === one + ',' + one)
      && s.iter.split(',').every((i) => i.trim() === 'infinite');
  };
  const nlAnimOk = hasAnim(nlAnim.word, ['nlWordPulse']) && animOk(nlAnim.word)
    && nlAnim.dots.map((d) => d.name).join(',') === 'nlDot1,nlDot2,nlDot3' && nlAnim.dots.every(animOk)
    && hasAnim(nlAnim.icon, ['nlIconFlip']) && animOk(nlAnim.icon)
    && hasAnim(nlAnim.halo, ['nlIconFlip', 'nlHaloA']) && animOk(nlAnim.halo)
    && hasAnim(nlAnim.halo2, ['nlIconFlip', 'nlHalo2A']) && animOk(nlAnim.halo2)
    && nlAnim.sprites === 16 && nlAnim.nAnim === 9;
  console.log('[ui20] ui25p-nlanim=' + JSON.stringify(nlAnim) + ' → ' + (nlAnimOk ? 'PASS' : 'FAIL'));

  // UI 2.5s（資料層）：彈窗開啟動畫＝遊戲 UIAni_Popup_System（0.3333s、cubic-bezier(.33,0,.67,1)：move＋alpha＋遮罩淡入）
  // ＋按壓縮放＝遊戲 UIAni_Button_Scale（0.1667s：1→.955→.95 按下正向、放開反向）
  const anim25s = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const nm = (el, pseudo) => { const c = getComputedStyle(el, pseudo || null); return { name: c.animationName, dur: c.animationDuration, ease: c.animationTimingFunction, iter: c.animationIterationCount }; };
    const out = {};
    out.frame = nm(document.querySelector('#exportPanel .sp-frame'));
    out.sideFrame = nm(document.querySelector('#sidePanel .sp-frame'));
    out.notify = nm(document.getElementById('appConfirmBox'));
    out.mask = nm(document.getElementById('sidePanel'), '::before');
    const ex = document.getElementById('exportPanel');
    ex.classList.add('open');
    out.overlay = nm(ex);
    ex.classList.remove('open');
    const el = document.getElementById('setTabBtnMain');
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 }));
    await sleep(30);
    const kf = (a) => a.effect.getKeyframes().map((k) => k.transform);
    out.btnDown = el.getAnimations().map((a) => ({ dur: a.effect.getTiming().duration, ease: a.effect.getTiming().easing, kf: kf(a) }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, button: 0 }));
    await sleep(30);
    out.btnUp = el.getAnimations().map((a) => ({ dur: a.effect.getTiming().duration, ease: a.effect.getTiming().easing, kf: kf(a) }));
    return out;
  })()`);
  const easeS = 'cubic-bezier(0.33, 0, 0.67, 1)';
  const easeOne = easeS.replace(/\s/g, '');
  // easing 字串本身含逗號 → 去空白後整串比對（單值或重複 N 次）
  const anim25 = (s, names) => !!s && names.every((n) => (s.name || '').split(',').map((x) => x.trim()).includes(n))
    && (s.dur || '').split(',').every((d) => d.trim() === '0.3333s')
    && (() => { const e = (s.ease || '').replace(/\s/g, ''); return e === easeOne || e === Array(names.length).fill(easeOne).join(','); })()
    && (s.iter || '').split(',').every((i) => i.trim() === '1');
  const btn25 = (arr, kfs) => Array.isArray(arr) && arr.length === 1 && Math.abs(arr[0].dur - 166.7) < 0.5
    && arr[0].ease === easeS && JSON.stringify(arr[0].kf) === JSON.stringify(kfs);
  const anim25sOk = anim25(anim25s.frame, ['baPopupMove', 'baPopupAlpha']) && anim25(anim25s.sideFrame, ['baPopupMove', 'baPopupAlpha'])
    && anim25(anim25s.notify, ['baPopupMove', 'baPopupAlpha']) && anim25(anim25s.mask, ['baPopupBg'])
    && anim25(anim25s.overlay, ['baPopupBgDim'])
    && btn25(anim25s.btnDown, ['scale(1)', 'scale(0.955)', 'scale(0.95)'])
    && btn25(anim25s.btnUp, ['scale(0.95)', 'scale(0.955)', 'scale(1)']);
  console.log('[ui20] ui25s-popupanim=' + JSON.stringify(anim25s) + ' → ' + (anim25sOk ? 'PASS' : 'FAIL'));

  // UI 2.5i（P14）：按壓回饋——所有 :active 規則的 transform 必須是 none（遊戲按壓本體不變，放開才生效）
  const p14 = await js(`(() => {
    const bad = [];
    for (const sheet of document.styleSheets) {
      let rules; try { rules = sheet.cssRules; } catch { continue; }
      for (const r of rules) {
        if (r.selectorText && /:active/.test(r.selectorText) && r.style && r.style.transform && r.style.transform !== 'none') bad.push(r.selectorText + ' → ' + r.style.transform);
      }
    }
    return { bad, n: bad.length };
  })()`);
  const p14Ok = p14.n === 0;
  console.log('[ui20] ui25i-press=' + JSON.stringify(p14) + ' → ' + (p14Ok ? 'PASS' : 'FAIL'));

  // UI 2.8：HUD 右上幾何＝遊戲原圖（S03 002_tap.png 實測）
  //   膠囊：bbox 右 1.67vw／上 2.5vh／高 5.58vh／寬 16.98vw／skewX(-10deg)
  //   第二列：與 ⤡ 同款（skewX(-8deg)、4.47vw×5.58vh、#e6e8e7、墨 #466398）；intro 結束後 btnSkip display:none
  const hudTop = await js(`(() => {
    const r = (s) => { const el = document.querySelector(s); const b = el.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; };
    const b = r('#btnInfo');
    const cs = getComputedStyle(document.getElementById('hudTopBtns'));
    const cap = r('#hudCapsule');
    const hide = r('#btnHudHide');
    const capCs = getComputedStyle(document.getElementById('hudCapsule'));
    const btnCs = getComputedStyle(document.getElementById('btnInfo'));
    const skipEl = document.getElementById('btnSkip');
    return { d: b.w, d2: b.h, gap: parseFloat(cs.columnGap || cs.gap || cs.gapSize || 0),
      right: (innerWidth - b.right) / innerWidth * 100, top: b.y / innerHeight * 100,
      radius: btnCs.borderRadius, bg: btnCs.backgroundColor, color: btnCs.color, transform: btnCs.transform,
      skipDisplay: skipEl ? getComputedStyle(skipEl).display : null, skipOff: skipEl ? skipEl.classList.contains('off') : null,
      capRight: (innerWidth - cap.right) / innerWidth * 100, capTop: cap.y / innerHeight * 100, capH: cap.h / innerHeight * 100,
      capW: cap.w / innerWidth * 100, capTransform: capCs.transform,
      hideLeft: (innerWidth - hide.right) / innerWidth * 100, hideTop: hide.y / innerHeight * 100 };
  })()`);
  const expW = Math.min(86, Math.max(44, W * 0.0447)), expDH = Math.min(64, Math.max(40, H * 0.0558)), expGap = Math.min(32, Math.max(10, W * 0.015));
  const expD = expW + expDH * Math.tan(8 * Math.PI / 180);
  const expRad = Math.min(9, Math.max(5, W * 0.005)).toFixed(0) + 'px';
  const expHideR = (W * 0.0178 - (H * 0.0558) / 2 * Math.tan(8 * Math.PI / 180)) / W * 100;
  const expTopR = (W * (0.0178 + 0.0447 + 0.0185) - expDH / 2 * Math.tan(8 * Math.PI / 180)) / W * 100;
  const hudTopOk = Math.abs(hudTop.d - expD) <= 1.2 && Math.abs(hudTop.d2 - expDH) <= 1.2
    && Math.abs(hudTop.gap - expGap) <= 0.8 && Math.abs(hudTop.right - expTopR) <= 0.6 && Math.abs(hudTop.top - 10.96) <= 0.4
    && hudTop.radius === expRad && hudTop.bg === 'rgb(230, 232, 231)' && hudTop.color === 'rgb(70, 99, 152)'
    && /matrix\(1, 0, -0\.1405/.test(hudTop.transform)
    && hudTop.skipDisplay === 'none' && hudTop.skipOff === true
    && Math.abs(hudTop.capRight - expCapR) <= 0.45 && Math.abs(hudTop.capTop - 2.5) <= 0.4 && Math.abs(hudTop.capH - expCapH) <= 0.4
    && Math.abs(hudTop.capW - expCapW) <= 0.8 && /matrix\(1, 0, -0\.1763/.test(hudTop.capTransform)
    && Math.abs(hudTop.hideLeft - expHideR) <= 0.35 && Math.abs(hudTop.hideTop - 10.96) <= 0.4;
  console.log('[ui20] ui28-hudtop=' + JSON.stringify(hudTop) + ' expD=' + expD.toFixed(1) + ' expGap=' + expGap.toFixed(1) + ' → ' + (hudTopOk ? 'PASS' : 'FAIL'));

  // UI 2.5e（P15）：HUD 兩態隱藏（GAME_UI_SPEC §2.7／§2.8／§10.5）
  // ① 閒置自動態：>70s（實測下界）→ 75s；#hud.idle 全 HUD 淡出 0.6s，單點畫面即回。
  // ② 手動 ⤡ 態：⤡ 4.9vw×5.58vh 右上、還原鈕 5.2vw×5.4vh 右上；單點不還原、連點兩下才還原、點畫面不還原。
  const p15 = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const hud = document.getElementById('hud'), bot = document.getElementById('hudBottom');
    const top = document.getElementById('hudTop');
    const op = (el) => parseFloat(getComputedStyle(el).opacity);
    const out = {};
    const dbg = window.ba_debug?.hudHide?.() || {};
    out.ms = dbg.ms || 0; out.idle0 = !!dbg.idle;
    hud.classList.add('idle'); await sleep(900);
    out.idleFadeTop = +op(top).toFixed(2); out.idleFadeBot = +op(bot).toFixed(2);
    document.dispatchEvent(new MouseEvent('mousemove', { clientX: 960, clientY: 560, bubbles: true }));
    await sleep(900);
    out.wakeTop = +op(top).toFixed(2); out.wakeBot = +op(bot).toFixed(2); out.idleAfterWake = hud.classList.contains('idle');
    const hb = document.getElementById('btnHudHide'), rb = document.getElementById('hudRestore');
    const pct = (el) => { const cs = getComputedStyle(el); return { w: +(parseFloat(cs.width) / innerWidth * 100).toFixed(2), h: +(parseFloat(cs.height) / innerHeight * 100).toFixed(2),
      right: +(parseFloat(cs.right) / innerWidth * 100).toFixed(2), top: +(parseFloat(cs.top) / innerHeight * 100).toFixed(2) }; };
    out.hideBtn = hb ? pct(hb) : null;
    out.restoreDisp0 = rb ? getComputedStyle(rb).display : '';
    hb?.click(); await sleep(800);
    out.manualTop = +op(top).toFixed(2); out.manualBot = +op(bot).toFixed(2);
    out.restoreDisp1 = rb ? getComputedStyle(rb).display : '';
    out.restoreBtn = rb ? pct(rb) : null;
    return out;
  })()`);
  await shot('01b_hud_manual');   // 手動隱藏態：HUD 全淡出＋右上還原小鈕
  const p15b = await js(`(async () => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const hud = document.getElementById('hud'), bot = document.getElementById('hudBottom');
    const top = document.getElementById('hudTop'), rb = document.getElementById('hudRestore');
    const op = (el) => parseFloat(getComputedStyle(el).opacity);
    const out = {};
    // 手動隱藏態點畫面（pointerdown）不還原
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 960, clientY: 560, pointerType: 'mouse' }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 960, clientY: 560, pointerType: 'mouse' }));
    await sleep(500);
    out.manualClickScreen = hud.classList.contains('hud-manual-hidden') && op(bot) < 0.1;
    rb?.click(); await sleep(700);   // 2026-12-23：單擊即還原（不再需要連點兩下）
    out.singleClickRestored = !hud.classList.contains('hud-manual-hidden') && op(bot) > 0.9 && op(top) > 0.9;
    return out;
  })()`);
  Object.assign(p15, p15b);
  const nearP = (a, b, tol) => Math.abs(a - b) <= tol;
  const p15Ok = p15.ms >= 70000 && p15.idle0 === false && p15.idleFadeTop < 0.05 && p15.idleFadeBot < 0.05
    && p15.wakeTop > 0.9 && p15.wakeBot > 0.9 && p15.idleAfterWake === false
    && !!p15.hideBtn && nearP(p15.hideBtn.w, 4.47, 0.3) && nearP(p15.hideBtn.h, 5.58, 0.4) && nearP(p15.hideBtn.right, 1.78, 0.3) && nearP(p15.hideBtn.top, 10.96, 0.5)
    && p15.restoreDisp0 === 'none' && p15.manualTop < 0.05 && p15.manualBot < 0.05 && p15.restoreDisp1 === 'flex'
    && !!p15.restoreBtn && nearP(p15.restoreBtn.w, 4.80, 0.3) && nearP(p15.restoreBtn.h, 5.4, 0.4) && nearP(p15.restoreBtn.right, 1.77, 0.3) && nearP(p15.restoreBtn.top, 2.5, 0.5)
    && p15.manualClickScreen && p15.singleClickRestored;
  console.log('[ui20] ui25e-hudhide=' + JSON.stringify(p15) + ' → ' + (p15Ok ? 'PASS' : 'FAIL'));
  // 像素層回歸（tests/ui25_pixel_check.py）：墨框、黃線、陰影帶顏色、幾何裝飾方向。期望值是遊戲在 1920×1040 的實測，
  // 只有這個尺寸才跑；沒有 Pillow 時印 SKIP、不計入閘門（有跑就必須全過）。
  let pixelOk = true, pixelRan = false;
  if (W === 1920 && H === 1040) {
    const r = spawnSync('python3', ['-I', path.join(__dirname, 'ui25_pixel_check.py'),
      '--picker', path.join(OUT, '05_sidebar' + OUT_TAG + '.png'), '--notify', path.join(OUT, '07b_notify' + OUT_TAG + '.png'),
      '--export', path.join(OUT, '04_export' + OUT_TAG + '.png'), '--info', path.join(OUT, '06_info' + OUT_TAG + '.png'),
      '--hud', path.join(OUT, '01_hud' + OUT_TAG + '.png'), '--hud-hidden', path.join(OUT, '01b_hud_manual' + OUT_TAG + '.png'),
      '--settings', path.join(OUT, '02_settings_main' + OUT_TAG + '.png'), '--rank', path.join(OUT, '03b_rank' + OUT_TAG + '.png'),
      '--nl', path.join(OUT, '11_nowloading' + OUT_TAG + '.png')], { encoding: 'utf8' });
    const outLines = (r.stdout || '').trim().split('\n').filter(Boolean);
    outLines.forEach((l) => console.log(l));
    if (r.status === 3 || r.error) console.log('[ui20] ui25-pixel=SKIP（' + ((r.error && r.error.message) || outLines.slice(-1)[0]) + '）');
    else { pixelRan = true; pixelOk = r.status === 0; console.log('[ui20] ui25-pixel → ' + (pixelOk ? 'PASS' : 'FAIL'));
      if (r.stderr) console.log(r.stderr.trim()); }
  } else console.log('[ui20] ui25-pixel=SKIP（非 1920×1040）');
  console.log('[ui20] console 錯誤:', errors.length ? errors.join(' | ') : '無');
  finish(structOk && fontOk && sfxOk && sfxBehaviorOk && polishOk && fogOk && pickerOk && dlgOk && expOk && expIxOk && infoOk && infoWrapOk && infoIxOk && p15Ok && hudTopOk && stgOk && stgTabsOk && rankOk && rankIxOk && p14Ok && rotOk && p12Ok && volOk && postOk && nlOk && nlSfxOk && nlAnimOk && anim25sOk && pixelOk && grid === 'flex' && closed === 'none' && confirmShown && errors.length === 0 ? 0 : 1);
});
