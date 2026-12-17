// 重力/力量綱靜態回歸測試（純 node，唯讀 app.js 文字，零 Electron）。
//
// 背景（N9 裁決，見 /home/augus/BA-Agent-Output39/data/prep/n9_ledger.md §0/§3a）：
//   · native 0x98cc48 full-sweep 已證重力是世界 -Y 加速度，不讀 scalingMode(+0x4c)、
//     不讀 lossyScale、不乘任何 transform scale（「世界加速度乘 velMul」命題 CONTRADICTED）。
//   · M7 起引擎重力改走 GO 空間、不乘 velMul；GRAV_MUL 只是 A/B 旋鈕，預設 1、native 正解=1。
//   · 100 vs 400 是 kLocal/kHierarchy 尺寸規則（FORMULA 1），不是加速度縮放。
//   · HEAD commit 3b06498 仍帶兩處錯誤相乘（12634/13127），修正只在 working tree、尚未 commit。
//     此 probe 擋住「把 gravMul 調大來補 Hierarchy」或誤把 velMul 乘回重力/力的回退。
//
// 三條斷言：
//   (a) 重力/力陳述式（及全檔）不含 `* velMul * GRAV_MUL` / `* ax.velMul * GRAV_MUL`；
//   (b) GRAV_MUL 定義的預設值 = 1；
//   (c) working tree 不含 HEAD 兩處錯誤相乘樣式。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const lines = app.split(/\r?\n/);

let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };

// HEAD commit 3b06498 的兩處錯誤相乘（n9_ledger.md §1f，git show HEAD 實測）：
//   12634: p.gvy += gcur * 9.81 * ax.velMul * GRAV_MUL * sdt;
//   13127: if (d.gravity) grav = d.gravity * 9.81 * velMul * GRAV_MUL;
const HEAD_BAD_PATTERNS = [
  { name: 'ax.velMul×GRAV_MUL（HEAD 12634）', re: /\*\s*ax\.velMul\s*\*\s*GRAV_MUL/ },
  { name: 'velMul×GRAV_MUL（HEAD 13127）', re: /\*\s*velMul\s*\*\s*GRAV_MUL/ },
];

// ---- (a) 重力/力陳述式不含 velMul×GRAV_MUL 相乘 ----
// 先鎖定重力/力相關行（含 GRAV_MUL、gvy、gravWorld、gWorld、d.gravity、f[0] accum），
// 再要求這些行以及全檔都不出現兩種錯誤相乘樣式。
const gravityForceLines = lines.filter((ln) =>
  /GRAV_MUL|gvy\b|gravWorld\b|gWorld\b|d\.gravity\b|gravCurve\b|\bf\[0\]\s*\*\s*sdt\b/.test(ln));
ok(gravityForceLines.length > 0, '找不到任何重力/力陳述式——app.js 內容異常，probe 失效');
for (const { name, re } of HEAD_BAD_PATTERNS) {
  const inGF = gravityForceLines.filter((ln) => re.test(ln));
  ok(inGF.length === 0, `重力/力陳述式仍含 ${name}：${inGF.join(' | ')}`);
  const inAll = lines.filter((ln) => re.test(ln));
  ok(inAll.length === 0, `renderer/app.js 全檔仍含 ${name}：${inAll.join(' | ')}`);
}

// ---- (b) GRAV_MUL 定義值為 1 ----
const gravDef = lines.find((ln) => /const\s+GRAV_MUL\s*=/.test(ln));
ok(!!gravDef, '找不到 const GRAV_MUL 定義');
const defVal = /const\s+GRAV_MUL\s*=[\s\S]*?\|\|\s*(\d+)\s*;/.exec(gravDef);
ok(!!defVal, `GRAV_MUL 定義結尾找不到 || <整數> 預設值：${gravDef}`);
ok(defVal && defVal[1] === '1', `GRAV_MUL 預設值應為 1，實際 ${defVal && defVal[1]}：${gravDef}`);
ok(!/\*\s*(ax\.)?velMul/.test(gravDef), `GRAV_MUL 定義混入 velMul 相乘：${gravDef}`);

// ---- (c) working tree 不含 HEAD 兩處錯誤相乘樣式 ----
// 以 HEAD 的兩處原句（去掉行號）逐字樣式比對；working tree 任一行命中即 FAIL。
const HEAD_BAD_LITERAL_STYLES = [
  { name: 'HEAD 12634 原句樣式', re: /gcur\s*\*\s*9\.81\s*\*\s*ax\.velMul\s*\*\s*GRAV_MUL\s*\*\s*sdt/ },
  { name: 'HEAD 13127 原句樣式', re: /d\.gravity\s*\*\s*9\.81\s*\*\s*velMul\s*\*\s*GRAV_MUL/ },
];
for (const { name, re } of HEAD_BAD_LITERAL_STYLES) {
  const hit = lines.filter((ln) => re.test(ln));
  ok(hit.length === 0, `working tree 仍含 ${name}：${hit.join(' | ')}`);
}

console.log(`[gravity-scale-static] PASS（${pass} 斷言）：重力/力無 velMul×GRAV_MUL、GRAV_MUL 預設 1、working tree 無 HEAD 錯誤相乘`);
