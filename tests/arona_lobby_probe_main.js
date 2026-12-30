// arona_lobby_probe_main.js — 「彩奈的大廳」（Arona_home＝遊戲任務畫面的 Arona workpage spine）實機探針
// 2026-12-26 改版：改驗遊戲真值狀態機／語音／BGM（資料：assets/data/arona_workpage.json，
// 由 scripts/install_arona_workpage.py 從 UIWork prefab＋ExcelDB＋BGMUI/BGMDB 抽）。
// 驗證（音訊全程 mute；自起 vite 5195；獨立 userData）：
//  1. 啟動預設大廳＝Arona_home：無 hash 載入（含 localStorage ba_lastLobby 指向別的廳）→ 仍是 Arona_home；
//     明確 #lobby=Hanako_home 仍優先（deep-link 不被蓋掉）
//  2. 渲染：charName＝彩奈；cameraTargetY＝962；charScale＝vw/3000×aspect；無錯誤列；截圖非空白
//  3. 初始狀態機（SpineScenePlayer.OnEnable）：track 0＝Idle_background_00 loop；
//     隨機一個 isIdle state（Sleep/Watch/Sit/AronaSleepSit/AronaSleepPeek/Watering）的 idleTracks 在 track 1/2；
//     Enter 對話（cond=1）＋語音（wpLog）；泡泡文字 ∈ 該 state 類別 enter 台詞
//  4. Idle 對話計時（CoPlayIdleDialog）：≤maxDuration+3s 內出現 cond=0 對話（群組）＋語音
//  5. 點擊（BoxCollider）→ 互動軌（interactionTracks）＋Exit 對話（cond=2）→ 等 duration →
//     state 轉 Stand（類別 12、track1/2＝Dummy）→ 接著播類別 12 Idle 對話
//  6. Stand 再點（collider 停用）→ 不再觸發 interact
//  7. BGM：bgm().file＝Theme_22.ogg 且正在播（BGMUI xxhash32("UIWork")→BGMId 22→Theme_22）
//  8. 切走 Hanako_home：BGM 換掉、無殘留 workpage 軌；切回 Arona_home：track 0 背景＋隨機 idle state 回來
//  9. 選擇值日生彈窗：Arona_home 卡片＝彩奈＋Arona.webp＋可勾選
// 10. 工作頁特效（SPEC §3.2）：fx 資料筆數（Day 78／Night 72）、單一引擎 particleGate 對 Day BGFX
//     四顆的 gate 結果、wpProbe().fx 在「站姿待機／互動中／回站姿」三時刻的作用群組與存活粒子數、
//     切走後 teardown 歸零；粒子開關 ba_particles=0 時一顆不畫
// 11. 靜態守衛：lobby_index／display names／icon_index／arona_workpage.json／app.js／install scripts／語音＋BGM 檔
// 可用 `node /abs/path/arona_lobby_probe_main.js` 或 electron 直接執行：
// 在純 Node 下 require('electron') 回傳可執行檔路徑（字串）⇒ 自動以 Electron 重啟本檔，
// 並原樣轉交退出碼，讓 gate 的「node <絕對路徑>」與 cwd 無關契約同時成立。
const { spawn: spawnChild } = require('child_process');
const electronMod = require('electron');
if (typeof electronMod !== 'object' || !electronMod.app) {
  const exe = typeof electronMod === 'string' && electronMod
    ? electronMod
    : require('path').join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron');
  const child = spawnChild(exe, [__filename, ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
  child.on('error', (e) => { console.error('[arona] Electron 啟動失敗:', e.message); process.exit(1); });
  child.on('exit', (code, sig) => process.exit(code == null ? (sig ? 1 : 0) : code));
} else {
  const { app, BrowserWindow } = electronMod;
  app.commandLine.appendSwitch('mute-audio');
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  runProbe(app, BrowserWindow);
}
function runProbe(app, BrowserWindow) {
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), http = require('http'), os = require('os');

const ROOT = path.join(__dirname, '..');
const PORT = 5195;
const DEV_URL = `http://127.0.0.1:${PORT}`;
const OUT = path.join(os.homedir(), '.cache', 'ba-probe', 'arona-lobby');
const UD = path.join(os.homedir(), '.cache', 'ba-probe', 'ud-arona-lobby');
const W = 1920, H = 1040;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let vite = null, win = null, done = false;
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`[arona] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`); };
function probeVite() { return new Promise((res) => { const r = http.get(`${DEV_URL}/`, { timeout: 1000 }, (x) => { x.destroy(); res(true); }); r.on('error', () => res(false)); }); }
async function ensureVite() {
  if (await probeVite()) return;
  vite = spawn('node', [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('vite timeout')), 25000); vite.stdout.on('data', (d) => { if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); } }); vite.on('exit', (c) => reject(new Error('vite exit ' + c))); });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[arona] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[arona] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  try { if (vite) vite.kill('SIGTERM'); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 300);
}
process.on('uncaughtException', (e) => { console.error('[arona] uncaught', e); try { if (vite) vite.kill('SIGKILL'); } catch {} process.exit(1); });

try { fs.rmSync(UD, { recursive: true, force: true }); } catch {}
try { fs.mkdirSync(UD, { recursive: true }); } catch {}
try { fs.mkdirSync(OUT, { recursive: true }); } catch {}
app.setPath('userData', UD);

const WP = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/arona_workpage.json'), 'utf8'));
const allLines = (cat) => {
  const d = WP.dialogs[String(cat)] || { idle: [], enter: [], exit: [] };
  return { idle: d.idle.flat(), enter: d.enter, exit: d.exit, idleGroups: d.idle };
};

app.whenReady().then(async () => {
  try {
    await ensureVite();
    win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true, webPreferences: { contextIsolation: true, backgroundThrottling: false } });
    try { win.webContents.setAudioMuted(true); } catch {}
    try {
      win.webContents.session.webRequest.onBeforeRequest(
        { urls: ['https://ba-assets.imlindora.workers.dev/*'] },
        (details, cb) => cb({ cancel: true }));
    } catch {}
    const js = (c) => win.webContents.executeJavaScript(c);
    const consoleLogs = [];
    win.webContents.on('console-message', (_, lvl, msg) => { consoleLogs.push(`[${lvl}] ${msg}`); });

    const boot = async (hash, expect, tap, ms = 90000) => {
      await win.loadURL('about:blank');
      // ERR_ABORTED 通常是前一次 loadURL 的殘留請求被取消，重試一次即可
      for (let attempt = 0; attempt < 3; attempt++) {
        try { await win.loadURL(`${DEV_URL}/${hash}`); break; }
        catch (e) {
          if (!/ERR_ABORTED/.test(String(e))) throw e;
          console.log('[arona] loadURL ERR_ABORTED retry', attempt + 1, hash);
          await sleep(150);
        }
      }
      const t0 = Date.now();
      let tappedCount = 0;
      while (Date.now() - t0 < ms) {
        const st = await js(`(() => ({
          hasDebug: !!(window.ba_debug && window.ba_debug.dbgLobby),
          lobby: window.ba_debug?.dbgLobby?.() || null,
          fadeOn: !!document.getElementById('fade')?.classList.contains('on'),
          tapShown: (() => { const e = document.getElementById('tapToStart'); return !!e && getComputedStyle(e).display !== 'none'; })(),
        }))()`).catch(() => null);
        if (st && st.hasDebug && st.lobby === expect && !st.fadeOn) return { ok: true, tapped: tappedCount };
        if (tap && st && st.tapShown) {
          await js(`document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: ${W / 2}, clientY: ${H / 2} })); true`).catch(() => {});
          tappedCount++;
        }
        await sleep(400);
      }
      console.log('[arona] boot timeout:', hash, 'logs:', consoleLogs.slice(-10));
      return { ok: false, tapped: tappedCount };
    };
    const wpProbe = () => js(`window.ba_debug.wpProbe()`);
    const tracks = () => js(`window.ba_debug.tracks()`);
    const waitFor = async (fn, ms, step = 200) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const v = await fn().catch(() => null);
        if (v) return v;
        await sleep(step);
      }
      return null;
    };

    // 1. 啟動預設＝Arona_home（非 autostart、無 lobby hash、走真實標題畫面 TAP）
    const b1 = await boot('#skipUpdate=1', 'Arona_home', true);
    check('啟動預設大廳＝Arona_home（無 lobby hash、經標題畫面 TAP 進廳）', b1.ok, { ok: b1.ok, tapped: b1.tapped });
    if (!b1.ok) return finish(3, '預設啟動未進 Arona_home');
    await js(`localStorage.setItem('ba_lastLobby', 'Hanako_home'); true`);
    const b2 = await boot('#skipUpdate=1', 'Arona_home', true);
    check('ba_lastLobby 指向 Hanako_home 時重啟仍預設 Arona_home（啟動預設不被記憶覆蓋）', b2.ok, { ok: b2.ok });
    const b3 = await boot('#lobby=Hanako_home&autostart=1&skipUpdate=1', 'Hanako_home', false);
    check('明確 #lobby=Hanako_home 仍優先（deep-link 不被預設蓋掉）', b3.ok, { ok: b3.ok });

    // 2. 載入 Arona_home 檢查渲染／初始狀態機
    // fade + wpAfterFade 偶發未觸發 state，重載最多 6 次直到狀態機建立
    let b4 = { ok: false }, ready = null;
    for (let retry = 0; retry < 6; retry++) {
      b4 = await boot('#lobby=Arona_home&autostart=1&skipUpdate=1', 'Arona_home', false);
      if (!b4.ok) continue;
      ready = await waitFor(async () => {
        const p = await wpProbe().catch(() => null);
        return p && p.state !== null ? p : null;
      }, 7000, 150).catch(() => null);
      if (ready) break;
      console.log('[arona] boot retry', retry + 1);
    }
    if (!b4.ok || !ready) return finish(4, 'Arona_home 載入失敗');
    await sleep(900);
    const bootOk = await js(`window.ba_debug.wpProbe().state !== null && window.ba_debug.layout().cameraTargetY === 962`).catch(() => false);
    if (!bootOk) console.log('[arona] BOOT-ERR:', consoleLogs.filter(m => /uncaught|errhook|page|particles|workpage|layout/i.test(m)).slice(-12));
    const st1 = await js(`(() => {
      const d = window.ba_debug;
      return {
        lobby: d.dbgLobby(),
        layout: d.layout ? d.layout() : null,
        tracks: d.tracks ? d.tracks() : null,
        wp: d.wpProbe ? d.wpProbe() : null,
        charName: document.getElementById('charName')?.textContent,
        err: document.getElementById('err')?.textContent,
        bgm: d.bgm ? d.bgm() : null,
      };
    })()`);
    const tr = st1.tracks || [];
    const T = (i) => tr.find((t) => t && t.i === i) || null;
    const aspectT = Math.max(0, Math.min(1, (2.1666667 - W / H) / (2.1666667 - 1.3333333)));
    const expScale = (W / 3000) * (1 + 0.15 * aspectT);
    check('charName＝彩奈、無錯誤列', st1.charName === '彩奈' && !st1.err, { charName: st1.charName, err: st1.err });
    check('取景：cameraTargetY＝962（非 All_Layer 的 -500）、charScale＝vw/3000×aspect',
      st1.layout && st1.layout.cameraTargetY === 962 && Math.abs(st1.layout.charScale - expScale) < 0.002,
      { layout: st1.layout, expScale: +expScale.toFixed(4) });
    const wpState = st1.wp && st1.wp.state;
    const stateDef = wpState && WP.states.find((s) => s.go === wpState.go);
    check('初始狀態＝隨機 isIdle state（6 種之一）', !!stateDef && stateDef.isIdle === true,
      { wpState, stateDef: stateDef && { go: stateDef.go, cat: stateDef.category, isIdle: stateDef.isIdle } });
    const t0ok = T(0) && T(0).name === WP.bgAnim && T(0).loop === true;
    let idleTracksOk = false;
    if (stateDef) {
      idleTracksOk = stateDef.idleTracks.every((trk) => {
        const cur = T(trk.track);
        return cur && cur.name === trk.anim && cur.loop === !!trk.loop;
      });
    }
    check('初始軌：track 0＝Idle_background_00 loop；state.idleTracks 在對應 track（track1/2）',
      !!t0ok && idleTracksOk, { t0: T(0), t1: T(1), t2: T(2), idleTracks: stateDef && stateDef.idleTracks });

    // 截圖＋像素檢查（非空白）
    const shot1 = await win.webContents.capturePage();
    fs.writeFileSync(path.join(OUT, 'arona_state_initial.png'), shot1.toPNG());
    const bmp = shot1.toBitmap();
    let sum = 0, nonDark = 0, n = 0;
    for (let i = 0; i < bmp.length; i += 4 * 97) {
      const b = bmp[i], g = bmp[i + 1], r = bmp[i + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      sum += lum; if (lum > 40) nonDark++; n++;
    }
    check('截圖非空白（mean 亮度 > 80、非暗像素 > 80%）', sum / n > 80 && nonDark / n > 0.8, { mean: +(sum / n).toFixed(1), nonDarkPct: +(100 * nonDark / n).toFixed(1) });

    // 3. 初始 Enter 對話（cond=1）＋語音＋泡泡文字（泡泡隨語音逐句顯示，於 cond=1 事件起輪詢）
    const catDef = stateDef && allLines(stateDef.category);
    const enterLog = await waitFor(async () => {
      const p = await wpProbe();
      return p && p.log.find((e) => e.tag === 'dialog' && e.cond === 1) ? p : null;
    }, 4000);
    const enterLine = enterLog && enterLog.log.find((e) => e.tag === 'dialog' && e.cond === 1);
    const enterOk = !!enterLine && enterLine.cat === stateDef.category && enterLine.n === 1
      && catDef.enter.some((l) => l.jp === enterLine.lines[0]);
    const voiceLog = enterLog && enterLog.log.find((e) => e.tag === 'voice');
    const enterVoices = catDef.enter.flatMap((l) => l.voices.map((v) => v.name));
    check('初始 Enter 對話：cond=1、類別＝state 類別、台詞 ∈ 表、語音 ∈ 表',
      enterOk && !!voiceLog && enterVoices.includes(voiceLog.name),
      { enterLine, voiceLog, cat: stateDef && stateDef.category });
    // enterLine.t 是 renderer performance.now()，與 Node Date.now() 不同時鐘 ⇒ 用 Node 本地時間輪詢
    const tBubble0 = Date.now();
    const bubble1 = await (async () => {
      while (Date.now() - tBubble0 < 4000) {
        const p = await wpProbe().catch(() => null);
        if (p && p.bubble && ['Talk', 'Think', 'UITalk'].includes(p.bubble.dtype)) return p.bubble;
        await sleep(30);
      }
      return null;
    })();
    // 2026-12-27（Landing-SPEC §1）：UI 語言繁中時泡泡顯示 tw（wpLineLang 的新分支）
    // ——比對集合加入 tw。[USERNAME] 兩側都剝（runtime 置換掉，資料帶佔位符）。
    const stripU = (s) => String(s || '').replace(/\[USERNAME\]\s*/g, '');
    const enterTexts = catDef.enter.flatMap((l) => [(l.jp || ''), (l.kr || ''), (l.tw || '')].map(stripU));
    const bubbleOk = !!bubble1 && enterTexts.includes(stripU(bubble1.text));
    check('泡泡顯示：文字 ∈ 該類別 Enter 台詞（jp/kr/tw）、dtype ∈ Talk/Think/UITalk',
      bubbleOk, { bubble: bubble1 });

    // 4. Idle 對話計時（CoPlayIdleDialog：每 random(min,max) 秒；Stand 以外 6.667~20s）
    const maxWait = Math.ceil(((stateDef && stateDef.maxDuration) || 20) * 1000) + 3000;
    const idleLog = await waitFor(async () => {
      const p = await wpProbe();
      return p && p.log.find((e) => e.tag === 'dialog' && e.cond === 0 && e.cat === stateDef.category) ? p : null;
    }, maxWait, 400);
    const idleEv = idleLog && idleLog.log.find((e) => e.tag === 'dialog' && e.cond === 0 && e.cat === stateDef.category);
    const idleGroupOk = !!idleEv && idleEv.n >= 1 && catDef.idleGroups.some((g) => g.length === idleEv.n && g.every((l, i) => l.jp === idleEv.lines[i]));
    check(`Idle 對話計時：≤${maxWait}ms 內出現 cond=0（類別 ${stateDef && stateDef.category}）、群組台詞 ∈ 表`,
      !!idleEv && idleGroupOk, { idleEv });

    // 5. 點擊（BoxCollider）→ 互動
    const lay = st1.layout || {};
    const cs = lay.charScale;
    const sceneBiasY = 962 * cs;
    const cx = W / 2 + (stateDef.pos[0] * 100 + stateDef.collider.center[0] * 100) * cs;
    const cy = H / 2 + sceneBiasY - (stateDef.pos[1] * 100 + stateDef.collider.center[1] * 100) * cs;
    const beforeLogN = (await wpProbe()).log.length;
    await js(`(() => {
      const c = document.querySelector('canvas');
      const o = { bubbles: true, clientX: ${cx}, clientY: ${cy}, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1 };
      c.dispatchEvent(new PointerEvent('pointerdown', o));
      setTimeout(() => window.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })), 30);
      return true; })()`);
    const interactEv = await waitFor(async () => {
      const p = await wpProbe();
      return p && p.log.slice(-12).find((e) => e.tag === 'interact') ? p : null;
    }, 2000, 100);
    const inter = interactEv && interactEv.log.slice(-12).find((e) => e.tag === 'interact');
    const expTracks = stateDef.interactionTracks.map((t) => t.anim);
    check('點擊命中 BoxCollider → 互動軌（interactionTracks 全數）＋ Exit 對話（cond=2）',
      !!inter && JSON.stringify(inter.tracks) === JSON.stringify(expTracks)
      && !!interactEv.log.slice(-12).find((e) => e.tag === 'dialog' && e.cond === 2 && e.cat === stateDef.category),
      { inter, expTracks });
    // 互動期間 track 2/3 等＝互動軌
    await sleep(250);
    const trMid = await tracks();
    const midOk = stateDef.interactionTracks.every((trk) => {
      const cur = (trMid || []).find((t) => t && t.i === trk.track);
      return cur && cur.name === trk.anim && cur.loop === false;
    });
    check('互動期間：interactionTracks 在對應 track 播放（非 loop）', midOk, { trMid: (trMid || []).filter(Boolean) });
    fs.writeFileSync(path.join(OUT, 'arona_interact.png'), (await win.webContents.capturePage()).toPNG());
    // 等 CoInteract duration（clip 1.167 + mix 0.2 ≈ 1.37s）→ state → Stand（類別 12）
    const standEv = await waitFor(async () => {
      const p = await wpProbe();
      return p && p.state && p.state.name === 'Stand' ? p : null;
    }, 4000, 100);
    const standState = standEv && standEv.state;
    const trStand = await tracks();
    const standTracksOk = (() => {
      const t1 = (trStand || []).find((t) => t && t.i === 1) || null;
      const t2 = (trStand || []).find((t) => t && t.i === 2) || null;
      return !!t1 && t1.name === 'Dummy' && !!t2 && t2.name === 'Dummy';
    })();
    check('互動結束（≈1.37s）→ state 轉 Stand（類別 12）、track1/2＝Dummy',
      !!standEv && standState.category === 12 && standState.isIdle === false && standTracksOk,
      { standState, t1: (trStand || []).find((t) => t && t.i === 1), t2: (trStand || []).find((t) => t && t.i === 2) });
    // Stand 之後：Enter（cond=1 cat12）→ 然後 Idle 連續（cond=0 cat12）
    // Stand 的 Enter 對話（cond=1 cat12）由 wpSetState 觸發；後續 Idle（cond=0 cat12）
    // 由使用者點立繪 BodyTouch 觸發（見 app.js wpStandBodyTouch）。
    // 這裡先驗 Stand 的 Enter 對話，再實際點立繪觸發 cond=0 cat12。
    // Stand 之後：Enter（cond=1 cat12）；其後 Idle（cond=0 cat12）由 BodyTouch 觸發
    // （app.js wpStandBodyTouch，見 §2.4），用真實 pointer 事件點立繪身體區。
    const standEnter = standEv && standEv.log.slice(-12).find((e) => e.tag === 'dialog' && e.cond === 1 && e.cat === 12);
    const standBody = await js(`(() => { const s = window.ba_debug.wpProbe().standee; return s && s.bodyTouch ? s.bodyTouch : null; })()`);
    let standIdleEv = null;
    if (standBody && standBody.length === 4) {
      const bx = (standBody[0][0] + standBody[1][0]) / 2, by = (standBody[0][1] + standBody[2][1]) / 2;
      const tap = () => js(`(() => {
        const c = document.querySelector('canvas');
        const o = { bubbles: true, clientX: ${bx}, clientY: ${by}, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1 };
        c.dispatchEvent(new PointerEvent('pointerdown', o));
        setTimeout(() => window.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })), 30);
        return true; })()`).catch(() => {});
      const t0 = Date.now();
      while (Date.now() - t0 < 6000) {
        const p = await wpProbe().catch(() => null);
        if (p && p.state && p.state.name === 'Stand' && !p.dialogBusy) await tap();
        const hit = p && p.log.slice(-20).find((e) => e.tag === 'dialog' && e.cond === 0 && e.cat === 12);
        if (hit) { standIdleEv = hit; break; }
        await sleep(200);
      }
    }
    check('Stand：播類別 12（UIWork）Enter 對話（cond=1 cat=12）',
      !!standEnter, { standEnter });

    // 6. Stand 再點：collider 停用 → 不再觸發 interact
    const logN2 = (await wpProbe()).log.length;
    await js(`(() => {
      const c = document.querySelector('canvas');
      const o = { bubbles: true, clientX: ${cx}, clientY: ${cy}, pointerId: 2, pointerType: 'mouse', button: 0, buttons: 1 };
      c.dispatchEvent(new PointerEvent('pointerdown', o));
      setTimeout(() => window.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })), 30);
      return true; })()`);
    await sleep(600);
    const afterTap = await wpProbe();
    check('Stand 再點（collider 停用）→ 不觸發 interact',
      !afterTap.log.slice(logN2).some((e) => e.tag === 'interact'), { newLogs: afterTap.log.slice(logN2) });

    // 7. BGM：Theme_22.ogg 播放中
    const bgm = await js(`window.ba_debug.bgm()`);
    check('BGM＝Theme_22.ogg 且正在播（BGMUI(UIWork)→BGMId 22→Theme_22）',
      !!bgm && bgm.file === 'Theme_22.ogg' && /Theme_22\.(ogg|m4a)/.test(bgm.src || '') && bgm.paused === false,
      { bgm });

    // 8. 切走 Hanako_home → 無殘留；切回 Arona_home → 回來
    await js(`window.ba_debug.selectLobby('Hanako_home'); true`);
    let okH = false;
    for (let i = 0; i < 60; i++) { await sleep(400); okH = await js(`window.ba_debug.dbgLobby() === 'Hanako_home' && !document.getElementById('fade').classList.contains('on')`).catch(() => false); if (okH) break; }
    await sleep(600);
    const hState = await js(`({ anim: window.ba_debug.animProbe(), tracks: window.ba_debug.tracks(), bgm: window.ba_debug.bgm(), wp: window.ba_debug.wpProbe() })`);
    const hT0 = (hState.tracks || []).find((t) => t && t.i === 0) || null;
    const hT1 = (hState.tracks || []).find((t) => t && t.i === 1) || null;
    const hT2 = (hState.tracks || []).find((t) => t && t.i === 2) || null;
    check('切到 Hanako_home：track 0 Hanako idle、無殘留 workpage 軌（t1/t2 非 Dummy/Idle_XX）、BGM 換掉、wp state=null',
      okH && !!hT0 && /^(Start_Idle_01|Idle_01)$/.test(hT0.name)
      && !(hT1 && /^(Dummy|Idle_\d+)$/.test(hT1.name)) && !(hT2 && hT2.name === 'Dummy')
      && !(hState.bgm && hState.bgm.file === 'Theme_22.ogg') && hState.wp.state === null,
      { okH, t0: hT0, t1: hT1, t2: hT2, bgm: hState.bgm && hState.bgm.file, wp: hState.wp.state });
    await js(`window.ba_debug.selectLobby('Arona_home'); true`);
    let okA = false;
    for (let i = 0; i < 60; i++) { await sleep(400); okA = await js(`window.ba_debug.dbgLobby() === 'Arona_home' && window.ba_debug.wpProbe().state !== null`).catch(() => false); if (okA) break; }
    await sleep(900);
    const aState = await js(`({ tracks: window.ba_debug.tracks(), wp: window.ba_debug.wpProbe(), bgm: window.ba_debug.bgm(), name: document.getElementById('charName')?.textContent })`);
    const aT0 = (aState.tracks || []).find((t) => t && t.i === 0) || null;
    const aStateDef = aState.wp.state && WP.states.find((s) => s.go === aState.wp.state.go);
    check('切回 Arona_home：track 0＝Idle_background_00、隨機 idle state 回來、BGM＝Theme_22、charName 彩奈',
      okA && !!aT0 && aT0.name === WP.bgAnim && !!aStateDef && aStateDef.isIdle === true
      && aState.bgm && aState.bgm.file === 'Theme_22.ogg' && aState.name === '彩奈',
      { okA, t0: aT0, state: aState.wp.state, bgm: aState.bgm && aState.bgm.file, name: aState.name });

    // 9. 選擇值日生彈窗：Arona_home 卡片＝彩奈＋頭貼
    await js(`document.getElementById('btnStudents').click(); true`);
    await sleep(500);
    const card = await js(`(() => {
      const c = document.querySelector('#sbList .sp-card[data-key="Arona_home"]');
      if (!c) return { exists: false };
      const img = c.querySelector('.sp-face img');
      return {
        exists: true, plate: c.querySelector('.sp-plate')?.textContent?.trim() || '',
        img: img ? img.getAttribute('src') : null,
        raw: /(?:^|[^a-z])CH\\d{4}|_home\\b|_multi\\b/i.test(c.textContent + ' ' + (c.title || '')),
        title: c.title,
      };
    })()`);
    check('值日生彈窗：Arona_home 卡片存在、名字＝彩奈、頭貼＝Arona.webp、不露 raw key',
      card.exists && card.plate === '彩奈' && !!card.img && card.img.includes('assets/students/Arona.webp') && !card.raw,
      card);
    await js(`document.querySelector('#sbList .sp-card[data-key="Arona_home"]')?.click(); true`);
    await sleep(200);
    const sel = await js(`(() => { const c = document.querySelector('#sbList .sp-card[data-key="Arona_home"]'); return { sel: c?.classList.contains('sel'), num: c?.querySelector('.sp-num')?.textContent || '' }; })()`);
    check('Arona_home 可勾選為值日生（sel＋號碼 1）', sel.sel === true && sel.num === '1', sel);
    await js(`document.getElementById('spCancel')?.click(); true`);
    await sleep(300);

    // 10. 工作頁特效（SPEC §3.2）
    const FX = WP.fx || {};
    const fxDay = (FX.day && FX.day.systems) || [];
    const fxNight = (FX.night && FX.night.systems) || [];
    check('fx 資料載入：Day 78、Night 72（共 150 顆系統）',
      fxDay.length === 78 && fxNight.length === 72,
      { day: fxDay.length, night: fxNight.length });
    // 從 app.js 抽**同一份** particleGate 驗 BGFX 四顆（不含工作頁 wpGroup 分支時走原 gate）
    const appSrc = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
    const gs = appSrc.indexOf('function particleGate(');
    const ge = appSrc.indexOf('\nfunction ', gs + 1);
    const gate = new Function('ACTIVATION_WINDOWS', 'TOGGLE_WINDOWS', 'CONTROL_WINDOWS',
      'DSFX_MODE', 'PARTICLE_TEX_BY_MAT', 'NOTEX_OFF', 'dsfxBindingFor',
      appSrc.slice(gs, ge) + '\nreturn particleGate;')({}, {}, {}, 'auto', {}, false,
      () => ({ textures: { _Texture: 'FX_TEX_Flare_01' } }));
    // 日間應進場的 BGFX（2026-12-27 主線 22:55 夜間目視＋bgfx_diag4 定案的純資料規則：
    // psrEnabled≠false、非 ParticlesUnlit 容器、GO 真的 active（goActive!==false 且
    // !ancInactive——停用的 FX_UIWorkAronaScene_01_Day_BGFX_1 子樹 8 顆全 ancInactive
    // 不放行）、為分支根的子節點；無路徑正則。與 app.js bgfxAllowed 同義。）
    const DAY_SCENE = 'UIWorkAronaScene_02_Day/';
    const dayBgExpected = fxDay.filter((s) => s.group === 'BGFX' && s.tex !== 'ParticlesUnlit'
      && (s.goPath || '').startsWith(DAY_SCENE) && s.psrEnabled !== false
      && s.goActive !== false && s.ancInactive !== true
      && (s.goPath || '').slice(DAY_SCENE.length).split('/').length > 1);
    const bgfx4 = fxDay.filter((s) => /\/BGFX\/SUN_Flare_0[0-3]$/.test(s.goPath || ''));
    const gateRows = bgfx4.map((s) => ({ name: s.name, world: s.world,
      prewarm: s.prewarm, reason: gate(s, 'arona_workpage_daytime').reason }));
    check('BGFX 四顆（SUN_Flare_00..03）particleGate 全放行，_03 prewarm=False',
      bgfx4.length === 4 && gateRows.every((r) => r.reason === null)
      && gateRows.find((r) => r.name === 'SUN_Flare_03')?.prewarm === false
      && gateRows.find((r) => r.name === 'SUN_Flare_00')?.world?.[0] === 256.205
      && gateRows.find((r) => r.name === 'SUN_Flare_00')?.world?.[1] === 1246.227,
      { gateRows });

    // 站姿待機（Stand）：FxEnter 作用、FxExit 不作用、表情關、BGFX 四顆常駐
    const fxStand = await waitFor(async () => {
      const p = await wpProbe();
      return p && p.fx && p.fx.gates && p.fx.gates.enter && !p.fx.gates.exit
        && p.fx.bgfx.length === dayBgExpected.length && p.fx.bgfx.slice(1).some(b => b.live > 0) ? p.fx : null;
    }, 5000, 100);
    const standGroups = fxStand && fxStand.groups || {};
    const standBg = (fxStand && fxStand.bgfx) || [];
    check('wpProbe().fx 站姿待機：FxEnter 作用、FxExit／表情不作用、BGFX ' + dayBgExpected.length + ' 顆常駐（＝資料走訪數）',
      !!fxStand && standGroups.FxEnter?.enabled === true && standGroups.FxExit?.enabled !== true
      && (standGroups['FX_Blk_Arona_UIWork_Emotion']?.enabled !== true)
      && standBg.length === dayBgExpected.length && standBg.slice(1).some((b) => b.live > 0),
      { gates: fxStand && fxStand.gates, groups: standGroups, bgfx: standBg });

    // 互動中（點擊真實 state 的 BoxCollider）：PlayDialog → PlayEmoticon → CoPlayFxExit
    // 先等前面那輪 idling 對話／狀態收斂，再抓**目前** state 的 collider 點擊，
    // 避免抓到已經轉 Stand 的舊 state（Stand collider 停用，點擊無效）。
    // 首頁重構後 step 9 點擊 #btnStudents 會依 UX-SPEC §3 觸發 wpNavSay('duty') 切到 Stand；
    // 互動段落的前置條件需要是可互動的 idle state，故若當下不可互動，先重載 Arona_home。
    await sleep(1200);
    const preClickState = await wpProbe().then((p) => p && p.state).catch(() => null);
    const preClickDef = preClickState && WP.states.find((s) => s.go === preClickState.go);
    if (!preClickState || !preClickDef || preClickState.name === 'Stand' || !(preClickDef.interactionTracks || []).length) {
      let fxBootOk = false, fxReady = null;
      for (let retry = 0; retry < 6; retry++) {
        fxBootOk = await boot('#lobby=Arona_home&autostart=1&skipUpdate=1', 'Arona_home', false);
        if (!fxBootOk) continue;
        fxReady = await waitFor(async () => {
          const p = await wpProbe().catch(() => null);
          const def = p && p.state && WP.states.find((s) => s.go === p.state.go);
          // 2026-12-27：非 Stand 待機的 FxEnter 閘現在正確地是 false（wpSetState 只對 Stand 開 FxEnter，
          // 遊戲 prefab 其餘 actor 的 fxEnterRoot 是 null）→ 前置不再要求 gates.enter，只等可互動的 idle state。
          return p && p.state && p.state.name !== 'Stand' && def && (def.interactionTracks || []).length > 0
            && p.fx && p.fx.gates && !p.fx.gates.exit
            && p.fx.bgfx.length === dayBgExpected.length && p.fx.bgfx.slice(1).some((b) => b.live > 0) ? p : null;
        }, 7000, 150).catch(() => null);
        if (fxReady) break;
      }
      await sleep(1200);
    }
    const fxState = (await wpProbe()).state;
    const fxStateDef = fxState && WP.states.find((s) => s.go === fxState.go);
    const fxWait = (ms) => sleep(ms);
    if (!fxState || !fxStateDef || fxState.name === 'Stand' || !(fxStateDef.interactionTracks || []).length) {
      check('wpProbe().fx 互動中：表情容器作用＋存活粒子>0、FxExit 作用＋存活粒子>0',
        false,
        { reason: `前置狀態不可互動：state=${fxState ? fxState.name : null}、interactionTracks=${fxStateDef ? (fxStateDef.interactionTracks || []).length : 0}` });
    } else {
      const fxCs = (st1.layout || {}).charScale;
      const fxSceneBiasY = 962 * fxCs;
      const fxCx = W / 2 + (fxStateDef.pos[0] * 100 + fxStateDef.collider.center[0] * 100) * fxCs;
      const fxCy = H / 2 + fxSceneBiasY - (fxStateDef.pos[1] * 100 + fxStateDef.collider.center[1] * 100) * fxCs;
      const fxInteractEv = await waitFor(async () => {
        const p = await wpProbe();
        return p && p.log.slice(-8).find((e) => e.tag === 'interact') ? p : null;
      }, 2000, 100);
      await js(`(() => {
        const c = document.querySelector('canvas');
        const o = { bubbles: true, clientX: ${fxCx}, clientY: ${fxCy}, pointerId: 9, pointerType: 'mouse', button: 0, buttons: 1 };
        c.dispatchEvent(new PointerEvent('pointerdown', o));
        setTimeout(() => window.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })), 30);
        return true; })()`);
      // 這些系統為一次性 burst（0.3~0.7s），用輪詢抓「表情與 FxExit 各至少有一次 live>0」
      const fxMid = await (async () => {
        const t0 = Date.now();
        let emoPeak = 0, exitPeak = 0, gatesSnap = null, logSnap = null;
        while (Date.now() - t0 < 3000) {
          const p = await wpProbe().catch(() => null);
          if (p && p.fx && p.fx.gates) {
            const g = p.fx.groups || {};
            emoPeak = Math.max(emoPeak, g['FX_Blk_Arona_UIWork_Emotion']?.live || 0);
            exitPeak = Math.max(exitPeak, g.FxExit?.live || 0);
            if (p.fx.gates.emoticonActor && p.fx.gates.exit) { gatesSnap = p.fx.gates; logSnap = p.log.slice(-6); }
            if (emoPeak > 0 && exitPeak > 0 && gatesSnap) return { gates: gatesSnap, emoPeak, exitPeak };
          }
          await sleep(25);
        }
        return { gates: gatesSnap, emoPeak, exitPeak };
      })();
      check('wpProbe().fx 互動中：表情容器作用＋存活粒子>0、FxExit 作用＋存活粒子>0',
        !!fxMid.gates && fxMid.gates.emoticonActor === fxStateDef.go
        && fxMid.gates.exit === true && fxMid.emoPeak > 0 && fxMid.exitPeak > 0,
        fxMid);
    }

    // 等 duration 到 → SetAnimation(Stand) → Stand.OnEnable：FxEnter 開、FxExit 關、表情關
    const fxAfter = await waitFor(async () => {
      const p = await wpProbe();
      return p && p.state && p.state.name === 'Stand' && p.fx && p.fx.gates
        && p.fx.gates.enter && !p.fx.gates.exit && !p.fx.gates.emoticonActor ? p : null;
    }, 5000, 80);
    const afterGroups = (fxAfter && fxAfter.fx && fxAfter.fx.groups) || {};
    check('wpProbe().fx 回站姿：FxEnter 作用、FxExit／表情不作用且存活歸零、BGFX ' + dayBgExpected.length + ' 顆仍常駐',
      !!fxAfter && afterGroups.FxEnter?.enabled === true
      && afterGroups.FxExit?.enabled !== true
      && afterGroups['FX_Blk_Arona_UIWork_Emotion']?.enabled !== true
      && (fxAfter.fx.bgfx || []).length === dayBgExpected.length,
      { gates: fxAfter && fxAfter.fx && fxAfter.fx.gates, groups: afterGroups });
    await fxWait(300);

    // 切走 Hanako_home：teardown 後 FX 欄位為 null（particleSystems 歸零）
    await js(`window.ba_debug.selectLobby('Hanako_home'); true`);
    let fxToreDown = false;
    for (let i = 0; i < 60; i++) {
      await sleep(400);
      fxToreDown = await js(`window.ba_debug.dbgLobby() === 'Hanako_home' && window.ba_debug.wpProbe().fx === null && !window.__particleSystemsRef().some(s => s.name === 'SUN_Flare_00')`).catch(() => false);
      if (fxToreDown) break;
    }
    check('切到 Hanako_home：工作頁 FX teardown 歸零（wpProbe().fx=null、無 BGFX 殘留）',
      fxToreDown, { fxToreDown });

    // 粒子開關（localStorage ba_particles=0）→ wpProbe().fx=null，且一顆都不畫
    await js(`window.ba_debug.selectLobby('Arona_home'); true`);
    let backFx = false;
    for (let i = 0; i < 60; i++) {
      await sleep(400);
      backFx = await js(`window.ba_debug.dbgLobby() === 'Arona_home' && !!window.ba_debug.wpProbe().fx`).catch(() => false);
      if (backFx) break;
    }
    await js(`localStorage.setItem('ba_particles', '0'); true`);
    // 粒子開關即時生效：設為 0 後 teardown 目前大廳粒子（與設定分頁 change 處理同一路）
    await js(`document.getElementById('setParticlesCk').checked = false;
      document.getElementById('setParticlesCk').dispatchEvent(new Event('change')); true`);
    let fxOff = false;
    for (let i = 0; i < 20; i++) {
      await sleep(150);
      fxOff = await js(`window.ba_debug.wpProbe().fx === null && window.__particleSystemsRef().length === 0`).catch(() => false);
      if (fxOff) break;
    }
    check('粒子開關 ba_particles=0：wpProbe().fx=null、particleSystems=0（一顆不畫）',
      fxOff, { backFx, fxOff });
    await js(`localStorage.setItem('ba_particles', '1'); true`);

    // 10b. 突變測試 (d)①–④（2026-12-27 補：夜間收尾複核員抓出的 4 條探針缺口，
    // 與 arona_night_probe_main.js 的 (d)① 同源；這裡在**日間**量測以覆蓋 4 顆 BGFX。）
    // 前置：上一段把 ba_particles 設 0 時工作頁 fx 已被 teardown（wpFxApi=null、
    // particleSystems=[]）。selectLobby 對「同廳」是 early return（app.js:11032
    // `if (key === currentLobby) { toggleSidebar(false); return; }`）——00:40 主線診斷
    // 抓到：上一輪直接 selectLobby('Arona_home') 沒重建成功。修法＝先去 Hanako_home
    // 等 wpProbe().active===false（換廳完成、fx 拆乾淨），再回 Arona_home 等 BGFX 4 顆。
    await js(`window.ba_debug.selectLobby('Hanako_home'); true`);
    await waitFor(async () => {
      const p = await wpProbe().catch(() => null);
      return p && p.active === false && p.fx === null ? p : null;
    }, 30000, 300);
    await js(`window.ba_debug.selectLobby('Arona_home'); true`);
    await waitFor(async () => {
      const p = await wpProbe().catch(() => null);
      return p && p.fx && p.fx.bgfx && p.fx.bgfx.length === dayBgExpected.length ? p : null;
    }, 30000, 300);
    // (d)① wpBgfxG.enabled=false → BGFX 容器硬清、bgfx=[]、bgfxEnabled=false
    const gateOffD1 = await js(`(() => {
      const api = window.__wpFxApiRef && window.__wpFxApiRef();
      if (!api || !api.bgfx) return { supported: false };
      api.bgfx.enabled = false;
      return { supported: true };
    })()`).catch(() => ({ supported: false }));
    if (gateOffD1.supported) {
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
    // (d)② BGFX 容器不誤減 boneFollow.ref：工作頁 BGFX 容器位置＝world3d 換算值
    // （app.js 工作頁分支 `container.position.set(bx0, by0)`，不走 boneFollow 游標）。
    {
      const probeD2 = await js(`(() => {
        const sys = (window.__particleSystemsRef ? window.__particleSystemsRef() : [])
          .filter((s) => s.wpGroup === 'BGFX');
        const api = window.__wpFxApiRef && window.__wpFxApiRef();
        return { bgfx: sys, hasApi: !!api };
      })()`).catch(() => null);
      // 工作頁透視（2026-12-29 P3/P4，與 app.js 同式）：wpLc＝UIRoot activeHeight/2（1920×1040 →
      // 801.5）；wpZc＝11.43×wpLc；kz＝wpZc/(wpZc+z)；bx0＝x·kz；by0＝−(962＋(y−962)·kz)。
      const aspD2 = H > 0 ? W / H : (1920 / 1040);
      const wpLcD2 = Math.round(aspD2 < (2960 / 1440) ? 2960 / aspD2 : 1440) / 2;
      const wpZcD2 = 11.43 * wpLcD2;
      const expectedD2 = dayBgExpected.map((s) => {
        const w3 = s.world3d, kz = wpZcD2 / (wpZcD2 + (w3[2] || 0));
        return { name: s.name, container: [Math.round(w3[0] * kz), Math.round(-(962 + (w3[1] - 962) * kz))] };
      }).sort((a, b) => a.name.localeCompare(b.name) || JSON.stringify(a).localeCompare(JSON.stringify(b)));
      const gotD2 = ((probeD2 && probeD2.bgfx) || []).map((s) => ({ name: s.name }))
        .map((x, i) => ({ name: x.name }));
      // 容器位置不在 __particleSystemsRef——從 __baApp stage 樹抓（wpProbe fx.bgfx 有 container）
      const contD2 = await wpProbe().then((p) => p && p.fx && p.fx.bgfx).catch(() => null) || [];
      const gotSorted = contD2.map((b) => ({ name: b.name, container: b.container }))
        .sort((a, b) => a.name.localeCompare(b.name) || JSON.stringify(a.container).localeCompare(JSON.stringify(b.container)));
      const mismatchD2 = expectedD2.filter((e2, i) => {
        const g = gotSorted[i];
        return !g || g.name !== e2.name || JSON.stringify(g.container) !== JSON.stringify(e2.container);
      });
      check('(d)② 日間 BGFX 容器位置＝資料 world3d 換算值（boneFollow.ref 未誤減）',
        contD2.length === expectedD2.length && mismatchD2.length === 0,
        { expected: expectedD2, got: gotSorted, mismatch: mismatchD2 });
    }
    // (d)③ fxExitGo 時間差 ≈ delay*1000：互動後 wpLog 的 emoticon→fxExitGo 時差
    // ＝ wpCoPlayFxExit 的 delay（app.js fx 事件記的 delay，容差 250ms）。
    {
      // 重建後的隨機 idle 狀態可能是 Stand（不可互動）——直接驅動到 SleepActor（有互動軌）
      await js(`window.ba_debug.wpSetState ? window.ba_debug.wpSetState('SleepActor') : false`);
      await sleep(800);
      const preD3 = await wpProbe().then((p) => p && p.state).catch(() => null);
      const preDefD3 = preD3 && WP.states.find((s) => s.go === preD3.go);
      let d3 = { skipped: 'no interactable state' };
      let okD3 = false;
      if (preD3 && preDefD3 && preD3.name !== 'Stand' && (preDefD3.interactionTracks || []).length) {
        const layoutD3 = await js(`window.ba_debug.layout ? window.ba_debug.layout() : null`);
        const csD3 = (layoutD3 && layoutD3.charScale) || (st1.layout || {}).charScale || 0.64;
        const cxD3 = W / 2 + (preDefD3.pos[0] * 100 + preDefD3.collider.center[0] * 100) * csD3;
        const cyD3 = H / 2 + 962 * csD3 - (preDefD3.pos[1] * 100 + preDefD3.collider.center[1] * 100) * csD3;
        const tD3 = await js(`performance.now()`);
        await js(`(() => {
          const c = document.querySelector('canvas');
          const o = { bubbles: true, clientX: ${cxD3}, clientY: ${cyD3}, pointerId: 21, pointerType: 'mouse', button: 0, buttons: 1 };
          c.dispatchEvent(new PointerEvent('pointerdown', o));
          setTimeout(() => window.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0 })), 30);
          return true; })()`);
        // 輪詢到 fxExitGo 出現（上限 4s）
        let logsD3 = null;
        for (let i = 0; i < 40 && !logsD3; i++) {
          await sleep(100);
          const p = await wpProbe().catch(() => null);
          const fresh = p && p.log.filter((e) => e.t >= tD3);
          if (fresh && fresh.some((e) => e.tag === 'fxExitGo')) logsD3 = fresh;
        }
        if (logsD3) {
          const emoD3 = logsD3.find((e) => e.tag === 'emoticon');
          const goD3 = logsD3.find((e) => e.tag === 'fxExitGo');
          const fxD3 = logsD3.find((e) => e.tag === 'fx' && e.phase === 'interact');
          const expDelayD3 = fxD3 && fxD3.delay != null ? fxD3.delay
            : Math.max(0, (preDefD3.fxExitTimeOffset ?? -0.4) + (fxD3?.dur || 0));
          const elapsedD3 = goD3 && emoD3 ? goD3.at - emoD3.t : null;
          okD3 = !!(goD3 && emoD3 && elapsedD3 != null && Math.abs(elapsedD3 - expDelayD3 * 1000) < 250);
          d3 = { expected: expDelayD3, elapsedMs: elapsedD3, delay: goD3 && goD3.delay, ok: okD3 };
        } else {
          d3 = { skipped: 'no fxExitGo event after interaction' };
        }
      }
      check('(d)③ fxExitGo 時間差 ≈ delay×1000（emoticon→fxExitGo 事件時差，容差 250ms）', okD3, d3);
    }
    // (d)④ wpFxTimers：kick／nav／hold 排程都登錄在 wpFxTimers、wpReset／teardown 清除；
    // kick 守衛失效時 wpSetState 不會被無守衛 setTimeout 觸發。
    {
      const srcD4 = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
      const kickReg = /wpFxTimers\.add\(kickTimer\)/.test(srcD4);
      const clearAll = /for \(const fin of \[\.\.\.wpFxTimers\]\)/.test(srcD4)
        && /for \(const id of \[\.\.\.wpFxTimers\]\)/.test(srcD4);
      const unguarded = /setTimeout\(\(\)\s*=>\s*\{?[^;]*wpSetState\(/.test(srcD4)
        && !/wpFxTimers\.add\((?:kickTimer|navTimer|holdTimer)\)/.test(
          srcD4.split('setTimeout(() => { wpFxTimers.delete').join(''));
      // 執行期：換廳再換回來，kick 計時器被清（不會在 teardown 後叫 wpSetState）
      await js(`window.ba_debug.selectLobby('Hanako_home'); true`);
      let torn = false;
      for (let i = 0; i < 30; i++) {
        await sleep(300);
        torn = await js(`window.ba_debug.dbgLobby() === 'Hanako_home' && window.ba_debug.wpProbe().fx === null`).catch(() => false);
        if (torn) break;
      }
      await js(`window.ba_debug.selectLobby('Arona_home'); true`);
      let back = false;
      for (let i = 0; i < 30; i++) {
        await sleep(300);
        back = await js(`window.ba_debug.dbgLobby() === 'Arona_home' && !!window.ba_debug.wpProbe().state`).catch(() => false);
        if (back) break;
      }
      check('(d)④ wpFxTimers 登錄／清除齊備、無無守衛 wpSetState setTimeout；換廳 teardown→回廳狀態機恢復',
        kickReg && clearAll && !unguarded && torn && back,
        { kickReg, clearAll, unguarded, torn, back });
    }

    // 11. 靜態守衛
    const idxData = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/lobby_index.json'), 'utf8'));
    const idxRoot = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/lobby_index.json'), 'utf8'));
    const e = idxData['Arona_home'];
    const spineDir = path.join(ROOT, 'assets/spine/Arona_home');
    const filesOk = !!e && fs.existsSync(path.join(spineDir, e.skel)) && fs.existsSync(path.join(spineDir, e.atlas))
      && (e.png || []).every((p) => fs.existsSync(path.join(spineDir, p)));
    check('lobby_index（兩份）都有 Arona_home、skel/atlas/頁貼圖存在',
      !!e && JSON.stringify(idxRoot['Arona_home']) === JSON.stringify(e) && filesOk, { filesOk });
    const names = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/lobby_display_names.json'), 'utf8'));
    const icons = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/students/icon_index.json'), 'utf8'));
    check('顯示名 Arona_home＝彩奈、icon_index arona＝Arona.webp 且檔案存在',
      names['Arona_home']?.tw === '彩奈' && icons['arona'] === 'Arona.webp' && fs.existsSync(path.join(ROOT, 'assets/students/Arona.webp')),
      { tw: names['Arona_home']?.tw, icon: icons['arona'] });
    const src = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
    check('app.js：WORKPAGE_LOBBIES（bgAnim/bgm Theme_22/cameraY 962）＋DEFAULT_START_LOBBY＋startWorkpageScene＋wp 狀態機',
      src.includes("const WORKPAGE_LOBBIES = {") && src.includes("bgAnim: 'Idle_background_00'") && src.includes("bgm: 'Theme_22.ogg'")
      && src.includes('cameraY: 962') && src.includes("const DEFAULT_START_LOBBY = 'Arona_home'")
      && src.includes('function startWorkpageScene()') && src.includes('function wpSetState(') && src.includes('function wpInteract(')
      && src.includes('function wpEnableFxEnter(') && src.includes('function wpEnableFxExit(')
      && src.includes('function wpPlayEmoticon(') && src.includes('function wpCoPlayFxExit(')
      && src.includes("assets/data/arona_workpage.json"), {});
    check('arona_workpage.json：7 個 state、7 個白天類別（12/18/19/20/51/54/78）、BGM 22 Theme_22',
      WP.states.length === 7 && ['12', '18', '19', '20', '51', '54', '78'].every((c) => !!WP.dialogs[c])
      && WP.bgm.id === 22 && WP.bgm.file === 'Theme_22.ogg',
      { states: WP.states.length, cats: Object.keys(WP.dialogs), bgm: WP.bgm });
    // 語音檔齊全（JP 全部、KR 缺檔可退回 JP）
    let jpMissing = [], krMissing = [];
    for (const cat of Object.keys(WP.dialogs)) {
      for (const grp of WP.dialogs[cat].idle) for (const l of grp) for (const v of l.voices) {
        const base = v.folder.replace(/^JP_/, '');
        if (!fs.existsSync(path.join(ROOT, `assets/voice/JP_${base}/${v.name}.ogg`))) jpMissing.push(v.name);
        if (!fs.existsSync(path.join(ROOT, `assets/voice/KR_${base}/${v.name}.ogg`))) krMissing.push(v.name);
      }
      for (const key of ['enter', 'exit']) for (const l of WP.dialogs[cat][key]) for (const v of l.voices) {
        const base = v.folder.replace(/^JP_/, '');
        if (!fs.existsSync(path.join(ROOT, `assets/voice/JP_${base}/${v.name}.ogg`))) jpMissing.push(v.name);
        if (!fs.existsSync(path.join(ROOT, `assets/voice/KR_${base}/${v.name}.ogg`))) krMissing.push(v.name);
      }
    }
    check('語音檔齊全：JP 全數存在、KR 缺的只剩 watering（watchpot 4 檔已由國際服 KR 語音包補齊，不再退 JP）',
      jpMissing.length === 0 && krMissing.length > 0 && krMissing.every((n) => /watering/.test(n))
      && !krMissing.some((n) => /watchpot/.test(n)),
      { jpMissing: jpMissing.length, krMissing });
    check('BGM 檔：assets/bgm/Theme_22.ogg＋.m4a 存在；install_arona_workpage.py 存在',
      fs.existsSync(path.join(ROOT, 'assets/bgm/Theme_22.ogg')) && fs.existsSync(path.join(ROOT, 'assets/bgm/Theme_22.m4a'))
      && fs.existsSync(path.join(ROOT, 'scripts/install_arona_workpage.py')) && fs.existsSync(path.join(ROOT, 'scripts/install_arona_lobby.py')), {});

    finish(0);
  } catch (e) {
    console.error('[arona] STAGE ERROR', e && e.stack || e);
    finish(9);
  }
});
}
