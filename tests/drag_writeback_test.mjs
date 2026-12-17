// drag_writeback_test.mjs — drag 寫回（native PROVEN_WRITEBACK）的回歸探針
//
// 2026-11-23 T1 ledger §3：libunity.so 0x97822c/0x978244/0x978260 把 drag 後的速度
// str 回速度陣列，下一步 0x978174 再讀同一陣列。app.js 的 tick 原本只把
// force/radial/gravity 寫回 p.v，drag 只作用當幀 → 7 顆 drag>0 系統的 drag 不累積。
//
// 本探針：
//   1. 固定版（引擎 block＋persist='drag'）120 步位置必須逐值一致。
//   2. 舊版（persist='none'）與固定版的最大位置差必須 > 0.1（證明修正有實際影響）。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { extractEngine, extractMotionBlock, readAppSrc } from '../tools/unityref/engine_extract.mjs';
import { createSystem, spawnParticle } from '../tools/unityref/system.mjs';
import { stepMotion } from '../tools/unityref/motion.mjs';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const src = readAppSrc(root);
const engine = extractEngine(src);
const motionBlock = extractMotionBlock(src);

const clone = (p) => JSON.parse(JSON.stringify({
  ...p, q: p.q, v: p.v, f: p.f, orb: p.orb, orbC: p.orbC,
  clampSpec: p.clampSpec, gravCurve: p.gravCurve, gravRot: p.gravRot,
}));
const stepEngine = (p, dt, ax) => motionBlock(p, dt, ax, { alignDir: false },
  engine.goProj, engine.clampVelocityGO, engine.dragVelocityGO,
  [0, 0, 0], [0, 0, 0], 1, engine.mmcAt, engine.worldToLocal);
const stepInterp = (p, dt, ax, tn, persist) => {
  const r = stepMotion(p, dt, { kV: ax.kV, tNorm: tn, worldToLocal: engine.worldToLocal, persist });
  p.q = r.q; p.v = r.v; p.speedNow = r.speed;
};

let systems = 0, pass = 0;
const rows = [];
for (const [lobby, hall] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  for (const def of hall.systems || []) {
    const dg = def.clampVelocity?.drag;
    const hasDrag = dg && ((dg.v ?? 0) > 0 || (dg.max ?? 0) > 0);
    if (!hasDrag) continue;
    systems++;
    const sys = createSystem(def, { seed: 777 });
    const p0 = spawnParticle(sys);
    const ax = sys.axes;
    const pFix = clone(p0), pOld = clone(p0), pEng = clone(p0);
    let dFix = 0, dOld = 0;
    for (let i = 0; i < 120; i++) {
      const dt = 1 / 60;
      pEng.age += dt; pFix.age += dt; pOld.age += dt;
      stepEngine(pEng, dt, ax);
      stepInterp(pFix, dt, ax, pFix.age / pFix.life, 'drag');
      stepInterp(pOld, dt, ax, pOld.age / pOld.life, 'none');
      dFix = Math.max(dFix, Math.hypot(pEng.q[0] - pFix.q[0], pEng.q[1] - pFix.q[1], pEng.q[2] - pFix.q[2]));
      dOld = Math.max(dOld, Math.hypot(pEng.q[0] - pOld.q[0], pEng.q[1] - pOld.q[1], pEng.q[2] - pOld.q[2]));
    }
    rows.push({ lobby, name: def.name, dFix, dOld });
    assert.ok(dFix < 1e-9, `${lobby}/${def.name}: 固定版位置差 ${dFix}（應 <1e-9）`);
    pass++;
  }
}
const maxOld = Math.max(...rows.map((r) => r.dOld));
console.log(`[drag-writeback] systems=${systems} pass=${pass}`);
for (const r of rows) console.log(`  ${r.lobby}/${r.name} fixedΔ=${r.dFix.toExponential(2)} oldΔ=${r.dOld.toFixed(4)}`);
assert.strictEqual(systems, 7, `drag>0 系統應為 7（got ${systems}）`);
// 視覺影響因系統而異（ch0318 小、Sweat 大）；至少要有一顆 >1 單位才證明修正不是 no-op。
assert.ok(maxOld > 1.0, `舊版最大位置差 ${maxOld}（應 >1.0，證明修正有實際影響）`);
console.log(`drag-writeback: 7/7 固定版逐值一致、舊版最大 Δ=${maxOld.toFixed(3)}（PROVEN_WRITEBACK 已落地）`);
