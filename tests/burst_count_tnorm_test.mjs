// burst_count_tnorm_test.mjs — E15（burst.count 曲線取樣時間）回歸探針（2026-12-17 R7）
//
// R7 PROVEN（native 0x969d4c fdiv end/dur → 0x9693ec count eval → 0x96972c fcvtzs）：
//   burst.count 的 MinMaxCurve 在每次發射事件以 t_norm = tick 末系統時鐘 / duration 求值
//   （looping 以 duration 回繞；非 looping clamp 到 duration；查表時間 fmin 夾 ≤0.9999899864）。
//   舊版引擎 3 個呼叫點一律 t=0。
//
// 驗證：
//  1) burstTNorm 單位：looping 回繞、非 looping clamp、cap 0.9999899864、dur=0 → 0
//  2) app.js：兩個 tick 分支的 mmcAt(bs.count, burstTNorm(...)) 在位；prewarm 仍 t=0
//  3) 資料：count curve 恰 2 條（hibiki_home boke_L (1 (2)）；burst1 以 t=0 → 8 顆、
//     以 t_norm → 明顯更多（>8）
//  4) emission.mjs（interp）同步用 burstTNorm
//
// 執行：cd ~/BA-MemorialLobby-Player && node tests/burst_count_tnorm_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { evalMinMaxCurve } from '../tools/unityref/curves.mjs';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const emSrc = fs.readFileSync(path.join(root, 'tools/unityref/emission.mjs'), 'utf8');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));

let pass = 0;
function check(cond, msg, detail) {
  assert.ok(cond, `${msg}\n  ${detail}`);
  pass++;
  console.log(`  PASS ${msg} — ${detail}`);
}
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

// 抽 burstTNorm
const m = src.match(/function burstTNorm\(clock, dur, looping\) \{[\s\S]*?\n\}/);
assert.ok(m, '找不到 burstTNorm');
const burstTNorm = new Function(`${m[0]}; return burstTNorm;`)();

// 1) 單位
{
  check(near(burstTNorm(1.0, 4.0, true), 0.25), 'looping：clock/dur', String(burstTNorm(1.0, 4.0, true)));
  check(near(burstTNorm(5.0, 4.0, true), 0.25), 'looping：以 duration 回繞', String(burstTNorm(5.0, 4.0, true)));
  check(near(burstTNorm(6.0, 4.0, false), 1) === false && near(burstTNorm(6.0, 4.0, false), 0.9999899864),
    '非 looping：clamp 到 duration 後被 fmin 夾 0.9999899864', String(burstTNorm(6.0, 4.0, false)));
  check(burstTNorm(1.0, 0, true) === 0, 'dur=0 → 0', String(burstTNorm(1.0, 0, true)));
}
// 2) app.js 接線
{
  const tickAt = src.indexOf('function tickLobbyParticles(');
  const tickSrc = src.slice(tickAt);
  const hits = (tickSrc.match(/mmcAt\(bs\.count, burstTNorm\(/g) || []).length;
  check(hits === 2, 'tick 兩個 burst 分支都用 mmcAt(bs.count, burstTNorm(...))', `hits=${hits}`);
  const prewarmSrc = src.slice(src.indexOf('function prewarmRefill'), tickAt);
  check(prewarmSrc.includes('mmcAt(bs.count, 0, sys.rng)'),
    'prewarmRefill 仍 t=0（2 條 curve burst 皆 prewarm=false；native prewarm 邊界另列 UNRESOLVED）', 'ok');
}
// 3) 資料：hibiki boke_L (1 (2)
{
  const sys = DATA.hibiki_home.systems.find((s) => s.name === 'boke_L (1 (2)');
  assert.ok(sys, '找不到 hibiki_home boke_L (1 (2)');
  const curveBursts = sys.bursts.filter((b) => b.count && b.count.mode === 'curve');
  check(curveBursts.length === 2, 'hibiki boke_L (1 (2) 有 2 條 curve count burst', `n=${curveBursts.length}`);
  const dur = sys.duration;
  const b1 = curveBursts[1];
  // burst1：t=1.5, cycles=8, repeat=0.3 → 發射時刻 tt ≈ 1.5 + k*0.3（tick 末 ≈ 這些值）
  let oldSum = 0, newSum = 0;
  const oldN = Math.round(evalMinMaxCurve(b1.count, 0, () => 0.5));
  for (let k = 0; k < (b1.cycles | 0); k++) {
    const tt = b1.t + k * (b1.repeat || 0.01);
    oldSum += oldN;
    newSum += Math.round(evalMinMaxCurve(b1.count, burstTNorm(tt, dur, false), () => 0.5));
  }
  check(oldSum === 8 && newSum > 8, 'burst1：t=0 → 8 顆；t_norm → 明顯更多', `old=${oldSum} new=${newSum}`);
  // 全庫 count curve 恰 2 條
  let nCurve = 0;
  for (const [lb, h] of Object.entries(DATA)) {
    if (lb === '_meta') continue;
    for (const s of h.systems || []) for (const b of s.bursts || []) {
      if (b.count && b.count.mode === 'curve') nCurve++;
    }
  }
  check(nCurve === 2, '全庫 burst count curve 恰 2 條', `n=${nCurve}`);
}
// 4) interp 同步
{
  check((emSrc.match(/burstTNorm\(/g) || []).length >= 3, 'emission.mjs 也用 burstTNorm', 'ok');
  check(emSrc.includes('function burstTNorm(clock, dur, looping)'), 'emission.mjs 有 burstTNorm 定義', 'ok');
}

console.log(`\nburst_count_tnorm: PASS ${pass} checks`);
