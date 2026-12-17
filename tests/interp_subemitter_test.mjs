// interp_subemitter_test.mjs — 子發射器（SubModule type 0 birth）參考實作煙霧測試
//
// 全庫 35 顆帶 subEmitters 的系統：建 registry（同廳 path_id→def）、跑 2 秒，
// 檢查 ① 不 crash/NaN ② probability=1 的子發射器在父系統有生時必須有生
// ③ 子粒子位置有限。純 node、無 Electron。
import fs from 'node:fs';
import path from 'node:path';
import { createSystem, tickSystem } from '../tools/unityref/system.mjs';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

let systems = 0, subsTotal = 0, fails = 0;
const rows = [];
for (const [lobby, hall] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  const defs = hall.systems || [];
  const reg = new Map(defs.map((s) => [String(s.path_id), s]));
  for (const def of defs) {
    if (!Array.isArray(def.subEmitters) || !def.subEmitters.length) continue;
    systems++;
    let sys;
    try {
      sys = createSystem(def, { registry: reg, seed: 12345 });
    } catch (e) {
      fails++; rows.push({ lobby, name: def.name, err: 'create: ' + e.message }); continue;
    }
    try {
      for (let i = 0; i < 120; i++) tickSystem(sys, 1 / 60);
    } catch (e) {
      fails++; rows.push({ lobby, name: def.name, err: 'tick: ' + e.message }); continue;
    }
    const subs = sys.subs || [];
    subsTotal += subs.length;
    const tgtSpawn = subs.map((se) => se.tgt.spawnCount);
    const allParts = [...sys.parts, ...subs.flatMap((se) => se.tgt.parts)];
    const bad = allParts.some((p) => ![...p.q, ...p.v, p.size, p.life].every(isNum));
    const mustSpawn = subs.some((se) => se.probability >= 1);
    const noSub = mustSpawn && sys.spawnCount > 0 && tgtSpawn.every((n) => n === 0);
    if (bad || noSub) fails++;
    rows.push({
      lobby, name: def.name, parentSpawn: sys.spawnCount, parentLive: sys.parts.length,
      subs: subs.length, tgtSpawn, bad, noSub,
    });
  }
}
console.log(`[interp-subemitter] systems=${systems} subs=${subsTotal} fails=${fails}`);
for (const r of rows) {
  if (r.err || r.bad || r.noSub) console.log(JSON.stringify(r));
}
process.exit(fails ? 1 : 0);
