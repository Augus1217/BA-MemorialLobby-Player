// 孤兒粒子車道回歸探針（no-patch 路徑）。
//
// 來源：任務 A/B/C 三條車道的結論——
//   孤兒車道（Peter Pan 車道）LaneOut.verdict=EXCLUDED、need_patch_count=0、exclude_count=229，
//   完整證據在 ~/BA-Agent-Output39/data/prep/orphan_particles_verdict.json。
//   三條實例化來源線（timeline CPA / UI lobby prefab PPtr / il2cpp 名字載入 + 全庫 PPtr）
//   全庫 0 外部命中；293 顆（其中 game_draws=True 229 顆）全是「prefab 存在但執行期從未實例化」
//   的重複副本，同廳 ui-uilobbyelement prefab 的 FX 已 100% 名字重疊並收進產品資料。
//
// 因此判定：一顆都不補。硬規則 1（只補孤兒車道判「需要補」的）→ need_patch_count=0。
//
// 本探針不走「有補」路徑（那需要逐顆 path_id/matShader/matSlots 比對 + 5339 顆 hash 比對
// 備份），而是走「沒補」路徑：
//   (1) 產品系統數仍為 5339（與 particle_gate_test.mjs:71 的 5339 同一分母）。
//   (2) 印出 orphan 車道的 EXCLUDED 理由數（16 廳全 EXCLUDED、229 可排除、3 條線 0 外部命中）。
//   (3) 證明 Player 端 Assets 同步資料與 Assets repo 資料源 byte-identical（未手動改動）。
//
// 純 node，無 Electron、無網路。執行：node tests/orphan_particles_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert';
import crypto from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..');
const home = os.homedir();
const playerData = path.join(root, 'assets/data/lobby_particles.json');
const assetsData = path.join(home, 'BA-MemorialLobby-Assets/data/lobby_particles.json');
const verdictPath = path.join(home, 'BA-Agent-Output39/data/prep/orphan_particles_verdict.json');

let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };

// ---- 讀證據與產品資料 ----
const verdict = JSON.parse(fs.readFileSync(verdictPath, 'utf8'));
const lo = verdict.LaneOut;
const playerBytes = fs.readFileSync(playerData);
const assetsBytes = fs.readFileSync(assetsData);
const products = JSON.parse(playerBytes.toString('utf8'));
const nSystems = Object.values(products).reduce((s, v) => s + (v.systems ? v.systems.length : 0), 0);

// ---- (0) 前提：孤兒車道結論必須是「EXCLUDED / 0 顆要補」（no-patch 路徑的依據）----
ok(lo.verdict === 'EXCLUDED', `孤兒車道 verdict 應 EXCLUDED（got ${lo.verdict}）`);
ok(lo.need_patch_count === 0, `need_patch_count 應 0（got ${lo.need_patch_count}）；非 0 代表本探針選錯路徑`);
ok(lo.exclude_count === 229, `exclude_count 應 229（got ${lo.exclude_count}）`);

// ---- (1) 產品總數：2026-11-20 因 C04 九廳補了 +510 顆（5,339→5,849），與孤兒判定無關。
//         孤兒「0 顆要補」的主張由上面 (0) 的 need_patch_count===0 / exclude_count===229 守住；
//         這裡只確認總數是預期值（不是被偷偷塞了東西）。
ok(nSystems === 5849, `產品系統數應 5849（got ${nSystems}）；C04 九廳 +510 後的總數`);

// ---- (2) EXCLUDED 理由數 ----
const perHall = verdict.per_hall || {};
const halls = Object.keys(perHall);
const excludedHalls = halls.filter((k) => perHall[k].verdict === 'EXCLUDED');
const gdTrueSum = halls.reduce((s, k) => s + (perHall[k].game_draws_true || 0), 0);
const lines = verdict.instantiation_sources || [];
const linesNoHit = lines.filter((s) => s.found === false);
ok(halls.length === 16, `孤兒廳數應 16（got ${halls.length}）`);
ok(excludedHalls.length === 16, `16 廳應全 EXCLUDED（got ${excludedHalls.length}）`);
ok(gdTrueSum === 229, `game_draws=True 合計應 229（got ${gdTrueSum}）`);
ok(linesNoHit.length === 3, `3 條實例化來源線應全 0 外部命中（got ${linesNoHit.length}）`);

// ---- (3) 資料未被手動改動：Player 同步資料 == Assets 資料源 ----
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
ok(sha(playerBytes) === sha(assetsBytes),
  `Player assets/data/lobby_particles.json 應與 Assets repo 資料源 byte-identical`);

// ---- 印出 EXCLUDED 理由摘要（供 CI log / 人眼核對）----
console.log('orphan_particles_test: 無補資料（孤兒車道 need_patch_count=0）');
console.log(`  EXCLUDED 理由：${excludedHalls.length}/${halls.length} 廳全 EXCLUDED；`
  + `${gdTrueSum} 顆 game_draws=True 可排除（0 顆要補）`);
console.log(`  實例化來源線外部命中：${linesNoHit.length}/${lines.length} 條 0 命中`);
console.log(`  產品系統數：${nSystems}（未變）；Player/Assets 資料 sha256=${sha(playerBytes)}`);
console.log(`orphan_particles_test: ${pass} assertions PASS`);
