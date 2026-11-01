// 工單14 F2（C9）＋F3（C10）行為測試：blend 決策「頁材質優先於 slot.blendMode」。
// 規格：conformance_table.md C9（aru slot[110] blendMode=0 但頁3 材質＝PMA Multiply
// → 遊戲按頁材質渲染乘法，MeshGenerator.cs:390-408）；C10（遊戲無 PMA Screen 材質可指派
// ⇒ blendMode=3 槽按頁材質＝normal One/OMISA 渲染；全庫僅 ch0166 有 screen 材質）。
// 做法：從 renderer/app.js 抽出 pageConformanceOverride()（setData patch 與測試共用同一實作），
// 對 aru p3／ch0163／hiyori／ch0166／hina 斷言 blend 覆蓋結果。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

const ovStart = app.indexOf('function pageConformanceOverride(');
const ovEnd = app.indexOf('function packSpineSlotColor(', ovStart);
assert(ovStart > 0 && ovEnd > ovStart, '找不到 pageConformanceOverride 函式');

// 真資料檔（與線上同一份）
const fam = JSON.parse(fs.readFileSync(
  path.join(root, '..', 'BA-MemorialLobby-Assets', 'data', 'spine_page_family.json'), 'utf8'));
const CACHE = fam.lobbies;

// 外部依賴以參數注入：PAGE_FAMILY_CACHE（真資料檔）、_pageFamLogOnce、log
const pageConformanceOverride = new Function(
  'PAGE_FAMILY_CACHE', '_pageFamLogOnce', 'log',
  `${app.slice(ovStart, ovEnd)}\nreturn pageConformanceOverride;`,
)(CACHE, new Set(), () => {});

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

// 造假 spine／cacheData（與 spine-pixi 結構同形：cacheData.id = "<slotIndex>-<attachment.name>"）
const mk = (lobby, slotIndex, pageName) => ({
  __baLobby: lobby,
  skeleton: {
    slots: Object.assign(new Array(slotIndex + 1).fill(null), {
      [slotIndex]: { attachment: { region: { page: { name: pageName } } } },
    }),
  },
});
const cd = (id) => ({ id });

// ---- F2（C9）：aru slot[110]「Multiply」blendMode=0（normal），頁 Aru_home3.png＝PMA Multiply ----
{
  const spine = mk('aru_home', 110, 'Aru_home3.png');
  const r = pageConformanceOverride(spine, cd('110-Multiply'), 'normal');
  ok(r.blendMode === 'multiply', `aru p3 槽 blendMode=0 應被頁材質覆蓋為 multiply，實得 ${r.blendMode}`);
  ok(r.fam === 'multiply', '頁家族應判定為 multiply');
  // 同 slot 換到頁 1（official）：blend 回歸 slot.blendMode（normal 不變）
  const spine1 = mk('aru_home', 110, 'Aru_home.png');
  const r1 = pageConformanceOverride(spine1, cd('110-Body'), 'normal');
  ok(r1.blendMode === 'normal' && r1.fam === 'official', 'aru 頁1 槽不受 p3 頁材質影響');
  // hina：slot blendMode=2（multiply）＋頁3 材質＝PMA Multiply → 仍 multiply（C8 不回歸）
  const hina = mk('hina_home', 135, 'Hina_home3.png');
  const rh = pageConformanceOverride(hina, cd('135-x'), 'multiply');
  ok(rh.blendMode === 'multiply', 'hina p3（blendMode=2＋multiply 頁）維持 multiply');
}

// ---- F3（C10）：ch0163 light_01／hiyori R_eye_ligth_02 blendMode=3（screen）→ 遊戲按頁材質＝normal ----
{
  const c163 = mk('ch0163_home', 5, 'CH0163_home.png');
  const r = pageConformanceOverride(c163, cd('5-light_01'), 'screen');
  ok(r.blendMode === 'normal', `ch0163 screen 槽應退回 normal（無 screen 材質），實得 ${r.blendMode}`);
  const hyr = mk('hiyori_home', 8, 'hiyori_home.png');
  const r2 = pageConformanceOverride(hyr, cd('8-R_eye_ligth_02'), 'screen');
  ok(r2.blendMode === 'normal', `hiyori screen 槽應退回 normal，實得 ${r2.blendMode}`);
  // 例外：ch0166 是全庫唯一 screen 材質廳（blendModeMaterials screenMaterials_count=1）→ 維持 screen
  const c166 = mk('ch0166_home', 3, 'CH0166_home.png');
  const r3 = pageConformanceOverride(c166, cd('3-glow'), 'screen');
  ok(r3.blendMode === 'screen', `ch0166 screen 槽應維持 screen（有材質可指派），實得 ${r3.blendMode}`);
  // screen 材質廳的 normal 槽不受影響
  const r4 = pageConformanceOverride(c166, cd('3-body'), 'normal');
  ok(r4.blendMode === 'normal', 'ch0166 normal 槽不受影響');
}

// ---- 資料檔一致性（防呆：測試與線上同一份表）----
{
  ok(CACHE.aru_home.pages['Aru_home3.png'] === 'multiply', '資料檔 aru p3=multiply');
  ok(CACHE.ch0163_home.screen_material === false && CACHE.hiyori_home.screen_material === false,
    '資料檔 ch0163/hiyori 無 screen 材質');
  ok(CACHE.ch0166_home.screen_material === true, '資料檔 ch0166 有 screen 材質');
}

// ---- memo 一致性：同 cacheData 第二次呼叫結果相同（走 __baFam memo）----
{
  const spine = mk('aru_home', 110, 'Aru_home3.png');
  const c = cd('110-Multiply');
  const a = pageConformanceOverride(spine, c, 'normal');
  const b = pageConformanceOverride(spine, c, 'normal');
  ok(a.blendMode === b.blendMode && a.fam === b.fam, 'memo 前後結果一致');
}

// ---- 查不到頁家族（未標記 __baLobby 的 spine）：blend 不覆蓋、fam=null（保守 G2L）----
{
  const r = pageConformanceOverride({}, cd('0-x'), 'screen');
  ok(r.blendMode === 'screen' && r.fam === null, '未標記 spine 不覆蓋 blend（保守）');
}

console.log(`page_material_blend_test: ${pass} 斷言通過`);
