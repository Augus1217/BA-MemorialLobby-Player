// question_stats.mjs — 題庫統計（給人看的表）
// 用法：node tools/unityref/question_stats.mjs [questions.jsonl] [out.md]
import fs from 'node:fs';

const IN = process.argv[2] || '/home/augus/BA-Agent-Output39/data/prep/questions_all.jsonl';
const OUT = process.argv[3] || '/home/augus/BA-Agent-Output39/data/prep/question_stats.md';
const lines = fs.readFileSync(IN, 'utf8').split('\n').filter(Boolean);
const by = new Map();
for (const line of lines) {
  let q;
  try { q = JSON.parse(line); } catch { continue; }
  const m = q.mechanism || '?';
  if (!by.has(m)) by.set(m, { n: 0, proven: 0, unproven: 0, lobbies: new Set(), systems: new Set(), trap: q.trap });
  const r = by.get(m);
  r.n++;
  if (q.verdict === 'UNPROVEN') r.unproven++; else r.proven++;
  r.lobbies.add(q.lobby);
  r.systems.add(`${q.lobby}/${q.systemName}`);
}
const rows = [...by.entries()].sort((a, b) => b[1].n - a[1].n);
const md = [
  '# 題庫統計',
  '',
  `來源：\`${IN}\`（${lines.length} 題）`,
  '',
  '| 機制 | 題數 | PROVEN | UNPROVEN | 覆蓋廳 | 覆蓋系統 | 陷阱（錯誤選項對應的真 bug） |',
  '|---|---:|---:|---:|---:|---:|---|',
  ...rows.map(([m, r]) => `| ${m} | ${r.n} | ${r.proven} | ${r.unproven} | ${r.lobbies.size} | ${r.systems.size} | ${(r.trap || '').replace(/\|/g, '/')} |`),
  '',
  `合計：${lines.length} 題、${rows.length} 種機制。`,
].join('\n');
fs.writeFileSync(OUT, md);
console.log(md);
console.log(`written=${OUT}`);
