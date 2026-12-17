// CustomData 4 顆 BLK Dust 的 in-JSON cd fallback 迴歸探針。
// 依據：F1 裁決 N3#1（CONFIRMED_FIX）。ch0144_home BLK Dust L/C/Back/R 四顆開了
// CustomDataModule（dsfxBindingFor→needsCD=true），但 path_id 不在 custom_data_curves.json
// （244 鍵），原本被 app.js 的 gate 清成 null 退回 Sprite，Flowmap 煙的 CD 驅動全丟。
// 修正：gate 與 cdDef 都承認 in-JSON `d.cd` 做為 CD 來源。
// 本探針只讀檔＋純函式，不開 Electron（AGENTS.md 硬規則）。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cdVecInto } from '../renderer/custom-data.js';
import { dsfxBindingFor } from '../renderer/dsfx-shader.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

const TARGET_PIDS = [
  '-5730013896909919687',
  '-2014273581463311815',
  '1549634349114518073',
  '3258953128884234809',
];

const cc = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/custom_data_curves.json'), 'utf8'));
const lp = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/data/lobby_particles.json'), 'utf8'));
const src = fs.readFileSync(path.join(ROOT, 'renderer/app.js'), 'utf8');
const lines = src.split('\n');

// ---- 1. 資料面：4 pid 不在 CC，但有 in-JSON cd，且綁定 needsCD ----
const sysByPid = {};
for (const [hall, hd] of Object.entries(lp)) {
  for (const s of (hd.systems || [])) {
    if (TARGET_PIDS.includes(String(s.path_id))) sysByPid[String(s.path_id)] = s;
  }
}
for (const pid of TARGET_PIDS) {
  ok(!(pid in cc), `資料 ${pid} 不在 custom_data_curves.json（fallback 前提）`);
  ok(!!sysByPid[pid] && !!sysByPid[pid].cd, `資料 ${pid} 有 in-JSON cd`);
  const b = dsfxBindingFor(sysByPid[pid], 'auto');
  ok(!!b && b.needsCD === true, `綁定 ${pid} needsCD=true`);
}

// ---- 2. 引擎接線：gate 與 cdDef 都承認 d.cd（修正前 FAIL、修正後 PASS）----
const gateLine = lines.find((l) => l.includes('dsfx.needsCD') && l.includes('dsfx = null'));
const cdDefLine = lines.find((l) => l.trimStart().startsWith('cdDef:') && l.includes('needsCD'));
ok(!!gateLine, 'app.js 找到 needsCD gate 行');
ok(!!gateLine && /d\.cd/.test(gateLine), 'needsCD gate 承認 in-JSON d.cd（不再無條件清 null）');
ok(!!cdDefLine, 'app.js 找到 cdDef 指派行');
ok(!!cdDefLine && /d\.cd/.test(cdDefLine), 'cdDef 以 in-JSON d.cd 做 fallback');

// ---- 3. 功能性：in-JSON cd 提供有效、隨 t 變化的向量（cdVecInto 三次 Hermite）----
function vec(cd, t) {
  const out = new Float32Array(4);
  cdVecInto(out, cd, t, 0.5);
  return [...out];
}
for (const pid of TARGET_PIDS) {
  const cd = sysByPid[pid].cd;
  const at0 = vec(cd.cd1, 0), atHalf = vec(cd.cd1, 0.5), at1 = vec(cd.cd1, 1);
  ok(at0.concat(atHalf, at1).some((v) => Number.isFinite(v) && Math.abs(v) > 1e-3),
     `cd1 ${pid} 取樣有限且非全零`);
  ok(at0.some((v, i) => Math.abs(v - atHalf[i]) > 1e-9) ||
     atHalf.some((v, i) => Math.abs(v - at1[i]) > 1e-9),
     `cd1 ${pid} 隨時間變化（非死曲線）`);
}

console.log(`custom_data_4_fallback: ${pass} assertions passed`);
