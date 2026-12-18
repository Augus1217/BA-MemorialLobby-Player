// UI 2.0 探針（2026-12-17）：BA 風格 UI/UX 重寫的目視＋結構回歸。
// 把 2.0 的每一面各拍一張（HUD／設定各分頁／匯出／側欄／角色介紹／確認框），
// 並斷言 2.0 的結構存在（底列 #hudNav、名牌 #titleCap、設定標題帶 .u20-head、
// 側欄標題 .sb-title、設定關閉鈕 #setCloseX）。
// 輸出到 ~/.cache/ba-probe/ui20/。
// 用法：DISPLAY=:0 LOBBY=Hanako_home WAIT_S=40 ./node_modules/.bin/electron tests/ui20_probe_main.js
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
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
      hudNav: q('#hudBottom #hudNav'),
      navItems: document.querySelectorAll('#hudNav .ctl-btn').length,
      titleCap: q('#titleBlock #titleCap'),
      titleHidden: cs('#titleBlock', 'display') === 'none',
      settingsHead: q('#settingsPanel .u20-head'),
      setCloseX: q('#setCloseX'),
      sbTitle: q('#sidePanel .sb-title'),
      grid: cs('#settingsPanel', 'display') === 'none' ? 'closed' : cs('#settingsPanel', 'display'),
    };
  })()`);
  console.log('[ui20] 結構=' + JSON.stringify(checks));
  const structOk = checks.hudNav && checks.navItems === 8 && checks.titleCap && checks.titleHidden
    && checks.settingsHead && checks.setCloseX && checks.sbTitle;
  console.log('[ui20] 結構斷言=' + (structOk ? 'PASS' : 'FAIL'));

  // UI 2.0 追加：介面字體（TW=Noto Sans TC；JP/KR/EN=Malgun）＋ UI 音效檔可取得
  const fontInfo = await js(`(() => ({ body: getComputedStyle(document.body).fontFamily,
    tc: document.fonts.check('16px "BA NotoSansTC"'), mg: document.fonts.check('16px "BA MalgunGothic"') }))()`);
  console.log('[ui20] font=' + JSON.stringify(fontInfo));
  const fontOk = /BA NotoSansTC/.test(fontInfo.body) && fontInfo.tc && fontInfo.mg;
  console.log('[ui20] 字體斷言=' + (fontOk ? 'PASS' : 'FAIL'));
  const sfx = await js(`(async () => { const out = {};
    for (const f of ['ui_button_touch','ui_button_back']) {
      try { const r = await fetch('assets/ui/' + f + '.ogg'); out[f] = r.ok; } catch (e) { out[f] = false; }
    } return out; })()`);
  const sfxOk = Object.values(sfx).every(Boolean);
  console.log('[ui20] ui-sfx=' + JSON.stringify(sfx) + ' → ' + (sfxOk ? 'PASS' : 'FAIL'));

  // UI 音效真值對齊（2026-12-18）：pointerdown 即播、click 不播、btnSkip 無聲、back=UI_Button_Back、
  // 音量 -2 dB（Fx UI 0 dB 疊 Fx Bus -2 dB）、且不再引用 open/confirm/error 三檔。
  await js(`(() => {
    window.__uiSfx = { durs: [], gains: [] };
    try {
      const _start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function () {
        try { window.__uiSfx.durs.push(this.buffer ? this.buffer.duration : -1); } catch (e) {}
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
  console.log('[ui20] 設定面板 display=' + grid + (grid === 'grid' ? ' PASS' : ' FAIL'));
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

  // 3) 匯出面板
  await js(`document.getElementById('btnCtlExport')?.click()`);
  await sleep(800);
  await shot('04_export');
  await js(`document.getElementById('expCancel')?.click()`);
  await sleep(400);

  // 4) 學生側欄
  await js(`document.getElementById('btnStudents')?.click()`);
  await sleep(800);
  await shot('05_sidebar');
  await js(`document.getElementById('sbClose')?.click()`);
  await sleep(400);

  // 5) 角色介紹面板
  await js(`document.getElementById('btnInfo')?.click()`);
  await sleep(700);
  await shot('06_info');
  await js(`document.getElementById('infoClose')?.click()`);
  await sleep(400);

  // 6) 確認對話框（設定→管理空間→刪全部大廳包：只開框、按取消，不刪）
  await js(`document.getElementById('btnCtlSettings')?.click()`);
  await sleep(500);
  await js(`document.getElementById('setTabBtnSpace')?.click()`);
  await sleep(1500);
  await js(`document.getElementById('setSpaceDelLobbies')?.click()`);
  await sleep(600);
  const confirmShown = await js(`document.getElementById('appConfirm')?.classList.contains('show')`);
  console.log('[ui20] 確認框=' + (confirmShown ? 'PASS' : 'FAIL'));
  await shot('07_confirm');
  await js(`document.getElementById('appConfirmNo')?.click()`);
  await sleep(300);
  await js(`document.getElementById('setCloseX')?.click()`);
  await sleep(300);

  // UI 2.1 精緻化斷言（2026-12-18）：全部圖示 inline SVG、字級已放大（使用者回饋）
  const polish = await js(`(() => {
    const cs = (sel, prop) => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : ''; };
    const hasSvg = (sel) => !!document.querySelector(sel + ' svg');
    const svgIds = ['#icoInfo','#icoSkip','#icoStudents','#btnCtlBgm .ico','#btnCtlFull .ico','#btnCtlFocus .ico',
      '#btnCtlExport .ico','#btnCtlSettings .ico','#btnCtlRank .ico','#btnCtlPost .ico',
      '#sbClose','#infoClose','#setCloseX','#sbSort','#recStop'];
    const noGlyph = ['sbSort','infoClose','sbClose','setCloseX','recStop'].every((id) => {
      const el = document.getElementById(id); return el && el.textContent.trim() === '';
    });
    return {
      svgs: svgIds.every(hasSvg), noGlyph,
      navFont: parseFloat(cs('#hudNav .ctl-btn .tt', 'fontSize')) || 0,
      titleHidden: cs('#titleBlock', 'display') === 'none',
      titleCap: parseFloat(cs('#titleCap', 'fontSize')) || 0,
      sbItem: parseFloat(cs('#sbList .sb-item .name', 'fontSize')) || 0,
      setLbl: parseFloat(cs('#settingsPanel .panel-row .lbl', 'fontSize')) || 0,
      setTab: parseFloat(cs('#settingsPanel .set-tabs button', 'fontSize')) || 0,
      setHead: parseFloat(cs('#settingsPanel .set-head', 'fontSize')) || 0,
      infoLine: parseFloat(cs('#infoLines .line', 'fontSize')) || 0,
      expLbl: parseFloat(cs('#exportPanel .panel-row .lbl', 'fontSize')) || 0,
      dlgTitle: parseFloat(cs('#appConfirmTitle', 'fontSize')) || 0,
      selBg: (cs('#setSpaceSort', 'backgroundImage') || '').slice(0, 48),
    };
  })()`);
  const desk = W >= 1000;
  const polishOk = polish.svgs && polish.noGlyph && polish.titleHidden
    && polish.navFont >= (desk ? 16 : 11)
    && polish.sbItem >= 17 && polish.setLbl >= 16 && polish.setTab >= (desk ? 20 : 16)
    && polish.setHead >= (desk ? 23 : 19) && polish.infoLine >= 15.5 && polish.expLbl >= 15.5 && polish.dlgTitle >= 22
    && /^url\(/.test(polish.selBg || '');
  console.log('[ui20] ui21-polish=' + JSON.stringify(polish) + ' → ' + (polishOk ? 'PASS' : 'FAIL'));

  // UI 2.2（2026-12-18 使用者裁決）：底列＝遊戲式整條白霧條（全寬、圓角 ≤14、白霧漸層）
  // ＋ 底列/HUD 圖示＝彩色插畫 SVG（多色 fill/stroke、不是單色線性 currentColor）。
  // 遊戲量測（shot_016 1920×1040）：條寬 96.7vw、高 5.7vh、圓角 10px、圖示約 5.2vw 浮在條頂上。
  const fog = await js(`(() => {
    const nav = document.getElementById('hudNav');
    const nb = nav.getBoundingClientRect();
    const cs = getComputedStyle(nav);
    const icoEls = [...document.querySelectorAll('#hudNav .ctl-btn .ico')];
    const floating = icoEls.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 0 && r.top < nb.top - 8;
    }).length;
    const colors = new Set();
    let multi = 0;
    const allSvgs = [...document.querySelectorAll('#hudNav .ctl-btn .ico svg, #icoInfo svg, #icoSkip svg')];
    for (const svg of allSvgs) {
      const cs2 = new Set();
      svg.querySelectorAll('[fill],[stroke]').forEach((n) => {
        for (const a of ['fill', 'stroke']) {
          const v = n.getAttribute(a);
          if (v && v !== 'none' && v !== 'currentColor' && v !== 'transparent' && v !== '#ffffff') cs2.add(v);
        }
      });
      if (cs2.size >= 3) multi++;
      cs2.forEach((v) => colors.add(v));
    }
    const ico0 = icoEls[0] ? icoEls[0].getBoundingClientRect() : null;
    const voiceInSettings = !!document.querySelector('#settingsPanel #ctlVoiceSegs') && !document.querySelector('#hudNav #ctlVoiceSegs');
    const alphas = [...(cs.backgroundImage || '').matchAll(/rgba\\([^)]*?,\\s*([\\d.]+)\\)/g)].map((m) => parseFloat(m[1]));
    return {
      maxAlpha: alphas.length ? Math.max(...alphas) : 1,
      widthPct: Math.round((nb.width / innerWidth) * 100),
      leftPx: Math.round(nb.left),
      radius: parseFloat(cs.borderTopLeftRadius) || 0,
      bgGrad: /gradient/.test(cs.backgroundImage || ''),
      barH: Math.round(nb.height),
      icoH: ico0 ? Math.round(ico0.height) : 0,
      floatAbove: ico0 ? Math.round(nb.top - ico0.top) : 0,
      floating, multi, total: allSvgs.length, colorCount: colors.size, voiceInSettings,
    };
  })()`);
  const fogOk = fog.bgGrad && fog.maxAlpha <= 0.88 && fog.voiceInSettings
    && fog.widthPct >= (desk ? 93 : 90)
    && fog.multi >= 9 && fog.colorCount >= 20
    && (desk ? (fog.floating >= 7 && fog.floatAbove >= 24 && fog.radius <= 14) : true);
  console.log('[ui20] ui22-fogbar=' + JSON.stringify(fog) + ' → ' + (fogOk ? 'PASS' : 'FAIL'));
  console.log('[ui20] console 錯誤:', errors.length ? errors.join(' | ') : '無');
  finish(structOk && fontOk && sfxOk && sfxBehaviorOk && polishOk && fogOk && grid === 'grid' && closed === 'none' && confirmShown && errors.length === 0 ? 0 : 1);
});
