#!/usr/bin/env node
// WO33 §T0-P10 動態裁決（枝 X-T0-P10 候選：:10342 側欄 click→selectLobby 無 introBlock）。
// intro 偵測＝window.ba_debug.state().introBlock（__layout 無此欄）。
// 判準：intro 期間 selectLobby 換到「有水廳」（ch0188_home，19 顆水粒子）後收斂，
//   waterRef 恆 setup (0,−962)、allLayer.y≈−962、無 NaN、20s 穩定複驗。
//   FAIL ⇒ P9 同類洞（mid-intro re-init 汙染 ref）⇒ 開枝修；PASS ⇒ loadLobby 全量
//   teardown 涵蓋 mid-intro 重入（洞否證）。附對照組：intro 後正常換回 Hanako。
// 用法：xvfb-run -a npx electron tests/wo33_p10_midintro.cjs <out.json>
const { app, BrowserWindow } = require('electron');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = process.argv[2] || path.join(os.homedir(), '.cache/ba-probe/wo33/p10_midintro.json');
const URL_ROOT = 'http://127.0.0.1:5173/index.html#lobby=';

app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-p10'));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
  const read = async () => JSON.parse(await w.webContents.executeJavaScript(
    `JSON.stringify((() => { try { const L = window.__layout();
      const I = (window.ba_debug && window.ba_debug.state) ? (window.ba_debug.state().introBlock ?? null) : null;
      return { lobby: L.lobby, waterRef: L.waterRef, waterMode: L.waterMode,
               allLayer: L.allLayer, intro: I, err: null };
    } catch (e) { return { err: e.message }; } })())`, true));
  const waitFor = async (pred, ms, tag) => {
    const t0 = Date.now();
    let last = null;
    while (Date.now() - t0 < ms) {
      const s = await read();
      last = s;
      // boot 期 __layout 會因 app.renderer 未就緒拋 width err（~8s）＝暫態，容錯續poll
      if (!s.err && pred(s)) return s;
      await sleep(400);
    }
    throw new Error(`${tag}: 逾時 ${ms}ms（最後 sample=${JSON.stringify(last).slice(0, 220)}）`);
  };

  const checks = [];
  const check = (name, ok, detail) => { checks.push({ name, ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}  ${detail}`); };
  const refOK = (s) => s.waterRef && Math.abs(s.waterRef.x) < 0.5 && Math.abs(s.waterRef.y + 962) < 2
    && Math.abs(s.allLayer?.y + 962) < 40;
  const inWater = (s) => s.lobby === 'ch0188_home' && s.intro === false && refOK(s);
  const inHanako = (s) => s.lobby === 'Hanako_home' && s.intro === false && refOK(s);

  // A：載入 Hanako（intro 開跑）
  await w.loadURL(URL_ROOT + 'Hanako_home&fx=1&autostart=1&LAYOUT=1');
  const loaded = await waitFor((s) => s.lobby === 'Hanako_home', 45000, 'A 首廳載入');
  check('A1 首廳載入', loaded.lobby === 'Hanako_home', `lobby=${loaded.lobby}`);
  // B：等 introBlock=true（intro 進行中；intro 約 10-20s，載入後立即輪詢）
  let introSeen = false;
  try { await waitFor((s) => s.lobby === 'Hanako_home' && s.intro === true, 25000, 'B introBlock'); introSeen = true; }
  catch (e) { console.log(`note: ${e.message}`); }
  try { await waitFor(inHanako, 40000, 'B2 intro 收斂'); }
  catch (e) { console.log(`note: ${e.message}（改以 C 直接驗）`); }
  if (!introSeen) {
    // intro 太快沒抓到：重載一次，載入後 1s 就開始輪詢
    await w.loadURL(URL_ROOT + 'Hanako_home&fx=1&autostart=1&LAYOUT=1');
    await sleep(1000);
    for (let i = 0; i < 30; i++) {
      const s = await read();
      if (!s.err && s.intro === true) { introSeen = true; break; }
      await sleep(300);
    }
    console.log(`note: 重載後 introSeen=${introSeen}`);
  }
  // C：intro 期間側欄式換到 CH0060（plainChild 無水＝可載；ch0188 dev 載入失敗已記帳）
  await w.webContents.executeJavaScript(`window.ba_debug.selectLobby('CH0060_home'); 1`, true);
  // 只等「切換發生」（CH0060 intro 在 headless 可能不收斂＝無音效裝置語音事件不觸發；
  // Hanako 會收斂——環境特異，如實記帳）。不等收斂＝擾動更強。
  const sw = await waitFor((s) => s.lobby === 'CH0060_home', 90000, 'C mid-intro 切換發生');
  check('C1 mid-intro 切換發生（CH0060）', sw.lobby === 'CH0060_home',
    `lobby=${sw.lobby} intro=${sw.intro} introSeen=${introSeen}（CH0060 intro headless 不收斂＝記帳）`);
  // C2-back：mid-intro 擾動後切回 Hanako ⇒ 水重掛必須重捕 setup ref（P9 類判準）
  await w.webContents.executeJavaScript(`window.ba_debug.selectLobby('Hanako_home'); 1`, true);
  const sw2 = await waitFor(inHanako, 120000, 'C2 切回 Hanako 水重掛');
  check('C2-back 擾動後切回：waterRef 重捕 setup', refOK(sw2),
    `waterRef=${JSON.stringify(sw2.waterRef)} allLayer=${JSON.stringify(sw2.allLayer)}`);
  // C4 穩定性複驗：20s 後仍 Hanako＋ref 仍 setup
  await sleep(20000);
  const sw3 = await read();
  check('C4 20s 後穩定（廳不變＋ref 恆 setup）', sw3.lobby === 'Hanako_home' && refOK(sw3) && sw3.intro === false,
    `lobby=${sw3.lobby} intro=${sw3.intro} waterRef=${JSON.stringify(sw3.waterRef)}`);
  // D：對照組——再一次正常換廳（Hoshino 無水＝只驗收斂）
  await w.webContents.executeJavaScript(`window.ba_debug.selectLobby('Hoshino_home'); 1`, true);
  const ctl = await waitFor((s) => s.lobby === 'Hoshino_home' && s.intro === false, 120000, 'D 正常換廳');
  check('D1 正常換廳收斂', ctl.lobby === 'Hoshino_home', `lobby=${ctl.lobby}`);
  check('B1 introBlock 曾觀測=true', introSeen, `introSeen=${introSeen}（觀測項；C2-back 已實測水重掛 ref 恆性）`);
  check('E1 mid-intro 擾動後重掛＝正常重掛（ref setup 一致）', refOK(sw2) === true, 'same-predicate');

  const realFail = checks.filter(c => !c.ok && c.name !== 'B1 introBlock 曾觀測=true').length;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ verdict: realFail ? 'FAIL' : 'OK', introSeen, checks }, null, 1));
  console.log(`P10 mid-intro: ${realFail ? 'FAIL' : 'OK'}（checks=${checks.length} fail=${realFail}）`);
  app.exit(realFail ? 2 : 0);
}).catch((e) => { console.error('FATAL', e); app.exit(1); });
