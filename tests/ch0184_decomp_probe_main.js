// ch0184_decomp_probe_main.js — 判定 dust_2/dust_3 的 ~448px/s 是粒子真的在動，
// 還是容器旋轉/縮放造成。以 layer_motion_probe_main.js 為基礎。
//
// 取兩次樣本（間隔 GAP_MS），對每個粒子系統：
//   (1) 容器的世界變換：getGlobalPosition / 世界 rotation / 世界 scale（由
//       getGlobalTransform 的 a,b,c,d 推出），報告兩次取樣間的 rot/scale 變化。
//   (2) 每顆配對粒子（以 __particleDebug 的 id = p.id 對照；只吐前 24 顆）：
//       a) 螢幕 local 速度 = |global_b - global_a| / dt（現行 probe 演算法，
//          實為相對 container.getGlobalPosition() 的位移）
//       b) container-local 速度 = 把粒子世界座標用 container 世界矩陣的逆变换
//          (M(t)^-1 · world) 轉回容器本地座標，再取 |local_b - local_a| / dt。
//          若 (b) 仍 ~448px/s ⇒ 粒子真的在容器內動；
//          若 (b) 塌到接近 0 而 rot/scale 有變化 ⇒ 是容器旋轉/縮放造成。
//
// 容器取得：__particleSystemsRef() 只回傳 metadata、不含 sys.container
// （app.js:13736-13752），故容器由 __particleLayerRef（app.js:13732）與其
// sibling 'lobbyParticlesBehind'（app.js:13826-13830）的子層走訪取得，並以
// getGlobalPosition + zIndex 跟 __particleDebug 的系統紀錄配對。
//
// 用法：LOBBY=CH0184_home WAIT_S=45 SETTLE_S=15 GAP_MS=500 npx electron tests/ch0184_decomp_probe_main.js
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBY = process.env.LOBBY || 'CH0184_home';
const WAIT_S = Number(process.env.WAIT_S) || 45;
const SETTLE_S = Number(process.env.SETTLE_S) || 15;
const GAP_MS = Number(process.env.GAP_MS) || 500;
let vite = null, win = null, done = false;
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[probe] ' + why);
  try { if (vite) vite.kill(); } catch {}
  app.exit(code);
}
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ch0184-decomp'));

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

// 頁面內一次抓完整快照：__particleDebug + 每個容器世界變換 + 每顆 debug 粒子的
// 世界座標經容器逆矩陣轉回的容器-local 座標。
// 世界矩陣 m = [a c tx; b d ty; 0 0 1]（Pixi Matrix），m.apply(x,y)=(a x + c y + tx, b x + d y + ty)。
// 逆变换：令 X=gx-tx, Y=gy-ty, det=a d - b c；
//   lx = ( d X - c Y)/det, ly = (-b X + a Y)/det。
const SNAP = `(() => {
  const r = (v, n) => +(v).toFixed(n == null ? 3 : n);
  const gp = (o) => { const p = o.getGlobalPosition(); return [r(p.x,1), r(p.y,1)]; };
  const dbg = (window.__particleDebug ? window.__particleDebug() : { stars: [], others: [] });
  // 世界 TRS：rotation=atan2(b,a)、scaleX=hypot(a,b)、scaleY=hypot(c,d)。
  const worldTRS = (m) => [r(Math.atan2(m.b, m.a), 5), r(Math.hypot(m.a, m.b), 5), r(Math.hypot(m.c, m.d), 5)];
  // 前景層 + 背後層的所有系統容器。
  const containers = [];
  const layer = window.__particleLayerRef || null;
  if (layer) for (const c of layer.children) containers.push(c);
  const behind = layer && layer.parent
    ? layer.parent.children.find((c) => c.label === 'lobbyParticlesBehind') : null;
  if (behind) for (const c of behind.children) containers.push(c);
  // 把 debug 粒子的世界座標用容器世界矩陣逆变换轉回容器-local。
  const toLocalInv = (m, gx, gy) => {
    const X = gx - m.tx, Y = gy - m.ty;
    const det = m.a * m.d - m.b * m.c;
    if (!det) return [null, null];
    return [r(( m.d * X - m.c * Y) / det, 2), r((-m.b * X + m.a * Y) / det, 2)];
  };
  const byName = {};
  for (const rec of [...(dbg.stars || []), ...(dbg.others || [])]) {
    const nm = rec.name;
    let cont = null;
    for (const c of containers) {
      const g = c.getGlobalPosition();
      if (Math.abs(g.x - rec.x) <= 1.5 && Math.abs(g.y - rec.y) <= 1.5 && (c.zIndex | 0) === (rec.z | 0)) {
        cont = c; break;
      }
    }
    if (!cont) { byName[nm] = { name: nm, live: rec.live, ctr: null }; continue; }
    const m = cont.getGlobalTransform();
    const dbgParts = (rec.parts || []).slice(0, 24);
    const parts = dbgParts.map((d) => {
      const gx = d[0], gy = d[1], id = d[3]; // __particleDebug: [round(g.x), round(g.y), alpha, p.id]
      const L = toLocalInv(m, gx, gy);
      return { id: id, gx: gx, gy: gy, lx: L[0], ly: L[1] };
    });
    byName[nm] = {
      name: nm, live: rec.live,
      ctr: { g: gp(cont), wt: worldTRS(m), lt: [r(cont.rotation,5), r(cont.scale.x,5), r(cont.scale.y,5)] },
      parts,
    };
  }
  return JSON.stringify({ lobby: dbg.lobby, systems: byName });
})()`;

const sample = async () => {
  const raw = await win.webContents.executeJavaScript(SNAP);
  return JSON.parse(raw);
};

const dist = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
const fmt3 = (x) => x == null ? '?' : (+x).toFixed(3);

app.whenReady().then(async () => {
  try { await ensureVite(); } catch (e) { return finish(2, 'vite 失敗: ' + e.message); }
  win = new BrowserWindow({ width: 1280, height: 800, show: true,
    webPreferences: { contextIsolation: true, backgroundThrottling: false } });
  const url = `${DEV_URL}/#lobby=${LOBBY}&autostart=1&vignette=0&fx=1&skipUpdate=1`;
  win.loadURL(url);
  await new Promise((r) => setTimeout(r, 400));
  win.webContents.reload();
  const t0 = Date.now();
  let ready = false;
  while (Date.now() - t0 < WAIT_S * 1000) {
    await new Promise((r) => setTimeout(r, 1000));
    const st = await win.webContents.executeJavaScript(`JSON.stringify({
      d: !!window.__particleDebug, s: (window.__particleSystemsRef ? window.__particleSystemsRef().length : 0),
      live: (window.__particleSystemsRef ? window.__particleSystemsRef().reduce((a,x)=>a+(x.live||0),0) : 0) })`);
    const o = JSON.parse(st);
    if (o.d && o.s > 0 && o.live > 0) { ready = true; break; }
  }
  if (!ready) return finish(2, '就緒逾時');
  if (SETTLE_S > 0) {
    console.log(`[probe] settle ${SETTLE_S}s（等 intro 結束進 idle）`);
    await new Promise((r) => setTimeout(r, SETTLE_S * 1000));
  }
  const a = await sample();
  await new Promise((r) => setTimeout(r, GAP_MS));
  const b = await sample();
  const dt = GAP_MS / 1000;

  console.log(`[ch0184-decomp] lobby=${a.lobby} gap=${GAP_MS}ms dt=${dt}s`);
  for (const nm of Object.keys(a.systems)) {
    const sa = a.systems[nm], sb = b.systems[nm];
    if (!sb) { console.log(`[${nm}] 第二次取樣消失，略過`); continue; }
    const live = sb.live;
    if (!sa.ctr || !sb.ctr) {
      console.log(`[${nm}] live=${live} 容器配對失敗（sa=${!!sa.ctr} sb=${!!sb.ctr}）`);
      continue;
    }
    const [ra0, sx0, sy0] = sa.ctr.wt, [ra1, sx1, sy1] = sb.ctr.wt;
    const [lr0, lsx0, lsy0] = sa.ctr.lt, [lr1, lsx1, lsy1] = sb.ctr.lt;
    const cMove = dist(sa.ctr.g, sb.ctr.g) / dt;
    const dRot = ra1 - ra0, dSX = sx1 - sx0, dSY = sy1 - sy0;
    const dLRot = lr1 - lr0, dLSX = lsx1 - lsx0, dLSY = lsy1 - lsy0;

    const mb = new Map();
    for (const p of (sb.parts || [])) mb.set(p.id, p);
    let paired = 0, maxScreen = 0, maxLocal = 0, maxScreenId = null, maxLocalId = null;
    const perPart = [];
    for (const pa of (sa.parts || [])) {
      const pb = mb.get(pa.id);
      if (!pb || pa.lx == null || pb.lx == null) continue;
      paired++;
      const vs = dist([pa.gx, pa.gy], [pb.gx, pb.gy]) / dt;      // (a) 螢幕 local
      const vl = dist([pa.lx, pa.ly], [pb.lx, pb.ly]) / dt;      // (b) container-local
      if (vs > maxScreen) { maxScreen = vs; maxScreenId = pa.id; }
      if (vl > maxLocal) { maxLocal = vl; maxLocalId = pa.id; }
      perPart.push(`${pa.id}:s${vs.toFixed(1)}/l${vl.toFixed(1)}`);
    }
    console.log(`[${nm}] live=${live} paired=${paired}  ` +
      `containerMove=${cMove.toFixed(1)}px/s  ` +
      `worldRot ${fmt3(ra0)}->${fmt3(ra1)} d=${fmt3(dRot)}rad  ` +
      `worldScaleX ${fmt3(sx0)}->${fmt3(sx1)} d=${fmt3(dSX)}  ` +
      `worldScaleY ${fmt3(sy0)}->${fmt3(sy1)} d=${fmt3(dSY)}  ` +
      `localRot ${fmt3(lr0)}->${fmt3(lr1)} d=${fmt3(dLRot)}  ` +
      `localScale ${fmt3(lsx0)},${fmt3(lsy0)}->${fmt3(lsx1)},${fmt3(lsy1)} d=${fmt3(dLSX)},${fmt3(dLSY)}`);
    console.log(`[${nm}] maxScreenLocal=${maxScreen.toFixed(1)}px/s (#${maxScreenId})  ` +
      `maxContainerLocal=${maxLocal.toFixed(1)}px/s (#${maxLocalId})`);
    console.log(`[${nm}] per-part(screen/container-local): ${perPart.join(' ')}`);
  }
  finish(0);
});
