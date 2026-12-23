// prod_package_smoke.mjs — 打包版（release/linux-unpacked）煙霧測試（2026-12-20）
// 所有 dev 探針（ui20／ui26…）跑的都是 vite 5173 的未打包版；這支改走打包版真實路徑：
// file://index.prod.html＋app:// 協議＋vite bundle＋冷啟動（全新 profile 下載 pack）。
// 第一次跑就抓到 4 個「只有打包版才會出現」的缺陷（各自已修並另有單元探針）：
//   ① 啟動即閃退：main-i18n.js 不在 build.files（tests/package_files_test.mjs）
//   ② Now Loading 16 張 sprite 破圖：vite inline 的 data: 被 assetUrl 加前綴（tests/nl_sprite_src_test.mjs）
//   ③ BGM／語音／PV 音軌載入失敗：app:// 沒有 Content-Length、不支援 Range（tests/app_protocol_range_main.js）
//   ④ 接進 WebAudio 的媒體被 CORS 靜音：元素需要 crossOrigin（tests/media_cors_test.mjs）
// 流程：冷啟動 → 進廳 → app:// 資產 → 試播舞台 → 設定 → 選廳 → 換廳 Now Loading → 媒體（Range／音訊圖輸出）
// 紀律：--mute-audio＋setAudioMuted；一次一實例；收尾以 PID 精準清除並驗證歸零；產物放 tests/.out/（不放 /tmp）。
// 執行：npm run build:dir && xvfb-run -a node tests/prod_package_smoke.mjs
//   環境變數：PROD_BURST=1 另存開機／換廳連續影格；PROD_KEEP=1 保留下載的 profile；PROD_HASH 覆寫啟動 hash。
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = ROOT;
const OUT = path.join(ROOT, 'tests', '.out', 'prod_smoke');
const EXE_DIR = path.join(APP, 'release', 'linux-unpacked');
const EXE = path.join(EXE_DIR, 'ba-memorial-lobby');
const PAT = 'release/linux-unpacked/';
const require = createRequire(path.join(APP, 'package.json'));
const { _electron } = require('playwright');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sh = (c, a) => { try { const r = spawnSync(c, a, { encoding: 'utf8', timeout: 15000 }); return (r.stdout || '').trim(); } catch { return ''; } };
const procs = () => sh('pgrep', ['-f', PAT]).split('\n').map((s) => s.trim()).filter((s) => s && s !== String(process.pid) && s !== String(process.ppid));
const results = [];
const check = (id, ok, detail = '') => {
  results.push({ id, ok: !!ok, detail: String(detail).slice(0, 800) });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}${detail ? '  — ' + String(detail).slice(0, 500) : ''}`);
};
const shot = (name) => page.screenshot({ path: path.join(OUT, 'shots', name) }).then(() => `prod/shots/${name}`);

if (process.platform !== 'linux') { console.error('只在 Linux 上跑（對象是 release/linux-unpacked）'); process.exit(2); }
if (!fs.existsSync(EXE)) { console.error(`找不到 ${EXE}——先跑 npm run build:dir`); process.exit(2); }
if (!process.env.DISPLAY) { console.error('沒有 DISPLAY——請用 xvfb-run -a node tests/prod_package_smoke.mjs'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
// 排他鎖：一次只准一個實例（stale 150s 自動收回）
const LOCK = path.join(OUT, 'play.lock');
let releaseLock = () => {};
try {
  const fd = fs.openSync(LOCK, 'wx'); fs.writeSync(fd, JSON.stringify({ pid: process.pid, at: new Date().toISOString() })); fs.closeSync(fd);
  releaseLock = () => { try { fs.unlinkSync(LOCK); } catch {} };
} catch (e) {
  if (e.code !== 'EEXIST') throw e;
  const st = fs.statSync(LOCK);
  if (Date.now() - st.mtimeMs < 150000) { console.error('另一個打包版煙霧測試正在跑（tests/.out/prod_smoke/play.lock）'); process.exit(2); }
  fs.unlinkSync(LOCK); console.log('收回 stale 鎖'); process.exit(2);
}
const xdg = path.join(OUT, 'xdg-cold');
if (process.env.PROD_FRESH !== '0') fs.rmSync(xdg, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });
const pre = procs();
if (pre.length) { console.log('ABORT：打包版已在執行', pre.join(',')); process.exit(2); }
if (sh('pgrep', ['-x', 'electron'])) { console.log('ABORT：已有 electron 在跑'); process.exit(2); }

const conLog = new Map();      // renderer console（error/warning）→ 次數
const mainLog = new Map();     // 主行程 stderr
const pageErrors = [];
const httpErr = new Map();     // status≥400 的回應 → 次數
const reqFailed = new Map();   // 網路層失敗（非 HTTP 狀態）→ 次數
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const short = (u) => String(u)
  .replace(/^file:\/\/.*?\/resources\/app\.asar\//, 'asar://')
  .replace(new RegExp('^file://' + esc(path.join(OUT, 'xdg-cold', 'BA Memorial Lobby', 'assets')) + '/', 'i'), 'userData://assets/')
  .slice(0, 150);
const T0 = Date.now();
const el = () => ((Date.now() - T0) / 1000).toFixed(1) + 's';
let page = null;

function cleanup() {
  const before = procs();
  for (const pid of before) { try { process.kill(Number(pid), 'SIGTERM'); } catch {} }
  for (let i = 0; i < 24 && procs().length; i++) spawnSync('sleep', ['0.25']);
  for (const pid of procs()) { try { process.kill(Number(pid), 'SIGKILL'); } catch {} }
  spawnSync('sleep', ['0.5']);
  const after = procs();
  return { before: before.length, after: after.length, afterPids: after.join(','), electronLeft: sh('pgrep', ['-x', 'electron']) };
}

// 頁面快照（輪詢用）：開機畫面／Now Loading／HUD／intro 狀態
const snap = () => page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const vis = (el) => { if (!el) return false; const cs = getComputedStyle(el); return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05; };
  const fade = q('#fade');
  const nl = q('#nlNow');
  const tip = q('#nlTipImg');
  const imgs = nl ? [...nl.querySelectorAll('img')] : [];
  const boot = q('#bootLoadingText') || q('#bootText') || q('.boot-text');
  return {
    fadeOn: !!fade && (fade.classList.contains('on') || parseFloat(getComputedStyle(fade).opacity) > 0.05),
    lsOn: vis(q('#loadingScreen')),
    hud: !!q('#hudCapsule') && !!q('#hudLeft'),
    introBlock: window.ba_debug?.state?.().introBlock ?? null,
    nlImgs: imgs.length,
    nlLoaded: imgs.filter((i) => i.complete && i.naturalWidth > 0).length,
    nlFallback: nl ? nl.classList.contains('nl-fallback') : null,
    tip: tip ? { src: tip.getAttribute('src'), nw: tip.naturalWidth, nh: tip.naturalHeight, complete: tip.complete, shown: vis(tip) } : null,
    boot: boot ? boot.textContent.trim().slice(0, 90) : null,
  };
}).catch((e) => { if (/沒回報/.test(String(e))) throw e; return { err: String(e).slice(0, 120) }; });

let nlDetail = null;
async function watchUntil(pred, maxMs, shotName, burstPrefix) {
  const t0 = Date.now(); let last = null, shotDone = false, lastBoot = null, n = 0;
  const nlSeen = [], bootLog = [];
  const burst = process.env.PROD_BURST === '1' && burstPrefix;
  while (Date.now() - t0 < maxMs) {
    last = await snap();
    if (last.boot && last.boot !== lastBoot) { lastBoot = last.boot; bootLog.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${last.boot}`); }
    if (last.fadeOn && last.tip && last.tip.complete && last.tip.nw > 0 && last.nlImgs > 0) {
      nlSeen.push({ t: Math.round((Date.now() - t0) / 100) / 10, nlLoaded: last.nlLoaded, nlImgs: last.nlImgs, nw: last.tip.nw, nh: last.tip.nh, src: String(last.tip.src).split('/').pop(), fallback: last.nlFallback });
      if (!shotDone && shotName) { shotDone = true; await shot(shotName); }
      if (!nlDetail) {
        nlDetail = await page.evaluate(() => {
          const q = (s) => document.querySelector(s);
          const cs = (el) => (el ? getComputedStyle(el) : null);
          const st = (el) => (el ? { display: cs(el).display, opacity: cs(el).opacity, rect: (() => { const b = el.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; })() } : null);
          const imgs = [...document.querySelectorAll('#nlNow img')];
          const sp = q('#settingsPanel'), ip = q('#infoPanel'), sd = q('#sidePanel');
          return {
            nlNow: st(q('#nlNow')), nlWord: st(q('#nlWord')), nlIcon: st(q('#nlIcon')), fade: st(q('#fade')),
            imgs: imgs.map((i) => ({ id: i.id, src: String(i.getAttribute('src') || '').slice(0, 48), complete: i.complete, nw: i.naturalWidth })),
            panels: { settings: { cls: sp?.className, aria: sp?.getAttribute('aria-hidden'), opacity: cs(sp)?.opacity, display: cs(sp)?.display }, info: { cls: ip?.className, aria: ip?.getAttribute('aria-hidden') }, side: { cls: sd?.className, aria: sd?.getAttribute('aria-hidden') } },
            loadingScreen: st(q('#loadingScreen')),
            body: document.body.className,
          };
        }).catch((e) => ({ err: String(e).slice(0, 120) }));
      }
    }
    if (burst) { n++; await shot(`${burstPrefix}_${String(n).padStart(2, '0')}.png`); }
    if (pred(last)) return { ok: true, last, nlSeen, bootLog, ms: Date.now() - t0, shotDone };
    await sleep(200);
  }
  return { ok: false, last, nlSeen, bootLog, ms: Date.now() - t0, shotDone };
}
const isReady = (s) => !s.err && !s.lsOn && s.hud && !s.fadeOn;
// 開場必須真的播完（introBlock 變 false 並維持 3 次取樣）。2026-12-20 缺陷⑤：渲染拋例外會讓
// Pixi ticker 永久停止，「還活著」（DOM 在、BGM 在）與「畫面正常」是兩件事——這裡驗後者。
async function waitIntroDone(maxMs) {
  const t0 = Date.now(); let stable = 0;
  while (Date.now() - t0 < maxMs) {
    const b = await page.evaluate(() => window.ba_debug?.state?.().introBlock).catch(() => true);
    stable = b === false ? stable + 1 : 0;
    if (stable >= 3) return { ok: true, ms: Date.now() - t0 };
    await sleep(300);
  }
  return { ok: false, ms: Date.now() - t0 };
}
// 大廳「畫得出來」的四個直接證據：開場鎖解除、舞臺上沒有持著已銷毀貼圖的物件、白閃已退、
// 「真實螢幕截圖」有內容（彩色像素比例＋亮度標準差）。量螢幕不量 內部狀態：空白案裡 DOM／BGM
// 都活著、introBlock 也會解除不了，但螢幕是整面白。（ba_debug.pixelStats 走的是把舞臺重新萃取成
// canvas 的路，plain 模式的廳量出來是中性灰，與實際畫面不符——不能當輸出判準。）
const lobbyAlive = () => page.evaluate(() => ({
  lobby: window.ba_debug?.dbgLobby?.(),
  introBlock: window.ba_debug?.state?.().introBlock,
  dead: (window.ba_debug?.deadTexScan?.()?.dead || []).map((d) => `${d.path}:${d.lobby || d.label || d.type}:${d.dead}/${d.total}`),
  whiteflash: parseFloat(getComputedStyle(document.getElementById('whiteflash')).opacity),
})).catch((e) => ({ err: String(e).slice(0, 160) }));
async function screenStats(file) {
  const buf = await page.screenshot(file ? { path: path.join(OUT, 'shots', file) } : {});
  return page.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const k = Math.max(1, Math.ceil(img.width / 320));
    const c = document.createElement('canvas'); c.width = Math.floor(img.width / k); c.height = Math.floor(img.height / k);
    const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
    const d = x.getImageData(0, 0, c.width, c.height).data;
    const n = c.width * c.height; let colored = 0, sr = 0, sg = 0, sb = 0; const lum = new Float64Array(n);
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (Math.max(r, g, b) - Math.min(r, g, b) > 40) colored++;
      sr += r; sg += g; sb += b; lum[p] = (r + g + b) / 3;
    }
    const mean = lum.reduce((s, v) => s + v, 0) / n;
    return { w: img.width, h: img.height, coloredPct: +(colored / n * 100).toFixed(1), mean: [sr / n, sg / n, sb / n].map(Math.round),
      lumSd: +Math.sqrt(lum.reduce((s, v) => s + (v - mean) ** 2, 0) / n).toFixed(1) };
  }, buf.toString('base64'));
}
async function checkLobbyAlive(prefix, intro, st, errorsBefore, label, file) {
  check(`${prefix}-intro-finished`, intro.ok, `${label} introBlock=${st.introBlock} ${Math.round(intro.ms / 1000)}s`);
  check(`${prefix}-no-dead-textures-on-stage`, Array.isArray(st.dead) && st.dead.length === 0, `${label} 失效貼圖物件=${JSON.stringify(st.dead).slice(0, 200)}`);
  check(`${prefix}-whiteflash-cleared`, Number(st.whiteflash) < 0.05, `${label} #whiteflash opacity=${st.whiteflash}`);
  const scr = await screenStats(file);
  // 空白案的實測：整面白閃時彩色像素 0%、亮度標準差 ≈4；正常大廳標準差 30–57。彩色比例只是輔助
  // （Asuna 廳本身以白灰為主，實測只有 6%），主力判準是亮度標準差。
  check(`${prefix}-screen-has-content`, scr.coloredPct > 2 && scr.lumSd > 10, `${label} 螢幕截圖 ${JSON.stringify(scr)}`);
  check(`${prefix}-no-uncaught-exception`, pageErrors.length === errorsBefore, `${label} 未捕捉例外 +${pageErrors.length - errorsBefore}：${(pageErrors[errorsBefore] || '').split('\n')[0].slice(0, 140)}`);
}

let app = null;
try {
  console.log(`[${el()}] 啟動打包版（冷啟動、全新 profile）`);
  app = await _electron.launch({
    executablePath: EXE,
    args: ['--mute-audio'],
    cwd: EXE_DIR,
    env: {
      ...process.env,
      // 粒子自 2026-11-20 起預設開（照遊戲），所以這裡不帶 fx 參數＝使用者首次開啟的真實狀態。
      HASH: process.env.PROD_HASH || 'lobby=Hanako_home&autostart=1&vignette=0',
      XDG_CONFIG_HOME: xdg,
      XDG_CACHE_HOME: path.join(xdg, '.cache'),
    },
    timeout: 90000,
  });
  app.process().stderr?.on('data', (d) => {
    for (const line of String(d).split('\n')) if (/error|not found|failed|uncaught|warn|refused/i.test(line)) mainLog.set(line.trim().slice(0, 300), (mainLog.get(line.trim().slice(0, 300)) || 0) + 1);
  });
  page = await app.firstWindow({ timeout: 90000 });
  page.on('console', (m) => { const t = m.type(); if (t === 'error' || t === 'warning') { const k = `[${t}] ${m.text().slice(0, 400)}`; conLog.set(k, (conLog.get(k) || 0) + 1); } });
  page.on('pageerror', (e) => pageErrors.push(String(e?.stack || e).slice(0, 500)));
  // 看門狗：任何 page.evaluate 20 秒沒回報（頁面或主行程沒回應）→ 拋例外 → 進 finally 收尾。
  // 2026-12-20 第一版串流 handler 曾讓主行程 IO 卡死，這支測試跟著無限等待——測試自己不能跟著卡死。
  const rawEval = page.evaluate.bind(page);
  page.evaluate = (fn, arg) => Promise.race([
    rawEval(fn, arg),
    new Promise((_, rej) => setTimeout(() => rej(new Error('page.evaluate 20 秒沒回報（頁面或主行程沒回應）')), 20000)),
  ]);
  const mainPid = app.process().pid;
  const fdN = () => { try { return fs.readdirSync(`/proc/${mainPid}/fd`).length; } catch { return -1; } };
  // 事件處理常式一律包 try/catch：裡面拋例外會變成 uncaughtException、繞過 finally 的收尾
  page.on('response', (r) => { try { const st = r.status(); if (st >= 400) { const k = `${st} [${r.request().resourceType()}] ${short(r.url())}`; httpErr.set(k, (httpErr.get(k) || 0) + 1); } } catch {} });
  page.on('requestfailed', (r) => { try { const k = `FAILED[${r.failure()?.errorText || '?'}] [${r.resourceType()}] ${short(r.url())}`; reqFailed.set(k, (reqFailed.get(k) || 0) + 1); } catch {} });
  try { await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.setAudioMuted(true))); } catch {}
  console.log(`[${el()}] firstWindow`);

  // ── A. 身分：真的是打包版＋prod 頁面
  const main = await app.evaluate(({ app }) => ({ isPackaged: app.isPackaged, version: app.getVersion(), userData: app.getPath('userData') }));
  check('A1-isPackaged', main.isPackaged === true, `version=${main.version} userData=${main.userData}`);
  const url = page.url();
  check('A2-file-prod-html', url.startsWith('file:') && url.includes('index.prod.html'), url.replace(/^file:\/\/\/home\/[^/]+/, '~'));
  const muted = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => { try { return w.webContents.isAudioMuted(); } catch (e) { return 'ERR ' + e.message; } }));
  check('A3-audio-muted', muted.length > 0 && muted.every(Boolean), JSON.stringify(muted));

  // ── B. 冷啟動 → 進廳（真實首次下載路徑）
  const boot = await watchUntil(isReady, 210000, 'prod_01_nowloading_boot.png', 'boot');
  console.log(`[${el()}] 開機輪詢 ok=${boot.ok} ${Math.round(boot.ms / 1000)}s`);
  for (const l of boot.bootLog.slice(0, 30)) console.log('   boot: ' + l);
  check('B1-cold-boot-to-lobby', boot.ok, JSON.stringify(boot.last).slice(0, 300));
  if (nlDetail && !nlDetail.err) {
    const d = nlDetail;
    console.log(`   [第一個 Now Loading 取樣] body="${d.body}" fade=${JSON.stringify(d.fade)} nlNow=${JSON.stringify(d.nlNow)} nlWord=${JSON.stringify(d.nlWord)} nlIcon=${JSON.stringify(d.nlIcon)}`);
    console.log(`   imgs: ${d.imgs.map((i) => `${i.id}:${i.complete ? 'C' : '-'}${i.nw}`).join(' ')}`);
    console.log(`   imgs src 前綴: ${[...new Set(d.imgs.map((i) => i.src.slice(0, 22)))].join(' | ')}`);
    console.log(`   panels: ${JSON.stringify(d.panels)} loadingScreen=${JSON.stringify(d.loadingScreen)}`);
  }
  const nl1 = boot.nlSeen;
  check('B2-nowloading-tip-image-prod', nl1.some((s) => s.nw > 0), JSON.stringify(nl1.slice(-1)));
  check('B3-nowloading-sprites-16-prod', nl1.some((s) => s.nlLoaded === 16 && s.nlImgs === 16), `last=${JSON.stringify(nl1.slice(-1))}`);
  check('B4-nowloading-no-fallback', nl1.length > 0 && nl1.every((s) => s.fallback === false), `samples=${nl1.length}`);
  await page.waitForTimeout(2500);
  await shot('prod_02_lobby_hanako.png');

  // ── C. prod 資產解析：DOM 圖片、CSS 背景 url()、app:// fetch、字型、bundle
  const a = await page.evaluate(async () => {
    const out = { protocol: location.protocol };
    const imgs = [...document.images];
    out.imgsTotal = imgs.length;
    const broken = imgs.filter((i) => i.getAttribute('src') && !(i.complete && i.naturalWidth > 0));
    out.imgsBrokenN = broken.length;
    out.imgsBroken = broken.slice(0, 16).map((i) => `${i.id || i.className || i.parentElement?.id || '?'}:${String(i.getAttribute('src')).slice(0, 44)}`);
    out.imgsAppData = imgs.filter((i) => /^app:\/\/data:/i.test(i.getAttribute('src') || '')).length;
    out.imgSchemes = [...new Set(imgs.map((i) => String(i.getAttribute('src') || '').split(':')[0]))];
    const urls = new Set();
    for (const el of document.querySelectorAll('*')) {
      const bi = getComputedStyle(el).backgroundImage;
      if (!bi || bi === 'none') continue;
      for (const m of bi.matchAll(/url\(["']?([^"')]+)["']?\)/g)) urls.add(m[1]);
    }
    const list = [...urls];
    const load = (u) => new Promise((r) => {
      const im = new Image(); const t = setTimeout(() => r({ u, ok: false, why: 'timeout' }), 8000);
      im.onload = () => { clearTimeout(t); r({ u, ok: im.naturalWidth > 0, w: im.naturalWidth }); };
      im.onerror = () => { clearTimeout(t); r({ u, ok: false, why: 'error' }); };
      im.src = u;
    });
    const res = await Promise.all(list.map(load));
    out.bgUrls = list.length;
    out.bgSchemes = [...new Set(list.map((u) => u.split(':')[0]))];
    out.bgBroken = res.filter((r) => !r.ok).slice(0, 20);
    const f = async (u) => { try { const r = await fetch(u); const b = await r.arrayBuffer(); return { status: r.status, type: r.headers.get('content-type'), bytes: b.byteLength }; } catch (e) { return { err: String(e).slice(0, 120) }; } };
    out.app = {
      i18n: await f('app://assets/ui/ui_i18n.json'),
      loading_ogg: await f('app://assets/ui/ui_loading.ogg'),
      arona_png: await f('app://assets/ui/loading_arona.png'),
      meta: await f('app://assets/ui/ui_sprites_meta.json'),
    };
    // document.fonts.check() 對不存在的字族也回 true → 改直接看 FontFace.status
    out.fonts = [...new Set([...document.fonts].filter((x) => /^BA /.test(x.family)).map((x) => x.family + ':' + x.status))];
    out.fontCheck = { baLoaded: [...document.fonts].filter((x) => /^BA /.test(x.family) && x.status === 'loaded').length };
    out.scripts = [...document.scripts].map((s) => s.src ? s.src.split('/').pop() : '(inline ' + s.textContent.trim().length + 'ch)');
    out.baKeys = Object.keys(window.ba || {});
    out.lang = document.documentElement.lang;
    out.hudText = (document.querySelector('#hudLeft')?.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 80);
    return out;
  });
  check('C1-protocol-file', a.protocol === 'file:', a.protocol);
  check('C2-dom-images-ok', a.imgsBrokenN === 0, `total=${a.imgsTotal} broken=${a.imgsBrokenN} app://data:=${a.imgsAppData} ${JSON.stringify(a.imgsBroken).slice(0, 420)}`);
  check('C3-css-background-urls-ok', a.bgUrls > 0 && a.bgBroken.length === 0, `urls=${a.bgUrls} schemes=${JSON.stringify(a.bgSchemes)} broken=${JSON.stringify(a.bgBroken)}`);
  check('C4-app-fetch-i18n', a.app.i18n.status === 200 && /json/.test(a.app.i18n.type || ''), JSON.stringify(a.app.i18n));
  check('C5-app-fetch-ui-loading-ogg', a.app.loading_ogg.status === 200 && a.app.loading_ogg.bytes > 0, JSON.stringify(a.app.loading_ogg));
  check('C6-app-fetch-arona-png', a.app.arona_png.status === 200 && a.app.arona_png.bytes > 0, JSON.stringify(a.app.arona_png));
  check('C7-fonts-loaded', a.fontCheck.baLoaded > 0, `loaded=${a.fontCheck.baLoaded} ${JSON.stringify(a.fonts).slice(0, 300)}`);
  check('C8-prod-bundle-scripts', a.scripts.some((s) => /^index-.*\.js$/.test(s)), JSON.stringify(a.scripts));
  check('C9-preload-bridge', a.baKeys.length > 0, `window.ba keys=${JSON.stringify(a.baKeys).slice(0, 300)}`);
  console.log('   hud:', a.hudText, '| lang:', a.lang);
  const fdBoot = fdN();

  // ── D. UI 2.6：試播舞台（按播放收起面板）
  let ib = null;
  for (let i = 0; i < 180; i++) { ib = await page.evaluate(() => window.ba_debug?.state?.().introBlock); if (ib === false) break; await sleep(500); }
  check('D0-intro-finished', ib === false, `introBlock=${ib} @${el()}`);
  const bgmOk = (b) => !!b && !!b.src && b.paused === false && b.dead === false;
  const bgm0 = await page.evaluate(() => window.ba_debug?.bgm?.() || null);
  check('G0-app-bgm-playing', bgmOk(bgm0), JSON.stringify(bgm0));   // 缺陷③：打包版 BGM 元素曾載入失敗（src 被 error handler 清成 null）
  await page.evaluate(() => document.getElementById('btnInfo').click());
  await sleep(500);
  const infoOpen = await page.evaluate(() => { const p = document.getElementById('infoPanel'); return { open: p.classList.contains('open'), aria: p.getAttribute('aria-hidden'), plays: document.querySelectorAll('#infoLines .line .play').length, disabled: document.querySelectorAll('#infoLines .line .play[disabled]').length }; });
  check('D1-info-panel-open', infoOpen.open && infoOpen.aria === 'false', JSON.stringify(infoOpen));
  await shot('prod_03_info_panel.png');
  if (infoOpen.plays > 0) {
    await page.evaluate(() => document.querySelector('#infoLines .line .play').click());
    await sleep(700);
    const st = await page.evaluate(() => {
      const bar = document.getElementById('previewBar');
      const cs = bar ? getComputedStyle(bar) : null;
      const info = document.getElementById('infoPanel');
      return {
        stage: document.body.classList.contains('preview-stage'),
        bar: !!bar && cs.display !== 'none' && parseFloat(cs.opacity) > 0.5,
        infoHidden: info.getAttribute('aria-hidden') === 'true' || info.inert === true,
        idx: document.getElementById('pbIdx')?.textContent, text: document.getElementById('pbText')?.textContent.slice(0, 30),
        active: document.activeElement?.id || document.activeElement?.className,
      };
    });
    check('D2-preview-stage-entered', st.stage && st.bar && st.infoHidden, JSON.stringify(st));
    await sleep(1200);
    await shot('prod_04_preview_stage.png');
    let ended = false; const t0 = Date.now();
    while (Date.now() - t0 < 30000) { const s = await page.evaluate(() => document.body.classList.contains('preview-stage')); if (!s) { ended = true; break; } await sleep(400); }
    const fin = await page.evaluate(() => ({ stage: document.body.classList.contains('preview-stage'), open: document.getElementById('infoPanel').classList.contains('open'), aria: document.getElementById('infoPanel').getAttribute('aria-hidden'), active: document.activeElement?.className || document.activeElement?.id }));
    check('D3-preview-ends-back-to-list', ended && !fin.stage && fin.open && fin.aria === 'false', `ended=${ended} in ${((Date.now() - t0) / 1000).toFixed(1)}s ${JSON.stringify(fin)}`);
  } else {
    check('D2-preview-stage-entered', false, '沒有可播放的台詞（plays=0）');
    check('D3-preview-ends-back-to-list', false, 'skipped');
  }
  await page.keyboard.press('Escape');
  await sleep(400);
  const closed = await page.evaluate(() => { const p = document.getElementById('infoPanel'); return { open: p.classList.contains('open'), aria: p.getAttribute('aria-hidden'), stage: document.body.classList.contains('preview-stage') }; });
  check('D4-esc-closes-info', !closed.open && closed.aria === 'true' && !closed.stage, JSON.stringify(closed));

  // ── E. 設定面板
  await page.evaluate(() => document.getElementById('btnCtlSettings').click());
  await sleep(600);
  const set = await page.evaluate(() => { const p = document.getElementById('settingsPanel'); const cs = getComputedStyle(p); return { open: p.classList.contains('open') || p.getAttribute('aria-hidden') === 'false', shown: cs.display !== 'none' && parseFloat(cs.opacity) > 0.5, title: document.getElementById('setDialogTitle')?.textContent?.trim(), tabs: [...document.querySelectorAll('#settingsPanel [role="tab"], #settingsPanel .set-tabs button')].length }; });
  check('E1-settings-panel-opens', set.open && set.shown, JSON.stringify(set));
  await shot('prod_05_settings.png');
  await page.keyboard.press('Escape');
  await sleep(400);

  // ── F. 選廳面板 → 換廳（第二個 Now Loading）
  await page.evaluate(() => document.getElementById('btnStudents').click());
  await sleep(800);
  const cards = await page.evaluate(() => ({ open: document.getElementById('sidePanel').classList.contains('open'), n: document.querySelectorAll('#sbList .sp-card').length, list: [...document.querySelectorAll('#sbList .sp-card')].slice(0, 8).map((c) => ({ key: c.dataset.key, sel: c.classList.contains('sel'), name: (c.querySelector('.sp-plate > span')?.textContent || '').trim().slice(0, 24) })) }));
  check('F1-picker-opens', cards.open && cards.n > 0, `cards=${cards.n} ${JSON.stringify(cards.list.slice(0, 4))}`);
  await shot('prod_06_picker.png');
  const target = cards.list.find((c) => c.key && !c.sel) || cards.list.find((c) => c.key);
  if (target) {
    await page.evaluate((k) => { const c = document.querySelector(`#sbList .sp-card[data-key="${k}"]`); c?.click(); }, target.key);
    await sleep(400);
    const picked = await page.evaluate(() => { const ok = document.getElementById('spOk'); return { selected: document.querySelectorAll('#sbList .sp-card.sel').length, okDisabled: ok ? ok.disabled : null, counter: (document.querySelector('#sidePanel .sp-count, #spCount')?.textContent || '').trim().slice(0, 20) }; });
    console.log('   選卡後：', JSON.stringify(picked));
    await page.evaluate(() => document.getElementById('spOk')?.click());
    await sleep(350);   // 等換廳流程真的啟動（否則第一個取樣仍是 ready）
    const sw = await watchUntil(isReady, 200000, 'prod_07_nowloading_switch.png', 'switch');
    console.log(`[${el()}] 換廳輪詢 ok=${sw.ok} ${Math.round(sw.ms / 1000)}s → ${target.key}`);
    for (const l of sw.bootLog.slice(0, 20)) console.log('   switch: ' + l);
    check('F2-switch-to-second-lobby', sw.ok, `target=${target.key} ${JSON.stringify(sw.last).slice(0, 200)}`);
    const nl2 = sw.nlSeen;
    check('F3-switch-nowloading-tip+16sprites', nl2.some((s) => s.nw > 0 && s.nlLoaded === 16), JSON.stringify(nl2.slice(-1)));
    await page.waitForTimeout(2500);
    await shot('prod_08_lobby_second.png');
    // location.hash 不會變（hash 只是啟動時的輸入，app.js 沒有任何寫入 hash 的程式）→ 驗選廳面板的「目前大廳」標記
    await page.evaluate(() => document.getElementById('btnStudents').click());
    await sleep(700);
    const cur = await page.evaluate(() => [...document.querySelectorAll('#sbList .sp-card.cur')].map((c) => c.dataset.key));
    check('F4-current-lobby-marker', cur.length === 1 && cur[0] === target.key, `target=${target.key} cur=${JSON.stringify(cur)}`);
    await page.evaluate(() => document.getElementById('spCancel')?.click());
    await sleep(500);
    const bgm1 = await page.evaluate(() => window.ba_debug?.bgm?.() || null);
    check('G1-app-bgm-playing-after-switch', bgmOk(bgm1), JSON.stringify(bgm1));
  } else {
    check('F2-switch-to-second-lobby', false, '找不到可切換的廳');
  }

  // ── G. 媒體（缺陷③④的端到端驗證）：app:// 要支援 Range；接進 WebAudio 圖的元素要有 crossOrigin
  const lobbyNow = target ? target.key : 'Hanako_home';
  const g = await page.evaluate(async (lobbyKey) => {
    const bgmFile = () => window.ba_debug?.bgm?.()?.file || 'Theme_09.ogg';
    const probeMedia = async (url, kind) => {
      const el = kind === 'video' ? document.createElement('video') : new Audio();
      el.preload = 'auto'; el.crossOrigin = 'anonymous'; el.src = url;
      const st = { url: String(url).slice(-46), kind: kind || 'audio' };
      el.addEventListener('error', () => { st.errCode = el.error?.code; st.errMsg = el.error?.message; }, { once: true });
      const t0 = performance.now();
      while (performance.now() - t0 < 9000 && el.readyState < 3 && !st.errCode) await new Promise((r) => setTimeout(r, 100));
      Object.assign(st, { readyState: el.readyState, duration: Number.isFinite(el.duration) ? +el.duration.toFixed(2) : String(el.duration), w: el.videoWidth || undefined });
      try { el.pause(); el.removeAttribute('src'); el.load(); } catch {}
      return st;
    };
    const out = { lobbyKey };
    const core = String(lobbyKey || '').replace(/_home.*$/i, '');
    const v = ((window.ba_debug?.state?.() || {}).validVoices || [])[0];
    out.voiceName = v || null;
    if (v) {
      const n = v.toLowerCase();
      const cands = [`app://assets/voice/JP_${core}/${n}.ogg`, `app://assets/voice/${core}/${n}.ogg`, `app://assets/voice/JP_${core}/${n}.m4a`];
      for (const c of cands) { try { const r = await fetch(c, { headers: { Range: 'bytes=0-0' } }); if (r.status === 200 || r.status === 206) { out.voice = await probeMedia(c); break; } } catch {} }
      if (!out.voice) out.voice = { missing: cands };
    }
    out.introAudio = await probeMedia('app://assets/intro/pv-a.ogg');
    out.titleVideo = await probeMedia('app://assets/intro/title_h264.mp4', 'video');
    const r = await fetch('app://assets/bgm/' + bgmFile(), { headers: { Range: 'bytes=100-199' } });
    const b = await r.arrayBuffer();
    out.range = { status: r.status, bytes: b.byteLength, cr: r.headers.get('content-range'), ar: r.headers.get('accept-ranges'), cl: r.headers.get('content-length') };
    out.bgmFile = await probeMedia('app://assets/bgm/' + bgmFile());
    // 接進 WebAudio 圖的輸出：crossOrigin=anonymous → rms>0；不設 → 0（打包版 CORS 靜音，缺陷④）
    const graph = async (cross) => {
      const a = new Audio(); if (cross) a.crossOrigin = 'anonymous'; a.loop = true; a.src = 'app://assets/bgm/' + bgmFile();
      const ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 4096;
      try { ctx.createMediaElementSource(a).connect(an); an.connect(ctx.destination); } catch (e) { return { cross, connectErr: String(e).slice(0, 80) }; }
      try { await ctx.resume(); } catch {}
      try { await a.play(); } catch {}
      const t0 = performance.now();
      while (performance.now() - t0 < 6000 && a.readyState < 3) await new Promise((r) => setTimeout(r, 100));
      let peak = 0, sum = 0, n = 0;
      for (let k = 0; k < 10; k++) { const buf = new Float32Array(an.fftSize); an.getFloatTimeDomainData(buf); for (const x of buf) { peak = Math.max(peak, Math.abs(x)); sum += x * x; n++; } await new Promise((r) => setTimeout(r, 60)); }
      const res = { cross, readyState: a.readyState, ctx: ctx.state, peak: +peak.toFixed(5), rms: +Math.sqrt(sum / n).toFixed(6) };
      try { a.pause(); a.removeAttribute('src'); a.load(); await ctx.close(); } catch {}
      return res;
    };
    out.graphCors = await graph(true);
    out.graphPlain = await graph(false);
    return out;
  }, lobbyNow);
  const mok = (m) => !!m && m.readyState >= 3 && !m.errCode && Number(m.duration) > 0;
  check('G2-app-range-206', g.range.status === 206 && g.range.bytes === 100 && g.range.ar === 'bytes' && /^bytes 100-199\/\d+$/.test(g.range.cr || '') && g.range.cl === '100', JSON.stringify(g.range));
  check('G3-media-bgm-file-loads', mok(g.bgmFile) && Number(g.bgmFile.duration) > 30, JSON.stringify(g.bgmFile));
  check('G4-media-intro-audio-loads', mok(g.introAudio), JSON.stringify(g.introAudio));
  check('G5-media-title-video-loads', mok(g.titleVideo) && g.titleVideo.w > 0, JSON.stringify(g.titleVideo));
  check('G6-media-voice-line-loads', mok(g.voice), `voice=${g.voiceName} ${JSON.stringify(g.voice)}`);
  check('G7-graph-audible-with-crossorigin', g.graphCors.readyState >= 3 && g.graphCors.rms > 0, JSON.stringify(g.graphCors));
  console.log(`   INFO 對照：同檔不設 crossOrigin → ${JSON.stringify(g.graphPlain)}（預期 rms 0＝缺陷④的失效模式）`);
  // ── R. 重訪：用真的滑鼠按畫面邊緣的箭頭，回到「已經看過」的廳（2026-12-20 缺陷⑤）
  //    打包版 Assets.unload 的鍵與載入鍵不同 → 舊 atlas 沿用已銷毀頁貼圖 → 渲染第一個可見 slot 就拋
  //    例外 → Pixi ticker 永久停止 → 畫面停在白閃。dev 是相對路徑（鍵會正規化），重現不了。
  {
    const duty = ['Hanako_home', target && target.key].filter(Boolean);
    const clickArrow = async (id) => {
      await page.mouse.move(700, 300); await page.mouse.move(720, 320); await sleep(150);
      const pos = await page.evaluate((id) => { const b = document.getElementById(id).getBoundingClientRect(); const cx = b.x + b.width / 2, cy = b.y + b.height / 2; const hit = document.elementFromPoint(cx, cy); return { cx, cy, inside: !!(hit && (hit.id === id || hit.closest?.('#' + id))), hit: hit ? (hit.id || hit.className || hit.tagName) : null }; }, id);
      if (pos.inside) await page.mouse.click(pos.cx, pos.cy);
      return pos;
    };
    const i0 = await waitIntroDone(75000);
    let err0 = pageErrors.length;
    await checkLobbyAlive('R0-second-lobby-first-visit', i0, await lobbyAlive(), err0, `第一次載入 ${target && target.key}`, 'prod_10a_second_lobby_first_visit.png');
    await page.evaluate((d) => { try { localStorage.setItem('ba_duty', JSON.stringify(d)); } catch {} document.getElementById('lobbyArrows').hidden = false; }, duty);
    let step = 1;
    for (const [id, name, file] of [['lobbyPrev', duty[0], 'prod_10_revisit_v2.png'], ['lobbyNext', duty[1], 'prod_11_revisit_plain.png']]) {
      err0 = pageErrors.length;
      const pos = await clickArrow(id);
      check(`R${step}-arrow-clickable`, pos.inside, `#${id} @${Math.round(pos.cx)},${Math.round(pos.cy)} hit=${pos.hit}`);
      const rdy = await watchUntil(isReady, 120000, null);
      const intro = await waitIntroDone(75000);
      const st = await lobbyAlive();
      await checkLobbyAlive(`R${step}-revisit-${name}`, { ...intro, ok: rdy.ok && intro.ok }, st, err0, `重訪 ${name}（ready ${Math.round(rdy.ms / 1000)}s）`, file);
      step++;
    }
  }
  // ── S. 壓力：反覆快速切換大廳，有時在載入途中就再切（2026-12-20 串流版 handler 在這種情境卡死過）
  const keys = ['Hanako_home', target && target.key].filter(Boolean);
  let switches = 0;
  const sErr0 = pageErrors.length;
  for (let i = 0; i < 6; i++) {
    await page.evaluate((k) => window.ba_debug.selectLobby(k), keys[i % keys.length]);
    switches++;
    await sleep(450);
    if (i % 2 === 0) await watchUntil(isReady, 90000, null);
    else await sleep(250 + Math.floor(Math.random() * 900));
  }
  const fin = await watchUntil(isReady, 120000, null);
  await page.waitForTimeout(1500);
  const alive = await page.evaluate(() => ({ hud: !!document.getElementById('hudCapsule'), bgm: window.ba_debug?.bgm?.() || null }));
  check('S1-rapid-lobby-switches-survive', switches === 6 && fin.ok && alive.hud, `switches=${switches} fin.ok=${fin.ok} ${Math.round(fin.ms / 1000)}s`);
  check('S2-bgm-playing-after-stress', bgmOk(alive.bgm), JSON.stringify(alive.bgm));
  await shot('prod_09_after_stress.png');
  // 壓力後最後一廳的開場必須播完、畫面正常（修正前：這裡是整面白閃、introBlock 永遠 true）
  {
    const sIntro = await waitIntroDone(75000);
    const sSt = await lobbyAlive();
    await checkLobbyAlive('S3-after-stress', sIntro, sSt, sErr0, `壓力後 ${sSt.lobby}`, 'prod_09b_after_stress_intro_done.png');
  }
  // 全程不得有任何未捕捉例外（渲染例外會殺死 Pixi ticker；修正前最終跑有 10 個）
  check('H3-no-uncaught-exceptions-whole-run', pageErrors.length === 0, `${pageErrors.length} 個：${(pageErrors[0] || '').split('\n')[0].slice(0, 160)}`);

  // HTTP ≥400：2026-12-21 起 core pack（v2026.1221.0）已含 particles/common（365 張）與 sfx（565 顆）
  // → 原本對 app://assets/sfx/ 的 knownSfx 豁免依註解拿掉，任何 ≥400 都算紅（粒子/音效 404 不再被放過）。
  const unexpected = [...httpErr.entries()];
  check('H1-no-unexpected-http-errors', unexpected.length === 0, unexpected.slice(0, 6).map(([k, n]) => `${n}×${k.slice(0, 110)}`).join(' | '));
  // 主行程 fd：非 Range 請求走串流不該留 fd；媒體 Range 每個留一個 memfd（量少）。Linux 才量得到。
  const fdEnd = fdN();
  check('H2-main-process-fd-growth-bounded', fdBoot < 0 || fdEnd - fdBoot < 300, `fd ${fdBoot} → ${fdEnd}（成長 ${fdEnd - fdBoot}）`);
} catch (e) {
  check('Z-uncaught', false, String(e?.stack || e).slice(0, 600));
} finally {
  try { if (app) await Promise.race([app.close(), sleep(8000)]); } catch {}
  const c = cleanup();
  console.log(`\n[${el()}] 收尾：打包版進程 before=${c.before} after=${c.after}${c.after ? ' leftover=' + c.afterPids : ''}｜electron 殘留=[${c.electronLeft.replace(/\n/g, ',')}]`);
  check('Z0-no-leftover-process', c.after === 0 && !c.electronLeft, JSON.stringify(c));
  releaseLock();
  if (process.env.PROD_KEEP !== '1') { try { fs.rmSync(path.join(xdg, 'BA Memorial Lobby', 'assets'), { recursive: true, force: true }); } catch {} }   // 磁碟有限：下載的 pack 用完即刪
  const errs = [...conLog.entries()].filter(([k]) => k.startsWith('[error]'));
  console.log(`\nrenderer console：error 種類=${errs.length}（總數 ${errs.reduce((s, [, n]) => s + n, 0)}）／warning 種類=${[...conLog.keys()].filter((k) => k.startsWith('[warning]')).length}／pageerror=${pageErrors.length}`);
  for (const [k, n] of errs.slice(0, 14)) console.log(`  ×${n} ${k.slice(0, 360)}`);
  for (const k of pageErrors.slice(0, 6)) console.log(`  [pageerror] ${k.slice(0, 360)}`);
  const warns = [...conLog.entries()].filter(([k]) => k.startsWith('[warning]')).slice(0, 8);
  for (const [k, n] of warns) console.log(`  ~×${n} ${k.slice(0, 260)}`);
  const tot = (m) => [...m.values()].reduce((x, y) => x + y, 0);
  console.log(`\nHTTP ≥400：${httpErr.size} 種／${tot(httpErr)} 次；requestfailed：${reqFailed.size} 種／${tot(reqFailed)} 次`);
  for (const [k, n] of [...httpErr.entries()].sort((x, y) => y[1] - x[1]).slice(0, 25)) console.log(`  ${String(n).padStart(3)}× ${k}`);
  for (const [k, n] of [...reqFailed.entries()].sort((x, y) => y[1] - x[1]).slice(0, 12)) console.log(`  ${String(n).padStart(3)}× ${k}`);
  const ml = [...mainLog.keys()].filter((k) => !/^\[renderer\]/.test(k)).slice(0, 12);
  if (ml.length) { console.log('主行程 stderr（非 renderer 轉發）：'); for (const k of ml) console.log(`  !×${mainLog.get(k)} ${k.slice(0, 300)}`); }
  const pass = results.filter((r) => r.ok).length;
  console.log(`\n==== ${pass}/${results.length} PASS ====${pass === results.length ? '' : '  FAIL: ' + results.filter((r) => !r.ok).map((r) => r.id).join(', ')}`);
  fs.writeFileSync(path.join(OUT, 'result.json'), JSON.stringify({ at: new Date().toISOString(), pass, total: results.length, results, consoleErrors: errs, pageErrors, warnings: [...conLog.entries()].filter(([k]) => k.startsWith('[warning]')), mainLog: [...mainLog.entries()], httpErr: [...httpErr.entries()], reqFailed: [...reqFailed.entries()], nlDetail }, null, 1));
  process.exit(pass === results.length ? 0 : 1);
}
