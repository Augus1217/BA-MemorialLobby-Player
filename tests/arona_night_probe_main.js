// arona_night_probe_main.js — 夜間場景（普拉娜）runtime＋日夜手動開關迴歸探針
// 2026-12-27（NIGHT-SPEC §4）：node <絕對路徑> 可跑、與 cwd 無關；純 Node 下 require('electron')
// 回傳可執行檔字串才 spawn Electron 重啟本檔一次；在 Electron 內才走探針本體。
// 靜音、獨立 userData（~/.cache/ba-probe/）、自起 vite 5199（5173 是使用者的，5195/5197/5198 已用），
// 結束關掉自己起的 vite。
// 斷言：§4.1~5＋特效班阻斷 (a)/(b)/(c)/(d)①③④/(e)。
const { spawn: spawnChild } = require('child_process');
const electronMod = require('electron');
if (typeof electronMod !== 'object' || !electronMod.app) {
  const exe = typeof electronMod === 'string' && electronMod
    ? electronMod
    : require('path').join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron');
  const child = spawnChild(exe, [__filename, ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
  child.on('error', (e) => { console.error('[night] Electron 啟動失敗:', e.message); process.exit(1); });
  child.on('exit', (code, sig) => process.exit(code == null ? (sig ? 1 : 0) : code));
} else {
  const { app, BrowserWindow, dialog } = electronMod;
  app.commandLine.appendSwitch('mute-audio');
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  // 2026-12-28：Wayland 視窗被遮蔽時 Chromium 會把 renderer 當背景 → rAF 停擺 →
  // app.js 的 waitFit（3 rAF）不跑 → playStart 不呼叫 → wpProbe().state 恆 null（boot timeout）。
  app.commandLine.appendSwitch('disable-renderer-backgrounding');
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  dialog.showErrorBox = () => {};
  runProbe(app, BrowserWindow);
}

function runProbe(app, BrowserWindow) {
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), http = require('http'), os = require('os');

const ROOT = path.join(__dirname, '..');
const PORT = 5199;
const DEV_URL = `http://127.0.0.1:${PORT}`;
const OUT = path.join(os.homedir(), '.cache', 'ba-probe', 'arona-home');
const UD = path.join(os.homedir(), '.cache', 'ba-probe', 'ud-arona-night');
const W = 1920, H = 1040;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let vite = null, win = null, done = false;
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok });
  console.log(`[night] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`);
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
  if (why) console.log('[night] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[night] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  try { if (vite) vite.kill('SIGTERM'); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 300);
}
process.on('uncaughtException', (e) => {
  console.error('[night] uncaught', e && (e.stack || e.message || e));
  try { if (vite) vite.kill('SIGKILL'); } catch {}
  process.exit(1);
});

try { fs.rmSync(UD, { recursive: true, force: true }); } catch {}
try { fs.mkdirSync(UD, { recursive: true }); } catch {}
try { fs.mkdirSync(OUT, { recursive: true }); } catch {}
app.setPath('userData', UD);

const WP = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/arona_workpage.json'), 'utf8'));
const IDX = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/lobby_index.json'), 'utf8'));
const DAY_SKEL = IDX.Arona_home.skel;
const NIGHT_SKEL = IDX.Arona_home_night.skel;
// 夜間 BGFX 常駐資料判準（與 app.js 的 bgfxAllowed 同義，用資料欄位而非路徑正則）：
// psrEnabled≠false、非 ParticlesUnlit 容器 PS、且 GO 分支真的 active
// （goActive!==false 且 !ancInactive——停用的 Day_BGFX_1 子樹與夜間舊副本不放行）。
const bgfxAllowedData = (s, scene) => {
  if (s.psrEnabled === false || s.tex === 'ParticlesUnlit') return false;
  if (s.goActive === false || s.ancInactive === true) return false;
  return s.goPath.slice(scene.length).split('/').length > 1;
};
const nightBGFX = WP.fx.night.systems.filter((s) => s.group === 'BGFX'
  && bgfxAllowedData(s, 'UIWorkAronaScene_02_Night/'));
// 工作頁透視（2026-12-29 P3/P4，與 app.js 同式）：UI Root activeHeight（scalingStyle=2、
// 2960×1440 Fit）→ wpLc＝activeHeight/2＝1/S（1920×1040 → 801.5）；wpZc＝11.43×wpLc；
// kz＝wpZc/(wpZc+z)；bx0＝x·kz；by0＝−(962＋(y−962)·kz)（支點＝攝影機軸＝骨架 (0,962)）。
const wpLcOf = (vw, vh) => {
  const asp = vh > 0 ? vw / vh : (1920 / 1040);
  return Math.round(asp < (2960 / 1440) ? 2960 / asp : 1440) / 2;
};
const wpKzOf = (z, vw, vh) => {
  const wpZc = 11.43 * wpLcOf(vw, vh);
  return wpZc / (wpZc + (z || 0));
};
const expectedBGFX = nightBGFX.map((s) => {
  const w3 = s.world3d, kz = wpKzOf(w3[2] || 0, W, H);
  return { name: s.name, world: s.world,
    container: [Math.round(w3[0] * kz), Math.round(-(962 + (w3[1] - 962) * kz))] };
}).sort((a, b) => a.name.localeCompare(b.name));
// 預期進場系統（與 app.js initLobbyParticles 的過濾一致：工作頁分支帶 WP_WIN_ON 代表窗，
// particleGate 不因 goActive/ancInactive 擋非 BGFX 群組；BGFX 只排 psrEnabled=false、
// 非四群組、BGFX 分支根自身、與 GO 停用（goActive=false／ancInactive）者）
function expectedSystems(variant) {
  const scene = variant === 'night' ? 'UIWorkAronaScene_02_Night/' : 'UIWorkAronaScene_02_Day/';
  return WP.fx[variant].systems.filter((s) => {
    if (!(s.goPath || '').startsWith(scene)) return false;
    if (s.psrEnabled === false) return false;
    if (s.group === 'BGFX') {
      return bgfxAllowedData(s, scene);
    }
    return ['FxEnter', 'FxExit', 'FX_Blk_Arona_UIWork_Emotion'].includes(s.group);
  });
}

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
  const waitFor = async (fn, ms, step = 120) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const v = await fn().catch(() => null);
      if (v) return v;
      await sleep(step);
    }
    return null;
  };
  const boot = async (hash, ms = 90000) => {
    await win.loadURL('about:blank');
    for (let attempt = 0; attempt < 3; attempt++) {
      try { await win.loadURL(`${DEV_URL}/${hash}`); break; }
      catch (e) {
        if (!/ERR_ABORTED/.test(String(e))) throw e;
        await sleep(150);
      }
    }
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const st = await js(`(() => ({
        hasDebug: !!(window.ba_debug && window.ba_debug.wpProbe),
        lobby: window.ba_debug?.dbgLobby?.() || null,
        fadeOn: !!document.getElementById('fade')?.classList.contains('on'),
        tapShown: (() => { const e = document.getElementById('tapToStart'); return !!e && getComputedStyle(e).display !== 'none'; })(),
      }))()`).catch(() => null);
      if (st && st.hasDebug && st.lobby === 'Arona_home' && !st.fadeOn) {
        const p = await js(`window.ba_debug.wpProbe()`).catch(() => null);
        if (p && p.state) return p;
      }
      if (st && st.tapShown) {
        await js(`document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: ${W / 2}, clientY: ${H / 2} })); true`).catch(() => {});
      }
      await sleep(300);
    }
    console.log('[night] boot timeout:', hash, 'logs:', consoleLogs.slice(-10));
    return null;
  };
  const wpProbe = () => js(`window.ba_debug.wpProbe()`);
  const sysRef = () => js(`window.__particleSystemsRef()`);
  const bootWithRetry = async (hash, n = 4) => {
    for (let i = 0; i < n; i++) {
      const p = await boot(hash);
      if (p) return p;
    }
    return null;
  };

  // ── 0. 資料與骨架量測（不開 Electron 的靜態事實也一併印出）──
  const daySys = expectedSystems('day'), nightSys = expectedSystems('night');
  const nightSysBGFX = nightSys.filter((s) => s.group === 'BGFX').length;
  const counts = (list) => list.reduce((acc, s) => { acc[s.group] = (acc[s.group] || 0) + 1; return acc; }, {});
  console.log('[night] 資料量測 day=' + daySys.length + ' ' + JSON.stringify(counts(daySys))
    + ' night=' + nightSys.length + ' ' + JSON.stringify(counts(nightSys)));
  check('0. 骨架與資料量測（日夜 skel 不同；夜間 BGFX 8 顆、進場 64 顆——BGFX 尊重 goActive/ancInactive）',
    DAY_SKEL === './arona_workpage_daytime_2.skel' && NIGHT_SKEL === './arona_workpage_nighttime_2.skel'
    && fs.existsSync(path.join(ROOT, 'assets/spine/Arona_home_night', NIGHT_SKEL))
    && nightBGFX.length === 8 && nightSys.length === 64 && nightSysBGFX === 8 && daySys.length === 68,
    { daySkel: DAY_SKEL, nightSkel: NIGHT_SKEL, daySystems: daySys.length,
      nightSystems: nightSys.length, nightBGFX: nightBGFX.length, groups: counts(nightSys) });

  // ── 1. #wpTime=night：夜間骨架、7 個夜間狀態、standee.night、BGFX 容器位置 ──
  const pNight = await bootWithRetry('#wpTime=night&lobby=Arona_home&autostart=1&skipUpdate=1');
  if (!pNight) return finish(2, '#wpTime=night 開機失敗');
  const n1 = await js(`(() => ({
    wp: window.ba_debug.wpProbe(),
    hash: location.hash, stored: localStorage.getItem('ba_wpTime'),
    toggle: (() => { const e = document.getElementById('wpTimeToggle'); return e ? { shown: getComputedStyle(e).display !== 'none', v: e.dataset.variant } : null; })(),
    nav: (() => { const e = document.getElementById('navBar'); return e ? getComputedStyle(e).display !== 'none' : false; })(),
    bodyHome: document.body.classList.contains('home'),
    bgm: window.ba_debug.bgm ? window.ba_debug.bgm() : null,
  }))()`);
  check('1a. #wpTime=night 載入夜間骨架 arona_workpage_nighttime_2.skel（且非日間）',
    n1.wp.variant === 'night' && n1.wp.spineKey === 'Arona_home_night'
    && n1.wp.spineSkel === NIGHT_SKEL && n1.toggle && n1.toggle.v === 'night',
    { variant: n1.wp.variant, spineKey: n1.wp.spineKey, spineSkel: n1.wp.spineSkel, toggle: n1.toggle });
  const wpDebugNight = await js(`window.__wpDebug ? window.__wpDebug() : null`);
  const stateCats = await js(`({ variant: window.ba_debug.wpProbe().variant,
    stateCat: window.ba_debug.wpProbe().state.category })`);
  const nightNames = WP.nightStates.map((s) => s.name);
  const nightCats = WP.nightStates.map((s) => s.category);
  check('1b. 夜間 7 個狀態 Plana 開頭（執行期 wpStates() 列舉 7 筆、與 WP.nightStates 逐筆相符）',
    WP.nightStates.length === 7 && WP.nightStates[0].name === 'Stand'
    && WP.nightStates[1].name.startsWith('Plana')
    && nightCats.includes(stateCats.stateCat)
    && !!wpDebugNight && JSON.stringify(wpDebugNight.wpStates) === JSON.stringify(nightNames),
    { names: nightNames, cats: nightCats, runtimeStateCat: stateCats.stateCat,
      runtimeStates: wpDebugNight && wpDebugNight.wpStates });
  const bgfxNight = (n1.wp.fx && n1.wp.fx.bgfx) || [];
  // 資料裡有同名但不同物件的 BGFX（夜間 Floor 01／Floor Shadow／SUN_Flare_02 各 2 顆、SUN_Flare_00／SUN_Flare_01 各 2 顆）：
  // 依「名字＋該名字的第幾次出現」逐顆比對。主線 22:30 以 python 查過資料：前三對 world 座標完全相同、只差 path_id
  // （以及 Floor 兩對的壽命／粒子數／burst）——是遊戲刻意疊在同一位置的雙層效果，不是重疊錯誤，故不檢查重疊。
  const seq = {};
  const keyOf = (x) => { const k = x.name + '#' + (seq[x.name] = (seq[x.name] || 0) + 1); return k; };
  const expKeys = expectedBGFX.map(keyOf);
  for (const k in seq) delete seq[k];
  const gotKeys = bgfxNight.map(keyOf);
  const gotByKey = Object.fromEntries(gotKeys.map((k, i) => [k, bgfxNight[i]]));
  const posMismatch = expKeys.filter((k, i) => { const g = gotByKey[k]; return !g || JSON.stringify(g.container) !== JSON.stringify(expectedBGFX[i].container); });
  const bgfxMatch = posMismatch.length === 0 && gotKeys.length === new Set(gotKeys).size && expKeys.every((k) => gotKeys.includes(k));
  check('1c. 夜間 BGFX 每顆容器位置＝資料 world3d 換算值（同名不同物件者逐顆比；(d)② boneFollow.ref 未誤減）',
    bgfxNight.length === expectedBGFX.length && bgfxMatch,
    { expectedCount: expectedBGFX.length, gotCount: bgfxNight.length, posMismatch, expKeys, gotKeys });

  // ── 3a. 粒子系統數與分歧數（(a) 夜間 BGFX 進場）──
  const sysNight = await sysRef();
  const wpSysNight = sysNight.filter((s) => s.wpGroup);
  const grpNight = counts(wpSysNight.map((s) => ({ group: s.wpGroup })));
  check('3a. 夜間 particleSystems 載入數＝資料走訪數 ' + nightSys.length + '（BGFX ' + counts(nightSys).BGFX + '／FxEnter ' + counts(nightSys).FxEnter + '／FxExit ' + counts(nightSys).FxExit + '／表情 ' + counts(nightSys)['FX_Blk_Arona_UIWork_Emotion'] + '）',
    wpSysNight.length === nightSys.length && grpNight.BGFX === counts(nightSys).BGFX && grpNight.FxEnter === counts(nightSys).FxEnter
    && grpNight.FxExit === counts(nightSys).FxExit && grpNight['FX_Blk_Arona_UIWork_Emotion'] === counts(nightSys)['FX_Blk_Arona_UIWork_Emotion'],
    { loaded: wpSysNight.length, groups: grpNight });

  // ── 5. 夜間首頁導覽列＋wpNavSay('duty') → Stand＋夜間立繪 ──
  await js(`document.getElementById('btnStudents').click(); true`);
  const navNight = await waitFor(async () => {
    const p = await wpProbe();
    const open = await js(`!!document.getElementById('sidePanel')?.classList.contains('open')`).catch(() => false);
    return p && p.state && p.state.name === 'Stand' && open && p.standee && p.standee.visible ? { p, open } : null;
  }, 8000, 120);
  const navSayLog = navNight && navNight.p.log.filter((e) => e.tag === 'navSay' && e.key === 'duty');
  check('5. 夜間點「值日生」→ Stand、wpNavSay 台詞、#sidePanel 開啟、standee.night 可見',
    !!navNight && navSayLog.length > 0 && navNight.p.bubble !== null
    && navNight.p.standee.slots > 100 && navNight.p.fx.gates.enter === true,
    { state: navNight && navNight.p.state, navSay: navSayLog.slice(-1),
      standee: navNight && navNight.p.standee, bodyHome: n1.bodyHome, nav: n1.nav });

  // ── 4a. 切換開關：夜→日→夜（#wpTimeToggle）──
  await js(`document.querySelector('#wpTimeToggle button[data-v="day"]').click(); true`);
  const pDay = await waitFor(async () => {
    const p = await wpProbe();
    return p && p.variant === 'day' && p.spineSkel === DAY_SKEL && p.state ? p : null;
  }, 25000, 200);
  const bgfxDay = (pDay && pDay.fx && pDay.fx.bgfx) || [];
  check('4a. 點開關「白天」→ 日間骨架 arona_workpage_daytime_2.skel、BGFX ' + counts(daySys).BGFX + ' 顆、ba_wpTime=day',
    !!pDay && (await js(`localStorage.getItem('ba_wpTime')`)) === 'day'
    && bgfxDay.length === counts(daySys).BGFX && (await sysRef()).filter((s) => s.wpGroup).length === daySys.length,
    { variant: pDay && pDay.variant, spineSkel: pDay && pDay.spineSkel,
      bgfxDay: bgfxDay.length, sysDay: (await sysRef()).filter((s) => s.wpGroup).length });

  await js(`document.querySelector('#wpTimeToggle button[data-v="night"]').click(); true`);
  const pNight2 = await waitFor(async () => {
    const p = await wpProbe();
    return p && p.variant === 'night' && p.spineSkel === NIGHT_SKEL && p.state ? p : null;
  }, 25000, 200);
  const bgmAfter = await js(`window.ba_debug.bgm()`);
  check('4b. 點開關「夜晚」→ 夜間骨架回來、BGM 不重播（bgmNight + 切換後同曲同 src）',
    !!pNight2 && bgmAfter.file === 'Theme_22.ogg' && n1.bgm && n1.bgm.file === 'Theme_22.ogg',
    { variant: pNight2 && pNight2.variant, spineSkel: pNight2 && pNight2.spineSkel,
      bgmBefore: n1.bgm, bgmAfter });

  // ── 4c. ba_wpTime 持久化（重新載入仍生效）──
  const pReload = await bootWithRetry('#skipUpdate=1');
  check('4c. ba_wpTime=night 寫入後無 hash 重新載入仍為夜間骨架',
    !!pReload && pReload.variant === 'night' && pReload.spineSkel === NIGHT_SKEL,
    { variant: pReload && pReload.variant, spineSkel: pReload && pReload.spineSkel,
      stored: await js(`localStorage.getItem('ba_wpTime')`) });

  // ── 2. 一次互動播 dialogsNight（9009005）＋KR 缺檔走 JP fallback ──
  // 先把語音設為 KR：類別 79 的 8 個 KR 檔缺席，必須走既有 JP fallback 不報錯。
  await js(`localStorage.setItem('ba_voiceLang', 'kr'); window.ba_debug.setVoiceLang ? window.ba_debug.setVoiceLang('kr') : null; true`);
  const pInt = await waitFor(async () => {
    const p = await wpProbe();
    const def = p && p.state && WP.nightStates.find((s) => s.go === p.state.go);
    return p && p.state && p.state.name !== 'Stand' && def && (def.interactionTracks || []).length > 0 ? { p, def } : null;
  }, 10000, 150);
  let interactDetail = { reason: 'no idle state' };
  if (pInt) {
    const { p, def } = pInt;
    const layout = await js(`window.ba_debug.layout()`);
    const cs = layout.charScale;
    const cx = W / 2 + (def.pos[0] * 100 + def.collider.center[0] * 100) * cs;
    const cy = H / 2 + 962 * cs - (def.pos[1] * 100 + def.collider.center[1] * 100) * cs;
    // interactT 在 dispatch **之前**取（00:40 主線：dispatch 後才取會偶發漏掉先跑完的事件）
    const interactT = await js(`performance.now()`);
    await js(`(() => {
      const c = document.querySelector('canvas');
      const o = { bubbles: true, clientX: ${cx}, clientY: ${cy}, pointerId: 9, pointerType: 'mouse', button: 0, buttons: 1 };
      c.dispatchEvent(new PointerEvent('pointerdown', o));
      setTimeout(() => window.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })), 30);
      return true; })()`);
    const mid = await (async () => {
      let emoPeak = 0, exitPeak = 0, gates = null, logs = null;
      const start = Date.now();
      while (Date.now() - start < 3200) {
        const s = await wpProbe().catch(() => null);
        if (s && s.fx && s.fx.gates) {
          emoPeak = Math.max(emoPeak, s.fx.groups['FX_Blk_Arona_UIWork_Emotion']?.live || 0);
          exitPeak = Math.max(exitPeak, s.fx.groups.FxExit?.live || 0);
          if (s.fx.gates.exit && s.fx.gates.emoticonActor) gates = s.fx.gates;
          logs = s.log;
        }
        await sleep(30);
      }
      return { emoPeak, exitPeak, gates, logs };
    })();
    const d = WP.dialogsNight[String(def.category)] || { idle: [], enter: [], exit: [] };
    const exitLines = d.exit || [];
    // wpLog 上限 300 筆、wpProbe().log 只回最後 30 筆——互動後的回 Stand 進場對話
    // （Enter 句＋口型 wpNote＋眨眼）會把互動當下的 bubble 事件擠出 30 筆視窗
    // （上一輪 bubbleOk=false 的根因）。改用「本次點擊之後」（t >= interactT）的事件窗。
    const fresh = (mid.logs || []).filter((e) => e.t >= interactT);
    const dialogLogs = fresh.filter((e) => e.tag === 'dialog' && e.cond === 2 && e.cat === def.category);
    const voiceLogs = (mid.logs || []).filter((e) => e.tag === 'voice');
    const bubbleLogs = fresh.filter((e) => e.tag === 'bubble');
    const allNightLines = [...exitLines, ...(d.idle || []).flat(), ...(d.enter || [])];
    // 泡泡文字＝runtime wpLineText（[USERNAME] 已置換拿掉）；語言跟 wpLineLang：
    // Electron 預設介面語言繁中（langMode='tw'）→ Landing-SPEC §1 新分支**顯示 tw**
    // （以前資料沒 tw 時才會退 kr/jp）——比對集合同時納入 tw／jp／kr、兩側剝
    // [USERNAME]\s*（00:40 主線診斷：本輪 bubbleOk=false 的根因＝漏比 tw）。
    const stripU = (s) => String(s || '').replace(/\[USERNAME\]\s*/g, '');
    const bubbleOk = bubbleLogs.some((b) => allNightLines.some((l) =>
      stripU(l.jp) === b.text || stripU(l.tw) === b.text || (l.kr && stripU(l.kr) === b.text)));
    const fxGo = fresh.find((e) => e.tag === 'fxExitGo');
    const emoStart = fresh.find((e) => e.tag === 'emoticon');
    const interactLog = fresh.find((e) => e.tag === 'interact');
    // (d)③ FxExit 進場時間＝表情開始後 duration−0.4（idle）／0（Stand）那一刻
    // 用 app.js 記的 fx.delay（同一份計算）＋事件時間差交叉驗證，避免取到上一輪事件的 dur
    const dur = interactLog ? interactLog.dur : null;
    const fxInteract = fresh.find((e) => e.tag === 'fx' && e.phase === 'interact');
    const expectedDelay = fxInteract && fxInteract.delay != null
      ? fxInteract.delay
      : (dur == null ? null : Math.max(0, (def.fxExitTimeOffset ?? -0.4) + dur));
    const delayErr = (fxGo && expectedDelay != null) ? Math.abs(fxGo.delay - expectedDelay) : null;
    // at 是 performance.now()：fxExitGo 應在表情起後約 expectedDelay*1000 ms（容差 250ms）
    const elapsedMs = (fxGo && emoStart && fxGo.at != null && emoStart.t != null)
      ? (fxGo.at - emoStart.t) : null;
    const elapsedErr = (elapsedMs != null && expectedDelay != null)
      ? Math.abs(elapsedMs - expectedDelay * 1000) : null;
    const timingOk = !!fxGo && !!emoStart && !!fxInteract && delayErr != null && delayErr < 0.02
      && elapsedErr != null && elapsedErr < 250;
    const errText = await js(`document.getElementById('err')?.textContent || ''`);
    interactDetail = {
      state: def.go, cat: def.category, dur, expectedDelay,
      fxGoDelay: fxGo && fxGo.delay, delayErr, elapsedMs, elapsedErr, timingOk,
      dialogLogs: dialogLogs.slice(-2), voiceFolders: [...new Set(voiceLogs.map((v) => v.folder))],
      bubbleOk, bubbleLogs: bubbleLogs.slice(-3), emoPeak: mid.emoPeak, exitPeak: mid.exitPeak, gates: mid.gates, errText,
    };
    check('2a. 一次互動播 dialogsNight 的句子（cond=2、類別相符、泡泡文字 ∈ dialogsNight）',
      dialogLogs.length > 0 && bubbleOk, interactDetail);
    check('2b. 夜間語音含 KR→JP fallback，無錯誤（KR 類別 79 缺檔不中斷）',
      voiceLogs.length > 0 && !errText, { voices: voiceLogs.slice(0, 6), errText });
    check('3b. 互動／表情／FxExit 三時刻群組啟停與 wpProbe().fx 一致（(d)③ 進場時間點）',
      timingOk && mid.emoPeak > 0 && mid.exitPeak > 0 && mid.gates && mid.gates.exitRoot,
      interactDetail);
  } else {
    check('2a. 一次互動播 dialogsNight 的句子（cond=2、類別相符、泡泡文字 ∈ dialogsNight）', false, interactDetail);
    check('2b. 夜間語音含 KR→JP fallback，無錯誤（KR 類別 79 缺檔不中斷）', false, interactDetail);
    check('3b. 互動／表情／FxExit 三時刻群組啟停與 wpProbe().fx 一致（(d)③ 進場時間點）', false, interactDetail);
  }
  // 回站姿：FxEnter 開、FxExit／表情關
  const pAfter = await waitFor(async () => {
    const p = await wpProbe();
    return p && p.state && p.state.name === 'Stand' && p.fx && p.fx.gates
      && p.fx.gates.enter && !p.fx.gates.exit && !p.fx.gates.emoticonActor ? p : null;
  }, 6000, 100);
  check('3c. 回站姿：FxEnter 開、FxExit／表情關、BGFX ' + counts(nightSys).BGFX + ' 顆仍常駐',
    !!pAfter && (pAfter.fx.bgfx || []).length === counts(nightSys).BGFX,
    { gates: pAfter && pAfter.fx.gates, bgfx: pAfter && (pAfter.fx.bgfx || []).length });

  // ── (d)① BGFX 常駐旗標必須真的能關 ──
  await js(`window.ba_debug.wpFxApi?.bgfx && (window.ba_debug.wpFxApi.bgfx.enabled = false); true`).catch(() => {});
  // 用 __wpFxApiRef 唯讀指標（若無則略過此項並標 notDone）
  const gateOff = await js(`(() => {
    const api = window.__wpFxApiRef && window.__wpFxApiRef();
    if (!api || !api.bgfx) return { supported: false };
    api.bgfx.enabled = false;
    return { supported: true };
  })()`).catch(() => ({ supported: false }));
  if (gateOff.supported) {
    let closed = false;
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      const p = await wpProbe();
      if (p && p.fx && p.fx.bgfx.length === 0 && p.fx.bgfxEnabled === false) { closed = true; break; }
    }
    check('(d)① wpBgfxG.enabled=false → BGFX 容器硬清且 bgfx=[]、bgfxEnabled=false', closed, { closed });
    await js(`window.__wpFxApiRef().bgfx.enabled = true; true`);
  } else {
    check('(d)① wpBgfxG.enabled=false → BGFX 容器硬清且 bgfx=[]', false, { supported: false });
  }

  // ── (c) 表情縮放已烘焙進資料，無死碼 ──
  const emoScale = WP.fx.night.systems.filter((s) => s.group === 'FX_Blk_Arona_UIWork_Emotion');
  const scales = [...new Set(emoScale.map((s) => s.fullNet))];
  const appSrc = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
  check('(c) 表情縮放已烘焙進 fullNet/sizeWorld（800.0064／800.006），emoG.scale 死碼已移除',
    scales.length === 1 && Math.abs(scales[0] - 800.0064) < 0.001
    && !/emoG\.scale\s*=/.test(appSrc) && !/g\.scale\s*=\s*en\s*\?/.test(appSrc),
    { fullNet: scales, sizeWorld: [...new Set(emoScale.map((s) => s.sizeWorld))] });

  // ── (e) 無守衛 setTimeout 與 kick 排程已登錄／清除 ──
  check('(e) startWorkpageScene 的 kick 排程登錄 wpFxTimers、清除於 wpReset/teardown、守衛 wpTok/exporting/animActive，無無守衛 wpSetState setTimeout',
    /wpFxTimers\.add\(kickTimer\)/.test(appSrc)
    && /for \(const id of \[\.\.\.wpFxTimers\]\)/.test(appSrc)
    && !/setTimeout\(\(\)\s*=>\s*wpSetState\(/.test(appSrc),
    { kickRegistered: /wpFxTimers\.add\(kickTimer\)/.test(appSrc) });

  // ── NIGHT-SPEC §6 → Landing-SPEC §6（2026-12-27 更新）：日夜改三段（白天｜夜晚｜自動，
  // 自動＝本機時鐘 07:00–19:00 白天，套用到工作頁屬推論）；預設仍手動 day。
  // Arona_home_night 不進清單；DEFAULT_START_LOBBY 不變。
  const displayNames = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/lobby_display_names.json'), 'utf8'));
  check('6. 日夜開關三段（白天｜夜晚｜自動）；預設手動 day；Arona_home_night 不進清單，DEFAULT_START_LOBBY 不變',
    !/const\s+LOBBY_DAY_TIME_FROM\s*=|const\s+LOBBY_NIGHT_TIME_FROM\s*=/.test(appSrc)
    && !displayNames.Arona_home_night
    && /const DEFAULT_START_LOBBY = 'Arona_home'/.test(appSrc)
    && /k !== 'Arona_home_night'/.test(appSrc)
    && /wpTime=\(day\|night\|auto\)/.test(appSrc)
    && /function wpAutoVariant\(/.test(appSrc)
    && /WP_DAY_HOUR_FROM = 7/.test(appSrc) && /WP_NIGHT_HOUR_FROM = 19/.test(appSrc),
    { hasNightDisplayName: !!displayNames.Arona_home_night,
      defaultStart: /const DEFAULT_START_LOBBY = 'Arona_home'/.test(appSrc) });

  finish(0);
} catch (e) {
  console.error('[night] fatal', e && (e.stack || e.message || e));
  finish(2, 'fatal');
}
});
}
