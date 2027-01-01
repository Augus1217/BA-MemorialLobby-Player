// sw.js — Service Worker: single active cache + network fallback
// ba-web.js posts 'ba-active-cache' to point the SW at the single shared
// cache; from that point all /assets/ requests resolve from that one cache
// (O(1) lookup).  On miss the response comes from network and is cached for
// next time.
//
// 快取空間模型：單一共用空間（ba-web.js 同步改版）。既有安裝共用空間沿用舊
// ba-assets-v* 名稱（Cache API 無法更名），全新安裝是固定名 SHARED_CACHE_NAME。
// 名稱不再有版本語義，因此 fallback 不再「排序取最新」——改用與 ba-web.js
// resolveSharedCacheName 相同的規則：有帳本（__meta）的同前綴最新者，否則固定名。

const CACHE_PREFIX = 'ba-assets-v';
const SHARED_CACHE_NAME = 'ba-assets-shared';

let _activeCacheName = null;

// 訊息優先：頁面 openCache 後（含每次安裝完成的資料就緒通知）會 postMessage
// 帶完整空間名。SW 被瀏覽器終止/重啟（記憶體狀態歸零）時走下方 fallback。
self.addEventListener('message', (e) => {
  const d = e.data;
  if (d && (d.type === 'ba-active-cache' || d.type === 'ba-cache')
      && typeof d.cache === 'string' && d.cache) {
    _activeCacheName = d.cache;
  }
});

// 沒收到訊息時的 fallback：與 ba-web.js resolveSharedCacheName 同語義——
// ①有帳本的同前綴（ba-assets-v*）空間取 compareCacheVer 最新者（收編目標）；
// ②否則固定名空間存在就取它；③都沒有 → null（等首次 postMessage）。
// 必須過濾「__meta 可讀」的候選：其他分頁下載中剛建立的空空間（帳本未寫）不
// 能被選中，否則會服務到空快取、又可能在清理時誤刪真正有資料的空間。
// 注意：帳本比對只看「存在」，不驗內容——避免 SW 每個請求都 json() 一次。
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

// 帳本裡的包數：-1＝沒帳本（或讀不出來）；0＝有帳但零包（舊模型遷移殘留的空帳）；n＝包數。
// 與 ba-web.js ledgerPackCount 同語義。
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
async function ledgeredPrefixCaches(names) {
  const ledgered = [], withPacks = [];
  for (const n of names) {
    if (!n.startsWith(CACHE_PREFIX)) continue;
    const cnt = await ledgerPackCount(n);
    if (cnt < 0) continue;
    ledgered.push(n);
    if (cnt > 0) withPacks.push(n);
  }
  return { ledgered, withPacks };
}

async function activeName() {
  if (_activeCacheName) return _activeCacheName;
  try {
    const names = await caches.keys();
    const { ledgered, withPacks } = await ledgeredPrefixCaches(names);
    const pick = withPacks.length ? withPacks : ledgered;   // 優先有包的；其次有帳本的
    if (pick.length) {
      _activeCacheName = pick.sort(compareCacheVer)[pick.length - 1];
    } else if (names.includes(SHARED_CACHE_NAME)) {
      _activeCacheName = SHARED_CACHE_NAME;
    }
  } catch {}
  return _activeCacheName;
}

self.addEventListener('install', (e) => self.skipWaiting());

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    // 一次性升級清掃（D4）：只刪「非目前空間」的舊同前綴空間。目前空間的候選
    // 集合＝有帳本的同前綴最新者＋固定名＋（若訊息已到）_activeCacheName——
    // 這些任何路徑都不得刪。舊版 activate 會刪掉「排序最新」以外的所有空間，
    // 在頁面尚未 postMessage 時可能把有資料的舊空間刪掉；單一共用空間模型下
    // 收編目標必須保留，故以守衛集合排除之。
    try {
      const names = await caches.keys();
      const keep = new Set();
      if (_activeCacheName) keep.add(_activeCacheName);
      const { ledgered, withPacks } = await ledgeredPrefixCaches(names);
      const pick = withPacks.length ? withPacks : ledgered;   // 與 activeName／ba-web 收編同規則
      const latestLedgered = pick.length ? pick.sort(compareCacheVer)[pick.length - 1] : null;
      if (latestLedgered) keep.add(latestLedgered);
      // 固定名空間：頁面已指名為作用中、或沒有任何可收編的舊空間時保留。兩者並存
      //（部署窗口內，仍跑舊版 ba-web.js 的分頁另建了版本空間）時 ba-web 會收編舊空間，
      // 固定名那份成了沒人用的完整副本 → 刪掉，免得佔雙倍空間。
      const keepShared = _activeCacheName === SHARED_CACHE_NAME || !latestLedgered;
      if (keepShared && names.includes(SHARED_CACHE_NAME)) keep.add(SHARED_CACHE_NAME);
      // 只刪「有帳本」且不在保留集的舊同前綴空間。沒帳本的可能是別的分頁正在下載的
      // 空空間（刪了會讓它的下載寫進孤兒空間、之後全部 miss），也可能是空殼——都不碰。
      await Promise.all(
        names.filter((n) => n.startsWith(CACHE_PREFIX) && !keep.has(n) && ledgered.includes(n))
          .map((n) => caches.delete(n))
      );
      if (!keepShared && names.includes(SHARED_CACHE_NAME)) await caches.delete(SHARED_CACHE_NAME);
    } catch {}
    await self.clients.claim();
  })());
});

// iOS Safari <audio>/<video> 播快取檔必帶 Range（先 bytes=0-1 探路）。
// 直接回整包 200 會被拒播（Chrome 寬鬆、Safari 嚴格——iOS 無聲的主因）。
// 快取命中的 Range 請求一律手動切 206；快取沒有才透傳 origin
//（Pages 靜態自己會回 206）。注意：Range 回應絕不寫入 cache（key 不帶
// Range，下次裸請求會誤命中 206）。
async function rangeResponse(request, full) {
  const m = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get('range') || '').trim());
  const buf = await full.arrayBuffer();
  const total = buf.byteLength;
  let start = 0, end = total - 1;
  if (m) {
    if (m[1] === '' && m[2] !== '') {
      const n = parseInt(m[2], 10);                       // suffix：最後 N bytes
      if (!Number.isFinite(n)) return new Response('invalid range', { status: 416 });
      start = Math.max(0, total - n);
    } else {
      start = parseInt(m[1] || '0', 10);
      end = m[2] !== '' ? parseInt(m[2], 10) : total - 1;
    }
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
    return new Response('range not satisfiable', { status: 416, headers: {
      'Content-Range': `bytes */${total}`, 'Accept-Ranges': 'bytes' } });
  }
  end = Math.min(end, total - 1);
  return new Response(buf.slice(start, end + 1), {
    status: m ? 206 : 200,
    headers: {
      'Content-Type': full.headers.get('Content-Type') || 'application/octet-stream',
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
      ...(m ? { 'Content-Range': `bytes ${start}-${end}/${total}` } : {}),
    },
  });
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;
  if (!url.pathname.includes('/assets/')) return;
  if (e.request.method !== 'GET') return;

  e.respondWith((async () => {
    const active = await activeName();
    // Player 自有、獨立於 assets release 更新的檔案（ui_i18n.json 由 Player
    // repo 維護）：走 network-first，否則 SW 快取釘死舊版、新 key 永遠送不到
    // （症狀：設定頁顯示 set.about 這類 raw key）。失敗才退回快取。
    if (url.pathname.endsWith('/assets/ui/ui_i18n.json')) {
      try {
        const fresh = await fetch(e.request);
        if (fresh.status === 200) {
          if (active) await (await caches.open(active)).put(e.request, fresh.clone());
          return fresh;
        }
      } catch {}
      if (active) {
        const hit = await (await caches.open(active)).match(e.request);
        if (hit) return hit;
      }
      return fetch(e.request);
    }
    if (active) {
      const c = await caches.open(active);
      const hit = await c.match(e.request);
      if (hit) {
        return e.request.headers.has('range') ? rangeResponse(e.request, hit) : hit;
      }
    }
    const fresh = await fetch(e.request);
    if (fresh.status === 200 && !e.request.headers.has('range')) {
      const active2 = await activeName();
      if (active2) {
        const c = await caches.open(active2);
        await c.put(e.request, fresh.clone());
      }
    }
    if (e.request.headers.has('range') && fresh.status === 200) {
      return rangeResponse(e.request, fresh);
    }
    return fresh;
  })());
});
