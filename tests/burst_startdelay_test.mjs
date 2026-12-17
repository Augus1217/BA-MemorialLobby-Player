// Burst 相位 vs startDelay 對齊的回歸測試（2026-11-22 N10 ledger MISMATCH 20 列）。
//
// 根因：app.js tick 的 burst 相位原本用原始 sys.clock，而同一系統的 rateOverTime
// 相位（14251）已扣 startDelay。Unity 的 emission 時間軸自 startDelay 後起算，
// 故 burst 首發應在 startDelay + t；引擎卻在 max(startDelay, t) 就發。
//
// 這裡直接抽 app.js 的真實 burst 相位碼（不是重寫一份等價模擬），用 new Function
// 包起來跑：修正前抽出的是 sys.clock 錨點 → 下列 case FAIL；修正後抽出的是
// sysT = max(0, clock - startDelay) 錨點 → 全部 PASS。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

// 抽取 tick 的 burst 相位區塊：從可選的 `const sysT` 或 `const loopIdx` 起，
// 到 `if (bs.firedLoop !== loopIdx)` 前為止。兩個版本（修正前/後）都有 loopIdx/tt。
const anchor = src.indexOf('const loopIdx = d.looping === false');
assert(anchor > 0, '找不到 tick 的 burst loopIdx 相位碼');
let phaseStart = anchor;
const sysTIdx = src.lastIndexOf('const sysT', anchor);
if (sysTIdx >= 0 && anchor - sysTIdx < 200) phaseStart = sysTIdx;
const phaseEnd = src.indexOf('if (bs.firedLoop !== loopIdx)', anchor);
assert(phaseEnd > anchor, '找不到 burst 相位區塊結尾');
const phaseSrc = src.slice(phaseStart, phaseEnd);
const phaseFn = new Function('d', 'sys', 'dur', 'bs', `${phaseSrc}\nreturn { loopIdx, tt };`);

// 單幀模擬：與 tick 相同的損耗閘（delayed / oneShotDone / noEmit），
// 並用抽出的真實相位碼算出 tt，再套 cycles>=1 的發射條件 tt >= bs.t。
function firstFireTime(d, bs, tMax = 30, dt = 0.001) {
  const dur = d.duration ?? 5;
  const sd = d.startDelay || 0;
  const steps = Math.ceil(tMax / dt);
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const delayed = t < sd;
    const oneShotDone = delayed || (d.looping === false && t > dur + sd);
    if (oneShotDone) continue;            // tick: burst 段只在 !oneShotDone 時跑
    const { tt } = phaseFn(d, { clock: t }, dur, bs);
    if (tt >= bs.t) return t;             // firedCount=0 的發射條件
  }
  return null;
}

let pass = 0;
const close = (got, want, msg) => {
  assert(got !== null, `${msg}：完全沒發射`);
  assert(Math.abs(got - want) <= 0.002,
         `${msg}：首發 ${got.toFixed(3)}，期望 ${want.toFixed(3)}（±0.002）`);
  pass++;
};

// 1) looping，startDelay 大於 burst t：首發須延後到 startDelay + t（不是 t）
close(firstFireTime(
  { startDelay: 2.0, duration: 8.0, looping: true },
  { t: 1.5, repeat: 0.6, cycles: 1 }),
  3.5, 'looping sd=2.0 dur=8.0 t=1.5 → 3.5（不是 2.0）');

// 2) looping，startDelay 小於 burst t：同樣 +startDelay
close(firstFireTime(
  { startDelay: 0.2, duration: 8.0, looping: true },
  { t: 1.5, repeat: 0.6, cycles: 1 }),
  1.7, 'looping sd=0.2 dur=8.0 t=1.5 → 1.7');

// 3) one-shot（looping=false）：loopIdx 固定 0，相位仍須扣 startDelay
close(firstFireTime(
  { startDelay: 1.3, duration: 1.0, looping: false },
  { t: 0.4, repeat: 0.3, cycles: 1 }),
  1.7, 'one-shot sd=1.3 dur=1.0 t=0.4 → 1.7');

// 4) startDelay=0 不受影響（向後相容）
close(firstFireTime(
  { startDelay: 0, duration: 8.0, looping: true },
  { t: 1.5, repeat: 0.6, cycles: 1 }),
  1.5, 'sd=0 dur=8.0 t=1.5 → 1.5');

// 5) 資料面：prewarmRefill 的 firedLoop/firedCount 錯位風險不存在——
//    本庫沒有 prewarm=true 且 startDelay>0 的系統，更沒有 cycles>=1 者，
//    故相位改動不會讓 prewarm 的「loop 0 已發完」假設錯位（不需最小修正）。
{
  const data = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
  let preDelayed = 0, preDelayedCyc = 0;
  for (const [lobby, v] of Object.entries(data)) {
    if (lobby === '_meta') continue;
    for (const s of v.systems || []) {
      if (!s.prewarm || !(s.startDelay > 0)) continue;
      preDelayed++;
      if ((s.bursts || []).some((b) => (b.cycles | 0) >= 1)) preDelayedCyc++;
    }
  }
  assert(preDelayed === 0 && preDelayedCyc === 0,
         `prewarm & startDelay>0 系統應為 0（got ${preDelayed}，其中 cycles>=1 ${preDelayedCyc}）`);
  pass++;
}

console.log(`burst startDelay phase: ${pass} assertions PASS`);
