// 全庫普查探針：確認「沒有東西被靜默漏畫」。
//
// 為什麼需要（2026-10-31 用戶追問「確定不會有漏畫的東西嗎？」）：
// 像素探針只證明「這一廳有東西亮」，證明不了「別的廳、別的系統沒被丟掉」。
// 這支探針載入任一廳後，用 app 內**同一份** particleGate 掃全庫 277 廳 / 5,335 個
// 系統，列出每個系統「會畫」或「不畫的原因」，並對每個原因給出樣本。
//
// 用法：LOBBY=Hanako_home npx electron tests/particle_census_main.js
//       FAIL_ON_DROP=no-texture,no-material  （預設：任何非預期原因就 FAIL）
// 判準：drawn + dropped 全部相加 == total；且 dropped 的每個原因都要在
//       ALLOWED_DROPS 白名單裡（附理由），否則視為漏畫。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'Hanako_home';
const WAIT_S = Number(process.env.WAIT_S) || 30;
// 允許的丟棄原因（每一條都要能講出「遊戲裡本來就不該有」的理由）：
const ALLOWED = {
  'inactive-no-window':
    'GO 在 prefab 就是停用、timeline 也沒有開啟窗，且不是 intro 專屬 → Unity 不渲染',
  // WO35 T03：intro 只是「鏈上有 intro* 祖先」的名稱啟發式；全庫 37 顆裡
  // 8 顆（ch0238×4／ch0155×2／ch0261×2）在 director exposed refs、ControlTrack
  // clip、m_IsActive binding、prefab Animator/Animation 四源查無開啟機制 ⇒
  // 遊戲不畫（control_windows.json 無該 pid）。29 顆有 clip 的照常放行。
  'intro-no-opener':
    'intro 名稱啟發式但 control_windows.json 查無真開源 → 遊戲本來就不畫（WO35 T03）',
  'no-material':
    '沒有材質引用（FX/intro_fx 的空容器），沒有任何貼圖可採樣',
  // 工單 16 P1/P2：PSR m_Enabled=0（模擬照跑、不渲染）與
  // playOnAwake=false 且無窗（Unity 載入不啟動）都是既有合法丟棄理由。
  'psr-off':
    'PSR m_Enabled=0 → Unity 模擬照跑但不渲染（工單 16 P1，全庫 50 顆）',
  'no-auto-play':
    'playOnAwake=false 且無 activation 窗 → 載入不啟動（工單 16 P2，全庫 4 顆）',
  'no-texture':
    '材質連 DSFX slot 都沒有貼圖（Unity 取 shader 預設白圖也畫不出東西）',
};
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
  if (why) console.log('[census] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-census'));

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: 1600, height: 900, show: true,
                            webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  const errors = [];
  win.webContents.on('console-message', (_e, level, message) => {
    if (level >= 3 && !/Content Security Policy|data:image\/png/.test(message)) errors.push(message.slice(0, 160));
  });
  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1`;
  console.log(`[census] ${url}`);
  win.loadURL(url);

  // 等 LOBBY_PARTICLES 與 __particleCensus 就緒
  const t0 = Date.now();
  let ready = false;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await sleep(1000);
    ready = await win.webContents.executeJavaScript(
      'typeof window.__particleCensus === "function" && !!window.__baApp').catch(() => false);
    if (ready) break;
  }
  if (!ready) return finish(1, '__particleCensus 未就緒');

  const raw = await win.webContents.executeJavaScript(
    'JSON.stringify(window.__particleCensus())');
  const c = JSON.parse(raw);
  const sum = c.drawn + Object.values(c.dropped).reduce((a, b) => a + b, 0);
  console.log(`[census] 廳 ${Object.keys(c.byLobby).length}｜系統 ${c.total}｜建立 ${c.drawn}｜不建立 ${c.total - c.drawn}`);
  console.log(`[census]   其中「建立但資料上永遠不生粒子」${c.neverEmits || 0}`
    + (c.neverEmitsSamples ? `（樣本 ${c.neverEmitsSamples.join(', ')}）` : '')
    + ' —— 發射率 0＋無 burst＋無 rateOverDistance');
  for (const [reason, n] of Object.entries(c.dropped).sort((a, b) => b[1] - a[1])) {
    const ok = ALLOWED[reason] ? '允許' : '**未列入白名單**';
    console.log(`[census]   ${String(n).padStart(5)}  ${reason}（${ok}）`);
    if (ALLOWED[reason]) console.log(`[census]          理由：${ALLOWED[reason]}`);
    if (c.samples[reason]) console.log(`[census]          樣本：${c.samples[reason].join(', ')}`);
  }
  const failures = [];
  if (sum !== c.total) failures.push(`帳不平：drawn(${c.drawn})+dropped(${sum - c.drawn}) != total(${c.total})`);
  for (const reason of Object.keys(c.dropped)) {
    if (!ALLOWED[reason]) failures.push(`未列入白名單的丟棄原因：${reason}（${c.dropped[reason]} 顆）`);
  }
  // 逐廳明細落檔，方便追
  const outDir = path.join(os.homedir(), '.cache', 'ba-probe');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'particle_census.json'), JSON.stringify(c, null, 1));
  console.log(`[census] 明細 → ${path.join(outDir, 'particle_census.json')}`);
  console.log(`[census] console 錯誤 ${errors.length}`);
  if (failures.length) {
    console.log('[census] FAIL');
    for (const f of failures) console.log('   - ' + f);
    return finish(1);
  }
  console.log('[census] PASS');
  finish(0);
});
