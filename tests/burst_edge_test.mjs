// burst_edge_test.mjs — burst t==duration 邊界補發的回歸探針
//
// 2026-11-23 T1 ledger §4（PROVEN_FIRES_AT_BOUNDARY）：libunity.so 0x969d7c..0x969e08
// 的 wrapped 路徑把 end 放寬 1e-4（常數 0x38d1b717），令 t==duration 落入射出分支。
// 引擎已改成「跨 loop 時補發一次」；本探針釘住 80 顆系統全部會在邊界發射。
//
// 若未來改壞（又不發），這裡會 FAIL。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { extractEngine, extractBurstPhase, readAppSrc } from '../tools/unityref/engine_extract.mjs';
import { burstTimes } from '../tools/unityref/emission.mjs';
import { burstFirstFire } from '../tools/unityref/questions.mjs';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const src = readAppSrc(root);
const engine = extractEngine(src);
engine.burstPhase = extractBurstPhase(src);

let edge = 0, fired = 0, onTime = 0, interpBoundary = 0;
const samples = [];
for (const [lobby, hall] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  for (const def of hall.systems || []) {
    const dur = def.duration ?? 5;
    const b = (def.bursts || []).find((x) => (x.t || 0) >= dur - 1e-9);
    if (!b) continue;
    edge++;
    const sd = def.startDelay || 0;
    const first = burstFirstFire(engine, def, b);
    if (first >= 0) fired++;
    if (first >= 0 && Math.abs(first - (sd + (b.t || 0))) <= 0.002) onTime++;
    else if (samples.length < 5) samples.push({ lobby, name: def.name, first, want: sd + (b.t || 0) });
    const times = burstTimes(def, sd + dur * 2 + 1);
    if (times.length && Math.abs(times[0].time - (sd + (b.t || 0))) < 1e-9) interpBoundary++;
  }
}
console.log(`[burst-edge] edge=${edge} engineFired=${fired} onTime=${onTime} interpBoundary=${interpBoundary}`);
assert.strictEqual(edge, 80, `burst-edge 系統數應為 80（got ${edge}）——資料長大了？`);
assert.strictEqual(fired, 80, `引擎應在邊界補發（got ${fired}/80）`);
assert.strictEqual(onTime, 80, `邊界首發應在 startDelay+t ±0.002（got ${onTime}/80）`);
assert.strictEqual(interpBoundary, 80, `參考模擬器應在邊界發射（got ${interpBoundary}）`);
console.log('burst-edge: 80/80 引擎在邊界補發（PROVEN_FIRES_AT_BOUNDARY 已落地）');
