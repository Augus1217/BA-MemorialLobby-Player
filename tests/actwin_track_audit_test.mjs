// actwin_track_audit_test.mjs — 166 廳 ControlTrack clip ↔ activation_windows 審計鎖定探針
// （純 node，無第三方依賴）
// 執行：cd ~/BA-MemorialLobby-Player && node tests/actwin_track_audit_test.mjs
//
// 背景：actwin_audit.dwf.ts 對 timeline_full.json 全部 ControlTrack clip 重算啟用窗：
//   預期窗 = [clip.start, clip.start + clip.duration]；產品 activation_windows 任一 pid
//   有窗在 ±1e-3 內相等即命中；未命中者由審計記錄為 discrepancy，漏窗修復員以
//   actwin_audit_added.json（{hall:{pid:[[t0,t1]]}}）additive 併進產品（{} 空紀錄＝
//   獨立重算後無可加窗的修復裁決），並同步 Player copy。備份：
//   Assets/data/activation_windows.json.bak-2026-11-21-actwin（存在才建）。
//
// 本探針鎖住：
//   A1 scan 的 halls_scanned / tracks / clips == timeline_full 重算（有 ControlTrack 的廳）
//   A2 per_hall 逐廳 tracks/clips == 重算；unmatched 內部一致且每筆 discrepancy 對得到 TF clip
//   B1 每個 ControlTrack clip 在 Assets 產品有一個 pid 的窗 ±1e-3 相符；不符者必須被
//      scan discrepancy 記錄（hall + 預期窗）
//   B2 Player copy 同 B1（審計同步後兩份必須都成立）
//   B3 discrepancy 廳都在 actwin_audit_added.json 有修復紀錄
//   B4 7 個「仍無窗」clip 都在 actwin_unbound_clips.json 有裁決（closure 全包 NOT-BOUND）
//   E  unbound_revisit_decision.json 逐 clip verdict 必為終局 HAS_TARGET 或 EXCLUDED
//      （UNRESOLVED 不算終局 → FAIL）；HAS_TARGET 且已補窗者：unbound_revisit_added.json
//      須有對應 {hall,pid,[t0,t1]} 且產品（Assets 與 Player copy）activation_windows 有該窗
//      （尚未補窗者印 PENDING，不算失敗）；EXCLUDED 者：actwin_unbound_clips.json 仍須
//      有該 clip 的 NOT-BOUND 證據（舊 B4 聚合之外逐筆鎖定）；最後印 HAS_TARGET/EXCLUDED/
//      UNRESOLVED 統計
//   C  若 scan 0 discrepancy：discrepancies.length === 0 且產品未被本次審計改動
//      （備份不存在，或備份 JSON 等於產品）
//   D  最後印總數
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ASSETS = join(ROOT, '..', 'BA-MemorialLobby-Assets');
const PREP = '/home/augus/BA-Agent-Output39/data/prep';
const TF = '/home/augus/BA-Agent-Archive/BA-Agent-Output17/data/timeline_full.json';
const BAK = join(ASSETS, 'data', 'activation_windows.json.bak-2026-11-21-actwin');
const EPS = 1e-3;

let total = 0, failures = 0;
const ok = (c, m) => { total++; if (c) console.log('PASS:', m); else { failures++; console.error('FAIL:', m); } };
const readJSON = (p) => JSON.parse(readFileSync(p, 'utf8'));
const eq = (a, b) => Math.abs(a - b) <= EPS;
const sortDeep = (o) => Array.isArray(o) ? o.map(sortDeep)
  : (o && typeof o === 'object')
    ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sortDeep(o[k])]))
    : o;
const jsonEqual = (a, b) => JSON.stringify(sortDeep(a)) === JSON.stringify(sortDeep(b));

// --- 讀檔 ---
const scan = readJSON(join(PREP, 'actwin_audit_scan.json'));
const added = readJSON(join(PREP, 'actwin_audit_added.json'));
const tf = readJSON(TF);
const awAssets = readJSON(join(ASSETS, 'data', 'activation_windows.json'));
const awPlayer = readJSON(join(ROOT, 'assets', 'data', 'activation_windows.json'));
const bakExists = existsSync(BAK);
const awBak = bakExists ? readJSON(BAK) : null;

// --- 從 timeline_full 重算：hall → {tracks, clips:[{track,t0,t1}]} ---
const rec = new Map();
for (const [hall, v] of Object.entries(tf)) {
  const tracks = [];
  for (const tl of (v.timelines || []))
    for (const tr of (tl.tracks || []))
      if (tr.class === 'UnityEngine.Timeline.ControlTrack') tracks.push(tr);
  if (!tracks.length) continue;
  const clips = [];
  for (const tr of tracks)
    for (const c of (tr.clips || []))
      clips.push({ track: tr.name || '', t0: Number(c.start), t1: Number(c.start) + Number(c.duration) });
  rec.set(hall, { tracks: tracks.length, clips });
}
let recTracks = 0, recClips = 0;
for (const r of rec.values()) { recTracks += r.tracks; recClips += r.clips.length; }

// --- A1 scan 總數 vs 重算 ---
ok(scan.halls_scanned === rec.size,
  `A1 halls_scanned ${scan.halls_scanned} == timeline_full 有 ControlTrack 的廳 ${rec.size}`);
ok(scan.tracks === recTracks,
  `A1 tracks ${scan.tracks} == ControlTrack 總數 ${recTracks}`);
ok(scan.clips === recClips,
  `A1 clips ${scan.clips} == ControlTrack clip 總數 ${recClips}`);

// --- A2 per_hall 逐廳 + discrepancy 內部一致 ---
const scanHalls = Object.keys(scan.per_hall || {});
const recHallList = [...rec.keys()].sort();
let perHallBad = 0;
for (const h of recHallList) {
  const ph = scan.per_hall[h];
  if (!ph || ph.tracks !== rec.get(h).tracks || ph.clips !== rec.get(h).clips.length) perHallBad++;
}
ok(scanHalls.length === recHallList.length && !scanHalls.some((h) => !rec.has(h)) && perHallBad === 0,
  `A2 per_hall ${scanHalls.length} 廳與重算逐廳 tracks/clips 一致（不符 ${perHallBad}）`);
const sumUnmatched = scanHalls.reduce((s, h) => s + (scan.per_hall[h].unmatched || 0), 0);
ok(sumUnmatched === scan.discrepancies.length,
  `A2 per_hall.unmatched 總和 ${sumUnmatched} == discrepancies ${scan.discrepancies.length}`);
let discHallsBad = 0;
for (const d of scan.discrepancies) {
  const n = scan.discrepancies.filter((x) => x.hall === d.hall).length;
  if ((scan.per_hall[d.hall] || {}).unmatched !== n) discHallsBad++;
}
ok(discHallsBad === 0, `A2 每廳 discrepancy 筆數 == per_hall.unmatched（不符 ${discHallsBad}）`);
let discOrphan = 0;
for (const d of scan.discrepancies) {
  const r = rec.get(d.hall);
  const hit = r && r.clips.some((c) => eq(c.t0, d.start) && eq(c.t1, d.start + d.duration));
  if (!hit) { discOrphan++; console.error(`  孤兒 discrepancy: ${d.hall}/${d.track} [${d.start},${d.start + d.duration}]`); }
}
ok(discOrphan === 0, `A2 每筆 discrepancy 的預期窗對得到 TF clip（孤兒 ${discOrphan}）`);

// --- B1/B2 逐 clip 對窗 ---
const winMatch = (aw, hall, t0, t1) => {
  const pids = aw[hall] || {};
  for (const pid of Object.keys(pids))
    for (const w of (pids[pid] || []))
      if (Array.isArray(w) && w.length === 2 && eq(w[0], t0) && eq(w[1], t1)) return pid;
  return null;
};
const discCovered = (hall, t0, t1) =>
  scan.discrepancies.some((d) => d.hall === hall && eq(d.start, t0) && eq(d.start + d.duration, t1));
const auditOneFile = (label, aw) => {
  let matched = 0;
  const uncovered = [];
  for (const [hall, r] of rec) {
    for (const c of r.clips) {
      if (winMatch(aw, hall, c.t0, c.t1)) { matched++; continue; }
      if (!discCovered(hall, c.t0, c.t1)) uncovered.push(`${hall}/${c.track} [${c.t0},${c.t1}]`);
    }
  }
  ok(uncovered.length === 0,
    `B ${label}: ${recClips} clips 中 ${matched} 有 ±1e-3 相符窗，` +
    `${recClips - matched} 為 scan 已記錄 discrepancy（未被記錄的不符 clip：${uncovered.length}）` +
    (uncovered.length ? ` → 例：${uncovered.slice(0, 4).join('; ')}` : ''));
  return matched;
};
const matchedAssets = auditOneFile('Assets 產品 activation_windows', awAssets);
const matchedPlayer = auditOneFile('Player copy activation_windows', awPlayer);

// --- B4 7 個「仍無窗」clip 必須是已裁決的 unbound clip（不是未處理缺口）---
const unbound = readJSON(join(PREP, 'actwin_unbound_clips.json'));
const unboundKeys = new Set((unbound.clips || []).map((c) =>
  `${c.hall}|${c.track}|${c.t0}|${c.t1}`));
const stillUnmatched = [];
for (const [hall, r] of rec)
  for (const c of r.clips)
    if (!winMatch(awAssets, hall, c.t0, c.t1))
      stillUnmatched.push(`${hall}|${c.track}|${c.t0}|${c.t1}`);
const undecided = stillUnmatched.filter((k) => !unboundKeys.has(k));
ok(stillUnmatched.length === unboundKeys.size && undecided.length === 0,
  `B4 Assets 仍無窗的 ${stillUnmatched.length} clip 全部在 actwin_unbound_clips.json 有 EXCLUDED 裁決（未裁決 ${undecided.length}）` +
  (undecided.length ? ` → ${undecided.slice(0, 3).join('; ')}` : ''));
ok((unbound.clips || []).every((c) => c.binding === 'NOT-BOUND' && c.bundles_scanned >= 19 && c.directors_found >= 1),
  `B4 每筆 unbound 證據皆為 closure 全包掃描 NOT-BOUND（${(unbound.clips || []).length} 筆）`);

// --- E unbound_revisit 裁決鎖定：7 個無窗 clip 的終局裁決必須可執行 ---
const revisitPath = join(PREP, 'unbound_revisit_decision.json');
const revisitAddedPath = join(PREP, 'unbound_revisit_added.json');
const revisitExists = existsSync(revisitPath);
ok(revisitExists, 'E0 unbound_revisit_decision.json 存在');
const revisit = revisitExists ? readJSON(revisitPath) : null;
const revisitClips = (revisit && Array.isArray(revisit.clips)) ? revisit.clips : [];
const revisitAddedExists = existsSync(revisitAddedPath);
const revisitAdded = revisitAddedExists ? readJSON(revisitAddedPath) : null;
const findUnboundEntry = (hall, track, t0, t1) =>
  (unbound.clips || []).find((c) => c.hall === hall && c.track === track && eq(c.t0, t0) && eq(c.t1, t1)) || null;
const findDecisionEntry = (hall, track, t0, t1) =>
  revisitClips.find((d) => d.hall === hall && d.track === track && eq(d.t0, t0) && eq(d.t1, t1)) || null;
// pid 是 64-bit 大整數，經 JSON number 解析可能失真：先比對 exact 字串鍵，再以相對容差比對數值鍵
const matchPidKey = (pidKeys, pid) => {
  const s = String(pid);
  if (pidKeys.includes(s)) return s;
  const p = Number(pid);
  for (const k of pidKeys) {
    const n = Number(k);
    if (Number.isFinite(n) && Number.isFinite(p) && Math.abs(n - p) <= Math.abs(p) * 1e-12) return k;
  }
  return null;
};
const hasWindowForPid = (aw, hall, pidKey, t0, t1) =>
  ((aw[hall] || {})[pidKey] || []).some((w) => Array.isArray(w) && w.length === 2 && eq(w[0], t0) && eq(w[1], t1));
const revisitCounts = { HAS_TARGET: 0, EXCLUDED: 0, UNRESOLVED: 0, other: 0 };
for (const d of revisitClips) {
  if (d.verdict === 'HAS_TARGET' || d.verdict === 'EXCLUDED' || d.verdict === 'UNRESOLVED') revisitCounts[d.verdict]++;
  else revisitCounts.other++;
}
ok(revisitClips.length > 0, `E0 unbound_revisit_decision.json 有 ${revisitClips.length} 筆 clip 裁決`);
// E1 逐 clip：verdict 必為終局裁決（UNRESOLVED 或其他值都 FAIL）
let revisitVerdictBad = 0;
for (const d of revisitClips) {
  const terminal = d.verdict === 'HAS_TARGET' || d.verdict === 'EXCLUDED';
  if (!terminal) revisitVerdictBad++;
  ok(terminal,
    `E1 revisit ${d.hall}/${d.track} [${d.t0},${d.t1}] verdict=${d.verdict} 是終局裁決（HAS_TARGET 或 EXCLUDED）`);
}
// E1b actwin_unbound_clips 的每個 clip 都必須有對應裁決（缺裁決＝實質 UNRESOLVED）
const undecidedUnbound = (unbound.clips || [])
  .filter((c) => !findDecisionEntry(c.hall, c.track, c.t0, c.t1))
  .map((c) => `${c.hall}/${c.track} [${c.t0},${c.t1}]`);
ok(undecidedUnbound.length === 0,
  `E1b actwin_unbound_clips 的 ${(unbound.clips || []).length} clip 全部在 unbound_revisit_decision.json 有裁決（缺 ${undecidedUnbound.length}）` +
  (undecidedUnbound.length ? ` → ${undecidedUnbound.slice(0, 3).join('; ')}` : ''));
// E2 HAS_TARGET 且已補窗：unbound_revisit_added.json 的 {hall,pid,[t0,t1]} 與產品窗必須雙向成立
let revisitPending = 0;
for (const d of revisitClips) {
  if (d.verdict !== 'HAS_TARGET') continue;
  ok(d.targetPid !== null && d.targetPid !== undefined,
    `E2 revisit HAS_TARGET ${d.hall}/${d.track} [${d.t0},${d.t1}] 有記錄 targetPid`);
  if (d.targetPid === null || d.targetPid === undefined) continue;
  const addedPid = matchPidKey(Object.keys((revisitAdded && revisitAdded[d.hall]) || {}), d.targetPid);
  const addedHas = !!(addedPid && hasWindowForPid(revisitAdded || {}, d.hall, addedPid, d.t0, d.t1));
  const assetsPid = matchPidKey(Object.keys(awAssets[d.hall] || {}), d.targetPid);
  const assetsHas = !!(assetsPid && hasWindowForPid(awAssets, d.hall, assetsPid, d.t0, d.t1));
  const playerPid = matchPidKey(Object.keys(awPlayer[d.hall] || {}), d.targetPid);
  const playerHas = !!(playerPid && hasWindowForPid(awPlayer, d.hall, playerPid, d.t0, d.t1));
  if (!addedHas && !assetsHas && !playerHas) {
    revisitPending++;
    console.log(`PENDING: revisit HAS_TARGET ${d.hall}/${d.track} [${d.t0},${d.t1}] pid=${d.targetPid} 尚未補窗（E2 窗同步斷言待補窗後生效）`);
    continue;
  }
  ok(addedHas,
    `E2 revisit HAS_TARGET ${d.hall}/${d.track} [${d.t0},${d.t1}] pid=${addedPid ?? d.targetPid} 在 unbound_revisit_added.json 有 {hall,pid,[t0,t1]}`);
  ok(assetsHas,
    `E2 revisit HAS_TARGET ${d.hall}/${d.track} [${d.t0},${d.t1}] Assets 產品 activation_windows pid=${assetsPid ?? d.targetPid} 有該窗`);
  ok(playerHas,
    `E2 revisit HAS_TARGET ${d.hall}/${d.track} [${d.t0},${d.t1}] Player copy activation_windows pid=${playerPid ?? d.targetPid} 有該窗`);
}
// E3 EXCLUDED：actwin_unbound_clips.json 仍須有該 clip 的 NOT-BOUND 證據（舊 B4 聚合覆蓋，此處逐筆鎖定）
let revisitExcludedBad = 0;
for (const d of revisitClips) {
  if (d.verdict !== 'EXCLUDED') continue;
  const u = findUnboundEntry(d.hall, d.track, d.t0, d.t1);
  const good = !!(u && u.binding === 'NOT-BOUND' && u.bundles_scanned >= 19 && u.directors_found >= 1);
  if (!good) revisitExcludedBad++;
  ok(good,
    `E3 revisit EXCLUDED ${d.hall}/${d.track} [${d.t0},${d.t1}] 在 actwin_unbound_clips.json 仍有 NOT-BOUND 證據` +
    (u ? `（bundles_scanned=${u.bundles_scanned}, directors_found=${u.directors_found}）` : '（該 clip 不在 unbound 檔或區間不符）'));
}

// --- B3 discrepancy 廳都有修復紀錄 ---
const discHalls = [...new Set(scan.discrepancies.map((d) => d.hall))];
const noFix = discHalls.filter((h) => !(typeof added[h] === 'object' && added[h] !== null));
ok(noFix.length === 0,
  `B3 discrepancy 廳 ${discHalls.length} 都在 actwin_audit_added.json 有修復紀錄` +
  (noFix.length ? `（缺：${noFix.join(', ')}）` : ''));

// --- C 0-discrepancy 分支：產品未被本次審計改動 ---
if (scan.discrepancies.length === 0) {
  ok(scan.discrepancies.length === 0, `C discrepancies.length === 0`);
  const unchanged = !bakExists || (jsonEqual(awBak, awAssets) && jsonEqual(awBak, awPlayer));
  ok(unchanged,
    `C 產品未被本次審計改動（備份${bakExists
      ? (jsonEqual(awBak, awAssets) && jsonEqual(awBak, awPlayer) ? '存在且 JSON 等於產品' : '存在但不等於產品')
      : '不存在'}）`);
} else {
  console.log(`SKIP: 0-discrepancy 分支未執行（scan 記錄 ${scan.discrepancies.length} 筆 discrepancy，走「已修復」路徑）`);
}

// --- D 總數 ---
const emptyFix = discHalls.filter((h) => !Object.keys(added[h] || {}).length);
console.log('TOTALS', JSON.stringify({
  halls_scanned: rec.size,
  control_tracks: recTracks,
  control_clips: recClips,
  clips_matched_assets: matchedAssets,
  clips_matched_player: matchedPlayer,
  clips_unmatched_recorded_assets: recClips - matchedAssets,
  discrepancies: scan.discrepancies.length,
  discrepancy_halls: discHalls.length,
  fix_record_halls: discHalls.length - noFix.length,
  fix_record_halls_empty: emptyFix.length,
  revisit_has_target: revisitCounts.HAS_TARGET,
  revisit_excluded: revisitCounts.EXCLUDED,
  revisit_unresolved: revisitCounts.UNRESOLVED,
  revisit_other_verdict: revisitCounts.other,
  revisit_pending_window_add: revisitPending,
  revisit_excluded_notbound_missing: revisitExcludedBad,
  assertions: total,
  failures,
}));
console.log(`RESULT: ${failures === 0 ? 'ALL PASS' : failures + ' FAIL'} (${total} assertions)`);
if (failures) process.exit(1);
