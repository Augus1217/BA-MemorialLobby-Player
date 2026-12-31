// wallpaper_layer_probe_main.js — Linux Wayland(KDE) 桌布視窗壓到最底層（Below）實機探針
// 用真 main.js + BA_WALLPAPER=1 起 wallpaper worker（userData 獨立），驗證：
//  1. worker 視窗 caption = 'BA Memorial Lobby Wallpaper'（KWin scripting 用它識別）
//  2. KWin window info（KWin scripting dump → journalctl）：worker layer=1（Below，keepBelow）、
//     skipTaskbar/skipSwitcher/skipPager 全 true；同進程 app 主視窗不受影響（layer 2、kb false）
//  3. wallpaper stop() 後 KWin script 'ba-wallpaper-layer' 已卸載（isScriptLoaded=false）
// 讀 KWin 視窗資訊：KWin scripting console.log → journalctl --user（kwin_wayland_wrapper）。
const { app, BrowserWindow } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const UD = path.join(os.homedir(), '.cache', 'ba-probe', 'ud-wallpaper-layer');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`[wp-layer] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`); };
let done = false;
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[wp-layer] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[wp-layer] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  try { for (const w of BrowserWindow.getAllWindows()) w.destroy(); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 500);
}
process.on('uncaughtException', (e) => { console.error('[wp-layer] uncaught', e); try { app.exit(1); } catch { process.exit(1); } });

// 獨立 userData + wallpaper config（Hanako_home）
try { fs.rmSync(UD, { recursive: true, force: true }); } catch {}
fs.mkdirSync(UD, { recursive: true });
app.setPath('userData', UD);
fs.writeFileSync(path.join(UD, 'wallpaper.json'), JSON.stringify({ enabled: true, lobby: 'Hanako_home', fps: 30, sound: false, interact: false }));
process.env.BA_WALLPAPER = '1';
process.env.HASH = 'lobby=Hanako_home&autostart=1&skipUpdate=1';
// 使用者的 app 也在跑（dev 同名 electron 單例鎖會把探針 app.quit 掉）→ 探針不拿單例鎖
try { app.requestSingleInstanceLock = () => true; } catch {}

require(path.join(ROOT, 'main.js'));
// main.js 在 dev 下會把 userData 釘回使用者目錄（app.setPath）→ 探針 require 後再改回獨立 UD，
// 避免讀寫使用者的 wallpaper.json（第一次寫入曾把使用者 enabled 設成 false，已還原）。
try { app.setPath('userData', UD); } catch {}
const wp = require(path.join(ROOT, 'wallpaper.js'));

function qdbus(args) {
  try { return execFileSync('qdbus6', args, { timeout: 3000 }).toString(); }
  catch { try { return execFileSync('qdbus', args, { timeout: 3000 }).toString(); } catch { return ''; } }
}
function readKwinDump() {
  const dumpPath = path.join(UD, 'kwin-probe-dump.js');
  fs.writeFileSync(dumpPath, `try {
    var ws = workspace.windowList ? workspace.windowList() : workspace.clientList();
    for (var i = 0; i < ws.length; i++) {
      var w = ws[i];
      console.log('BAWP_DUMP ' + JSON.stringify({ cap: w.caption, rc: w.resourceClass, pid: (typeof w.pid !== 'undefined' ? w.pid : null), fs: (typeof w.fullScreen !== 'undefined' ? w.fullScreen : null), layer: w.layer, kb: w.keepBelow, st: w.skipTaskbar, ss: w.skipSwitcher, sp: w.skipPager, ad: w.onAllDesktops, geom: (w.frameGeometry ? [w.frameGeometry.x, w.frameGeometry.y, w.frameGeometry.width, w.frameGeometry.height] : null) }));
    }
  } catch (e) { console.log('BAWP_ERR ' + String(e)); }`);
  qdbus(['org.kde.KWin', '/Scripting', 'org.kde.kwin.Scripting.unloadScript', 'ba_wp_probe_dump']);
  qdbus(['org.kde.KWin', '/Scripting', 'org.kde.kwin.Scripting.loadScript', dumpPath, 'ba_wp_probe_dump']);
  qdbus(['org.kde.KWin', '/Scripting', 'org.kde.kwin.Scripting.start']);
  try { execFileSync('sleep', ['0.6']); } catch {}
  let out = '';
  try { out = execFileSync('journalctl', ['--user', '-n', '250', '--no-pager'], { timeout: 4000 }).toString(); } catch {}
  qdbus(['org.kde.KWin', '/Scripting', 'org.kde.kwin.Scripting.unloadScript', 'ba_wp_probe_dump']);
  const rows = [];
  for (const line of out.split('\n')) {
    const i = line.indexOf('BAWP_DUMP ');
    if (i < 0) continue;
    try { rows.push(JSON.parse(line.slice(i + 'BAWP_DUMP '.length))); } catch {}
  }
  return rows;
}

app.whenReady().then(async () => {
  try {
    const env = { session: process.env.XDG_SESSION_TYPE, wayland: process.env.WAYLAND_DISPLAY, desktop: process.env.XDG_CURRENT_DESKTOP };
    console.log('[wp-layer] env', JSON.stringify(env));
    if (!(env.wayland || env.session === 'wayland') || !/kde/i.test(env.desktop || '')) return finish(2, '非 Wayland KDE 環境，略過');
    // 等 wallpaper worker ready（renderer 載入完 Hanako 大廳 → wallpaper-stage ready）
    let st = null;
    for (let i = 0; i < 120; i++) {
      await sleep(1000);
      try { st = wp.status(); } catch {}
      if (st && st.workers && st.workers.some((w) => w.ready)) break;
    }
    const ready = st && st.workers && st.workers.some((w) => w.ready);
    check('wallpaper worker 就緒（status.workers[].ready）', ready === true, { workers: st && st.workers });
    if (!ready) return finish(3, 'worker 未就緒');
    await sleep(2500);   // 等 KWin script 套用

    const rows = readKwinDump();
    const mine = rows.filter((r) => r.pid === process.pid);
    const worker = mine.find((r) => /BA Memorial Lobby Wallpaper/.test(r.cap || ''));
    const mainWin = mine.find((r) => r.cap === 'BA Memorial Lobby');
    console.log('[wp-layer] kwin rows(mine)', JSON.stringify(mine));
    check('worker 視窗 caption = BA Memorial Lobby Wallpaper', !!worker && worker.cap === 'BA Memorial Lobby Wallpaper', { cap: worker && worker.cap, geom: worker && worker.geom });
    check('worker 視窗壓到最底層：layer=1（Below/keepBelow）＋skipTaskbar/skipSwitcher/skipPager 全 true',
      !!worker && worker.layer === 1 && worker.kb === true && worker.st === true && worker.ss === true && worker.sp === true,
      worker ? { layer: worker.layer, kb: worker.kb, st: worker.st, ss: worker.ss, sp: worker.sp, ad: worker.ad } : null);
    check('worker 以全螢幕啟動（KWin fullScreen=true、geom=整個螢幕 0,0,W,H）',
      !!worker && worker.fs === true && Array.isArray(worker.geom) && worker.geom[0] === 0 && worker.geom[1] === 0 && worker.geom[2] >= 1920 && worker.geom[3] >= 1080,
      worker ? { fs: worker.fs, geom: worker.geom } : null);
    check('app 主視窗不受影響（layer=2、keepBelow=false、skipTaskbar=false）',
      !!mainWin && mainWin.layer === 2 && mainWin.kb === false && mainWin.st === false,
      mainWin ? { layer: mainWin.layer, kb: mainWin.kb, st: mainWin.st } : null);
    // 靜態守衛：全螢幕套用到所有平台（mac 除外）；Wayland 先套 KWin script 再 show（不先浮現再沉底）
    const wpSrc = fs.readFileSync(path.join(ROOT, 'wallpaper.js'), 'utf8');
    check('全螢幕套用到所有平台（mac 除外：type:\'desktop\' 已是全螢幕桌面層）',
      /const wantFull = process\.platform !== 'darwin' && !TYPE_OVERRIDE/.test(wpSrc)
      && /fullscreen: wantFull/.test(wpSrc) && /fullscreenable: wantFull/.test(wpSrc), {});
    check('Wayland 先套 KWin script（keepBelow）再 show（不先浮現再沉底）',
      /waylandKwinEnsureLayer\(\)\.then\(\(\) => \{ doShow\(\);/.test(wpSrc), {});
    const loadedBefore = qdbus(['org.kde.KWin', '/Scripting', 'org.kde.kwin.Scripting.isScriptLoaded', 'ba-wallpaper-layer']).trim();
    check('KWin script ba-wallpaper-layer 已載入', loadedBefore === 'true', { loadedBefore });

    // stop() → script 卸載
    try { wp.stop(); } catch (e) { console.log('[wp-layer] stop err', e.message); }
    await sleep(1200);
    const loadedAfter = qdbus(['org.kde.KWin', '/Scripting', 'org.kde.kwin.Scripting.isScriptLoaded', 'ba-wallpaper-layer']).trim();
    check('stop() 後 KWin script ba-wallpaper-layer 已卸載', loadedAfter === 'false', { loadedAfter });
    finish(0);
  } catch (e) {
    console.error('[wp-layer] STAGE ERROR', e && e.stack || e);
    finish(9);
  }
});
