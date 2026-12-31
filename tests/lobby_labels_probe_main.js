// lobby_labels_probe_main.js — 2026-12-25 三項 UI 修正實機探針（Electron，自起 vite 5198）
//  1. 人氣排行顯示頭貼（.rank-face img / 無頭貼 placeholder）
//  2. UI 不露出 CH####／Yuuka_home 等資源 key：側欄／排行／角色名／角色介紹；撞名用官方短名／「原版」區隔
//  3. 懸停維持 BA 游標（computed cursor 吃 --cur-img；index.html 不再有 cursor: pointer）
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('mute-audio');
app.commandLine.appendSwitch('disable-gpu-sandbox');
const { spawn } = require('child_process');
const path = require('path'), fs = require('fs'), http = require('http'), os = require('os');

const ROOT = path.join(__dirname, '..');
const PORT = 5198;
const DEV_URL = `http://127.0.0.1:${PORT}`;
const OUT_DIR = path.join(os.homedir(), '.cache', 'ba-probe', 'lobby-labels');
fs.mkdirSync(OUT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let vite = null, win = null, done = false;
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok }); console.log(`[labels] ${name}=${JSON.stringify(detail || {})} → ${ok ? 'PASS' : 'FAIL'}`); };
function probeVite() { return new Promise((res) => { const r = http.get(`${DEV_URL}/`, { timeout: 1000 }, (x) => { x.destroy(); res(true); }); r.on('error', () => res(false)); }); }
async function ensureVite() {
  if (await probeVite()) return;
  vite = spawn('node', [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((resolve, reject) => { const t = setTimeout(() => reject(new Error('vite timeout')), 25000); vite.stdout.on('data', (d) => { if (d.toString().includes(String(PORT))) { clearTimeout(t); resolve(); } }); vite.on('exit', (c) => reject(new Error('vite exit ' + c))); });
}
function finish(code, why) {
  if (done) return; done = true;
  if (why) console.log('[labels] ' + why);
  const fails = results.filter((r) => !r.ok);
  console.log(`[labels] 合計 ${results.length} 項，FAIL ${fails.length}${fails.length ? '：' + fails.map((f) => f.name).join(',') : ''}`);
  try { if (vite) vite.kill('SIGTERM'); } catch {}
  setTimeout(() => { try { app.exit(fails.length ? 1 : code); } catch { process.exit(fails.length ? 1 : code); } }, 300);
}
process.on('uncaughtException', (e) => { console.error('[labels] uncaught', e); try { if (vite) vite.kill('SIGKILL'); } catch {} process.exit(1); });

app.setPath('userData', path.join(os.homedir(), '.cache', 'ba-probe', 'ud-lobby-labels'));
app.whenReady().then(async () => {
  try {
    await ensureVite();
    win = new BrowserWindow({ width: 1920, height: 1080, useContentSize: true, show: true, webPreferences: { contextIsolation: true, backgroundThrottling: false } });
    try { win.webContents.setAudioMuted(true); } catch {}
    win.loadURL(`${DEV_URL}/#lobby=Hanako_home&autostart=1&skipUpdate=1`);
    await sleep(800);
    const fakeTop = {
      days: 30, at: Date.now(), byLobby: {
        CH0070_home: { rank: 1, views: 100, seconds: 3600, installs: 5 },
        Yuuka_home: { rank: 2, views: 90, seconds: 3000, installs: 4 },
        Shiroko_home: { rank: 3, views: 80, seconds: 2000, installs: 3 },
        CH0263_home: { rank: 4, views: 70, seconds: 1800, installs: 3 },
        CH0252_home: { rank: 5, views: 60, seconds: 1500, installs: 2 },
        Hanako_home: { rank: 6, views: 50, seconds: 1200, installs: 2 },
        CH0326_home: { rank: 7, views: 40, seconds: 900, installs: 1 },
        CH0167_home: { rank: 8, views: 30, seconds: 600, installs: 1 },
      },
    };
    await win.webContents.executeJavaScript(`try { localStorage.setItem('ba_stats_top_30', ${JSON.stringify(JSON.stringify(fakeTop))}); } catch(e) {}`);
    win.webContents.reload();
    const js = (c) => win.webContents.executeJavaScript(c);
    let ready = false;
    for (let i = 0; i < 60; i++) { await sleep(1000); ready = await js(`!!window.__baClickFxTouch && !!document.getElementById('btnCtlExport')`).catch(() => false); if (ready) break; }
    if (!ready) return finish(3, '頁面未就緒');
    for (let i = 0; i < 60; i++) {
      const inLobby = await js(`(() => { const ls = document.getElementById('loadingScreen'); const lsVis = ls && getComputedStyle(ls).display !== 'none' && parseFloat(getComputedStyle(ls).opacity) > 0.05 && !ls.classList.contains('hidden'); const fade = document.getElementById('fade'); return !lsVis && !(fade && fade.classList.contains('on')); })()`).catch(() => false);
      if (inLobby) break;
      if (i === 12 || i === 25) { await js(`document.getElementById('btnSkip')?.click()`).catch(() => {}); await sleep(300); await js(`document.getElementById('skipYes')?.click()`).catch(() => {}); }
      await sleep(1000);
    }
    await sleep(1500);
    const dbg = win.webContents.debugger; dbg.attach('1.3');
    const click = async (x, y) => {
      await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1 });
      await sleep(10);
      await dbg.sendCommand('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0 });
    };
    const centerOf = async (sel) => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)]; })()`);
    const waitFor = async (cond, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await js(cond).catch(() => false)) return true; await sleep(150); } return false; };

    // 1. 角色名（Hanako_home → 浦和花子，不是 Hanako_home）
    const charName = await js(`document.getElementById('charName')?.textContent`);
    check('#charName 顯示學生名（浦和花子）', charName === '浦和花子', { charName });

    // 2. 側欄：無 key、有頭貼、撞名用官方短名／原版
    const stuXY = await centerOf('#btnStudents');
    await click(stuXY[0], stuXY[1]);
    await waitFor(`document.getElementById('sidePanel')?.classList.contains('open')`, 4000);
    await sleep(500);
    const side = await js(`(() => {
      const cards = [...document.querySelectorAll('#sidePanel .sp-card')];
      const raw = cards.filter(c => /(?:^|[^a-z])CH\\d{4}|_home\\b|_multi\\b|_gl\\b/i.test(c.textContent + ' ' + (c.title || '')));
      const withImg = cards.filter(c => c.querySelector('.sp-face img')).length;
      const tagOf = (k) => { const c = cards.find(x => x.dataset.key === k); return c ? { txt: c.textContent, tags: [...c.querySelectorAll('.sp-tag')].map(t => t.textContent) } : null; };
      return { n: cards.length, rawCount: raw.length, rawSample: raw.slice(0, 5).map(c => c.dataset.key + ':' + c.textContent.slice(0, 40)), withImg,
        ch0263: tagOf('CH0263_home'), shiroko: tagOf('Shiroko_home'), ch0326: tagOf('CH0326_home'), ch0167: tagOf('CH0167_home'),
        hoshino: tagOf('Hoshino_home'), hoshinoMulti: tagOf('LobbyHoshino_multi') };
    })()`);
    check('側欄卡片文字/title 不含 CH####／*_home／*_multi', side.n > 200 && side.rawCount === 0, { n: side.n, rawCount: side.rawCount, rawSample: side.rawSample });
    check('側欄卡片顯示頭貼（>=200 張 img）', side.withImg >= 200, { withImg: side.withImg });
    check('撞名區隔：白子＊TERROR／原版／多人；澪紗(魔法少女)／澪紗',
      !!side.ch0263 && side.ch0263.tags.includes('白子＊TERROR') && !!side.shiroko && side.shiroko.tags.includes('原版')
      && !!side.ch0326 && side.ch0326.tags.some(t => t.includes('魔法少女')) && !!side.ch0167 && side.ch0167.tags.includes('澪紗')
      && !!side.hoshinoMulti && side.hoshinoMulti.tags.includes('多人') && !!side.hoshino && side.hoshino.tags.length === 0,
      { ch0263: side.ch0263 && side.ch0263.tags, shiroko: side.shiroko && side.shiroko.tags, ch0326: side.ch0326 && side.ch0326.tags, ch0167: side.ch0167 && side.ch0167.tags, hoshino: side.hoshino && side.hoshino.tags, hoshinoMulti: side.hoshinoMulti && side.hoshinoMulti.tags });
    fs.writeFileSync(path.join(OUT_DIR, 'sidebar.png'), (await win.webContents.capturePage()).toPNG());

    // 3. 懸停游標：按鈕／卡片 computed cursor 吃 BA 游標（url(...)），不是 pointer
    const cursors = await js(`(() => { const pick = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).cursor : null; };
      return { btnStudents: pick('#btnStudents'), card: pick('#sidePanel .sp-card'), exportBtn: pick('#btnCtlExport'), bigbtn: pick('#expStart') }; })()`);
    const allUrl = Object.values(cursors).every((c) => typeof c === 'string' && c.includes('url('));
    check('懸停 cursor 維持 BA 游標（computed cursor 含 url(--cur-img)）', allUrl, cursors);
    await js(`document.getElementById('btnStudents')?.click()`);   // 關側欄
    await sleep(400);

    // 4. 人氣排行：頭貼 + 無 key + 撞名 tag
    const rankXY = await centerOf('#btnCtlRank');
    await click(rankXY[0], rankXY[1]);
    const rankOpen = await waitFor(`document.getElementById('rankPanel')?.classList.contains('open') && document.querySelectorAll('#setRankList .spaceRow').length >= 8`, 6000);
    await sleep(400);
    const rank = await js(`(() => {
      const rows = [...document.querySelectorAll('#setRankList .spaceRow')];
      return rows.map(r => {
        const nm = r.querySelector('.spaceName');
        const tag = nm?.querySelector('.rank-tag')?.textContent || '';
        const name = nm ? [...nm.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim() : '';
        return {
          name, tag,
          img: r.querySelector('.rank-face img')?.getAttribute('src') || null,
          ph: !!r.querySelector('.rank-face-ph'),
          raw: r.textContent,
        };
      });
    })()`);
    const rankRaw = rank.filter((r) => /(?:^|[^a-z])CH\d{4}|_home\b/i.test(r.raw));
    const faces = rank.filter((r) => (r.img && r.img.includes('assets/students/')) || r.ph).length;
    const byName = (n) => rank.find((r) => r.name.includes(n));
    check('排行每列都有頭貼（img 或 placeholder）', rankOpen && rank.length >= 8 && faces === rank.length && rank.filter((r) => r.img).length >= 6, { rankOpen, n: rank.length, faces, imgs: rank.filter((r) => r.img).length });
    check('排行名稱不含 CH####／*_home', rank.length >= 8 && rankRaw.length === 0, { rawCount: rankRaw.length, sample: rank.slice(0, 3) });
    check('排行名稱正確：CH0070→百合園聖亞、Yuuka→早瀬優香、CH0252→紀念大廳 252；撞名 tag 白子＊TERROR／原版',
      !!byName('百合園聖亞') && !!byName('早瀬優香') && !!byName('紀念大廳 252')
      && !!(byName('白子＊TERROR') || rank.find((r) => r.tag === '白子＊TERROR')) && !!rank.find((r) => r.name === '砂狼白子' && r.tag === '原版'),
      { names: rank.map((r) => r.name + (r.tag ? '[' + r.tag + ']' : '')) });
    fs.writeFileSync(path.join(OUT_DIR, 'rank.png'), (await win.webContents.capturePage()).toPNG());
    await js(`document.getElementById('rankClose')?.click()`);
    await sleep(400);

    // 5. 角色介紹面板：名稱＋頭貼
    const infoXY = await centerOf('#btnInfo');
    await click(infoXY[0], infoXY[1]);
    const infoOpen = await waitFor(`document.getElementById('infoPanel')?.classList.contains('open')`, 4000);
    await sleep(400);
    const info = await js(`({ name: document.getElementById('infoName')?.textContent, icon: document.getElementById('infoIcon')?.getAttribute('src'), iconVisible: document.getElementById('infoIcon')?.style.display !== 'none' })`);
    check('角色介紹顯示學生名＋頭貼（浦和花子）', infoOpen && info.name === '浦和花子' && !!info.icon && info.icon.includes('assets/students/') && info.iconVisible, info);

    // 6. 靜態守衛：index.html 無 cursor: pointer；app.js 排行不再輸出 raw key
    const htmlSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const appSrc = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
    check('index.html 無 cursor: pointer（全部吃 --cur-img）', !/cursor:\s*pointer/.test(htmlSrc) && htmlSrc.includes('cursor: var(--cur-img) var(--cur-hx) var(--cur-hy), pointer'));
    check('app.js 不再顯示 raw key（排行/空間/側欄撞名）', !appSrc.includes('escapeHtml(r.lobby)') && !appSrc.includes("tags.push(c.key.replace(/(?:_home)?(?:_gl)?$/i, ''))") && appSrc.includes('lobbyFileBase(currentLobby)'));

    try { dbg.detach(); } catch {}
    finish(0);
  } catch (e) {
    console.error('[labels] STAGE ERROR', e && e.stack || e);
    finish(9);
  }
});
