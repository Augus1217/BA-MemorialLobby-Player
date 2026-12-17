#!/usr/bin/env node
// WO33 §A12（NOTE-002 §2）：extraMesh/水/粒子在匯出 resize 的行為。
// 序列＝匯出同款：resizeTo=null → renderer.resize(w,h) →（ticker 自癒 fit 或手動 fit）
// 驗證：①waterRef 恆 setup (0,−962) ②allLayer finite ③spineBox 追上新視口（fit 生效）
// ④renderer 無 lost-context ⑤兩檔尺寸各截一幀（視覺證據給使用者）⑥還原後再驗。
// 用法：xvfb-run -a npx electron tests/wo33_a12_resize.cjs <out.json>
const { app, BrowserWindow } = require('electron');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = process.argv[2] || path.join(os.homedir(), '.cache/ba-probe/wo33/a12_resize.json');
const SHOT = process.argv[3] || path.join(os.homedir(), '.cache/ba-probe/wo33');
const URL_ROOT = 'http://127.0.0.1:5173/index.html#lobby=';   // 套用時加 &LAYOUT=1（__layout 僅在 BA_DEBUG.layout 下定義）

app.setPath('userData', path.join(os.homedir(), '.cache/ba-probe', 'ud-a12'));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1600, height: 900, show: false, useContentSize: true,
    webPreferences: { offscreen: true, nodeIntegration: false, contextIsolation: true } });
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('console-message', (_e, _l, m) => { const t = String(m);
    if (t.includes('error') || t.includes('Error') || t.includes('Syntax')) console.log('[page]', t.slice(0, 220)); });
  const read = async () => JSON.parse(await w.webContents.executeJavaScript(
    `JSON.stringify((() => { try { const L = window.__layout();
      const fin = (v) => v == null || (typeof v === 'number' ? isFinite(v) : Object.values(v).every(x => x == null || typeof x !== 'number' || isFinite(x)));
      return { lobby: L.lobby, waterRef: L.waterRef, waterMode: L.waterMode, allLayer: L.allLayer,
               spineBox: L.spineBox, w: L.vw, h: L.vh, finite: fin(L.waterRef) && fin(L.allLayer) && fin(L.spineBox), err: null };
    } catch (e) { return { err: e.message }; } })())`, true));
  const resizeExportStyle = async (tw, th) => JSON.parse(await w.webContents.executeJavaScript(
    `(async () => { const R = window.__baApp.renderer;
      const rec = { resizeToKind: (R.resizeTo === window ? 'window' : String(R.resizeTo)), w: R.width, h: R.height };
      try { R.resizeTo = null; R.resize(${tw}, ${th}); } catch (e) { return { ok: false, e: e.message, w: R.width, h: R.height }; }
      await new Promise(r => setTimeout(r, 400));   // ticker 自癒 fit（80ms debounce＋一 tick）
      return { ok: true, w: R.width, h: R.height, rec };
    })().then(v => JSON.stringify(v))`, true));
  const restore = async (rec) => JSON.parse(await w.webContents.executeJavaScript(
    `(async () => { const R = window.__baApp.renderer;
      try { R.resizeTo = window; R.resize(${rec.w}, ${rec.h}); } catch (e) { return { ok: false, e: e.message, w: R.width, h: R.height }; }
      await new Promise(r => setTimeout(r, 400));
      return { ok: true, w: R.width, h: R.height };
    })().then(v => JSON.stringify(v))`, true));
  const shot = async (tag) => { try { const img = await w.webContents.capturePage();
      fs.writeFileSync(path.join(SHOT, `a12_${tag}.png`), img.toPNG()); return true; } catch { return false; } };

  const checks = []; const check = (n, ok, d) => { checks.push({ n, ok, d }); console.log(`${ok ? 'PASS' : 'FAIL'}: ${n}  ${d}`); };
  const refOK = (s) => s.waterRef && Math.abs(s.waterRef.x) < 0.5 && Math.abs(s.waterRef.y + 962) < 2
    && Math.abs(s.allLayer?.y + 962) < 40;

  await w.loadURL(URL_ROOT + 'Hanako_home&fx=1&autostart=1&LAYOUT=1');
  const t0 = Date.now();
  let base;
  while (Date.now() - t0 < 45000) { base = await read(); if (base.lobby === 'Hanako_home' && base.intro === false) break; await sleep(800); }
  check('T0 基線（intro 收斂）', base?.lobby === 'Hanako_home' && refOK(base),
    `waterRef=${JSON.stringify(base?.waterRef)}`);
  await shot('base');

  for (const [tw, th] of [[2560, 1440], [1280, 720]]) {
    const r = await resizeExportStyle(tw, th);
    await sleep(800);
    const s = await read();
    check(`R${tw}x${th} resize 生效`, r.ok && s.w === tw && s.h === th, `renderer=${s.w}x${s.h} r=${JSON.stringify(r)}`);
    check(`R${tw}x${th} waterRef 恆 setup`, refOK(s), `waterRef=${JSON.stringify(s.waterRef)} mode=${s.waterMode}`);
    check(`R${tw}x${th} 全值 finite`, s.finite === true, `allLayer=${JSON.stringify(s.allLayer)}`);
    const sb = s.spineBox || {};
    const inView = sb.w == null || (sb.x < s.w && sb.x + sb.w > 0 && sb.y < s.h && sb.y + sb.h > 0);
    check(`R${tw}x${th} spineBox 追上新視口（fit 生效）`, inView, `spineBox=${JSON.stringify(sb)}`);
    await shot(`${tw}x${th}`);
  }
  const rs = await restore({ w: 1600, h: 900 });
  await sleep(600);
  const fin = await read();
  check('T1 還原 1600x900＋ref 恆 setup', rs.ok && refOK(fin), `renderer=${fin.w}x${fin.h} r=${JSON.stringify(rs)} waterRef=${JSON.stringify(fin.waterRef)}`);
  check('T2 全程無 renderer err', !fin.err, `err=${fin.err ?? 'null'}`);

  const nfail = checks.filter(c => !c.ok).length;
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ verdict: nfail ? 'FAIL' : 'OK', checks }, null, 1));
  console.log(`A12 resize: ${nfail ? 'FAIL' : 'OK'}（${checks.length} checks, fail=${nfail}）`);
  app.exit(nfail ? 2 : 0);
}).catch((e) => { console.error('FATAL', e); app.exit(1); });
