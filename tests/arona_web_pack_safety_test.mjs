// arona_web_pack_safety_test.mjs — 彩奈網頁版／串流版選包、日夜切換防護與 SW/快取安全性迴歸探針
// 涵蓋：
//   1. sw.js 版本排序 compareCacheVer（.10 > .9，避免字典序回選舊快取）＋突變測試
//   2. ba-web.js withMetaLock 併發 __meta read-modify-write 不遺失更新＋突變測試
//   3. app.js Arona_home_night 隱藏清單與管理空間合併（含刪除連動）＋arona_night_probe 相容錨點
//   4. app.js wpSetVariant：先驗條目再改狀態／持久化、try/finally 保底 fadeOut、補載 Arona_home 包、清舊變體 Spine.from Cache
//   5. app.js loadBootData / loadLobby 共用 waitForSwController、ensureReady 檢查 r.ok === false
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const swSrc = fs.readFileSync(path.join(ROOT, 'renderer/sw.js'), 'utf8');
const webSrc = fs.readFileSync(path.join(ROOT, 'renderer/ba-web.js'), 'utf8');
const appSrc = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');

let pass = 0;
function ok(cond, msg) {
  assert.ok(cond, msg);
  pass++;
}

// 1. sw.js compareCacheVer（單一共用空間模型：fallback 仍以「有帳本的同前綴最新者」
//    收編，compareCacheVer 保留；本節鎖排序語義＋activeName 的收編 fallback 形狀）
const cmpMatch = swSrc.match(/function compareCacheVer[\s\S]*?\n\}/);
ok(!!cmpMatch, 'sw.js 應含 compareCacheVer');
const cmpCtx = vm.createContext({ CACHE_PREFIX: 'ba-assets-v' });
vm.runInContext(cmpMatch[0], cmpCtx);
const vers = ['ba-assets-v2026.1231.9', 'ba-assets-v2026.1231.10', 'ba-assets-v2026.1224.0', 'ba-assets-v2026.1231.2'];
const sorted = [...vers].sort(cmpCtx.compareCacheVer);
ok(sorted[sorted.length - 1] === 'ba-assets-v2026.1231.10', `compareCacheVer 應把 .10 排最後，實得 ${sorted[sorted.length - 1]}`);
ok(sorted[0] === 'ba-assets-v2026.1224.0', `compareCacheVer 應把 1224.0 排最前，實得 ${sorted[0]}`);
ok(/pick\.sort\(compareCacheVer\)\[pick\.length - 1\]/.test(swSrc), 'activeName fallback 應以 compareCacheVer 取候選（優先帳本裡有包者）的最新者');
ok(/SHARED_CACHE_NAME = 'ba-assets-shared'/.test(swSrc), 'sw.js 應含固定名 SHARED_CACHE_NAME');
ok(!/names\.filter\(\(n\) => n\.startsWith\(CACHE_PREFIX\) && n !== active\)\s*\n?\s*\.map\(\(n\) => caches\.delete\(n\)\)/.test(swSrc),
  'activate 不得再無條件刪除所有同前綴非作用空間（收編目標必須保留）');
// 突變：舊的字典序 sort().pop() 會錯挑 .9
const lexLast = [...vers].sort().pop();
ok(lexLast === 'ba-assets-v2026.1231.9', '突變基準：字典序會錯挑 .9');

// 2. ba-web.js withMetaLock 併發不遺失更新
const lockMatch = webSrc.match(/let _metaLock[\s\S]*?\n\}/);
ok(!!lockMatch, 'ba-web.js 應含 withMetaLock');
const lockCtx = vm.createContext({ Promise });
vm.runInContext(lockMatch[0], lockCtx);
{
  let store = { core: 'sha0', __files: { core: ['a'] } };
  const read = async () => ({ ...store, __files: { ...store.__files } });
  const write = async (v) => { store = v; };
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const mergeTask = (key, sha, files, ms) => lockCtx.withMetaLock(async () => {
    const cur = await read();
    await delay(ms);
    cur[key] = sha;
    cur.__files = { ...cur.__files, [key]: files };
    await write(cur);
  });
  await Promise.all([
    mergeTask('intro', 'shaI', ['i1'], 25),
    mergeTask('lobby/Arona_home', 'shaA', ['s1'], 5),
  ]);
  ok(store.intro === 'shaI' && store['lobby/Arona_home'] === 'shaA',
    `withMetaLock 下兩筆併發更新應同時保留，實得 ${JSON.stringify(store)}`);
  ok(Array.isArray(store.__files.intro) && Array.isArray(store.__files['lobby/Arona_home']),
    'withMetaLock 下 __files 兩筆皆應保留');
}
// 突變：拿掉鎖會遺失先完成的那筆
{
  let store = { core: 'sha0', __files: { core: ['a'] } };
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const racy = async (key, sha, ms) => {
    const cur = { ...store };
    await delay(ms);
    cur[key] = sha;
    store = cur;
  };
  await Promise.all([racy('intro', 'shaI', 25), racy('lobby/Arona_home', 'shaA', 5)]);
  ok(!(store.intro === 'shaI' && store['lobby/Arona_home'] === 'shaA'),
    '突變：無鎖併發應重現 lost update');
}
ok((webSrc.match(/withMetaLock\(/g) || []).length >= 2, 'ba-web.js ensureAssets 與 ensureLobby 皆應使用 withMetaLock');

// 3. app.js Arona_home_night 隱藏與管理空間合併
ok(/function isHiddenLobbyKey\(k\)\s*\{\s*return k === 'Arona_home_night';\s*\}/.test(appSrc),
  'app.js 應定義 isHiddenLobbyKey');
ok(/k !== 'Arona_home_night'/.test(appSrc), 'homeExportChoices 應保留字面條件以相容既有探針');
ok((appSrc.match(/isHiddenLobbyKey\(/g) || []).length >= 6,
  'isHiddenLobbyKey 應覆蓋 buildSidebarGroups / applyDutyRandom / switchLobby / spaceMissingLobbies / renderSpaceList 兩迴圈');
ok(/key === 'lobby\/Arona_home'[\s\S]{0,180}lobby\/Arona_home_night/.test(appSrc),
  '刪除 lobby/Arona_home 時應連動刪除 lobby/Arona_home_night');

// 4. app.js wpSetVariant 防護
const wpMatch = appSrc.match(/async function wpSetVariant\([\s\S]*?\n\}\nfunction wpAfterFade/);
ok(!!wpMatch, 'app.js 應找到 wpSetVariant 函式');
const wpBody = wpMatch[0];
const iGuard = wpBody.indexOf("wpSpineEntry('Arona_home', next)");
const iAssignVar = wpBody.lastIndexOf('wpVariant = next;');
const iDestroy = wpBody.indexOf('spine.destroy()');
const iLoad = wpBody.indexOf('Assets.load(skelUrl)');
const iEnsure = wpBody.indexOf("ensureLobbyAssets('Arona_home'");
const iCacheRm = wpBody.indexOf('Cache.remove(ck)');
const iFinally = wpBody.indexOf('if (token === wpSwitchTok) fadeOut();');
ok(iGuard > 0 && iGuard < iAssignVar, 'wpSetVariant 應先驗證目標條目才改 wpVariant');
ok(iEnsure > 0 && iEnsure < iLoad, 'wpSetVariant 應在載入骨架前呼叫 ensureLobbyAssets');
ok(iLoad > 0 && iLoad < iAssignVar && iLoad < iDestroy, 'wpSetVariant 應確認載入成功後才改寫 wpVariant／銷毀舊骨架');
ok(iCacheRm > 0 && iDestroy > 0 && iCacheRm > iDestroy, 'wpSetVariant 應清除舊變體 Spine.from 全域 Cache');
ok(iFinally > 0, 'wpSetVariant 應在 finally 以 token 保底 fadeOut');
ok(!/Assets\.unload\([^)]*(?:arona_spr|np0035_spr)/.test(wpBody), 'wpSetVariant 不可卸載共用的 standee 貼圖');

// 5. waitForSwController & ensureReady
ok(/async function waitForSwController\(/.test(appSrc), 'app.js 應抽取 waitForSwController');
ok((appSrc.match(/await waitForSwController\(\)/g) || []).length >= 2,
  'loadBootData 與 loadLobby 皆應呼叫 waitForSwController');
ok(/if \(\(await loadBootData\(\)\) === false\) return;/.test(appSrc),
  'init() 應在 loadBootData 觸發重載後立即 return');
ok(/const r = await window\.ba\.ensureAssets\(\['core', 'meta'\], showP\);\s*if \(r && r\.ok === false\)/.test(appSrc),
  'ensureReady 應檢查 ensureAssets 回傳的 ok === false');

console.log(`arona_web_pack_safety_test: ${pass} pass / 0 fail`);
