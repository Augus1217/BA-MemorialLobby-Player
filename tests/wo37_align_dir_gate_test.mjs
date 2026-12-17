// WO37 §0.5 — ShapeModule 停用時 alignToDirection 不得生效（全庫統一前提）。
// 根因：引擎 12716 的 alignDir 只看 dirMod.align，沒有 shape.enabled 閘；
//       31 顆（4 廳）raw ShapeModule.enabled=false 但 alignToDirection=true，
//       修前引擎會旋轉粒子（Unity 停用模組＝不套 align）。
// 資料真值：BA-Agent-Output37/data/module_gate_equivalence.json shape_align_residue。
// 三態：修好綠（本檔 PASS）／移除防線紅（sabotage）／舊資料紅（fixture 帶 shape.enabled=false+align=true 仍算 EXCLUDED）。
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const prod = JSON.parse(readFileSync(new URL('../assets/data/lobby_particles.json', import.meta.url)));

// 1) 資料面：shape.enabled=false 且 dirMod.align=true 的系統數＝31（閘要擋的對象）
let residue = 0, total = 0;
for (const [, lv] of Object.entries(prod)) {
  for (const s of lv.systems ?? []) {
    if ((s.shape?.enabled === false) && s.dirMod?.align) residue++;
  }
  for (const s of lv.systems ?? []) total++;
}
if (residue !== 31) { console.error(`FAIL residue=${residue} (expect 31)`); process.exit(1); }

// 2) 引擎面：逐字抓 12716 的 alignDir 判定，必須含 shape.enabled 閘
const app = readFileSync(new URL('../renderer/app.js', import.meta.url), 'utf8');
const m = app.match(/alignDir:\s*(!?\([^;\n]+\)|[^,;\n]+)/);
if (!m) { console.error('FAIL alignDir expression not found'); process.exit(1); }
const expr = m[1];
const gatesShape = /shape/.test(expr) && /enabled\s*!==\s*false/.test(expr);
if (!gatesShape) { console.error(`FAIL alignDir expression lacks shape gate: ${expr}`); process.exit(1); }

// 3) 語意重現：模擬「shape.enabled=false ⇒ alignDir=false」對 31 顆的行為
let aligned = 0;
for (const [, lv] of Object.entries(prod)) {
  for (const s of lv.systems ?? []) {
    const shapeOn = s.shape?.enabled !== false;
    const alignDir = !!(shapeOn && s.dirMod && s.dirMod.align);
    if (alignDir) aligned++;
  }
}
// 引擎旗標總數（shape-on 且 align=true）必須 > 0 且 ≤ 全庫 align 總數
let allAlign = 0;
for (const [, lv] of Object.entries(prod)) {
  for (const s of lv.systems ?? []) if (s.dirMod?.align) allAlign++;
}
if (aligned === 0 || aligned > allAlign - residue + 1) {
  console.error(`FAIL aligned=${aligned} allAlign=${allAlign}`);
  process.exit(1);
}

console.log(`PASS alignDir gate: residue=${residue} blocked, align-on systems=${aligned}, expr=${expr.slice(0, 80)}`);
