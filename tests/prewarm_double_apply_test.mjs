// prewarm_double_apply_test.mjs — prewarm spd double-apply（spd²）回歸探針。
// 2026-11-22。純 node，無 Electron／無瀏覽器。可重跑 FAIL→PASS。
//
// 背景（BA-Agent-Output39/data/prep/f2_ledger.md §1a）：
//   F2 次序修正把 spd 寫回 p.v（prewarmAdvance，app.js:14007-14008），但 tick 又對
//   源自 p.v 的 vx/vy/vz 再乘一次 spd（app.js:14371-14372）→ prewarm 粒子得到 spd²。
//   影響約 3077 顆 prewarm 且 spd≠1 系統；開場速度/speedNow/ColorBySpeed/align/stretch
//   偏 spd 倍。speedmodifier_order_test.mjs 只測新鮮粒子，覆蓋不到。
//
// 做法：照 speedmodifier_order_test.mjs 的 fs 抽原始碼 + new Function 手法，抽三段真實
//   引擎碼：prewarmAdvance（app.js:14003-14013）+ tick 積分區塊（14352-14394）
//   + clampVelocityGO。案例 spd=2、base v=[1,0,0]、kV=1、無 clamp/drag：
//     FRESH   ：未 prewarm，直接 tick → eff = |位移|/(kV·sdt) = 2
//     PREWARM ：先 prewarmAdvance(age) 再 tick → tick eff 必須也 = 2
//   修正前 prewarm 把 p.v 變成 [2,0,0]，tick 再 ×2 → eff = 4（FAIL）。
//   修正後 prewarm 用局部速度、p.v 不變 → eff = 2（PASS）。
//
// 執行：cd /home/augus/BA-MemorialLobby-Player && node tests/prewarm_double_apply_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const TOL = 1e-9;

// ── 抽引擎 prewarmAdvance ─────────────────────────────────────────────────
const ps = src.indexOf('function prewarmAdvance(');
const pe = src.indexOf('\nfunction prewarmRefill(', ps);
assert.ok(ps > 0 && pe > ps, `找不到 prewarmAdvance（start=${ps} end=${pe}）`);
const prewarmAdvance = new Function(src.slice(ps, pe) + '\nreturn prewarmAdvance;')();

// ── 抽引擎 clampVelocityGO ────────────────────────────────────────────────
const cs = src.indexOf('function clampVelocityGO(');
const ce = src.indexOf('\nfunction dragVelocityGO(', cs);
assert.ok(cs > 0 && ce > cs, `找不到 clampVelocityGO（start=${cs} end=${ce}）`);
const clampVelocityGO = new Function('const _clampV3=[0,0,0];\n' + src.slice(cs, ce) + '\nreturn clampVelocityGO;')();

// ── 抽 tick 積分區塊（14352–14394）───────────────────────────────────────
const tickStart = src.indexOf('function tickLobbyParticles(');
const bs = src.indexOf('let vx = v[0], vy = v[1], vz = v[2];', tickStart);
const endMark = 'p.y = py2;';
const be = src.indexOf(endMark, bs);
assert.ok(bs > 0 && be > bs, `找不到 tick 積分區塊（start=${bs} end=${be}）`);
const block = src.slice(bs, be + endMark.length);
const engineStep = new Function(
  'clampVelocityGO', '_clampV3', 'dragVelocityGO', '_dragV3', 'goProj',
  'kV', 'sdt', 'ax', 'sScale', 'sys', 'p',
  'const q = p.q, v = p.v;\n' + block +
  '\nreturn { q: q.slice(), v: v.slice(), speedNow: p.speedNow };'
);

const near = (a, b, tol = TOL) => Math.abs(a - b) <= tol;
const fmt = (v) => Array.isArray(v) ? '[' + v.map((x) => (+x).toFixed(8)).join(', ') + ']'
  : (typeof v === 'number' ? (+v).toFixed(8) : String(v));
let pass = 0;
function check(cond, msg, detail) {
  assert.ok(cond, `${msg}\n  ${detail}`);
  pass++;
  console.log(`  PASS ${msg} — ${detail}`);
}

const spd = 2, base = [1, 0, 0], kV = 1, sdt = 0.1, age = 1.0;
// 無 clamp / 無 drag / 無重力 / 無 orb / 無 rad → spd 是唯一速度修改項。
const mkP = () => ({
  q: [0, 0, 0], v: base.slice(), spd, f: null, orbC: null, rad: 0,
  gravWorld: 0, gravCurve: null, gravRot: null, orb: null, clampSpec: null,
  drag: 0, speedNow: 0, stretch: null, alignDir: false,
});
const runTick = (p) => {
  const qBefore = p.q.slice();   // engineStep 會就地改 p.q，先快照
  const out = engineStep(
    clampVelocityGO, [0, 0, 0], () => { throw new Error('unexpected drag'); }, [0, 0, 0],
    (ax, gx, gy) => [gx, gy], kV, sdt, { capPx: null }, 1, { alignDir: false }, p);
  // 引擎「有效積分速度」= tick 位移 / (kV·sdt)
  const eff = out.q.map((x, i) => (x - qBefore[i]) / (kV * sdt));
  return { ...out, eff };
};

console.log(`=== prewarm spd double-apply（spd=${spd}, base v=${fmt(base)}, kV=${kV}, dt=${sdt}, age=${age}, 無 clamp/drag）===`);

// FRESH：直接 tick，未走 prewarm。
const fresh = mkP();
const freshOut = runTick(fresh);
const freshEff = freshOut.eff;
console.log(`  FRESH   : v-after=${fmt(freshOut.v)}  eff=${fmt(freshEff)}  speedNow=${fmt(freshOut.speedNow)}`);

// PREWARM：先 prewarmAdvance，再 tick。
const pre = mkP();
prewarmAdvance({ kV }, pre, age);
const qAfterPrewarm = pre.q.slice();
const vAfterPrewarm = pre.v.slice();
const preOut = runTick(pre);
const preEff = preOut.eff;
console.log(`  PREWARM : v-after-prewarm=${fmt(vAfterPrewarm)}  q-after-prewarm=${fmt(qAfterPrewarm)}`);
console.log(`            eff(tick)=${fmt(preEff)}  speedNow=${fmt(preOut.speedNow)}`);

// 案例本身必須讓 double-apply 可被看見（spd≠1）。
check(spd !== 1, '案例 spd≠1（double-apply 可見）', `spd=${spd}`);

// prewarm 的轉位必須是「spd 只乘一次」= base·spd·kV·age。
const expectQ = base.map((x) => x * spd * kV * age);
check(qAfterPrewarm.every((x, i) => near(x, expectQ[i], TOL)),
  'prewarm 位置推進 = v·spd·kV·age（spd 乘一次）',
  `q=${fmt(qAfterPrewarm)} expect=${fmt(expectQ)}`);

// 關鍵機制：prewarm 不得永久寫回 p.v（tick 會再乘一次 spd）。
check(vAfterPrewarm.every((x, i) => near(x, base[i], TOL)),
  'prewarm 不永久寫回 p.v（p.v 保持未乘 spd）',
  `v=${fmt(vAfterPrewarm)} base=${fmt(base)}`);

// 核心 FAIL→PASS 斷言：fresh 與 prewarm 的有效速度一致。
check(near(freshEff[0], spd, TOL),
  'FRESH eff == spd（對照基準）',
  `freshEff=${fmt(freshEff)} spd=${spd}`);
check(preEff.every((x, i) => near(x, freshEff[i], TOL)),
  'PREWARM eff == FRESH eff（spd 只乘一次，無 spd²）',
  `preEff=${fmt(preEff)} freshEff=${fmt(freshEff)}`);
check(near(preOut.speedNow, freshOut.speedNow, TOL),
  'PREWARM p.speedNow == FRESH p.speedNow',
  `pre=${fmt(preOut.speedNow)} fresh=${fmt(freshOut.speedNow)}`);

console.log(`\nprewarm_double_apply: PASS ${pass} checks`);
