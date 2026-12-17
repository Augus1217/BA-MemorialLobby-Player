// c04_full_extract_test.mjs — C04 九廳「完整重解」（非 spine-only）驗收探針（純 node，無依賴）
// 執行：node tests/c04_full_extract_test.mjs
//
// 背景：上輪 C04 九廳只用 --spine-only 抽了 skel/atlas/png（ba_spine_extractor.py:196-197
// 把非 SPINE_TYPES 物件 continue、:219-223 誤標 ALL-FAILED）。本輪去掉 --spine-only 重解後，
// 每廳補上完整的 dependency 資料。本探針斷言：
//   1) Assets 端每廳完整集的「類別」與既有完整廳 Airi_home 對得上：
//      PPPV×N、Timeline、Atlas、SkeletonData、動作config、材質json、Recorded、skel/atlas/png
//   2) 每廳 Timeline 檔存在且 >0 bytes（並可解析）
//   3) 每廳所有 json 可解析、無 0-byte 檔、無「未分類」檔案殘留
//   4) 缺類必須明列在 c04_full_extract_result.json 的 per_hall.<hall>.missing_categories
//      （不靜默）；結果 JSON 記的 counts 必須與目錄實況一致
//   5) Player 端每廳 assets/spine/<hall>/ 有動作config＋skel/atlas/png（比照 Player/assets/spine/Airi_home
//      的子集慣例：Player 端不收 PPPV/Timeline/Atlas/SkeletonData/材質/Recorded）
import { readFileSync, statSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ASSETS_ROOT = join(ROOT, '..', 'BA-MemorialLobby-Assets');
const HALLS = [
  'CH0252_home', 'CH0320_home', 'CH0321_home', 'CH0322_home', 'CH0328_home',
  'CH0368_home', 'CH0369_home', 'CH0379_home', 'CH0380_home',
];
const RESULT_PATH = '/home/augus/BA-Agent-Output39/data/prep/c04_full_extract_result.json';

let failures = 0;
const fail = (msg) => { failures++; console.error('FAIL:', msg); };
const pass = (msg) => console.log('PASS:', msg);

// ---- 分類器（類別定義取自既有完整廳 Airi_home 實際檔名集）----
// hall = 'CH0252_home' 等目錄名
function classify(hall, f) {
  // Timeline 檔名用 KEY（去 _home 後綴）：CH0252_Timeline.json / Airi_Timeline.json
  const key = hall.replace(/_home$/, '');
  if (f === `${hall}.skel` || f === `${hall}.atlas`) return 'spine_core';
  if (f.startsWith(`${hall}`) && f.endsWith('.png')) return 'spine_png';
  if (f === `${key}_Timeline.json`) return 'timeline';
  if (f === `${hall}_Atlas.json`) return 'atlas_json';
  if (f === `${hall}_SkeletonData.json`) return 'skeletondata_json';
  if (new RegExp(`^${hall}-[A-Za-z0-9_]+\\.json$`).test(f)) return 'motion';
  if (f.startsWith('PPPV_Lobby_') && f.endsWith('.json')) return 'pppv';
  if (/^Recorded.*\.json$/.test(f)) return 'recorded';
  if (f.endsWith('.json')) return 'materials'; // Airi_home: Airi_home_Airi_home{,2}.json
  return null; // 未分類＝失敗
}
const CATS = ['motion', 'pppv', 'timeline', 'atlas_json', 'skeletondata_json', 'materials', 'recorded', 'spine_core', 'spine_png'];

// ---- 0) 基準廳 sanity：Airi_home 本身七類齊全（基準若動了，探針要先響）----
{
  const dir = join(ASSETS_ROOT, 'assets', 'spine', 'Airi_home');
  if (!existsSync(dir)) { fail(`基準廳不存在: ${dir}`); }
  else {
    const counts = {};
    for (const f of readdirSync(dir)) {
      const c = classify('Airi_home', f);
      if (!c) { fail(`基準廳出現未分類檔 ${f}（分類器需更新）`); continue; }
      counts[c] = (counts[c] || 0) + 1;
    }
    for (const c of CATS) {
      if (!counts[c]) fail(`基準廳 Airi_home 缺類別 ${c}（基準已變，本探針的分類定義需重校）`);
      else counts[c] && pass(`基準 Airi_home.${c} = ${counts[c]}`);
    }
  }
}

// ---- 1) 九廳 Assets 端完整集 ----
let result = null;
if (existsSync(RESULT_PATH)) {
  try { result = JSON.parse(readFileSync(RESULT_PATH, 'utf8')); }
  catch (e) { fail(`讀取 ${RESULT_PATH} 失敗: ${e.message}`); }
} else {
  fail(`結果 JSON 不存在: ${RESULT_PATH}（缺類靜默檢查無從比對）`);
}

const perHallMissing = {};
for (const hall of HALLS) {
  const dir = join(ASSETS_ROOT, 'assets', 'spine', hall);
  if (!existsSync(dir)) { fail(`${hall}: Assets 目錄不存在 ${dir}`); perHallMissing[hall] = CATS.slice(); continue; }
  const counts = {};
  const unknown = [];
  for (const f of readdirSync(dir)) {
    const c = classify(hall, f);
    if (!c) { unknown.push(f); continue; }
    counts[c] = (counts[c] || 0) + 1;
    const st = statSync(join(dir, f));
    if (st.size === 0) fail(`${hall}/${f}: 0 bytes`);
    if (f.endsWith('.json')) {
      try { JSON.parse(readFileSync(join(dir, f), 'utf8')); }
      catch (e) { fail(`${hall}/${f}: JSON 解析失敗 ${e.message}`); }
    }
  }
  if (unknown.length) fail(`${hall}: 未分類檔案 ${unknown.join(', ')}（不得靜默混入）`);

  // Timeline 明確斷言：存在、>0 bytes（分類器已計入，這裡再加尺寸）
  const tl = join(dir, `${hall.replace(/_home$/, '')}_Timeline.json`);
  let tlOk = false, tlSize = 0;
  try { tlSize = statSync(tl).size; tlOk = tlSize > 0; } catch {}
  tlOk ? pass(`${hall}: ${hall}_Timeline.json exists, ${tlSize} bytes`)
       : fail(`${hall}: Timeline 缺失或空 (${tl})`);

  const missing = CATS.filter(c => !counts[c]);
  perHallMissing[hall] = missing;

  // 每類 vs 既有完整廳類別集合：Airi 七類齊 → 每廳都不得缺任一類，除非明列失敗清單
  const res = result && result.per_hall && result.per_hall[hall];
  const recordedMissing = (res && Array.isArray(res.missing_categories)) ? res.missing_categories : null;
  if (missing.length === 0) {
    pass(`${hall}: 類別齊全（${CATS.map(c => `${c}=${counts[c] ?? 0}`).join(' ')}）`);
    if (recordedMissing && recordedMissing.length)
      fail(`${hall}: 結果 JSON 標記缺 ${recordedMissing.join(',')} 但實際目錄齊全（報告與實況不一致）`);
  } else {
    if (!recordedMissing)
      fail(`${hall}: 缺類別 [${missing.join(',')}] 且結果 JSON 無 missing_categories 欄（靜默缺漏）`);
    else if (missing.some(c => !recordedMissing.includes(c)))
      fail(`${hall}: 實缺 [${missing.join(',')}] 未全部明列於結果 JSON（列了 [${recordedMissing.join(',')}]）`);
    else
      console.log(`NOTE: ${hall} 缺 [${missing.join(',')}]，已明列於結果 JSON 失敗清單`);
  }

  // counts 與結果 JSON 逐類一致（抽取實況 vs 產品目錄）
  if (res && res.counts) {
    for (const c of CATS) {
      const rec = res.counts[c], act = counts[c] ?? 0;
      if (typeof rec === 'number' && rec !== act)
        fail(`${hall}: 類別 ${c} 結果JSON記 ${rec} 但目錄實況 ${act}`);
    }
    if (typeof res.total_files === 'number') {
      const act = readdirSync(dir).length;
      if (res.total_files !== act)
        fail(`${hall}: total_files 結果JSON記 ${res.total_files} 但目錄實況 ${act}`);
    }
  }
}

// ---- 2) Player 端子集（比照 Player/assets/spine/Airi_home：動作config＋skel/atlas/png）----
for (const hall of HALLS) {
  const pdir = join(ROOT, 'assets', 'spine', hall);
  if (!existsSync(pdir)) { fail(`${hall}: Player 目錄不存在 ${pdir}`); continue; }
  const adir = join(ASSETS_ROOT, 'assets', 'spine', hall);
  const expected = readdirSync(adir).filter(f => {
    const c = classify(hall, f);
    return c === 'motion' || c === 'spine_core' || c === 'spine_png';
  });
  const actual = new Set(readdirSync(pdir));
  const missingP = expected.filter(f => !actual.has(f));
  const extraP = [...actual].filter(f => !classify(hall, f) || !expected.includes(f));
  if (missingP.length) fail(`${hall}: Player 端缺 ${missingP.join(', ')}`);
  else if (extraP.length) fail(`${hall}: Player 端多出非慣例檔 ${extraP.join(', ')}（Player 子集只收 motion＋spine 三件組）`);
  else {
    let bad = 0;
    for (const f of expected) {
      const sp = join(pdir, f), ap = join(adir, f);
      const s1 = statSync(sp).size, s2 = statSync(ap).size;
      if (s1 === 0 || s1 !== s2) { fail(`${hall}/${f}: Player(${s1}) vs Assets(${s2}) 尺寸不符或 0`); bad++; }
    }
    if (!bad) pass(`${hall}: Player 子集與 Assets 端一致（${expected.length} 檔：motion+skel/atlas/png）`);
  }
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
