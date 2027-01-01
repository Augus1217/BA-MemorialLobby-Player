// web_shared_cache_test.mjs — 網頁版資產快取「單一共用空間＋sha 帳本原地更新」迴歸探針（純 Node，無網路、無 Electron）
//   node tests/web_shared_cache_test.mjs
//
// 做法：以 Map 模擬 Cache Storage（caches.open/keys/delete、cache.match/put/delete/keys、
// Response/Request 縮小面），以 stub fetch 餵 tests/fixtures/shared_cache_probe/*.tar.gz；
// ba-web.js 原文以 new Function 參數注入（location.href、caches、fetch、fflate 匯入遮蔽）——
// 不重寫等價模擬，直接驅動 repo 內的程式碼。頂層 import 由正則抽取注入（與既有 vm 抽取同法）。
//
// 涵蓋（工單 D9）：
//   (a) sha 相同的包：零 put、零複製、零 migrate，直接可用
//   (b) sha 變更的包：新檔覆寫、舊多餘檔清除、帳本更新，且帳本最後寫（操作順序記錄驗證）
//   (c) 跨包路徑保護：舊檔被其他已安裝包 __files 宣告則不刪（含批次內併發併集）
//   (d) 收編：有舊空間→沿用它；無→固定名；多個→最新；固定名不以舊前綴開頭
//   (e) 下載失敗：不清舊檔、帳本不變（含 sha 相同檔已被覆寫的冪等殘留）
//   (f) SW 規則：訊息優先；無訊息 fallback＝有帳本同前綴最新者→固定名→null
//   (g) 源碼守衛：migrateFromPreviousCache／migrated: true／dl.reuse 不存在；目前空間永不被 caches.delete
//   (h) 突變（在沙盒副本上）：先清舊檔→紅；收編改建新空間→紅；拿掉跨包保護→紅
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'fflate';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const webSrc = fs.readFileSync(path.join(ROOT, 'renderer/ba-web.js'), 'utf8');
const swSrc = fs.readFileSync(path.join(ROOT, 'renderer/sw.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
const i18nSrc = fs.readFileSync(path.join(ROOT, 'assets/ui/ui_i18n.json'), 'utf8');
const FIX = path.join(ROOT, 'tests/fixtures/shared_cache_probe');
const SHAS = JSON.parse(fs.readFileSync(path.join(FIX, 'shas.json'), 'utf8'));

let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log(`  OK ${m}`); };
const bad = (m) => { fail++; console.log(`  FAIL ${m}`); };
const chk = (cond, m) => (cond ? ok : bad)(m);

// ---------------------------------------------------------------------------
// 迷你 Cache Storage（含操作記錄，供順序驗證）
// ---------------------------------------------------------------------------
const IGNORED_KEYS = new Set(['clear', 'equal', 'assign', 'copyWithin', 'fill', 'reverse', 'sort', 'write']);

function makeMetaRecord(obj) {
  return {
    url: 'http://localhost:5173/BA-MemorialLobby-Player/__meta__',
    headers: new Map([['content-type', 'application/json']]),
    async json() { return JSON.parse(JSON.stringify(obj)); },
    clone() { return makeMetaRecord(obj); },
  };
}
// 我們把 meta 記在儲存層的特殊欄位，不是真 Response——match('__meta') 回 makeMetaRecord。
class MiniCache {
  constructor(name, store, log) {
    this.name = name;
    this._store = store;      // Map<key, {body:Uint8Array, mime:string}>
    this._log = log;          // 操作記錄陣列
  }
  async put(req, resp) {
    const key = typeof req === 'string' ? req : req.url;
    const body = new Uint8Array(await resp.arrayBuffer());
    const mime = resp.headers.get('Content-Type') || 'application/octet-stream';
    this._store.set(key, { body, mime });
    this._log.push({ op: 'put', cache: this.name, key });
  }
  async match(req) {
    const key = typeof req === 'string' ? req : req.url;
    this._log.push({ op: 'match', cache: this.name, key });
    const hit = this._store.get(key);
    if (!hit) return undefined;
    const u8 = hit.body;
    return {
      url: key,
      headers: new Map([['content-type', hit.mime], ['content-length', String(u8.length)]]),
      async arrayBuffer() { return u8.slice().buffer; },
      async json() { return JSON.parse(new TextDecoder().decode(u8)); },
      clone() { return this; },
    };
  }
  async delete(req) {
    const key = typeof req === 'string' ? req : req.url;
    const had = this._store.has(key);
    this._store.delete(key);
    this._log.push({ op: 'delete', cache: this.name, key, removed: had });
    return had;
  }
  async keys() {
    return [...this._store.keys()].map((k) => ({ url: k }));
  }
}
function makeCaches(log) {
  const spaces = new Map();           // name → Map<key, entry>
  return {
    async open(name) {
      if (!spaces.has(name)) spaces.set(name, new Map());
      return new MiniCache(name, spaces.get(name), log);
    },
    async keys() { return [...spaces.keys()]; },
    async delete(name) {
      const had = spaces.has(name);
      spaces.delete(name);
      log.push({ op: 'caches.delete', cache: name, removed: had });
      return had;
    },
    _spaces: spaces,
  };
}
// MiniCache 以 key '__meta' 存 JSON bytes；match('__meta') 由 store 還原 json()。
// MiniCache.match 回傳的 Response 物件已含 arrayBuffer()/json()。

// ---------------------------------------------------------------------------
// ba-web.js 載入器：new Function 注入 globals，import 改注入
// ---------------------------------------------------------------------------
function loadBaWeb({ cachesImpl, fetchImpl, log, locationHref = 'http://localhost:5173/BA-MemorialLobby-Player/' }, srcOverride = null) {
  let src = srcOverride || webSrc;
  // 頂層 import → 注入（與既有 vm 抽取同法；只處理本檔的三行）
  src = src.replace("import { gunzipSync } from 'fflate';",
    'const { gunzipSync } = __fflate__;');
  src = src.replace("import { selectPacks, mergeManifests, companionTag, bgmForLobbyDir } from './asset-core.js';",
    `const { selectPacks, mergeManifests, companionTag, bgmForLobbyDir } = __asset_core__;`);
  src = src.replace("import { gunzipStreamToBlob, iterateTar, stallGuard } from './tar-stream.js';",
    `const { gunzipStreamToBlob, iterateTar, stallGuard } = __tar_stream__;`);
  src = src.replace("import { gunzipSync } from 'node_modules/fflate';", 'const { gunzipSync } = __fflate__;'); // 防禦性（不會命中）
  const fn = new Function('__fflate__', '__asset_core__', '__tar_stream__',
    'caches', 'fetch', 'location', 'navigator', 'console', 'performance', 'crypto', 'Response', 'URL', 'TextDecoder', 'AbortController', 'setTimeout', 'clearTimeout', 'DecompressionStream',
    // 沙盒無 window → WEB_MODE=false 不會掛 window.ba；直接回傳 ba 與內部函式驅動。
    `${src}\nreturn { ba, __internals: { resolveSharedCacheName, openCache, activeCache, readMeta, writeMeta, withMetaLock, purgeReplacedFiles, compareCacheVer, cacheKey, assetRelOf, untarGz, packLooksPresent, ensureDownloadBatch } };`);
  const locationObj = new URL(locationHref);
  const navigatorObj = {
    serviceWorker: { controller: { postMessage(msg) { log.push({ op: 'postMessage', msg }); } } },
    storage: undefined,
  };
  const sandboxConsole = { warn: () => {}, log: () => {}, error: () => {} };
  return fn(
    { gunzipSync },
    await0(),
    await1(),
    cachesImpl, fetchImpl, locationObj, navigatorObj, sandboxConsole,
    { now: () => 0 }, crypto, RealResponse, URL, TextDecoder, AbortController,
    setTimeout, clearTimeout, undefined,
  );
  function await0() {
    // asset-core.js 原文（純函式，直接 new Function 匯出）
    const coreSrc = fs.readFileSync(path.join(ROOT, 'renderer/asset-core.js'), 'utf8')
      .replace(/^export /gm, '');
    return new Function(`${coreSrc}; return { selectPacks, mergeManifests, companionTag, bgmForLobbyDir, voiceLangKeep, audioPackFor, lobbyCoreName };`)();
  }
  function await1() {
    // tar-stream.js 原文（頂層無 DOM 依賴；gunzipStreamToBlob 的串流 pipeThrough 需要
    // 真 Response——Node 18+ 內建 Response 有；測試 stub 的 tar 餵入走 RealResponse 包 Uint8Array，
    // 但 iterateTar 內部 blob.slice 是真 Blob（串流端產生），故 Response 用 Node 內建。
    const tsSrc = fs.readFileSync(path.join(ROOT, 'renderer/tar-stream.js'), 'utf8')
      .replace(/^export /gm, '');
    return new Function('Response', 'DecompressionStream', 'TextDecoder',
      `${tsSrc}; return { Sha256, sha256Hex, gunzipStreamToBlob, iterateTar, stallGuard };`)(Response, undefined, TextDecoder);
  }
}
const RealResponse = class {
  constructor(body, init) {
    this._body = body;
    this.headers = new Map(Object.entries(init?.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  }
  get ok() { return true; }
  async arrayBuffer() {
    if (this._body instanceof ArrayBuffer) return this._body;         // legacy 路徑的 data.slice().buffer
    if (ArrayBuffer.isView(this._body)) return this._body.buffer.slice(this._body.byteOffset, this._body.byteOffset + this._body.byteLength);
    if (typeof this._body === 'string') return new TextEncoder().encode(this._body).buffer;
    if (this._body && typeof this._body === 'object' && typeof this._body.arrayBuffer === 'function') {
      return this._body.arrayBuffer();   // Blob（iterateTar 的 slice）
    }
    return new ArrayBuffer(0);
  }
  async json() {
    const buf = await this.arrayBuffer();
    return JSON.parse(new TextDecoder().decode(buf));
  }
};

// tar.gz 檔 → { rel: bytes }（untar 語義與 ba-web 一致：strip 'assets/'）
function tarToEntries(buf) {
  const files = gunzipSync(new Uint8Array(buf));
  const td = new TextDecoder('utf-8');
  const cstr = (b) => { let e = 0; while (e < b.length && b[e]) e++; return td.decode(b.subarray(0, e)); };
  const out = [];
  let off = 0;
  while (off + 512 <= files.length) {
    const h = files.subarray(off, off + 512);
    let allZero = true;
    for (let i = 0; i < 512; i++) if (h[i]) { allZero = false; break; }
    if (allZero) break;
    const sizeStr = cstr(h.subarray(124, 136)).trim();
    const size = sizeStr ? (parseInt(sizeStr, 8) || 0) : 0;
    const type = String.fromCharCode(h[156]);
    const dataOff = off + 512;
    if (type === '0' || type === '\0' || type === '') out.push([cstr(h.subarray(0, 100)), files.subarray(dataOff, dataOff + size)]);
    off = dataOff + Math.ceil(size / 512) * 512;
  }
  return out;
}

// 標準環境：stub fetch 依 manifest 餵 tar.gz（已知夾具直接以 fileOf 對照，不經 packsBySha）；
// failPacks 模擬網路失敗。回傳 { cachesImpl, fetchImpl, fetchCalls, log }
function makeEnv({ failPacks = [], log = [], packFile = null } = {}) {
  const cachesImpl = makeCaches(log);
  const fetchCalls = [];
  const fetchImpl = async (url) => {
    fetchCalls.push(String(url));
    const m = /assets-([\w%.-]+)-v(\d[^/]*)\.tar\.gz$/.exec(String(url));
    if (m) {
      const name = decodeURIComponent(m[1]).replace(/_/g, '/');
      if (failPacks.includes(name)) throw new Error('network down (stub)');
      const f = packFile ? packFile(name) : fileOf(name);
      if (f) {
        const buf = fs.readFileSync(path.join(FIX, f));
        return new RealResponse(new Uint8Array(buf), { headers: { 'content-length': String(buf.length) } });
      }
      return { ok: false, status: 404 };
    }
    return { ok: false, status: 404 };
  };
  return { cachesImpl, fetchImpl, fetchCalls, log };
}
function fileOf(name) {
  const map = { core: 'core_v1.tar.gz', 'lobby/LobbyHome': 'lobby1.tar.gz', 'lobby/LobbyNew': 'lobby2.tar.gz' };
  return map[name];
}
function fileOfV2(name) {
  const map = { core: 'core_v2.tar.gz', 'lobby/LobbyHome': 'lobby1.tar.gz', 'lobby/LobbyNew': 'lobby2.tar.gz' };
  return map[name];
}
const CACHE_BASE = 'http://localhost:5173/BA-MemorialLobby-Player/assets/';
function metaOf(cachesImpl, name) {
  const store = cachesImpl._spaces.get(name);
  const raw = store?.get(`${CACHE_BASE}__meta__x`) || store?.get('__meta');
  if (raw) return JSON.parse(new TextDecoder().decode(raw.body));
  return null;
}
async function readLedger(cachesImpl, name) {
  const c = await cachesImpl.open(name);
  const hit = await c.match('__meta');
  return hit ? await hit.json() : null;
}
async function keyRels(cachesImpl, name) {
  const c = await cachesImpl.open(name);
  const rels = new Set();
  for (const r of await c.keys()) {
    const u = r.url;
    if (u.includes('__meta')) continue;
    const i = u.indexOf('/assets/');
    rels.add(u.slice(i + '/assets/'.length));
  }
  return rels;
}

const V2_SHA = sha256File(path.join(FIX, 'core_v2.tar.gz'));
function sha256File(p) {
  return createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}
const metaV1 = {
  version: '1',
  packages: {
    core: { sha256: SHAS.core.sha256, size: 10 },
    'lobby/LobbyHome': { sha256: SHAS['lobby/LobbyHome'].sha256, size: 10 },
    'lobby/LobbyNew': { sha256: SHAS['lobby/LobbyNew'].sha256, size: 10 },
  },
  lobbies: {},
};
const metaV2 = {
  version: '2',
  packages: {
    core: { sha256: V2_SHA, size: 10 },
    'lobby/LobbyHome': { sha256: SHAS['lobby/LobbyHome'].sha256, size: 10 },
    'lobby/LobbyNew': { sha256: SHAS['lobby/LobbyNew'].sha256, size: 10 },
  },
  lobbies: {},
};
function SHAS_V2() {
  return V2_SHA;
}

// ---------------------------------------------------------------------------
// 驅動器：把 ensureAssets 系列跑起來
// ---------------------------------------------------------------------------
async function runBoot(ba, meta, packs) {
  // fetchRemoteVersion 以全域 fetch 實作；把 manifest 餵進去
  return ba.ensureAssets(packs, () => {});
}

// ===========================================================================
(async () => {
  console.log('# web_shared_cache_test.mjs');

  // ---- (d) 收編／固定名 ----
  console.log('## (d) 收編與固定名');
  {
    // d1：全新安裝（無任何空間）→ 固定名
    const { log } = [];
    const lg = [];
    const env = makeEnv({ log: lg });
    const baw = loadBaWeb({ ...env, fetchImpl: manifestFetch(metaV1, env.fetchImpl) });
    const r = await baw.ba.ensureAssets(['core'], null);
    chk(r.ok === true, `d1 全新安裝 ensureAssets ok（r=${JSON.stringify(r)}）`);
    const names = await env.cachesImpl.keys();
    chk(names.includes('ba-assets-shared'), `d1 無舊空間 → 建固定名 ba-assets-shared（實得 ${JSON.stringify(names)}）`);
    chk(!names.some((n) => n.startsWith('ba-assets-v')), 'd1 不再建立 ba-assets-v* 版本空間');
    const ledger = await readLedger(env.cachesImpl, 'ba-assets-shared');
    chk(ledger?.core === SHAS.core.sha256, 'd1 帳本記 core sha');
    chk(Array.isArray(ledger?.__files?.core) && ledger.__files.core.length === 3, `d1 __files.core 3 檔（實得 ${JSON.stringify(ledger?.__files?.core)}）`);
    // 收編後空間名必須通知 SW（訊息帶完整名稱）
    const msg = lg.filter((e) => e.op === 'postMessage').pop();
    chk(msg && msg.msg.type === 'ba-active-cache' && msg.msg.cache === 'ba-assets-shared', 'd1 安裝後 postMessage ba-active-cache 帶固定名');
  }
  {
    // d2：既有安裝（一個有帳本的舊空間）→ 收編沿用它、不建新空間、不刪它
    const lg = [];
    const env = makeEnv({ log: lg });
    const seed = await env.cachesImpl.open('ba-assets-v2026.1231.9');
    const seedMeta = { core: SHAS.core.sha256, __files: { core: ['students/a.png', 'ui/common.png', 'sfx/click.ogg'] } };
    await seed.put('__meta', new RealResponse(JSON.stringify(seedMeta), { headers: { 'content-type': 'application/json' } }));
    await seed.put(`${CACHE_BASE}students/a.png`, new RealResponse(new Uint8Array(Buffer.from('CORE-A-V1')), {}));
    await seed.put(`${CACHE_BASE}ui/common.png`, new RealResponse(new Uint8Array(Buffer.from('UI-COMMON-V1')), {}));
    await seed.put(`${CACHE_BASE}sfx/click.ogg`, new RealResponse(new Uint8Array(Buffer.from('CLICKFX-V1')), {}));
    lg.length = 0;
    const baw = loadBaWeb({ ...env, fetchImpl: manifestFetch(metaV1, env.fetchImpl) });
    const r = await baw.ba.ensureAssets(['core'], null);
    chk(r.ok === true, 'd2 既有安裝 ensureAssets ok（sha 相同直接沿用）');
    const names = await env.cachesImpl.keys();
    chk(names.length === 1 && names[0] === 'ba-assets-v2026.1231.9', `d2 收編沿用舊空間名（實得 ${JSON.stringify(names)}）`);
    const dels = lg.filter((e) => e.op === 'caches.delete');
    chk(dels.length === 0, 'd2 不刪被收編空間');
    const puts = lg.filter((e) => e.op === 'put');
    chk(puts.length === 0, `d2 sha 相同的包零 put（實得 ${puts.length} 個 put）`);
    const aHit = await (await env.cachesImpl.open('ba-assets-v2026.1231.9')).match(`${CACHE_BASE}students/a.png`);
    chk(aHit && new TextDecoder().decode(new Uint8Array(await aHit.arrayBuffer())) === 'CORE-A-V1', 'd2 既有檔案原樣可用');
    const msg = lg.filter((e) => e.op === 'postMessage').pop();
    chk(msg && msg.msg.cache === 'ba-assets-v2026.1231.9', 'd2 postMessage 帶收編名（舊 SW 也認得）');
  }
  {
    // d3：多個舊空間 → 收編有帳本者中最新（compareCacheVer）；其餘不動
    const lg = [];
    const env = makeEnv({ log: lg });
    for (const n of ['ba-assets-v2026.1231.9', 'ba-assets-v2026.1231.10']) {
      const c = await env.cachesImpl.open(n);
      await c.put('__meta', new RealResponse(JSON.stringify({ __files: {} }), { headers: { 'content-type': 'application/json' } }));
    }
    const baw = loadBaWeb({ ...env, fetchImpl: manifestFetch(metaV1, env.fetchImpl) });
    const internals = baw.__internals;
    const got = await internals.resolveSharedCacheName();
    chk(got === 'ba-assets-v2026.1231.10', `d3 多個舊空間收編最新（.10），實得 ${got}`);
    const names = await env.cachesImpl.keys();
    chk(names.includes('ba-assets-v2026.1231.9') && names.includes('ba-assets-v2026.1231.10'), 'd3 其餘舊空間留給既有清理，收編階段不刪');
  }
  {
    // d4：固定名不以舊前綴開頭（源碼級）
    chk(!'ba-assets-shared'.startsWith('ba-assets-v'), "d4 固定名 'ba-assets-shared' 不以 'ba-assets-v' 開頭");
    chk(/const SHARED_CACHE_NAME = 'ba-assets-shared';/.test(webSrc), 'd4 ba-web.js 定義 SHARED_CACHE_NAME');
    chk(/const SHARED_CACHE_NAME = 'ba-assets-shared';/.test(swSrc), 'd4 sw.js 定義 SHARED_CACHE_NAME（同一名）');
  }
  {
    // d5：空空間（下載中剛建立、無帳本）不得被 fallback 選中
    const lg = [];
    const env = makeEnv({ log: lg });
    await env.cachesImpl.open('ba-assets-v2027.0101.1');       // 無帳本（其他分頁下載中）
    const c9 = await env.cachesImpl.open('ba-assets-v2026.1231.9');
    await c9.put('__meta', new RealResponse(JSON.stringify({ __files: {} }), { headers: { 'content-type': 'application/json' } }));
    const baw = loadBaWeb({ ...env, fetchImpl: manifestFetch(metaV1, env.fetchImpl) });
    const got = await baw.__internals.resolveSharedCacheName();
    chk(got === 'ba-assets-v2026.1231.9', `d5 fallback 過濾無帳本空空間，實得 ${got}`);
  }
  {
    // d6（主線 2027-01-01）：「有帳本但零包」的較新空間不得收編——舊模型的遷移在無清單可搬時
    // 會寫出這種空帳；收編它等於叫使用者全量重下。要收編更舊、但帳本裡有包的那個。
    const env = makeEnv();
    const newer = await env.cachesImpl.open('ba-assets-v2027.0101.0');
    await newer.put('__meta', new RealResponse(JSON.stringify({ __files: {} }), { headers: { 'content-type': 'application/json' } }));
    const older = await env.cachesImpl.open('ba-assets-v2026.1231.9');
    const olderMeta = { core: SHAS.core.sha256, __files: { core: ['students/a.png', 'ui/common.png', 'sfx/click.ogg'] } };
    await older.put('__meta', new RealResponse(JSON.stringify(olderMeta), { headers: { 'content-type': 'application/json' } }));
    for (const rel of olderMeta.__files.core) await older.put(`${CACHE_BASE}${rel}`, new RealResponse(new Uint8Array(Buffer.from('X')), {}));
    env.log.length = 0;   // 種子寫入不算（只數收編後 ensureAssets 的 put）
    const baw = loadBaWeb({ ...env, fetchImpl: manifestFetch(metaV1, env.fetchImpl) });
    const got = await baw.__internals.resolveSharedCacheName();
    chk(got === 'ba-assets-v2026.1231.9', `d6 零包空帳的較新空間不被收編，改收編有包的較舊空間（實得 ${got}）`);
    const r = await baw.ba.ensureAssets(['core'], null);
    const puts = env.log.filter((e) => e.op === 'put' && !e.key.includes('__meta'));
    chk(r.ok === true && puts.length === 0, `d6 收編有包的空間後，sha 相同的包零重下（puts=${puts.length}）`);
    // 全部都是零包空帳時：仍收編最新（正確性無虞，只是沒東西可沿用）
    const env2 = makeEnv();
    for (const n of ['ba-assets-v2026.1231.9', 'ba-assets-v2026.1231.10']) {
      const c = await env2.cachesImpl.open(n);
      await c.put('__meta', new RealResponse(JSON.stringify({ __files: {} }), { headers: { 'content-type': 'application/json' } }));
    }
    const baw2 = loadBaWeb({ ...env2, fetchImpl: manifestFetch(metaV1, env2.fetchImpl) });
    chk(await baw2.__internals.resolveSharedCacheName() === 'ba-assets-v2026.1231.10', 'd6 全是零包空帳 → 仍收編最新');
  }

  // ---- (a) sha 相同：零 put／零複製 ----
  console.log('## (a) sha 相同的包零 put');
  {
    const lg = [];
    const env = makeEnv({ log: lg });
    const b1 = loadBaWeb({ ...env, fetchImpl: manifestFetch(metaV1, env.fetchImpl) });
    const r1 = await b1.ba.ensureAssets(['core'], null);
    chk(r1.ok, '(a) 第一次安裝 ok');
    lg.length = 0;
    // 同一沙盒（_versionMeta 已快取）；ensureAssets 第二次 sha 相同 → 零下載零 put
    const r2 = await b1.ba.ensureAssets(['core'], null);
    chk(r2.ok, '(a) 第二次 ensureAssets ok');
    const puts = lg.filter((e) => e.op === 'put');
    const msgs = lg.filter((e) => e.op === 'postMessage');
    chk(puts.filter((p) => !p.key.includes('__meta')).length === 0, `(a) 重跑零檔案 put（實得 ${puts.length} put）`);
    chk(msgs.length >= 1, '(a) 資料就緒通知保留（早退路徑也通知）');
  }

  // ---- (b) sha 變更：原地更新＋順序 ----
  console.log('## (b) sha 變更的包原地更新');
  {
    const lg = [];
    const env = makeEnv({ log: lg });
    // 第一階段：metaV1 安裝 core（core_v1）
    const b1 = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: manifestFetch(metaV1, env.fetchImpl), log: lg });
    await b1.ba.ensureAssets(['core'], null);
    const sharedName = (await env.cachesImpl.keys())[0];
    const beforeRels = await keyRels(env.cachesImpl, sharedName);
    chk(beforeRels.has('sfx/click.ogg') && beforeRels.has('students/a.png') && beforeRels.has('ui/common.png'),
      `(b) v1 安裝完成（${[...beforeRels].sort().join(', ')}）`);
    lg.length = 0;
    // 第二階段：升 v2（core sha 變）——同 sandbox 不可重置 _versionMeta，重開一個 sandbox
    // 同一空間（收編固定名）、fetch 回 v2 manifest、core_v2 tar
    const packsByShaV2 = { core: SHAS_V2() };
    const fetchV2 = manifestFetch(metaV2, async (url) => {
      const m = /assets-([\w%.-]+)-v(\d[^/]*)\.tar\.gz$/.exec(String(url));
      if (m && decodeURIComponent(m[1]).replace(/_/g, '/') === 'core') {
        const buf = fs.readFileSync(path.join(FIX, 'core_v2.tar.gz'));
        return new RealResponse(new Uint8Array(buf), { headers: { 'content-length': String(buf.length) } });
      }
      return env.fetchImpl(url);
    });
    const b2 = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: fetchV2, log: lg });
    const r2 = await b2.ba.ensureAssets(['core'], null);
    chk(r2.ok, '(b) v2 升級 ok');
    const afterRels = await keyRels(env.cachesImpl, sharedName);
    chk(afterRels.has('students/a.png'), '(b) 新檔 a.png（內容 v2）已覆寫');
    chk(afterRels.has('fonts/f.ttf'), '(b) 新增檔 fonts/f.ttf 已 put');
    chk(!afterRels.has('sfx/click.ogg'), '(b) 舊多餘檔 sfx/click.ogg 已清除');
    const aHit = await (await env.cachesImpl.open(sharedName)).match(`${CACHE_BASE}students/a.png`);
    chk(aHit && new TextDecoder().decode(new Uint8Array(await aHit.arrayBuffer())) === 'CORE-A-V2', '(b) a.png 內容為 v2（原地覆寫）');
    const ledger = await readLedger(env.cachesImpl, sharedName);
    chk(ledger.core === SHAS_V2(), '(b) 帳本 core sha 更新為 v2');
    chk(Array.isArray(ledger.__files.core) && ledger.__files.core.includes('fonts/f.ttf') && !ledger.__files.core.includes('sfx/click.ogg'),
      '(b) __files.core 清單同步（含新檔、無舊檔）');
    chk(ledger.__version === '2', `(b) __version 記錄最後同步版本（實得 ${ledger.__version}）`);
    // 順序：對 core 這包，最後一個相關 put（fonts/f.ttf 或 a.png）必須早於帳本寫入（__meta put），
    // 且 sfx/click.ogg 的 delete 必須晚於全部新檔 put（put 全部新檔 → purge → 帳本最後）
    const seq = lg.filter((e) => e.op === 'put' || e.op === 'delete');
    const iNewPuts = seq.map((e, i) => ((e.op === 'put' && (e.key.includes('fonts/f.ttf') || e.key.includes('students/a.png'))) ? i : -1)).filter((i) => i >= 0);
    const iMetaPut = seq.findIndex((e) => e.op === 'put' && e.key === '__meta');
    const iOldDel = seq.findIndex((e) => e.op === 'delete' && e.key.includes('sfx/click.ogg'));
    chk(iNewPuts.length >= 2 && iOldDel > Math.max(...iNewPuts), `(b) 先 put 全部新檔再清舊檔（del@${iOldDel} > puts@[${iNewPuts}]）`);
    chk(iMetaPut > iOldDel && iMetaPut > Math.max(...iNewPuts), `(b) 帳本最後寫（meta@${iMetaPut} > del@${iOldDel}）`);
    // 無 migrated 進度事件
    void packsByShaV2;
  }

  // ---- (c) 跨包路徑保護（含批次內併發併集） ----
  console.log('## (c) 跨包路徑保護');
  {
    // c1：已裝 core v1＋lobby/LobbyHome；升 core v2（core_v2 清單不含 sfx/click.ogg）。
    // 此案鎖「跨包宣告擋 purge」：即使 v2 清單沒有的檔，只要被其他已裝包 __files
    // 宣告就不得刪（ui/common.png 兩包都有，是雙重保護；sfx/click.ogg 由 lobby1 認領）。
    const lg = [];
    const env = makeEnv({ log: lg });
    const b1 = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: manifestFetch(metaV1, env.fetchImpl), log: lg });
    await b1.ba.ensureAssets(['core', 'lobby/LobbyHome'], null);
    const sharedName = (await env.cachesImpl.keys())[0];
    lg.length = 0;
    const fetchV2 = manifestFetch(metaV2, async (url) => {
      if (/assets-core-v/.test(String(url))) {
        const buf = fs.readFileSync(path.join(FIX, 'core_v2.tar.gz'));
        return new RealResponse(new Uint8Array(buf), { headers: { 'content-length': String(buf.length) } });
      }
      return env.fetchImpl(url);
    });
    const b2 = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: fetchV2, log: lg });
    const r = await b2.ba.ensureAssets(['core'], null);
    chk(r.ok, '(c) 升級 ok');
    const after = await keyRels(env.cachesImpl, sharedName);
    // core_v2 不含 ui/common.png，但 lobby/LobbyHome 的 __files 宣告它 → 不得刪
    chk(after.has('ui/common.png'), '(c) 跨包宣告的 ui/common.png 不被 core 的 purge 刪除');
    const ledger = await readLedger(env.cachesImpl, sharedName);
    chk(ledger.core === SHAS_V2() && ledger['lobby/LobbyHome'] === SHAS['lobby/LobbyHome'].sha256, '(c) 兩包帳都在');
    const l1 = await (await env.cachesImpl.open(sharedName)).match(`${CACHE_BASE}spine/LobbyHome/skel.skel`);
    chk(l1 && new TextDecoder().decode(new Uint8Array(await l1.arrayBuffer())) === 'LOBBY1-SKEL', '(c) lobby 包檔案不受波及');
  }
  {
    // c2：批次內併發——同批 core(新)+lobby/LobbyNew 都 put ui/common.png；
    // core 舊清單有 sfx/click.ogg（無人認領→刪）；ui/common.png 由本批 lobby/LobbyNew 新清單保護。
    const lg = [];
    const env = makeEnv({ log: lg });
    // 初始帳本：core v1 已裝（含 ui/common.png、sfx/click.ogg），lobby/LobbyNew 未裝
    const c = await env.cachesImpl.open('ba-assets-shared');
    const prevMeta = { core: SHAS.core.sha256, __files: { core: ['students/a.png', 'ui/common.png', 'sfx/click.ogg'] } };
    await c.put('__meta', new RealResponse(JSON.stringify(prevMeta), { headers: { 'content-type': 'application/json' } }));
    await c.put(`${CACHE_BASE}students/a.png`, new RealResponse(new Uint8Array(Buffer.from('CORE-A-V1')), {}));
    await c.put(`${CACHE_BASE}ui/common.png`, new RealResponse(new Uint8Array(Buffer.from('UI-COMMON-V1')), {}));
    await c.put(`${CACHE_BASE}sfx/click.ogg`, new RealResponse(new Uint8Array(Buffer.from('CLICKFX-V1')), {}));
    lg.length = 0;
    const fetchBoth = manifestFetch(metaV2, async (url) => {
      if (/assets-core-v/.test(String(url))) {
        const buf = fs.readFileSync(path.join(FIX, 'core_v2.tar.gz'));
        return new RealResponse(new Uint8Array(buf), { headers: { 'content-length': String(buf.length) } });
      }
      if (/assets-lobby_LobbyNew-v/.test(String(url))) {
        const buf = fs.readFileSync(path.join(FIX, 'lobby2.tar.gz'));
        return new RealResponse(new Uint8Array(buf), { headers: { 'content-length': String(buf.length) } });
      }
      return { ok: false, status: 404 };
    });
    const b = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: fetchBoth, log: lg });
    const r = await b.ba.ensureAssets(['core', 'lobby/LobbyNew'], null);
    chk(r.ok, '(c2) 批次安裝 ok');
    const rels = await keyRels(env.cachesImpl, 'ba-assets-shared');
    // 註：批次用「下載前快照＋本批新清單」併集——ui/common.png 同時在 core 舊清單與
    // lobby/LobbyNew 新清單，兩個保護來源都擋得住；此案鎖批次內併集生效（若只用
    // 舊快照，core purge 時 lobby 新清單未入帳，靠舊清單仍擋得住——故再加突變 (h3)
    // 直接拿掉兩個保護源驗證紅）。
    chk(rels.has('ui/common.png'), '(c2) 批次內 ui/common.png 保留');
    chk(!rels.has('sfx/click.ogg'), '(c2) 無人認領的 sfx/click.ogg 被清');
    const ledger = await readLedger(env.cachesImpl, 'ba-assets-shared');
    chk(Array.isArray(ledger.__files['lobby/LobbyNew']) && ledger.__files['lobby/LobbyNew'].includes('ui/common.png'), '(c2) lobby/LobbyNew 帳＋清單入帳');
  }

  // ---- (e) 下載失敗 ----
  console.log('## (e) 下載失敗不清舊檔、帳本不變');
  {
    const lg = [];
    const env = makeEnv({ log: lg });
    const b1 = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: manifestFetch(metaV1, env.fetchImpl), log: lg });
    await b1.ba.ensureAssets(['core'], null);
    const sharedName = (await env.cachesImpl.keys())[0];
    const ledgerBefore = await readLedger(env.cachesImpl, sharedName);
    const relsBefore = await keyRels(env.cachesImpl, sharedName);
    lg.length = 0;
    const fetchFail = manifestFetch(metaV2, async (url) => {
      if (/assets-core-v/.test(String(url))) throw new Error('network down (stub)');
      return { ok: false, status: 404 };
    });
    const b2 = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: fetchFail, log: lg });
    const r = await b2.ba.ensureAssets(['core'], null);
    chk(r.ok === false, '(e) 失敗回報 ok:false');
    const ledgerAfter = await readLedger(env.cachesImpl, sharedName);
    chk(ledgerAfter.core === ledgerBefore.core, '(e) 帳本 sha 不變');
    const relsAfter = await keyRels(env.cachesImpl, sharedName);
    chk(relsAfter.has('sfx/click.ogg') && relsAfter.has('students/a.png') && relsAfter.has('ui/common.png'),
      '(e) 舊檔全部保留（先清舊檔會讓包報廢）');
    chk(ledgerAfter.__version === ledgerBefore.__version, '(e) __version 不變（失敗不記帳）');
    // 突變驗證見 (h1)
  }
  {
    // e2：失敗後重試成功（sha 相同檔已被覆寫的冪等殘留）——直接跑兩次：第一次 v2 失敗（下載中斷模擬：
    // fetch 成功但中途丟錯不易在 stub 重現；改驗「失敗→再次成功」後帳本與檔案一致）
    const lg = [];
    const env = makeEnv({ log: lg });
    const b1 = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: manifestFetch(metaV1, env.fetchImpl), log: lg });
    await b1.ba.ensureAssets(['core'], null);
    let shouldFail = true;
    const fetchFlip = manifestFetch(metaV2, async (url) => {
      if (/assets-core-v/.test(String(url))) {
        if (shouldFail) throw new Error('network down (stub)');
        const buf = fs.readFileSync(path.join(FIX, 'core_v2.tar.gz'));
        return new RealResponse(new Uint8Array(buf), { headers: { 'content-length': String(buf.length) } });
      }
      return { ok: false, status: 404 };
    });
    const b2 = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: fetchFlip, log: lg });
    const rFail = await b2.ba.ensureAssets(['core'], null);
    shouldFail = false;
    const rOk = await b2.ba.ensureAssets(['core'], null);
    chk(rFail.ok === false && rOk.ok === true, '(e2) 失敗後重試成功');
    const ledger = await readLedger(env.cachesImpl, 'ba-assets-shared');
    chk(ledger.core === SHAS_V2(), '(e2) 重試成功後帳本為 v2');
    const aHit = await (await env.cachesImpl.open('ba-assets-shared')).match(`${CACHE_BASE}students/a.png`);
    chk(aHit && new TextDecoder().decode(new Uint8Array(await aHit.arrayBuffer())) === 'CORE-A-V2', '(e2) 重試成功後檔案為 v2');
  }

  // ---- (f) SW 規則 ----
  console.log('## (f) SW activeName 規則');
  const swMod = loadSw(swSrc);
  {
    // f1：訊息優先
    const cachesImpl = makeCaches([]);
    const ctx = swMod(cachesImpl);
    ctx.__onMessage({ data: { type: 'ba-active-cache', cache: 'ba-assets-v2026.0101.1' } });
    const n1 = await ctx.__activeName();
    chk(n1 === 'ba-assets-v2026.0101.1', `(f1) 訊息優先（實得 ${n1}）`);
    // f2：訊息可被覆蓋
    ctx.__onMessage({ data: { type: 'ba-active-cache', cache: 'ba-assets-v2026.1231.10' } });
    chk(await ctx.__activeName() === 'ba-assets-v2026.1231.10', '(f2) 新訊息覆蓋舊值');
  }
  {
    // f3：無訊息 → 有帳本的同前綴最新者；空空間被過濾
    const cachesImpl = makeCaches([]);
    const e9 = await cachesImpl.open('ba-assets-v2026.1231.9');
    await e9.put('__meta', new RealResponse(JSON.stringify({ __files: {} }), { headers: { 'content-type': 'application/json' } }));
    const e10 = await cachesImpl.open('ba-assets-v2026.1231.10');
    await e10.put('__meta', new RealResponse(JSON.stringify({ __files: {} }), { headers: { 'content-type': 'application/json' } }));
    await cachesImpl.open('ba-assets-v2027.0101.1');   // 無帳本空空間
    const ctx = swMod(cachesImpl);
    const n = await ctx.__activeName();
    chk(n === 'ba-assets-v2026.1231.10', `(f3) fallback 取有帳本最新（實得 ${n}）`);
    // 清掉訊息狀態：新 context
    const ctx2 = swMod(cachesImpl, true);
    chk(await ctx2.__activeName() === 'ba-assets-v2026.1231.10', '(f3b) 重啟後 fallback 同樣選 .10');
  }
  {
    // f4：無同前綴有帳本空間 → 固定名存在取固定名
    const cachesImpl = makeCaches([]);
    const cs = await cachesImpl.open('ba-assets-shared');
    await cs.put('__meta', new RealResponse(JSON.stringify({ __files: {} }), { headers: { 'content-type': 'application/json' } }));
    await cachesImpl.open('ba-assets-v2027.0101.1');   // 無帳本
    const ctx = swMod(cachesImpl);
    chk(await ctx.__activeName() === 'ba-assets-shared', '(f4) 有固定名 → 取固定名');
  }
  {
    // f5：什麼都沒有 → null（等首次 postMessage）
    const cachesImpl = makeCaches([]);
    const ctx = swMod(cachesImpl);
    chk(await ctx.__activeName() === null, '(f5) 無候選 → null');
  }
  {
    // f5b（主線 2027-01-01）：SW fallback 與 ba-web 收編同規則——零包空帳的較新空間不選，選有包的較舊者
    const cachesImpl = makeCaches([]);
    const newer = await cachesImpl.open('ba-assets-v2027.0101.0');
    await newer.put('__meta', new RealResponse(JSON.stringify({ __files: {} }), { headers: { 'content-type': 'application/json' } }));
    const older = await cachesImpl.open('ba-assets-v2026.1231.9');
    await older.put('__meta', new RealResponse(JSON.stringify({ core: 'sha', __files: { core: ['students/a.png'] } }), { headers: { 'content-type': 'application/json' } }));
    const ctx = swMod(cachesImpl);
    chk(await ctx.__activeName() === 'ba-assets-v2026.1231.9', `(f5b) SW fallback：零包空帳的較新空間不選（實得 ${await ctx.__activeName()}）`);
  }
  {
    // f6：activate 清理守衛（主線 2027-01-01 收緊）。保留：頁面指名的作用中空間、有帳本（優先有包）的
    // 同前綴最新者（收編目標）。「沒帳本」的舊空間不碰——可能是別的分頁正在下載的空空間，刪了會讓
    // 它的下載寫進孤兒空間。固定名空間只在「頁面已指名」或「沒有可收編的舊空間」時保留；
    // 否則它是部署窗口的孤兒副本（舊分頁以舊版 ba-web.js 另建了版本空間）→ 刪，免佔雙倍空間。
    const mkLedger = async (cachesImpl, name, withPack = true) => {
      const e = await cachesImpl.open(name);
      const meta = withPack ? { core: 'sha', __files: { core: ['students/a.png'] } } : { __files: {} };
      await e.put('__meta', new RealResponse(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } }));
    };
    {
      const cachesImpl = makeCaches([]);
      await mkLedger(cachesImpl, 'ba-assets-v2026.1231.9');
      await cachesImpl.open('ba-assets-v2026.1224.0');   // 無帳本
      await cachesImpl.open('ba-assets-shared');          // 固定名，頁面沒指名
      const ctx = swMod(cachesImpl);
      await ctx.__activate();
      const names = await cachesImpl.keys();
      chk(names.includes('ba-assets-v2026.1231.9'), '(f6) activate 保留有帳本最新者（收編目標）');
      chk(names.includes('ba-assets-v2026.1224.0'), '(f6) activate 不碰無帳本的舊空間（可能是別的分頁下載中）');
      chk(!names.includes('ba-assets-shared'), '(f6) activate 刪掉與收編目標並存的孤兒固定名副本');
    }
    {
      const cachesImpl = makeCaches([]);
      await mkLedger(cachesImpl, 'ba-assets-shared');
      await cachesImpl.open('ba-assets-v2026.1224.0');
      const ctx = swMod(cachesImpl);
      await ctx.__activate();
      const names = await cachesImpl.keys();
      chk(names.includes('ba-assets-shared'), '(f6) 全新安裝（無可收編舊空間）：固定名空間保留');
    }
    {
      const cachesImpl = makeCaches([]);
      await mkLedger(cachesImpl, 'ba-assets-v2026.1231.9');
      await mkLedger(cachesImpl, 'ba-assets-shared');
      const ctx = swMod(cachesImpl);
      ctx.__onMessage({ data: { type: 'ba-active-cache', cache: 'ba-assets-shared' } });
      await ctx.__activate();
      const names = await cachesImpl.keys();
      chk(names.includes('ba-assets-shared') && names.includes('ba-assets-v2026.1231.9'),
        '(f6) 頁面已指名固定名 → 固定名與收編目標都保留');
    }
    {
      const cachesImpl = makeCaches([]);
      await mkLedger(cachesImpl, 'ba-assets-v2026.1231.9');
      await mkLedger(cachesImpl, 'ba-assets-v2026.1224.0');
      const ctx = swMod(cachesImpl);
      await ctx.__activate();
      const names = await cachesImpl.keys();
      chk(names.includes('ba-assets-v2026.1231.9') && !names.includes('ba-assets-v2026.1224.0'),
        '(f6) 兩個有帳本的舊空間 → 只留最新');
    }
    {
      // 較新者零包空帳、較舊者有包：收編目標是有包的較舊者；零包空帳屬遷移殘留 → 清掉
      const cachesImpl = makeCaches([]);
      await mkLedger(cachesImpl, 'ba-assets-v2027.0101.0', false);
      await mkLedger(cachesImpl, 'ba-assets-v2026.1231.9', true);
      const ctx = swMod(cachesImpl);
      await ctx.__activate();
      const names = await cachesImpl.keys();
      chk(names.includes('ba-assets-v2026.1231.9') && !names.includes('ba-assets-v2027.0101.0'),
        '(f6) 零包空帳的較新空間 → 不當收編目標、清掉；有包的較舊空間保留');
    }
  }

  // ---- (i) 設定頁「預先下載全部」的暫停鈕（主線 2027-01-01 審查補回） ----
  console.log('## (i) 暫停可中斷進行中的包');
  {
    // 舊版 downloadAssets 每包建 AbortController 傳進 fetch；改走 ensureDownloadBatch 後若沒把
    // signal 傳下去，按暫停只能等當前那包（可能數百 MB）下完。fetch stub 只在收到 signal 時回應
    // abort；沒 signal 就永遠不回（突變下卡住，由計時器判負）。
    const run = async (src) => {
      const env = makeEnv();
      const b1 = loadBaWeb({ ...env, fetchImpl: manifestFetch(metaV1, env.fetchImpl) }, src);
      await b1.ba.ensureAssets(['core'], null);
      let gotSignal = null, aborted = false;
      // 自製 fetch stub（manifestFetch 包裝器不轉發第二參數，收不到 signal）
      const slow = async (url, opts) => {
        const s = String(url);
        if (s.includes('assets_version.json') && !s.includes('m4a')) {
          return new RealResponse(JSON.stringify(metaV2), { headers: { 'content-type': 'application/json' } });
        }
        if (s.includes('assets_version_m4a.json')) return { ok: false, status: 404 };
        return new Promise((_, reject) => {
          gotSignal = opts?.signal || null;
          if (!gotSignal) return;
          gotSignal.addEventListener('abort', () => {
            aborted = true;
            const e = new Error('The user aborted a request.'); e.name = 'AbortError'; reject(e);
          });
        });
      };
      const b2 = loadBaWeb({ ...env, fetchImpl: slow }, src);
      const p = b2.ba.downloadAssets({ packages: metaV2.packages, onlyPacks: ['core'] }, null);
      await new Promise((r) => setTimeout(r, 30));   // 讓流程走到 fetch
      b2.ba.cancelDownload();
      const res = await Promise.race([p, new Promise((r) => setTimeout(() => r('timeout'), 3000))]);
      return { res, gotSignal, aborted };
    };
    const { res, gotSignal, aborted } = await run(webSrc);
    chk(!!gotSignal && aborted && res !== 'timeout' && res.cancelled === true && res.ok === false,
      `(i) 暫停：進行中的包有收到 signal 且被 abort、downloadAssets 以 cancelled 收尾（signal=${!!gotSignal} aborted=${aborted} ${res === 'timeout' ? 'res=timeout' : `cancelled=${res.cancelled}`})`);
    const needle = 'c, { cancellable: true });';
    chk(webSrc.includes(needle) && await (async () => {
      const m = await run(webSrc.replace(needle, 'c);'));
      return m.res === 'timeout' && !m.gotSignal;
    })(), '(i) 突變（拿掉 cancellable）→ fetch 沒帶 signal、按暫停後下載不停 → 上一條守衛會紅');
  }

  // ---- (g) 源碼守衛 ----
  console.log('## (g) 源碼守衛');
  {
    // 守衛用「字面 token」級掃描；改版說明註解提及舊名可容忍——以識別字出現為準：
    // 移除註解後掃（行註解與 /* */ 皆剝）。
    const stripComments = (s) => s
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, '');
    const webCode = stripComments(webSrc);
    const swCode = stripComments(swSrc);
    chk(!webCode.includes('migrateFromPreviousCache'), '(g1) ba-web.js 無 migrateFromPreviousCache（識別字級）');
    chk(!/migrated:\s*true/.test(webCode), '(g2) ba-web.js 無 migrated: true 事件');
    chk(!webCode.includes('downloadAllAssets'), '(g6b) downloadAllAssets 識別字級確認');
    chk(!appSrc.includes('p.migrated'), '(g3) app.js 無 p.migrated 分支');
    chk(!stripComments(appSrc).includes('dl.reuse'), '(g4) app.js 無 dl.reuse 引用');
    chk(!i18nSrc.includes('"dl.reuse"'), '(g5) ui_i18n.json 無 dl.reuse（五語）');
    chk(!webSrc.includes('downloadAllAssets'), '(g6) 死碼 downloadAllAssets 已刪');
    // 目前空間永不被 caches.delete：ba-web 內所有 caches.delete 呼叫點
    const delCalls = webSrc.match(/caches\.delete\([^)]*\)/g) || [];
    chk(delCalls.length === 0, `(g7) ba-web.js 已無任何 caches.delete 呼叫（實得 ${delCalls.length}）`);
    // SW activate 守衛：刪除集合必須先排除 keep 集合
    chk(/!keep\.has\(n\)/.test(swSrc), '(g8) sw.js activate 以 keep 集合守衛（目前空間不刪）');
    // __version 雙底線（cleanOrphans 守衛相容）
    chk(/updated\.__version = meta\.version/.test(webSrc), '(g9) 帳本版本欄位為 __version（非裸 version）');
  }

  // ---- (h) 突變（沙盒副本） ----
  console.log('## (h) 突變');
  {
    // h1：順序突變——「先清舊檔再下載」（順序顛倒）：下載前就刪掉該包舊清單的所有檔，
    // 之後下載失敗 → 舊檔已失蹤、帳還記著＝包報廢（正確順序：put 新檔 → purge → 寫帳）。
    const mutant = webSrc
      .replace(/      let rels;\n      try \{\n        rels = await fetchAndInstallPack\(/,
        `      for (const rel of (prevFiles[name] || [])) { try { await c.delete(cacheKey(rel)); } catch {} }\n      let rels;\n      try {\n        rels = await fetchAndInstallPack(`);
    chk(mutant !== webSrc, '(h1) 突變已套用（purge 提前）');
    const lg = [];
    const env = makeEnv({ log: lg });
    const b1 = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: manifestFetch(metaV1, env.fetchImpl), log: lg }, mutant);
    await b1.ba.ensureAssets(['core'], null);
    const sharedName = (await env.cachesImpl.keys())[0];
    lg.length = 0;
    const fetchFail = manifestFetch(metaV2, async (url) => {
      if (/assets-core-v/.test(String(url))) throw new Error('network down (stub)');
      return { ok: false, status: 404 };
    });
    const b2 = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: fetchFail, log: lg }, mutant);
    const r = await b2.ba.ensureAssets(['core'], null);
    chk(r.ok === false, '(h1) 突變下載失敗');
    const rels = await keyRels(env.cachesImpl, sharedName);
    chk(!rels.has('sfx/click.ogg') || !rels.has('students/a.png'),
      '(h1) 突變紅：先清舊檔→下載失敗→舊檔消失（正確實作應保留全部舊檔）');
  }
  {
    // h2：收編突變——有舊空間仍建固定名新空間 → 紅
    const mutant = webSrc.replace(/return pick\.sort\(compareCacheVer\)\[pick\.length - 1\];/, 'return SHARED_CACHE_NAME;');
    chk(mutant !== webSrc, '(h2) 突變已套用（收編改建固定名）');
    const lg = [];
    const env = makeEnv({ log: lg });
    const seed = await env.cachesImpl.open('ba-assets-v2026.1231.9');
    const seedMeta = { core: SHAS.core.sha256, __files: { core: ['students/a.png', 'ui/common.png', 'sfx/click.ogg'] } };
    await seed.put('__meta', new RealResponse(JSON.stringify(seedMeta), { headers: { 'content-type': 'application/json' } }));
    await seed.put(`${CACHE_BASE}students/a.png`, new RealResponse(new Uint8Array(Buffer.from('CORE-A-V1')), {}));
    const baw = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: manifestFetch(metaV1, env.fetchImpl), log: lg }, mutant);
    const r = await baw.ba.ensureAssets(['core'], null);
    const names = await env.cachesImpl.keys();
    // 突變紅的判定：sha 相同的包被重下到固定名（正確實作零下載、沿用舊空間）
    chk(r.ok && names.includes('ba-assets-shared') && lg.some((e) => e.op === 'put' && !e.key.includes('__meta')),
      '(h2) 突變紅：有舊空間仍建新空間並重下（正確實作零 put）');
  }
  {
    // h3：跨包保護突變——purge 無視 prevFiles 宣告 → 紅。
    // 案：sfx/click.ogg 在 core v1 清單（v2 清單沒有），但被已安裝 lobby/LobbyHome 的
    // __files 宣告（模擬跨包共用）。保護拿掉 → purge 誤刪（紅）；正確實作保留。
    const mutant = webSrc.replace(/for \(const \[p, rels\] of Object\.entries\(prevFiles\)\) \{\s*\n\s*if \(p === key \|\| !Array\.isArray\(rels\)\) continue;\s*\n\s*for \(const r of rels\) claimed\.add\(r\);\s*\n\s*\}/,
      'for (const [p, rels] of Object.entries(prevFiles)) { void p; void rels; }');
    chk(mutant !== webSrc, '(h3) 突變已套用（拿掉下載前快照保護）');
    const lg = [];
    const env = makeEnv({ log: lg });
    // 初始帳本：core v1 已裝；sfx/click.ogg 同時被 lobby/LobbyHome 的清單宣告
    const c = await env.cachesImpl.open('ba-assets-shared');
    const prevMeta = {
      core: SHAS.core.sha256,
      'lobby/LobbyHome': SHAS['lobby/LobbyHome'].sha256,
      __files: { core: ['students/a.png', 'ui/common.png', 'sfx/click.ogg'], 'lobby/LobbyHome': ['spine/LobbyHome/skel.skel', 'sfx/click.ogg'] },
    };
    await c.put('__meta', new RealResponse(JSON.stringify(prevMeta), { headers: { 'content-type': 'application/json' } }));
    await c.put(`${CACHE_BASE}students/a.png`, new RealResponse(new Uint8Array(Buffer.from('CORE-A-V1')), {}));
    await c.put(`${CACHE_BASE}ui/common.png`, new RealResponse(new Uint8Array(Buffer.from('UI-COMMON-V1')), {}));
    await c.put(`${CACHE_BASE}sfx/click.ogg`, new RealResponse(new Uint8Array(Buffer.from('CLICKFX-V1')), {}));
    lg.length = 0;
    const fetchV2 = manifestFetch(metaV2, async (url) => {
      if (/assets-core-v/.test(String(url))) {
        const buf = fs.readFileSync(path.join(FIX, 'core_v2.tar.gz'));
        return new RealResponse(new Uint8Array(buf), { headers: { 'content-length': String(buf.length) } });
      }
      return { ok: false, status: 404 };
    });
    const b = loadBaWeb({ cachesImpl: env.cachesImpl, fetchImpl: fetchV2, log: lg }, mutant);
    const r = await b.ba.ensureAssets(['core'], null);
    const rels = await keyRels(env.cachesImpl, 'ba-assets-shared');
    // 註：core_v2 清單不含 sfx/click.ogg；跨包保護被拿掉 → sfx/click.ogg 被刪（紅）
    chk(r.ok && !rels.has('sfx/click.ogg'),
      '(h3) 突變紅：跨包宣告檔（sfx/click.ogg）被誤刪（正確實作應保留）');
  }

  console.log(`\nPASS=${pass} FAIL=${fail}`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

// ===========================================================================
// 輔助：SW 載入器（new Function 注入 caches；訊息/activate 以掛鉤驅動）
// ===========================================================================
function loadSw(swSource) {
  return function instantiate(cachesImpl, fresh = false) {
    void fresh;
    const listeners = {};
    const selfObj = {
      addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
      registration: {},
    };
    const fn = new Function('self', 'caches', 'fetch', 'location', 'Response', 'URL', 'TextDecoder',
      `${swSource}\n;return { activeName };`);
    const api = fn(selfObj, cachesImpl, async () => ({ ok: false, status: 404 }),
      new URL('http://localhost:5173/BA-MemorialLobby-Player/sw.js'), RealResponse, URL, TextDecoder);
    const onMessage = (ev) => { for (const f of listeners.message || []) f({ data: ev.data }); };
    const activate = async () => {
      let waitUntilChain = Promise.resolve();
      const ev = { waitUntil: (p) => { waitUntilChain = p; } };
      for (const f of listeners.activate || []) f(ev);
      await waitUntilChain;
    };
    return { __onMessage: onMessage, __activate: activate, __activeName: api.activeName };
  };
}

// manifest fetch 包裝：把 /latest/assets_version.json 指到給定 meta
function manifestFetch(meta, innerFetch) {
  return async (url) => {
    const s = String(url);
    if (s.includes('assets_version.json') && !s.includes('m4a')) {
      return new RealResponse(JSON.stringify(meta), { headers: { 'content-type': 'application/json' } });
    }
    if (s.includes('assets_version_m4a.json')) {
      return { ok: false, status: 404 };
    }
    return innerFetch(url);
  };
}
