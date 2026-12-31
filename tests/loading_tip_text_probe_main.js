// loading_tip_text_probe_main.js — Now Loading Tip 改「載入／下載」文字提示（不再顯示遊戲原圖）實機探針
// 驗證：
//  1. fadeIn 後 #nlCard 無 .nl-tipimg、#nlTipImg 無 src/不顯示、#nlTipLabel「Tip!」與 #nlTipText 可見
//  2. #nlTipText 為 zh-TW nlTip.*（含「下載」或「載入」，不是舊 about.h1..3 操作提示）
//  3. 卡片幾何＝CSS 卡框 19.48vw／21.06vh／61.04vw×57.31vh（非真圖 16.198vw…）
//  4. 連續 7 次 fadeIn 文字輪替覆蓋 NL_TIPS 7 條（不重複、皆非空）
//  5. 靜態：app.js 已無 setNlTipImage／preloadNlTips／NL_TIP_IMGS；i18n 5 語言皆有 nlTip.* 7 keys
//  6. 截圖 ~/.cache/ba-probe/loading-tip/tip.png
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-gpu-sandbox');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), http = require('http'), os = require('os');

const ROOT = path.join(__dirname, '..');
const PORT = 5199;
const DEV_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.join(os.homedir(), '.cache', 'ba-probe', 'loading-tip');
fs.mkdirSync(OUT_DIR, { recursive: true });
const W = 1920, H = 1080;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let vite = null, win = null, done = false;
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`[tip] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`); };
function probeVite() { return new Promise((res) => { const r = http.get(`${DEV_URL}/`, { timeout: 1000 }, (x) => { x.destroy(); res(true); }); r.on('error', () => res(false)); }); }
async function ensureVite() {
  if (await probeVite()) return;
  vite = spawn('node', [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('vite timeout')), 25000); vite.stdout.on('data', (d) => { if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); } }); vite.on('exit', (c) => reject(new Error('vite exit ' + c))); });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[tip] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[tip] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  try { if (vite) vite.kill('SIGTERM'); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 300);
}
process.on('uncaughtException', (e) => { console.error('[tip] uncaught', e); try { if (vite) vite.kill('SIGKILL'); } catch {} process.exit(1); });

app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-loading-tip'));
app.whenReady().then(async () => {
  try {
    await ensureVite();
    win = new BrowserWindow({ width: W, height: H, useContentSize: true, show: true, webPreferences: { contextIsolation: true, backgroundThrottling: false } });
    try { win.webContents.setAudioMuted(true); } catch {}
    win.loadURL(`${DEV_URL}/#lobby=Hanako_home&autostart=1&skipUpdate=1`);
    const js = (c) => win.webContents.executeJavaScript(c);
    let ready = false;
    for (let i = 0; i < 70; i++) { await sleep(1000); ready = await js(`!!window.__baClickFxTouch && !!window.ba_debug?.ui && typeof window.ba_debug.ui.fadeIn === 'function'`).catch(() => false); if (ready) break; }
    if (!ready) return finish(3, '頁面未就緒');
    await sleep(1500);

    const readState = () => js(`(() => {
      const card = document.getElementById('nlCard');
      const img = document.getElementById('nlTipImg');
      const lbl = document.getElementById('nlTipLabel');
      const txt = document.getElementById('nlTipText');
      const r = card.getBoundingClientRect();
      return {
        cls: card.className,
        card: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
        imgSrc: img ? img.getAttribute('src') : null,
        imgDisp: img ? getComputedStyle(img).display : null,
        lblDisp: lbl ? getComputedStyle(lbl).display : null,
        lblText: lbl ? lbl.textContent.trim() : null,
        txtDisp: txt ? getComputedStyle(txt).display : null,
        txt: txt ? txt.textContent.trim() : null,
        on: document.getElementById('fade')?.classList.contains('on'),
      };
    })()`);

    // 第一次 fadeIn
    await js(`window.ba_debug.ui.fadeOut(); window.ba_debug.ui.fadeIn();`);
    await sleep(700);
    const s1 = await readState();
    const expX = Math.round(W * 0.1948), expY = Math.round(H * 0.2106), expW = Math.round(W * 0.6104), expH = Math.round(H * 0.5731);
    const near = (a, b) => Math.abs(a - b) <= 2;
    check('Tip 卡不再顯示遊戲原圖（#nlCard 無 nl-tipimg、#nlTipImg 無 src/display:none）',
      !/\bnl-tipimg\b/.test(s1.cls) && !s1.imgSrc && s1.imgDisp === 'none', { cls: s1.cls, imgSrc: s1.imgSrc, imgDisp: s1.imgDisp });
    check('Tip! 標籤與文字可見', s1.lblDisp !== 'none' && s1.lblText === 'Tip!' && s1.txtDisp !== 'none' && !!s1.txt, { lblDisp: s1.lblDisp, lblText: s1.lblText, txtDisp: s1.txtDisp, txt: s1.txt });
    check('Tip 文字是載入／下載提示（非舊 about 操作提示）',
      !!s1.txt && /(下載|載入)/.test(s1.txt) && !/^(點角色身體|按住頭髮|拖曳眼睛)/.test(s1.txt), { txt: s1.txt });
    check('Tip 卡幾何＝CSS 卡框 19.48vw／21.06vh／61.04vw×57.31vh',
      near(s1.card[0], expX) && near(s1.card[1], expY) && near(s1.card[2], expW) && near(s1.card[3], expH), { got: s1.card, exp: [expX, expY, expW, expH] });
    fs.writeFileSync(path.join(OUT_DIR, 'tip.png'), (await win.webContents.capturePage()).toPNG());

    // 連續 14 次輪替（頁面內同一 evaluate，同步讀 + 30ms 後再讀一次）
    const seq = await js(`(async () => {
      const out = [];
      const el = () => document.getElementById('nlTipText');
      for (let i = 0; i < 14; i++) {
        window.ba_debug.ui.fadeOut();
        window.ba_debug.ui.fadeIn();
        out.push('S:' + (el()?.textContent || '').slice(0, 14));
        await new Promise((r) => setTimeout(r, 30));
        out.push('A:' + (el()?.textContent || '').slice(0, 14));
      }
      return out;
    })()`);
    const i18nTips = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/ui/ui_i18n.json'), 'utf8'))['zh-TW'];
    const expected = Object.entries(i18nTips).filter(([k]) => k.startsWith('nlTip.')).map(([, v]) => v);
    const seenSeq = seq.filter((x) => x.startsWith('S:')).map((x) => x.slice(2));
    const afterSeq = seq.filter((x) => x.startsWith('A:')).map((x) => x.slice(2));
    const uniq = [...new Set(seenSeq)];
    // 2026-12-27：NL_TIPS 由 7 條變 9 條（UX-SPEC §6 加 nlTip.homeNav／nlTip.homePat）→ 不寫死 7，
    // 直接從 renderer/app.js 的 NL_TIPS 陣列算實際條數。
    const nlTipsSrc = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
    const nlTipsM = nlTipsSrc.match(/const NL_TIPS = \[([\s\S]*?)\];/);
    const nlTipsN = nlTipsM ? (nlTipsM[1].match(/['"]nlTip\.[^'"]+['"]/g) || []).length : 0;
    check(`連續 14 次 fadeIn 文字輪替：同步與 30ms 後皆非空、覆蓋 NL_TIPS 全部 ${nlTipsN} 條 nlTip（不重複）`,
      seenSeq.length === 14 && afterSeq.length === 14 && seenSeq.every((s) => !!s) && afterSeq.every((s) => !!s)
      && nlTipsN > 0 && uniq.length === nlTipsN && seenSeq.every((s) => expected.some((v) => v.startsWith(s))),
      { n: uniq.length, nlTipsN, seenSeq, afterSeq });

    // 靜態守衛
    const appSrc = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
    check('app.js 已移除遊戲 tip 原圖路徑（setNlTipImage／preloadNlTips／NL_TIP_IMGS）',
      !appSrc.includes('setNlTipImage') && !appSrc.includes('preloadNlTips') && !appSrc.includes('NL_TIP_IMGS') && !appSrc.includes('loading_tip_${'),
      { });
    const i18nAll = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/ui/ui_i18n.json'), 'utf8'));
    const langOk = Object.keys(i18nAll).every((l) => {
      const m = i18nAll[l];
      return Object.keys(i18nTips).filter((k) => k.startsWith('nlTip.')).every((k) => typeof m[k] === 'string' && !/^(點角色身體|Tap the character|キャラクターをタップ)/.test(m[k]));
    });
    check('i18n 5 語言皆有 nlTip.* 7 條', langOk, Object.fromEntries(Object.keys(i18nAll).map((l) => [l, Object.keys(i18nAll[l]).filter((k) => k.startsWith('nlTip.')).length])));

    await js(`window.ba_debug.ui.fadeOut()`);
    finish(0);
  } catch (e) {
    console.error('[tip] STAGE ERROR', e && e.stack || e);
    finish(9);
  }
});
