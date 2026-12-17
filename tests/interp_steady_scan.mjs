// interp_steady_scan.mjs — 全庫穩態掃描（參考模擬器）
//
// 對 5,849 系統跑「prewarm（若有）＋2 秒穩態」，找：
//   1. SHOULD_EMIT_BUT_ZERO：有 rate/burst/rateOverDistance 卻一顆都沒生
//   2. ZERO_LIVE：生過但掃描結束時 0 顆（壽命太短或全部死光）
//   3. RUNAWAY：任何粒子速度 > 500 GO 單位/秒（可能是量綱/乘數錯）
//   4. CAP_SATURATED：整段都頂到 maxParticles（環形缓冲/停發語意）
//   5. BURST_EDGE：burst.t >= duration（已知邊界，逐帧相位會跳過）
//
// 輸出 JSON 供後續裁決；純 node、無 Electron。
import fs from 'node:fs';
import path from 'node:path';
import { createSystem, tickSystem, prewarm } from '../tools/unityref/system.mjs';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const argOut = process.argv.find((a) => a.startsWith('--out='));
const OUT = argOut ? argOut.slice(6) : '/home/augus/BA-Agent-Output39/data/prep/steady_scan.json';

const rows = [];
const counts = { systems: 0, SHOULD_EMIT_BUT_ZERO: 0, ZERO_LIVE: 0, RUNAWAY: 0, CAP_SATURATED: 0, BURST_EDGE: 0 };
let maxSpeedAll = 0, maxSpeedRow = null;

for (const [lobby, hall] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  for (const def of hall.systems || []) {
    counts.systems++;
    const sys = createSystem(def, { seed: 12345 });
    let maxLive = 0;
    try {
      if (def.prewarm) prewarm(sys, 1 / 60);
      for (let i = 0; i < 120; i++) {
        tickSystem(sys, 1 / 60);
        if (sys.parts.length > maxLive) maxLive = sys.parts.length;
      }
    } catch (e) {
      rows.push({ lobby, name: def.name, flags: ['CRASH'], err: e.message });
      continue;
    }
    const live = sys.parts.length;
    const maxSpeed = sys.parts.reduce((a, p) => Math.max(a, p.speedNow || 0), 0);
    if (maxSpeed > maxSpeedAll) { maxSpeedAll = maxSpeed; maxSpeedRow = { lobby, name: def.name }; }
    const hasEmission = (def.emissionEnabled !== false)
      && ((def.emissionRateCurve?.v ?? def.emissionRate ?? 0) > 0
        || (def.bursts && def.bursts.length)
        || def.rateOverDistance);
    const simTime = 2 * (def.simulationSpeed ?? 1) + (def.prewarm ? (def.duration ?? 5) : 0);
    const flags = [];
    if (hasEmission && sys.spawnCount === 0) {
      // startDelay 或首個 burst 超出掃描窗＝掃描 artifact，不是 bug。
      const firstBurst = (def.bursts || []).reduce((a, b) => Math.min(a, b.t || 0), Infinity);
      const firstAt = (def.startDelay || 0) + (Number.isFinite(firstBurst) ? firstBurst : 0);
      if (firstAt > simTime) flags.push('DELAY_BEYOND_WINDOW');
      else flags.push('SHOULD_EMIT_BUT_ZERO');
    }
    if (sys.spawnCount > 0 && maxLive === 0) flags.push('ZERO_LIVE');
    if (maxSpeed > 500) flags.push('RUNAWAY');
    if (live >= (def.maxParticles || 1000)) flags.push('CAP_SATURATED');
    if ((def.bursts || []).some((b) => (b.t || 0) >= (def.duration ?? 5) - 1e-9)) flags.push('BURST_EDGE');
    for (const f of flags) counts[f] = (counts[f] || 0) + 1;
    if (flags.length) rows.push({ lobby, name: def.name, path_id: String(def.path_id), live, maxLive, spawnCount: sys.spawnCount, maxSpeed, flags });
  }
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ counts, maxSpeedAll, maxSpeedRow, rows }, null, 1));
console.log(`[steady-scan] systems=${counts.systems} flagged=${rows.length} maxSpeed=${maxSpeedAll.toFixed(1)} (${maxSpeedRow?.lobby}/${maxSpeedRow?.name})`);
console.log(JSON.stringify(counts, null, 1));
const byFlag = {};
for (const r of rows) for (const f of r.flags) (byFlag[f] = byFlag[f] || []).push(r);
for (const [f, list] of Object.entries(byFlag)) {
  console.log(`--- ${f} (${list.length}) ---`);
  for (const r of list.slice(0, 8)) console.log(`  ${r.lobby}/${r.name} live=${r.live} maxLive=${r.maxLive} spawn=${r.spawnCount} maxSpeed=${(r.maxSpeed || 0).toFixed(2)}`);
}
console.log(`report=${OUT}`);
