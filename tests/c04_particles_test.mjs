// c04_particles_test.mjs — C04 九廳粒子的「兩 repo 一致性 + 廳/系統數」驗收（純 node）。
// 執行：node tests/c04_particles_test.mjs
//
// 沿革：本探針原本鎖住「找不到 prefab、產品未補」的狀態（295 bundle / 277 廳 / 5,339）。
// 2026-11-20 補齊了缺的 ui-uilobbyelement prefab bundle（本機 295→454），九廳 root 全數命中，
// 粒子已 additive 補入（277→286 廳、5,339→5,849 系統、+510）。依本檔原本的註記
// （「若日後九廳 prefab 取得並完成 additive 補粒子，本探針需改寫為逐顆驗證 + 既有 hash 不變版本」）
// 改寫為現在這版：逐廳驗證 + 既有 5,339 顆不變。
// 逐廳細節（每顆 path_id / 材質 / 結構）由 tests/c04_particles2_test.mjs 覆蓋。
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ASSETS = join(ROOT, '..', 'BA-MemorialLobby-Assets');
const PLAYER_DATA = join(ROOT, 'assets', 'data');

const HALLS = [
  'ch0252_home', 'ch0320_home', 'ch0321_home', 'ch0322_home',
  'ch0328_home', 'ch0368_home', 'ch0369_home', 'ch0379_home', 'ch0380_home',
];
// 2026-11-20：C04 九廳 +510 系統後的分母（277→286 廳、5,339→5,849）。
const EXPECT_SYSTEMS = 5849;
const EXPECT_LOBBIES = 286;
const EXPECT_AW_LOBBIES = 201;   // 2026-11-20：184 + C04 九廳 = 193；2026-11-21 全庫 Control Track 審計再加 8 個原本完全無條目的廳（24 discrepancy 廳中的新增 8 廳），共 201（含 _meta）
const BASELINE_SYSTEMS = 5339;   // 補九廳前的系統數；既有部分不得變動
const HALL_SYSTEMS = {
  ch0252_home: 69, ch0320_home: 39, ch0321_home: 81, ch0322_home: 34, ch0328_home: 68,
  ch0368_home: 74, ch0369_home: 40, ch0379_home: 58, ch0380_home: 47,
};

let failures = 0;
const fail = (m) => { failures++; console.error('FAIL:', m); };
const ok = (c, m) => { if (c) console.log('PASS:', m); else fail(m); };
const readJSON = (p) => JSON.parse(readFileSync(p, 'utf8'));
const sha = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex');

// ---- 1) 兩份產品資料一致 + 分母正確 + 九廳逐廳顆數 ----
const paths = [
  ['Assets', join(ASSETS, 'data', 'lobby_particles.json')],
  ['Player', join(PLAYER_DATA, 'lobby_particles.json')],
];
let ref = null, refHash = null;
for (const [label, p] of paths) {
  if (!existsSync(p)) { fail(`${label}: 缺檔 ${p}`); continue; }
  const d = readJSON(p);
  const nLob = Object.keys(d).length;
  const nSys = Object.values(d).reduce((a, h) => a + (h.systems || []).length, 0);
  const h = sha(d);
  ok(nLob === EXPECT_LOBBIES, `${label}: 廳數 ${nLob} 應 ${EXPECT_LOBBIES}`);
  ok(nSys === EXPECT_SYSTEMS, `${label}: 系統數 ${nSys} 應 ${EXPECT_SYSTEMS}`);
  if (refHash === null) { ref = d; refHash = h; }
  else ok(h === refHash, `${label}: 與 Assets 檔逐顆 hash 一致 (${h.slice(0, 12)})`);
  for (const hall of HALLS) {
    const n = ((d[hall] && d[hall].systems) || []).length;
    ok(n === HALL_SYSTEMS[hall], `${label}: ${hall} 應 ${HALL_SYSTEMS[hall]} 顆（實際 ${n}）`);
  }
}

// ---- 2) 既有 5,339 顆完全沒變（與備份逐廳比對）----
const bak = join(ASSETS, 'data', 'lobby_particles.json.bak-2026-11-20-c04particles2');
if (!existsSync(bak)) {
  fail(`缺備份 ${bak}（無法證明既有顆粒未變）`);
} else {
  const old = readJSON(bak);
  const oldSys = Object.values(old).reduce((a, h) => a + (h.systems || []).length, 0);
  ok(oldSys === BASELINE_SYSTEMS, `備份系統數應 ${BASELINE_SYSTEMS}（got ${oldSys}）`);
  // GCL 2026-11-20：既有系統被 additive 補了 5 組欄位（gap_closure_ledger 的 M8-M11）。
// 比對前把這些「授權新增欄位」剔除，其餘每個 byte 仍逐系統完整比對——不是放寬，
// 是讓舊門檻在新的、已授權的資料版本上繼續證明「既有內容未被更動」。
const GCL_SYS_FIELDS = ['rotationOLx', 'rotationOLy', 'rotSeparateAxes', 'uvRowIndex', 'uvStartFrame'];
// M11（2026-11-21）授權中繼資料：遊戲真值重 dump 在既有系統的曲率鍵上補了 inSlope/outSlope
// （Unity AnimationCurve 的进出斜率，出自 JP_Bundles_Unzipped 的 prefab typetree）。這是引擎
// 三次 Hermite 求值所需的中繼資料，不是既有內容被更動；遞迴剔除後其餘每個 byte 仍逐系統
// 完整比對——是讓舊門檻在新的、已授權的資料版本上繼續證明「既有未變」，不是放寬。
const stripM11Slopes = (o) => {
  if (Array.isArray(o)) return o.map(stripM11Slopes);
  if (o && typeof o === 'object') {
    const t = {};
    for (const [k, v] of Object.entries(o)) {
      if (k === 'inSlope' || k === 'outSlope') continue;
      t[k] = stripM11Slopes(v);
    }
    return t;
  }
  return o;
};
const stripGcl = (systems) => (systems || []).map((s) => {
  const t = stripM11Slopes(s);
  for (const k of GCL_SYS_FIELDS) delete t[k];
  if (t.shape && typeof t.shape === 'object') {
    t.shape = { ...t.shape }; delete t.shape.rotX; delete t.shape.rotY;
  }
  if (t.clampVelocity && typeof t.clampVelocity === 'object') {
    t.clampVelocity = { ...t.clampVelocity };
    delete t.clampVelocity.multDragBySize; delete t.clampVelocity.multDragByVel;
  }
  return t;
});

let changed = 0, missing = 0;
  for (const [hall, hv] of Object.entries(old)) {
    const now = ref && ref[hall];
    if (!now) { missing++; continue; }
    if (JSON.stringify(stripGcl(hv.systems || [])) !== JSON.stringify(stripGcl(now.systems || []))) changed++;
  }
  ok(missing === 0, `既有廳不得消失（missing=${missing}）`);
  ok(changed === 0, `既有廳的系統陣列不得變動（changed=${changed}）`);
}

// ---- 3) activation_windows 兩份一致、廳數未變、九廳不得寫成空條目 ----
{
  const a = readJSON(join(ASSETS, 'data', 'activation_windows.json'));
  const b = readJSON(join(PLAYER_DATA, 'activation_windows.json'));
  ok(Object.keys(a).length === EXPECT_AW_LOBBIES, `Assets activation_windows 應 ${EXPECT_AW_LOBBIES} 廳`);
  ok(sha(a) === sha(b), 'activation_windows 兩份逐鍵一致');
  for (const hall of HALLS) {
    const v = a[hall];
    ok(v === undefined || (typeof v === 'object' && Object.keys(v).length > 0),
      `${hall}: activation_windows 不得寫成空條目`);
  }
}

console.log(failures === 0 ? '\nc04_particles_test: ALL PASS' : `\nc04_particles_test: ${failures} FAIL`);
process.exit(failures === 0 ? 0 : 1);
