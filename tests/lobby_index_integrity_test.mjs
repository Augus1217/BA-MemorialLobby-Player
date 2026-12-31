// 大廳索引完整性回歸探針（2026-12-21）。
//
// 事故：dev 的 assets/data/lobby_index.json 停在 2026-11-19 舊版，Aru_home / Fuuka_home / Momoi_home /
// Wakamo_home / Yuzu_home 五廳只有 scene/bg、沒有本體 skel/atlas → loadLobby 把空 charAssets 丟進
// Spine.from，畫面只跳出「載入 Aru_home 失敗: Cannot read properties of undefined (reading 'length')」。
// 出貨的 meta 包（v2026.1220.1，288 廳）其實是好的；壞的是本地檔。
//
// 這支釘住：
//   1. 索引每一廳都要有本體 skel + atlas（不得只有 scene/bg）
//   2. 本地有 assets/spine/<廳>/ 的廳：索引指到的 skel/atlas/頁貼圖（atlas 檔內列出的頁，相對 atlas 目錄）
//      與 scene/bg 檔都真的存在
//   3. 巢狀 atlas（8 廳：Aru/Fuuka/Momoi/Wakamo/Yuzu + Akari/CH0060/Hoshino）的頁貼圖 unload URL 要跟著
//      atlas 目錄走（unloadLobbyAssets 用真函式跑，不是複製一份）
//   4. 缺 skel/atlas 的索引條目要給明確錯誤訊息（msg.noSpine 五語齊全）
//   5. 突變測試：把頁貼圖 base 改回舊寫法、拿掉守衛 → 必須紅
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const INDEX = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_index.json'), 'utf8'));
const I18N = JSON.parse(fs.readFileSync(path.join(root, 'assets/ui/ui_i18n.json'), 'utf8'));

let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };

// ---- 1. 資料契約：每廳都有本體 skel/atlas ----
{
  const names = Object.keys(INDEX);
  ok(names.length === 287, `索引應有 287 廳（本地已下載的＋2026-12-26 新增 Arona_home＋夜間骨架 Arona_home_night），實際 ${names.length}`);
  const noMain = names.filter(k => !INDEX[k] || typeof INDEX[k].skel !== 'string' || !INDEX[k].skel || typeof INDEX[k].atlas !== 'string' || !INDEX[k].atlas);
  ok(noMain.length === 0, `缺本體 skel/atlas 的廳：${noMain.join(',')}`);
  for (const k of ['Aru_home', 'Fuuka_home', 'Momoi_home', 'Wakamo_home', 'Yuzu_home']) {
    ok(!!INDEX[k]?.skel && !!INDEX[k]?.atlas, `${k} 必須有 skel/atlas（2026-12-21 事故五廳）`);
    ok(!!INDEX[k]?.scene || !!INDEX[k]?.bg, `${k} 的 scene/bg 疊加層不能因為修本體而掉`);
  }
}

// ---- 1b. 兩份本地索引要同步（assets/data/ 與 assets/ 根目錄；app 先讀 data、失敗才退回根目錄） ----
{
  const pRoot = path.join(root, 'assets/lobby_index.json');
  if (fs.existsSync(pRoot)) {
    const ROOT_IDX = JSON.parse(fs.readFileSync(pRoot, 'utf8'));
    ok(JSON.stringify(ROOT_IDX) === JSON.stringify(INDEX), 'assets/lobby_index.json 與 assets/data/lobby_index.json 必須一致（否則退回時拿到舊索引）');
  }
}

// ---- 2. 本地檔案存在性（含巢狀目錄與 atlas 檔內頁清單） ----
{
  const missing = [];
  for (const [k, v] of Object.entries(INDEX)) {
    const base = path.join(root, 'assets/spine', k);
    if (!fs.existsSync(base)) continue;   // 未下載的廳不驗本地檔
    const atlasPath = path.join(base, v.atlas);
    if (!fs.existsSync(path.join(base, v.skel))) missing.push(`${k}:skel=${v.skel}`);
    if (!fs.existsSync(atlasPath)) { missing.push(`${k}:atlas=${v.atlas}`); continue; }
    // 頁貼圖：atlas 檔列出的頁名，相對 atlas 所在目錄
    const atxt = fs.readFileSync(atlasPath, 'utf8').replace(/\r\n/g, '\n');
    const pages = atxt.split('\n').map(s => s.trim()).filter(s => s.endsWith('.png'));
    for (const pg of pages) {
      const pp = path.join(path.dirname(atlasPath), pg);
      if (!fs.existsSync(pp)) missing.push(`${k}:page=${path.relative(base, pp)}`);
    }
    for (const ov of ['scene', 'bg']) {
      if (!v[ov]) continue;
      const sb = path.join(root, 'assets/scene', k);
      if (!fs.existsSync(path.join(sb, v[ov].skel))) missing.push(`${k}:${ov}.skel=${v[ov].skel}`);
      if (!fs.existsSync(path.join(sb, v[ov].atlas))) missing.push(`${k}:${ov}.atlas=${v[ov].atlas}`);
    }
  }
  ok(missing.length === 0, `索引指到的本地檔缺失（前 8）：${missing.slice(0, 8).join(' | ')}`);
}

// ---- 3. unloadLobbyAssets：頁貼圖 URL 跟著 atlas 目錄走（真函式） ----
function grab(name, endMark) {
  const start = src.indexOf(name);
  assert(start > 0, `找不到 ${name}`);
  const end = src.indexOf(endMark, start);
  assert(end > start, `找不到 ${name} 的結尾`);
  return src.slice(start, end);
}
const fnSrc = grab('function unloadLobbyAssets(lobbyName) {', '\n// ---- 匿名使用統計');
const makeUnload = (code, index) => new Function(
  'LOBBY_INDEX', 'TIMELINES', 'assetUrl', 'Assets', 'Cache',
  `${code}\nreturn unloadLobbyAssets;`
)(index, null, (u) => u, {
  cache: { has: () => false },
  unload: (u) => { unloaded.push(u); },
}, { has: () => false, remove: () => {} });
let unloaded = [];
{
  const unload = makeUnload(fnSrc, INDEX);
  unloaded = [];
  unload('Aru_home');
  ok(unloaded.includes('assets/spine/Aru_home/Aru_home/Aru_home.skel'), 'Aru_home skel URL（巢狀）');
  ok(unloaded.includes('assets/spine/Aru_home/Aru_home/Aru_home.atlas'), 'Aru_home atlas URL（巢狀）');
  ok(unloaded.includes('assets/spine/Aru_home/Aru_home/Aru_home.png'), 'Aru_home 頁貼圖 URL 跟著 atlas 目錄（Aru_home/Aru_home.png）');
  ok(unloaded.includes('assets/spine/Aru_home/Aru_home/Aru_home2.png'), 'Aru_home 第二頁');
  ok(!unloaded.includes('assets/spine/Aru_home/Aru_home.png'), '不可再用舊的錯誤頁 URL（少了巢狀目錄）');
  unloaded = [];
  unload('Koharu_home');
  ok(unloaded.includes('assets/spine/Koharu_home/Koharu_home.png'), 'Koharu_home 頁貼圖（頂層 atlas）URL 不變');
  ok(unloaded.includes('assets/spine/Koharu_home/Koharu_home.skel'), 'Koharu_home skel URL 不變');
  // 8 廳巢狀 atlas 全數檢查
  for (const k of ['Fuuka_home', 'Momoi_home', 'Wakamo_home', 'Yuzu_home', 'Akari_home', 'CH0060_home', 'Hoshino_home']) {
    const e = INDEX[k];
    const dir = path.dirname(e.atlas) === '.' ? '' : path.dirname(e.atlas) + '/';
    const want = `assets/spine/${k}/${dir}${e.png[0]}`;
    unloaded = [];
    unload(k);
    ok(unloaded.includes(want), `${k} 頁貼圖 URL 應為 ${want}（實際 ${unloaded.filter(u => u.endsWith('.png')).join(',')}）`);
  }
}

// ---- 3b. 突變測試：把頁貼圖 base 改回 charBase → 必須被殺 ----
{
  const mutated = fnSrc.replace('const pageBase = charBase + dirOf(entry.atlas);', 'const pageBase = charBase;');
  ok(mutated !== fnSrc, '突變字樣必須命中（pageBase 那行）');
  const unload = makeUnload(mutated, INDEX);
  unloaded = [];
  unload('Aru_home');
  ok(!unloaded.includes('assets/spine/Aru_home/Aru_home/Aru_home.png'), '突變體：舊寫法不該再出現正確頁 URL（代表測試能殺它）');
  ok(unloaded.includes('assets/spine/Aru_home/Aru_home.png'), '突變體：舊寫法會產生錯 URL → 本測試會紅');
}

// ---- 4. 缺 skel/atlas 的明確錯誤（loadLobby 守衛＋五語 key） ----
{
  const guard = "if (!entry.skel || !entry.atlas) { nlBusyClear(); showErr(t('msg.noSpine', { name })); return; }";
  ok(src.includes(guard), 'loadLobby 必須有缺 skel/atlas 的守衛（msg.noSpine）');
  for (const lang of ['zh-TW', 'zh-CN', 'ja', 'en', 'ko']) {
    ok(typeof I18N[lang]?.['msg.noSpine'] === 'string' && I18N[lang]['msg.noSpine'].includes('{name}'), `${lang} 的 msg.noSpine 要存在且含 {name}`);
  }
  // 突變：拿掉守衛 → 本測試的字串斷言會紅
  const noGuard = src.replace(guard, '');
  ok(noGuard !== src && !noGuard.includes(guard), '突變：守衛可被移除（測試會抓到）');
}

console.log(`lobby_index_integrity_test: ${pass} pass / 0 fail`);
