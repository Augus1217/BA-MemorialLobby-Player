// 工單14 F1（C3）迴歸測試：MX 頁頂點色不做 G2L。
// 規格：spec/spine_render_spec.md §C.1/§C.2（official 頁 PMAGammaToTargetSpace 三項式、
// MX 頁 `vs_COLOR0 = in_COLOR0` 直通）；audit/conformance_table.md C3。
// 做法：從 renderer/app.js 抽出打包核心 packSpineSlotColor()（getter 與測試共用同一實作），
// 對 official/mx 兩家族斷言 t=0.5（G2L(0.5)≈0.214 vs 0.5）與 t=1.0（兩者相同），
// 並斷言 data/spine_page_family.json 覆蓋 277 廳、fuuka 同廳兩家族。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

// ---- 抽取 GAMMA_TO_LINEAR（app.js 常數箭頭函式，單行）----
const g2lDef = /const GAMMA_TO_LINEAR = \((x)\) => [^\n]+;/.exec(app);
assert(g2lDef, '找不到 GAMMA_TO_LINEAR 定義');

// ---- 抽取 packSpineSlotColor（函式宣告起，到 if (HDR_MODE 區塊止）----
const packStart = app.indexOf('function packSpineSlotColor(');
const packEnd = app.indexOf('if (HDR_MODE && !/(?:^|[?&])vcg2l=0/', packStart);
assert(packStart > 0 && packEnd > packStart, '找不到 packSpineSlotColor 函式');
const packSpineSlotColor = new Function(
  `${g2lDef[0]}\n${app.slice(packStart, packEnd)}\nreturn packSpineSlotColor;`,
)();   // 函式體內含源碼自帶的 GAMMA_TO_LINEAR 定義（slice 起點在其後，故補上）

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };
const chan = (abgr) => ({ r: abgr & 0xFF, g: (abgr >> 8) & 0xFF, b: (abgr >> 16) & 0xFF, a: (abgr >>> 24) & 0xFF });

// sRGB 標準傳遞函數（與 app.js GAMMA_TO_LINEAR 同式），用來算期望值
const srgb = (x) => (x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4));

// ---- 1. t=0.5：official 應輸出 G2L(0.5)≈0.214，mx 應輸出 0.5 ----
const tint = { r: 0.5, g: 0.5, b: 0.5, a: 1 };
{
  const off = chan(packSpineSlotColor(tint, 0xFFFFFF, 1, 'official', true));
  const mx = chan(packSpineSlotColor(tint, 0xFFFFFF, 1, 'mx', true));
  const expG2L = Math.round(srgb(0.5) * 255);        // 0.21391…×255 ≈ 55
  const expRaw = Math.round(0.5 * 255);              // 128
  ok(off.r === expG2L, `official 頁 t=0.5 應為 G2L(0.5)×255=${expG2L}（≈0.214），實得 ${off.r}`);
  ok(mx.r === expRaw, `mx 頁 t=0.5 應直通 0.5×255=${expRaw}，實得 ${mx.r}`);
  ok(mx.r / off.r > 2, `mx(=${mx.r}) 應明顯亮於 official(=${off.r})（比值 ${((mx.r / off.r)).toFixed(3)} ≈ 1/0.43）`);
  ok(off.a === 255 && mx.a === 255, 'alpha 通道兩家族同為 255');
}
// ---- 2. t=1.0（白）：兩者相同 ----
{
  const white = { r: 1, g: 1, b: 1, a: 1 };
  const off = packSpineSlotColor(white, 0xFFFFFF, 1, 'official', true);
  const mx = packSpineSlotColor(white, 0xFFFFFF, 1, 'mx', true);
  ok(off === mx && (off & 0xFF) === 255, `t=1.0 兩家族應同為 255（off=${(off & 0xFF)}, mx=${(mx & 0xFF)}）`);
}
// ---- 3. multiply 頁與未知家族走 G2L（§C.3：PMA Multiply 頂點色同樣有 G2L；null＝保守退 official）----
{
  const offM = chan(packSpineSlotColor(tint, 0xFFFFFF, 1, 'multiply', true));
  const offN = chan(packSpineSlotColor(tint, 0xFFFFFF, 1, null, true));
  ok(offM.r === Math.round(srgb(0.5) * 255), 'multiply 頁應照樣 G2L（§C.3）');
  ok(offN.r === Math.round(srgb(0.5) * 255), '未知家族應保守退 G2L');
}
// ---- 4. plain 模式（vcG2lActive=false）不受分流影響：直通原始邏輯 ----
{
  const v = packSpineSlotColor(tint, 0xFFFFFF, 1, 'mx', false);
  ok((v & 0xFF) === (0.5 * 255 | 0), 'plain 語義（VC_G2L_ACTIVE=false）不走分流，維持原始邏輯');
}

// ---- 5. 資料檔：277 廳全覆蓋、fuuka 同廳兩家族、aru/hina p3=multiply、ch0166 screen 材質 ----
const famPath = path.join(root, '..', 'BA-MemorialLobby-Assets', 'data', 'spine_page_family.json');
const fam = JSON.parse(fs.readFileSync(famPath, 'utf8'));
ok(fam.lobbies && Object.keys(fam.lobbies).length === 277, `資料檔應覆蓋 277 廳，實得 ${Object.keys(fam.lobbies).length}`);
{
  const fk = fam.lobbies.fuuka_home;
  ok(fk, 'fuuka_home 應存在');
  const fams = new Set(Object.values(fk.pages));
  ok(fams.has('mx') && fams.has('official') && fk.mixed, `fuuka 應同廳兩家族（mx+official），實得 ${[...fams].join(',')}`);
}
{
  const ak = fam.lobbies.aru_home;
  ok(ak.pages['Aru_home3.png'] === 'multiply', 'aru p3 應為 multiply（C9 頁材質乘法）');
  const hk = fam.lobbies.hina_home;
  ok(hk.pages['Hina_home3.png'] === 'multiply', 'hina p3 應為 multiply');
}
{
  ok(fam.lobbies.ch0166_home.screen_material === true, 'ch0166 應有 screen 材質（C10 例外廳）');
  ok(fam.lobbies.ch0163_home.screen_material === false, 'ch0163 無 screen 材質');
  ok(fam.lobbies.hiyori_home.screen_material === false, 'hiyori 無 screen 材質');
}
// 頁數對帳（13 班 spec §D.4：417 keyword official + 258 MX Standard + 10 MX 變體 + 2 PMA Mult）
{
  const c = fam._meta.counts;
  ok(c.official_pages === 418 && c.mx_pages === 268 && c.multiply_pages === 2,
    `頁家族計數應為 official=418/mx=268/multiply=2，實得 ${c.official_pages}/${c.mx_pages}/${c.multiply_pages}`);
}

console.log(`spine_page_family_test: ${pass} 斷言通過`);
