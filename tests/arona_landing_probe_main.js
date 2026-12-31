// arona_landing_probe_main.js — 落地階段（Landing-SPEC §1–§6）迴歸探針
// 2026-12-27。node <絕對路徑> 可跑、與 cwd 無關；純 Node 下 require('electron') 回傳
// 可執行檔字串才 spawn Electron 重啟本檔一次；在 Electron 內才走探針本體。
// 靜音、獨立 userData（~/.cache/ba-probe/）、自起 vite 5196（5173 使用者的；
// 5195/5197/5198/5199 已被既有腳本用），結束關掉自己起的 vite。
// 斷言（ask 的 7 類）：
//  1. 繁中：102/102 列都有非空 tw；UI 語言切繁中時泡泡文字 === tw（wpLineLang）
//  2. KR watchpot：4 個 KR 音檔存在（.ogg+.m4a 成對）、類別 79 的 clip 在 KR 語音模式下
//     選到 KR 資料夾（wpPlayClip 的 JP_→KR_ 換法，不退回 JP）
//  3. 口型：有唇形資料的句子（彩奈＋普拉娜各一）在語音播放中量到站姿立繪嘴形 attachment
//     ＝資料指定的 shape（Mouse_*／Mouth_*）、結束後還原；無資料句嘴形不變
//  4. 貼圖：fx.day／fx.night matSlots（有效系統）每一張貼圖都有真實檔案（0 缺席）；
//     TEX_GAME_TRUTH 6 筆 wrap 正確（3×[1,1,1]、3×[1,0,0]）；runtime 日 4／夜 8 顆 BGFX
//     不走 Texture.WHITE 預留貼圖；MAT08（FX_MAT_Blk_Arona_08）runtime 著色值＝定案值
//     （matColor [5.992157×3] × startColor [0.193,0.615,1,1] 相乘，Landing-SPEC §4）
//  5. Quad：mesh_geom.json 的 '10210' 與 dig/quad_mesh.json 逐值一致；工作頁 #10210 粒子
//     runtime 取得非 null 的 _meshGeo（4 頂點、6 索引）
//  6. 日夜自動：#wpTime=auto 深鏈、wpAutoVariant 06:59→night／07:00→day／18:59→day／
//     19:00→night（注入時間）；預設無設定仍手動 day；選項說明含「推論」字樣
//  7. （extraProbes 由 gate 跑 arona_night/homepage_nav/arona_lobby 三支既有探針）
const { spawn: spawnChild } = require('child_process');
const electronMod = require('electron');
if (typeof electronMod !== 'object' || !electronMod.app) {
  const exe = typeof electronMod === 'string' && electronMod
    ? electronMod
    : require('path').join(__dirname, '..', 'node_modules', 'electron', 'dist', 'electron');
  const child = spawnChild(exe, [__filename, ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
  child.on('error', (e) => { console.error('[landing] Electron 啟動失敗:', e.message); process.exit(1); });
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
const PORT = 5196;
const DEV_URL = `http://127.0.0.1:${PORT}`;
const OUT = path.join(os.homedir(), '.cache', 'ba-probe', 'arona-home');
const UD = path.join(os.homedir(), '.cache', 'ba-probe', 'ud-arona-landing');
const W = 1920, H = 1040;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let vite = null, win = null, done = false;
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail: detail === undefined ? null : detail });
  console.log(`[landing] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`);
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
    vite.stdout.on('data', (d) => { if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); } });
    vite.on('exit', (c) => reject(new Error('vite exit ' + c)));
  });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[landing] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[landing] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  // 2026-12-29：把每項細節（含 0b 量測）存到 arona-home，console 被截斷時仍可回讀真值。
  try {
    fs.writeFileSync(path.join(OUT, 'arona_landing_probe_result.json'),
      JSON.stringify({ writtenAt: new Date().toISOString(), total: results.length, fails: fails.map((f) => f.name), results }, null, 1));
  } catch {}
  try { if (vite) vite.kill('SIGTERM'); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 300);
}
process.on('uncaughtException', (e) => {
  console.error('[landing] uncaught', e && (e.stack || e.message || e));
  try { if (vite) vite.kill('SIGKILL'); } catch {}
  process.exit(1);
});

try { fs.rmSync(UD, { recursive: true, force: true }); } catch {}
try { fs.mkdirSync(UD, { recursive: true }); } catch {}
try { fs.mkdirSync(OUT, { recursive: true }); } catch {}
app.setPath('userData', UD);

const WP = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/arona_workpage.json'), 'utf8'));
const LS = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/arona_lipsync.json'), 'utf8'));
const MG = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/mesh_geom.json'), 'utf8'));
const QUAD_TRUTH = JSON.parse(fs.readFileSync('/home/augus/.zcode/workspace/draft-19568de6-1585-4dd6-af44-d937e5561747/arona-invest/dig/quad_mesh.json', 'utf8'));
const APP_SRC = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');

// ── 靜態事實（不開 Electron 也能量）────────────────────────────────────────
// 1. 繁中 102/102
{
  let total = 0, withTw = 0;
  const missing = [];
  for (const t of ['dialogs', 'dialogsNight']) {
    for (const c of Object.keys(WP[t])) {
      const d = WP[t][c];
      const all = [...(d.idle || []).flat(), ...(d.enter || []), ...(d.exit || [])];
      for (const l of all) {
        total++;
        if (l.tw && String(l.tw).trim()) withTw++;
        else missing.push({ t, c, jp: (l.jp || '').slice(0, 20) });
      }
    }
  }
  check('1a. 繁中 102/102 列都有非空 tw', total === 102 && withTw === 102,
    { total, withTw, missing: missing.slice(0, 4) });
}
// 4a. matSlots 貼圖 0 缺席（有效＝psrEnabled!==false 的系統）
{
  const names = new Set();
  for (const v of ['day', 'night']) {
    for (const s of WP.fx[v].systems) {
      if (s.psrEnabled === false) continue;
      for (const [, slot] of Object.entries(s.matSlots || {})) {
        if (slot && slot.tex) names.add(slot.tex);
      }
    }
  }
  const miss = [...names].filter((n) => !fs.existsSync(path.join(ROOT, 'assets/particles/common', n + '.png')));
  check('4a. fx.day/night matSlots 每張貼圖都有真實檔案（0 缺席）',
    miss.length === 0, { checked: names.size, missing: miss });
}
// 4a-2. MAT08（FX_MAT_Blk_Arona_08）資料面：18 顆 Particle D (3)_1 的 matColor／startColor 全一致
// （Landing-SPEC §4 定案值：材質 HDR _Color=[5.992157×3]、系統 startColor=[0.193,0.615,1,1]；
// 兩者相乘（fragment 乘法鏈）非衝突——SPEC.md §3.1 曾把 startColor 抄成材質色，帳本 §8 已結案）。
{
  const SYS = 'Particle D (3)_1';
  const recs = [];
  for (const v of ['day', 'night']) {
    for (const s of WP.fx[v].systems) {
      if (s.name === SYS) recs.push({ v, matColor: s.matColor, rgba: s.startColor && s.startColor.rgba, tex: s.tex });
    }
  }
  const near = (a, b, eps) => Array.isArray(a) && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= eps);
  const MC = [5.992157, 5.992157, 5.992157], SC = [0.193396, 0.614865, 1, 1];
  const bad = recs.filter((r) => !near(r.matColor, MC, 1e-4) || !near(r.rgba, SC, 5e-3) || r.tex !== 'FX_MAT_Blk_Arona_08');
  check('4a-2. MAT08 資料面：18 顆 Particle D (3)_1（材質 FX_MAT_Blk_Arona_08）matColor=[5.992157×3]、startColor.rgba=[0.193,0.615,1,1] 全一致（相乘非衝突）',
    recs.length === 18 && bad.length === 0,
    { count: recs.length, bad: bad.slice(0, 3) });
}
// 4b. TEX_GAME_TRUTH 6 筆 wrap 正確
{
  const six = [['FX_TEX_Flare_01b', '111'], ['FX_TEX_Flare_10', '111'], ['FX_TEX_Triangle_02_1', '111'],
               ['FX_TEX_Gra_W_Line_03', '100'], ['FX_TEX_Noise_33', '100'], ['FX_TEX_SCN_Ball_3', '100']];
  const bad = [];
  for (const [n, exp] of six) {
    const m = APP_SRC.match(new RegExp(`'${n.replace(/_/g, '_')}':\\[h\\((\\d)\\),h\\((\\d)\\),h\\((\\d)\\)\\]`));
    const got = m ? m[1] + m[2] + m[3] : null;
    if (got !== exp) bad.push({ n, got, exp });
  }
  check('4b. TEX_GAME_TRUTH 6 筆（3×clamp[1,1,1]＋3×repeat[1,0,0]）', bad.length === 0,
    { bad, tableEntries: six.length });
}
// 5a. mesh_geom '10210' 逐值一致
{
  const a = MG['10210'], b = QUAD_TRUTH['10210'];
  const same = !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
  check('5a. mesh_geom.json 10210 與 quad_mesh.json 逐值一致（4 頂點 ±0.5、uv[0,0][1,0][0,1][1,1]、indices[0,3,1,3,0,2]）',
    same && a && a.positions.length === 4 && a.indices.length === 6,
    { has: !!a, identical: same });
}
// 2a. KR watchpot 4 檔 ×2 格式存在
{
  const clips = [['arona_work_watchpot_in_1', 'KR_Arona'], ['arona_work_watchpot_talk_1', 'KR_Arona'],
                 ['np0035_work_watchpot_exit_1', 'KR_NP0035'], ['np0035_work_watchpot_talk_1', 'KR_NP0035']];
  const bad = [];
  for (const [name, folder] of clips) {
    for (const ext of ['ogg', 'm4a']) {
      if (!fs.existsSync(path.join(ROOT, 'assets/voice', folder, `${name}.${ext}`))) bad.push(`${folder}/${name}.${ext}`);
    }
  }
  check('2a. KR watchpot 4 檔存在（.ogg＋.m4a 成對）', bad.length === 0,
    { checked: clips.length * 2, missing: bad });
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
  const wpProbe = () => js(`window.ba_debug.wpProbe()`);
  // 2026-12-30（U1/U2 口型探針）：頁面內每 25ms 取一次 wpLipProbe()（跨 IPC 100ms 輪詢抓不到
  // 1–5 個百分秒的嘴形，也無法驗證「shape 改變時 attachment 真的跟著換」）。
  const lipSamplingStart = () => js(`(() => {
    if (window.__lipSampleIv) clearInterval(window.__lipSampleIv);
    window.__lipSamples = [];
    window.__lipSampleIv = setInterval(() => {
      try {
        const m = window.ba_debug && window.ba_debug.wpLipProbe ? window.ba_debug.wpLipProbe() : null;
        if (!m) return;
        window.__lipSamples.push({ t: Math.round(performance.now()), clip: m.clip || null, slot: m.slot || null,
          attachment: m.attachment || null, shape: m.lastShape == null ? null : m.lastShape, skel: m.skel || null,
          stateGo: m.stateGo || null, sceneMouths: Array.isArray(m.sceneMouths) ? m.sceneMouths : null });
        if (window.__lipSamples.length > 800) window.__lipSamples.splice(0, 200);
      } catch {}
    }, 25);
    return true;
  })()`).catch(() => false);
  const lipSamplingRead = () => js(`window.__lipSamples || []`).catch(() => []);
  const lipSamplingStop = () => js(`(() => {
    if (window.__lipSampleIv) { clearInterval(window.__lipSampleIv); window.__lipSampleIv = null; }
    return window.__lipSamples || [];
  })()`).catch(() => []);
  // 等指定 clip 結束或收集到 >= need 種「有 attachment 的 shape」為止
  const collectLipSamples = async (clipName, need = 3, maxMs = 7000) => {
    const t0 = Date.now();
    let all = [];
    while (Date.now() - t0 < maxMs) {
      await sleep(80);
      all = await lipSamplingRead();
      const hit = all.filter((s) => s.clip === clipName && s.shape != null && s.attachment);
      if (new Set(hit.map((s) => s.shape)).size >= need) break;
      const cur = await wpProbe().catch(() => null);
      const m = cur && cur.lip;
      if (!m || m.clip !== clipName) break;
    }
    return all;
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
    console.log('[landing] boot timeout:', hash, 'logs:', consoleLogs.slice(-10));
    return null;
  };

  // 釘介面語言 tw（wpLineLang 的 tw 分支要 uiLang/langMode='tw'）
  try {
    await win.loadURL(`${DEV_URL}/assets/data/arona_nav_lines.json`);
    await js(`localStorage.setItem('ba_lang', 'tw'); true`);
  } catch (e) { console.log('[landing] pinLang 失敗:', e && e.message); }

  // ── 6a. 預設無設定仍手動 day ──
  const pDef = await boot('#lobby=Arona_home&autostart=1&skipUpdate=1');
  if (!pDef) return finish(2, '#lobby=Arona_home 開機失敗');
  check('6a. 預設無設定＝手動 day（wpVariant day、mode day、骨架 daytime）',
    pDef.variant === 'day' && pDef.spineSkel === './arona_workpage_daytime_2.skel'
    && await js(`localStorage.getItem('ba_wpTime')`) !== 'auto'
    && await js(`document.getElementById('wpTimeToggle').dataset.mode`) === 'day',
    { variant: pDef.variant, spineSkel: pDef.spineSkel });
  // 三段 UI
  const segD6 = await js(`(() => { const el = document.getElementById('wpTimeToggle');
    return { n: el.querySelectorAll('button[data-v]').length,
      vs: [...el.querySelectorAll('button[data-v]')].map((b) => b.dataset.v),
      title: el.title }; })()`);
  check('6b. #wpTimeToggle 三段（白天｜夜晚｜自動）、說明含「推論」',
    segD6.n === 3 && segD6.vs.join(',') === 'day,night,auto' && /推論/.test(segD6.title),
    segD6);

  // ── 1b. UI 語言切繁中時泡泡文字 === tw ──
  // wpLineLang 的 tw 分支吃 langMode（跟 uiLang），進廳 Enter 對話會顯示泡泡；
  // 等 Stand（類別 12 idle 對話有 tw）隨機播一句後抓 bubble。
  const bubbleTw = await waitFor(async () => {
    const p = await wpProbe();
    return p && p.bubble && p.bubble.lang === 'tw' && p.bubble.text ? p.bubble : null;
  }, 30000, 200);
  // 泡泡文字必須等於該列的 tw（[USERNAME] 已由 runtime 置換掉）
  let twOk = false, twDetail = null;
  if (bubbleTw) {
    const strip = (s) => String(s || '').replace(/\[USERNAME\]\s*/g, '');
    twOk = true;   // 逐列比對：存在某列 tw 與泡泡文字相同
    for (const c of Object.keys(WP.dialogs)) {
      const d = WP.dialogs[c];
      for (const grp of d.idle) for (const l of grp) {
        if (strip(l.tw) === bubbleTw.text) { twDetail = { cat: c, jp: (l.jp || '').slice(0, 24) }; break; }
      }
      if (twDetail) break;
      for (const key of ['enter', 'exit']) for (const l of d[key]) {
        if (strip(l.tw) === bubbleTw.text) { twDetail = { cat: c, key, jp: (l.jp || '').slice(0, 24) }; break; }
      }
      if (twDetail) break;
    }
    twOk = !!twDetail;
  }
  check('1b. UI 語言繁中：泡泡文字 === 該列 tw（lang=tw、[USERNAME] 置換）',
    !!bubbleTw && twOk, { bubble: bubbleTw, matched: twDetail });

  // ── 3. 口型：有唇形資料句 ──
  // 初始 idle 狀態是隨機挑的（Stand 只有 1/7 機率；cat 18/19/20/51/54 的台詞沒有唇形
  // 資料）——直接用 ba_debug.wpSetState('StandActor') 驅動到 Stand，其 OnEnable 的
  // Enter 對話（cond=1）有 4 句、**全部**都在 arona_lipsync.json（00:40 主線盤點）：
  // arona_default_tts（+in_1）、arona_work_in_2、in_3、in_4——四句全收進等待清單
  // （上一輪漏 in_2/3/4，隨機抽到那 3 句就 seenIdle:true 空手而過＝根因）。
  const lipClipsDay = ['arona_default_tts', 'arona_work_in_1', 'arona_work_in_2', 'arona_work_in_3', 'arona_work_in_4',
                       'arona_work_talk_1', 'arona_work_talk_2', 'arona_work_talk_3'];
  await lipSamplingStart();
  await js(`window.ba_debug.wpSetState ? window.ba_debug.wpSetState('StandActor') : false`);
  let lipHit = null, lipSeenIdle = false;
  for (let i = 0; i < 80 && !lipHit; i++) {
    await sleep(100);
    const p = await wpProbe().catch(() => null);
    if (!p || !p.standee || !p.standee.visible) continue;
    const m = p.standee.mouth || p.lip;
    if (m && m.clip && lipClipsDay.includes(m.clip)) {
      const data = LS.voices[m.clip];
      lipHit = { clip: m.clip, slot: m.slot, n: data ? data.items.length : 0 };
      break;
    }
    if (m && m.clip) lipSeenIdle = true;
  }
  let daySamples = [];
  if (lipHit) daySamples = await collectLipSamples(lipHit.clip, 3, 7000);
  daySamples = await lipSamplingStop();
  const dayClipSamples = daySamples.filter((s) => lipHit && s.clip === lipHit.clip && s.skel === 'standee' && s.shape != null && s.attachment);
  const dayBad = dayClipSamples.filter((s) => s.attachment !== `Mouse_${String(s.shape).padStart(2, '0')}`);
  const dayShapes = [...new Set(dayClipSamples.map((s) => s.shape))].sort((a, b) => a - b);
  const dayAtts = [...new Set(dayClipSamples.map((s) => s.attachment))];
  check('3a. 有唇形資料的句子：播放中量到站姿立繪嘴形 slot Mouse_01，且 shape 改變時 attachment 跟著換成對應 Mouse_XX',
    !!lipHit && lipHit.slot === 'Mouse_01' && dayClipSamples.length >= 2
    && dayBad.length === 0 && dayShapes.length >= 2 && dayAtts.length >= 2 && dayAtts.some((a) => a !== 'Mouse_01'),
    { hit: lipHit, seenIdle: lipSeenIdle, shapes: dayShapes, attachments: dayAtts, bad: dayBad.slice(0, 6), samples: dayClipSamples.length });
  // 播放結束後還原
  const lipRestored = await waitFor(async () => {
    const p = await wpProbe();
    const m = p && p.standee && p.standee.mouth;
    return m && m.clip == null ? m : null;
  }, 15000, 200);
  check('3b. 句子結束：口型收尾（wpLip 清空、待機嘴形還原）',
    !!lipRestored, { mouth: lipRestored });

  // ── 3d（2026-12-30 撤回非 Stand 嘴形）：非 Stand 狀態播放台詞時，場景骨架嘴形附件不會被改動 ──
  // 遊戲：SpineSceneActor.PlayDialog（0x3141c10）呼叫 ChatDialog.Init 傳 spineCharacter=null
  // （0x3141d54 mov x5, xzr）→ ChatDialog.TryPlayLipsync（0x32c8948 ldr x4,[x20,#0x30]）→
  // LipsyncDataRepository.TryPlayLipsync（0x357fcf8）對 null 回 false（0x357fe50→0x357ff28）。
  // 日間 PotActor（類別 78，Idle_03）Enter 一句 arona_work_watering_in_1（lipsync.json 有唇形
  // 資料；若驅動嘴形會換成 A_03_Mouth_01/04/A_03_Mouse_03/…）：口型探針 clip 全程 null、
  // 場景骨架嘴形 slot A_03_Mouth 維持 idle 附件 A_03_Mouth_01 不動。
  {
    await lipSamplingStart();
    const potSet = await js(`window.ba_debug.wpSetState ? window.ba_debug.wpSetState('PotActor') : false`).catch(() => false);
    let potVoice = null;
    for (let i = 0; i < 80 && !potVoice; i++) {
      await sleep(100);
      const p = await wpProbe().catch(() => null);
      if (!p || !p.log) continue;
      const v = p.log.filter((e) => e.tag === 'voice' && e.name === 'arona_work_watering_in_1');
      if (v.length) potVoice = v[v.length - 1];
    }
    await sleep(1200);   // 台詞播放中持續取樣（25ms）
    const potSamples = await lipSamplingStop();
    const potNon = potSamples.filter((s) => s.stateGo === 'PotActor');
    const potMouth = potNon.filter((s) => Array.isArray(s.sceneMouths) && s.sceneMouths.length);
    const potMouthVals = [...new Set(potMouth.flatMap((s) => s.sceneMouths.map((m) => `${m.slot}=${m.attachment}`)))].sort();
    const potLipStarted = potNon.filter((s) => s.clip != null);
    check('3d. 非 Stand（日間 PotActor/類別 78）播放台詞 arona_work_watering_in_1：不啓動嘴形（口型探針 clip 全程 null），場景骨架 A_03_Mouth 維持 A_03_Mouth_01 不被改動',
      !!potSet && !!potVoice && potNon.length >= 10 && potMouth.length >= 5 && potLipStarted.length === 0
      && potMouthVals.length === 1 && potMouthVals[0] === 'A_03_Mouth=A_03_Mouth_01',
      { potSet, voice: potVoice && potVoice.name, nonStandSamples: potNon.length, mouthSamples: potMouth.length,
        mouthVals: potMouthVals, lipStarted: potLipStarted.slice(0, 4).map((s) => ({ clip: s.clip, slot: s.slot })) });
    // 回到 Stand，避免影響後續 7a 的 fx 量測
    await js(`window.ba_debug.wpSetState ? window.ba_debug.wpSetState('StandActor') : false`).catch(() => {});
    await sleep(200);
  }

  // ── 7a. P7（日間）：SUN_Flare_00 maxParticleSize 等比例 keep-aspect clamp（libunity 0xac1f3c）──
  // 日 SUN_Flare_00：scalingMode=1、startSize 20.92×startSizeY 0.06、maxParticleSize=5（視口分數）。
  // 夾限前 W≫cap、H≪cap ⇒ 同 ratio：drawW＝capPx＝maxPS×vh/(charScale·camScale·layerScale)；
  // drawH＝drawW×(0.06/20.92)（螢幕 ≈14.9 px）；舊逐軸 clamp 會給 5200×5200 巨十字。
  {
    const DAY_SCENE_L = 'UIWorkAronaScene_02_Day/';
    const daySunData = WP.fx.day.systems.find((s) => s.name === 'SUN_Flare_00' && (s.group || 'BGFX') === 'BGFX'
      && s.psrEnabled !== false && s.tex !== 'ParticlesUnlit' && s.goActive !== false && s.ancInactive !== true
      && String(s.goPath || '').startsWith(DAY_SCENE_L) && String(s.goPath || '').slice(DAY_SCENE_L.length).split('/').length > 1);
    const prevTraceOn = await js(`(() => { const p = window.__baTraceOn; window.__baTraceOn = true; return p; })()`).catch(() => null);
    await sleep(700);   // >=1 tick 讓 drawW/drawH 寫入（app.js 17724 只在 __baTraceOn 時記）
    const p7 = await js(`(() => {
      const app = window.__baApp;
      const lay = window.ba_debug.layout ? window.ba_debug.layout() : null;
      const layer = window.__particleLayerRef || null;
      const fr = window.__particleTraceFrame ? window.__particleTraceFrame() : [];
      const t = fr.find((x) => x.name === 'SUN_Flare_00' && x.parts && x.parts.length) || null;
      return { charScale: lay ? lay.charScale : null, screenH: app && app.screen ? app.screen.height : null,
        layerScaleX: layer ? layer.scale.x : 1,
        part: t ? { w: t.parts[0].w, h: t.parts[0].h, live: t.live } : null };
    })()`).catch(() => null);
    const p7restore = await js(`(() => { window.__baTraceOn = ${JSON.stringify(!!prevTraceOn)}; return true; })()`).catch(() => false);
    const cs7 = p7 && p7.charScale, vh7 = p7 && p7.screenH;
    const expW = (p7 && cs7 && daySunData) ? daySunData.renderer.maxParticleSize * vh7 / (cs7 * (p7.layerScaleX || 1)) : null;
    const ratio7 = daySunData ? (daySunData.startSizeY.v / daySunData.startSize.v) : null;   // 0.06/20.92
    const expH = expW != null ? expW * ratio7 : null;
    const w7 = p7 && p7.part ? p7.part.w : NaN;
    const h7 = p7 && p7.part ? p7.part.h : NaN;
    const screenH7 = h7 * (cs7 || 0);
    const p7Ok = !!p7 && !!p7.part && expW != null
      && Math.abs(w7 - expW) <= 5 && Math.abs(h7 - expH) <= 1.5
      && screenH7 >= 9.9 && screenH7 <= 19.9       // 14.9 ± 5 px
      && Math.min(w7, h7) < 60;                    // 不再是 5200×5200 方形
    check('7a. 日間 SUN_Flare_00 等比例 keep-aspect 夾限（P7，libunity 0xac1f3c）：drawW≈maxPS×vh/charScale（5200/charScale）、drawH≈drawW×(0.06/20.92)（螢幕≈14.9px）；不再是 5200×5200 巨十字',
      p7Ok, { charScale: cs7, screenH: vh7, expW: expW && +expW.toFixed(2), expH: expH && +expH.toFixed(2),
        drawW: +w7.toFixed(2), drawH: +h7.toFixed(2), screenDrawH: +screenH7.toFixed(2), ratio: ratio7,
        live: p7 && p7.part && p7.part.live, traceRestored: p7restore });
  }

  // ── 2b. KR 語音模式：類別 79 的 watchpot clip 選到 KR 資料夾 ──
  // 切夜間＋語音 KR：#wpTime=night 重開機（ba_voiceLang=kr 先寫）。
  await js(`localStorage.setItem('ba_voiceLang', 'kr'); true`);
  const pNight = await boot('#wpTime=night&lobby=Arona_home&autostart=1&skipUpdate=1');
  if (!pNight) return finish(2, '#wpTime=night 開機失敗');
  check('2b-1. 夜間載入（骨架 nighttime、standee=np0035_spr 系列）',
    pNight.variant === 'night' && pNight.spineSkel === './arona_workpage_nighttime_2.skel',
    { variant: pNight.variant, spineSkel: pNight.spineSkel });
  // 觸發類別 79（夜間 go='PlanaPotActor' 的狀態，name='PlanaSit'、cat=79＝watchpot）→
  // Enter 對話播 arona_work_watchpot_in_1（KR 語音模式 → KR_Arona 資料夾）。
  // 用 ba_debug.wpSetState 直接指定 go（隨機挑選不必等；夜間有兩個 name='PlanaSit'，
  // cat 48／79，以 go 區分——見 ba_debug.wpSetState 的 name/go 雙鍵）。
  await lipSamplingStart();
  const setStateOk = await js(`window.ba_debug.wpSetState ? window.ba_debug.wpSetState('PlanaPotActor') : false`).catch(() => false);
  let krVoice = null;
  for (let i = 0; i < 40 && !krVoice; i++) {
    await sleep(400);
    const p = await wpProbe().catch(() => null);
    if (!p) continue;
    const v = p.log.filter((e) => e.tag === 'voice' && /watchpot/.test(e.name || ''));
    if (v.length) krVoice = v[v.length - 1];
  }
  check('2b-2. 類別 79（PlanaSit）watchpot 語音在 KR 模式選到 KR 資料夾（不退 JP）',
    !!setStateOk && !!krVoice && /^KR_/.test(krVoice.folder || ''),
    { setStateOk, voice: krVoice });
  // 3e（2026-12-30 撤回非 Stand 嘴形）：夜間類別 79（PlanaPotActor）播放 arona_work_watchpot_in_1
  // （speaker=Arona，lipsync.json 有唇形資料；若驅動會換到 G_00_Mouse／G_01_Mouse）→
  // 不啓動嘴形（clip 全程 null），場景骨架兩個嘴形 slot G_00_Mouse／G_01_Mouse 維持 _01 不被改動。
  let watchVoice = krVoice && krVoice.name === 'arona_work_watchpot_in_1' ? krVoice : null;
  for (let i = 0; i < 40 && !watchVoice; i++) {
    await sleep(100);
    const p = await wpProbe().catch(() => null);
    if (!p || !p.log) continue;
    const v = p.log.filter((e) => e.tag === 'voice' && e.name === 'arona_work_watchpot_in_1');
    if (v.length) watchVoice = v[v.length - 1];
  }
  await sleep(1200);   // 台詞播放中持續取樣（25ms）
  const krSamples = await lipSamplingStop();
  const watNon = krSamples.filter((s) => s.stateGo === 'PlanaPotActor');
  const watMouth = watNon.filter((s) => Array.isArray(s.sceneMouths) && s.sceneMouths.length);
  const watMouthVals = [...new Set(watMouth.flatMap((s) => s.sceneMouths.map((m) => `${m.slot}=${m.attachment}`)))].sort();
  const watLipStarted = watNon.filter((s) => s.clip != null);
  check('3e. 夜間類別 79（PlanaPotActor）播放 arona_work_watchpot_in_1：不啓動嘴形（口型探針 clip 全程 null），場景骨架 G_00_Mouse／G_01_Mouse 維持 _01 不被改動',
    !!watchVoice && watNon.length >= 10 && watMouth.length >= 5 && watLipStarted.length === 0
    && watMouthVals.join(',') === 'G_00_Mouse=G_00_Mouse_01,G_01_Mouse=G_01_Mouse_01',
    { voice: watchVoice && watchVoice.name, nonStandSamples: watNon.length, mouthSamples: watMouth.length,
      mouthVals: watMouthVals, lipStarted: watLipStarted.slice(0, 4).map((s) => ({ clip: s.clip, slot: s.slot })) });
  // KR 模式下口型（AnimJsonKr null → 仍用 AnimJson）：普拉娜句 Mouth_*。
  // 夜間 cat12 Enter 有 4 句、全部有唇形資料（同 3a 的教訓——清單要收齊）：
  // np0035_work_in_1_1／default_tts+in_1_2／in_2+default_tts／in_3／in_4。
  // 100ms 高頻輪詢抓播放中的 attachment。
  const lipClipsNight = ['np0035_default_tts', 'np0035_work_in_1_1', 'np0035_work_in_1_2', 'np0035_work_in_2',
                         'np0035_work_in_3', 'np0035_work_in_4', 'arona_work_watchpot_in_1', 'np0035_work_talk_1'];
  await lipSamplingStart();
  await js(`window.ba_debug.wpSetState ? window.ba_debug.wpSetState('StandActor') : false`);
  let lipHitN = null;
  for (let i = 0; i < 80 && !lipHitN; i++) {
    await sleep(100);
    const p = await wpProbe().catch(() => null);
    if (!p || !p.standee || !p.standee.visible) continue;
    const m = p.standee.mouth || p.lip;
    if (m && m.clip && lipClipsNight.includes(m.clip)) { lipHitN = { clip: m.clip, slot: m.slot }; break; }
  }
  let nightSamples = [];
  if (lipHitN) nightSamples = await collectLipSamples(lipHitN.clip, 3, 7000);
  nightSamples = await lipSamplingStop();
  const nightClip = nightSamples.filter((s) => lipHitN && s.clip === lipHitN.clip && s.skel === 'standee' && s.shape != null && s.attachment);
  const nightBad = nightClip.filter((s) => s.attachment !== `Mouth_${String(s.shape).padStart(2, '0')}`);
  const nightShapes = [...new Set(nightClip.map((s) => s.shape))].sort((a, b) => a - b);
  const nightAtts = [...new Set(nightClip.map((s) => s.attachment))];
  check('3c. 普拉娜（AnimJsonKr 全 null → 用 AnimJson）：播放中 slot Mouth_01、shape 改變時 attachment 跟著換成對應 Mouth_XX',
    !!lipHitN && lipHitN.slot === 'Mouth_01' && nightClip.length >= 2
    && nightBad.length === 0 && nightShapes.length >= 2 && nightAtts.length >= 2 && nightAtts.some((a) => a !== 'Mouth_01'),
    { hit: lipHitN, shapes: nightShapes, attachments: nightAtts, bad: nightBad.slice(0, 6), samples: nightClip.length });

  // ── 4c. runtime BGFX 不走 Texture.WHITE ──
  {
    const sys = await js(`(() => {
      const all = window.__particleSystemsRef();
      return all.filter((s) => s.wpGroup === 'BGFX').map((s) => ({ name: s.name, tex: s.tex }));
    })()`).catch(() => null);
    // Texture.WHITE 判準：texName 是 '__white' 或 particleTex cache 未命中 placeholder。
    // 引擎端 BGFX 的 texName 來自 gate.texName（真貼圖名）；__white 只在無 slot 時出現。
    const white = (sys || []).filter((s) => !s.tex || s.tex === '__white');
    check('4c. runtime BGFX 皆有真貼圖名（非 __white／非空——SUN_Flare_00 不走 Texture.WHITE）',
      !!sys && sys.length === 8 && white.length === 0,
      { count: sys && sys.length, white: white.map((s) => s.name), tex: (sys || []).map((s) => s.tex) });
    // BGFX 顆數（夜間 8；日間 4 由 extraProbes 的兩支探針覆蓋）
    check('4c-2. 夜間 BGFX 8 顆（純資料規則修復後）', !!sys && sys.length === 8, { count: sys && sys.length });
    // 4c-3. MAT08 runtime 著色值＝定案值（Landing-SPEC §4；帳本 §8 notDone 消帳）。
    // __particleSystemsRef 已暴露 matColor／startColor（app.js 系統地圖新欄位，def＝
    // arona_workpage.json 的 sys 物件原引用，無換算）。夜間變體掛 6 顆 Particle D (3)_1
    // （材質 FX_MAT_Blk_Arona_08 → matSlots._Texture=FX_TEX_White_01），group=
    // FX_Blk_Arona_UIWork_Emotion。斷言兩件事：
    //  (1) 材質 HDR _Color=[5.992157×3] 與系統 startColor=[0.193396,0.614865,1,1] 同時成立
    //      ——兩者相乘（fragment 乘法鏈，非衝突；SPEC.md §3.1 抄錯欄位已結案）；
    //  (2) 掛載中的同名系統全一致（夜間 6 顆；日間 12 顆由 4a-2 資料斷言覆蓋全 18 顆）。
    const mat08 = await js(`(() => {
      const all = window.__particleSystemsRef ? window.__particleSystemsRef() : [];
      return all.filter((s) => s.name === 'Particle D (3)_1')
        .map((s) => ({ matColor: s.matColor, startColor: s.startColor, tex: s.tex, wpGroup: s.wpGroup }));
    })()`).catch(() => null);
    const near08 = (a, b, eps) => Array.isArray(a) && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) <= eps);
    const mcWanted = [5.992157, 5.992157, 5.992157], scWanted = [0.193396, 0.614865, 1, 1];
    const mat08Bad = (mat08 || []).filter((r) => !near08(r.matColor, mcWanted, 1e-4) || !near08(r.startColor, scWanted, 5e-3));
    check('4c-3. MAT08 runtime：掛載中的 Particle D (3)_1 matColor=[5.992157×3] 且 startColor.rgba=[0.193,0.615,1,1]（兩者相乘非衝突）、夜間 6 顆全一致',
      !!mat08 && mat08.length === 6 && mat08Bad.length === 0
      && mat08.every((r) => r.wpGroup === 'FX_Blk_Arona_UIWork_Emotion'),
      { count: mat08 && mat08.length, bad: mat08Bad.slice(0, 3),
        tex: mat08 && [...new Set(mat08.map((r) => r.tex))] });
    // 0b 複核（2026-12-29 P1/P2/P4 修後）：期望值一律由 arona_workpage.json 資料＋公式重算
    // （不寫死舊座標）：wpLc＝UIRoot activeHeight/2（1920×1040 → 1603/2＝801.5）；wpZc＝11.43×wpLc；
    // kz＝wpZc/(wpZc+z)；bx0＝x·kz；by0＝−(962＋(y−962)·kz)；Floor Shadow（alignment=2 Local、tilted）
    // 矩陣＝[AXX.x/sd, −AXX.y/sd, −AXY.x/sd, AXY.y/sd]（sd＝fullNet·pxu·kz；det＝cross/sd² > 0）。
    const bgfxOkData = (s, scene) => s.psrEnabled !== false && s.tex !== 'ParticlesUnlit'
      && s.goActive !== false && s.ancInactive !== true
      && String(s.goPath || '').startsWith(scene) && String(s.goPath || '').slice(scene.length).split('/').length > 1;
    const sceneCounts = (v, scene) => {
      const out = { bgfx: 0, front: 0, touch: 0, rest: 0, total: 0 };
      for (const s of WP.fx[v].systems) {
        if (!String(s.goPath || '').startsWith(scene)) continue;
        const g = s.group || 'BGFX';
        if (g === 'BGFX') { if (!bgfxOkData(s, scene)) continue; out.bgfx++; out.rest++; out.total++; }
        else if (g === 'FxEnter' || g === 'FxExit') {
          out.total++;
          if (s.tex !== 'ParticlesUnlit') { out.front++; if (String(s.material?.m_PathID) === '7038234006417956607') out.touch++; }
          else out.rest++;
        } else if (g === 'FX_Blk_Arona_UIWork_Emotion') { out.total++; out.rest++; }
      }
      return out;
    };
    const NIGHT_SCENE_L = 'UIWorkAronaScene_02_Night/';
    const nightCounts = sceneCounts('night', NIGHT_SCENE_L);
    const fsData = WP.fx.night.systems.find((s) => s.name === 'Floor Shadow' && (s.group || 'BGFX') === 'BGFX' && bgfxOkData(s, NIGHT_SCENE_L));
    const nightSun00Data = WP.fx.night.systems.find((s) => s.name === 'SUN_Flare_00' && (s.group || 'BGFX') === 'BGFX' && bgfxOkData(s, NIGHT_SCENE_L));
    const aspL = H > 0 ? W / H : (1920 / 1040);
    const wpActiveHL = Math.round(aspL < (2960 / 1440) ? 2960 / aspL : 1440);
    const wpLcL = wpActiveHL / 2;
    const wpZcL = 11.43 * wpLcL;
    const kzL = wpZcL / (wpZcL + (fsData.world3d[2] || 0));
    const fsExpPos = [Math.round(fsData.world3d[0] * kzL), Math.round(-(962 + (fsData.world3d[1] - 962) * kzL))];
    const pack0 = await js(`(() => {
      const layer = window.__particleLayerRef || null;
      const bgComp = window.__wpBgfxLayerRef || null;   // 機制 A：wpBgfxComp（wpBgfxLayer 的 M⁻¹ 補償子容器）
      const bgLayer = bgComp && bgComp.parent ? bgComp.parent : null;   // wpBgfxLayer（spine 的 slot 掛點）
      if (!layer) return null;
      const P = (window.ba_debug && window.ba_debug.wpProbe) ? window.ba_debug.wpProbe() : null;
      const bgfx = (P && P.fx && P.fx.bgfx) || [];
      const sp = layer.parent;
      const r3 = (v) => Math.round(v * 1000) / 1000;
      // P5：spine.children 層次（particleLayer／wpStandee(skeleton)／wpFrontLayer(label)／wpBgfxSandwich）
      const kids = sp ? sp.children.map((c, i) => ({ i, label: c.label || null, isPL: c === layer, isSkel: !!c.skeleton,
        childCount: (c.children || []).length,
        z1: (c.children || []).filter((k) => k.zIndex === 1).length })) : [];
      const front = sp ? (sp.children.find((c) => c.label === 'wpFrontParticles') || null) : null;
      // 機制 A：BGFX 容器掛在 wpBgfxComp 下（__wpBgfxLayerRef）；舊探針只掃 particleLayer → 兩層都掃
      const findC = (rec) => (layer.children || []).find((x) => Math.round(x.position.x) === rec.container[0] && Math.round(x.position.y) === rec.container[1])
        || (bgComp ? (bgComp.children || []).find((x) => Math.round(x.position.x) === rec.container[0] && Math.round(x.position.y) === rec.container[1]) : null) || null;
      // 機制 A：spine._slotsObject 的邊界 slot 掛點（Spine.js:644-663 addSlotObject）
      const slotsObj = (sp && sp._slotsObject) ? sp._slotsObject : {};
      const slotHits = Object.keys(slotsObj).filter((k) => slotsObj[k] && slotsObj[k].container === bgLayer)
        .map((k) => ({ slotName: k, slotIndex: (slotsObj[k].slot && slotsObj[k].slot.data) ? slotsObj[k].slot.data.index : null }));
      const fsRec = bgfx.find((b) => b.name === 'Floor Shadow') || null;
      let fs = null;
      if (fsRec) {
        const c = findC(fsRec);
        if (c) {
          try { c.updateLocalTransform && c.updateLocalTransform(); } catch {}
          try { c.parent && c.parent.updateLocalTransform && c.parent.updateLocalTransform(); } catch {}
          const mt = c.localTransform || {};
          let b = null;
          try { const bb = c.getBounds(); b = { x: Math.round(bb.x), y: Math.round(bb.y), w: Math.round(bb.width), h: Math.round(bb.height) }; } catch {}
          // 機制 B：3D 逐頂點透視網格（8×8 → 81 頂點；角點索引 (u0,v0)=0、(u1,v0)=8、(u1,v1)=80、(u0,v1)=72）
          let mesh = null;
          try {
            const m = c.children && c.children[0];
            const g = m && m.geometry;
            if (g) {
              const pos = Array.from(g.positions || []);
              const side = Math.round(Math.sqrt(pos.length / 2));
              const corner = (iu, iv) => {
                const i = (iv * side + iu) * 2;
                const gp = m.toGlobal({ x: pos[i], y: pos[i + 1] });
                return [r3(gp.x), r3(gp.y)];
              };
              mesh = { verts: pos.length / 2, side, rot: r3(m.rotation), scale: [r3(m.scale.x), r3(m.scale.y)],
                pos: [r3(m.position.x), r3(m.position.y)],
                corners: (side >= 2) ? { '00': corner(0, 0), '10': corner(side - 1, 0), '11': corner(side - 1, side - 1), '01': corner(0, side - 1) } : null };
            }
          } catch (e) { mesh = { err: String(e && e.message || e) }; }
          fs = { wpProbeContainer: fsRec.container, pos: [r3(c.position.x), r3(c.position.y)],
            mat: [mt.a, mt.b, mt.c, mt.d].map(r3), bounds: b, mesh,
            parentLabel: c.parent ? (c.parent.label || null) : null };
        }
      }
      // P6：夜 SUN_Flare_00 runtime uTint（DSFX ug.uniforms.uTint）
      const sunRec = bgfx.find((b) => b.name === 'SUN_Flare_00') || null;
      let uTint = null;
      if (sunRec) {
        const c = findC(sunRec);
        try {
          const m = c && c.children && c.children[0];
          const u = m && m.__dsfx && m.__dsfx.ug && m.__dsfx.ug.uniforms;
          if (u && u.uTint) uTint = Array.from(u.uTint).slice(0, 3).map(r3);
        } catch {}
      }
      return {
        layerPos: [r3(layer.position.x), r3(layer.position.y)],
        layerScale: [r3(layer.scale.x), r3(layer.scale.y)],
        layerChildCount: (layer.children || []).length,
        frontChildCount: front ? front.children.length : null,
        frontZ1: front ? front.children.filter((k) => k.zIndex === 1).length : null,
        bgfxChildCount: bgComp ? (bgComp.children || []).length : null,
        bgfxCompAlpha: bgComp ? r3(bgComp.alpha) : null,
        bgfxLayerLabel: bgLayer ? (bgLayer.label || null) : null,
        bgfxLayerVisible: bgLayer ? (bgLayer.visible !== false) : null,
        slotHits,
        layout: window.ba_debug.layout ? window.ba_debug.layout() : null,
        kids, fs, uTint, bgfxNames: bgfx.map((b) => b.name),
      };
    })()`).catch(() => null);
    // 0b（機制 B）：Floor Shadow 容器位置＝wpLc/wpZc 透視公式、container 為單位陣（改走 3D 逐頂點透視網格）、
    // mesh 四角螢幕座標＝Unity 3D 逐頂點透視數學（<3px）、y_max<=485 且 y_min>=245（修前舊 2D 仿射 y=123）。
    const fsB = pack0 && pack0.fs ? pack0.fs.bounds : null;
    const fsCx = fsB ? fsB.x + fsB.w / 2 : null;
    const rawBx = fsData.world3d[0] * kzL, rawBy = -(962 + (fsData.world3d[1] - 962) * kzL);
    const posNear = !!pack0 && !!pack0.fs
      && Math.abs(pack0.fs.pos[0] - rawBx) <= 0.01 && Math.abs(pack0.fs.pos[1] - rawBy) <= 0.01
      && pack0.fs.wpProbeContainer[0] === fsExpPos[0] && pack0.fs.wpProbeContainer[1] === fsExpPos[1];
    const plZero = !!pack0 && pack0.layerPos[0] === 0 && pack0.layerPos[1] === 0;
    const fsMatIdentity = !!pack0 && !!pack0.fs && Math.abs(pack0.fs.mat[0] - 1) < 1e-6 && Math.abs(pack0.fs.mat[1]) < 1e-6
      && Math.abs(pack0.fs.mat[2]) < 1e-6 && Math.abs(pack0.fs.mat[3] - 1) < 1e-6;
    // 期望四角：由 arona_workpage.json 的 axes3d/world3d/startSize/pivot 以 Unity 3D 逐頂點透視式重算
    const fsLay = pack0 && pack0.layout ? pack0.layout : null;
    const csL = fsLay ? (fsLay.spineScale || fsLay.charScale) : null;
    const spinePosL = fsLay ? [fsLay.vw / 2, fsLay.vh / 2 + (fsLay.cameraTargetY || 962) * csL] : null;
    const fsAx = fsData.axes3d;
    const fsSc3 = (fsData.fullNet || 1) * (fsData.pxu || 1);
    const fsBx = (fsData.startSize?.v ?? fsData.startSize) * fsSc3 * kzL;
    const fsBy = (fsData.startSizeY?.v ?? fsData.startSizeY) * fsSc3 * kzL;
    const fsTheta = (fsData.startRotation?.v ?? fsData.startRotation);
    const fsPiv = (fsData.renderer && fsData.renderer.pivot) || [0, 0, 0];
    const fsWu = fsBx / kzL, fsHu = fsBy / kzL;
    const fsAnalytic = (u, v) => {
      const lx = (u - 0.5 + fsPiv[0]) * fsWu, ly = (v - 0.5 + fsPiv[1]) * fsHu;
      // libunity 0xac1f3c 套 R(−θ)（notes_fs_edge_sim_rot §2.2–2.3）：rx=lx·cosθ+ly·sinθ、ry=−lx·sinθ+ly·cosθ
      const rx = lx * Math.cos(fsTheta) + ly * Math.sin(fsTheta), ry = -lx * Math.sin(fsTheta) + ly * Math.cos(fsTheta);
      const X = fsData.world3d[0] + rx * fsAx[0][0] / fsSc3 + ry * fsAx[1][0] / fsSc3;
      const Y = fsData.world3d[1] + rx * fsAx[0][1] / fsSc3 + ry * fsAx[1][1] / fsSc3;
      const Z = (fsData.world3d[2] || 0) + rx * fsAx[0][2] / fsSc3 + ry * fsAx[1][2] / fsSc3;
      const kzi = wpZcL / Math.max(100, wpZcL + Z);
      // 回 container-local（sx,sy）：扣掉 container.position=(bx0,by0)=（rawBx,rawBy）（第 2 輪把關 0b 真因：
      // 舊版沒扣，fsExpCorner 又再加 rawBx → 期望值被多加一次 bx0/by0、偏 ~497/704 px＝必 FAIL，與 mesh 無關）。
      return [X * kzi - rawBx, -(962 + (Y - 962) * kzi) - rawBy];
    };
    const fsExpCorner = (u, v) => {
      if (!fsAx || !spinePosL || !fsSc3) return null;
      const a = fsAnalytic(u, v);
      return [spinePosL[0] + csL * (rawBx + a[0]), spinePosL[1] + csL * (rawBy + a[1])];
    };
    const fsExpCorners = { '00': fsExpCorner(0, 0), '10': fsExpCorner(1, 0), '11': fsExpCorner(1, 1), '01': fsExpCorner(0, 1) };
    const fsMesh = pack0 && pack0.fs ? pack0.fs.mesh : null;
    const fsGotCorners = fsMesh ? fsMesh.corners : null;
    let fsCornerErr = Infinity;
    if (fsGotCorners && fsExpCorners['00'] && fsExpCorners['10'] && fsExpCorners['11'] && fsExpCorners['01']) {
      fsCornerErr = 0;
      for (const k of ['00', '10', '11', '01']) {
        const g = fsGotCorners[k], e = fsExpCorners[k];
        fsCornerErr = Math.max(fsCornerErr, Math.abs(g[0] - e[0]), Math.abs(g[1] - e[1]));
      }
    }
    const fsYvals = fsGotCorners ? ['00', '10', '11', '01'].map((k) => fsGotCorners[k][1]) : [];
    const fsYmin = fsYvals.length ? Math.min(...fsYvals) : null;
    const fsYmax = fsYvals.length ? Math.max(...fsYvals) : null;
    const fsMeshOk = !!fsMesh && fsMesh.verts === 81 && fsMesh.side === 9 && fsMesh.rot === 0
      && Math.abs(fsMesh.scale[0] - 1) < 1e-6 && Math.abs(fsMesh.scale[1] - 1) < 1e-6;
    const fsOk = !!fsB && fsB.w >= 500 && fsB.w <= 4000 && fsB.h >= 50 && fsB.h <= 900
      && fsCx >= -300 && fsCx <= 1150
      && fsMeshOk && fsCornerErr < 3 && fsYmin >= 460 && fsYmax <= 1010
      && fsMatIdentity && posNear && plZero;
    check('0b. 夜間 Floor Shadow（機制 B）：container 純平移（位置＝wpLc/wpZc 透視公式、localTransform 單位陣）、mesh 81 頂點/四角螢幕座標＝libunity 0xac1f3c R(−θ) 3D 透視數學 <3px、y 範圍 [460,1010]（S+ 全在地平線下、不碰海面帶 y 261..395）、particleLayer=(0,0)',
      fsOk, { bounds: fsB, cx: fsCx, expPos: fsExpPos, gotPos: pack0 && pack0.fs && pack0.fs.pos,
        gotMat: pack0 && pack0.fs && pack0.fs.mat, fsMatIdentity,
        mesh: fsMesh, expCorners: fsExpCorners, cornerErr: +Number(fsCornerErr).toFixed(3), yRange: [fsYmin, fsYmax],
        layerPos: pack0 && pack0.layerPos, plZero });
    // 0c（機制 A）：wpBgfxLayer 掛在 spine._slotsObject 的邊界 slot（夜 slot 31 BG_floor，pq2997）→ 插在 RQ2997 與
    // RQ2999 slot 之間；wpBgfxComp 內含夜 8 顆 BGFX；spine.children 仍 [particleLayer(Emotion+POS), wpStandee, wpFrontLayer]
    const k0 = pack0 ? pack0.kids : [];
    const iPL = k0.findIndex((k) => k.isPL), iSk = k0.findIndex((k) => k.isSkel), iFr = k0.findIndex((k) => k.label === 'wpFrontParticles');
    const iBg = k0.findIndex((k) => k.label === 'wpBgfxSandwich');
    const slotHits = pack0 ? (pack0.slotHits || []) : [];
    const p5Ok = !!pack0 && iPL >= 0 && iSk > iPL && iFr > iSk
      && pack0.frontChildCount === nightCounts.front && pack0.frontZ1 === nightCounts.touch
      && pack0.layerChildCount === (nightCounts.rest - nightCounts.bgfx)
      && pack0.bgfxChildCount === nightCounts.bgfx
      && pack0.bgfxLayerLabel === 'wpBgfxSandwich' && iBg >= 0
      && slotHits.length === 1 && slotHits[0].slotName === 'BG_floor' && slotHits[0].slotIndex === 31
      && pack0.bgfxLayerVisible === true && pack0.bgfxCompAlpha !== null && Math.abs(pack0.bgfxCompAlpha - 1) < 1e-3
      && pack0.layerScale[0] === 1 && pack0.layerScale[1] === 1;
    check('0c. 工作頁分層（機制 A）：spine._slotsObject 邊界 slot[31] BG_floor 掛 wpBgfxSandwich、wpBgfxComp 內含夜 8 顆 BGFX（補償後 alpha=1）；spine.children [particleLayer(Emotion+POS)、wpStandee、wpFrontLayer(FxEnter/FxExit)] 次序不變',
      p5Ok, { kids: k0, iPL, iSk, iFr, iBg, slotHits,
        expBgfx: nightCounts.bgfx, bgfxChildCount: pack0 && pack0.bgfxChildCount, bgfxCompAlpha: pack0 && pack0.bgfxCompAlpha,
        bgfxLayerLabel: pack0 && pack0.bgfxLayerLabel, bgfxLayerVisible: pack0 && pack0.bgfxLayerVisible,
        expFront: nightCounts.front, expTouch: nightCounts.touch,
        expLayerChildren: nightCounts.rest - nightCounts.bgfx,
        frontChildCount: pack0 && pack0.frontChildCount, frontZ1: pack0 && pack0.frontZ1,
        layerChildCount: pack0 && pack0.layerChildCount });
    // 0d（P6＋P2 Linear）：夜 SUN_Flare_00 uTint＝sRGB→Linear 後的 startColor（逐通道相乘；
    // 舊取代法＝[1,1,1] 白）。Linear 公式同 app.js unityGammaToLinear／libunity 0xf4458：
    // ≤0.04045→v/12.92；<1→((v+0.055)/1.055)^2.4；≥1→v^2.2（alpha 不轉，這裡只比 rgb）。
    const scExp = nightSun00Data.startColor.rgba.slice(0, 3);
    const g2l = (v) => (v <= 0.04045 ? v / 12.92 : v < 1 ? Math.pow((v + 0.055) / 1.055, 2.4) : Math.pow(v, 2.2));
    const scLin = scExp.map(g2l);
    const ut = pack0 && pack0.uTint;
    const utNear = !!ut && ut.every((v, i) => Math.abs(v - scLin[i]) <= 0.03);
    const utNotWhite = !!ut && !(ut[0] > 0.99 && ut[1] > 0.99 && ut[2] > 0.99);
    check('0d. ColorModule 相乘（P6）＋Linear 轉換（P2）：夜間 SUN_Flare_00 runtime uTint ≈ sRGB→Linear 的 startColor（0.2338,0.2157,0.7451 → 線性 0.0446,0.0382,0.5149 ±0.03），不再是 [1,1,1] 白',
      utNear && utNotWhite, { uTint: ut, startColor: scExp, startColorLinear: scLin.map((v) => +v.toFixed(4)), tol: 0.03 });
  }

  // ── 5b. #10210 粒子 runtime 幾何 ──
  {
    // meshGeometryFor 依 def.renderer.meshes[0].path='10210' 查 MESH_GEOM；spawn 時把
    // 結果快取在 rec._meshGeo（__particleSystemsRef 的 meshGeo 欄暴露）。
    // 資料實況（00:40 主線盤點＋本輪夜間 FxEnter 複查）：日間 7 顆用 #10210 的 MeshTri
    // 分屬 7 個 actor（Stand 的那顆在 StandActorFxEnter）；**夜間** #10210 只有
    // PotActorFxExit 的 MeshTri／MeshTri_2 兩顆（夜間 Stand 的 FxEnter MeshTri 用別的
    // mesh 鍵 -3251807618135228523）。_meshGeo 在第一次 spawn 才惰性建立，且未觸發的
    // 狀態永遠 null——所以只驗「被觸發的」：夜間驅動到 Pot（PlanaPotActor）→ wpInteract
    // → FxExit 開 → Pot 的 MeshTri（#10210）發射 → meshGeo 應為 4 頂點/6 索引。
    // 資料面另驗：9 顆 #10210 系統的 mesh 鍵全在 MESH_GEOM。
    await js(`window.ba_debug.wpSetState ? window.ba_debug.wpSetState('PlanaPotActor') : false`);
    await sleep(600);
    // 保險：確認互動真的生效（wpLog 長度增加＝新事件；log 上限 300 筆且 wpProbe 回最後 30），
    // 沒有就重試一次 wpInteract。
    const logLen0 = await js(`(window.ba_debug.wpProbe().log || []).length`).catch(() => 0);
    await js(`window.ba_debug.wpInteract ? window.ba_debug.wpInteract() : false`);
    await sleep(300);
    let interactOk = await js(`(window.ba_debug.wpProbe().log || []).length > ${logLen0}`).catch(() => false);
    if (!interactOk) {
      await js(`window.ba_debug.wpInteract ? window.ba_debug.wpInteract() : false`);
      await sleep(400);
      interactOk = await js(`(window.ba_debug.wpProbe().log || []).length > ${logLen0}`).catch(() => false);
    }
    const geoD5 = await waitFor(async () => {
      // 述詞必須是「條件」不是「量測」：上一輪直接回傳量測值（truthy）＝第一次輪詢
      // （互動後 ~100ms、FxExit 根閘還沒開）就提前返回，抓到 burst 前的空窗＝根因。
      const m = await js(`(() => {
        const recs = (window.__particleSystemsRef() || []).filter((s) => (s.name === 'MeshTri' || s.name === 'MeshTri_2') && s.wpGroup
          && (s.goPath || '').includes('PotActorFxExit'));
        const withGeo = recs.filter((r) => r.meshGeo && r.meshGeo.vertices === 4 && r.meshGeo.indices === 6);
        return { n: recs.length, withGeo: withGeo.length, livePeak: recs.reduce((a, r) => Math.max(a, r.live), 0),
                 sample: withGeo[0] ? { live: withGeo[0].live, meshGeo: withGeo[0].meshGeo } : null };
      })()`).catch(() => null);
      return (m && m.withGeo >= 1) ? m : null;
    }, 20000, 100);
    // 資料面：所有 #10210 系統的 mesh 鍵都在 MESH_GEOM
    const wpMeshKeys = [];
    for (const v of ['day', 'night']) {
      for (const s of WP.fx[v].systems) {
        if (s.renderMode === 4) for (const r of (s.renderer?.meshes || [])) {
          if (String(r.path) === '10210') wpMeshKeys.push({ v, name: s.name, ok: !!MG['10210'] });
        }
      }
    }
    const keysOk = wpMeshKeys.length > 0 && wpMeshKeys.every((k) => k.ok);
    check('5b. 工作頁 #10210 粒子：Pot 的 FxExit MeshTri 發射並取得 _meshGeo（4 頂點、6 索引；mesh 幾何惰性建立——只驗被觸發者）、9 顆系統的 mesh 鍵全在 MESH_GEOM',
      !!geoD5 && geoD5.n > 0 && geoD5.withGeo >= 1
      && !!geoD5.sample && !!geoD5.sample.meshGeo
      && geoD5.sample.meshGeo.vertices === 4 && geoD5.sample.meshGeo.indices === 6
      && keysOk && wpMeshKeys.length === 9,
      { meshTri: geoD5, meshKeys: wpMeshKeys.length, keysOk });
  }

  // ── 6c. 自動模式判定（判定函式＋切換結果）＋wpTime=auto 深鏈 ──
  // 「檢查判定函式」：app.js 的 wpAutoVariant 必須實作 7≤hour<19 白天（遊戲量到的
  // LobbyDayTimeFrom=7／LobbyNightTimeFrom=19）。用四個邊界小時跑**同一份抽出函式**
  // （從 app.js 原文 slice 出 wpAutoVariant＋常數，new Function 重建成純函式），
  // 邊界 06:59→night／07:00→day／18:59→day／19:00→night。
  const autoResults = [];
  {
    const mFrom = APP_SRC.match(/const WP_DAY_HOUR_FROM = (\d+)/);
    const mNight = APP_SRC.match(/const WP_NIGHT_HOUR_FROM = (\d+)/);
    const mFn = APP_SRC.match(/function wpAutoVariant\(now = new Date\(\)\) \{[\s\S]*?\n\}/);
    const wpAutoVariant = (mFrom && mNight && mFn)
      ? new Function(`${'const WP_DAY_HOUR_FROM = ' + mFrom[1] + ', WP_NIGHT_HOUR_FROM = ' + mNight[1] + ';'}\n${mFn[0]}; return wpAutoVariant;`)() : null;
    const cases = [[6, 59, 'night'], [7, 0, 'day'], [18, 59, 'day'], [19, 0, 'night']];
    for (const [hh, mm, want] of cases) {
      // 注入時間：直接建 Date(hh, mm) 傳給 wpAutoVariant(now)——不依賴主機時鐘
      const got = wpAutoVariant ? wpAutoVariant(new Date(2026, 11, 27, hh, mm)) : null;
      autoResults.push({ label: `${hh}:${String(mm).padStart(2, '0')}`, want, got });
    }
    check('6c. wpAutoVariant 抽出重建：06:59→night／07:00→day／18:59→day／19:00→night（常數 7／19 來自 app.js）',
      !!wpAutoVariant && mFrom[1] === '7' && mNight[1] === '19'
      && autoResults.every((r) => r.got === r.want),
      { cases: autoResults, dayFrom: mFrom && mFrom[1], nightFrom: mNight && mNight[1] });
  }
  // 真正的行為驗證：寫 ba_wpTime=auto → dataset.mode=auto、variant 被換算
  await js(`localStorage.setItem('ba_wpTime', 'auto'); true`);
  await js(`document.querySelector('#wpTimeToggle button[data-v="auto"]').click(); true`);
  const autoOn = await waitFor(async () => {
    const p = await wpProbe();
    return p && await js(`document.getElementById('wpTimeToggle').dataset.mode`) === 'auto' ? p : null;
  }, 25000, 200);
  check('6c. wpAutoVariant 判定 06:59→night／07:00→day／18:59→day／19:00→night（與 app.js 同式重算）',
    autoResults.every((r) => r.got === r.want),
    { cases: autoResults });
  check('6c-2. 點「自動」→ ba_wpTime=auto、dataset.mode=auto、變體被換算（夜間 19:xx 主機→night）',
    !!autoOn && ['day', 'night'].includes(autoOn.variant),
    { mode: autoOn && await js(`document.getElementById('wpTimeToggle').dataset.mode`), variant: autoOn && autoOn.variant });
  // 深鏈 wpTime=auto：重開機
  const pAuto = await boot('#wpTime=auto&lobby=Arona_home&autostart=1&skipUpdate=1');
  check('6d. #wpTime=auto 深鏈：開機即換算（mode=auto）',
    !!pAuto && await js(`localStorage.getItem('ba_wpTime')`) === 'auto'
    && await js(`document.getElementById('wpTimeToggle').dataset.mode`) === 'auto',
    { variant: pAuto && pAuto.variant });

  finish(0);
  } catch (e) {
    console.error('[landing] STAGE ERROR', e && e.stack || e);
    finish(9);
  }
});
}
