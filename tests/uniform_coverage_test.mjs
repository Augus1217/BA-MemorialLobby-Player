// uniform_coverage_test.mjs — uniform 覆蓋接線驗證探針（純 node）
//
// 資料來源（本輪既有產出，ask 提供）：
//   /home/augus/BA-Agent-Output39/data/prep/uniform_audit.json
//   (uniform_audit.py 以 python3 -I 實跑，19 份 GLSL ↔ Player 家族上傳名比對；LaneOut.verdict=PROVEN)
//
// 判定（對應硬規則 2 / 4）：
//   (i)   真缺口 = frag 實際引用 uniform − Player 上傳名 → 必須為空；
//         非空才需要在 dsfx-shader.js / families-extra*.js 補上傳名。
//   (ii)  惰性（宣告但 body 未引用）→ 不動，只記基線。
//   (iii) 多餘（Player 上傳但 GLSL 無對應宣告）→ 不動，只記基線。
//
// 本輪 (i)=0，故不接觸任何 shader 檔；此探針鎖住這個結論並記錄 (ii)/(iii) 基線，
// 日後若有人動到分類，測試會失敗而不是默默漂移。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const auditPath = process.env.UNIFORM_AUDIT_PATH ||
  '/home/augus/BA-Agent-Output39/data/prep/uniform_audit.json';

const audit = JSON.parse(fs.readFileSync(auditPath, 'utf8'));

let pass = 0;
function ok(cond, msg) {
  if (!cond) { console.error('FAIL:', msg); throw new Error(msg); }
  pass++;
}

// LaneOut 判定
ok(audit.LaneOut && audit.LaneOut.verdict === 'PROVEN', 'LaneOut.verdict 應 PROVEN');
ok(/真缺口\s*0/.test(audit.LaneOut.rule || ''), `LaneOut.rule 應為真缺口 0，實得 ${audit.LaneOut.rule}`);

// ---- (i) 真缺口：必須為空 ----
const gaps = audit.true_gaps;
ok(Array.isArray(gaps), 'true_gaps 應為陣列');
ok(gaps.length === 0, `(i) 類真缺口應為 0，實得 ${gaps.length}：${JSON.stringify(gaps)}`);

// 交叉驗證：逐家族的 used−uploaded 差集亦應為空（防止 true_gaps 與 per_family 不一致）
const pf = audit.per_family;
ok(Array.isArray(pf) && pf.length > 0, 'per_family 應為非空陣列');
let perFamilyGapCount = 0;
for (const fam of pf) {
  const uploaded = new Set(fam.uploaded || []);
  for (const name of (fam.used || [])) {
    if (!uploaded.has(name)) perFamilyGapCount++;
  }
}
ok(perFamilyGapCount === 0,
  `per_family used−uploaded 差集應為 0，實得 ${perFamilyGapCount}（與 true_gaps 衝突）`);

// ---- (ii)/(iii) 基線：記錄，不放寬也不消除 ----
const inert = audit.inert;
const extra = audit.extra;
ok(Array.isArray(inert), 'inert 應為陣列');
ok(Array.isArray(extra), 'extra 應為陣列');
// 本輪基線：惰性 3（皆 Flowmap 的 _Cull/_ZTest/_ZWrite_Mode）、多餘 468。
// 用「>=」而非「===」是因為這是基線下界：分類若因資料更新變多不算 Regression，
// 但 (i) 真缺口仍必須為 0（上面已釘死）。
const INERT_BASELINE = 3;
const EXTRA_BASELINE = 468;
ok(inert.length >= INERT_BASELINE, `inert 基線應 >= ${INERT_BASELINE}，實得 ${inert.length}`);
ok(extra.length >= EXTRA_BASELINE, `extra 基線應 >= ${EXTRA_BASELINE}，實得 ${extra.length}`);
// 惰性不得被誤計為真缺口
for (const it of inert) {
  ok(!gaps.some(g => g.shader === it.shader && g.name === it.name),
    `惰性 ${it.shader}:${it.name} 不應出現在 true_gaps`);
}

// ---- 執行期上傳路徑缺陷：記錄但不修（不在本任務授權範圍）----
const probe = audit.runtime_upload_probe || {};
if (probe.ran) {
  ok(Array.isArray(probe.families_that_throw), 'runtime_upload_probe.families_that_throw 應為陣列');
  // 此缺陷是上傳端 bug（family.matFloats is not iterable），非名字層級缺口；
  // 它不改變 (i)=0 的結論，且硬規則 2 只授權補 (i) 類，故此處僅記錄。
  for (const f of probe.families_that_throw) {
    ok(typeof f === 'string', 'families_that_throw 元素應為字串');
  }
}

console.log(`uniform_coverage_test: ${pass} 斷言通過 ` +
  `(true_gaps=${gaps.length}, inert=${inert.length}[base ${INERT_BASELINE}], ` +
  `extra=${extra.length}[base ${EXTRA_BASELINE}], per_family=${pf.length}, ` +
  `runtime_throw=${(probe.families_that_throw || []).length})`);
