// interp_motion_block_test.mjs — 引擎運動區塊 vs 參考模擬器（全 5,849 系統）
//
// 這是「模組次序」的差分：直接抽 app.js tick 的運動區塊（force→radial→gravity→
// orbital→speedModifier→clamp→drag→積分），用同一顆出生粒子跑一步，與
// tools/unityref/motion.mjs 的 stepMotion 比較。
//
// 比對欄位：位置 q 與 speedNow（積分後的速率）。**不比 p.v**——引擎刻意只把
// 力/徑向/重力寫回 p.v，orbital/clamp/drag/spd 只作用在當幀的積分速度上（見
// tick 的「不寫回 p.v 以免累加」註解）。這是否等於 Unity 的持久速度語意，
// 對 drag 系統是 UNPROVEN（見 drag_persistence 段）。
//
// 另外對 7 顆 drag>0 系統做 120 步位置差分：若引擎不把 drag 寫回速度，位置會
// 隨時間偏離（此段只記錄，不判 FAIL；裁決見報告）。
import fs from 'node:fs';
import path from 'node:path';
import { extractEngine, extractMotionBlock, readAppSrc } from '../tools/unityref/engine_extract.mjs';
import { createSystem, spawnParticle } from '../tools/unityref/system.mjs';
import { stepMotion } from '../tools/unityref/motion.mjs';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const src = readAppSrc(root);
const engine = extractEngine(src);
const motionBlock = extractMotionBlock(src);

const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const clone = (p) => JSON.parse(JSON.stringify({
  ...p, q: p.q, v: p.v, f: p.f, orb: p.orb, orbC: p.orbC,
  clampSpec: p.clampSpec, gravCurve: p.gravCurve, gravRot: p.gravRot,
}));
const stepEngine = (p, dt, ax, sys) => motionBlock(p, dt, ax, sys || { alignDir: false },
  engine.goProj, engine.clampVelocityGO, engine.dragVelocityGO,
  [0, 0, 0], [0, 0, 0], 1, engine.mmcAt, engine.worldToLocal);
const stepInterp = (p, dt, ax, tn, persist) => {
  const r = stepMotion(p, dt, { kV: ax.kV, tNorm: tn, worldToLocal: engine.worldToLocal, persist });
  p.q = r.q; p.v = r.v; p.speedNow = r.speed;
  return r;
};

let checks = 0, bad = 0;
const failures = [];
const dts = [1 / 60, 1 / 30, 0.1];
const dragRows = [];

for (const [lobby, hall] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  for (const def of hall.systems || []) {
    const sysRef = createSystem(def, { seed: 777 });
    let p0;
    try { p0 = spawnParticle(sysRef); } catch (e) {
      failures.push({ lobby, name: def.name, err: 'spawn: ' + e.message }); bad++; continue;
    }
    const ax = sysRef.axes;
    for (const dt of dts) {
      for (const tn of [0.1, 0.55]) {
        const pE = clone(p0), pI = clone(p0);
        pE.age = tn * p0.life; pI.age = tn * p0.life;
        let outE;
        try { outE = stepEngine(pE, dt, ax); } catch (e) {
          failures.push({ lobby, name: def.name, err: 'block: ' + e.message }); bad++; continue;
        }
        const outI = stepInterp(pI, dt, ax, tn);
        checks += 5;
        const fields = [
          ['q0', outE.q[0], outI.q[0]], ['q1', outE.q[1], outI.q[1]], ['q2', outE.q[2], outI.q[2]],
          ['speed', outE.speedNow, outI.speed],
        ];
        for (const [f, a, b] of fields) {
          if (!close(a, b, 1e-9)) {
            bad++;
            if (failures.length < 30) failures.push({ lobby, name: def.name, dt, tn, field: f, engine: a, interp: b });
            break;
          }
        }
      }
    }
    // drag 持久性：120 步位置差分（只記錄）
    const dg = def.clampVelocity?.drag;
    const hasDrag = dg && ((dg.v ?? 0) > 0 || (dg.max ?? 0) > 0);
    if (hasDrag) {
      const pE = clone(p0), pI = clone(p0);
      let maxd = 0;
      for (let i = 0; i < 120; i++) {
        const dt = 1 / 60;
        pE.age += dt; pI.age += dt;
        stepEngine(pE, dt, ax);
        // 2026-11-23 起引擎把 drag 寫回速度流（native PROVEN_WRITEBACK）；
        // 參考模擬器用 persist='drag' 對齊。
        stepInterp(pI, dt, ax, pI.age / pI.life, 'drag');
        maxd = Math.max(maxd, Math.hypot(pE.q[0] - pI.q[0], pE.q[1] - pI.q[1], pE.q[2] - pI.q[2]));
      }
      dragRows.push({ lobby, name: def.name, maxd, drag: dg.v ?? dg.max });
    }
  }
}

console.log(`[interp-motion-block] checks=${checks} bad=${bad}`);
if (failures.length) {
  console.log('--- failures (first 20) ---');
  for (const f of failures.slice(0, 20)) console.log(JSON.stringify(f));
}
console.log('--- drag 持久性（120 步位置差分；UNPROVEN，僅記錄）---');
for (const r of dragRows) console.log(`  ${r.lobby}/${r.name} drag=${r.drag} maxΔq=${r.maxd.toFixed(4)}`);
process.exit(bad ? 1 : 0);
