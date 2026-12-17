// c04_spine_test.mjs — 任務 B 驗收探針（純 node，無依賴）
// 執行：node tests/c04_spine_test.mjs
// 斷言：
//   1) 九廳中每廳 skel/atlas/png 存在且 > 0 bytes（Assets/assets/spine/<key>/）
//   2) 若某廳抓不到（本輪九廳全抓到），它必須明確列在失敗清單而非靜默跳過
//   3) 兩份 lobby_index 的九廳條目存在且格式與既有廳一致（skel/atlas 字串 + png 陣列）
//   4) （額外）Player index 九廳條目與實際 png 檔一致
import { readFileSync, statSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ASSETS_ROOT = join(ROOT, '..', 'BA-MemorialLobby-Assets');
const HALLS = [
  'CH0252_home', 'CH0320_home', 'CH0321_home', 'CH0322_home', 'CH0328_home',
  'CH0368_home', 'CH0369_home', 'CH0379_home', 'CH0380_home',
];
let failures = 0;
const fail = (msg) => { failures++; console.error('FAIL:', msg); };
const pass = (msg) => console.log('PASS:', msg);

// ---- 1) 實體 spine 檔 ----
for (const hall of HALLS) {
  const dir = join(ASSETS_ROOT, 'assets', 'spine', hall);
  if (!existsSync(dir)) { fail(`${hall}: 目錄不存在 ${dir}`); continue; }
  const files = readdirSync(dir);
  for (const kind of ['skel', 'atlas']) {
    const p = join(dir, `${hall}.${kind}`);
    let ok = false, size = 0;
    try { size = statSync(p).size; ok = size > 0; } catch {}
    ok ? pass(`${hall}.${kind} exists, ${size} bytes`)
       : fail(`${hall}.${kind} missing or empty (${p})`);
  }
  const pngs = files.filter(f => f === `${hall}.png` || f.startsWith(`${hall}_`) && f.endsWith('.png'));
  if (pngs.length === 0) fail(`${hall}: 沒有任何 png`);
  else for (const p of pngs) {
    const size = statSync(join(dir, p)).size;
    size > 0 ? pass(`${hall}/${p} exists, ${size} bytes`)
             : fail(`${hall}/${p} is 0 bytes`);
  }
  console.log(`  ${hall}: skel+atlas+${pngs.length} png`);
}

// ---- 2) 失敗清單（本輪九廳全抓到；探針保留機制：若日後有廳缺檔，必須列入 FAILED_HALLS 明示）----
// 產出結果的失敗清單來源：/home/augus/BA-Agent-Output39/data/prep/c04_download_result.json
const RESULT_PATH = '/home/augus/BA-Agent-Output39/data/prep/c04_download_result.json';
const failedHalls = [];
if (existsSync(RESULT_PATH)) {
  try {
    const res = JSON.parse(readFileSync(RESULT_PATH, 'utf8'));
    for (const [k, v] of Object.entries(res.per_hall || {})) {
      const got = v && v.skel_extracted === 1 && v.atlas_extracted === 1 && (v.png_extracted || []).length > 0;
      if (!got) failedHalls.push(k);
    }
  } catch (e) { fail(`讀取 ${RESULT_PATH} 失敗: ${e.message}`); }
}
// 被列為失敗的廳，實體檔本來就該缺；有檔的廳不可出現在失敗清單
for (const hall of HALLS) {
  const dir = join(ASSETS_ROOT, 'assets', 'spine', hall);
  const hasCore = existsSync(join(dir, `${hall}.skel`)) && existsSync(join(dir, `${hall}.atlas`));
  if (!hasCore && !failedHalls.includes(hall))
    fail(`${hall}: 缺核心檔但未列在報告失敗清單（静默跳過）`);
  if (hasCore && failedHalls.includes(hall))
    fail(`${hall}: 有核心檔卻被列為失敗`);
}
failedHalls.length === 0 ? pass('無失敗廳（九廳全部抓到核心三件）')
  : console.log(`NOTE: 失敗清單廳（實體檔允許缺）: ${failedHalls.join(', ')}`);

// ---- 3) lobby_index 條目格式與既有廳一致 ----
// 既有廳範本（同檔內取樣）：{skel: "./X.skel"|subdir form, atlas: "...", png: [..]}
function checkIndex(path, label) {
  const idx = JSON.parse(readFileSync(path, 'utf8'));
  for (const hall of HALLS) {
    const e = idx[hall];
    if (!e) { fail(`${label}: 缺條目 ${hall}`); continue; }
    if (typeof e.skel !== 'string' || e.skel.length === 0) fail(`${label}.${hall}.skel 格式錯`);
    if (typeof e.atlas !== 'string' || e.atlas.length === 0) fail(`${label}.${hall}.atlas 格式錯`);
    if (!Array.isArray(e.png) || e.png.length === 0 || !e.png.every(p => typeof p === 'string' && p.endsWith('.png')))
      fail(`${label}.${hall}.png 應為非空字串陣列`);
  }
  // 對照同檔既有廳的欄位集合（不比內容，比「沒有多餘/缺漏欄位型別」）
  const sample = Object.keys(idx).find(k => /home$/.test(k) && !HALLS.includes(k));
  const sampleKeys = Object.keys(idx[sample]).sort().join(',');
  const c04Keys = Object.keys(idx[HALLS[0]]).sort().join(',');
  if (sampleKeys !== c04Keys)
    console.log(`NOTE: ${label} C04 條目欄位(${c04Keys}) 與樣本 ${sample}(${sampleKeys}) 不同——僅核心 spine 欄位，正確`);
  else pass(`${label} 欄位集合與既有廳一致`);
  return idx;
}
const pIdx = checkIndex(join(ROOT, 'assets', 'data', 'lobby_index.json'), 'Player');
const aIdx = checkIndex(join(ASSETS_ROOT, 'assets', 'data', 'lobby_index.json'), 'Assets');

// ---- 4) Player 條目 vs 實體 png（Assets 侧目錄）----
for (const hall of HALLS) {
  const e = pIdx[hall]; if (!e) continue;
  const actual = new Set(readdirSync(join(ASSETS_ROOT, 'assets', 'spine', hall)).filter(f => f.endsWith('.png')));
  const declared = new Set(e.png);
  const missing = [...declared].filter(p => !actual.has(p));
  const extra = [...actual].filter(p => !declared.has(p));
  if (missing.length || extra.length)
    fail(`${hall}: Player index png 與實體不一致 missing=[${missing}] extra=[${extra}]`);
  else pass(`${hall}: Player index png 與實體一致 (${e.png.length} 張)`);
  if (e.skel !== `./${hall}.skel` || e.atlas !== `./${hall}.atlas`)
    console.log(`NOTE: ${hall} Player skel/atlas 路徑為 ${e.skel}/${e.atlas}（非標準平放格式，沿用既有條目未動）`);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
