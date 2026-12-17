// 工單14 R1：把 13 班 conformance table 的可程式化項目變成斷言。
// 文件會過期；本檔是「規格的執行版」。來源＝
//   ~/BA-Agent-Output13/audit/conformance_table.md（C3/C9/C10/C11/C17）
//   ~/BA-Agent-Output13/spec/spine_render_spec.md（§C.1/§C.2/§C.3/§D.1/§E）
// 檢查項：
//   1. 每個 spine 頁的 shader 家族（讀 spine_page_family.json，277 廳全覆蓋，與 census 對帳）
//   2. official 頁的 keyword：417/418 有 _STRAIGHT_ALPHA_INPUT，chinatsu p2 已知例外（C17）
//   3. bake 對兩家族的分流：mx 頁不做 G2L（C3）
//   4. blend 決策順序：頁材質優先於 slot.blendMode（C9/C10）
//   5. darkTint 預設關（C11）
// 要求（工單）：先對「修好之前」的程式跑一次確認 FAIL，再對修好後跑 PASS。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const assetsRoot = path.join(root, '..', 'BA-MemorialLobby-Assets');

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

// 2026-11-17：BA-Agent-Output* 工單產物搬進 ~/BA-Agent-Archive/（ba-agent-archive-move），
// census 路徑改為「原位優先、Archive 後備」兩段查找。
const censusPath = [
  path.join(root, '..', 'BA-Agent-Output13', 'data', 'spine_material_census.json'),
  path.join(root, '..', 'BA-Agent-Archive', 'BA-Agent-Output13', 'data', 'spine_material_census.json'),
].find((p) => fs.existsSync(p));

// ============ 檢查 1：每個 spine 頁的 shader 家族 ============
{
  const fam = JSON.parse(fs.readFileSync(path.join(assetsRoot, 'data', 'spine_page_family.json'), 'utf8'));
  ok(Boolean(censusPath), 'spine_material_census.json 應存在（原位或 Archive）');
  const census = JSON.parse(fs.readFileSync(censusPath, 'utf8'));
  ok(Object.keys(fam.lobbies).length === Object.keys(census).length,
    `頁家族表應覆蓋 census 全部 ${Object.keys(census).length} 廳`);
  let pagesCensus = 0, pagesFam = 0, missing = [];
  for (const [lobby, v] of Object.entries(census)) {
    pagesCensus += v.pages.length;
    pagesFam += Object.keys(fam.lobbies[lobby].pages).length;
    if (v.pages.length !== Object.keys(fam.lobbies[lobby].pages).length) missing.push(lobby);
  }
  ok(pagesCensus === pagesFam && missing.length === 0,
    `每廳頁數應與 census 一致（${pagesCensus} vs ${pagesFam}；不符廳：${missing.slice(0, 3)}）`);
  const c = fam._meta.counts;
  ok(c.official_pages === 418 && c.mx_pages === 268 && c.multiply_pages === 2,
    '家族計數應為 official=418/mx=268/multiply=2（spec §D.4：417+1+258+10+2）');
  ok(fam.lobbies.fuuka_home.mixed === true, 'fuuka 混用廳（同廳兩家族）應被表達');
}

// ============ 檢查 2：official 頁的 keyword（C17） ============
{
  const census = JSON.parse(fs.readFileSync(censusPath, 'utf8'));
  const withKw = [], withoutKw = [];
  for (const [lobby, v] of Object.entries(census)) {
    for (const pg of v.pages) {
      if (pg.shader !== 'Spine/Skeleton') continue;
      ((pg.keywords || []).includes('_STRAIGHT_ALPHA_INPUT') ? withKw : withoutKw)
        .push(`${lobby}/${pg.material_name}`);
    }
  }
  ok(withKw.length === 417, `official 頁應有 417 頁開 _STRAIGHT_ALPHA_INPUT，實得 ${withKw.length}`);
  ok(withoutKw.length === 1 && withoutKw[0] === 'chinatsu_home/Chinatsu_home_Chinatsu_home_2',
    `無 keyword 的 official 頁應恰為 chinatsu p2 已知例外（C17/S1），實得 ${JSON.stringify(withoutKw)}`);
}

// ============ 檢查 3：bake 對兩家族的分流（C3） ============
{
  const g2lDef = /const GAMMA_TO_LINEAR = \((x)\) => [^\n]+;/.exec(app);
  const packStart = app.indexOf('function packSpineSlotColor(');
  const packEnd = app.indexOf('if (HDR_MODE && !/(?:^|[?&])vcg2l=0/', packStart);
  assert(packStart > 0 && packEnd > packStart, '找不到 packSpineSlotColor（C3 分流應存在）');
  const pack = new Function(`${g2lDef[0]}\n${app.slice(packStart, packEnd)}\nreturn packSpineSlotColor;`)();
  const tint = { r: 0.5, g: 0.5, b: 0.5, a: 1 };
  const off = pack(tint, 0xFFFFFF, 1, 'official', true) & 0xFF;
  const mx = pack(tint, 0xFFFFFF, 1, 'mx', true) & 0xFF;
  ok(off === Math.round(0.21391 * 255), `official 頁應 G2L（0.5→${Math.round(0.21391 * 255)}），實得 ${off}`);
  ok(mx === Math.round(0.5 * 255), `mx 頁應直通（0.5→${Math.round(0.5 * 255)}），實得 ${mx}`);
  ok(mx !== off, '兩家族對同一 tint 應輸出不同乘數（t=0.5 時 mx 比 official 亮，比值≈1/0.43）');
  // 資料檔的分流面：MX-only 廳（default_family=mx）應有 97 個（非 mixed）
  const fam = JSON.parse(fs.readFileSync(path.join(assetsRoot, 'data', 'spine_page_family.json'), 'utf8'));
  const mxOnly = Object.values(fam.lobbies).filter((l) => l.default_family === 'mx' && !l.mixed).length;
  ok(mxOnly === 97, `MX-only 廳應 97（＋fuuka 混用＝98），實得 ${mxOnly}`);
}

// ============ 檢查 4：blend 決策順序——頁材質優先於 slot.blendMode（C9/C10） ============
{
  const ovStart = app.indexOf('function pageConformanceOverride(');
  const ovEnd = app.indexOf('function packSpineSlotColor(', ovStart);
  assert(ovStart > 0 && ovEnd > ovStart, '找不到 pageConformanceOverride（blend 覆蓋應存在）');
  // 且 patch 必須接在 setData 呼叫鏈上（SpinePipe 打包點）
  ok(/BatchableSpineSlot\.prototype\.setData = function/.test(app.slice(ovEnd)),
    'override 必須掛在 BatchableSpineSlot.setData（逐 slot 打包點）');
  const fam = JSON.parse(fs.readFileSync(path.join(assetsRoot, 'data', 'spine_page_family.json'), 'utf8'));
  const pco = new Function('PAGE_FAMILY_CACHE', '_pageFamLogOnce', 'log',
    `${app.slice(ovStart, ovEnd)}\nreturn pageConformanceOverride;`)(fam.lobbies, new Set(), () => {});
  const mk = (lobby, slotIndex, pageName) => ({
    __baLobby: lobby,
    skeleton: { slots: Object.assign(new Array(slotIndex + 1).fill(null), {
      [slotIndex]: { attachment: { region: { page: { name: pageName } } } } }) },
  });
  // C9：slot.blendMode=normal（0）＋頁=multiply ⇒ 覆蓋為 multiply（頁材質優先）
  const aru = pco(mk('aru_home', 110, 'Aru_home3.png'), { id: '110-Multiply' }, 'normal');
  ok(aru.blendMode === 'multiply', `C9：aru p3 blendMode=0 應被頁材質覆蓋為 multiply，實得 ${aru.blendMode}`);
  // C10：slot.blendMode=screen（3）＋廳無 screen 材質 ⇒ 退 normal（頁材質＝One/OMISA）
  const c163 = pco(mk('ch0163_home', 5, 'CH0163_home.png'), { id: '5-light_01' }, 'screen');
  ok(c163.blendMode === 'normal', `C10：ch0163 screen 槽應退 normal，實得 ${c163.blendMode}`);
  // C10 例外：ch0166 有 screen 材質（blendModeMaterials screenMaterials_count=1）→ 維持 screen
  const c166 = pco(mk('ch0166_home', 3, 'CH0166_home.png'), { id: '3-glow' }, 'screen');
  ok(c166.blendMode === 'screen', `C10 例外：ch0166 應維持 screen，實得 ${c166.blendMode}`);
}

// ============ 檢查 5：darkTint 預設關（C11） ============
{
  const fromCalls = app.match(/Spine\.from\(\{[^}]*\}\)/g) || [];
  ok(fromCalls.length >= 3, `應找到全部 Spine.from 呼叫（實得 ${fromCalls.length} 處）`);
  const missing = fromCalls.filter((c) => !/darkTint:\s*DARK_TINT_MODE/.test(c));
  ok(missing.length === 0, `所有 Spine.from 都應傳 darkTint: DARK_TINT_MODE（漏：${missing.length} 處）`);
  const def = /const DARK_TINT_MODE = ([^\n]+);/.exec(app);
  ok(def && /=on\//.test(def[1]) && /:\s*false\s*$/.test(def[1]),
    'DARK_TINT_MODE 預設分支必須是 false（darkTint=on 僅 A/B 對照用）');
  // darkTint=false ⇒ dark 槽走 default batcher（light 直乘），與遊戲「忽略 darkColor」一致
  const spinePixi = fs.readFileSync(
    path.join(root, 'node_modules/@esotericsoftware/spine-pixi-v8/dist/Spine.js'), 'utf8');
  ok(/options\?\.darkTint === undefined\s*\?\s*this\.skeleton\.slots\.some/.test(spinePixi),
    'spine-pixi 自動偵測存在（undefined 才觸發）——預設傳 false 即繞過');
}

console.log(`spine_spec_conformance_test: ${pass} 斷言通過（conformance table 可程式化項全數機器可判）`);
