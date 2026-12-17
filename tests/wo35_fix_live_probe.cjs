// WO35 修復的真實開機驗收（唯讀取樣，不改產品碼）。
//
// 資產：4 廳（marina／ch0238／ch0155／ch0261）的 spine 包由主線從
// `BA-MemorialLobby-Assets` 的 Release `v2026.1105.0` 下載
// `assets-lobby_<Hall>-v2026.1105.0.tar.gz` 並解到 `assets/spine/<Hall>/`。
// lobby key 用 lobby_index.json 的混合大小寫（Marina_home／CH0238_home…），
// 不是小寫——這是上一輪「未就緒」的主因之一。
//
// 驗證：
//   A. marina：3 顆 FX/Star_Intro Star 應進 gate（ancInactive 但 actWin 放行），
//      且 actWin 精確 = [8.3667, 10.6333]；常駐同名 3 顆不得有窗（無 ghost）。
//   B. ch0238／ch0155／ch0261：8 顆 product-extra 不應進 gate；
//      其餘常駐／有窗系統照常。
//   C. ch0092：29 顆有開源之一（particle1）仍應進 gate（不得誤殺）。
//   D. census 全庫 5,335：intro-no-opener 恰 8 顆。
//
// 用法：WAIT_S=35 xvfb-run -a npx electron tests/wo35_fix_live_probe.cjs
// 前置：使用者的 vite 5173 已在跑（本探針不 spawn、不關閉）。
const { app, BrowserWindow } = require('electron');
const http = require('http');
const path = require('path');
const os = require('os');
const fs = require('fs');

const DEV_URL = 'http://127.0.0.1:5173';
const WAIT_S = Number(process.env.WAIT_S) || 35;
const ROOT = path.resolve(__dirname, '..');
// URL key（lobby_index 混合大小寫）→ 資料 key（lobby_particles 小寫）
const HALLS = [
  { url: 'Marina_home', data: 'marina_home' },
  { url: 'CH0238_home', data: 'ch0238_home' },
  { url: 'CH0155_home', data: 'ch0155_home' },
  { url: 'CH0261_home', data: 'ch0261_home' },
  { url: 'CH0092_home', data: 'ch0092_home' },
  { url: 'Hanako_home', data: 'hanako_home' },
];
const EXTRA_PIDS = new Set([
  'ch0238_home/-2815627004060722919', 'ch0238_home/2137807832709568793',
  'ch0238_home/2747327965035862297', 'ch0238_home/7798896789193398553',
  'ch0155_home/-8776294055106141621', 'ch0155_home/-2757118560234724789',
  'ch0261_home/-2981499300130415804', 'ch0261_home/1630603767241349956',
]);
const MARINA_FX_STARS = ['Star_001', 'Star_002', 'Star_003'];
const MARINA_GHOST_PIDS = new Set(['-4697092158607670544', '-3006945266948521232',
  '-7321040316161604880']);
const WANT_WIN = [8.366666666666667, 10.633333333333333];
let done = false;

function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[fix-probe] ' + why);
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'wo35-fix'));

function viteUp() {
  return new Promise((resolve) => {
    const req = http.get(DEV_URL, { timeout: 1000 }, (r) => { r.destroy(); resolve(true); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

(async () => {
  if (!await viteUp()) return finish(1, 'vite 5173 不可用（不 spawn、不關閉使用者的服務）');
  const aw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/activation_windows.json'), 'utf8'));
  const lp = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/lobby_particles.json'), 'utf8'));
  const cw = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/control_windows.json'), 'utf8'));
  const idx = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/lobby_index.json'), 'utf8'));
  const fails = [];
  const results = {};

  // ---- 資產前提：4 廳 spine 包必須在位（宣告的 skel/atlas/png 全齊）----
  for (const h of HALLS.slice(0, 4)) {
    const e = idx[h.url];
    const base = path.join(ROOT, 'assets/spine', h.url);
    const need = [e.skel.replace(/^\.\//, ''), e.atlas.replace(/^\.\//, ''), ...e.png];
    const miss = need.filter((n) => !fs.existsSync(path.join(base, n)));
    if (miss.length) fails.push(`資產缺 ${h.url}: ${miss.join(',')}`);
  }

  const win = new BrowserWindow({ width: 1600, height: 900, show: false });
  for (const h of HALLS) {
    await win.loadURL(`${DEV_URL}/#lobby=${h.url}&autostart=1&vignette=0&fx=1&skipUpdate=1`);
    await new Promise((r) => setTimeout(r, 350));
    win.webContents.reload();
    const t0 = Date.now();
    let ref = null;
    while (Date.now() - t0 < WAIT_S * 1000) {
      await new Promise((r) => setTimeout(r, 700));
      const raw = await win.webContents.executeJavaScript(
        'JSON.stringify(window.__particleSystemsRef ? window.__particleSystemsRef() : null)')
        .catch(() => null);
      const o = raw ? JSON.parse(raw) : null;
      if (o && o.length) { ref = o; break; }
    }
    if (!ref) {
      results[h.data] = { err: 'particleSystems 未就緒' };
      fails.push(`${h.url}: particleSystems 未就緒（資產／key？）`);
      continue;
    }
    // pid 級判定：用 def.path_id 對照（ref 目前只給 name/live/actWin）
    const rawFull = await win.webContents.executeJavaScript(
      'JSON.stringify((window.__particleSystemsRef ? window.__particleSystemsRef() : []))')
      .catch(() => '[]');
    const full = JSON.parse(rawFull);
    const pids = new Set();
    // __particleSystemsRef 不帶 pid ⇒ 用 __baPresenceAt(1e9) 補 inWin 的 pid
    const presRaw = await win.webContents.executeJavaScript(
      'JSON.stringify(window.__baPresenceAt ? window.__baPresenceAt(1e9) : [])')
      .catch(() => '[]');
    const pres = JSON.parse(presRaw);
    for (const p of pres) pids.add(String(p.pid));
    results[h.data] = { n: ref.length, names: ref.map((x) => x.name), pids: [...pids],
      actWins: ref.filter((x) => x.actWin).map((x) => [x.name, x.actWin]) };

    if (h.data === 'marina_home') {
      // A. gate：3 顆 FX 子樹 Star 應進 gate（以 actWin 精確值判定，舊版會被丟掉）
      const starWins = ref.filter((x) => MARINA_FX_STARS.includes(x.name) && x.actWin);
      if (starWins.length !== 3)
        fails.push(`marina: 應有 3 顆 Star 帶 actWin，實際 ${starWins.length}`);
      for (const x of starWins) {
        const w = x.actWin;
        if (w.length !== 1 || Math.abs(w[0][0] - WANT_WIN[0]) > 1e-6
            || Math.abs(w[0][1] - WANT_WIN[1]) > 1e-6)
          fails.push(`marina/${x.name} actWin ${JSON.stringify(w)} 錯`);
      }
      // 常駐同名 3 顆不得有窗
      for (const pid of MARINA_GHOST_PIDS)
        if ((aw.marina_home || {})[pid]) fails.push(`marina/${pid} 常駐被誤加窗（ghost）`);
      if (Object.keys(aw.marina_home || {}).length !== 3)
        fails.push(`marina actwin 應恰 3 顆，實際 ${Object.keys(aw.marina_home || {}).length}`);
    }
    if (['ch0238_home', 'ch0155_home', 'ch0261_home'].includes(h.data)) {
      // B. 8 顆 extra 的 pid 不得被建立：用「live 建立數＝資料總數 − 應擋數」
      // 做 pid 級對帳（__particleSystemsRef 不帶 pid，但計數是封閉式的）。
      // 這三廳 psr-off / no-material / no-texture 皆為 0（靜態預查），所以
      // 唯一合法的丟棄就是 intro-no-opener。
      const nExtra = [...EXTRA_PIDS].filter((k) => k.startsWith(h.data + '/')).length;
      const nPsr = lp[h.data].systems.filter((s) => s.psrEnabled === false).length;
      const nNoMat = lp[h.data].systems.filter((s) => !s.material
        || Number(s.material.m_PathID) === 0).length;
      const expected = lp[h.data].systems.length - nExtra - nPsr - nNoMat;
      if (ref.length !== expected)
        fails.push(`${h.data}: live 建立 ${ref.length} ≠ 應有 ${expected}`
          + `（總 ${lp[h.data].systems.length} − extra ${nExtra} − psr ${nPsr} − noMat ${nNoMat}）`);
      for (const s of lp[h.data].systems) {
        const pid = String(s.path_id);
        if (EXTRA_PIDS.has(`${h.data}/${pid}`)) {
          if ((aw[h.data] || {})[pid]) fails.push(`${h.data}/${pid} 不應有 actWin`);
          if ((cw[h.data] || {})[pid]?.length) fails.push(`${h.data}/${pid} 不應有 control clip`);
        }
      }
      results[h.data].extraPidsChecked = [...EXTRA_PIDS].filter((k) => k.startsWith(h.data + '/'));
      results[h.data].liveCountReconciled = { total: lp[h.data].systems.length,
        extra: nExtra, psr: nPsr, noMat: nNoMat, expected, live: ref.length };
    }
    if (h.data === 'ch0092_home') {
      if (!ref.some((x) => x.name === 'particle1'))
        fails.push('ch0092: 有開源的 particle1 被誤殺');
    }
    if (h.data === 'hanako_home') {
      // D. census 全庫
      const cenRaw = await win.webContents.executeJavaScript(
        'JSON.stringify(typeof window.__particleCensus === "function" ? window.__particleCensus() : null)')
        .catch(() => 'null');
      const cen = JSON.parse(cenRaw);
      if (!cen || cen.total !== 5335) fails.push('census total≠5335');
      else {
        const n = (cen.dropped || {})['intro-no-opener'];
        if (n !== 8) fails.push(`census intro-no-opener 應 8，實際 ${n}`);
        results.census = { total: cen.total, drawn: cen.drawn, introNoOpener: n };
      }
    }
  }
  console.log(JSON.stringify(results, null, 1));
  if (fails.length) {
    for (const f of fails) console.log('[FAIL] ' + f);
    return finish(1, `${fails.length} 項失敗`);
  }
  return finish(0, 'PASS：4 廳 spine 包已就緒；marina 3 窗精確、8 extra 無開源、census 8 顆、ch0092 開源未誤殺');
})();
