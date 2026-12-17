// WO35 T07 在場集合取樣探針（唯讀取樣；sabotage 用頁面內共享陣列原地改窗，零檔案污染）。
//
// 用法：
//   LOBBY=Hanako_home,Kayoko_home,Yuuka_home WAIT_S=25 xvfb-run -a npx electron \
//     tests/wo35_presence_probe_main.js
//   （取樣 JSON 寫到 $OUT，預設 ~/.cache/ba-probe/wo35_presence.json）
//   SABOTAGE=1：把第一個廳的某個「有限末端的窗」原地改成 [0,1e9]（共用陣列 mutation），
//   再取樣 t=1e9——下游 Python 對照應該變紅；沒紅＝假閘門。
//
// 取樣語意：__baPresenceAt(t)（WO35 T06 唯讀匯出）＝inWin(t) && live>0 的系統；
// 另抓 __particleSystemsRef() 全量快照（actWin/live/noEmit）供歸因。
const { app, BrowserWindow } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

const DEV_URL = 'http://127.0.0.1:5173';
const LOBBIES = (process.env.LOBBY || 'Hanako_home').split(',');
const EXTRA = process.env.EXTRA || '';
const WAIT_S = Number(process.env.WAIT_S) || 25;
const SABOTAGE = process.env.SABOTAGE === '1';
const OUT = process.env.OUT || path.join(os.homedir(), '.cache', 'ba-probe', 'wo35_presence.json');
let vite = null, win = null, done = false;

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
app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'wo35'));

// intro_end per lobby（flash 曲線最大 key），主程序端讀檔
const flash = JSON.parse(fs.readFileSync(
  path.join(__dirname, '..', 'assets', 'data', 'flash_curves.json'), 'utf8'));
function introEndOf(dataKey) {
  const c = flash[dataKey] || {};
  const ks = [0];
  for (const f of ['exposure', 'sprite', 'dof', 'tint']) {
    for (const k of (c[f] || [])) ks.push(Number(k[0]) || 0);
  }
  return Math.max(...ks);
}

async function waitReady(w, deadlineMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < deadlineMs) {
    const ok = await w.webContents.executeJavaScript(`(() => {
      try {
        const ref = window.__particleSystemsRef ? window.__particleSystemsRef() : null;
        return { n: ref ? ref.length : -1, canvas: document.querySelectorAll('canvas').length };
      } catch (e) { return { n: -2, err: String(e) }; }
    })()`).catch(() => null);
    if (ok && ok.n > 0) return ok;
    await new Promise((r) => setTimeout(r, 800));
  }
  return null;
}

async function sampleLobby(w, urlKey) {
  // URL key（Hanako_home）→ 資料 key（hanako_home）：app 內部慣例＝小寫
  const dataKey = urlKey.toLowerCase();
  const ie = introEndOf(dataKey);
  const ts = [0.5, Math.max(0.6, ie - 0.5), 1e9];
  const out = { urlKey, dataKey, intro_end: ie, samples: {}, ref: null };
  for (const t of ts) {
    const raw = await w.webContents.executeJavaScript(
      `JSON.stringify(window.__baPresenceAt ? window.__baPresenceAt(${t}) : null)`)
      .catch((e) => null);
    out.samples[String(t)] = raw ? JSON.parse(raw) : { err: 'no __baPresenceAt' };
  }
  const refRaw = await w.webContents.executeJavaScript(
    'JSON.stringify(window.__particleSystemsRef ? window.__particleSystemsRef() : null)')
    .catch(() => null);
  out.ref = refRaw ? JSON.parse(refRaw) : null;
  return out;
}

(async () => {
  try { await ensureVite(); } catch (e) { return finish(1, 'vite: ' + e.message); }
  win = new BrowserWindow({ width: 1600, height: 900, show: false });
  const results = [];
  let sabotaged = null;
  for (let i = 0; i < LOBBIES.length; i++) {
    const key = LOBBIES[i];
    // skipUpdate=1：跳過線上更新檢查（無網路會拖十幾秒）；autostart=1：跳過 localStorage
    // 記憶廳（deep-link hash 仍優先，app.js:10513）。hash 變更不會重載 ⇒ 強制 reload。
    await win.loadURL(`${DEV_URL}/#lobby=${key}&autostart=1&vignette=0&fx=1&skipUpdate=1${EXTRA}`);
    await new Promise((r) => setTimeout(r, 400));
    win.webContents.reload();
    // 就緒條件：canvas>0、系統>0、活粒子>0、當前廳＝要求的廳（不量到上一廳殘留）
    const wantKey = key.toLowerCase().replace(/_?home$/, '');
    const t0 = Date.now();
    let ready = false;
    while (Date.now() - t0 < WAIT_S * 1000) {
      await new Promise((r) => setTimeout(r, 1000));
      const st = await win.webContents.executeJavaScript(`JSON.stringify((() => {
        try {
          const ref = window.__particleSystemsRef ? window.__particleSystemsRef() : null;
          return { c: document.querySelectorAll('canvas').length,
                   n: ref ? ref.length : -1,
                   live: ref ? ref.reduce((a, x) => a + (x.live || 0), 0) : 0 };
        } catch (e) { return { c: 0, n: -2, live: 0 }; }
      })())`).catch(() => null);
      const o = st ? JSON.parse(st) : {};
      if (o.c > 0 && o.n > 0 && o.live > 0) { ready = true; break; }
    }
    if (!ready) { results.push({ urlKey: key, err: 'particles 未就緒' }); continue; }
    // 三階段取樣：P0=就緒即取（intro 窗內系統 live>0）；P1/P2 等 idle 窗（如 [4,∞)）
    // 進窗後再取。live 只會「漏」不會「假」⇒ 下游 Python 對各 (t,pid) 取跨階段聯集。
    const phases = [];
    const sampleOnce = async (tag) => {
      const s = await sampleLobby(win, key);
      s.phase = tag;
      phases.push(s);
      return s;
    };
    await sampleOnce('P0');
    await new Promise((r) => setTimeout(r, 10000));
    await sampleOnce('P1');
    await new Promise((r) => setTimeout(r, 10000));
    await sampleOnce('P2');
    results.push({ urlKey: key, dataKey: key.toLowerCase(), phases });
    if (SABOTAGE && i === 0 && phases.length && phases[0].ref) {
      // 原地改窗 sabotage（before/after 差分判定，避開同名系統的誤報）：
      //   extend（預設）：找有限窗系統 → [0,1e9]，t=1e9 時應「多出」一份
      //   never（SABOTAGE_VAL=never）：找無窗常駐且名稱唯一系統 → [0,0]，t=1e9 應「少一份」
      const mode = (process.env.SABOTAGE_VAL === 'never') ? 'never' : 'extend';
      const ref0 = phases[0].ref;
      const nameCount = (arr, nm) => arr.filter((x) => x.name === nm).length;
      const target = (mode === 'never')
        ? ref0.find((x) => Array.isArray(x.actWin) && x.actWin.length &&
            x.actWin[0][1] >= 1e9)   // 無限末端窗（idle 可見）⇒ 打成 [0,0] 後 idle 消失
        : ref0.find((x) => Array.isArray(x.actWin) && x.actWin.length &&
            x.actWin[0][1] < 1e9);
      if (!target) {
        sabotaged = { err: `找不到可 sabotage 的系統（mode=${mode}）` };
      } else {
        const before = await win.webContents.executeJavaScript(
          'JSON.stringify(window.__baPresenceAt(1e9).map((r) => r.name))').catch(() => '[]');
        const val = (mode === 'never') ? [0, 0] : [0, 1e9];
        const r2 = await win.webContents.executeJavaScript(`(() => {
          const ref = window.__particleSystemsRef();
          const t2 = ref.find((x) => x.name === ${JSON.stringify(target.name)});
          if (!t2) return { err: 'target lost' };
          if (${JSON.stringify(mode)} === 'never') { t2.actWin[0][0] = 0; t2.actWin[0][1] = 0; }
          else { t2.actWin[0] = [0, 1e9]; }   // in-place：共享外層陣列的元素替換 ⇒ 傳播到 live
          return { name: t2.name, actWin: t2.actWin };
        })()`).catch((e) => ({ err: String(e) }));
        // extend 模式：突變後 tick 端 prewarmRefill 要跑幾幀才會有 live>0 ⇒ 等 1.5s 再讀
        await new Promise((r) => setTimeout(r, 1500));
        const after = await win.webContents.executeJavaScript(
          'JSON.stringify(window.__baPresenceAt(1e9).map((r) => r.name))').catch(() => '[]');
        sabotaged = {
          mode, target: target.name,
          atIdle_before: JSON.parse(before),
          atIdle: JSON.parse(after),
          ...(r2 || {}),
        };
      }
    }
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({
    generated_at: new Date().toISOString(), sabotage_enabled: SABOTAGE,
    sabotage: sabotaged, results,
  }, null, 1));
  console.log('[probe] wrote', OUT, 'lobbies:', results.length,
    'sabotage:', sabotaged ? 'done' : 'n/a');
  finish(0);
})().catch((e) => finish(1, 'fatal: ' + (e && e.message)));
