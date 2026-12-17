// mutation_harness.mjs — 題庫靈敏度硬證據：注入 30 個已知 bug，量檢出率
//
// 流程：
//   1. 建全庫題庫（132k 題；UNPROVEN 不計分）。
//   2. 基線：所有題目在未注入時必須全過。
//   3. 對每個 mutation：把 app.js 的對應文字換成 bug 版 → 重抽引擎函式 →
//      重跑全部題目。只要有 ≥1 題的引擎答案偏離期望，就算「檢出」。
//   4. 回報每個 mutation 的檢出題數與首個檢出題；任何未檢出 → exit 1。
//
// 執行：node tests/mutation_harness.mjs [--only=id1,id2] [--lobbies=all]
// 純 node、無 Electron、不寫產品檔。
import fs from 'node:fs';
import path from 'node:path';
import {
  extractEngine, extractBurstPhase, extractBurstBlock, extractMotionBlock, extractShapeBlock,
  extractColorBySpeedBlock, extractSizeBySpeedBlock, applyMutations, readAppSrc,
} from '../tools/unityref/engine_extract.mjs';
import { buildQuestions } from '../tools/unityref/questions.mjs';
import { MUTATIONS } from '../tools/unityref/mutations.mjs';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const argv = Object.fromEntries(process.argv.slice(2).map((a) => {
  const i = a.indexOf('=');
  return i > 0 ? [a.slice(2, i), a.slice(i + 1)] : [a.replace(/^--/, ''), true];
}));
const lobbies = argv.lobbies === 'pilot'
  ? ['ch0184_home', 'hanako_home', 'kayoko_home', 'yuuka_home']
  : Object.keys(DATA).filter((k) => k !== '_meta');
const only = argv.only ? String(argv.only).split(',') : null;
const OUT = argv.out || '/home/augus/BA-Agent-Output39/data/prep/mutation_report.json';

const src = readAppSrc(root);
const qs = buildQuestions(DATA, { lobbies });
console.log(`[mutation] questions=${qs.length} lobbies=${lobbies.length} mutations=${MUTATIONS.length}`);

function makeEngine(code) {
  const e = extractEngine(code);
  e.burstPhase = extractBurstPhase(code);
  e.burstBlock = extractBurstBlock(code);
  e.motionBlock = extractMotionBlock(code);
  e.shapeBlock = extractShapeBlock(code);
  e.colorBySpeedBlock = extractColorBySpeedBlock(code);
  e.sizeBySpeedBlock = extractSizeBySpeedBlock(code);
  return e;
}
const close = (a, b, tol = 1e-6) => {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => close(a[k], b[k], tol));
  }
  return a === b;
};
function evaluate(engine) {
  let pass = 0, fail = 0, skip = 0;
  const fails = [];
  for (const q of qs) {
    let got;
    try { got = q.run(engine); } catch (e) { got = `ERR:${e.message}`; }
    const ok = close(got, q.expected, q.tol);
    if (q.verdict === 'UNPROVEN') { skip++; continue; }
    if (ok) pass++;
    else { fail++; if (fails.length < 5) fails.push({ id: q.id, mech: q.mechanism, expected: q.expected, got }); }
  }
  return { pass, fail, skip, fails };
}

// 基線
const base = evaluate(makeEngine(src));
console.log(`[mutation] baseline pass=${base.pass} fail=${base.fail} skip=${base.skip}`);
if (base.fail) {
  console.log('基線不是全綠——先修題庫/引擎再談 mutation：');
  for (const f of base.fails) console.log(JSON.stringify(f));
  process.exit(2);
}

const rows = [];
let undetected = 0;
for (const m of MUTATIONS) {
  if (only && !only.includes(m.id)) continue;
  let engine;
  try {
    const { src: mutated } = applyMutations(src, [m]);
    engine = makeEngine(mutated);
  } catch (e) {
    rows.push({ id: m.id, mech: m.mech, status: 'EXTRACT_FAIL', err: e.message, detected: 0 });
    undetected++;
    continue;
  }
  let detected = 0, first = null;
  const mechs = new Set();
  for (const q of qs) {
    if (q.verdict === 'UNPROVEN') continue;
    let got;
    try { got = q.run(engine); } catch (e) { got = `ERR:${e.message}`; }
    if (!close(got, q.expected, q.tol)) {
      detected++;
      mechs.add(q.mechanism);
      if (!first) first = { id: q.id, mech: q.mechanism, expected: q.expected, got };
    }
  }
  if (!detected) undetected++;
  rows.push({
    id: m.id, mech: m.mech, note: m.note, status: detected ? 'DETECTED' : 'MISSED',
    detected, mechs: [...mechs], first,
  });
  console.log(`  ${detected ? 'DETECTED' : 'MISSED  '} ${m.id}  (${detected} 題)` + (first ? `  first=${first.id}` : ''));
}

const total = rows.length;
const hit = rows.filter((r) => r.status === 'DETECTED').length;
const report = {
  questions: qs.length,
  lobbies: lobbies.length,
  baseline: { pass: base.pass, fail: base.fail, skip: base.skip },
  mutations: total,
  detected: hit,
  missed: total - hit,
  rate: total ? hit / total : 0,
  rows,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 1));
console.log(`[mutation] detected=${hit}/${total} (${(report.rate * 100).toFixed(1)}%) report=${OUT}`);
process.exit(undetected ? 1 : 0);
