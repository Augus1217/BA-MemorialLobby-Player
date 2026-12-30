// homepage_nav_probe_main.js — 首頁（彩奈的房間）UX 重構迴歸探針（UX-SPEC §7）
// 驗證（音訊全程 mute；自起 vite 5198；獨立 userData 放 ~/.cache/ba-probe；結束關掉自起 vite）：
//  1. 首頁：#navBar 五項中 #btnHome 隱藏、其餘可見；#hudLeft／#hudBottom 無原按鈕；body.home 存在
//  2. 點 #btnStudents → 彩奈進 Stand、#chatDialog＝導覽台詞（duty）、約 350ms 後 #sidePanel.open；
//     面板矩形不與泡泡／立繪矩形相交；2b：Stand 時立繪（standee）可見、主骨架只剩背景 11 槽；
//     2c：首頁 #sidePanel.open 時 backdropFilter=none、導覽列中心 elementFromPoint 非 #sidePanel 子孫、彩奈可點區中心命中 canvas
//     2d/2e/2f：首頁互斥＋同項 toggle——值日生開著→點排行：#sidePanel 關／#rankPanel 開；值日生開著→點匯出：#sidePanel 關／#exportPanel 開；#rankPanel 開著→再點排行：#rankPanel 關（不重播台詞）
//  3. 點 #btnCtlSettings／#btnCtlRank／#btnWallpaper（Electron）各自開對應面板／分頁、台詞正確
//  4. 進入一般廳 → #btnHome 可見、body.home 不存在；點 #btnHome → 回 Arona_home 且 body.home 回來
//  5. body.recording 與 body.wallpaperMode 下 #navBar 不可見
//  6. 導覽台詞檔 source=app-written，且 arona_workpage.json dialogs 不含任何導覽台詞
//  7. 1920×1040、1920×1080、1280×720、1024×768、直向各量一次
//     「導覽列矩形 vs 泡泡矩形 vs 立繪矩形」「面板左緣 vs 立繪右緣／泡泡右緣」
//  8. 非 Stand 待機：用 slot 盤點（[slot]／[mesh]）同一套量法數「畫面上的角色形體」——
//     主骨架有附著 slot 的 bbox ＋ stage 全樹非 Spine 顯示物件（面積>2000）依中心分左下／中／其餘三組，
//     印出三組數量；左下／中組 actor 粒子群組（FxEnter／FxExit／Emotion）mesh＝0、wpProbe().fx.gates.enter=false、
//     actor slot＝state idleTracks 指派的 actor（＋背景 11 槽）；進 idle state 後至少停 1 秒才取樣
//  8b. 互動（wpInteract）後存活的 FxExit 系統全部屬於目前 state 的 actor（per-actor fxExitRoot；
//      印出每個存活系統的 name／goPath／actor）
// 沿用 tests/arona_lobby_probe_main.js 的啟動寫法：require('electron') 一律用模組名。
// 介面語言釘 tw：boot 前先開同源頁面寫 localStorage.ba_lang='tw'（不依賴主機 locale；不放 URL hash 的 lang=）。
const { spawn: spawnChild } = require('child_process');
const electronMod = require('electron');
if (typeof electronMod !== 'object' || !electronMod.app) {
  const exe = typeof electronMod === 'string' && electronMod
    ? electronMod
    : require('path').join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron');
  const child = spawnChild(exe, [__filename, ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
  child.on('error', (e) => { console.error('[home-nav] Electron 啟動失敗:', e.message); process.exit(1); });
  child.on('exit', (code, sig) => process.exit(code == null ? (sig ? 1 : 0) : code));
} else {
  const { app, BrowserWindow, dialog } = electronMod;
  app.commandLine.appendSwitch('mute-audio');
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  dialog.showErrorBox = () => {};
  runProbe(app, BrowserWindow);
}

function runProbe(app, BrowserWindow) {
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), http = require('http'), os = require('os');

const ROOT = path.join(__dirname, '..');
const PORT = 5198;
const DEV_URL = `http://127.0.0.1:${PORT}`;
const OUT = path.join(os.homedir(), '.cache', 'ba-probe', 'arona-home');
const UD = path.join(os.homedir(), '.cache', 'ba-probe', 'ud-arona-home');
const W = 1920, H = 1040;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let vite = null, win = null, done = false;
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`[home-nav] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`);
};
function probeVite() {
  return new Promise((res) => {
    const r = http.get(`${DEV_URL}/`, { timeout: 1000 }, (x) => { x.destroy(); res(true); });
    r.on('error', () => res(false));
    r.on('timeout', () => { r.destroy(); res(false); });
  });
}
async function ensureVite() {
  if (await probeVite()) return;
  vite = spawn('node', [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('vite timeout')), 25000);
    const onData = (d) => { if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); } };
    vite.stdout.on('data', onData); vite.stderr.on('data', onData);
    vite.on('exit', (c) => reject(new Error('vite exit ' + c)));
  });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[home-nav] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[home-nav] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  try { if (vite) vite.kill('SIGTERM'); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 300);
}
process.on('uncaughtException', (e) => {
  console.error('[home-nav] uncaught', e && (e.stack || e.message || e));
  try { if (vite) vite.kill('SIGKILL'); } catch {}
  process.exit(1);
});

try { fs.rmSync(UD, { recursive: true, force: true }); } catch {}
try { fs.mkdirSync(UD, { recursive: true }); } catch {}
try { fs.mkdirSync(OUT, { recursive: true }); } catch {}
app.setPath('userData', UD);

const NAV_JSON = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/arona_nav_lines.json'), 'utf8'));
const WP_JSON = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/arona_workpage.json'), 'utf8'));

app.whenReady().then(async () => {
try {
  await ensureVite();
  win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true,
    webPreferences: {
      preload: path.join(__dirname, 'homepage_nav_preload.js'),
      contextIsolation: true, sandbox: true, backgroundThrottling: false,
    } });
  try { win.webContents.setAudioMuted(true); } catch {}
  try {
    win.webContents.session.webRequest.onBeforeRequest(
      { urls: ['https://ba-assets.imlindora.workers.dev/*'] },
      (details, cb) => cb({ cancel: true }));
  } catch {}
  const js = (c) => win.webContents.executeJavaScript(c);
  const consoleLogs = [];
  win.webContents.on('console-message', (_, lvl, msg) => { consoleLogs.push(`[${lvl}] ${msg}`); });

  const waitFor = async (fn, ms, step = 150) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const v = await fn().catch(() => null);
      if (v) return v;
      await sleep(step);
    }
    return null;
  };
  const boot = async (hash, expect, ms = 90000) => {
    await win.loadURL('about:blank');
    for (let attempt = 0; attempt < 3; attempt++) {
      try { await win.loadURL(`${DEV_URL}/${hash}`); break; }
      catch (e) {
        if (!/ERR_ABORTED/.test(String(e))) throw e;
        await sleep(150);
      }
    }
    return waitFor(async () => {
      const st = await js(`(() => ({
        lobby: window.ba_debug?.dbgLobby?.() || null,
        fadeOn: !!document.getElementById('fade')?.classList.contains('on'),
        lsHidden: !!document.getElementById('loadingScreen')?.classList.contains('hidden'),
        wpState: window.ba_debug?.wpProbe?.()?.state || null,
        nav: !!document.getElementById('navBar'),
      }))()`);
      return st && st.lobby === expect && !st.fadeOn && st.lsHidden && st.nav ? st : null;
    }, ms, 300);
  };
  // 視窗尺寸：setSize 在無 WM 的 xvfb 下不會改 content viewport（上一輪量到五個尺寸全是 1920），
  // 改用 CDP Emulation 覆寫 layout viewport，並等 innerWidth/innerHeight 真的等於目標值才量。
  const dbg = win.webContents.debugger;
  const setViewport = async (w, h) => {
    try {
      if (!dbg.isAttached()) dbg.attach('1.3');
      await dbg.sendCommand('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    } catch (e) { console.log('[home-nav] viewport override failed:', e && e.message); }
    const ok = await waitFor(async () => {
      const v = await js(`({ w: innerWidth, h: innerHeight })`);
      return v && v.w === w && v.h === h ? true : null;
    }, 4000, 100);
    if (!ok) console.log(`[home-nav] viewport 未套用 ${w}x${h}: inner=${await js('innerWidth+"x"+innerHeight').catch(() => '?')}`);
    return ok;
  };
  const clearViewport = async () => {
    try { if (dbg.isAttached()) await dbg.sendCommand('Emulation.clearDeviceMetricsOverride'); } catch {}
    const ok = await waitFor(async () => {
      const v = await js(`({ w: innerWidth, h: innerHeight })`);
      return v && v.w === W && v.h === H ? true : null;
    }, 4000, 100);
    if (!ok) await setViewport(W, H);
  };
  // 等目前開著的面板的 .sp-frame 進場動畫跑完再量矩形：baPopupMove .3333s
  // （0% translateY(1552*--gu) scaleY(.5) → 55% translateY(13.706*--gu) scaleY(1) → 100% 0/1，both）
  // 在開啟後 ~100ms 量到的是動畫中途（y0 在視窗下方、h 只有最終值的 ~0.59 倍），不是版面定位值。
  const waitPanelAnim = () => waitFor(async () => js(`(() => {
    const p = ['sidePanel','rankPanel','exportPanel','settingsPanel'].map((x) => document.getElementById(x)).find((e) => e && e.classList.contains('open'));
    if (!p) return null;
    const f = p.querySelector('.sp-frame') || p;
    const anims = typeof f.getAnimations === 'function' ? f.getAnimations() : [];
    return anims.every((a) => a.playState !== 'running') ? true : null;
  })()`).catch(() => null), 1500, 50);
  const clickNav = async (id) => {
    await js(`document.getElementById(${JSON.stringify(id)})?.click(); true`);
    await sleep(450);   // wpNavSay 350ms 後才開目標面板
    await waitPanelAnim();
  };
  const closePanels = async () => {
    await js(`(() => {
      for (const id of ['sidePanel','rankPanel','exportPanel','settingsPanel']) document.getElementById(id)?.classList.remove('open');
      document.getElementById('settingsBackdrop')?.classList.remove('open');
    })()`);
    await sleep(250);
  };
  // 2026-12-27：四個面板的 .open 狀態（2d/2e/2f 首頁互斥／toggle 斷言用；原樣印出來）
  const panelOpen = () => js(`(() => {
    const on = (id) => { const e = document.getElementById(id); return !!(e && e.classList.contains('open')); };
    return { sidePanel: on('sidePanel'), rankPanel: on('rankPanel'), exportPanel: on('exportPanel'), settingsPanel: on('settingsPanel') };
  })()`);
  // 量測尺寸時先按「值日生」讓泡泡出現，再把待開的面板排程清掉（不移除泡泡），
  // 以便同一幀量到「泡泡 vs 導覽列 vs 立繪」，接著再單獨開一個面板量它的左緣。
  const holdNavPanel = () => js(`(() => {
    for (const id of ['sidePanel','rankPanel','exportPanel','settingsPanel']) document.getElementById(id)?.classList.remove('open');
    document.getElementById('settingsBackdrop')?.classList.remove('open');
  })()`);
  const snap = () => js(`(() => {
    const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect();
      return { x: +r.left.toFixed(1), y: +r.top.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1),
        x0: +r.left.toFixed(1), y0: +r.top.toFixed(1), x1: +r.right.toFixed(1), y1: +r.bottom.toFixed(1) }; };
    const vis = (el) => { if (!el) return false; const c = getComputedStyle(el);
      return c.display !== 'none' && c.visibility !== 'hidden' && parseFloat(c.opacity) > 0.05 && el.getBoundingClientRect().width > 1; };
    const wp = window.ba_debug?.wpProbe?.();
    const bubbleEl = document.getElementById('chatDialog');
    const navEl = document.getElementById('navBar');
    const openPanel = ['sidePanel','rankPanel','exportPanel','settingsPanel']
      .map((id) => document.getElementById(id)).find((e) => e && e.classList.contains('open'));
    const panelFrame = openPanel ? (openPanel.querySelector('.sp-frame') || openPanel) : null;
    return {
      lobby: window.ba_debug?.dbgLobby?.(),
      homeClass: document.body.classList.contains('home'),
      nav: rect(navEl), navVis: vis(navEl),
      navItems: ['btnHome','btnStudents','btnCtlRank','btnWallpaper','btnCtlExport']
        .map((id) => ({ id, vis: vis(document.getElementById(id)) })),
      hudLeftBtns: document.querySelectorAll('#hudLeft .side-btn, #hudLeft button').length,
      hudBottomBtns: document.querySelectorAll('#hudBottom button').length,
      bubble: vis(bubbleEl) ? rect(bubbleEl) : null,
      bubbleText: bubbleEl?.classList.contains('show') ? (document.getElementById('chatText')?.textContent || '') : '',
      bubbleDtype: bubbleEl?.dataset?.dtype || '',
      bubbleLang: bubbleEl?.dataset?.lang || '',
      wpState: wp ? wp.state : null,
      wpVisible: wp ? wp.visible : null,
      wpCollider: wp ? window.ba_debug.wpCollider() : null,
      standee: wp ? wp.standee : null,
      // 2026-12-27：補 fadeOn／lsHidden（原本 snap 沒有這兩個 → check 4a 的 !s.fadeOn 恆真、沒真的等載入完成）
      fadeOn: !!document.getElementById('fade')?.classList.contains('on'),
      lsHidden: !!document.getElementById('loadingScreen')?.classList.contains('hidden'),
      openPanelId: openPanel ? openPanel.id : null,
      panelFrame: rect(panelFrame),
      setTabWallShown: (() => { const e = document.getElementById('setTabWall'); return !!e && getComputedStyle(e).display !== 'none'; })(),
      exporting: document.body.classList.contains('recording'),
      wallpaperMode: document.body.classList.contains('wallpaperMode'),
      pointerEvents: navEl ? getComputedStyle(navEl).pointerEvents : null,
      vw: innerWidth, vh: innerHeight,
    };
  })()`);
  // 立繪可點區：Stand 用 bodyTouch，其餘用 wpCollider（兩者都是實際 game 座標，見 wpStandCorners／wpColliderRect）
  const figureRect = (s) => {
    const c = s.wpCollider;
    if (c && c.x1 > c.x0) return c;
    const b = s.standee && s.standee.bodyTouch;
    if (Array.isArray(b) && b.length >= 4) {
      const xs = b.map((p) => p.x), ys = b.map((p) => p.y);
      return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    }
    return null;
  };
  const overlap = (a, b) => !!a && !!b && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const r2 = (v) => v == null ? null : +v.toFixed(1);

  // ── 6. 靜態台詞資料隔離（先查，不包含任何 Electron 畫面）──
  {
    const navTexts = Object.values(NAV_JSON.lines || {}).flatMap((o) => Object.values(o || {}).map((s) => String(s)));
    const dialogText = JSON.stringify(WP_JSON.dialogs || {});
    const leaked = navTexts.filter((s) => s && dialogText.includes(s));
    check('6. 導覽台詞檔 source=app-written，arona_workpage.json dialogs 不含任何導覽台詞',
      NAV_JSON.source === 'app-written' && navTexts.length >= 5 && leaked.length === 0,
      { source: NAV_JSON.source, keys: Object.keys(NAV_JSON.lines || {}), navLineCount: navTexts.length, leaked });
  }

  // 2026-12-27：釘介面語言 tw（不依賴主機 locale：detectUiLang 會看 navigator.language，主機是 en 時
  // 導覽台詞會變英文、check 2 的 duty 台詞（tw）就對不上）。不走 URL hash 的 lang=（會走 fromUrlLang 分支），
  // 改在 boot 前用同源頁面寫 localStorage.ba_lang='tw'（detectUiLang 的 saved 分支會讀它）。
  try {
    // 同源的小檔（JSON，不啟動 app）→ 寫 localStorage 後再 boot
    await win.loadURL(`${DEV_URL}/assets/data/arona_nav_lines.json`);
    await js(`localStorage.setItem('ba_lang', 'tw'); true`);
  } catch (e) { console.log('[home-nav] pinLang 失敗:', e && e.message); }

  let b1 = null;
  for (let i = 0; i < 6; i++) {
    b1 = await boot('#lobby=Arona_home&autostart=1&skipUpdate=1', 'Arona_home');
    if (!b1) continue;
    const st = await waitFor(async () => {
      const p = await js(`window.ba_debug?.wpProbe?.()`).catch(() => null);
      return p && p.state !== null ? p : null;
    }, 20000, 150);
    if (st) break;
    // 診斷：boot 的條件過了（lobby 就緒、fade 關、loadingScreen 隱藏）但 wpProbe().state 一直 null
    const diag = await js(`(() => { try {
      const p = window.ba_debug?.wpProbe?.();
      return { hasDebug: !!window.ba_debug, wpProbeType: typeof window.ba_debug?.wpProbe, active: p ? p.active : null,
        state: p ? p.state : null, vis: document.visibilityState, fade: document.getElementById('fade')?.className || null,
        ls: document.getElementById('loadingScreen')?.className || null, lobby: window.ba_debug?.dbgLobby?.() || null,
        lang: localStorage.getItem('ba_lang') };
    } catch (e) { return { err: String(e && e.message || e) }; } })()`).catch(() => null);
    console.log(`[home-nav] boot 條件已過但 wpProbe().state 20s 內仍為 null，診斷: ${JSON.stringify(diag)}`);
    b1 = null;
  }
  if (!b1) {
    console.log('[home-nav] boot 失敗，console:', consoleLogs.slice(-12));
    return finish(3, 'Arona_home 啟動失敗');
  }
  await sleep(700);
  await closePanels();

  // ── 1. 首頁導覽列基本結構 ──
  {
    const s = await snap();
    const m = Object.fromEntries(s.navItems.map((x) => [x.id, x.vis]));
    check('1. 首頁 #navBar 五項中 #btnHome 隱藏、其餘可見；#hudLeft／#hudBottom 無原按鈕；body.home 存在',
      s.navVis && m.btnHome === false && m.btnStudents && m.btnCtlRank && m.btnWallpaper && m.btnCtlExport
      && s.hudLeftBtns === 0 && s.hudBottomBtns === 0 && s.homeClass,
      { navVis: s.navVis, items: m, hudLeftBtns: s.hudLeftBtns, hudBottomBtns: s.hudBottomBtns, homeClass: s.homeClass });
  }

  // ── 8. 非 Stand 待機：用 slot 盤點（[slot]／[mesh]）的同一套量法數「畫面上的角色形體」──
  //  (a) 主骨架（優先 stage/0/1）每個有附著 slot：slot 名＋世界 bbox（computeWorldVertices → 容器 toGlobal，螢幕像素）
  //  (b) window.__baApp.stage 全樹：不是 Spine、自身與父鏈 visible、worldAlpha>0.01、bbox 面積>2000 的繪製物件（含粒子系統名／群組名）
  //  依 bbox 中心分三組：「左下」cx<700 && cy>600；「中」700<=cx<1000；其餘。印出三組數量。
  //  斷言（進入該 idle state 後至少停 1 秒才取樣，避開轉場殘留的 FxExit burst；輸出印 state 名）：
  //   · 左下組與中組的 FX mesh＝0：只算 actor 粒子群組 FxEnter／FxExit／FX_Blk_Arona_UIWork_Emotion
  //     （BGFX 如 SUN_Flare 不算——待機本來就在，歸日夜規則管）；輸出每個 mesh 都印 sys／grp，
  //     失敗時看得出是哪一組漏關。→ StandActorFxEnter 的 MeshTri 白色剪影／Ring 不再在待機出現。
  //   · wpProbe().fx.gates.enter === false：非 Stand 待機時 FxEnter 閘必須是關的（直接驗 wpSetState 只對 Stand 開）。
  //   · 附著的 actor slot 集合＝當前 state idleTracks 動畫指派的 actor（+ 背景 11 槽）：
  //     Idle_00→A_00（趴睡彩奈）、Idle_01→A_01、Idle_02→A_02、Idle_03→A_03、Idle_11→Black01、Idle_12→Black00
  //     （AronaSleepSit＝A_00＋Black01、AronaSleepPeek＝A_00＋Black00 是遊戲 prefab 的 idleTracks 設計；cat 51/54 對話有 Plana 台詞）
  //  註：中組恆有 6 個背景 slot（Black_Floor_02、Black_Waterlight_01、Black01_chair_07_cover/defualt、Black01_Desk_07_1/2）
  //      ——它們是教室背景（名稱 Black01_* 的是椅子／桌子，不是黑衣人物），故「中組=0」以「角色 slot」計。
  const shapeCensus = () => js(`(() => {
    const appObj = window.__baApp || null;
    const stage = appObj && appObj.stage;
    const round = (v, d) => (typeof v === 'number' && isFinite(v) ? +v.toFixed(d == null ? 1 : d) : v);
    const hex6 = (n) => '#' + ((Number(n) >>> 0) & 0xffffff).toString(16).padStart(6, '0');
    const spines = [];
    const seen = new Set();
    const walk = (c, pathStr, depth) => {
      if (!c || typeof c !== 'object' || depth > 24 || seen.has(c)) return;
      seen.add(c);
      let isSpine = false;
      try { isSpine = !!(c.skeleton && c.state && c.state.data && c.state.data.skeletonData); } catch (e) {}
      if (isSpine) {
        let worldVisible = true, worldAlpha = 1;
        try { for (let p = c; p; p = p.parent) { if (p.visible === false) worldVisible = false; if (typeof p.alpha === 'number') worldAlpha *= p.alpha; } } catch (e) {}
        let attached = 0, anims = [];
        try { anims = (c.state.data.skeletonData.animations || []).map((a) => a.name); } catch (e) {}
        try { for (const slot of (c.skeleton.slots || [])) { const a = slot.getAttachment ? slot.getAttachment() : slot.attachment; if (a) attached++; } } catch (e) {}
        spines.push({ c: c, path: pathStr, worldVisible: worldVisible, attached: attached, hasBg: anims.indexOf('Idle_background_00') >= 0 });
      }
      let kids = null;
      try { kids = c.children; } catch (e) {}
      if (Array.isArray(kids)) for (let i = 0; i < kids.length; i++) walk(kids[i], pathStr + '/' + i, depth + 1);
    };
    if (stage) walk(stage, 'stage', 0);
    let main = null;
    for (const s of spines) if (s.path === 'stage/0/1' && s.worldVisible && s.attached > 0) { main = s; break; }
    if (!main) for (const s of spines) if (s.worldVisible && s.hasBg && s.attached > 0) { main = s; break; }
    const slots = [];
    if (main) {
      const c = main.c;
      for (const slot of (c.skeleton.slots || [])) {
        let att = null;
        try { att = slot.getAttachment ? slot.getAttachment() : slot.attachment; } catch (e) { att = null; }
        if (!att) continue;
        let bb = null;
        try {
          const kind = (att.constructor && att.constructor.name) || '';
          let arr = null, len = 0;
          if (kind === 'RegionAttachment') { arr = new Float32Array(8); att.computeWorldVertices(slot, arr, 0, 2); len = 8; }
          else if (kind === 'MeshAttachment') { len = att.worldVerticesLength; arr = new Float32Array(len); att.computeWorldVertices(slot, 0, len, arr, 0, 2); }
          if (arr) {
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (let i = 0; i < len; i += 2) {
              const vx = arr[i], vy = arr[i + 1];
              if (!isFinite(vx) || !isFinite(vy)) continue;
              let g = null;
              try { g = c.toGlobal({ x: vx, y: vy }); } catch (e) { g = null; }
              if (!g || !isFinite(g.x) || !isFinite(g.y)) continue;
              if (g.x < x0) x0 = g.x;
              if (g.x > x1) x1 = g.x;
              if (g.y < y0) y0 = g.y;
              if (g.y > y1) y1 = g.y;
            }
            if (isFinite(x0)) bb = [Math.round(x0), Math.round(y0), Math.round(x1), Math.round(y1)];
          }
        } catch (e) { bb = null; }
        slots.push({ s: slot.data ? slot.data.name : '?', bb: bb });
      }
    }
    let pdbg = null, psys = null;
    try { pdbg = typeof window.__particleDebug === 'function' ? window.__particleDebug() : null; } catch (e) { pdbg = null; }
    try { psys = typeof window.__particleSystemsRef === 'function' ? window.__particleSystemsRef() : null; } catch (e) { psys = null; }
    const grpByName = {};
    if (Array.isArray(psys)) for (const s of psys) { if (s && s.name) grpByName[s.name] = s.wpGroup != null ? s.wpGroup : null; }
    const sysList = [];
    if (pdbg) {
      const all = [].concat(Array.isArray(pdbg.stars) ? pdbg.stars : [], Array.isArray(pdbg.others) ? pdbg.others : []);
      for (const s of all) sysList.push({ name: s.name, x: s.x, y: s.y, z: s.z, behind: !!s.behind, grp: grpByName[s.name] != null ? grpByName[s.name] : null });
    }
    const meshes = [];
    const seen2 = new Set();
    const walk2 = (c, pathStr, depth) => {
      if (!c || typeof c !== 'object' || depth > 30 || seen2.has(c)) return;
      seen2.add(c);
      let isSpine = false;
      try { isSpine = !!(c.skeleton && c.state && c.state.data && c.state.data.skeletonData); } catch (e) {}
      if (!isSpine) {
        let chainVis = true, worldAlpha = 1;
        try { for (let p = c; p; p = p.parent) { if (p.visible === false) chainVis = false; if (typeof p.alpha === 'number') worldAlpha *= p.alpha; } } catch (e) { chainVis = false; }
        const pipe = typeof c.renderPipeId === 'string' ? c.renderPipeId : null;
        if (chainVis && pipe && worldAlpha > 0.01 && c.destroyed !== true) {
          let bb = null, area = 0;
          try {
            const b = c.getBounds();
            if (b && isFinite(b.minX) && isFinite(b.minY) && isFinite(b.maxX) && isFinite(b.maxY)) {
              area = (b.maxX - b.minX) * (b.maxY - b.minY);
              bb = [round(b.minX), round(b.minY), round(b.maxX), round(b.maxY)];
            }
          } catch (e) { bb = null; }
          if (bb && area > 2000) {
            let sys = null;
            try { let node = c; for (let p = c.parent; p; p = p.parent) { if (p.label === 'lobbyParticles' || p.label === 'lobbyParticlesBehind') { sys = node; break; } node = p; } } catch (e) {}
            let sysName = null, grp = null;
            if (sys) {
              try {
                const gp = sys.getGlobalPosition();
                const behind = !!(sys.parent && sys.parent.label === 'lobbyParticlesBehind');
                const z = sys.zIndex | 0;
                const cands = sysList.filter((s) => Math.abs(s.x - gp.x) <= 0.6 && Math.abs(s.y - gp.y) <= 0.6 && s.behind === behind);
                const zc = cands.filter((s) => (s.z | 0) === z);
                const pick = (zc.length ? zc : cands)[0];
                if (pick) { sysName = pick.name; grp = pick.grp; }
              } catch (e) {}
            }
            let tint = null;
            try { tint = typeof c.tint === 'number' ? hex6(c.tint) : null; } catch (e) {}
            meshes.push({ type: (c.constructor && c.constructor.name) || pipe || '?', path: pathStr, bb: bb, a: round(worldAlpha, 3), tint: tint,
              inParticle: !!sys, sys: sysName, grp: grp });
          }
        }
      }
      let kids = null;
      try { kids = c.children; } catch (e) {}
      if (Array.isArray(kids)) for (let i = 0; i < kids.length; i++) walk2(kids[i], pathStr + '/' + i, depth + 1);
    };
    if (stage) walk2(stage, 'stage', 0);
    return { mainPath: main ? main.path : null, slots: slots, meshes: meshes };
  })()`);
  {
    // 等一個非 Stand 待機狀態（state 存在、isIdle、不是 Stand；wpIsStand 的另一條路是非 idle 且 category 12）
    await waitFor(async () => {
      const p = await js(`window.ba_debug?.wpProbe?.()`).catch(() => null);
      const st = p && p.state;
      return st && st.isIdle && st.name !== 'Stand' && st.category !== 12 ? p : null;
    }, 30000, 250);
    await sleep(1000);   // 進入該 idle state 後至少停 1 秒再數（避開轉場殘留的 FxExit burst）
    const probeNow = await js(`window.ba_debug?.wpProbe?.()`).catch(() => null);
    const st0 = probeNow ? probeNow.state : null;
    const fxGates = probeNow && probeNow.fx ? probeNow.fx.gates : null;
    const fxEnterGate = fxGates ? fxGates.enter : null;   // 非 Stand 待機：FxEnter 閘必須是關的（wpSetState 只對 Stand 開）
    const isNonStandIdle = !!(st0 && st0.isIdle && st0.name !== 'Stand' && st0.category !== 12);
    const cen = await shapeCensus();
    const grpOf = (bb) => {
      if (!Array.isArray(bb) || bb.length < 4) return null;
      const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
      if (cx < 700 && cy > 600) return '左下';
      if (cx >= 700 && cx < 1000) return '中';
      return '其餘';
    };
    // 背景 11 槽（Idle_background_00／各動畫基底：教室＋地板＋水光＋Black01 的椅子×2／桌子×2＋A_00_Desk＋A_03_Pot）
    const BG_SLOTS = new Set(['Black_class_room', 'Black_class_room_00', 'Black_Floor', 'Black_Floor_02', 'Black_Waterlight_01',
      'Black01_chair_07_cover', 'Black01_chair_07_defualt', 'Black01_Desk_07_1', 'Black01_Desk_07_2', 'A_00_Desk', 'A_03_Pot']);
    const actorOfSlot = (s) => {
      if (BG_SLOTS.has(s)) return 'bg';
      if (s.startsWith('Black00')) return 'Black00';
      if (s.startsWith('Black01')) return 'Black01';
      if (/^A_0[0-3]/.test(s)) return s.slice(0, 4);
      if (s.startsWith('R_Arm_01_Original')) return 'A_03';
      if (/Ribbon/.test(s)) return 'Black00';
      return 'other:' + s;
    };
    const ACTOR_OF_ANIM = { Idle_00: 'A_00', Idle_01: 'A_01', Idle_02: 'A_02', Idle_03: 'A_03', Idle_11: 'Black01', Idle_12: 'Black00' };
    const stateDef = st0 && (WP_JSON.states || []).find((s) => s.go === st0.go && s.category === st0.category);
    const expectedActors = [...new Set(((stateDef && stateDef.idleTracks) || []).map((t) => ACTOR_OF_ANIM[t.anim]).filter(Boolean))];
    const groups = { '左下': { slots: 0, bg: 0, actors: {}, meshes: 0, fxMeshes: 0, names: [] },
      '中': { slots: 0, bg: 0, actors: {}, meshes: 0, fxMeshes: 0, names: [] },
      '其餘': { slots: 0, bg: 0, actors: {}, meshes: 0, fxMeshes: 0, names: [] } };
    const actorSlots = {};
    for (const sl of cen.slots) {
      const a = actorOfSlot(sl.s);
      if (a !== 'bg') actorSlots[a] = (actorSlots[a] || 0) + 1;
      const g = grpOf(sl.bb);
      if (!g) continue;
      groups[g].slots++;
      if (a === 'bg') groups[g].bg++;
      else groups[g].actors[a] = (groups[g].actors[a] || 0) + 1;
      if (groups[g].names.length < 12) groups[g].names.push(sl.s);
    }
    // 「FX mesh」只算 actor 粒子群組（FxEnter／FxExit／FX_Blk_Arona_UIWork_Emotion）；
    // BGFX（SUN_Flare 這類背景光暈）不算——它們待機時本來就在，歸日夜規則管。
    const ACTOR_FX_GROUPS = new Set(['FxEnter', 'FxExit', 'FX_Blk_Arona_UIWork_Emotion']);
    const fxMeshes = [], bgfxMeshes = [], unmatchedParticleMeshes = [];
    for (const m of cen.meshes) {
      const g = grpOf(m.bb);
      if (g) { groups[g].meshes++; if (ACTOR_FX_GROUPS.has(m.grp)) groups[g].fxMeshes++; }
      if (ACTOR_FX_GROUPS.has(m.grp)) fxMeshes.push(m);
      else if (m.grp === 'BGFX') bgfxMeshes.push(m);
      else if (m.inParticle && !m.grp) unmatchedParticleMeshes.push(m);
    }
    const actualActors = Object.keys(actorSlots);
    const unexpectedActors = actualActors.filter((a) => !expectedActors.includes(a));
    const missingActors = expectedActors.filter((a) => !actualActors.includes(a));
    const meshBrief = (m) => ({ type: m.type, path: m.path, bb: m.bb, a: m.a, tint: m.tint, inParticle: m.inParticle, sys: m.sys, grp: m.grp });
    const detail = {
      state: st0, isNonStandIdle, mainPath: cen.mainPath,
      fxEnterGate, fxGates,
      expectedActors, actualActors, actorSlots, unexpectedActors, missingActors,
      groups, fxMeshes: fxMeshes.map(meshBrief), bgfxMeshes: bgfxMeshes.map(meshBrief), unmatchedParticleMeshes: unmatchedParticleMeshes.map(meshBrief),
      allMeshes: cen.meshes.map(meshBrief),
    };
    console.log(`[home-nav] IDLE-SHAPES state=${JSON.stringify(st0)} fxEnterGate=${JSON.stringify(fxEnterGate)} expectedActors=${JSON.stringify(expectedActors)} actualActors=${JSON.stringify(actualActors)} 左下=${JSON.stringify(groups['左下'])} 中=${JSON.stringify(groups['中'])} 其餘=${JSON.stringify(groups['其餘'])} fxMeshes=${JSON.stringify(fxMeshes.map(meshBrief))} bgfx=${JSON.stringify(bgfxMeshes.map(meshBrief))}`);
    check('8. 非 Stand 待機：角色形體＝state idleTracks 指派的 actor（＋背景）；左下／中組 actor 粒子群組（FxEnter／FxExit／Emotion）mesh＝0；wpProbe().fx.gates.enter=false；印三組數量',
      isNonStandIdle && fxEnterGate === false && fxMeshes.length === 0
      && groups['左下'].fxMeshes === 0 && groups['中'].fxMeshes === 0
      && unexpectedActors.length === 0 && missingActors.length === 0,
      detail);
  }

  // ── 8b. FxExit 是 per-actor 閘：互動後存活的 FxExit 系統全部屬於目前 state 的 actor（2026-12-27）──
  //  遊戲 prefab：SpineSceneActor.fxExitRoot＝各 actor 自己的 *ActorFxExit GO（StandActor 沒有）。
  //  wpInteract() → wpCoPlayFxExit(fxExitTimeOffset -0.4 + dur ~1.37s) → 約 0.97s 開閘、1.37s 換 Stand 關閘。
  //  每 30ms 輪詢 __particleSystemsRef()（wpGroup==='FxExit' && live>0），記下存活最多的一次：
  //  印出每個存活系統的 name、goPath、所屬 actor（goPath 的 *ActorFxExit 根去掉 FxExit）。
  {
    const FX_EXIT_ROOT_OF_GO = {
      SleepActor: 'SleepActorFxExit', WatchActor: 'WatchActorFxExit', SitActor: 'SitActorFxExit',
      AronaSleepSitActor: 'SleepSitActorFxExit', AronaSleepPeekActor: 'BlackAronaPeekActorFxExit', PotActor: 'PotActorFxExit',
      PlanaCabinetActor: 'CabinetActorFxExit', PlanaSitActor: 'SitActorFxExit', PlanaUmbrellaActor: 'UmbrellaActorFxExit',
      PlanaWatchSkyActor: 'BothWatchSkyFxExit', PlanaSitPeekActor: 'AronaPeekActorFxExit', PlanaPotActor: 'PotActorFxExit',
    };
    const rootOfGoPath = (goPath) => {
      const parts = String(goPath || '').split('/');
      return parts.find((x) => /Fx(Enter|Exit)$/.test(x)) || null;   // 含夜間 BothWatchSkyFxExit（非 *ActorFxExit）
    };
    const p8 = await js(`window.ba_debug?.wpProbe?.()`).catch(() => null);
    const st8 = p8 ? p8.state : null;
    const okIdle8 = !!(st8 && st8.isIdle && st8.name !== 'Stand' && st8.category !== 12);
    const expRoot = st8 ? (FX_EXIT_ROOT_OF_GO[st8.go] || null) : null;
    const interacted = okIdle8 ? await js(`window.ba_debug.wpInteract() === true`).catch(() => false) : false;
    let liveMax = [];
    const t8 = Date.now();
    while (Date.now() - t8 < 3000) {
      const refs = await js(`(() => { try { return window.__particleSystemsRef(); } catch (e) { return null; } })()`).catch(() => null);
      if (Array.isArray(refs)) {
        const live = refs.filter((r) => r && r.wpGroup === 'FxExit' && r.live > 0);
        if (live.length > liveMax.length) liveMax = live.map((r) => ({ name: r.name, live: r.live, goPath: r.goPath || null }));
      }
      const p = await js(`window.ba_debug?.wpProbe?.()`).catch(() => null);
      if (p && p.state && p.state.name === 'Stand') break;
      await sleep(30);
    }
    const liveBrief = liveMax.map((r) => {
      const root = rootOfGoPath(r.goPath);
      return { name: r.name, live: r.live, goPath: r.goPath, actor: root ? root.replace(/FxExit$/, '') : null, root };
    });
    const allBelong = liveBrief.length > 0 && liveBrief.every((r) => r.root === expRoot);
    console.log(`[home-nav] FXEXIT state=${JSON.stringify(st8)} expectedRoot=${expRoot} interacted=${interacted} liveSeen=${JSON.stringify(liveBrief)}`);
    check('8b. 互動後存活的 FxExit 系統全部屬於目前 actor（per-actor fxExitRoot；印名稱／goPath／actor）',
      okIdle8 && interacted && !!expRoot && allBelong,
      { state: st8, expectedRoot: expRoot, interacted, liveSeen: liveBrief, allBelong });
    // 等互動結束回 Stand 再往下（wpInteract 的 dur 後 wpSetState('Stand')）
    await waitFor(async () => {
      const p = await js(`window.ba_debug?.wpProbe?.()`).catch(() => null);
      return p && p.state && p.state.name === 'Stand' ? true : null;
    }, 8000, 100);
    await sleep(200);
  }

  // ── 2. 點 #btnStudents → Stand + duty 台詞 + 350ms 後右側值日生面板 ──
  {
    await clickNav('btnStudents');
    const s = await snap();
    const dutyText = NAV_JSON.lines.duty.tw;
    const fig = figureRect(s);
    const navBubble = overlap(s.nav, s.bubble), navFig = overlap(s.nav, fig);
    const panelBubble = overlap(s.panelFrame, s.bubble), panelFig = overlap(s.panelFrame, fig);
    check('2. 點 #btnStudents → 彩奈 Stand、台詞=duty、約 350ms 後 #sidePanel.open、面板不與泡泡／立繪相交',
      /Stand/.test(s.wpState?.name || '') && s.bubbleText === dutyText && s.openPanelId === 'sidePanel'
      && !!s.panelFrame && s.panelFrame.w > 100 && s.panelFrame.h > 100
      && !navBubble && !navFig && !panelBubble && !panelFig,
      { state: s.wpState, bubbleText: s.bubbleText, expect: dutyText, dtype: s.bubbleDtype, openPanel: s.openPanelId,
        nav: s.nav, bubble: s.bubble, figure: fig, panelFrame: s.panelFrame,
        navBubble, navFig, panelBubble, panelFig });
    // 2b（2026-12-27）：Stand 時立繪（standee）可見，且主骨架只剩背景 11 槽
    // （Stand 的 idleTracks 是 Dummy：無 AttachmentTimeline → setup pose 只有 11 個背景 slot）
    const standeeVis = !!(s.standee && s.standee.visible === true);
    const mainAttached = s.wpVisible ? s.wpVisible.attached : null;
    check('2b. Stand：立繪（standee）可見，主骨架只剩背景 11 槽', standeeVis && mainAttached === 11,
      { standeeVisible: standeeVis, standee: s.standee ? { visible: s.standee.visible, attached: s.standee.attached, t0: s.standee.t0 } : null,
        mainAttached, wpVisible: s.wpVisible });
    // 2c（2026-12-27）：body.home 且 #sidePanel.open 時，值日生面板不得把整個背景糊掉、也不得攔截面板以外的點擊：
    //  (i) getComputedStyle(#sidePanel).backdropFilter === 'none'（index.html:175 的 blur(10px) 在 UI 2.0 改成
    //      inset:0 全螢幕容器後沒清 → 全視窗被糊；首頁由 body.home #sidePanel.open 設 none）
    //  (ii) 導覽列中心的 elementFromPoint 不是 #sidePanel 的子孫（且要命中導覽列本身或其子孫）
    //  (iii) 彩奈可點區（figureRect：bodyTouch 四角）中心的 elementFromPoint 是 canvas
    //        （中心 y 常超出視窗——立繪延伸到畫面下 → 夾到視窗內 vh−20）
    const figCx = fig ? Math.round((fig.x0 + fig.x1) / 2) : null;
    const figCy = fig ? Math.round(Math.min((fig.y0 + fig.y1) / 2, s.vh - 20)) : null;
    const modalFx = await js(`(() => {
      const sp = document.getElementById('sidePanel');
      if (!sp || !sp.classList.contains('open')) return null;
      const cs = getComputedStyle(sp);
      const nav = document.getElementById('navBar');
      const nr = nav ? nav.getBoundingClientRect() : null;
      const nx = nr ? nr.left + nr.width / 2 : null, ny = nr ? nr.top + nr.height / 2 : null;
      const navHit = nx != null ? document.elementFromPoint(nx, ny) : null;
      const figHit = (${figCx} != null && ${figCy} != null) ? document.elementFromPoint(${figCx}, ${figCy}) : null;
      return {
        homeClass: document.body.classList.contains('home'),
        backdropFilter: cs.backdropFilter,
        webkitBackdropFilter: cs.webkitBackdropFilter || null,
        sidePanelPointerEvents: cs.pointerEvents,
        navCenter: nr ? [Math.round(nx), Math.round(ny)] : null,
        navHit: navHit ? (navHit.id || navHit.tagName) : null,
        navHitInSidePanel: !!(navHit && sp.contains(navHit)),
        navHitIsNav: !!(navHit && nav && (navHit === nav || nav.contains(navHit))),
        figPoint: [${figCx}, ${figCy}],
        figHit: figHit ? figHit.tagName : null,
        figHitId: figHit ? (figHit.id || null) : null,
        figHitInSidePanel: !!(figHit && sp.contains(figHit)),
      };
    })()`).catch(() => null);
    console.log(`[home-nav] MODAL-FX ${JSON.stringify(modalFx)}`);
    check('2c. 首頁 #sidePanel.open：#sidePanel backdropFilter=none、導覽列中心 elementFromPoint 不是 #sidePanel 子孫、彩奈可點區中心 elementFromPoint 是 canvas',
      !!modalFx && modalFx.homeClass === true && modalFx.backdropFilter === 'none'
      && modalFx.navHitInSidePanel === false && modalFx.navHitIsNav === true
      && modalFx.figHit === 'CANVAS' && modalFx.figHitInSidePanel === false,
      modalFx);
    // ── 2d／2e／2f（2026-12-27 複核回報）：首頁一次只開一個面板（互斥）＋同一導覽項再點＝關閉 ──
    // 每一步都走 clickNav（內含等 .sp-frame 進場動畫跑完）再量；印出面板的 .open 狀態。
    const fmtOpen = (o) => `sidePanel=${o.sidePanel} rankPanel=${o.rankPanel} exportPanel=${o.exportPanel} settingsPanel=${o.settingsPanel}`;
    // 2d：值日生（#sidePanel）開著 → 點「人氣排行」→ #sidePanel 關、#rankPanel 開（台詞換成 rank）
    await clickNav('btnCtlRank');
    const p2d = await panelOpen();
    const s2d = await snap();
    console.log(`[home-nav] PANEL-OPEN 2d ${fmtOpen(p2d)} bubble=${JSON.stringify(s2d.bubbleText)}`);
    check('2d. 值日生開著 → 點 #btnCtlRank：#sidePanel 不是 .open、#rankPanel 是 .open（台詞換成 rank）',
      p2d.sidePanel === false && p2d.rankPanel === true && s2d.bubbleText === NAV_JSON.lines.rank.tw,
      { panels: p2d, bubbleText: s2d.bubbleText, expect: NAV_JSON.lines.rank.tw });
    // 2e：回到值日生開著（點 #btnStudents：rankPanel 開著 → 先關它、再開 #sidePanel）→ 點「匯出影片」
    await clickNav('btnStudents');
    const p2ePre = await panelOpen();
    await clickNav('btnCtlExport');
    const p2e = await panelOpen();
    const s2e = await snap();
    console.log(`[home-nav] PANEL-OPEN 2e pre(${fmtOpen(p2ePre)}) → ${fmtOpen(p2e)} bubble=${JSON.stringify(s2e.bubbleText)}`);
    check('2e. 值日生開著 → 點 #btnCtlExport：#sidePanel 不是 .open、#exportPanel 是 .open（台詞換成 export）',
      p2ePre.sidePanel === true && p2ePre.rankPanel === false
      && p2e.sidePanel === false && p2e.exportPanel === true && s2e.bubbleText === NAV_JSON.lines.export.tw,
      { pre: p2ePre, panels: p2e, bubbleText: s2e.bubbleText, expect: NAV_JSON.lines.export.tw });
    // 2f：「人氣排行」開著 → 再點 #btnCtlRank → 關閉；不重播台詞（__wpLog 的 navSay/rank 筆數不變）
    await clickNav('btnCtlRank');            // exportPanel 開著 → 先關它、再開 #rankPanel
    const p2fPre = await panelOpen();
    const rankSays0 = await js(`(window.__wpLog || []).filter((e) => e.tag === 'navSay' && e.key === 'rank').length`).catch(() => -1);
    await clickNav('btnCtlRank');            // 同一項再點 → toggle 關閉（本次沒有面板會開，clickNav 的等動畫會等到上限才返回）
    const p2f = await panelOpen();
    const rankSays1 = await js(`(window.__wpLog || []).filter((e) => e.tag === 'navSay' && e.key === 'rank').length`).catch(() => -2);
    console.log(`[home-nav] PANEL-OPEN 2f pre(${fmtOpen(p2fPre)}) → ${fmtOpen(p2f)} rankNavSay=${rankSays0}->${rankSays1}`);
    check('2f. #rankPanel 開著 → 再點 #btnCtlRank：#rankPanel 不是 .open（不重播台詞：navSay/rank 筆數不變）',
      p2fPre.rankPanel === true && p2fPre.exportPanel === false
      && p2f.rankPanel === false && p2f.sidePanel === false && p2f.exportPanel === false
      && rankSays0 >= 1 && rankSays1 === rankSays0,
      { pre: p2fPre, panels: p2f, rankNavSay: [rankSays0, rankSays1] });
    await closePanels();

    // ── 2g（2026-12-30 U3 修正）：導覽面板立刻收合 → 立即解除操作鎖定、清計時器、立繪可點 ──
    // 點 #btnStudents → 導覽台詞＋350ms 開 #sidePanel（此時 wpDialogBusy=true，原本要等 2200ms
    // holdTimer 才解鎖）；面板一開立刻再點 #btnStudents（同項 toggle 收合）→ 必須立即
    // wpDialogBusy=false、泡泡收、計時器從 wpFxTimers 移除，且期間點立繪 bodyTouch 會觸發
    // wpStandBodyTouch（log standTouch；被 wpDialogBusy 擋住時不會出現）。
    {
      await closePanels();
      const baseTimers = await js(`window.ba_debug.wpProbe().wpTimers`).catch(() => null);
      await js(`document.getElementById('btnStudents')?.click(); true`);
      const opened = await waitFor(async () => ((await panelOpen()).sidePanel ? true : null), 2500, 30);
      await sleep(40);   // 面板剛開（t≈390ms，遠小於 2200ms：泡泡仍在、wpDialogBusy 仍 true）
      const before = await js(`(() => { const p = window.ba_debug.wpProbe(); return { dialogBusy: p.dialogBusy, bubble: !!p.bubble, timers: p.wpTimers, panel: document.getElementById('sidePanel')?.classList.contains('open') }; })()`);
      await js(`document.getElementById('btnStudents')?.click(); true`);
      await sleep(60);
      const afterClose = await js(`(() => { const p = window.ba_debug.wpProbe(); return { dialogBusy: p.dialogBusy, bubble: !!p.bubble, timers: p.wpTimers, panel: document.getElementById('sidePanel')?.classList.contains('open') }; })()`);
      const bubbleGone = await waitFor(async () => js(`!document.getElementById('chatDialog')?.classList.contains('show')`), 900, 50);
      // 立繪可點：真實 pointer 事件點 bodyTouch 中心（wpStandBodyTouch：if (wpDialogBusy) return false）
      const bodyTouch = await js(`(() => { const s = window.ba_debug.wpProbe().standee; return s && s.bodyTouch ? s.bodyTouch : null; })()`);
      let standTouchEv = null;
      if (bodyTouch && bodyTouch.length >= 4) {
        const xs = bodyTouch.map((p) => p.x), ys = bodyTouch.map((p) => p.y);
        const bx = Math.max(10, Math.min(W - 10, (Math.min(...xs) + Math.max(...xs)) / 2));
        const by = Math.max(10, Math.min(H - 10, (Math.min(...ys) + Math.max(...ys)) / 2));
        await js(`(() => {
          const c = document.querySelector('canvas');
          const o = { bubbles: true, clientX: ${bx}, clientY: ${by}, pointerId: 11, pointerType: 'mouse', button: 0, buttons: 1 };
          c.dispatchEvent(new PointerEvent('pointerdown', o));
          setTimeout(() => window.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })), 30);
          return true;
        })()`).catch(() => {});
        standTouchEv = await waitFor(async () => {
          const logs = await js(`(window.__wpLog || []).slice(-20)`).catch(() => []);
          return logs.find((e) => e.tag === 'standTouch') || null;
        }, 1800, 60);
      }
      check('2g. 導覽面板立刻收合（同項 toggle）：wpDialogBusy 立即解除、泡泡收、計時器從 wpFxTimers 清除、立繪 bodyTouch 可點',
        opened === true && before.panel === true && before.dialogBusy === true
        && afterClose.panel === false && afterClose.dialogBusy === false
        && afterClose.timers === baseTimers && !!bubbleGone && !!standTouchEv,
        { opened, before, afterClose, baseTimers, bubbleGone, standTouch: standTouchEv && { cat: standTouchEv.cat, t: standTouchEv.t } });
    }
  }

  // ── 3. 點設定齒輪／排行／桌布各自開對應面板／分頁，台詞正確 ──
  {
    await clickNav('btnCtlSettings');
    const a = await snap();
    check('3a. 點 #btnCtlSettings → Stand、台詞=settings、設定面板開啟',
      /Stand/.test(a.wpState?.name || '') && a.bubbleText === NAV_JSON.lines.settings.tw && a.openPanelId === 'settingsPanel',
      { state: a.wpState, bubbleText: a.bubbleText, expect: NAV_JSON.lines.settings.tw, openPanel: a.openPanelId });
    await closePanels();
  }
  {
    await clickNav('btnCtlRank');
    const a = await snap();
    check('3b. 點 #btnCtlRank → Stand、台詞=rank、排行面板開啟',
      /Stand/.test(a.wpState?.name || '') && a.bubbleText === NAV_JSON.lines.rank.tw && a.openPanelId === 'rankPanel',
      { state: a.wpState, bubbleText: a.bubbleText, expect: NAV_JSON.lines.rank.tw, openPanel: a.openPanelId });
    await closePanels();
  }
  {
    await clickNav('btnWallpaper');
    const a = await snap();
    check('3c. 點 #btnWallpaper（Electron）→ Stand、台詞=wallpaper、設定面板桌布分頁',
      /Stand/.test(a.wpState?.name || '') && a.bubbleText === NAV_JSON.lines.wallpaper.tw
      && a.openPanelId === 'settingsPanel' && a.setTabWallShown,
      { state: a.wpState, bubbleText: a.bubbleText, expect: NAV_JSON.lines.wallpaper.tw, openPanel: a.openPanelId, setTabWallShown: a.setTabWallShown });
    await closePanels();
  }

  // ── 7. 五種尺寸的矩形相交量測（量完回復 1920×1040）──
  // 泡泡+立繪+導覽列同幀量一次（按值日生讓泡泡出現，立刻關掉待開面板），
  // 再開值日生面板量「面板左緣 vs 立繪右緣／泡泡右緣」。
  const sizes = [[1920, 1040], [1920, 1080], [1280, 720], [1024, 768], [430, 932]];
  for (const [sw, sh] of sizes) {
    const vpOk = await setViewport(sw, sh);
    await sleep(450);
    await closePanels();
    await js(`document.getElementById('btnStudents')?.click(); true`);
    await sleep(120);                 // wpNavSay 已顯示泡泡，350ms 面板排程尚未觸發
    await holdNavPanel();
    const sb = await snap();          // 同幀：導覽列 vs 泡泡 vs 立繪
    const fig = figureRect(sb);
    const navBubble = overlap(sb.nav, sb.bubble), navFig = overlap(sb.nav, fig);
    // 2026-12-27（首頁互斥 toggle 後）：#sidePanel 已開時再點 #btnStudents 會把它關掉 →
    // 不再盲點第二次：holdNavPanel() 只摘 .open class，第一次點的 350ms 排程仍會把 #sidePanel 打開
    // → 等它開＋等 .sp-frame 進場動畫跑完；真的沒開（例如排程已被取消）才補點一次（同項 toggle 語意）。
    const opened7 = await waitFor(async () => ((await panelOpen()).sidePanel ? true : null), 2500, 100);
    if (!opened7) await clickNav('btnStudents');
    await waitPanelAnim();
    const sp = await snap();
    const panelBubble = overlap(sp.panelFrame, sb.bubble), panelFig = overlap(sp.panelFrame, fig);
    const figRight = fig ? r2(fig.x1) : null, bubbleRight = sb.bubble ? r2(sb.bubble.x1) : null;
    const panelLeft = sp.panelFrame ? r2(sp.panelFrame.x0) : null;
    console.log(`[home-nav] SIZE ${sw}x${sh} inner=${sb.vw}x${sb.vh} nav=${JSON.stringify(sb.nav)} bubble=${JSON.stringify(sb.bubble)} figure=${JSON.stringify(fig)} panel=${JSON.stringify(sp.panelFrame)}`);
    console.log(`[home-nav] SIZE ${sw}x${sh} intersects nav/bubble=${navBubble} nav/figure=${navFig} panel/bubble=${panelBubble} panel/figure=${panelFig} | panelLeft=${panelLeft} figureRight=${figRight} bubbleRight=${bubbleRight}`);
    // 2026-12-27：拿掉 narrow（sw<=1120）對面板的豁免——「窄窗置中逃生閥」已從 index.html 移除，
    // 所有寬度都靠右開面板（1024×768：面板左緣 445.4 > 立繪右緣 393.9 > 泡泡右緣…實測見下方 log；
    // 430×932：面板左緣 187.05 > 泡泡 x1 167.7 > 立繪 x1 165.4），面板不壓泡泡／立繪每個尺寸都要成立。
    check(`7. ${sw}×${sh} 矩形量測：導覽列不壓泡泡／立繪、右開面板不壓泡泡／立繪`,
      vpOk && sb.vw === sw && sb.vh === sh && sp.vw === sw && sp.vh === sh
      && !!sb.nav && !!sb.bubble && !!fig && !!sp.panelFrame
      && sp.panelFrame.w > 100 && sp.panelFrame.h > 100
      && !navBubble && !navFig && !panelBubble && !panelFig && panelLeft >= figRight,
      { navBubble, navFig, panelBubble, panelFig, panelLeft, figureRight: figRight, bubbleRight: bubbleRight });
    await closePanels();
  }
  await clearViewport();
  await sleep(450);

  // ── 4. 進入一般廳 → #btnHome 可見、body.home 不存在；點 #btnHome 回 Arona_home ──
  {
    await js(`window.ba_debug.selectLobby('Hanako_home'); true`);
    const inHall = await waitFor(async () => {
      const s = await snap();
      return s.lobby === 'Hanako_home' && !s.fadeOn ? s : null;
    }, 90000, 400).catch(() => null);
    const s = await snap();
    const m = Object.fromEntries(s.navItems.map((x) => [x.id, x.vis]));
    check('4a. 一般廳：#btnHome 可見、body.home 不存在',
      !!inHall && s.lobby === 'Hanako_home' && m.btnHome === true && !s.homeClass && !s.fadeOn,
      { lobby: s.lobby, btnHome: m.btnHome, homeClass: s.homeClass, fadeOn: s.fadeOn });
    await clickNav('btnHome');
    const back = await waitFor(async () => {
      const s2 = await snap();
      return s2.lobby === 'Arona_home' && s2.homeClass && !s2.fadeOn ? s2 : null;
    }, 90000, 400).catch(() => null);
    check('4b. 點 #btnHome → 回 Arona_home 且 body.home 回來', !!back,
      { lobby: back?.lobby, homeClass: back?.homeClass });
    if (!back) return finish(4, '回到首頁失敗');
  }

  // ── 5. recording 與 wallpaperMode 下 #navBar 不可見 ──
  {
    await js(`document.body.classList.add('recording'); true`);
    await sleep(250);
    const rec = await snap();
    await js(`document.body.classList.remove('recording'); document.body.classList.add('wallpaperMode'); true`);
    await sleep(250);
    const wp = await snap();
    await js(`document.body.classList.remove('wallpaperMode'); true`);
    check('5. body.recording 與 body.wallpaperMode 下 #navBar 不可見',
      rec.navVis === false && wp.navVis === false,
      { recordingNavVis: rec.navVis, wallpaperNavVis: wp.navVis });
  }

  finish(0);
} catch (e) {
  console.error('[home-nav] STAGE ERROR', e && (e.stack || e));
  finish(9);
}
});
}
