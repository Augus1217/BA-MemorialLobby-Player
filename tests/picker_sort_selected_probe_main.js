// picker_sort_selected_probe_main.js — 值日生選擇彈窗「已選擇優先」核取方塊實機探針（Electron，自起 vite 5197）
// 驗證（音訊全程 mute）：
//  1. 「顯示設定 → 排序」有核取方塊 #spSelFirst（type=checkbox、標籤「已選擇優先」），
//     排序鍵仍是兩個單選（#spSortName 名字／#spSortTop 人氣排行）；勾選確認後
//     排序鈕標籤不變（名字）、localStorage ba_sbSelFirst='1'、ba_sbSort='name'
//  2. 沒有選取任何人時，順序與名字排序相同（不改變原順序）
//  3. 勾選一張卡 → 該卡（含所屬組）立刻移到最前面並帶號碼 1；再勾第二張 → 前兩張依號碼 1,2 排在最前，
//     未選取的維持原本名字序（穩定排序）
//  4. 同角色多變體：選中 LobbyHoshino_multi（多人）→ 在該組內排到主變體 Hoshino_home 前面
//  5. 取消第一張 → 它回到名字序原位；其餘已選的重新編號（1,2…）仍在前
//  6. 方向鈕（遞減）在「已選擇優先」下只反轉未選取部分，已選取仍在前且維持號碼序；再按回遞增復原
//  7. 可與「人氣排行」並用：切人氣排行後勾選狀態保留、已選取仍在最前；
//     取消勾選 → 已選取不再影響順序；再切回名字＋勾選
//  8. 重新載入頁面（localStorage: ba_sbSelFirst='1'、ba_duty=[…]）→ 勾選仍生效、已選值日生仍在最前
//  9. 靜態守衛：index.html（checkbox 不是 radio）／app.js（_sbSelFirst）／i18n 5 語言
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-gpu-sandbox');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), http = require('http'), os = require('os');

const ROOT = path.join(__dirname, '..');
const PORT = 5197;
const DEV_URL = `http://127.0.0.1:${PORT}`;
const UD = path.join(os.homedir(), '.cache', 'ba-probe', 'ud-picker-sort');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let vite = null, win = null, done = false;
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`[picksort] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`); };
function probeVite() { return new Promise((res) => { const r = http.get(`${DEV_URL}/`, { timeout: 1000 }, (x) => { x.destroy(); res(true); }); r.on('error', () => res(false)); }); }
async function ensureVite() {
  if (await probeVite()) return;
  vite = spawn('node', [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('vite timeout')), 25000); vite.stdout.on('data', (d) => { if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); } }); vite.on('exit', (c) => reject(new Error('vite exit ' + c))); });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[picksort] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[picksort] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  try { if (vite) vite.kill('SIGTERM'); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 300);
}
process.on('uncaughtException', (e) => { console.error('[picksort] uncaught', e); try { if (vite) vite.kill('SIGKILL'); } catch {} process.exit(1); });

try { fs.rmSync(UD, { recursive: true, force: true }); } catch {}
fs.mkdirSync(UD, { recursive: true });
app.setPath('userData', UD);

app.whenReady().then(async () => {
  try {
    await ensureVite();
    win = new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, show: true, webPreferences: { contextIsolation: true, backgroundThrottling: false } });
    try { win.webContents.setAudioMuted(true); } catch {}
    // 擋掉 assets worker：開機 checkAssets 直接失敗（_assetInfo 留 null、不真的下載）
    try {
      win.webContents.session.webRequest.onBeforeRequest(
        { urls: ['https://ba-assets.imlindora.workers.dev/*'] },
        (details, cb) => cb({ cancel: true }));
    } catch {}
    win.loadURL(`${DEV_URL}/#lobby=Hanako_home&autostart=1&skipUpdate=1`);
    const js = (c) => win.webContents.executeJavaScript(c);
    const waitReady = async (ms) => {
      const t0 = Date.now();
      while (Date.now() - t0 < ms) {
        const ok = await js(`!!(window.ba_debug && window.ba_debug.dbgLobby && window.ba_debug.dbgLobby() === 'Hanako_home') && !document.getElementById('fade')?.classList.contains('on') && !!document.getElementById('btnStudents')`).catch(() => false);
        if (ok) return true;
        await sleep(500);
      }
      return false;
    };
    if (!await waitReady(90000)) return finish(3, '頁面未就緒');
    await sleep(1000);

    const keys = () => js(`[...document.querySelectorAll('#sbList .sp-card')].map(c => c.dataset.key)`);
    const info = () => js(`[...document.querySelectorAll('#sbList .sp-card')].map(c => ({ k: c.dataset.key, sel: c.classList.contains('sel'), num: c.querySelector('.sp-num')?.textContent || '' }))`);
    const clickCard = (k) => js(`(() => { const c = document.querySelector('#sbList .sp-card[data-key=' + ${JSON.stringify(k)} + ']'); if (!c) return false; c.click(); return true; })()`);
    const openSortTab = async () => {
      await js(`document.getElementById('sbSort').click(); true`);
      await sleep(250);
      await js(`document.getElementById('spTabSort').click(); true`);
      await sleep(150);
    };
    const confirmFilter = async () => {
      await js(`document.getElementById('spFilterOk').click(); true`);
      await sleep(300);
    };

    // 開彈窗
    await js(`document.getElementById('btnStudents').click(); true`);
    await sleep(500);
    const opened = await js(`document.getElementById('sidePanel').classList.contains('open') && document.querySelectorAll('#sbList .sp-card').length > 200`);
    if (!opened) return finish(4, '選擇值日生彈窗未開');
    const initial = await keys();

    // 1. 顯示設定 → 排序：核取方塊「已選擇優先」＋兩個排序單選
    await openSortTab();
    const opt = await js(`(() => {
      const el = document.getElementById('spSelFirst');
      const lbl = el?.closest('label')?.querySelector('.sp-rowtxt');
      const rn = document.getElementById('spSortName'), rt = document.getElementById('spSortTop');
      return {
        exists: !!el, type: el?.getAttribute('type') || null, name: el?.getAttribute('name') || null,
        label: lbl?.textContent?.trim() || null,
        radioName: rn?.getAttribute('type') || null, radioTop: rt?.getAttribute('type') || null,
        oldRadio: !!document.getElementById('spSortSel'),
        filterOpen: document.getElementById('spFilterPop')?.classList.contains('open'),
      };
    })()`);
    check('「顯示設定 → 排序」的「已選擇優先」是核取方塊 #spSelFirst（非單選；排序鍵仍為名字／人氣排行兩單選）',
      opt.exists && opt.type === 'checkbox' && opt.name === null && opt.label === '已選擇優先'
      && opt.radioName === 'radio' && opt.radioTop === 'radio' && opt.oldRadio === false && opt.filterOpen, opt);
    await js(`document.getElementById('spSelFirst').click(); true`);
    await sleep(120);
    const draftChecked = await js(`document.getElementById('spSelFirst').checked`);
    await confirmFilter();
    const afterSel = await js(`({ label: document.getElementById('spSortLabel')?.textContent?.trim(), stored: localStorage.getItem('ba_sbSelFirst'), sort: localStorage.getItem('ba_sbSort'), popOpen: document.getElementById('spFilterPop')?.classList.contains('open') })`);
    check('勾選「已選擇優先」並確認 → 排序鈕標籤不變（名字）＋localStorage ba_sbSelFirst=1、ba_sbSort=name',
      draftChecked === true && afterSel.label === '名字' && afterSel.stored === '1' && afterSel.sort === 'name' && afterSel.popOpen === false, { draftChecked, ...afterSel });

    // 2. 無選取 → 與名字排序相同
    const noSel = await keys();
    check('未選取任何人時順序與名字排序相同', noSel.length === initial.length && noSel.every((k, i) => k === initial[i]), { n: noSel.length, same: noSel.length === initial.length && noSel.every((k, i) => k === initial[i]) });

    // 預期順序模型（與 app.js renderSidebar 同語意）：以名字序為底，
    // 群組＝同角色 core；勾選「已選擇優先」時已選取群組依最小角標號碼排前，組內已選取變體排前；
    // 未選取群組維持名字序（desc 時反轉）；未選取變體維持原順序（主變體在前）。
    const coreOf = (key) => {
      let rest = String(key).toLowerCase();
      while (true) {
        let changed = false;
        if (rest.endsWith('_home_gl')) { rest = rest.slice(0, -8); changed = true; }
        else if (rest.endsWith('_home')) { rest = rest.slice(0, -5); changed = true; }
        else if (rest.endsWith('_gl')) { rest = rest.slice(0, -3); changed = true; }
        else if (rest.endsWith('_multi')) { rest = rest.slice(0, -6); changed = true; }
        else if (rest.endsWith('_teen')) { rest = rest.slice(0, -5); changed = true; }
        if (!changed) break;
      }
      if (rest.startsWith('lobby')) rest = rest.slice(5);
      for (const suf of ['_swimsuit', '_newyear', '_ridingsuit', '_casual']) {
        if (rest.endsWith(suf)) { rest = rest.slice(0, -suf.length); break; }
      }
      return rest;
    };
    const initialGroups = [];
    for (const k of initial) {
      const c = coreOf(k);
      if (!initialGroups.length || initialGroups[initialGroups.length - 1].core !== c) initialGroups.push({ core: c, keys: [] });
      initialGroups[initialGroups.length - 1].keys.push(k);
    }
    const expectedOrder = (selList, dir, selFirst) => {
      const selIdx = new Map(selList.map((k, i) => [k, i]));
      const gs = initialGroups.map((g) => {
        let best = Infinity;
        for (const k of g.keys) if (selIdx.has(k)) best = Math.min(best, selIdx.get(k));
        return { keys: g.keys.slice(), sel: best };
      });
      const selG = selFirst ? gs.filter((g) => g.sel < Infinity).sort((a, b) => a.sel - b.sel) : [];
      const restG = selFirst ? gs.filter((g) => g.sel === Infinity) : gs;
      if (dir === 'desc') restG.reverse();
      const out = [];
      for (const g of [...selG, ...restG]) {
        const kids = selFirst
          ? g.keys.slice().sort((a, b) => {
              const sa = selIdx.has(a) ? selIdx.get(a) : Infinity;
              const sb = selIdx.has(b) ? selIdx.get(b) : Infinity;
              return sa === sb ? 0 : sa - sb;
            })
          : g.keys;
        out.push(...kids);
      }
      return out;
    };
    const sameOrder = (a, b) => a.length === b.length && a.every((k, i) => k === b[i]);

    // 3. 選第一張（列表中段）→ 移到最前、號碼 1
    const k1 = initial[60], k2 = initial[120];
    await clickCard(k1);
    await sleep(150);
    let cur = await info();
    check('勾選第一張卡 → 立刻移到最前（sel＋號碼 1）',
      cur[0].k === k1 && cur[0].sel === true && cur[0].num === '1', { first: cur[0], k1, idx: cur.findIndex((c) => c.k === k1) });

    // 選第二張 → 前兩張 [k1, k2] 號碼 1,2；其餘維持名字序
    await clickCard(k2);
    await sleep(150);
    cur = await info();
    const order12 = expectedOrder([k1, k2], 'asc', true);
    check('再勾第二張 → 前兩張依號碼 1,2 排在最前；未選取維持原本名字序',
      cur[0].k === k1 && cur[1].k === k2 && cur[0].num === '1' && cur[1].num === '2' && sameOrder(cur.map((c) => c.k), order12),
      { first2: cur.slice(0, 2), same: sameOrder(cur.map((c) => c.k), order12) });

    // 4. 同角色多變體：選中 LobbyHoshino_multi（多人）→ 組內排在主變體 Hoshino_home 之前
    const k3 = 'LobbyHoshino_multi';
    const beforeGroup = cur.findIndex((c) => c.k === 'Hoshino_home') < cur.findIndex((c) => c.k === k3);
    await clickCard(k3);
    await sleep(150);
    cur = await info();
    const iHoshino = cur.findIndex((c) => c.k === 'Hoshino_home');
    const iMulti = cur.findIndex((c) => c.k === k3);
    check('同組變體：選中 LobbyHoshino_multi（多人）→ 組內排在主變體 Hoshino_home 前面（原本在後）',
      beforeGroup && iMulti >= 0 && iHoshino >= 0 && iMulti < iHoshino && cur[iMulti].sel && cur[iMulti].num === '3' && !cur[iHoshino].sel
      && sameOrder(cur.map((c) => c.k), expectedOrder([k1, k2, k3], 'asc', true)),
      { beforeGroup, iMulti, iHoshino, num: cur[iMulti] && cur[iMulti].num });

    // 5. 取消第一張（k1）→ 它回到名字序原位；k2 重新編號為 1、k3 為 2
    await clickCard(k1);
    await sleep(150);
    cur = await info();
    const order23 = expectedOrder([k2, k3], 'asc', true);
    const backIdx = cur.findIndex((c) => c.k === k1);
    check('取消第一張 → 它回到名字序原位、其餘已選重新編號（k2=1、k3=2）且仍在前',
      cur[0].k === k2 && cur[0].num === '1' && cur[1].k === k3 && cur[1].num === '2'
      && cur.find((c) => c.k === k1).sel === false && cur.find((c) => c.k === k1).num === ''
      && sameOrder(cur.map((c) => c.k), order23) && backIdx > 1,
      { first2: cur.slice(0, 2), backIdx, same: sameOrder(cur.map((c) => c.k), order23) });

    // 6. 方向鈕（遞減）：「已選擇優先」下只反轉未選取部分
    await js(`document.getElementById('spOrder').click(); true`);
    await sleep(200);
    cur = await info();
    const descOrder = expectedOrder([k2, k3], 'desc', true);
    const descRev = sameOrder(cur.map((c) => c.k), descOrder);
    check('方向鈕（遞減）：「已選擇優先」已選取仍在前（k2=1、k3=2），只反轉未選取部分',
      cur[0].k === k2 && cur[0].num === '1' && cur[1].k === k3 && cur[1].num === '2' && descRev,
      { first2: cur.slice(0, 2), descRev });
    await js(`document.getElementById('spOrder').click(); true`);
    await sleep(200);
    const backAsc = await keys();
    check('方向鈕按回遞增 → 回到名字序模型（已選取在前）', sameOrder(backAsc, order23), { same: sameOrder(backAsc, order23) });

    // 7. 與「人氣排行」並用：切人氣排行（無排行資料→名次並列，依名字序），勾選狀態保留、已選取仍在最前；
    //    取消勾選 → 已選取不再影響順序；再切回名字＋勾選
    await openSortTab();
    await js(`document.getElementById('spSortTop').click(); true`);
    await sleep(100);
    await confirmFilter();
    const topState = await js(`({ label: document.getElementById('spSortLabel')?.textContent?.trim(), selFirst: localStorage.getItem('ba_sbSelFirst'), sort: localStorage.getItem('ba_sbSort') })`);
    const topOrder = await keys();
    check('切到「人氣排行」並確認 → 排序鈕標籤＝人氣排行、已選擇優先仍勾選生效（已選取仍在最前）',
      topState.label === '人氣排行' && topState.selFirst === '1' && topState.sort === 'top' && sameOrder(topOrder, order23),
      { topState, first2: topOrder.slice(0, 2), same: sameOrder(topOrder, order23) });
    await openSortTab();
    const bothChecked = await js(`({ top: document.getElementById('spSortTop').checked, sel: document.getElementById('spSelFirst').checked, name: document.getElementById('spSortName').checked })`);
    check('重開顯示設定：人氣排行與已選擇優先可同時為勾選狀態（核取方塊與單選獨立）',
      bothChecked.top === true && bothChecked.sel === true && bothChecked.name === false, bothChecked);
    await js(`document.getElementById('spSelFirst').click(); true`);
    await sleep(100);
    await confirmFilter();
    const offOrder = await keys();
    check('取消勾選「已選擇優先」並確認 → 已選取不再影響順序（回到純名字序）',
      sameOrder(offOrder, initial) && (await js(`localStorage.getItem('ba_sbSelFirst')`)) === '0', { same: sameOrder(offOrder, initial) });
    await openSortTab();
    await js(`document.getElementById('spSortName').click(); true`);
    await sleep(100);
    await js(`document.getElementById('spSelFirst').click(); true`);
    await sleep(100);
    await confirmFilter();
    const selAgain = await keys();
    check('切回名字＋重新勾選「已選擇優先」→ 已選取的 k2、k3 回到最前',
      sameOrder(selAgain, order23) && (await js(`document.getElementById('spSortLabel')?.textContent?.trim()`)) === '名字',
      { first2: selAgain.slice(0, 2), same: sameOrder(selAgain, order23) });

    // 8. 重新載入頁面（ba_sbSelFirst=1、ba_duty 已存）→ 勾選與排序持續生效
    await js(`localStorage.setItem('ba_duty', ${JSON.stringify(JSON.stringify([k2, k3]))}); true`);
    win.webContents.reload();
    await sleep(1200);
    if (!await waitReady(90000)) return finish(5, '重新載入後頁面未就緒');
    await sleep(800);
    await js(`document.getElementById('btnStudents').click(); true`);
    await sleep(500);
    const reLbl = await js(`document.getElementById('spSortLabel')?.textContent?.trim()`);
    const reInfo = await info();
    const reOrderOk = reInfo[0] && reInfo[0].k === k2 && reInfo[0].num === '1' && reInfo[1] && reInfo[1].k === k3 && reInfo[1].num === '2';
    const reKeys = reInfo.map((c) => c.k);
    check('重新載入後：排序標籤仍是名字、已選擇優先仍生效（已選值日生在最前、號碼 1,2、其餘名字序）',
      reLbl === '名字' && reOrderOk && sameOrder(reKeys, order23),
      { reLbl, first2: reInfo.slice(0, 2), same: sameOrder(reKeys, order23) });
    await openSortTab();
    const reChk = await js(`({ sel: document.getElementById('spSelFirst').checked, name: document.getElementById('spSortName').checked })`);
    check('重新載入後重開顯示設定：已選擇優先核取方塊仍為勾選、名字單選仍選取', reChk.sel === true && reChk.name === true, reChk);
    await js(`document.getElementById('spFilterCancel').click(); true`);

    // 9. 靜態守衛
    const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    check('index.html：#spSelFirst 是 checkbox（非 radio），不再有 #spSortSel',
      /<input[^>]*type="checkbox"[^>]*id="spSelFirst"/.test(htmlSrc) && htmlSrc.includes('data-i18n="picker.sortSelected"') && !htmlSrc.includes('id="spSortSel"'), {});
    const appSrc = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
    check("app.js：_sbSelFirst 狀態＋localStorage ba_sbSelFirst＋勾選後重排＋與 _sbSort 分離（不再有 _sbSort === 'sel'）",
      appSrc.includes("localStorage.getItem('ba_sbSelFirst') === '1'") && appSrc.includes('if (_sbSelFirst) renderSidebar();')
      && appSrc.includes('const orderedKids = _sbSelFirst') && appSrc.includes('_sbSelFirst = !!_spFDraft.selFirst')
      && appSrc.includes("localStorage.setItem('ba_sbSelFirst'") && !appSrc.includes("_sbSort === 'sel'") && !appSrc.includes("=== 'top' || v === 'sel'"), {});
    const i18nAll = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/ui/ui_i18n.json'), 'utf8'));
    const langOk = Object.keys(i18nAll).every((l) => typeof i18nAll[l]['picker.sortSelected'] === 'string' && i18nAll[l]['picker.sortSelected'].length > 0);
    check('i18n 5 語言皆有 picker.sortSelected', langOk, Object.fromEntries(Object.keys(i18nAll).map((l) => [l, i18nAll[l]['picker.sortSelected']])));

    await js(`document.getElementById('btnStudents').click(); true`).catch(() => {});
    finish(0);
  } catch (e) {
    console.error('[picksort] STAGE ERROR', e && e.stack || e);
    finish(9);
  }
});
