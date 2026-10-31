// 主程序開機探針：直接 require ../main.js，用真正的 webPreferences（sandbox:true、
// contextIsolation、preload.js）開窗，驗證三件事：
//   1. preload 的 contextBridge 在 sandbox 下仍掛上（window.ba.__electron）
//   2. CSP 的 sha256 白名單真的放行 inline script（window.updateCursor 存在）
//   3. 渲染器沒有 CSP violation／Uncaught（main.js 會把 console 轉發到 stdout）
// 背景：2026-10-31 併入安全硬化後，sandbox 與 CSP 都可能「靜默」擋掉開機腳本，
// 既有探針全部用自建 BrowserWindow（沒 sandbox、沒 CSP）→ 抓不到這類回歸。
//
// 用法：xvfb-run -a npx electron tests/app_boot_probe_main.js
//      PROD=1 xvfb-run -a npx electron tests/app_boot_probe_main.js
//        → 走封裝路徑：file://index.prod.html＋app:// 資產協定（含 CORS 收斂）
const { app, BrowserWindow } = require('electron');
const path = require('path');
const os = require('os');
const fs = require('fs');

const WAIT_S = Number(process.env.WAIT_S) || 40;
const PROD = process.env.PROD === '1';
const FAIL_RE = /Content Security Policy|Refused to execute|Uncaught|TypeError|ReferenceError/;
let done = false;

const userData = path.join(os.homedir(), '.cache', 'ba-probe', PROD ? 'prod' : 'boot');
app.setPath('userData', userData);
if (PROD) {
  // 封裝模式下資產在 userData/assets；本機直接把 repo assets 連進去，
  // 讓 app:// handler 的兩條路徑（userData → 內建）都成立。
  fs.mkdirSync(userData, { recursive: true });
  const link = path.join(userData, 'assets');
  try { if (!fs.existsSync(link)) fs.symlinkSync(path.join(__dirname, '..', 'assets'), link); } catch (e) {
    console.log('[boot] assets symlink failed:', e.message);
  }
  // 讓 main.js 走非 dev 分支（註冊 app://、載 index.prod.html）
  Object.defineProperty(app, 'isPackaged', { get: () => true });
}

const consoleSeen = [];
const origLog = console.log.bind(console);
console.log = (...a) => {
  try { consoleSeen.push(a.join(' ')); } catch {}
  origLog(...a);
};

function finish(code, why) {
  if (done) return; done = true;
  if (why) origLog('[boot] ' + why);
  app.exit(code);
}

require(path.join(__dirname, '..', 'main.js'));

app.whenReady().then(async () => {
  const t0 = Date.now();
  let w = null;
  while (Date.now() - t0 < WAIT_S * 1000) {
    w = BrowserWindow.getAllWindows().find((x) => !x.isDestroyed());
    if (w) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  if (!w) return finish(1, '沒有建立視窗');
  if (w.webContents.isLoading()) {
    await new Promise((res) => {
      const t = setTimeout(res, WAIT_S * 1000);
      w.webContents.once('did-finish-load', () => { clearTimeout(t); res(); });
    });
  }
  await new Promise((r) => setTimeout(r, 6000));   // 等 renderer 模組與開機流程跑完

  const checks = await w.webContents.executeJavaScript(`(() => ({
    bridge: !!(window.ba && window.ba.__electron),
    setUiLang: typeof (window.ba && window.ba.setUiLang) === 'function',
    inline: typeof window.updateCursor === 'function',      // CSP 白名單的 canary
    app: !!window.__baApp,
    title: document.title,
  }))()`).catch((e) => ({ error: e.message }));
  origLog('[boot] 檢查:', JSON.stringify(checks));

  // 封裝路徑：app:// 資產協定要能在 file:// 頁面（Origin: null）下被 fetch，
  // CORS 收斂成只回 Origin: null 之後這條最容易靜默失敗。
  let net = null;
  if (PROD) {
    net = await w.webContents.executeJavaScript(`(async () => {
      const out = { href: location.href.split('#')[0], proto: location.protocol };
      for (const [k, u] of [['idx', 'app://assets/data/lobby_index.json'],
                            ['parts', 'app://assets/data/lobby_particles.json'],
                            ['font', 'app://assets/fonts/BA-MalgunGothic-Bold.ttf']]) {
        try { const r = await fetch(u); out[k] = r.status; out[k + 'Len'] = (await r.arrayBuffer()).byteLength; }
        catch (e) { out[k] = 'ERR:' + e.message; }
      }
      return out;
    })()`).catch((e) => ({ error: e.message }));
    origLog('[boot] app:// 資產:', JSON.stringify(net));
  }

  const failures = [];
  if (checks.error) failures.push('executeJavaScript 失敗: ' + checks.error);
  else {
    if (!checks.bridge) failures.push('preload 未掛載（sandbox 或 preload 路徑問題）');
    if (!checks.setUiLang) failures.push('window.ba.setUiLang 缺失');
    if (!checks.inline) failures.push('inline script 未執行（CSP 未放行）');
    if (!checks.app) failures.push('window.__baApp 缺失（renderer 未完成初始化）');
  }
  if (net) {
    if (net.error) failures.push('app:// 檢查失敗: ' + net.error);
    else for (const k of ['idx', 'parts', 'font']) {
      if (net[k] !== 200) failures.push(`app:// ${k} 讀取失敗: ${net[k]}`);
    }
  }
  const bad = consoleSeen.filter((l) => FAIL_RE.test(l) && !/\[errhook|\[errhook-reject/.test(l));
  if (bad.length) {
    failures.push(`${bad.length} 條 console 錯誤`);
    for (const b of bad.slice(0, 5)) origLog('   ! ' + b.slice(0, 200));
  }
  if (failures.length) {
    origLog('[boot] FAIL');
    for (const f of failures) origLog('   - ' + f);
    return finish(1);
  }
  origLog('[boot] PASS');
  finish(0);
});
