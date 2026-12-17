// c04_activation_test.mjs — C04 九廳 activation windows 驗收探針（純 node，無第三方依賴）
// 執行：cd ~/BA-MemorialLobby-Player && node tests/c04_activation_test.mjs
//
// 背景：九廳（ch0252/0320/0321/0322/0328/0368/0369/0379/0380）原無 activation_windows
// 條目 → Player 當常駐。本輪從 timeline ControlPlayableAsset clip + prefab PlayableDirector
// 綁定推導啟用窗，additive 寫入產品資料（既有 184 廳一 byte 不動）。
//
// 本探針鎖住（任務 §8）：
//   1) 九廳逐廳有窗（窗數 >0）；每窗 t0<t1 且有限；每窗 pid 在 lobby_particles 實際存在
//   2) Player/assets/data/activation_windows.json == Assets/data/activation_windows.json（逐鍵）
//   3) 既有 184 廳與備份 .bak-2026-11-20-c04actwin 逐鍵不變（值 + byte）；
//      2026-11-21 Control Track 全庫審計事後 additive 補窗的 17 廳例外：
//      只准「既有窗全留 + 新窗附加」，逐 pid 集合超集比對；沒被審計動到的廳仍 byte 級不變。
//   4) derived.json 與產品九廳逐窗一致
//   5) sources.windows 每窗有來源（bundle/clip_pid/track_pid/prefab_bundle/go_pid）
//   6) no_control 若某廳 0 control clip 須有 evidence（本輪九廳皆非 0）
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ASSETS = join(ROOT, '..', 'BA-MemorialLobby-Assets');
const AD = join(ASSETS, 'data');
const PD = join(ROOT, 'assets', 'data');
const PREP = '/home/augus/BA-Agent-Output39/data/prep';

const HALLS = [
  'ch0252_home', 'ch0320_home', 'ch0321_home', 'ch0322_home',
  'ch0328_home', 'ch0368_home', 'ch0369_home', 'ch0379_home', 'ch0380_home',
];
const C04 = new Set(HALLS);

let failures = 0;
const fail = (m) => { failures++; console.error('FAIL:', m); };
const ok = (c, m) => { if (c) console.log('PASS:', m); else fail(m); };
const readJSON = (p) => JSON.parse(readFileSync(p, 'utf8'));
const sha = (s) => createHash('sha256').update(s).digest('hex');
const canon = (o) => JSON.stringify(o, Object.keys(o).sort()) ;
const stable = (o) => JSON.stringify(sortDeep(o));
function sortDeep(o) {
  if (Array.isArray(o)) return o.map(sortDeep);
  if (o && typeof o === 'object') {
    const r = {};
    for (const k of Object.keys(o).sort()) r[k] = sortDeep(o[k]);
    return r;
  }
  return o;
}

// --- 讀檔 ---
const awProd = readJSON(join(AD, 'activation_windows.json'));
const awPlay = readJSON(join(PD, 'activation_windows.json'));
const bakPath = join(AD, 'activation_windows.json.bak-2026-11-20-c04actwin');
ok(existsSync(bakPath), '備份 activation_windows.json.bak-2026-11-20-c04actwin 存在');
const awBak = readJSON(bakPath);
const src = readJSON(join(AD, 'activation_windows_sources.json'));
const derived = readJSON(join(PREP, 'c04_actwin_derived.json'));
const noControl = existsSync(join(PREP, 'c04_actwin_no_control.json'))
  ? readJSON(join(PREP, 'c04_actwin_no_control.json')) : {};
const lp = readJSON(join(AD, 'lobby_particles.json'));

// --- 3) 既有 184 廳逐鍵不變；Control Track 審計授權增量例外 ---
const auditAdded = readJSON(join(PREP, 'actwin_audit_added.json'));
const auditBackup = readJSON(join(AD, 'activation_windows.json.bak-2026-11-21-actwin'));
const auditChanged = new Set(Object.keys(auditAdded));
const bakKeys = Object.keys(awBak).filter((k) => !C04.has(k));
const superset = (cur, old) =>
  Object.entries(old).every(([pid, ws]) =>
    Array.isArray(cur[pid]) && ws.every((w) => cur[pid].some((x) => stable(x) === stable(w))));
let changedExisting = [];
for (const k of bakKeys) {
  if (!(k in awProd)) { changedExisting.push(k + ':消失'); continue; }
  if (auditChanged.has(k)) {
    if (!superset(awProd[k], awBak[k])) changedExisting.push(k + ':審計增量非超集');
    // 與審計前備份逐 pid 比：舊 pid 全留、新 pid 只來自 added、每窗只增不減。
    const before = auditBackup[k] || {};
    const after = awProd[k] || {};
    const addedHere = auditAdded[k] || {};
    // 逐 pid：after 的多重集合 == before ⊎ added（窗可重複，故用計數而不是 set）。
    const bag = (ws) => (ws || []).map(stable).sort();
    const sameBag = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
    const exactAdditive = Object.keys(after).every((pid) =>
      pid in before || pid in addedHere
        ? sameBag(bag(after[pid]), [...bag(before[pid]), ...bag(addedHere[pid])].sort())
        : false);
    if (!exactAdditive) changedExisting.push(k + ':審計增量非「備份⊎added」多重集合');
  } else if (stable(awProd[k]) !== stable(awBak[k])) {
    changedExisting.push(k + ':值變');
  }
}
ok(changedExisting.length === 0,
   `既有 ${bakKeys.length} 廳逐鍵不變（${auditChanged.size} 審計授權廳為「舊窗全留＋新窗附加」超集，其餘 byte 不變）${changedExisting.length ? ' → ' + changedExisting.slice(0,5) : ''}`);
const newKeys = Object.keys(awProd).filter((k) => !k.startsWith('_') && !bakKeys.includes(k));
const allowedNew = new Set([...C04, ...auditChanged]);
const unexpected = newKeys.filter((k) => !allowedNew.has(k));
ok(unexpected.length === 0, `新增廳必須是 C04 九廳或 Control Track 審計授權廳（新增=${newKeys.length}，未授權=${unexpected.length}）`);

// byte 級：從兩份 raw 文字各抽出每個 top-level key 的 value 原文，逐一比對。
// （不用 JSON.stringify 重建——JS 會把 1000000000.0 序列化成 1000000000，
//   與寫檔的 Python serializer 不同，重建字串比對會假陽性。）
function topValueBlocks(raw) {
  const lines = raw.split('\n');
  const out = {};
  const re = /^ "((?:[^"\\]|\\.)*)": (.*)$/; // 恰一顆前置空格 = top-level property
  const starts = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(re);
    if (m) starts.push({ i, key: JSON.parse('"' + m[1] + '"'), first: m[2] });
  }
  for (let s = 0; s < starts.length; s++) {
    const cur = starts[s];
    const end = s + 1 < starts.length ? starts[s + 1].i : lines.length - 1;
    const parts = [cur.first, ...lines.slice(cur.i + 1, end)];
    let v = parts.join('\n').replace(/,\s*$/, '').trimEnd();
    out[cur.key] = v;
  }
  return out;
}
const bakRaw = readFileSync(bakPath, 'utf8');
const prodRaw = readFileSync(join(AD, 'activation_windows.json'), 'utf8');
const bakBlocks = topValueBlocks(bakRaw);
const prodBlocks = topValueBlocks(prodRaw);
const byteChanged = bakKeys.filter((k) => !auditChanged.has(k) && bakBlocks[k] !== prodBlocks[k]);
ok(byteChanged.length === 0,
   `未被審計授權的既有廳 value 原文 byte 級不變（排除 ${auditChanged.size} 審計增量廳）${byteChanged.length ? ' → ' + byteChanged.slice(0,5) : ''}`);

// --- 2) Player == Assets ---
ok(stable(awPlay) === stable(awProd), 'Player/assets/data/activation_windows.json == Assets/data/activation_windows.json（逐鍵）');

// --- 1) 九廳逐廳窗數 / t0<t1 / pid 在產品存在 ---
let totalWindows = 0;
const perHall = {};
for (const h of HALLS) {
  const wins = awProd[h];
  const pids = wins ? Object.keys(wins) : [];
  const n = pids.reduce((a, p) => a + (Array.isArray(wins[p]) ? wins[p].length : 0), 0);
  perHall[h] = n;
  totalWindows += n;
  const prodPids = new Set((lp[h]?.systems || []).map((s) => String(s.path_id)));
  let bad = [];
  for (const p of pids) {
    if (!prodPids.has(p)) bad.push(`pid ${p} 不在 lobby_particles`);
    for (const w of wins[p]) {
      if (!(Array.isArray(w) && w.length === 2)) { bad.push(`窗格式 ${JSON.stringify(w)}`); continue; }
      if (!(Number.isFinite(w[0]) && Number.isFinite(w[1]) && w[0] < w[1]))
        bad.push(`t0<t1 失敗 ${JSON.stringify(w)}`);
    }
  }
  const hasEvidence = (noControl[h]?.evidence) || (n > 0);
  ok(hasEvidence, `${h}: ${pids.length} pid / ${n} 窗${n === 0 ? '（0 窗需 no_control evidence）' : ''}${bad.length ? ' → ' + bad.slice(0,3) : ''}`);
  ok(bad.length === 0, `${h}: 所有窗 t0<t1 有限、pid 皆為產品實際粒子`);
}
ok(totalWindows > 0, `九廳總窗數 ${totalWindows} > 0`);

// --- 4) derived == 產品九廳 ---
for (const h of HALLS) {
  const a = stable(awProd[h] || {});
  const b = stable(derived[h] || {});
  ok(a === b, `${h}: 產品九廳窗 == derived.json（逐窗相等）`);
}

// --- 5) sources 每窗有來源 ---
const sw = src.windows || {};
let srcProblems = 0;
for (const h of HALLS) {
  const wins = awProd[h] || {};
  for (const [pid, ws] of Object.entries(wins)) {
    const samples = sw[h]?.[pid] || [];
    if (samples.length !== ws.length) { srcProblems++; continue; }
    for (const e of samples) {
      const ss = e.sources || [];
      if (!ss.length) { srcProblems++; continue; }
      for (const s of ss) {
        if (!s.bundle || !s.clip_pid || !s.track_pid || !s.prefab_bundle || !s.go_pid) {
          srcProblems++; break;
        }
      }
    }
  }
}
ok(srcProblems === 0, `sources.windows 每窗有來源（bundle/clip_pid/track_pid/prefab_bundle/go_pid）${srcProblems ? ' → ' + srcProblems + ' 個問題' : ''}`);

// --- 6) 117 窗 hash Signature（可重跑指紋）---
const sig = sha(stable(Object.fromEntries(HALLS.map((h) => [h, awProd[h]]))));
console.log('SIGNATURE', sig);
console.log('PER_HALL', JSON.stringify(perHall));
console.log(`RESULT: ${failures === 0 ? 'ALL PASS' : failures + ' FAIL'} (total ${totalWindows} windows)`);
if (failures) process.exit(1);
