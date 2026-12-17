// interp_sim_smoke_test.mjs — 參考模擬器全庫煙霧測試（純 node）
//
// 對 5,849 系統各跑 0.5 秒（1/60 步長），檢查：
//   1. 任何粒子狀態出現 NaN/Infinity → FAIL
//   2. live 超過 maxParticles → FAIL
//   3. 模擬器拋錯 → FAIL
// 不驗數值正確性（那是 interp_diff_test / interp_trace_compare 的事）。
import fs from 'node:fs';
import path from 'node:path';
import { createSystem, tickSystem, particleView } from '../tools/unityref/system.mjs';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));

let systems = 0, ticks = 0, particles = 0, fails = 0;
const bad = [];
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

for (const [lobby, v] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  for (const def of v.systems || []) {
    systems++;
    let sys;
    try {
      sys = createSystem(def, { seed: 12345 });
    } catch (e) {
      fails++; bad.push({ lobby, name: def.name, err: 'create: ' + e.message });
      continue;
    }
    try {
      for (let i = 0; i < 30; i++) {
        tickSystem(sys, 1 / 60);
        ticks++;
        const cap = def.maxParticles || 1000;
        if (sys.parts.length > cap) {
          fails++; bad.push({ lobby, name: def.name, err: `live ${sys.parts.length} > cap ${cap}` });
          break;
        }
      }
      for (const p of sys.parts) {
        particles++;
        const view = particleView(sys, p);
        const vals = [...p.q, ...p.v, view.sizeX, view.sizeY, view.alpha, view.age, view.t];
        if (!vals.every(isNum)) {
          fails++;
          bad.push({ lobby, name: def.name, id: p.id, err: 'non-finite', vals });
          break;
        }
      }
    } catch (e) {
      fails++; bad.push({ lobby, name: def.name, err: 'tick: ' + e.message });
    }
  }
}

console.log(`[interp-smoke] systems=${systems} ticks=${ticks} particles=${particles} fails=${fails}`);
if (bad.length) {
  for (const b of bad.slice(0, 20)) console.log(JSON.stringify(b));
}
process.exit(fails ? 1 : 0);
