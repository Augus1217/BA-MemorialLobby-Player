// particle_mech_probe_main.js — 粒子出生語意收集器（純讀取，不改產品）
// 用法：LOBBY=hanako_home npx electron tests/particle_mech_probe_main.js
// 產物：/home/augus/BA-Agent-Output39/data/prep/particle_mech_probe_<lobby>.json
//
// 對每一顆系統呼叫 window.__baBirthSample(pathId, 32, 12345)（固定 seed），收集
// q/v/life/size/rot0/rgb/alpha，並在 Node 端用資料檔算期望範圍，標出越界：
//   life ∈ range(startLifetime)、|v| ∈ range(startSpeed)、rot0 ∈ range(startRotation)、
//   alpha == startColor.a、size/baseSize 比值逐顆恆定、q 在 shape 邊界內。
// 這只驗「出生值」；tick 後的曲線/力場/模組語意由後續差分探針負責。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');
const fs = require('fs');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'hanako_home';
const WAIT_S = Number(process.env.WAIT_S) || 30;
const OUT = process.env.OUT || `/home/augus/BA-Agent-Output39/data/prep/particle_mech_probe_${LOBBY}.json`;
const DATA = path.join(__dirname, '..', 'assets', 'data', 'lobby_particles.json');
const INDEX = path.join(__dirname, '..', 'assets', 'data', 'lobby_index.json');
const LOBBY_KEY = (() => {
  try {
    const idx = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
    return Object.keys(idx).find((k) => k.toLowerCase() === LOBBY.toLowerCase()) || LOBBY;
  } catch { return LOBBY; }
})();

let vite = null, win = null, done = false;
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[probe] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'mech'));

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

// MinMaxCurve schema → [min,max]（curve 取鍵值的 min/max × mul）
function rangeOf(mm) {
  if (!mm) return null;
  if (mm.mode === 'scalar' || mm.mode === 'constant') return [mm.v ?? 0, mm.v ?? 0];
  if (mm.mode === 'two-constants') return [Math.min(mm.min, mm.max), Math.max(mm.min, mm.max)];
  if (mm.mode === 'curve') {
    const ks = (mm.keys || []).map((k) => k.v * (mm.mul ?? 1));
    return ks.length ? [Math.min(...ks), Math.max(...ks)] : null;
  }
  if (mm.mode === 'two-curves') {
    const vals = [...(mm.min || []), ...(mm.max || [])].map((k) => k.v * (mm.mul ?? 1));
    return vals.length ? [Math.min(...vals), Math.max(...vals)] : null;
  }
  return null;
}
function within(x, r, eps = 1e-3) {
  if (!r) return true;
  return x >= r[0] - eps && x <= r[1] + eps;
}

const errors = [];
app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: 1280, height: 800, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  win.webContents.on('console-message', (_e, level, message) => {
    const known = /Content Security Policy|data:image\/png/.test(message);
    if (!known && (level >= 3 || /Uncaught|TypeError|ReferenceError/.test(message))) errors.push(message.slice(0, 200));
  });

  const url = `${DEV_URL}/#lobby=${LOBBY_KEY}&autostart=1&vignette=0&fx=1&skipUpdate=1`;
  console.log('[probe] load', url, '（資料鍵', LOBBY, '）');
  win.loadURL(url);
  await new Promise((r) => setTimeout(r, 400));
  win.webContents.reload();

  const t0 = Date.now();
  let ready = false;
  let last = null;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await new Promise((r) => setTimeout(r, 1000));
    const st = await win.webContents.executeJavaScript(`JSON.stringify((() => {
      const s = window.__particleSystemsRef ? window.__particleSystemsRef() : null;
      return { hook: !!window.__baBirthSample, systems: s ? s.length : 0,
               live: s ? s.reduce((a, x) => a + (x.live || 0), 0) : 0,
               lobby: (window.ba_debug && window.ba_debug.dbgLobby) ? window.ba_debug.dbgLobby() : null,
               canvases: document.querySelectorAll('canvas').length,
               body: (document.body && document.body.innerText || '').slice(0, 80) };
    })())`);
    const o = JSON.parse(st);
    last = o;
    if (o.hook && o.systems > 0 && o.live > 0) { ready = true; console.log('[probe] ready', o); break; }
    if ((Date.now() - t0) % 5000 < 1200) console.log('[probe] wait', o);
  }
  if (!ready) return finish(2, `就緒逾時（${WAIT_S}s）；最後狀態 ${JSON.stringify(last)}`);

  const all = JSON.parse(fs.readFileSync(DATA, 'utf8'));
  const dataKey = Object.keys(all).find((k) => k.toLowerCase() === LOBBY.toLowerCase()) || LOBBY;
  const systems = (all[dataKey] && all[dataKey].systems) || [];
  console.log('[probe] 資料鍵', dataKey, '系統', systems.length);
  const out = { lobby: LOBBY, data_key: dataKey, seed: 12345, n_request: 32, systems: [] };

  for (const sys of systems) {
    const raw = await win.webContents.executeJavaScript(
      `JSON.stringify(window.__baBirthSample(null, 32, ${JSON.stringify(String(sys.path_id))}, 12345))`);
    const birth = JSON.parse(raw);
    const row = { name: sys.name, path_id: sys.path_id, err: birth.err || null, parts: birth.parts || [], checks: [] };
    const ps = row.parts;
    if (ps.length) {
      const lr = rangeOf(sys.startLifetime);
      const sr = rangeOf(sys.startSpeed);
      const rr = rangeOf(sys.startRotation);
      const sizeR = rangeOf(sys.startSize);
      const a0 = sys.startColor && sys.startColor.rgba ? sys.startColor.rgba[3] : 1;
      const badLife = ps.filter((p) => !within(p.life, lr, 0.051)).length; // p.life 有 0.05 下限
      const badSpeed = ps.filter((p) => !within(Math.hypot(p.v[0], p.v[1], p.v[2]), sr, 1e-3)).length;
      const badRot = ps.filter((p) => !within(p.rot0, rr, 1e-3)).length;
      const badAlpha = ps.filter((p) => Math.abs(p.alpha - a0) > 1e-3).length;
      const ratios = ps.map((p) => {
        const sv = sizeR ? (sizeR[0] + sizeR[1]) / 2 : 1;
        return sv > 1e-9 ? p.size / sv : null;
      }).filter((x) => x != null);
      const rmin = ratios.length ? Math.min(...ratios) : null;
      const rmax = ratios.length ? Math.max(...ratios) : null;
      const ratioSpread = (rmin != null && rmax != null && rmax > 0) ? (rmax - rmin) / rmax : 0;
      row.checks.push({ what: 'life', bad: badLife, range: lr });
      row.checks.push({ what: 'speed', bad: badSpeed, range: sr });
      row.checks.push({ what: 'rot', bad: badRot, range: rr });
      row.checks.push({ what: 'alpha', bad: badAlpha, expect: a0 });
      row.checks.push({ what: 'size_ratio', min: rmin, max: rmax, spread: ratioSpread });
      // shape 邊界（Box 5 / Sphere 0 / Cone 4/8/9 的粗略檢查）
      const sh = sys.shape || {};
      const st = sh.type | 0;
      let outOfShape = 0;
      for (const p of ps) {
        const [x, y, z] = p.q;
        if (st === 5 || st === 15 || st === 16) { // Box / BoxShell / BoxEdge
          const s = sh.scale || [1, 1, 1];
          if (Math.abs(x) > Math.abs(s[0]) / 2 + 1e-3 || Math.abs(y) > Math.abs(s[1]) / 2 + 1e-3 || Math.abs(z) > Math.abs(s[2]) / 2 + 1e-3) outOfShape++;
        } else if (st === 0 || st === 2) { // Sphere / Hemisphere
          if (Math.hypot(x, y, z) > (sh.radius ?? 1) + 1e-3) outOfShape++;
        } else if (st === 4 || st === 8 || st === 9) { // Cone 系：軸向 z 在 [0,length]
          if (z < -1e-3 || z > (sh.length ?? 5) + 1e-3) outOfShape++;
        }
      }
      row.checks.push({ what: 'shape', bad: outOfShape, type: st });
    }
    out.systems.push(row);
  }

  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  const bad = out.systems.filter((s) => s.err || s.checks.some((c) => (c.bad || 0) > 0 || (c.spread || 0) > 0.05));
  console.log(`[probe] 系統 ${out.systems.length}；有疑點 ${bad.length}；輸出 ${OUT}`);
  for (const s of bad.slice(0, 20)) {
    console.log('  -', s.name, s.err || JSON.stringify(s.checks.filter((c) => (c.bad || 0) > 0 || (c.spread || 0) > 0.05)));
  }
  if (errors.length) console.log('[probe] console errors:', errors.slice(0, 5));
  finish(bad.length ? 1 : 0);
});
