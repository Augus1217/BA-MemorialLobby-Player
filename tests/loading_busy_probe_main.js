// loading_busy_probe_main.js — Now Loading Tip 頁「正在忙的項目＋進度」實機探針
// 驗證（音訊全程 mute）：
//  1. 沒有進行中的工作時 #nlBusy hidden（display:none）
//  2. 切廳（載入大廳，ensureLobby cached）：Tip 卡上出現「載入大廳：<名>」＋進度，
//     百分比單調遞增（0→5→…→100）、fill 寬度與 aria-valuenow 同步、細節文字有值、
//     忙碌列位於 Tip 卡框內；完成後 #fade 不再 on
//  3. 下載大廳（fake ensureLobby 發 download-progress）：標題切「下載大廳：<名>」、
//     跨包總進度換算正確（20%→50%→80%）、細節含下載／解壓縮、下載完切回「載入大廳」
//  4. 截圖 ~/.cache/ba-probe/loading-tip/busy.png（下載中 20% 畫面）
//  5. 靜態守衛：index.html 有 nlBusy 元素；app.js 有 nlBusySet/nlBusyClear/nlBusyDlProgress
//     與 loadLobby 各階段呼叫；i18n 5 語言各 8 條 nlBusy.*
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-gpu-sandbox');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), http = require('http'), os = require('os');

const ROOT = path.join(__dirname, '..');
const PORT = 5199;
const DEV_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.join(os.homedir(), '.cache', 'ba-probe', 'loading-tip');
fs.mkdirSync(OUT_DIR, { recursive: true });
const W = 1920, H = 1080;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let vite = null, win = null, done = false;
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`[busy] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`); };
function probeVite() { return new Promise((res) => { const r = http.get(`${DEV_URL}/`, { timeout: 1000 }, (x) => { x.destroy(); res(true); }); r.on('error', () => res(false)); }); }
async function ensureVite() {
  if (await probeVite()) return;
  vite = spawn('node', [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('vite timeout')), 25000); vite.stdout.on('data', (d) => { if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); } }); vite.on('exit', (c) => reject(new Error('vite exit ' + c))); });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[busy] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[busy] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  try { if (vite) vite.kill('SIGTERM'); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 300);
}
process.on('uncaughtException', (e) => { console.error('[busy] uncaught', e); try { if (vite) vite.kill('SIGKILL'); } catch {} process.exit(1); });

app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-loading-busy'));
app.whenReady().then(async () => {
  try {
    await ensureVite();
    win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true, webPreferences: { contextIsolation: true, backgroundThrottling: false } });
    try { win.webContents.setAudioMuted(true); } catch {}
    // 擋掉 assets worker：開機 checkAssets 直接失敗（_assetInfo 留 null、不真的下載），
    // 之後由頁內 override 的 checkAssets/ensureLobby 走確定性的下載進度腳本。
    try {
      win.webContents.session.webRequest.onBeforeRequest(
        { urls: ['https://ba-assets.imlindora.workers.dev/*'] },
        (details, cb) => cb({ cancel: true }));
    } catch {}
    win.loadURL(`${DEV_URL}/#lobby=Hanako_home&autostart=1&skipUpdate=1`);
    const js = (c) => win.webContents.executeJavaScript(c);
    let ready = false;
    for (let i = 0; i < 90; i++) {
      await sleep(1000);
      ready = await js(`!!(window.ba_debug && typeof window.ba_debug.selectLobby === 'function' && window.ba_debug.dbgLobby && window.ba_debug.dbgLobby() === 'Hanako_home') && !document.getElementById('fade')?.classList.contains('on')`).catch(() => false);
      if (ready) break;
    }
    if (!ready) return finish(3, '頁面未就緒');
    await sleep(900);   // 等 fadeOut 的 450ms 清理計時器

    // 1. 初始（無進行中工作）
    const idle = await js(`(() => { const b = document.getElementById('nlBusy'); return { exists: !!b, hidden: b ? b.hidden : null, disp: b ? getComputedStyle(b).display : null, log: !!(window.__nlBusyLog && window.__nlBusyLog.length) }; })()`);
    check('無進行中工作時 #nlBusy 存在且隱藏（hidden／display:none）', idle.exists && idle.hidden === true && idle.disp === 'none' && idle.log === true, idle);

    const i18n = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/ui/ui_i18n.json'), 'utf8'))['zh-TW'];
    const loadPrefix = i18n['nlBusy.loadLobby'].split('{name}')[0];
    const dlPrefix = i18n['nlBusy.dlLobby'].split('{name}')[0];

    // 覆寫 ba 的資產 API：checkAssets 給假 manifest（含 lobbies）→ loadLobby 會走 ensureLobbyAssets；
    // ensureLobby 依 __nlDl.mode 回 cached 或依序發 download-progress（確定性、不碰網路）。
    await js(`(() => {
      window.__nlDl = { cbs: [], mode: 'cached' };
      window.ba.onDownloadProgress = (cb) => { window.__nlDl.cbs.push(cb); };
      window.ba.offDownloadProgress = (cb) => { const i = window.__nlDl.cbs.indexOf(cb); if (i >= 0) window.__nlDl.cbs.splice(i, 1); };
      window.ba.checkAssets = async () => ({
        remoteVersion: 'probe', installed: {},
        packages: { 'lobby/Hanako_home': { sha256: 'a' }, 'lobby/Yuuka_home': { sha256: 'b' } },
        lobbies: { Hanako_home: { packs: ['lobby/Hanako_home'] }, Yuuka_home: { packs: ['lobby/Yuuka_home'] } },
      });
      window.ba.ensureLobby = async () => {
        if (window.__nlDl.mode === 'cached') return { ok: true, cached: true };
        const emit = (p) => { for (const cb of [...window.__nlDl.cbs]) { try { cb(p); } catch {} } };
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        emit({ package: 'lobby/Hanako_home', index: 0, total: 2, status: 'downloading', percent: 0 });
        await wait(120);
        emit({ package: 'lobby/Hanako_home', index: 0, total: 2, status: 'downloading', percent: 40 });
        await wait(900);
        emit({ package: 'lobby/Hanako_home', index: 0, total: 2, status: 'extracting', percent: 0 });
        await wait(150);
        emit({ package: 'lobby/Hanako_home', index: 0, total: 2, status: 'done', percent: 100 });
        await wait(120);
        emit({ package: 'voice/JP_Hanako', index: 1, total: 2, status: 'downloading', percent: 60 });
        await wait(900);
        return { ok: true, results: [{ name: 'lobby/Hanako_home', ok: true }] };
      };
      window.__nlSnap = () => {
        const box = document.getElementById('nlBusy');
        const r = box ? box.getBoundingClientRect() : null;
        const card = document.getElementById('nlCard')?.getBoundingClientRect();
        return {
          hidden: !box || box.hidden,
          fadeOn: document.getElementById('fade')?.classList.contains('on'),
          title: document.getElementById('nlBusyTitle')?.textContent || '',
          pct: document.getElementById('nlBusyPct')?.textContent || '',
          detail: document.getElementById('nlBusyDetail')?.textContent || '',
          fill: document.getElementById('nlBusyFill')?.style.width || '',
          bar: document.getElementById('nlBusyBar')?.getAttribute('aria-valuenow') || '',
          rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)] : null,
          card: card ? [Math.round(card.left), Math.round(card.top), Math.round(card.right), Math.round(card.bottom)] : null,
        };
      };
      return true;
    })()`);

    // 2. 載入大廳（cached）— 用 __nlBusyLog（nlBusySet/Clear 內建的狀態序列）驗證
    await js(`window.__nlBusyLog.length = 0; window.ba_debug.selectLobby('Yuuka_home'); true`);
    let done1 = false;
    for (let i = 0; i < 160; i++) {
      await sleep(400);
      done1 = await js(`window.ba_debug.dbgLobby() === 'Yuuka_home' && !document.getElementById('fade').classList.contains('on')`).catch(() => false);
      if (done1) break;
    }
    await sleep(300);
    const log1 = await js(`window.__nlBusyLog.slice()`);
    const vis1 = log1.filter((r) => !r.hidden);
    const loadRows1 = vis1.filter((r) => (r.title || '').startsWith(loadPrefix));
    const pcts1 = loadRows1.map((r) => r.pct).filter((n) => Number.isFinite(n));
    const mono1 = pcts1.every((n, i) => i === 0 || n >= pcts1[i - 1]);
    const uniq1 = [...new Set(pcts1)];
    check('切廳後 Tip 卡顯示「載入大廳：<名>」忙碌列（標題前綴＋非空名稱）',
      loadRows1.length > 0 && loadRows1.every((r) => r.title.length > loadPrefix.length), { n: loadRows1.length, sample: loadRows1.slice(0, 3).map((r) => r.title) });
    check('載入進度單調遞增、涵蓋多段（0→5→10→25→40→55→70→85→95→100）',
      pcts1.length >= 8 && mono1 && pcts1[0] === 0 && pcts1[pcts1.length - 1] === 100 && uniq1.length >= 8,
      { n: pcts1.length, pcts: pcts1, mono: mono1 });
    check('載入各階段有細節文字（檢查資源／讀取角色資料／準備光影／建立大廳／載入場景／完成載入）',
      ['檢查大廳資源', '讀取角色資料', '準備光影', '建立大廳', '載入場景', '完成載入'].every((s) => vis1.some((r) => (r.detail || '').includes(s))),
      { details: [...new Set(vis1.map((r) => r.detail))] });
    check('載入完成後 #fade 不再 on（覆蓋層已收）', done1 === true, { done1 });

    // 3. 下載大廳（fake progress）＋截圖＋幾何
    await js(`window.__nlDl.mode = 'download'; window.__nlBusyLog.length = 0; window.ba_debug.selectLobby('Hanako_home'); true`);
    let shot = false, done2 = false, geom = null;
    for (let i = 0; i < 300; i++) {
      await sleep(100);
      const s = await js(`window.__nlSnap ? window.__nlSnap() : null`).catch(() => null);
      if (!shot && s && !s.hidden && s.title.startsWith(dlPrefix) && s.pct === '20%') {
        geom = { rect: s.rect, card: s.card, fill: s.fill, bar: s.bar, pct: s.pct };
        fs.writeFileSync(path.join(OUT_DIR, 'busy.png'), (await win.webContents.capturePage()).toPNG());
        shot = true;
      }
      done2 = await js(`window.ba_debug.dbgLobby() === 'Hanako_home' && !document.getElementById('fade').classList.contains('on')`).catch(() => false);
      if (done2 && shot) break;
      if (done2 && !shot && i > 120) break;
    }
    await sleep(300);
    const log2 = await js(`window.__nlBusyLog.slice()`);
    const vis2 = log2.filter((r) => !r.hidden);
    const dlRows = vis2.filter((r) => (r.title || '').startsWith(dlPrefix));
    const dlPcts = dlRows.map((r) => r.pct).filter((n) => Number.isFinite(n));
    const dlUniq = [...new Set(dlPcts)];
    const dlMono = dlPcts.every((n, i) => i === 0 || n >= dlPcts[i - 1]);
    check('下載大廳時 Tip 卡切到「下載大廳：<名>」',
      dlRows.length > 0 && dlRows.every((r) => r.title.length > dlPrefix.length), { n: dlRows.length, titles: [...new Set(dlRows.map((r) => r.title))] });
    check('跨包總進度換算正確（40% of pack1/2→20%、extracting/done→50%、60% of pack2/2→80%）且單調不倒退',
      [0, 20, 50, 80].every((x) => dlUniq.includes(x)) && dlMono && dlPcts[0] === 0,
      { uniq: dlUniq, mono: dlMono, pcts: dlPcts });
    check('下載細節文字含下載與解壓縮（dl.downloading／dl.extracting）',
      dlRows.some((r) => (r.detail || '').includes('下載')) && dlRows.some((r) => (r.detail || '').includes('解壓縮')),
      { details: [...new Set(dlRows.map((r) => r.detail))] });
    const lastDlIdx = vis2.map((r) => (r.title || '').startsWith(dlPrefix)).lastIndexOf(true);
    const afterDl = vis2.slice(lastDlIdx + 1).filter((r) => (r.title || '').startsWith(loadPrefix));
    check('下載結束後切回「載入大廳：<名>」繼續顯示載入進度', afterDl.length > 0, { n: afterDl.length });
    check('進度條 fill 寬度與 aria-valuenow 跟百分比同步（20%）、忙碌列位於 Tip 卡框內',
      !!geom && geom.fill === '20%' && geom.bar === '20' && !!geom.rect && !!geom.card
      && geom.rect[0] >= geom.card[0] && geom.rect[2] <= geom.card[2] && geom.rect[1] >= geom.card[1] && geom.rect[3] <= geom.card[3],
      { geom });
    check('下載中截圖已存（busy.png，下載 20% 畫面）', shot && fs.existsSync(path.join(OUT_DIR, 'busy.png')), { shot });

    // 4. 重新打開 Now Loading（無 loadLobby）→ 忙碌列清除
    await js(`window.ba_debug.ui.fadeOut(); window.ba_debug.ui.fadeIn(); true`);
    await sleep(120);
    const afterOpen = await js(`(() => { const b = document.getElementById('nlBusy'); return { hidden: b.hidden, fadeOn: document.getElementById('fade').classList.contains('on') }; })()`);
    check('showNowLoading 重新開啟時清除上一輪忙碌列（#nlBusy hidden、#fade on）', afterOpen.hidden === true && afterOpen.fadeOn === true, afterOpen);
    await js(`window.ba_debug.ui.fadeOut(); true`);

    // 5. 靜態守衛
    const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    check('index.html 有 nlBusy 元素（Title/Pct/Bar/Fill/Detail）',
      ['id="nlBusy"', 'id="nlBusyTitle"', 'id="nlBusyPct"', 'id="nlBusyBar"', 'id="nlBusyFill"', 'id="nlBusyDetail"'].every((s) => htmlSrc.includes(s)), {});
    const appSrc = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
    check('app.js：nlBusy 三函式＋loadLobby 各階段／ensureLobbyAssets 下載進度接線',
      /function nlBusyClear\(/.test(appSrc) && /function nlBusySet\(/.test(appSrc) && /function nlBusyDlProgress\(/.test(appSrc)
      && /ensureLobbyAssets\(name, \{ busyName \}\)/.test(appSrc)
      && /nlBusyDlProgress\(busyName \|\| lobbyDisplayLabel\(lobbyName\), p\)/.test(appSrc)
      && /busyLoad\(70, t\('nlBusy\.scene'\)\)/.test(appSrc) && /busyLoad\(100, t\('nlBusy\.finish'\)\)/.test(appSrc), {});
    const i18nAll = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/ui/ui_i18n.json'), 'utf8'));
    const keys = ['nlBusy.loadLobby', 'nlBusy.dlLobby', 'nlBusy.check', 'nlBusy.spine', 'nlBusy.hdr', 'nlBusy.build', 'nlBusy.scene', 'nlBusy.finish'];
    const langOk = Object.keys(i18nAll).every((l) => keys.every((k) => typeof i18nAll[l][k] === 'string' && i18nAll[l][k].length > 0)
      && i18nAll[l]['nlBusy.loadLobby'].includes('{name}') && i18nAll[l]['nlBusy.dlLobby'].includes('{name}'));
    check('i18n 5 語言皆有 nlBusy.* 8 條（兩條標題含 {name}）', langOk, Object.fromEntries(Object.keys(i18nAll).map((l) => [l, keys.filter((k) => i18nAll[l][k]).length])));

    finish(0);
  } catch (e) {
    console.error('[busy] STAGE ERROR', e && e.stack || e);
    finish(9);
  }
});
