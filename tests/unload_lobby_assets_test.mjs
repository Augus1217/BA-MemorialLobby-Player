// unload_lobby_assets_test.mjs — 拆廳卸載的鍵必須與載入的鍵一致（打包版重訪大廳畫面空白案）
//   node tests/unload_lobby_assets_test.mjs
// 迴歸重點（2026-12-20，發 Release 前本機實打包抓到）：打包版的資源 URL 帶協議（app://…），
// Pixi Loader.load／unload 都以 path.toAbsolute(url) 當快取鍵；它對帶協議的 URL 原樣當鍵、
// 不會消掉「./」。lobby_index 的 skel／atlas 是「./X.skel」這種寫法，載入端原樣用，
// 舊的 unloadLobbyAssets 卻先去掉「./」再卸載 → 鍵對不上 → Assets.unload 靜默 no-op →
// 舊 atlas（頁貼圖已被 destroyTextures 銷毀）留在快取裡 → 重訪時 Spine.from 沿用它 →
// 渲染第一個可見 slot 就拋「reading 'alphaMode' of null」→ Pixi ticker 永久停止 → 畫面停在白閃。
// dev／網頁版是相對路徑，toAbsolute 走 join()→normalize()，兩種寫法同鍵，所以只有打包版出事。
//
// A. 用 Pixi 真實的 path 函式當鍵規則，跑 app.js 切出來的「真正的」unloadLobbyAssets：
//    卸載後，載入端用的那幾個 URL 都必須已經離開快取（下次 Assets.load 會是全新載入）。
// B. 對照組：dev／網頁版（相對路徑）新舊寫法都過——記錄「為什麼 dev 看不到這個 bug」。
// C. ensureLiveAtlas：atlas 快取是舊的（頁或 region 貼圖已死）→ 用同一個 URL 字串硬卸載再重載。
// D. 突變測試：push 改回舊寫法 → A 必須紅；只卸載原始寫法（頁貼圖漏掉）→ 必須紅；突變沒命中也要紅。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log(`  OK ${m}`); };
const bad = (m) => { fail++; console.log(`  FAIL ${m}`); };
const expect = (cond, good, msg) => (cond ? ok(good) : bad(msg));

const { path: pixiPath } = await import(pathToFileURL(path.join(ROOT, 'node_modules/pixi.js/lib/utils/path.mjs')).href);
const BASE = 'http://127.0.0.1:5173/';   // toAbsolute 只有相對路徑才需要 base
const keyOf = (url) => pixiPath.toAbsolute(url, BASE);

const src = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
function fnBody(source, name) {
  let i = source.indexOf(`async function ${name}(`);
  if (i < 0) i = source.indexOf(`function ${name}(`);
  if (i < 0) return null;
  const j = source.indexOf('{', i);
  let depth = 0, k = j;
  for (; k < source.length; k++) {
    if (source[k] === '{') depth++;
    else if (source[k] === '}') { depth--; if (!depth) break; }
  }
  return source.slice(i, k + 1);
}
const FN_UNLOAD = fnBody(src, 'unloadLobbyAssets');
const FN_LIVE = fnBody(src, 'ensureLiveAtlas');
if (!FN_UNLOAD) { console.log('  FAIL app.js 找不到 function unloadLobbyAssets('); process.exit(1); }

// ---- 推導 push 區塊（用括號配對，不用易碎的 regex）----
const PUSH_HEAD = 'const push = (rel, base) => {';
const pushBlockOf = (fnSrc) => {
  const i = fnSrc.indexOf(PUSH_HEAD);
  if (i < 0) return null;
  const j = fnSrc.indexOf('{', i);
  let depth = 0, k = j;
  for (; k < fnSrc.length; k++) {
    if (fnSrc[k] === '{') depth++;
    else if (fnSrc[k] === '}') { depth--; if (!depth) break; }
  }
  return fnSrc.slice(i, k + 2);   // 含結尾「};」
};
const NEW_PUSH = pushBlockOf(FN_UNLOAD);
const OLD_PUSH = "const push = (rel, base) => { if (rel) urls.push(assetUrl(base + rel.replace(/^\\.\\//, ''))); };";
const RAW_ONLY_PUSH = 'const push = (rel, base) => { if (rel) urls.push(assetUrl(base + rel)); };';

const LOBBY = 'Asuna_home';
// 照載入端的寫法把資產放進假的 Assets 快取。鍵規則＝真正的 path.toAbsolute；
// 頁貼圖的 URL 照 spine-pixi atlasLoader.parse 的算法（dirname + 頁名 → path.normalize）。
function simulate(prod, unloadSrc, entry) {
  const assetUrl = (p) => (prod ? 'app://' + p : p);
  const cache = new Map();        // key → { url, kind }
  const spineCache = new Set();
  const log = [];
  const load = (url, kind) => { cache.set(keyOf(url), { url, kind }); return url; };
  // Assets.load 會以「呼叫時的原始字串」寫進全域 Cache（Assets._mapLoadToResolve → Cache.set([src, ...alias])）；
  // 頁貼圖是 atlas 解析器內部用 loader.load 載入的，不經過這層。
  const assetsCache = new Set();
  const Assets = {
    load: async (url) => { assetsCache.add(url); return load(url, 'blob'); },
    cache: { has: (url) => assetsCache.has(url) },
    // Loader.unload 的語意：找到快取項目才卸載；找不到就靜默結束（本 bug 的形狀）
    unload: async (url) => { const k = keyOf(url); if (cache.has(k)) cache.delete(k); else log.push('unload-miss:' + url); },
    get: (url) => cache.get(keyOf(url)),
  };
  const Cache = { has: (k) => spineCache.has(k), remove: (k) => spineCache.delete(k) };
  const d = (p) => pixiPath.dirname(p);
  const pageUrl = (atlasSrc, pageName) => pixiPath.normalize([...(d(atlasSrc).endsWith('/') ? d(atlasSrc) : d(atlasSrc) + '/').split(pixiPath.sep), pageName].join(pixiPath.sep));
  const base = `assets/spine/${LOBBY}/`;
  const skelUrl = assetUrl(base + entry.skel); assetsCache.add(skelUrl); load(skelUrl, 'skel');
  const atlasUrl = assetUrl(base + entry.atlas); assetsCache.add(atlasUrl); load(atlasUrl, 'atlas');
  const pageUrls = (entry.png || []).map((p) => load(pageUrl(atlasUrl, p.replace(/^\.\//, '')), 'page'));
  const sceneUrls = [], bgUrls = [];
  const viaAssetsLoad = (u, kind) => { assetsCache.add(u); return load(u, kind); };
  if (entry.scene) for (const k of ['skel', 'atlas']) sceneUrls.push(viaAssetsLoad(assetUrl(`assets/scene/${LOBBY}/` + entry.scene[k]), 'scene-' + k));
  if (entry.bg) for (const k of ['skel', 'atlas']) bgUrls.push(viaAssetsLoad(assetUrl(`assets/scene/${LOBBY}/` + entry.bg[k]), 'bg-' + k));
  spineCache.add(`${skelUrl}-${atlasUrl}-1`);
  const api = new Function('Assets', 'Cache', 'LOBBY_INDEX', 'TIMELINES', 'assetUrl', 'log',
    `${unloadSrc}\nreturn { unloadLobbyAssets };`)(Assets, Cache, { [LOBBY]: entry }, {}, assetUrl, (m) => log.push(m));
  return { api, cache, spineCache, log, skelUrl, atlasUrl, pageUrls, sceneUrls, bgUrls };
}
const leftIn = (world, urls) => urls.filter((u) => world.cache.has(keyOf(u)));
const BASIC = { skel: './Asuna_home.skel', atlas: './Asuna_home.atlas', png: ['./Asuna_home.png'] };
const WITH_SCENE = { ...BASIC, scene: { skel: './Asuna_Scene.skel', atlas: './Asuna_Scene.atlas', png: [] }, bg: { skel: './Asuna_BG.skel', atlas: './Asuna_BG.atlas', png: [] } };

console.log('[A] 打包版（app:// 絕對 URL）：卸載後載入端用的 URL 都必須離開快取');
{
  // 前提檢查：這支探針的鍵規則確實會區分「./」——否則它量不到東西
  expect(keyOf('app://a/./b.atlas') !== keyOf('app://a/b.atlas'), '前提：帶協議的 URL，toAbsolute 不會消掉「./」（兩種寫法是不同的鍵）', '前提失效：toAbsolute 竟然正規化了帶協議的 URL（Pixi 行為已變，這支探針要重寫）');
  const w = simulate(true, FN_UNLOAD, BASIC);
  w.api.unloadLobbyAssets(LOBBY);
  const left = leftIn(w, [w.skelUrl, w.atlasUrl, ...w.pageUrls]);
  expect(left.length === 0, `skel／atlas／頁貼圖全部離開快取（殘留 ${left.length}）`, `拆廳後仍留在快取裡（下次重訪會沿用舊 atlas）：${left.join(' , ')}`);
  expect(!w.spineCache.has(`${w.skelUrl}-${w.atlasUrl}-1`), 'spine 全域 SkeletonData 快取鍵已清', 'spine 全域快取鍵沒清');
  // 兩種寫法都卸載 ⇒ 其中一種本來就不在快取裡（ Loader.unload 靜默結束），這是預期行為：
  // 判準是「載入端的 URL 都離開快取」（上面那條），不是「不能有 unload-miss」。
  expect(w.log.filter((l) => l.startsWith('unload-miss:')).length === 2, `對不在快取裡的寫法呼叫 unload＝靜默結束（2 筆：去掉「./」的 skel／atlas），不拋錯`, `unload-miss 筆數不是 2（${w.log.filter((l) => l.startsWith('unload-miss:')).length}）`);
  expect(!w.log.some((l) => /\.\/Asuna_home\.png$/.test(l)), '原始寫法的頁貼圖不呼 unload（它從未進 Assets 快取，呼了只會多一梆「was not found in the Cache」警告）', '對原始寫法的頁貼圖呼了 unload（會多出警告）');
}
console.log('[A2] 打包版：含 scene／bg 的廳同樣全清');
{
  const w = simulate(true, FN_UNLOAD, WITH_SCENE);
  w.api.unloadLobbyAssets(LOBBY);
  const left = leftIn(w, [w.skelUrl, w.atlasUrl, ...w.pageUrls, ...w.sceneUrls, ...w.bgUrls]);
  expect(left.length === 0, `scene／bg 的 skel／atlas 也離開快取（殘留 ${left.length}）`, `scene／bg 仍留在快取裡：${left.join(' , ')}`);
}
console.log('[B] dev／網頁版（相對路徑）：新舊寫法都會過——這就是 dev 看不到這個 bug 的原因');
{
  expect(keyOf('a/./b.atlas') === keyOf('a/b.atlas'), '前提：相對路徑經 join()→normalize()，「./」被消掉（兩種寫法同鍵）', '前提失效：相對路徑的「./」沒有被正規化');
  const wNew = simulate(false, FN_UNLOAD, BASIC);
  wNew.api.unloadLobbyAssets(LOBBY);
  expect(leftIn(wNew, [wNew.skelUrl, wNew.atlasUrl, ...wNew.pageUrls]).length === 0, '新寫法：dev 卸載後無殘留', '新寫法在 dev 反而漏卸載');
  if (NEW_PUSH) {
    const wOld = simulate(false, FN_UNLOAD.replace(NEW_PUSH, OLD_PUSH), BASIC);
    wOld.api.unloadLobbyAssets(LOBBY);
    expect(leftIn(wOld, [wOld.skelUrl, wOld.atlasUrl, ...wOld.pageUrls]).length === 0, '舊寫法：dev 也清得乾淨（所以這個 bug 在 dev 重現不了）', '探針自身問題：dev 對照組的舊寫法沒有過');
  }
}
console.log('[C] ensureLiveAtlas：建立 spine 前驗活 atlas 快取');
{
  expect(!!FN_LIVE, 'app.js 有 ensureLiveAtlas', 'app.js 沒有 ensureLiveAtlas（已改寫，請更新探針）');
  if (FN_LIVE) {
    const tex = (how) => ({ destroyed: how === 'destroyed', _source: how === 'null' ? null : { destroyed: how === 'source' }, get source() { return this._source; } });
    const U = 'app://assets/spine/Asuna_home/./Asuna_home.atlas';
    const run = async (atlas, fnSrc = FN_LIVE, url = U) => {
      const calls = [];
      const Assets = { get: () => atlas, unload: async (u) => { calls.push('unload:' + u); }, load: async (u) => { calls.push('load:' + u); } };
      const f = new Function('Assets', 'log', `${fnSrc}\nreturn ensureLiveAtlas;`)(Assets, () => {});
      await f(url);
      return calls;
    };
    const RELOAD = `unload:${U}|load:${U}`;
    expect((await run({ pages: [{ texture: tex('alive') }], regions: [{ texture: tex('alive') }] })).length === 0, '活的 atlas → 不動', '活的 atlas 卻被重載');
    expect((await run({ pages: [{ texture: tex('source') }], regions: [] })).join('|') === RELOAD, '頁貼圖的 source 已銷毀 → 用「載入時的同一個 URL 字串」硬卸載再重載', '頁貼圖已死卻沒有正確重載');
    expect((await run({ pages: [{ texture: tex('alive') }], regions: [{ texture: tex('null') }] })).join('|') === RELOAD, 'region 貼圖 _source 為 null（批次管線實際讀到的死法）→ 重載', 'region 貼圖已死卻沒有重載');
    expect((await run({ pages: [{ texture: tex('destroyed') }], regions: [] })).join('|') === RELOAD, '頁貼圖 destroyed → 重載', '頁貼圖 destroyed 卻沒重載');
    expect((await run({ pages: [{ texture: null }], regions: [] })).join('|') === RELOAD, '頁貼圖為 null → 重載', '頁貼圖 null 卻沒重載');
    expect((await run({ pages: [], regions: [] })).length === 0, '沒有頁（空 atlas／非 atlas）→ 不動', '空 atlas 卻被重載');
    expect((await run(null)).length === 0, 'Assets.get 拿不到 → 不動', '拿不到 atlas 卻做事');
    expect((await run({}, FN_LIVE, '')).length === 0, '沒給 URL → 不動', '沒給 URL 卻做事');
    expect((await run({})).length === 0, 'atlas 沒有 pages 陣列 → 不動', 'atlas 沒有 pages 卻做事');
    // 呼叫點：loadLobby 在 Assets.load 之後、Spine.from 之前呼它
    const loadLobby = fnBody(src, 'loadLobby');
    const iLoad = loadLobby.indexOf('await Promise.all(charAssets.map(a => Assets.load(a)));');
    const iLive = loadLobby.indexOf('await ensureLiveAtlas(charAssets[1]);');
    const iFrom = loadLobby.indexOf('spine = Spine.from(');
    expect(iLoad >= 0 && iLive > iLoad && iFrom > iLive, 'loadLobby：Assets.load → ensureLiveAtlas → Spine.from 的順序正確', `loadLobby 呼叫順序不對或缺失（load=${iLoad} live=${iLive} from=${iFrom}）`);
    // 突變：拿掉 region 檢查 → region 死的案例必須漏接
    const NEEDLE = " && !(atlas.regions || []).some((r) => dead(r.texture))";
    const hit = FN_LIVE.includes(NEEDLE);
    expect(hit, '突變有命中：拿掉 region 檢查', '突變字樣沒命中（ensureLiveAtlas 已改寫，請更新突變樣本）');
    if (hit) expect((await run({ pages: [{ texture: tex('alive') }], regions: [{ texture: tex('null') }] }, FN_LIVE.replace(NEEDLE, ''))).length === 0, '拿掉 region 檢查 → region 死的案例漏接（突變被殺）', '拿掉 region 檢查後探針仍通過（探針不靈敏）');
  }
}
console.log('[D] 突變測試（unloadLobbyAssets 的 push）');
{
  expect(!!NEW_PUSH, '找到新版 push 區塊', '找不到新版 push 區塊（程式已改寫，請更新突變樣本）');
  if (NEW_PUSH) {
    expect(NEW_PUSH.includes('assetUrl(base + stripped)') && NEW_PUSH.includes('assetUrl(base + rel)') && /Assets\.cache\?\.has/.test(NEW_PUSH), '新版 push：去掉「./」的寫法一律卸載；原始寫法只在它真的在 Assets 快取裡時卸載', '新版 push 的寫法不符（請更新探針）');
    const wOld = simulate(true, FN_UNLOAD.replace(NEW_PUSH, OLD_PUSH), BASIC);
    wOld.api.unloadLobbyAssets(LOBBY);
    const left = leftIn(wOld, [wOld.skelUrl, wOld.atlasUrl]);
    expect(left.length === 2, `舊寫法在打包版：skel／atlas 留在快取裡（殘留 ${left.length}，應為 2）＝事故原狀重現`, `舊寫法竟然清乾淨了（殘留 ${left.length}）——探針沒有還原事故`);
    expect(leftIn(wOld, wOld.pageUrls).length === 0, '舊寫法：頁貼圖有被清掉（與實測「只有 atlas／skel 留下來」一致）', '舊寫法連頁貼圖都沒清（與實測不符，探針的頁貼圖鍵算法有誤）');
    expect(wOld.log.filter((l) => l.startsWith('unload-miss:')).length === 2, '舊寫法：skel／atlas 兩次 unload 找不到快取項目（靜默 no-op）', `舊寫法的 unload-miss 筆數不是 2（${wOld.log.filter((l) => l.startsWith('unload-miss:')).length}）`);
    const wRaw = simulate(true, FN_UNLOAD.replace(NEW_PUSH, RAW_ONLY_PUSH), BASIC);
    wRaw.api.unloadLobbyAssets(LOBBY);
    expect(leftIn(wRaw, wRaw.pageUrls).length === 1, '只卸載原始寫法 → 頁貼圖（正規化鍵）漏掉', '只卸載原始寫法竟然連頁貼圖都清掉了（探針不靈敏）');
  }
}

console.log(`unload_lobby_assets_test: ${pass} pass / ${fail} fail`);
process.exit(fail ? 1 : 0);
