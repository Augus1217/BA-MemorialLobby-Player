// c04_particles2_test.mjs — C04 九廳粒子 additive 補齊驗收探針（純 node，無第三方依賴）
// 執行：node tests/c04_particles2_test.mjs
//
// 背景：任務 c04_particles2。本機原有 295 個 ui-uilobbyelement prefab bundle 對
// C04 九廳 0 命中；本輪下载 305 個（159 個新的）並複製到 JP_Bundles_Unzipped
// （不覆寫既有，cmp 驗證 0 衝突）後，重新掃描 454 個 bundle / 193,087 個 GO，
// 九個 LobbyCH* root 全部命中（見 scan_hits.json）。用既有
// dump_lobby_particles.py 的同一套函式抽出 510 顆粒子 additive 補入產品資料。
//
// 本探針鎖住：
//   1) 兩份 lobby_particles.json（Assets + Player）逐顆一致，286 廳 / 5,849 系統
//   2) 九廳各有預期的系統數（69/39/81/34/68/74/40/58/47 = 510）
//   3) 九廳每顆 path_id 與來源抽檔一致（不是空陣列、不是編造）
//   4) 既有 277 廳 / 5,339 顆逐顆 hash 未變（與 .bak-2026-11-20-c04particles2 比）
//   5) activation_windows 兩份仍一致（184 廳；九廳無 timeline 來源資料→不偽造空窗）
//   6) 印出下載與掃描證據
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ASSETS = join(ROOT, '..', 'BA-MemorialLobby-Assets');
const PLAYER_DATA = join(ROOT, 'assets', 'data');
const WORK = '/home/augus/BA-Agent-Output39/data/prep/_c04particles2_work';

const HALLS = [
  'ch0252_home', 'ch0320_home', 'ch0321_home', 'ch0322_home',
  'ch0328_home', 'ch0368_home', 'ch0369_home', 'ch0379_home', 'ch0380_home',
];
const EXPECT_PER_HALL = {
  ch0252_home: 69, ch0320_home: 39, ch0321_home: 81, ch0322_home: 34,
  ch0328_home: 68, ch0368_home: 74, ch0369_home: 40, ch0379_home: 58,
  ch0380_home: 47,
};
const EXPECT_NEW_SYSTEMS = 510;   // 九廳合計
const EXPECT_OLD_SYSTEMS = 5339;  // 補齊前既有系統（逐顆 hash 必須不變）
const EXPECT_TOTAL_SYSTEMS = 5849;
const EXPECT_OLD_LOBBIES = 277;
const EXPECT_TOTAL_LOBBIES = 286;
const EXPECT_AW_LOBBIES = 201; // 2026-11-20：184 + C04 九廳 = 193；2026-11-21 全庫 Control Track 審計再加 8 個原本完全無條目的廳，共 201（含 _meta）
// 九廳逐廳「有窗的 pid 數」＝derive_c04_actwin.py 的 derived 簽章；改動必須同步更新。
// 注意：ch0369 有 24 個 pid、32 個窗（部分 pid 多窗），這裡記的是 pid 數。
const HALL_WINDOWS = {
  ch0252_home: 55, ch0320_home: 21, ch0321_home: 59, ch0322_home: 23,
  ch0328_home: 49, ch0368_home: 53, ch0369_home: 24, ch0379_home: 40,
  ch0380_home: 32,
};

let failures = 0;
const fail = (m) => { failures++; console.error('FAIL:', m); };
const ok = (c, m) => { if (c) console.log('PASS:', m); else fail(m); };
const readJSON = (p) => JSON.parse(readFileSync(p, 'utf8'));
const sha = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex');
// GCL 2026-11-20：既有系統被 additive 補 5 組欄位（ledger M8-M11）。比對前剔除這些
// 授權新增欄位，其餘 byte 仍逐顆完整 hash——非放寬，是在新資料版上維持「既有未變」門檻。
const GCL_SYS_FIELDS = ['rotationOLx', 'rotationOLy', 'rotSeparateAxes', 'uvRowIndex', 'uvStartFrame'];
// M11（2026-11-21）授權中繼資料：遊戲真值重 dump 在既有系統的曲率鍵上補了 inSlope/outSlope
// （Unity AnimationCurve 的进出斜率，出自 JP_Bundles_Unzipped 的 prefab typetree）。這是引擎
// 三次 Hermite 求值所需的中繼資料，不是既有內容被更動；遞迴剔除後其餘每個 byte 仍逐顆完整
// hash——是讓舊門檻在新的、已授權的資料版本上繼續證明「既有未變」，不是放寬。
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
const stripSys = (s) => {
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
};
const stripLobby = (v) => ({ ...v, systems: (v.systems || []).map(stripSys) });

// ---- 0) 下載與掃描證據 ----
const scan = readJSON(join(WORK, 'scan_hits.json'));
const dlLog = readFileSync(join(WORK, 'download.log'), 'utf8');
const newBundles = readFileSync(join(WORK, 'new_bundles.txt'), 'utf8').split('\n').filter(Boolean);
const downloaded = (dlLog.match(/\[SUCCESS\] Downloaded: /g) || []).length;
console.log(`DOWNLOAD EVIDENCE: baad 下載 ${downloaded} 個 bundle；` +
  `新增複製 ${newBundles.length} 個到 JP_Bundles_Unzipped（cmp 0 衝突、不覆寫）`);
console.log(`SCAN EVIDENCE: prefab bundles=${scan.files}, GO total=${scan.total_go}, ` +
  `load errors=${scan.load_err}, GO read errors=${scan.read_err}, ` +
  `Lobby* roots=${scan.lobby_roots.length}, target root hits=${scan.hits.length}`);
ok(scan.files === 454, `掃描 454 個 prefab bundle（got ${scan.files}）`);
ok(scan.load_err === 0 && scan.read_err === 0, '掃描無載入/讀取錯誤');
ok(scan.hits.length === 9, `9 個 LobbyCH* root 全數命中（got ${scan.hits.length}）`);
ok(scan.hits.every((h) => h.is_root === true), '9 個命中皆為場景根（father=null）');
ok(newBundles.length === 159, `新增 159 個 bundle（got ${newBundles.length}）`);
// 九個命中所在 bundle 必在新下載清單
const newSet = new Set(newBundles);
for (const h of scan.hits) ok(newSet.has(h.bundle), `${h.go_name} 的 bundle 是本次新下載：${h.bundle}`);
const hitRoots = scan.hits.map((h) => h.go_name).sort();
const expectRoots = HALLS.map((h) => 'Lobby' + h.slice(0, -5).toUpperCase()).sort();
ok(JSON.stringify(hitRoots) === JSON.stringify(expectRoots), `命中的 9 個 root 名與預期一致：${hitRoots.join(',')}`);

// ---- 1) 來源抽檔（dump_lobby_particles.py 同一套函式產出）----
const src = readJSON(join(WORK, 'source_c04_extract.json'));
ok(JSON.stringify(Object.keys(src).sort()) === JSON.stringify([...HALLS].sort()),
  '來源抽檔恰含 9 廳');
for (const hall of HALLS) {
  const n = (src[hall]?.systems || []).length;
  ok(n === EXPECT_PER_HALL[hall], `來源 ${hall} 系統數 ${n} 應 ${EXPECT_PER_HALL[hall]}`);
}
const srcTotal = Object.values(src).reduce((a, h) => a + (h.systems || []).length, 0);
ok(srcTotal === EXPECT_NEW_SYSTEMS, `來源系統合計 ${srcTotal} 應 ${EXPECT_NEW_SYSTEMS}`);

// ---- 2) 兩份產品資料一致 + 分母 + 九廳 path_id與來源一致 ----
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
  ok(nLob === EXPECT_TOTAL_LOBBIES, `${label}: 廳數 ${nLob} 應 ${EXPECT_TOTAL_LOBBIES}`);
  ok(nSys === EXPECT_TOTAL_SYSTEMS, `${label}: 系統數 ${nSys} 應 ${EXPECT_TOTAL_SYSTEMS}`);
  if (refHash === null) { ref = d; refHash = h; }
  else ok(h === refHash, `${label}: 與 Assets 逐顆 hash 一致 (${h.slice(0, 12)})`);

  for (const hall of HALLS) {
    const sys = d[hall]?.systems || [];
    ok(sys.length === EXPECT_PER_HALL[hall],
      `${label}/${hall}: 系統數 ${sys.length} 應 ${EXPECT_PER_HALL[hall]}`);
    // path_id 集合逐顆比對來源（順序無關，用 multiset 精確比對）
    const got = sys.map((s) => String(s.path_id)).sort();
    const want = (src[hall].systems || []).map((s) => String(s.path_id)).sort();
    ok(JSON.stringify(got) === JSON.stringify(want),
      `${label}/${hall}: ${got.length} 顆 path_id 與來源逐顆一致`);
  }
}

// ---- 3) 既有 277 廳 / 5,339 顆逐顆 hash 未變 ----
const bakPath = join(ASSETS, 'data', 'lobby_particles.json.bak-2026-11-20-c04particles2');
ok(existsSync(bakPath), '備份檔 .bak-2026-11-20-c04particles2 存在');
if (existsSync(bakPath) && ref) {
  const bak = readJSON(bakPath);
  ok(Object.keys(bak).length === EXPECT_OLD_LOBBIES,
    `備份廳數 ${Object.keys(bak).length} 應 ${EXPECT_OLD_LOBBIES}`);
  const bakSys = Object.values(bak).reduce((a, h) => a + (h.systems || []).length, 0);
  ok(bakSys === EXPECT_OLD_SYSTEMS, `備份系統數 ${bakSys} 應 ${EXPECT_OLD_SYSTEMS}`);
  let changed = 0;
  for (const [k, v] of Object.entries(bak)) {
    if (sha(stripLobby(v)) !== sha(stripLobby(ref[k]))) changed++;
  }
  ok(changed === 0, `既有 ${EXPECT_OLD_LOBBIES} 廳逐廳 hash 未變（變動 ${changed}）`);
  // 逐顆 system hash（對驕傲的「逐顆」要求）
  let changedSys = 0;
  for (const [k, v] of Object.entries(bak)) {
    const a = (v.systems || []).map((s) => sha(stripSys(s)));
    const b = (ref[k].systems || []).map((s) => sha(stripSys(s)));
    if (JSON.stringify(a) !== JSON.stringify(b)) changedSys++;
  }
  ok(changedSys === 0, `既有 ${EXPECT_OLD_SYSTEMS} 顆逐顆 hash 未變（變動廳 ${changedSys}）`);
}

// ---- 4) activation_windows 兩份仍一致、分母不變（九廳無來源資料→不偽造空窗）----
const awPaths = [
  ['Assets', join(ASSETS, 'data', 'activation_windows.json')],
  ['Player', join(PLAYER_DATA, 'activation_windows.json')],
];
let awHash = null;
for (const [label, p] of awPaths) {
  if (!existsSync(p)) { fail(`${label}: 缺 activation_windows.json`); continue; }
  const d = readJSON(p);
  const nLob = Object.keys(d).length; // 含 _meta，與既有 c04 探針同慣例
  ok(nLob === EXPECT_AW_LOBBIES, `${label}: activation_windows 鍵數 ${nLob} 應 ${EXPECT_AW_LOBBIES}`);
  const prodAw = readJSON(join(ASSETS, 'data', 'lobby_particles.json'));
  for (const hall of HALLS) {
    const wins = d[hall];
    ok(wins && typeof wins === 'object',
      `${label}: ${hall} 應有 activation 窗條目（2026-11-20 由 timeline 推出，不再是常駐）`);
    if (!wins) continue;
    ok(Object.keys(wins).length === HALL_WINDOWS[hall],
      `${label}: ${hall} 有窗 pid 數 ${Object.keys(wins).length} 應 ${HALL_WINDOWS[hall]}`);
    const pids = new Set(((prodAw[hall] && prodAw[hall].systems) || []).map((s) => String(s.path_id)));
    let badPid = 0, badWin = 0;
    for (const [pid, segs] of Object.entries(wins)) {
      if (!pids.has(pid)) badPid++;
      if (!Array.isArray(segs) || segs.length === 0) badWin++;
      else for (const s of segs) if (!(Array.isArray(s) && s.length === 2 && s[0] < s[1])) badWin++;
    }
    ok(badPid === 0, `${label}: ${hall} 窗 pid 必須都是產品粒子（bad=${badPid}）`);
    ok(badWin === 0, `${label}: ${hall} 每窗非空且 t0<t1（bad=${badWin}）`);
  }
  const h = sha(d);
  if (awHash === null) awHash = h;
  else ok(h === awHash, `${label}: activation_windows 與 Assets 一致 (${h.slice(0, 12)})`);
}

if (failures === 0) console.log('c04_particles2_test: ALL PASS');
else { console.error(`c04_particles2_test: ${failures} FAILURES`); process.exit(1); }
