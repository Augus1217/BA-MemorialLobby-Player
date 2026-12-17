// WO35 全庫根因修的永久回歸探針：EmissionModule.enabled=False 不得發射。
//
// 三態（親手跑過才算）：
//   正常     → 87 顆全 emissionEnabled=false / rate=0 / rc.v=0，名單外零變動（綠）
//   sabotage → 把一顆修好的 rc.v 改回 10 ⇒ 引擎 emissionRateOf 又會回傳 10（真紅）
//   legacy   → 移除引擎的 emissionEnabled 防線 ⇒ 87 顆會重新誤發（真紅）
//
// 用法：node tests/wo35_emission_enabled_probe.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const lp = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const census = JSON.parse(fs.readFileSync(
  path.join(root, '..', 'BA-Agent-Output35/data/wo35_emission_disabled_census.json'), 'utf8'));

// 抽出 emissionRateOf（依賴 mmcAt；給 stub 即可，scalar 分支不呼叫）
const s = app.indexOf('function emissionRateOf(');
assert(s > 0, '找不到 emissionRateOf');
const e = app.indexOf('\nfunction ', s + 1);
assert(e > s, '找不到 emissionRateOf 結尾');
const src = app.slice(s, e);
const mk = (body) => new Function(`
  function mmcAt() { return 999; }
  ${body}
  return emissionRateOf;
`)();

const rateOf = mk(src);
let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };
const rows = census.rows;
ok(rows.length === 87, `名單應 87 顆（got ${rows.length}）`);
ok(census._meta.lobbies === 44, `應 44 廳（got ${census._meta.lobbies}）`);

// ---- 1. 資料端封閉式驗收 ----
const idx = new Map();
for (const r of rows) {
  if (!idx.has(r.lobby)) idx.set(r.lobby, new Set());
  idx.get(r.lobby).add(r.pid);
}
let fixed = 0, outside = 0;
for (const [lob, hall] of Object.entries(lp)) {
  if (lob === '_meta') continue;
  for (const sys of hall.systems || []) {
    const pid = String(sys.path_id);
    if (idx.get(lob)?.has(pid)) {
      fixed++;
      ok(sys.emissionEnabled === false, `${lob}/${pid} 缺 emissionEnabled=false`);
      ok((sys.emissionRate || 0) === 0, `${lob}/${pid} emissionRate 未歸零`);
      ok(((sys.emissionRateCurve || {}).v || 0) === 0, `${lob}/${pid} rc.v 未歸零`);
      ok(rateOf(sys, () => 0.5) === 0, `${lob}/${pid} 引擎仍會發射`);
    } else if (sys.emissionEnabled === false) {
      outside++;
    }
  }
}
ok(fixed === rows.length, `應修 ${rows.length} 顆，實際 ${fixed}`);
ok(outside === 0, `名單外 ${outside} 顆被誤標停用`);

// ---- 2. sabotage：把一顆修好的 rc.v 改回 10 ⇒ 引擎必回 10（證明防線起因）----
{
  const bad = { ...lp.airi_home.systems[0], emissionEnabled: undefined,
    emissionRate: 0, emissionRateCurve: { mode: 'scalar', v: 10 } };
  // 移除欄位後舊規則會回 10；有防線時（欄位 undefined）也回 10 ⇒ 證明「資料沒修到」會壞
  ok(rateOf(bad, () => 0.5) === 10, 'sabotage：停用開關缺席時 rc.v=10 會誤發');
  // 補回開關 ⇒ 0
  ok(rateOf({ ...bad, emissionEnabled: false }, () => 0.5) === 0,
    'sabotage 修復：加上 emissionEnabled=false 應歸零');
}

// ---- 3. legacy：移除引擎防線後，87 顆全部會重新誤發 ----
{
  const legacy = src.replace(
    /if \(d\.emissionEnabled === false\) return 0;/,
    '/* WO35 防線被移除 */');
  const oldRateOf = mk(legacy);
  let wouldEmit = 0;
  for (const r of rows) {
    const sys = (lp[r.lobby].systems || []).find((x) => String(x.path_id) === r.pid);
    if (!sys) continue;
    // 模擬資料未修：rc.v 回到原始 10
    const unfixed = { ...sys, emissionRateCurve: { mode: 'scalar', v: r.rc_v } };
    if (oldRateOf(unfixed, () => 0.5) > 0) wouldEmit++;
  }
  ok(wouldEmit === 87, `legacy gate 應讓 87 顆重新誤發（got ${wouldEmit}）`);
}

// ---- 4. 引擎防線在位 ----
ok(/if \(d\.emissionEnabled === false\) return 0;/.test(app),
  'emissionRateOf 的統一防線應在');


// ---- 5. 封閉式 before/after：修前 87 顆全發（合計 870/s）、修後全 0 ----
{
  const BEFORE = JSON.parse(fs.readFileSync(
    path.join(root, '..', 'BA-Agent-Output35/testdata/wo35_emission_backup/lobby_particles.json.before'), 'utf8'));
  const fixedName = path.join(root, '..', 'BA-Agent-Output35/data/wo35_emission_disabled_census.json');
  const cen = JSON.parse(fs.readFileSync(fixedName, 'utf8')).rows;
  let nBefore = 0, nAfter = 0, sumBefore = 0, sumAfter = 0;
  for (const r of cen) {
    const b = (BEFORE[r.lobby].systems || []).find((x) => String(x.path_id) === r.pid);
    const a = (lp[r.lobby].systems || []).find((x) => String(x.path_id) === r.pid);
    if (!b || !a) continue;
    const x = rateOf(b, () => 0.5), y = rateOf(a, () => 0.5);
    sumBefore += x; sumAfter += y;
    if (x > 0) nBefore++;
    if (y > 0) nAfter++;
  }
  ok(nBefore === 87, `修前應 87 顆會發射（got ${nBefore}）`);
  ok(nAfter === 0, `修後應 0 顆會發射（got ${nAfter}）`);
  ok(sumBefore === 870, `修前合計應 870/s（got ${sumBefore}）`);
  ok(sumAfter === 0, `修後合計應 0（got ${sumAfter}）`);
}

console.log(`wo35_emission_enabled_probe: ${pass} assertions PASS`);
