// questions_selftest.mjs — 題庫自測：每一題的引擎答案必須等於參考實作的期望值。
//
// 執行：node tests/questions_selftest.mjs [--lobbies=ch0184_home,hanako_home] [--out=...]
// 產物：questions.jsonl（題庫本體）＋ console 摘要；任何一題不等 → exit 1。
import fs from 'node:fs';
import path from 'node:path';
import { extractEngine, extractBurstPhase, extractBurstBlock, extractMotionBlock, extractShapeBlock, extractColorBySpeedBlock, extractSizeBySpeedBlock, readAppSrc } from '../tools/unityref/engine_extract.mjs';
import { buildQuestions } from '../tools/unityref/questions.mjs';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const argv = Object.fromEntries(process.argv.slice(2).map((a) => {
  const i = a.indexOf('=');
  return i > 0 ? [a.slice(2, i), a.slice(i + 1)] : [a.replace(/^--/, ''), true];
}));
const lobbies = argv.lobbies === 'all'
  ? Object.keys(DATA).filter((k) => k !== '_meta')
  : (argv.lobbies ? String(argv.lobbies).split(',') : ['ch0184_home', 'hanako_home', 'kayoko_home', 'yuuka_home']);
const OUT = argv.out || '/home/augus/BA-Agent-Output39/data/prep/questions_pilot.jsonl';

const src = readAppSrc(root);
const engine = extractEngine(src);
engine.burstPhase = extractBurstPhase(src);
engine.burstBlock = extractBurstBlock(src);
engine.motionBlock = extractMotionBlock(src);
engine.shapeBlock = extractShapeBlock(src);
engine.colorBySpeedBlock = extractColorBySpeedBlock(src);
engine.sizeBySpeedBlock = extractSizeBySpeedBlock(src);

const qs = buildQuestions(DATA, { lobbies });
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
let pass = 0, fail = 0, skip = 0, unprovenDiff = 0;
const byMech = {};
const failures = [];
for (const q of qs) {
  byMech[q.mechanism] = (byMech[q.mechanism] || 0) + 1;
  let got;
  try { got = q.run(engine); } catch (e) { got = `ERR:${e.message}`; }
  const ok = close(got, q.expected, q.tol);
  if (q.verdict === 'UNPROVEN') {
    skip++;
    if (!ok) unprovenDiff++;
    continue;
  }
  if (ok) pass++;
  else {
    fail++;
    failures.push({ id: q.id, mech: q.mechanism, expected: q.expected, got, inputs: q.inputs });
  }
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const lines = qs.map(({ run, ...rest }) => JSON.stringify(rest));
fs.writeFileSync(OUT, lines.join('\n') + '\n');

console.log(`[questions] lobbies=${lobbies.length} questions=${qs.length} pass=${pass} fail=${fail} skip(UNPROVEN)=${skip} (unproven mismatches=${unprovenDiff})`);
console.log('byMechanism=' + JSON.stringify(byMech, null, 1));
if (failures.length) {
  console.log('--- failures (first 15) ---');
  for (const f of failures.slice(0, 15)) console.log(JSON.stringify(f));
}
console.log(`jsonl=${OUT} (${lines.length} lines)`);
process.exit(fail ? 1 : 0);
