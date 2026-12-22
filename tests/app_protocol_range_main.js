// app_protocol_range_main.js — app:// 媒體 Range 支援的回歸探針（Electron 主行程；不開可見視窗）
// 執行：xvfb-run -a ./node_modules/.bin/electron tests/app_protocol_range_main.js
// 迴歸重點（2026-12-20，發 Release 前本機實打包抓到）：app:// handler 原本把 net.fetch(file://) 的串流
// 直接回給頁面。那個串流沒有 Content-Length、不支援 Range，Chromium 媒體管線只要檔案大過第一個 chunk
// 就判成 Format error（MEDIA_ERR_SRC_NOT_SUPPORTED）→ 打包版的 BGM／語音台詞／PV 音軌全部播不出來，
// 5KB 的小音效卻正常；dev 走 http 所以一直聽得到。
//
// A. 從 main.js 切出「真正的」parseByteRange／readSlice／rangeFileResponse，驗 RFC 7233 語意：
//    206／416、Content-Range、Content-Length、Accept-Ranges、bytes=-n 後綴、end 超過檔尾要夾、
//    不合法的 Range 回 null（當成沒有 Range）、主體位元組正確、CORS 標頭保留。
// B. 靜態規則：handler 只對「帶 Range 的請求」走切片，其餘必須沿用 net.fetch 串流
//    （Buffer 主體每請求留一個 memfd；給全部請求用會一直累積——2026-12-20 中斷風暴實測）。
// C. 突變測試：拿掉 416／Content-Range／Accept-Ranges／檔尾夾限／後綴起點 → 探針必須紅；突變沒命中也要紅。
// D. 真實媒體對照（本機有 assets/bgm/*.ogg 才跑）：同一個 Ogg，舊寫法播不出來、新寫法播得出來，
//    時長與 decodeAudioData 的參考值一致；非 Range 的 fetch 不留 fd（Linux 讀 /proc/self/fd）。

const { app, BrowserWindow, protocol, net } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

app.commandLine.appendSwitch('mute-audio');
const OUT = path.join(__dirname, '.out');
fs.mkdirSync(OUT, { recursive: true });
app.setPath('userData', path.join(OUT, 'ud-app-proto-range'));
protocol.registerSchemesAsPrivileged(['rt', 'ox', 'cl'].map((scheme) => ({ scheme, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } })));

let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log(`  OK ${m}`); };
const bad = (m) => { fail++; console.log(`  FAIL ${m}`); };
const expect = (cond, good, msg) => (cond ? ok(good) : bad(msg));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 從 main.js 切出三個函式（大括號配對）----
const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
function extract(name) {
  const i = src.indexOf(`function ${name}(`);
  if (i < 0) throw new Error(`main.js 找不到 function ${name}(`);
  const j = src.indexOf('{', i);
  let depth = 0, k = j;
  for (; k < src.length; k++) {
    if (src[k] === '{') depth++;
    else if (src[k] === '}') { depth--; if (!depth) break; }
  }
  return src.slice(i, k + 1);
}
const FNS = ['parseByteRange', 'readSlice', 'rangeFileResponse'].map(extract);
const compile = (fns) => new Function('fs', `${fns.join('\n')}\nreturn { parseByteRange, readSlice, rangeFileResponse };`)(fs);

app.whenReady().then(async () => {
  try {
    const api = compile(FNS);
    // ================= A. Range 語意 =================
    console.log('[A] parseByteRange／readSlice／rangeFileResponse（從 main.js 切出）');
    const SIZE = 10000;
    const target = path.join(OUT, 'range_probe.bin');
    const data = Buffer.alloc(SIZE); for (let i = 0; i < SIZE; i++) data[i] = i % 251;
    fs.writeFileSync(target, data);
    const base = { 'Content-Type': 'application/octet-stream', 'Access-Control-Allow-Origin': 'null', 'Vary': 'Origin' };
    for (const r of [null, undefined, '', 'bytes=-', 'bytes=abc', 'bytes=0-99, x=1', 'items=0-9']) {
      expect(api.parseByteRange(r, SIZE) === null, `Range=${JSON.stringify(r)} → null（當成沒有 Range，走舊的串流路徑）`, `Range=${JSON.stringify(r)} → ${JSON.stringify(api.parseByteRange(r, SIZE))}（應為 null）`);
    }
    const cases = [
      // [range 標頭, 期望 status, 期望 content-range, 期望主體長度, 期望主體首 byte]
      ['bytes=0-', 206, `bytes 0-${SIZE - 1}/${SIZE}`, SIZE, 0],
      ['bytes=100-199', 206, 'bytes 100-199/10000', 100, 100],
      ['bytes=9900-', 206, 'bytes 9900-9999/10000', 100, 9900 % 251],
      ['bytes=9999-', 206, 'bytes 9999-9999/10000', 1, 9999 % 251],
      ['bytes=100-999999', 206, 'bytes 100-9999/10000', 9900, 100],   // end 超過檔尾 → 夾到檔尾
      ['bytes=-50', 206, 'bytes 9950-9999/10000', 50, 9950 % 251],    // 後綴：最後 50 bytes
      ['bytes=-999999', 206, 'bytes 0-9999/10000', SIZE, 0],          // 後綴超過檔長 → 整檔
      ['bytes=0-0', 206, 'bytes 0-0/10000', 1, 0],
      ['bytes=5-10 ', 206, 'bytes 5-10/10000', 6, 5],                 // 尾端空白容許（HTTP 允許尾端 OWS）
      [' bytes=7-9', 206, 'bytes 7-9/10000', 3, 7],
      ['bytes=10000-', 416, 'bytes */10000', 0, -1],                 // 起點＝檔長 → 416
      ['bytes=999999-', 416, 'bytes */10000', 0, -1],
      ['bytes=500-100', 416, 'bytes */10000', 0, -1],                // start > end
    ];
    for (const [range, st, cr, len, first] of cases) {
      const rg = api.parseByteRange(range, SIZE);
      const r = api.rangeFileResponse(target, rg, base);
      const buf = Buffer.from(await r.arrayBuffer());
      const good = r.status === st && r.headers.get('content-range') === cr && buf.length === len && (first < 0 || buf[0] === first)
        && r.headers.get('accept-ranges') === 'bytes' && r.headers.get('content-length') === String(len)
        && r.headers.get('content-type') === 'application/octet-stream' && r.headers.get('access-control-allow-origin') === 'null';
      expect(good, `Range=${JSON.stringify(range)} → ${st} ${cr} 主體 ${buf.length}B`, `Range=${JSON.stringify(range)} → 得到 status ${r.status}／content-range ${r.headers.get('content-range')}／主體 ${buf.length}B／accept-ranges ${r.headers.get('accept-ranges')}／CL ${r.headers.get('content-length')}`);
    }
    { // 傳入的 Headers 物件也要吃得下（handler 傳的是 new Headers(resp.headers)）
      const r = api.rangeFileResponse(target, api.parseByteRange('bytes=5-9', SIZE), new Headers(base));
      const buf = Buffer.from(await r.arrayBuffer());
      expect(r.status === 206 && buf.length === 5 && buf[0] === 5, 'base headers 是 Headers 物件 → 206、5 bytes', `Headers 物件輸入：status ${r.status}／${buf.length}B`);
    }
    { // 空檔：任何 Range 都 416
      const empty = path.join(OUT, 'range_probe_empty.bin'); fs.writeFileSync(empty, Buffer.alloc(0));
      const rg = api.parseByteRange('bytes=0-', 0);
      expect(rg && rg.unsat === true && api.rangeFileResponse(empty, rg, base).status === 416, '空檔＋Range → 416', `空檔＋Range：parse=${JSON.stringify(rg)}`);
    }
    { // readSlice：切片內容逐 byte 正確（中段 3000–3999）
      const s = api.readSlice(target, 3000, 1000);
      let good = s.length === 1000;
      for (let i = 0; good && i < 1000; i++) if (s[i] !== (3000 + i) % 251) good = false;
      expect(good, 'readSlice 中段 1000 bytes 逐 byte 正確', 'readSlice 內容錯');
    }

    // ================= B. 靜態規則：只有 Range 請求走切片 =================
    console.log('[B] handler 決策（main.js 原文）');
    {
      const h0 = src.indexOf("protocol.handle('app'");
      const handler = src.slice(h0, src.indexOf('\n    });\n  }\n', h0));
      expect(handler.includes("parseByteRange(request.headers.get('range'), fs.statSync(target).size)"), 'handler 用請求的 Range 標頭決定要不要切片', 'handler 沒有呼叫 parseByteRange(request.headers.get(\'range\'), …)');
      expect(handler.includes('return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers });'), '其餘請求沿用 net.fetch 串流（new Response(resp.body, …)）', '找不到沿用串流的 return——非 Range 請求的主體路徑被改掉了');
      const iSlice = handler.indexOf('return rangeFileResponse(target, range, headers);');
      const iPass = handler.indexOf('return new Response(resp.body');
      expect(iSlice > 0 && iPass > iSlice, '切片的 return 在 if (range) 內、串流的 return 在其後', '兩個 return 的順序不對（切片可能攔到非 Range 請求）');
      expect(!/createReadStream\(/.test(handler), 'handler 本體不含 createReadStream（串流主體的生命週期交回 net.fetch）', 'handler 又自己建了串流');
    }

    // ================= C. 突變測試 =================
    console.log('[C] 突變測試（每一種都必須讓探針變紅）');
    const [P, R, RR] = FNS;
    const muts = [
      ['拿掉 416 分支', RR, 'if (range.unsat) {', 'if (false) {', (a) => a.rangeFileResponse(target, a.parseByteRange('bytes=10000-', SIZE), base).status === 416],
      ['206 不帶 Content-Range', RR, 'h.set(\'Content-Range\', `bytes ${range.start}-${range.end}/${size}`);', ';', (a) => !!a.rangeFileResponse(target, a.parseByteRange('bytes=100-199', SIZE), base).headers.get('content-range')],
      ['拿掉 Accept-Ranges', RR, "h.set('Accept-Ranges', 'bytes');", ';', (a) => a.rangeFileResponse(target, a.parseByteRange('bytes=100-199', SIZE), base).headers.get('accept-ranges') === 'bytes'],
      ['Content-Length 算錯（差一）', RR, 'String(range.end - range.start + 1)', 'String(range.end - range.start)', (a) => a.rangeFileResponse(target, a.parseByteRange('bytes=100-199', SIZE), base).headers.get('content-length') === '100'],
      ['end 不夾到檔尾', P, 'Math.min(Number(m[2]), size - 1)', 'Number(m[2])', async (a) => { const r = a.rangeFileResponse(target, a.parseByteRange('bytes=100-999999', SIZE), base); return r.headers.get('content-range') === 'bytes 100-9999/10000' && r.headers.get('content-length') === '9900' && (await r.arrayBuffer()).byteLength === 9900; }],
      ['後綴 bytes=-n 起點錯', P, 'Math.max(0, size - Number(m[2]))', '0', (a) => a.parseByteRange('bytes=-50', SIZE).start === 9950],
      ['空 Range 沒有回 null', P, "if (!m || (m[1] === '' && m[2] === '')) return null;", 'if (!m) return null;', (a) => a.parseByteRange('bytes=-', SIZE) === null],
      ['readSlice 不關 fd', R, '} finally { fs.closeSync(fd); }', '} finally { }', (a) => { const n0 = fdCount(); for (let i = 0; i < 30; i++) a.readSlice(target, 0, 10); return fdCount() - n0 < 5; }],
    ];
    for (const [label, fnSrc, needle, repl, stillGood] of muts) {
      const hit = fnSrc.includes(needle);
      expect(hit, `突變有命中程式碼：${label}`, `突變字樣沒命中（main.js 已改寫，請更新突變樣本）：${label}`);
      if (!hit) continue;
      const a = compile([P, R, RR].map((f) => (f === fnSrc ? f.replace(needle, repl) : f)));
      let killed;
      try { killed = !(await stillGood(a)); } catch (e) { killed = true; }   // 突變體直接炸掉也算被抓到
      expect(killed, `${label} → 探針紅`, `${label} → 探針沒抓到——不夠靈敏`);
    }

    // ================= D. 真實媒體對照 =================
    console.log('[D] 真實媒體對照（同一個 Ogg：舊寫法 vs 新寫法）');
    const media = [path.join(__dirname, '..', 'assets', 'bgm', 'Theme_09.ogg'), path.join(OUT, 'media_probe.ogg')].find((p) => fs.existsSync(p));
    if (!media) {
      console.log('  SKIP 本機沒有 assets/bgm/*.ogg（CI 的 core 包不含 bgm）——A～C 已驗 Range 語意與決策');
    } else {
      const CORS = { 'Access-Control-Allow-Origin': '*' };
      const withCors = (h) => { for (const [k, v] of Object.entries(CORS)) h.set(k, v); return h; };
      // rt＝main.js 的混合寫法；ox＝舊寫法（net.fetch 串流直接回）；cl＝只補 Content-Length（時長會算錯）
      const handlers = {
        rt: async (request) => {
          const resp = await net.fetch(pathToFileURL(media).href);
          const headers = withCors(new Headers(resp.headers));
          const range = resp.status === 200 ? api.parseByteRange(request.headers.get('range'), fs.statSync(media).size) : null;
          if (range) {
            await Promise.race([resp.body?.cancel().catch(() => {}), sleep(300)]);
            return api.rangeFileResponse(media, range, headers);
          }
          return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers });
        },
        ox: async () => { const resp = await net.fetch(pathToFileURL(media).href); return new Response(resp.body, { status: resp.status, headers: withCors(new Headers(resp.headers)) }); },
        cl: async () => { const resp = await net.fetch(pathToFileURL(media).href); const h = withCors(new Headers(resp.headers)); h.set('Content-Length', String(fs.statSync(media).size)); return new Response(resp.body, { status: resp.status, headers: h }); },
      };
      for (const [s, h] of Object.entries(handlers)) protocol.handle(s, h);
      const win = new BrowserWindow({ show: false, webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false } });
      try { win.webContents.setAudioMuted(true); } catch {}
      await win.loadURL('about:blank');
      const run = (code) => win.webContents.executeJavaScript(code, true);
      const res = await run(`(async () => {
        const tryPlay = async (url) => {
          const a = new Audio(); a.loop = true; a.preload = 'auto'; a.src = url;
          const st = { url: url.slice(0, 30) };
          a.addEventListener('error', () => { st.errCode = a.error?.code; st.errMsg = a.error?.message; }, { once: true });
          try { await a.play(); st.playOk = true; } catch (e) { st.playErr = String(e).slice(0, 80); }
          const t0 = performance.now();
          while (performance.now() - t0 < 8000 && a.readyState < 3 && !st.errCode) await new Promise((r) => setTimeout(r, 100));
          await new Promise((r) => setTimeout(r, 1200));
          Object.assign(st, { readyState: a.readyState, duration: Number.isFinite(a.duration) ? +a.duration.toFixed(2) : String(a.duration), t: +a.currentTime.toFixed(2) });
          try { a.pause(); a.removeAttribute('src'); a.load(); } catch {}
          return st;
        };
        const out = {};
        out.new = await tryPlay('rt://assets/bgm/x.ogg');
        out.old = await tryPlay('ox://assets/bgm/x.ogg');
        const ctx = new OfflineAudioContext(1, 1, 44100);      // 參考時長：decodeAudioData（繞過媒體管線）
        out.refDuration = +(await ctx.decodeAudioData(await (await fetch('rt://assets/bgm/x.ogg')).arrayBuffer())).duration.toFixed(2);
        const r = await fetch('rt://assets/bgm/x.ogg', { headers: { Range: 'bytes=100-199' } }); const b = await r.arrayBuffer();
        out.range = { status: r.status, bytes: b.byteLength, cr: r.headers.get('content-range'), ar: r.headers.get('accept-ranges') };
        const r2 = await fetch('rt://assets/bgm/x.ogg'); const b2 = await r2.arrayBuffer();
        out.full = { status: r2.status, bytes: b2.byteLength };
        return out;
      })()`);
      console.log('   ' + JSON.stringify(res));
      expect(res.refDuration > 60, `參考時長 decodeAudioData＝${res.refDuration}s`, `參考時長異常：${res.refDuration}`);
      expect(res.new.readyState >= 3 && !res.new.errCode && Math.abs(res.new.duration - res.refDuration) < 0.5, `新寫法（Range 切片）：readyState ${res.new.readyState}、時長 ${res.new.duration}s（與參考一致）`, `新寫法播不出來或時長錯：${JSON.stringify(res.new)}`);
      expect(res.range.status === 206 && res.range.bytes === 100 && res.range.ar === 'bytes' && /^bytes 100-199\/\d+$/.test(res.range.cr || ''), `Range 端到端：${res.range.status}／${res.range.bytes}B／${res.range.cr}`, `Range 端到端錯：${JSON.stringify(res.range)}`);
      expect(res.full.status === 200 && res.full.bytes === fs.statSync(media).size, `不帶 Range 的 fetch：200／${res.full.bytes}B（沿用串流）`, `不帶 Range 的 fetch 錯：${JSON.stringify(res.full)}`);
      console.log(`   INFO 對照組：舊寫法 → ${JSON.stringify(res.old)}（今天實測 errCode 4＝原本的缺陷）`);
      // 非 Range 請求不得走 Buffer：40 次整檔 fetch 後主行程 fd 不得明顯成長（Linux 才量得到）
      if (fs.existsSync('/proc/self/fd')) {
        await sleep(800);
        const n0 = fdCount();
        await run(`(async () => { for (let i = 0; i < 40; i++) await (await fetch('rt://assets/bgm/x.ogg')).arrayBuffer(); return 1; })()`);
        await sleep(1200);
        const growth = fdCount() - n0;
        expect(growth < 15, `非 Range 的 40 次整檔 fetch → 主行程 fd 只成長 ${growth}（走串流，不留 memfd）`, `非 Range 請求疑似走了 Buffer：40 次 fetch 讓 fd 成長 ${growth}`);
        const n1 = fdCount();
        await run(`(async () => { for (let i = 0; i < 20; i++) await fetch('rt://assets/bgm/x.ogg', { headers: { Range: 'bytes=0-1023' } }); return 1; })()`);
        await sleep(1200);
        console.log(`   INFO 20 次媒體 Range 請求 → fd 成長 ${fdCount() - n1}（Buffer 主體的 memfd，媒體請求量少，可接受）`);
      }
      win.destroy();
    }
  } catch (e) {
    bad(`未預期例外：${String(e?.stack || e).slice(0, 400)}`);
  }
  console.log(`app_protocol_range_test: ${pass} pass / ${fail} fail`);
  app.exit(fail ? 1 : 0);
});

function fdCount() { try { return fs.readdirSync('/proc/self/fd').length; } catch { return 0; } }
