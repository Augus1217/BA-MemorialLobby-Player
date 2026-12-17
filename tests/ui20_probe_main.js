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

  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1`;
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
  await sleep(IDLE_S * 1000);

  // 結構斷言（2.0 的骨架）
  const checks = await js(`(() => {
    const q = (s) => !!document.querySelector(s);
    const cs = (s, p) => { const el = document.querySelector(s); return el ? getComputedStyle(el)[p] : null; };
    return {
      hudNav: q('#hudBottom #hudNav'),
      navItems: document.querySelectorAll('#hudNav .ctl-btn').length,
      titleCap: q('#titleBlock #titleCap'),
      settingsHead: q('#settingsPanel .u20-head'),
      setCloseX: q('#setCloseX'),
      sbTitle: q('#sidePanel .sb-title'),
      grid: cs('#settingsPanel', 'display') === 'none' ? 'closed' : cs('#settingsPanel', 'display'),
    };
  })()`);
  console.log('[ui20] 結構=' + JSON.stringify(checks));
  const structOk = checks.hudNav && checks.navItems === 8 && checks.titleCap
    && checks.settingsHead && checks.setCloseX && checks.sbTitle;
  console.log('[ui20] 結構斷言=' + (structOk ? 'PASS' : 'FAIL'));

  // UI 2.0 追加：介面字體（TW=Noto Sans TC；JP/KR/EN=Malgun）＋ UI 音效檔可取得
  const fontInfo = await js(`(() => ({ body: getComputedStyle(document.body).fontFamily,
    tc: document.fonts.check('16px "BA NotoSansTC"'), mg: document.fonts.check('16px "BA MalgunGothic"') }))()`);
  console.log('[ui20] font=' + JSON.stringify(fontInfo));
  const fontOk = /BA NotoSansTC/.test(fontInfo.body) && fontInfo.tc && fontInfo.mg;
  console.log('[ui20] 字體斷言=' + (fontOk ? 'PASS' : 'FAIL'));
  const sfx = await js(`(async () => { const out = {};
    for (const f of ['ui_button_touch','ui_button_back','ui_notice','ui_complete_check','ui_error_neg']) {
      try { const r = await fetch('assets/ui/' + f + '.ogg'); out[f] = r.ok; } catch (e) { out[f] = false; }
    } return out; })()`);
  const sfxOk = Object.values(sfx).every(Boolean);
  console.log('[ui20] ui-sfx=' + JSON.stringify(sfx) + ' → ' + (sfxOk ? 'PASS' : 'FAIL'));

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

  console.log('[ui20] console 錯誤:', errors.length ? errors.join(' | ') : '無');
  finish(structOk && fontOk && sfxOk && grid === 'grid' && closed === 'none' && confirmShown && errors.length === 0 ? 0 : 1);
});
