// ba-web.js — GitHub Pages 版的 window.ba shim
// 資產狀態全部寫在 Cache Storage 的 __meta 內（不再依賴 localStorage）。
// ensureAssets(neededPacks, onProgress) 是唯一的啟動 gate：併發下載、去重、
// 完成後只寫一次 __meta。SW 只看 active cache（O(1) 查找）。
//
// 快取空間模型：單一共用空間（不像舊版「每版一空間」）。既有安裝收編最新的
// ba-assets-v* 空間（Cache API 無法更名，名稱只是識別字；不搬、不複製），
// 全新安裝用固定名 SHARED_CACHE_NAME（刻意不以 CACHE_PREFIX 開頭，舊版
// ba-web.js/SW 的同前綴清理邏輯碰不到它）。改版不再開新空間：sha 相同的包
// 直接沿用（零複製），sha 變更的包原地覆寫（下載→解壓→put→清舊檔→最後寫帳）。
import { gunzipSync } from 'fflate';
import { selectPacks, mergeManifests, companionTag, bgmForLobbyDir } from './asset-core.js';
import { gunzipStreamToBlob, iterateTar, stallGuard } from './tar-stream.js';

const WORKER_BASE = 'https://ba-assets.imlindora.workers.dev';
const LATEST_VERSION_URL = `${WORKER_BASE}/latest/assets_version.json`;
const CACHE_PREFIX = 'ba-assets-v';
// 全新安裝的共用空間固定名：不得以 CACHE_PREFIX 開頭——仍在跑舊版
// ba-web.js / 舊 SW 的分頁會把「同前綴、非自己作用中」的空間整個 caches.delete，
// 共用空間若同名前綴會被誤刪。
const SHARED_CACHE_NAME = 'ba-assets-shared';

let _cache = null;
let _versionMeta = null;
let _cacheReady = null;               // 共用空間解析（收編或固定名）的單次 flight
const _inflight = new Map();          // "version:name" → Promise (去重)
// 序列化 __meta 的 read-modify-write：背景 ensureAssets(['intro']) 與 ensureLobby 可能重疊，
// 無鎖覆寫會抹掉另一邊剛寫入的 sha 與 __files。
let _metaLock = Promise.resolve();
function withMetaLock(fn) {
  const p = _metaLock.then(fn, fn);
  _metaLock = p.catch(() => {});
  return p;
}
// 下載取消狀態（設定頁暫停鈕用；開機/串流下載不走此旗）
const _dlCtl = { cancelled: false, current: null };

// ---- cache helpers (no localStorage) ----
async function activeCache() {
  return _cache;
}

// 解析「目前空間」＝單一共用空間：
//   ① 既有安裝：收編同前綴（ba-assets-v*）中最新的空間——不搬、不複製、不更名
//     （Cache API 無法更名），直接沿用其名稱與內容；其餘舊空間留給既有清理。
//     為避免選中「其他分頁剛開、還沒寫入任何資料的空空間」（其 __meta 尚不存在），
//     候選必須有可讀的 __meta 帳本才算數；且優先收編「帳本裡至少有一個包」的最新者——
//     舊模型的遷移在無清單可搬時會寫出「有帳但零包」的空帳，收編它等於叫使用者全量重下。
//   ② 全新安裝：固定名 SHARED_CACHE_NAME（不以舊前綴開頭，見上方註解）。
// 收編判定與 SW 的 fallback 用同一規則（見 sw.js activeName），兩邊各自實作但語義一致。
// 帳本裡的包數：-1＝沒帳本（或讀不出來）；0＝有帳但零包；n＝包數（頂層非 __ 開頭的 key）。
async function ledgerPackCount(name) {
  try {
    const m = await (await caches.open(name)).match('__meta');
    if (!m) return -1;
    const meta = await m.json();
    let n = 0;
    for (const k of Object.keys(meta || {})) if (!k.startsWith('__')) n++;
    return n;
  } catch { return -1; }
}
async function resolveSharedCacheName() {
  try {
    const names = await caches.keys();
    const ledgered = [], withPacks = [];
    for (const n of names) {
      if (!n.startsWith(CACHE_PREFIX)) continue;
      const cnt = await ledgerPackCount(n);
      if (cnt < 0) continue;
      ledgered.push(n);
      if (cnt > 0) withPacks.push(n);
    }
    const pick = withPacks.length ? withPacks : ledgered;   // compareCacheVer 語義與舊 SW 一致
    if (pick.length) return pick.sort(compareCacheVer)[pick.length - 1];
    if (names.includes(SHARED_CACHE_NAME)) return SHARED_CACHE_NAME;
  } catch {}
  return SHARED_CACHE_NAME;
}

async function openCache() {
  if (_cache) return _cache;
  if (!_cacheReady) {
    _cacheReady = (async () => {
      const name = await resolveSharedCacheName();
      const c = await caches.open(name);
      _cache = c;
      return c;
    })().finally(() => { _cacheReady = null; });
  }
  return _cacheReady;
}

// 通知 SW「資料就緒」指向共用空間（同時兼容舊版 'ba-cache' 類型；名稱必帶完整
// 字串，讓升級窗口內的舊 SW 也能收到固定名或收編名）。
// 舊註解「必須在安裝完成後才呼叫」是每版一空間模型的產物（提前通知會指到空
// 快取造成 404 風暴）；單一共用空間下空間內容不會因安裝而被清空，提前通知
// 無害——收編的空間本來就有舊資料、全新空間安裝中 SW miss 也會回退網路。
// 保留一處「安裝成功後」的通知當資料就緒訊號（見 ensureAssets）。
async function notifySwActive() {
  try {
    const c = await openCache();
    navigator.serviceWorker?.controller?.postMessage({
      type: 'ba-active-cache',
      cache: c.name,
    });
  } catch {}
}

// 版本化空間名比較（ba-assets-v<版本>）；非同前綴名一律排最前（不會被選中，
// 除非同前綴一個都沒有）。收編與 SW fallback 共用此語義。
function compareCacheVer(a, b) {
  const va = a.startsWith(CACHE_PREFIX) ? a.slice(CACHE_PREFIX.length) : '';
  const vb = b.startsWith(CACHE_PREFIX) ? b.slice(CACHE_PREFIX.length) : '';
  const pa = va.split('.').map((x) => parseInt(x, 10) || 0);
  const pb = vb.split('.').map((x) => parseInt(x, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return a.localeCompare(b);
}

// ---- __meta：寫在 cache 內，替代 localStorage LS_INSTALLED/LS_VERSION ----
// 帳本頂層 key＝包名→sha；__files＝包名→相對路徑清單；__version＝帳本最後同步
// 的版本（純資訊）。必須用雙底線前綴：cleanOrphans/管理空間把一切非 __ 開頭的
// 頂層 key 當包名，裸 version 會被誤判成包、讓孤兒清除永遠 skipped:'no_filelist'。
async function readMeta(c) {
  if (!c) return {};
  const r = await c.match('__meta');
  if (!r) return {};
  try { return await r.json(); } catch { return {}; }
}
async function writeMeta(c, obj) {
  await c.put('__meta', new Response(JSON.stringify(obj), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'immutable' },
  }));
}

// ---- 跨版遷移：已移除 ----
// 舊模型是「每版一空間＋migrateFromPreviousCache 逐檔複製 sha 未變的包」。
// 單一共用空間下空間本身就是持久的：sha 相同的包直接沿用（帳與檔都不動，零
// 複製），sha 變更的包原地覆寫（見 ensureDownloadBatch）——複製遷移整段退役，
// 連同其 onProgress({migrated:true}) 事件與 app.js 的 dl.reuse 顯示分支。

// ---- version manifest（main＋voice-m4a companion 合併） ----
async function fetchRemoteVersion() {
  if (_versionMeta) return _versionMeta;
  const r = await fetch(LATEST_VERSION_URL, { cache: 'no-store' });
  if (!r.ok) throw new Error('assets_version.json unavailable');
  const meta = await r.json();
  if (!meta?.version) throw new Error('assets_version.json invalid');
  meta._base = `${WORKER_BASE}/v${meta.version}`;
  meta._m4aBase = `${WORKER_BASE}/${companionTag(meta.version)}`;
  // companion（1000 上限分流；404 容忍→退回純 ogg，下次重試）
  try {
    const r2 = await fetch(`${meta._m4aBase}/assets_version_m4a.json`, { cache: 'no-store' });
    if (r2.ok) {
      const m4a = await r2.json();
      if (m4a?.packages) meta.packages = mergeManifests(meta, m4a);
    }
  } catch {}
  _versionMeta = meta;
  return meta;
}

function packUrl(meta, name) {
  const base = (meta._m4aBase && typeof name === 'string' && name.startsWith('voice-m4a/'))
    ? meta._m4aBase : meta._base;
  return `${base}/assets-${name.replace(/\//g, '_')}-v${meta.version}.tar.gz`;
}

// 唯一選包入口見 ./asset-core.js（與 Electron main.js selectPacks 同語義，parity 由 CI 鎖死）

// ---- mini tar parser（ustar/PAX/GNU；strip:1） ----
// Python tarfile 預設寫 PAX 格式：長檔名會走 'x' 擴充標頭、非 ASCII 以 UTF-8
// 存 path=；舊版 parser 只認 ustar 的 100+155 位元組欄位、又逐 byte 轉 ASCII，
// 遇到 PAX 包會把檔案名解成亂碼（快取 key 錯 → 之後永遠 miss）。
function untarGz(buf, onEntry) {
  const files = gunzipSync(new Uint8Array(buf));
  const td = new TextDecoder('utf-8');
  const nulStr = (bytes) => {
    let end = 0;
    while (end < bytes.length && bytes[end]) end++;
    return td.decode(bytes.subarray(0, end));
  };
  // PAX 記錄格式："<len> <key>=<value>\n"，取 path= 那行
  const paxPath = (data) => {
    for (const line of td.decode(data).split('\n')) {
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      if (line.slice(line.indexOf(' ') + 1, eq) === 'path') return line.slice(eq + 1);
    }
    return null;
  };
  let off = 0, longName = null, paxName = null;
  while (off + 512 <= files.length) {
    const header = files.subarray(off, off + 512);
    let allZero = true;
    for (let i = 0; i < 512; i++) if (header[i]) { allZero = false; break; }
    if (allZero) break;                       // 結尾的兩個空區塊
    const sizeStr = td.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim();
    const size = sizeStr ? (parseInt(sizeStr, 8) || 0) : 0;
    const typeFlag = String.fromCharCode(header[156]);
    const dataOff = off + 512;
    const data = files.subarray(dataOff, dataOff + size);
    if (typeFlag === 'x' || typeFlag === 'g') {          // PAX 擴充標頭
      if (typeFlag === 'x') paxName = paxPath(data) || paxName;
    } else if (typeFlag === 'L') {                       // GNU 長檔名
      longName = nulStr(data);
    } else if (typeFlag === '0' || typeFlag === '\0' || typeFlag === '') {
      let name = longName || paxName;
      if (!name) {
        const base = nulStr(header.subarray(0, 100));
        const prefix = nulStr(header.subarray(345, 500));
        name = prefix ? prefix + '/' + base : base;
      }
      onEntry(name, data);
      longName = null; paxName = null;
    } else {
      longName = null; paxName = null;                   // 目錄/連結等：略過
    }
    off = dataOff + Math.ceil(size / 512) * 512;
  }
}

function guessMime(p) {
  const ext = p.split('.').pop().toLowerCase();
  return ({
    mp4: 'video/mp4', webm: 'video/webm', ogg: 'audio/ogg', m4a: 'audio/mp4',
    png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', json: 'application/json',
    js: 'application/javascript', css: 'text/css', svg: 'image/svg+xml',
    atlas: 'text/plain', skel: 'application/octet-stream', csv: 'text/csv',
    woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
  })[ext] || 'application/octet-stream';
}

function cacheKey(p) {
  const rel = p.replace(/^\.\//, '');
  return new URL(rel.startsWith('assets/') ? rel : 'assets/' + rel, location.href).toString();
}

// cache key → 相對 assets/ 的路徑（例如 bgm/Theme_36.ogg）。
// 站台可能掛在子路徑（GitHub Pages 專案站是 /BA-MemorialLobby-Player/），
// 所以不能用 pathname.replace(/^\//, '') 再比 'assets/'——那在子路徑永遠不成立，
// 會讓「檔案清單 backfill／無主檔統計／清除無主檔」全部靜默失效。
const _assetPathPrefix = new URL('assets/', location.href).pathname;
function assetRelOf(u) {
  try {
    const p = new URL(u, location.href).pathname;
    if (!p.startsWith(_assetPathPrefix)) return null;
    return p.slice(_assetPathPrefix.length);
  } catch { return null; }
}

// ---- 下載單包 → 解壓進 cache ----
// 兩條路徑：
//   ①串流（現代瀏覽器；DecompressionStream）：下載流邊算 sha256 邊 gunzip 成
//     Blob（瀏覽器自行落地存放），再逐檔從 Blob 切片寫進 Cache。記憶體用量
//     ≈ 單一檔案——舊版 gunzipSync 整包＋entries 陣列在 400MB 以上的大包
//     上峰值約 2.5~3 倍，手機分頁直接被砍掉。
//   ②legacy（無 DecompressionStream）：整包進記憶體（fflate gunzipSync）。
async function installEntries(name, source, onProgress, c) {
  const rels = [];
  const put = async (rel, body) => {
    rels.push(rel);
    // Content-Length 記下來：管理空間的 BGM 統計要顯示實際佔用，而 Cache API
    // 的 Response 不會自動帶長度（手工 new Response 沒有）。舊快取沒這個 header
    // 時退回只顯示檔數。
    const len = body && (body.size ?? body.byteLength);
    await c.put(cacheKey(rel), new Response(body, {
      headers: {
        'Content-Type': guessMime(rel), 'Cache-Control': 'immutable',
        ...(len != null ? { 'Content-Length': String(len) } : {}),
      },
    }));
  };
  if (source.blob) {
    await iterateTar(source.blob, async (path, size, body) => {
      const rel = path.replace(/^assets\//, '');
      // 惡意/壞掉的 tar 可能用絕對路徑或 ../ 逃出 assets 命名空間
      if (!rel || rel.startsWith('/') || rel.split('/').includes('..')) return;
      await put(rel, body);
    });
  } else {
    const entries = [];
    untarGz(source.buf, (path, data) => entries.push([path, data]));
    const batch = [];
    for (const [path, data] of entries) {
      const rel = path.replace(/^assets\//, '');
      if (!rel || rel.startsWith('/') || rel.split('/').includes('..')) continue;
      rels.push(rel);
      batch.push(c.put(cacheKey(rel), new Response(data.slice().buffer, {
        headers: { 'Content-Type': guessMime(rel), 'Cache-Control': 'immutable' },
      })));
      if (batch.length >= 64) { await Promise.all(batch); batch.length = 0; }
    }
    await Promise.all(batch);
  }
  onProgress?.({ status: 'done', percent: 100 });
  // 回傳包內檔案清單：呼叫端併入 __meta.__files，供管理空間按包刪除用
  return rels;
}

// ---- 原地更新的清舊檔（D3）----
// 該包新清單沒有、且不被「下載前帳本快照＋本批其他包新清單」任何一個已裝包
// 宣告的路徑才刪。併發批次（Promise.allSettled）下必須含本批其他包的新清單：
// 逐包只用下載前快照的話，批次內 A 的清舊檔會刪掉 B 剛 put 的共用新路徑
// （core↔lobby 共用是真實的）。順序契約（見 ensureDownloadBatch）：
// put 全部新檔 → purge → 最後寫帳；先清舊檔會讓下載失敗時該包報廢。
async function purgeReplacedFiles(c, key, newRels, prevFiles, batchNewFiles) {
  if (!c) return 0;
  const fresh = new Set(newRels);
  const claimed = new Set();
  // 下載前帳本快照：其他已裝包的清單
  for (const [p, rels] of Object.entries(prevFiles)) {
    if (p === key || !Array.isArray(rels)) continue;
    for (const r of rels) claimed.add(r);
  }
  // 本批其他包已 put 的新清單（批次內併發寫入的保護）
  for (const [p, rels] of Object.entries(batchNewFiles)) {
    if (p === key || !Array.isArray(rels)) continue;
    for (const r of rels) claimed.add(r);
  }
  // 該包自己在下載前的舊清單裡、新清單沒有、又沒人認領 → 刪
  const olds = prevFiles[key];
  if (!Array.isArray(olds)) return 0;
  let removed = 0;
  for (const rel of olds) {
    if (fresh.has(rel) || claimed.has(rel)) continue;
    try { if (await c.delete(cacheKey(rel))) removed++; } catch {}
  }
  return removed;
}

// 慢速/斷線處理：完全沒有位元組進來超過 WEB_STALL_MS 就當連線壞掉（重試），
// 但「慢而活」的連線不砍——使用者可能只有 2G/熱點速度，砍掉只會更糟。
const WEB_STALL_MS = 30000;
const WEB_RETRY_MAX = 3;

// 下載速率 EMA（慢速提示用；每 ~500ms 更新一次）
function makeRateMeter() {
  let lastT = 0, lastB = 0, ema = 0;
  return (received) => {
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    if (!lastT) { lastT = now; lastB = received; return 0; }
    const dt = now - lastT;
    if (dt < 500) return ema;
    const inst = (received - lastB) * 1000 / dt;
    ema = ema ? ema * 0.6 + inst * 0.4 : inst;
    lastT = now; lastB = received;
    return ema;
  };
}

// 單次嘗試（含停滯守門）；重試由 fetchAndInstallPack 負責
async function fetchAndInstallPackOnce(meta, name, onProgress, signal) {
  const url = packUrl(meta, name);
  const c = await activeCache();
  onProgress?.({ status: 'downloading', percent: 0 });
  const want = meta.packages?.[name]?.sha256;

  if (typeof DecompressionStream === 'function') {
    const ac = new AbortController();
    if (signal) {
      if (signal.aborted) ac.abort();
      else signal.addEventListener('abort', () => ac.abort(), { once: true });
    }
    const resp = await fetch(url, { cache: 'force-cache', signal: ac.signal });
    if (!resp.ok) throw new Error(`pack ${name}: HTTP ${resp.status}`);
    const total = Number(resp.headers.get('content-length')) || 0;
    const rate = makeRateMeter();
    try {
      const { blob, sha256 } = await gunzipStreamToBlob(
        stallGuard(resp.body, WEB_STALL_MS, () => { try { ac.abort(); } catch {} }),
        total,
        (received) => {
          const bps = rate(received) || undefined;
          onProgress?.({
            status: 'downloading',
            ...(total ? { percent: Math.min(99, Math.floor((received / total) * 100)) } : {}),
            received, bps,
            // worker 已透傳 Content-Length → 壓縮檔總長（ETA 用）
            ...(total ? { bytesTotal: total } : {}),
          });
        });
      if (want && sha256 !== want) {
        throw new Error(`pack ${name}: sha256 不符（下載 ${sha256.slice(0, 12)}…，預期 ${want.slice(0, 12)}…）`);
      }
      onProgress?.({ status: 'extracting', percent: 0 });
      return await installEntries(name, { blob }, onProgress, c);
    } catch (e) {
      const msg = String(e?.message || e);
      // 完整性失敗＝同一份壞檔，重試沒意義
      if (/sha256 不符/.test(msg)) throw e;
      // 連線問題（停滯/斷線/被中止）→ 直接往外拋給重試層。退回 legacy 會把
      // 已經下載的幾百 MB 丟掉從頭再來，慢網使用者最怕這個。
      if (e?.name === 'AbortError' || /stalled|network|failed to fetch|terminated|load failed/i.test(msg)) throw e;
      console.warn('[ba-web] 串流安裝失敗，退回舊路徑:', msg);
    }
  }

  // legacy：整包進記憶體
  const resp2 = await fetch(url, { cache: 'force-cache', ...(signal ? { signal } : {}) });
  if (!resp2.ok) throw new Error(`pack ${name}: HTTP ${resp2.status}`);
  const total2 = Number(resp2.headers.get('content-length')) || 0;
  const rate2 = makeRateMeter();
  let buf;
  if (resp2.body?.getReader) {
    const reader = resp2.body.getReader();
    const chunks = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      onProgress?.({
        status: 'downloading',
        ...(total2 ? { percent: Math.min(99, Math.floor((received / total2) * 100)) } : {}),
        received, bps: rate2(received) || undefined,
        ...(total2 ? { bytesTotal: total2 } : {}),
      });
    }
    buf = new Uint8Array(received);
    let off = 0;
    for (const ch of chunks) { buf.set(ch, off); off += ch.length; }
    buf = buf.buffer;
  } else {
    buf = await resp2.arrayBuffer();
  }
  // 完整性：manifest 有 sha256 就必須對上（下載損毀／被中間改寫 → 直接失敗，
  // 不讓壞檔進快取；否則之後 verify 只會說「檔案在」）。
  if (want) {
    let got = '';
    try {
      const d = await crypto.subtle.digest('SHA-256', buf);
      got = [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      console.warn('[ba-web] sha256 無法計算，跳過驗證:', e?.message || e);
    }
    if (got && got !== want) {
      throw new Error(`pack ${name}: sha256 不符（下載 ${got.slice(0, 12)}…，預期 ${want.slice(0, 12)}…）`);
    }
  }
  onProgress?.({ status: 'extracting', percent: 0 });
  return installEntries(name, { buf }, onProgress, c);
}

// 快取是否還在：sha 記帳相符不代表檔案還在——iOS/瀏覽器會主動清 Cache Storage
// （也包含使用者清資料），此時 __meta 仍寫著「已安裝」→ 開機照走、之後整片 404。
// 有 __files 清單的包就抽頭/中/尾三個檔案確認（3 次 cache.match，成本可忽略）。
async function packLooksPresent(c, key, files) {
  const list = files?.[key];
  if (!Array.isArray(list) || !list.length) return true;   // 沒有清單，無法判斷
  const probes = [list[0], list[Math.floor(list.length / 2)], list[list.length - 1]];
  for (const rel of probes) {
    try { if (await c.match(cacheKey(rel))) continue; } catch {}
    return false;
  }
  return true;
}

// 重試外層：斷線/停滯自動重試（最多 WEB_RETRY_MAX 次，指數退避）；完整性失敗
// （sha 不符＝同一份壞檔）不重試。呼叫端收到 status:'retrying' 可顯示提示。
async function fetchAndInstallPack(meta, name, onProgress, signal) {
  let lastErr = null;
  for (let attempt = 1; attempt <= WEB_RETRY_MAX; attempt++) {
    try {
      return await fetchAndInstallPackOnce(meta, name, onProgress, signal);
    } catch (e) {
      lastErr = e;
      const msg = String(e?.message || e);
      if (/sha256 不符/.test(msg)) throw e;                       // 壞檔：不重試
      if (signal?.aborted) throw e;                               // 使用者取消
      if (/HTTP 4\d\d/.test(msg)) throw e;                        // 4xx（含 404）：重試無用
      if (attempt >= WEB_RETRY_MAX) break;
      console.warn(`[ba-web] ${name} 第 ${attempt} 次失敗（${msg}），重試中`);
      onProgress?.({ status: 'retrying', attempt: attempt + 1, total: WEB_RETRY_MAX, error: msg });
      await new Promise((r) => setTimeout(r, 1500 * attempt));
    }
  }
  throw lastErr || new Error(`pack ${name}: unknown error`);
}

// ---- cacheGet：快取 miss → 回傳 null（由呼叫端處理 fallback） ----
async function cacheGet(path) {
  const c = await activeCache();
  if (!c) return null;
  return c.match(cacheKey(path));
}

// ---- 原地下載批次（D3）：共用入口 ensureAssets／downloadAssets／ensureLobby ----
// wanted＝呼叫端算好的「確定要下載」清單（sha 不符或探測失敗），這裡不再依 sha
// 重過濾——探測失敗（檔案被清）的包 sha 相同也必須重下。
// 順序契約（不可顛倒）：
//   併發下載安裝（put 全部新檔）→ 逐包 purgeReplacedFiles（舊檔清除，帳本快照＋
//   本批新清單併集保護跨包共用路徑）→ 最後 withMetaLock 一次寫帳（sha＋__files＋
//   __version）。先清舊檔會讓後續下載失敗時該包報廢（帳還記著、檔已刪）。
// 失敗的包不記帳、不清舊檔——快取裡可能留已被覆寫的新檔，冪等殘留與桌面版
// main.js 的「解壓即覆寫」同構，sha 相同的檔下次比對即視為已安裝。
async function ensureDownloadBatch(meta, toDownload, onProgress, c, opts = {}) {
  if (!toDownload.length) return { results: [] };
  const prevMeta = await readMeta(c);
  const prevFiles = { ...(prevMeta.__files || {}) };

  const batchNewFiles = {};             // name → 新清單（批次內跨包保護併集）
  const results = await Promise.allSettled(toDownload.map(async (name, idx) => {
    const dedupKey = `${meta.version}:${name}`;
    if (_inflight.has(dedupKey)) return _inflight.get(dedupKey);

    // 帶上包序（i/n）：開機畫面才能顯示「下載 core (1/2)」而不是永遠 (1/1)
    const sendProgress = onProgress
      ? (p) => onProgress({ package: name, index: idx, total: toDownload.length, ...p })
      : undefined;

    const p = (async () => {
      // 設定頁「預先下載全部」可暫停：每包一個 AbortController 掛到 _dlCtl.current
      // （cancelDownload 會 abort），按暫停才能立刻中斷進行中的那包，而不是等它
      // （可能數百 MB）下完。開機閘／ensureLobby 不可取消，不掛。
      const ac = opts.cancellable ? new AbortController() : null;
      if (ac) _dlCtl.current = ac;
      let rels;
      try {
        rels = await fetchAndInstallPack(meta, name, sendProgress, ac ? ac.signal : undefined);
      } finally {
        if (ac && _dlCtl.current === ac) _dlCtl.current = null;
      }
      batchNewFiles[name] = rels;
      await purgeReplacedFiles(c, name, rels, prevFiles, batchNewFiles);
      return rels;
    })().finally(() => _inflight.delete(dedupKey));
    _inflight.set(dedupKey, p);
    return p;
  }));

  // 帳本最後寫：鎖內重讀最新版再合併（背景 intro／ensureLobby／設定頁可能同時寫）。
  // 全部失敗時不寫帳——零變動的寫入只會污染 __version 語義（失敗不記帳）。
  if (results.every((r) => r.status === 'rejected')) {
    return {
      results: results.map((r, i) => ({
        name: toDownload[i], ok: false, error: String(r.reason?.message || r.reason),
      })),
    };
  }
  await withMetaLock(async () => {
    const latest = await readMeta(c);
    const updated = { ...latest };
    const fileMap = { ...(latest.__files || {}) };
    results.forEach((r, i) => {
      const k = toDownload[i];
      if (r.status !== 'fulfilled') return;              // 失敗包：帳不動
      updated[k] = meta.packages[k].sha256;
      if (Array.isArray(r.value)) fileMap[k] = r.value;
    });
    updated.__files = fileMap;
    updated.__version = meta.version;   // 帳本最後同步的版本（純資訊）
    await writeMeta(c, updated);
  });
  return { results: results.map((r, i) => ({
    name: toDownload[i],
    ok: r.status === 'fulfilled',
    ...(r.status === 'rejected' ? { error: String(r.reason?.message || r.reason) } : {}),
  })) };
}

// ---- ensureAssets：唯一的啟動 gate ----
// neededPacks: ['core'] 或 ['core', 'intro']
// 回傳 { ok, version } 或 { ok:false, version, error }
async function ensureAssets(neededPacks, onProgress) {
  const meta = await fetchRemoteVersion();
  await openCache();
  const c = await activeCache();
  // 單一共用空間：sha 相同的包直接沿用（帳與檔不動），不複製、不遷移
  const installed = await readMeta(c);

  const toDownload = [];
  {
    const files = installed.__files || {};
    for (const k of neededPacks) {
      const pkg = meta.packages?.[k];
      if (!pkg) continue;
      if (installed[k] !== pkg.sha256) { toDownload.push(k); continue; }
      if (!(await packLooksPresent(c, k, files))) {
        console.warn(`[ba-web] ${k} 快取已被清除，重新下載`);
        toDownload.push(k);
      }
    }
  }

  if (!toDownload.length) {
    // 所有需要的包都已安裝
    _versionMeta = meta;   // cache reference
    await notifySwActive();
    return { ok: true, version: meta.version };
  }

  // 併發下載（同一包不會重複下載）；原地更新：put 新檔→清舊檔→帳本最後寫
  const batch = await ensureDownloadBatch(meta, toDownload, onProgress, c);
  const failures = batch.results.filter((r) => !r.ok);
  if (failures.length) {
    return { ok: false, version: meta.version, error: failures[0].error };
  }

  // 安裝完成後通知 SW 資料就緒（單一共用空間下名稱不變，純訊號；見 notifySwActive 註解）
  await notifySwActive();

  // 舊模型「下載成功後刪除所有同前綴非作用空間」已移除：目前空間（含被收編的
  // 舊版名稱空間）任何路徑都不得刪。其餘舊空間（收編沒挑中的 ba-assets-v*）
  // 留給 SW activate 的一次性升級清掃。

  return { ok: true, version: meta.version };
}

// ---- window.ba shim ----
const ba = {
  async listLobbies() {
    const hit = await cacheGet('data/lobby_index.json');
    if (hit) { try { return Object.keys(await hit.json()); } catch {} }
    try {
      const r = await fetch('assets/data/lobby_index.json');
      if (r.ok) return Object.keys(await r.json());
    } catch {}
    return [];
  },

  async introMedia() {
    const hasV = await cacheGet('intro/title_h264.mp4');
    const hasA = await cacheGet('intro/pv-a.ogg');
    return { video: hasV ? 'assets/intro/title_h264.mp4' : null, audio: hasA ? 'assets/intro/pv-a.ogg' : null };
  },

  screenshot: async () => null,
  startAnimVideo: async () => false,
  animFrame: () => {},
  finishAnimVideo: async () => null,
  abortAnimVideo: () => {},
  exportBgm: async () => null,
  screenSize: async () => ({ width: window.innerWidth, height: window.innerHeight }),
  ffmpegAvailable: async () => ({ ok: false, path: null }),   // 網頁版沒有 ffmpeg

  _progressHandlers: [],
  onDownloadProgress(cb) {
    this._progressHandlers.push(cb);
  },
  offDownloadProgress(cb) {
    const i = this._progressHandlers.indexOf(cb);
    if (i >= 0) this._progressHandlers.splice(i, 1);
  },
  _emitProgress(p) {
    for (const cb of this._progressHandlers) {
      try { cb(p); } catch { /* 呼叫端不必因單一 handler 異常而中斷 */ }
    }
  },

  // ---- 新 API：唯一的啟動 gate ----
  async ensureAssets(neededPacks, onProgress) {
    const combined = onProgress
      ? (p) => onProgress(p)
      : undefined;
    return ensureAssets(neededPacks, combined);
  },

  // ---- 設定頁「預先下載全部」＋狀態顯示用（完整缺包清單） ----
  async checkAssets({ voice, audioFmt } = {}) {
    const meta = await fetchRemoteVersion();
    // 必須走「目前空間」解析（activeCache）；不得 caches.open(CACHE_PREFIX+version)
    // 憑空建立以新版本命名的空空間——那會被舊 SW fallback 選中、又在 activate 清掉
    // 真正有資料的共用空間。
    const c = await openCache();
    const installed = await readMeta(c);
    const coreOk = installed['core'] === meta.packages?.['core']?.sha256;
    const needsDownloadPacks = selectPacks(
      Object.keys(meta.packages || {}).filter((k) => installed[k] !== meta.packages[k]?.sha256),
      { voice, audioFmt, packages: meta.packages });
    // bootPacks = 其中擋開機的 core/intro（開機只等它）
    const bootPacks = needsDownloadPacks.filter((k) => k === 'core' || k === 'meta' || k === 'intro');
    return {
      localVersion: meta.version,
      hasAssets: !!coreOk,
      remoteVersion: meta.version,
      schema: meta.schema || 1,
      needsDownload: !coreOk || needsDownloadPacks.length > 0,
      needsDownloadPacks,
      bootPacks,
      needsBootDownload: !coreOk || bootPacks.length > 0,
      packages: meta.packages,
      lobbies: meta.lobbies,
      installed,
    };
  },

  async downloadAssets({ version, packages, onlyPacks, voice, audioFmt }, onProgress) {
    const meta = version && _versionMeta?.version === version
      ? _versionMeta : await fetchRemoteVersion();
    // 尊重呼叫端指定的包集合（過去直接忽略，開始下載永遠抓全部）。
    const wanted = onlyPacks?.filter((k) => meta.packages?.[k])
      ?? (packages ? Object.keys(packages).filter((k) => meta.packages?.[k]) : null)
      ?? Object.keys(meta.packages || {});
    const fmt = audioFmt === 'm4a' ? 'm4a' : 'ogg';
    const sendProgress = (p) => {
      try { onProgress?.(p); } catch {}
      ba._emitProgress(p);
    };
    const c = await openCache();
    const installed = await readMeta(c);
    // 格式選擇：ogg key 有 m4a 對端即改取（只留一邊，不重複下）；同 key 去重
    const dlWanted = selectPacks(wanted, { voice, audioFmt, packages: meta.packages });
    const toDownload = dlWanted.filter(
      (k) => installed[k] !== meta.packages[k]?.sha256
        && (fmt !== 'ogg' || !k.startsWith('voice-m4a/'))
        && (fmt !== 'm4a' || !k.startsWith('voice/') || !meta.packages?.['voice-m4a/' + k.slice('voice/'.length)])
    );
    if (!toDownload.length) return { ok: true, version: meta.version };
    _dlCtl.cancelled = false;
    // 原地下載（序列；暫停旗標沿用）。put 新檔→清舊檔→帳本最後寫（ensureDownloadBatch）。
    const results = [];
    for (let i = 0; i < toDownload.length; i++) {
      const name = toDownload[i];
      if (_dlCtl.cancelled) break;
      try {
        const batch = await ensureDownloadBatch(meta, [name], (p) =>
          sendProgress({ package: name, index: i, total: toDownload.length, ...p }), c, { cancellable: true });
        if (_dlCtl.cancelled) break;   // 暫停：被中斷的那包不記錯誤，直接收尾（同舊行為）
        results.push(...batch.results);
      } catch (e) {
        results.push({ name, ok: false, error: e.message });
      }
    }
    if (results.some((r) => r.ok)) {
      await notifySwActive();
    }
    return { ok: results.every((r) => r.ok) && !_dlCtl.cancelled, cancelled: _dlCtl.cancelled, version: meta.version, results };
  },

  async ensureLobby({ lobby, version, packages, lobbies, voice, audioFmt }) {
    const meta = version && _versionMeta?.version === version
      ? _versionMeta : await fetchRemoteVersion();
    await openCache();
    const c = await activeCache();
    const installed = await readMeta(c);

    let packs = [];
    if (lobbies?.[lobby]?.packs) packs = [...lobbies[lobby].packs];
    else {
      const k = 'lobby/' + lobby;
      if (packages?.[k]) packs = [k];
    }
    // 該 lobby 需要的包：語言＋格式一次選定（selectPacks），非語音包全留。
    packs = selectPacks(packs, { voice, audioFmt, packages: meta.packages });
    if (meta.packages?.['core'] && installed['core'] !== meta.packages['core']?.sha256) {
      packs.unshift('core');
    }
    packs = [...new Set(packs)];
    const missing = packs.filter((k) => installed[k] !== meta.packages[k]?.sha256);
    if (!missing.length) {
      // sha 相符也要確認檔案真的還在（瀏覽器可能已清掉快取）
      const files = installed.__files || {};
      for (const k of packs) {
        if (!meta.packages[k]) continue;
        if (!(await packLooksPresent(c, k, files))) {
          console.warn(`[ba-web] ${k} 快取已被清除，重新下載`);
          missing.push(k);
        }
      }
      if (!missing.length) return { ok: true, cached: true };
    }

    // 原地下載批次：put 新檔→清舊檔→帳本最後寫（ensureDownloadBatch 鎖內寫帳，
    // 避免與背景 intro 覆寫）；進度經 _emitProgress（呼叫端 onDownloadProgress）。
    const sendProgress = (name, p) => this._emitProgress({ package: name, ...p });
    const batch = await ensureDownloadBatch(meta, missing, (p) =>
      sendProgress(p.package, p), c);
    const failed = batch.results.filter((r) => !r.ok);
    if (!failed.length) await notifySwActive();
    return failed.length ? { ok: false, results: batch.results } : { ok: true, results: batch.results };
  },

  // ---- 瀏覽器儲存鎖定＋配額（預先下載全部前調用）----
  // Cache Storage 與 IDB/OPFS 同一配額池、可被清除；persist 要到就不清。
  async ensurePersistent() {
    try {
      if (navigator.storage?.persist) return await navigator.storage.persist();
    } catch {}
    return false;
  },
  async quotaInfo() {
    try {
      if (navigator.storage?.estimate) {
        const { usage = 0, quota = 0 } = await navigator.storage.estimate();
        return { usage, quota };
      }
    } catch {}
    return { usage: 0, quota: 0 };
  },
  // ---- 取消設定頁下載（暫停鈕用；進行中的包 abort，包之間檢查旗標）
  cancelDownload() {
    _dlCtl.cancelled = true;
    try { _dlCtl.current?.abort(); } catch {}
    return true;
  },
  // ---- 管理空間（web）：已裝包＋manifest 標稱大小；core 不可刪；
  // 無檔案清單的舊包（此功能上線前裝的）按確定性包結構 backfill：
  // lobby/X＝spine/X/＋scene/X/＋映射表那首bgm，voice/F＝voice/F/，
  // core/intro/meta＝各自固定目錄。共用檔靠 refcount 保護。
  async assetsManageList({ bgmByLobby } = {}) {
    let meta = null;
    try { meta = _versionMeta?.version ? _versionMeta : await fetchRemoteVersion(); }
    catch { meta = _versionMeta || null; }
    const c = await activeCache();
    let installed = {};
    try { installed = await readMeta(c); } catch {}
    const pkgs = meta?.packages || {};
    let files = installed.__files || {};
    const packKeys = Object.keys(installed).filter((k) => !k.startsWith('__') && pkgs[k]);
    const unmapped = packKeys.filter((k) => k !== 'core' && !files[k]);
    if (c && unmapped.length) {
      try {
        const keyReqs = await c.keys();
        const rels = [];
        for (const r of keyReqs) {
          const rel = assetRelOf(r.url);
          if (rel) rels.push(rel);
        }
        const inCache = new Set(rels);
        // core 也必須 backfill：core 與 lobby 包可能共用部分路徑，少了 core 的
        // 清單，刪除其他包時那些共用檔會被當成「沒人認領」刪掉（refcount 失效）。
        // clickfx 於 2026-10 併入 core（舊 assets-player 已退役）。
        // particles（2026-10）與 spine_noise（2026-11 工單 18）同樣在 core 裡；
        // 漏了它們，舊安裝 backfill 出的 core 清單會認領不到這些檔 → 被當無主檔
        // 刪掉（refcount 失效）。與 main.js packPaths('core') 保持一致。
        const CORE_DIRS = ['students/', 'ui/', 'loading/', 'fonts/', 'voice_title/', 'clickfx/',
                           'particles/', 'spine_noise/', 'sfx/'];
        const rebuilt = {};
        for (const k of unmapped) {
          let list = null;
          if (k === 'core') {
            list = rels.filter((r) => CORE_DIRS.some((d) => r.startsWith(d)));
          } else if (k === 'meta') {
            list = rels.filter((r) => r.startsWith('data/'));
          } else if (k === 'intro') {
            list = rels.filter((r) => r.startsWith('intro/'));
          } else if (k.startsWith('lobby/')) {
            const dir = k.slice(6);
            list = rels.filter((r) => r.startsWith('spine/' + dir + '/') || r.startsWith('scene/' + dir + '/'));
            const bgm = bgmForLobbyDir(bgmByLobby, dir);
            if (bgm && inCache.has('bgm/' + bgm)) list = [...list, 'bgm/' + bgm];
          } else if (k.startsWith('voice-m4a/')) {
            list = rels.filter((r) => r.startsWith('voice/' + k.slice('voice-m4a/'.length) + '/'));
          } else if (k.startsWith('voice/')) {
            list = rels.filter((r) => r.startsWith(k + '/'));
          }
          if (list) rebuilt[k] = list;
        }
        if (Object.keys(rebuilt).length) {
          files = { ...files, ...rebuilt };
          installed.__files = files;
          await writeMeta(c, installed);
        }
      } catch {}
    }
    const packs = packKeys.sort().map((k) => ({
      key: k,
      kind: k === 'core' ? 'core' : k === 'intro' ? 'intro' : k.split('/')[0],
      name: k.includes('/') ? k.split('/')[1] : k,
      size: pkgs[k]?.size || 0,
      files: (files[k] || []).length,
      deletable: k !== 'core' && !!files[k],
      present: true,
    }));
    // 無主檔：快取裡有、但沒有任何已裝包認領（舊版殘留等）
    let orphans = 0;
    try {
      const claimed = new Set();
      for (const [p, rels] of Object.entries(files)) {
        if (p.startsWith('__') || !(p in installed)) continue;
        for (const r of rels || []) claimed.add(r);
      }
      const keyReqs = await c.keys();
      for (const r of keyReqs) {
        const rel = assetRelOf(r.url);
        if (rel && !claimed.has(rel)) orphans++;
      }
    } catch {}
    // 未使用的 BGM：快取裡 bgm/* 沒有任何「已安裝大廳」引用（舊 assets-player
    // 留下的整份目錄）。同曲多廳共用同一個檔案，所以只能以已裝大廳判斷。
    let bgm = null;
    try {
      const map = bgmByLobby || {};
      if (Object.keys(map).length) {
        const keep = new Set();
        for (const k of Object.keys(installed)) {
          if (k.startsWith('__') || !k.startsWith('lobby/')) continue;
          const fn = bgmForLobbyDir(map, k.slice('lobby/'.length));
          if (!fn) continue;
          keep.add('bgm/' + fn);
          keep.add('bgm/' + fn.replace(/\.ogg$/i, '.m4a'));
        }
        let totalFiles = 0, totalBytes = 0, unusedFiles = 0, unusedBytes = 0;
        for (const req of await c.keys()) {
          const rel = assetRelOf(req.url);
          if (!rel || !rel.startsWith('bgm/') || !/\.(ogg|m4a)$/i.test(rel)) continue;
          let size = 0;
          try { size = Number((await c.match(req))?.headers.get('content-length')) || 0; } catch {}
          totalFiles++; totalBytes += size;
          if (!keep.has(rel)) { unusedFiles++; unusedBytes += size; }
        }
        if (totalFiles) bgm = { totalFiles, totalBytes, unusedFiles, unusedBytes };
      }
    } catch {}
    return {
      version: meta?.version || '?',
      packs,
      totalSize: packs.reduce((a, p) => a + p.size, 0),
      orphans,
      bgm,
    };
  },

  // ---- 清除未使用的 BGM（見 assetsManageList 的 bgm 統計）----
  async assetsCleanBgm({ bgmByLobby } = {}) {
    const c = await activeCache();
    if (!c) return { removed: 0, bytes: 0, skipped: 'no_cache' };
    const meta = await readMeta(c);
    const map = bgmByLobby || {};
    const lobbyKeys = Object.keys(meta).filter((k) => !k.startsWith('__') && k.startsWith('lobby/'));
    // 沒有安裝任何大廳時 keep 集是空的 → 全部 BGM 都是無主檔（與桌面版一致）。
    // 只有「對照表拿不到」才拒絕，避免在無法判斷時亂刪。
    if (!Object.keys(map).length) {
      return { removed: 0, bytes: 0, skipped: 'no_mapping' };
    }
    const keep = new Set();
    for (const k of lobbyKeys) {
      const fn = bgmForLobbyDir(map, k.slice('lobby/'.length));
      if (!fn) continue;
      keep.add('bgm/' + fn);
      keep.add('bgm/' + fn.replace(/\.ogg$/i, '.m4a'));
    }
    let removed = 0, bytes = 0;
    const gone = new Set();
    for (const req of await c.keys()) {
      const rel = assetRelOf(req.url);
      if (!rel || !rel.startsWith('bgm/') || !/\.(ogg|m4a)$/i.test(rel) || keep.has(rel)) continue;
      let size = 0;
      try { size = Number((await c.match(req))?.headers.get('content-length')) || 0; } catch {}
      try { if (await c.delete(req)) { removed++; bytes += size; gone.add(rel); } } catch {}
    }
    // __files 是各 pack 的檔案清單：被砍掉的 BGM 要一起移除，否則管理空間的
    // 檔數／「認領」統計會指著已經不存在的檔案。
    if (gone.size && meta.__files) {
      for (const k of Object.keys(meta.__files)) {
        meta.__files[k] = (meta.__files[k] || []).filter((r) => !gone.has(r));
      }
      try { await writeMeta(c, meta); } catch {}
    }
    return { removed, bytes };
  },
  // ---- 按包刪除：只刪無其他已裝包共用的檔案（共用如 bgm 保留）
  async assetsManageDelete(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    const c = await activeCache();
    const meta = await readMeta(c);
    const files = meta.__files || {};
    const removed = [], errors = [];
    for (const key of list) {
      if (key === 'core') { errors.push({ key, error: 'core 不可刪除' }); continue; }
      if (!(key in meta) && !files[key]) { errors.push({ key, error: '未知的資源包' }); continue; }
      const staying = new Set();
      for (const [p, rels] of Object.entries(files)) {
        if (p === key || list.includes(p) || !(p in meta)) continue;
        for (const r of rels || []) staying.add(r);
      }
      for (const r of files[key] || []) {
        if (staying.has(r)) continue;
        try { await c.delete(cacheKey(r)); } catch {}
      }
      delete meta[key];
      delete files[key];
      removed.push(key);
    }
    await writeMeta(c, meta);
    return { removed, errors };
  },
  // ---- 完整性：有清單的包逐檔確認在快取內，缺檔回 {key: 缺數} ----
  async verifyPacks() {
    const c = await activeCache();
    if (!c) return {};
    const meta = await readMeta(c);
    const files = meta.__files || {};
    const broken = {};
    for (const [key, rels] of Object.entries(files)) {
      if (key.startsWith('__') || !(key in meta) || !Array.isArray(rels)) continue;
      let missing = 0;
      for (let i = 0; i < rels.length; i += 64) {
        const checks = await Promise.all(
          rels.slice(i, i + 64).map((r) => c.match(cacheKey(r)).catch(() => null)));
        for (const hit of checks) if (!hit) missing++;
      }
      if (missing) broken[key] = missing;
    }
    return broken;
  },
  // ---- 修復：去掉缺檔包的 sha（保留清單），下次下載自動補回 ----
  async repairPacks(keys) {
    const c = await activeCache();
    if (!c) return { removed: [] };
    const meta = await readMeta(c);
    const list = Array.isArray(keys) ? keys : [keys];
    const removed = [];
    for (const key of list) {
      if (key === 'core' || !(key in meta)) continue;
      delete meta[key];
      removed.push(key);
    }
    await writeMeta(c, meta);
    return { removed };
  },
  // ---- 清除無主檔 ----
  async cleanOrphans() {
    const c = await activeCache();
    if (!c) return { removed: 0 };
    const meta = await readMeta(c);
    const files = meta.__files || {};
    const listed = Object.keys(meta).filter((k) => !k.startsWith('__'));
    // 沒有完整的檔案清單就不准清：認領集合會不完整，會把現役資產當無主檔刪掉。
    if (!listed.length) return { removed: 0, skipped: 'not_installed' };
    if (listed.some((k) => !Array.isArray(files[k]))) return { removed: 0, skipped: 'no_filelist' };
    const claimed = new Set();
    for (const [p, rels] of Object.entries(files)) {
      if (p.startsWith('__') || !(p in meta)) continue;
      for (const r of rels || []) claimed.add(r);
    }
    let removed = 0;
    try {
      for (const r of await c.keys()) {
        const rel = assetRelOf(r.url);
        if (rel && !claimed.has(rel)) {
          try { if (await c.delete(r)) removed++; } catch {}
        }
      }
    } catch {}
    return { removed };
  },
};

// ---- WEB_MODE activation ----
const WEB_MODE = typeof window !== 'undefined' && !window.ba && !location.protocol.startsWith('file');

if (WEB_MODE) {
  window.ba = ba;
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch((e) => {
      console.warn('[ba-web] SW register failed:', e.message);
    });
  }
  console.log('[ba-web] shim active');
}
