// 粒子層像素探針：確認粒子「真的畫出來了」——不是只有 JS 狀態活著。
// 背景：2026-10-31 稽核發現 uTint/uAlpha 沒進 UniformGroup 的 uniformStructures，
// 導致頂點色恆 0、加法混合下整批 DSFX 粒子隱形；而既有的 particles_probe 只檢查
// 「live 顆數」，完全抓不到這種「活著但看不見」的回歸。
//
// 用法：LOBBY=CH0172_home npx electron tests/particle_pixels_probe_main.js
// 判準：粒子層 extract 後亮像素（任一通道 > 24）比例 > 0.1%，且 max > 80。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'CH0172_home';
const WAIT_S = Number(process.env.WAIT_S) || 30;
let vite = null, win = null, done = false;
const failures = [];
const errors = [];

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
  if (why) console.log('[pixels] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'pixels'));

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: 1600, height: 900, show: true,
                            webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  win.webContents.on('console-message', (_e, level, message) => {
    const known = /Content Security Policy|data:image\/png/.test(message);
    if (!known && (level >= 3 || /Uncaught|TypeError|ReferenceError/.test(message))) errors.push(message.slice(0, 160));
  });
  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1`;
  console.log(`[pixels] ${url}`);
  win.loadURL(url);
  await new Promise((r) => setTimeout(r, 400));
  win.webContents.reload();

  // 等粒子就緒（有 live 顆數）
  const t0 = Date.now();
  let live = 0;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await new Promise((r) => setTimeout(r, 1000));
    const raw = await win.webContents.executeJavaScript(
      'JSON.stringify(window.__particleDebug ? window.__particleDebug() : null)');
    const d = raw ? JSON.parse(raw) : null;
    live = d ? [...(d.stars || []), ...(d.others || [])].reduce((a, x) => a + (x.live || 0), 0) : 0;
    if (live > 0) break;
  }
  if (!live) return finish(1, '粒子未就緒（live=0）');

  // 取樣 6 次（粒子有生滅，單次可能剛好空窗）
  let best = null;
  for (let i = 0; i < 6; i++) {
    await new Promise((r) => setTimeout(r, 700));
    const raw = await win.webContents.executeJavaScript(`(() => {
      const layer = window.__particleLayerRef || null;
      if (!layer) return JSON.stringify({ err: 'no particleLayer' });
      // extract 需要 renderer：從 layer 反推（Pixi v8 的 layer.renderer 不存在，
      // 改用全域 app；app.js 沒暴露時退回 __PIXI_APP__）。
      const app = window.__baApp || window.__PIXI_APP__ || null;
      if (!app) return JSON.stringify({ err: 'no app' });
      const rt = app.renderer.extract.pixels(layer);
      const px = rt.pixels || rt;
      let bright = 0, max = 0, n = 0;
      for (let i = 0; i < px.length; i += 4) {
        n++;
        const m = Math.max(px[i], px[i + 1], px[i + 2]);
        if (m > max) max = m;
        if (m > 24) bright++;
      }
      return JSON.stringify({ w: rt.width || 0, h: rt.height || 0, n, bright, max });
    })()`);
    const o = JSON.parse(raw);
    if (o.err) { failures.push(o.err); break; }
    console.log(`[pixels] 取樣 ${i + 1}: ${o.w}x${o.h} bright=${o.bright} max=${o.max}`);
    if (!best || o.bright > best.bright) best = o;
  }
  if (best) {
    // 判準：亮像素「比例 > 0.1% 或絕對值 > 500」且 max > 80。
    // 只看比例會冤枉粒子本來就稀疏的廳（CH0188 是 22 顆 1a 扭曲系、實測 812 亮像素
    // ＝0.03%，但畫面上確實有粒子）；隱形事故的亮像素是 0，兩個門檻都抓得到。
    const ratio = best.n ? best.bright / best.n : 0;
    if (ratio < 0.001 && best.bright < 500) {
      failures.push(`亮像素過少（比例 ${(ratio * 100).toFixed(3)}%、絕對 ${best.bright}）→ 粒子可能隱形`);
    }
    if (best.max < 80) failures.push(`最大亮度 ${best.max} 過低`);
  }
  const st = await win.webContents.executeJavaScript('JSON.stringify(globalThis.__dsfxStats || null)');
  console.log('[pixels] DSFX 建立/釋放:', st);
  try {
    const o = JSON.parse(st);
    if (o && o.created > 50 && o.released === 0) failures.push(`釋放數為 0（洩漏未止）: ${st}`);
  } catch {}
  console.log('[pixels] console 錯誤:', errors.length ? errors.slice(0, 3) : '無');
  if (errors.length) failures.push(`${errors.length} 個 console 錯誤`);
  if (failures.length) {
    console.log('[pixels] FAIL:');
    for (const f of failures) console.log('   - ' + f);
    return finish(1);
  }
  console.log('[pixels] PASS');
  finish(0);
});
