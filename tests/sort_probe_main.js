// 粒子排序探針：驗證 sortingFudge 的「強制前/後」在實機真的生效。
// 用法：
//   LOBBY=CH0302_home npx electron tests/sort_probe_main.js
//   LOBBY=CH0302_home EXTRA="&fudge=off" npx electron tests/sort_probe_main.js   # 對照組
// 期望：
//   fudge 開（預設）→ Fireworks*/glow 的 z ≥ 1000、force=−1；boke 維持 renderOrder（6）
//   fudge=off      → 全部 force=0，Fireworks 的 z=0 < boke 的 6（＝修正前的疊錯）
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'CH0302_home';
const EXTRA = process.env.EXTRA || '';
const WAIT_S = Number(process.env.WAIT_S) || 30;
const FUDGE_OFF = /fudge=off/.test(EXTRA);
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
  if (why) console.log('[probe] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
// userData 放持久目錄（/tmp 是 tmpfs＝RAM）
app.setPath('userData', path.join(require('os').homedir(), '.cache', 'ba-probe', 'sort'));

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: 1600, height: 900, show: true,
                            webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  win.webContents.on('console-message', (_e, level, message) => {
    const known = /Content Security Policy|data:image\/png/.test(message);
    if (!known && (level >= 3 || /Uncaught|TypeError|ReferenceError/.test(message))) errors.push(message.slice(0, 200));
    if (message.includes('排序強制')) console.log('[console] ' + message.slice(0, 220));
  });
  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1${EXTRA}`;
  console.log(`[probe] ${url}`);
  win.loadURL(url);
  await new Promise((r) => setTimeout(r, 400));
  win.webContents.reload();

  const t0 = Date.now();
  let d = null;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await new Promise((r) => setTimeout(r, 1000));
    const raw = await win.webContents.executeJavaScript(
      'JSON.stringify(window.__particleDebug ? window.__particleDebug() : null)');
    const o = raw ? JSON.parse(raw) : null;
    if (o && [...(o.stars || []), ...(o.others || [])].some((x) => x.live > 0)) { d = o; break; }
  }
  if (!d) return finish(1, '逾時：粒子未就緒');
  const all = [...(d.stars || []), ...(d.others || [])];
  console.log(`[probe] ${LOBBY} 系統 ${all.length}（fudge=${FUDGE_OFF ? 'off' : 'on'}）`);
  const rows = all.filter((x) => x.force || /Fireworks|glow|boke/i.test(x.name))
    .map((x) => `${x.name} z=${x.z} force=${x.force} behind=${x.behind} live=${x.live}`);
  console.log('[probe] 排序欄位：\n   ' + rows.join('\n   '));

  const forced = all.filter((x) => x.force);
  const fireworks = all.filter((x) => /^Fireworks/i.test(x.name));
  const boke = all.filter((x) => /^boke/i.test(x.name));
  const maxZ = (arr) => arr.reduce((m, x) => Math.max(m, x.z ?? -Infinity), -Infinity);

  if (FUDGE_OFF) {
    if (forced.length) failures.push(`fudge=off 仍有 ${forced.length} 顆被強制`);
    if (fireworks.length && boke.length && maxZ(fireworks) >= maxZ(boke)) {
      failures.push(`fudge=off 下 Fireworks z=${maxZ(fireworks)} 應小於 boke z=${maxZ(boke)}（重現原疊錯）`);
    }
    console.log(`[probe] 對照組：Fireworks maxZ=${maxZ(fireworks)} vs boke maxZ=${maxZ(boke)}`);
  } else {
    if (!forced.length) failures.push('fudge=on 但沒有任何系統被強制（規則未生效）');
    for (const x of forced) {
      if (x.force !== -1) failures.push(`${x.name}: force=${x.force} 應為 −1`);
      if (!(x.z >= 1000)) failures.push(`${x.name}: z=${x.z} 應 ≥ 1000`);
      if (x.behind) failures.push(`${x.name}: 強制前卻在角色後層`);
    }
    if (fireworks.length && boke.length && !(maxZ(fireworks) > maxZ(boke))) {
      failures.push(`Fireworks maxZ=${maxZ(fireworks)} 必須大於 boke maxZ=${maxZ(boke)}`);
    }
    console.log(`[probe] 強制 ${forced.length} 顆；Fireworks maxZ=${maxZ(fireworks)} vs boke maxZ=${maxZ(boke)}`);
  }
  console.log('[probe] console 錯誤:', errors.length ? errors.slice(0, 4) : '無');
  if (errors.length) failures.push(`${errors.length} 個 console 錯誤`);
  if (failures.length) {
    console.log('[probe] FAIL:');
    for (const f of failures) console.log('   - ' + f);
    return finish(1);
  }
  console.log('[probe] PASS');
  finish(0);
});
