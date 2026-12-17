// 迴歸探針：lobby_particles.json 引用、且曾存在於「47 張貼圖缺口」的貼圖名，
// 必須能被 app.js 的 texNameVariants 解析到實體檔案（common 或 per-lobby）。
// 背景：2026-11-17 落地前，FX_TEX_Waterwave_01/02（Hanako_home）、
//       FX_TEX_Hibiki_Noise_17b 1（hibiki/ch0177/ch0356）、FX_TEX_Lobby_Dirt 1（shun）
//       解析不到實檔（Waterwave 連 dedup variant 都不存在）。
// 用法：node tests/particle_tex_gap_probe.mjs   → 全解析 exit 0；任一失敗 exit 1。
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, '..', 'BA-MemorialLobby-Assets', 'data', 'lobby_particles.json');
const PART = path.join(ROOT, 'assets', 'particles');

// 47 張缺口中被產品資料引用的名字（2026-11-16 落地前實測：15 筆引用／5 名）
const GAP_REFS = [
  'FX_TEX_Waterwave_01', 'FX_TEX_Waterwave_02',
  'FX_TEX_Cherryblossom', 'FX_TEX_Cherryblossom 1',
  'FX_TEX_Hibiki_Noise_17b 1', 'FX_TEX_Lobby_Dirt 1',
];

function variants(texName) {
  const out = [texName];
  const m = String(texName || '').match(/^(.*?)[ _]\(?\d+\)?$/);
  if (m && m[1] && !out.includes(m[1])) out.push(m[1]);
  return out;
}

function findLobbies(data, name) {
  const lobbies = [];
  for (const [lobby, sys] of Object.entries(data)) {
    const hit = JSON.stringify(sys).includes(`"${name}"`);
    if (hit) lobbies.push(lobby);
  }
  return lobbies;
}

function resolves(ref, lobby) {
  for (const n of variants(ref)) {
    for (const dir of ['common', lobby]) {
      const p = path.join(PART, dir, `${n}.png`);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

function isPng(p) {
  const b = fs.readFileSync(p).subarray(0, 8);
  return b.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
}

const data = JSON.parse(fs.readFileSync(DATA, 'utf-8'));
let bad = 0;
for (const ref of GAP_REFS) {
  const lobbies = findLobbies(data, ref);
  const p = resolves(ref, lobbies[0] || 'common');
  const ok = p && isPng(p);
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${JSON.stringify(ref)}  lobbies=${lobbies.length}  ->  ${p ? path.relative(ROOT, p) : 'NO FILE'}`);
}
console.log(bad === 0 ? 'ALL PASS' : `${bad} FAIL`);
process.exit(bad === 0 ? 0 : 1);
