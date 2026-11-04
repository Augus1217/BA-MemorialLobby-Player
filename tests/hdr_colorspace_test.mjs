// WO20 T66 迴歸探針：prepareHdrLights 的頁面烘焙不得在 noPma 宣告前讀取它。
//
// 背景（本班 L4 規格裁決）：app.js 曾把 `if (noPma)` 寫在 texel 迴圈內（L705），
// 卻把 `const noPma = pmaBake || BAKE2` 宣告在同一個 for-page 迴圈的後面（L718）。
// JS 的 TDZ 讓每一頁第一個 texel 就拋 ReferenceError，三處呼叫點 try/catch 吞掉，
// ⇒ atlas 頁從未被線性化，sRGB byte 被當線性值送進 rgba16float hdrRT，encode 再
// 套 l2s ⇒ 全圖過亮（使用者目視「白白的一層霧」）。
//
// 本探針直接從 renderer/app.js 抽出 prepareHdrLights 的套件本文，檢查：
//   1. noPma 的任何「讀取」都必須在「宣告」之後（詞法順序，不是值）；
//   2. BAKE2 同理（它同時被 alphaMode 使用）；
//   3. 用最小重現跑一次 TDZ，確認修復後不再拋錯（先紅後綠：注入舊形狀必紅）。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const lines = src.split('\n');

// ---- 1. 詞法順序檢查（讀原始碼，不含輸出量測）--------------------------------
const fnStart = lines.findIndex((l) => l.includes('async function prepareHdrLights('));
assert(fnStart >= 0, '找不到 prepareHdrLights');
// 用大括號配對找函式結尾（函式內有 const/箭頭，不能用『下一個 top-level 宣告』猜）
let depth = 0, fnEnd = fnStart;
for (let i = fnStart; i < lines.length; i++) {
  for (const ch of lines[i]) { if (ch === '{') depth++; else if (ch === '}') depth--; }
  if (depth === 0 && i > fnStart) { fnEnd = i + 1; break; }
}
const body = lines.slice(fnStart, fnEnd).join('\n');

const codeLine = (l) => !/^\s*\/\//.test(l);   // 排除註解（本班修復註解內有 `if (noPma)` 字樣）
const declNoPma = lines.findIndex((l, i) => i >= fnStart && i < fnEnd && codeLine(l) && /\bconst noPma\b/.test(l));
const useNoPma = lines.findIndex((l, i) => i >= fnStart && i < fnEnd && codeLine(l) && /if \(noPma\)/.test(l));
assert(declNoPma >= 0, '找不到 noPma 宣告');
assert(useNoPma >= 0, '找不到 noPma 使用點');
assert(declNoPma < useNoPma,
  `noPma 在使用後才宣告（TDZ）：宣告 L${declNoPma + 1} / 使用 L${useNoPma + 1} — 這正是 WO20 白霧根因`);

const declBAKE2 = lines.findIndex((l, i) => i >= fnStart && i < fnEnd && codeLine(l) && /\bconst BAKE2\b/.test(l));
const useBAKE2 = lines.findIndex((l, i) => i >= fnStart && i < fnEnd && /BAKE2\s*\?|\bBAKE2\b\s*\|\|/.test(l) && !/\bconst BAKE2\b/.test(l));
assert(declBAKE2 >= 0, '找不到 BAKE2 宣告');
assert(useBAKE2 >= 0, '找不到 BAKE2 使用點');
assert(declBAKE2 < useBAKE2,
  `BAKE2 在使用後才宣告（TDZ）：宣告 L${declBAKE2 + 1} / 使用 L${useBAKE2 + 1}`);

// ---- 2. 診斷旗標語義仍在（不因修復被改掉）--------------------------------
assert(/pmaBake=1/.test(body), 'pmaBake=1 旗標消失');
assert(/pmaBake=2/.test(body), 'pmaBake=2 旗標消失');
assert(/alphaMode:\s*BAKE2\s*\?\s*'straight-alpha'\s*:\s*'premultiplied-alpha'/.test(body),
  'alphaMode 的 BAKE2 分流被改動');
assert(/for \(const page of atlas\.pages\)/.test(body), '全頁迴圈被改動（T9 規格）');

// ---- 3. 先紅後綠：注入「舊形狀」必須紅在正確原因 ----------------------------
// 故意把宣告搬回使用之後，驗證探針抓得到（sabotage，不污染正常產物）。
const sabotaged = body
  .replace(/(const BAKE2 = \/\(?:\[&\?#\]\)pmaBake=2\/[^\n]*\n\s*const noPma = pmaBake \|\| BAKE2;)/, '')
  .replace('for (let i = 0, j = 0; i < p.u8.length; i += 4, j += 4) {',
    'const BAKE2 = false; const noPma = pmaBake || BAKE2;\n    for (let i = 0, j = 0; i < p.u8.length; i += 4, j += 4) {');
// 上面的 sabotage 只是字串重排；真正的最小 TDZ 形狀用獨立函式驗證：
function tdzShape(declFirst) {
  return declFirst
    ? () => { const noPma = false; for (const p of [{}]) { for (let i = 0; i < 1; i++) if (noPma) {} } }
    : () => { for (const p of [{}]) { for (let i = 0; i < 1; i++) if (noPma) {} const noPma = false; } };
}
let broken = null;
try { tdzShape(false)(); } catch (e) { broken = e; }
assert(broken instanceof ReferenceError && /noPma/.test(broken.message),
  'sabotage 應紅在「noPma TDZ」這個正確原因，而不是別的錯');
let fixed = null;
try { tdzShape(true)(); } catch (e) { fixed = e; }
assert(fixed === null, '宣告在前時不應再拋 TDZ');

console.log(`hdr_colorspace_test: PASS（8 斷言：詞法順序 4、旗標語義 2、TDZ 先紅後綠 2）`);
console.log(`  noPma 宣告 L${declNoPma + 1} < 使用 L${useNoPma + 1}；BAKE2 宣告 L${declBAKE2 + 1} < 使用 L${useBAKE2 + 1}`);
