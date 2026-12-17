// prewarm_fullsim_test.mjs — prewarm 全模擬回歸探針（2026-12-16）
//
// 背景：app.js 的 prewarmAdvance 原本只做 q += v·spd·kV·age 的線性外推（忽略
// force/radial/gravity/orbital/clamp/drag），與 Unity「prewarm＝向前模擬一個
// duration」（native 0x9535c0..、FORMULAS.md 公式 5）不符；trace 對照在
// CH0172 Oil_02/Oil_04、CH0252 Dust_F_1、CH0259 F_boke_1 量到差異
// （prep/r2_trace_findings.md）。
// 本探針：抽 app.js 的真實 prewarmAdvance，對有 force / orbital / clamp /
// simulationSpeed 的案例驗證它有跑完整運動積分（舊版線性外推會 FAIL）。
//
// 執行：cd ~/BA-MemorialLobby-Player && node tests/prewarm_fullsim_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

const ps = src.indexOf('function prewarmAdvance(');
const pe = src.indexOf('\nfunction prewarmRefill(', ps);
assert.ok(ps > 0 && pe > ps, `找不到 prewarmAdvance（start=${ps} end=${pe}）`);

const cs = src.indexOf('function clampVelocityGO(');
const ce = src.indexOf('\nfunction dragVelocityGO(', cs);
assert.ok(cs > 0 && ce > cs, `找不到 clampVelocityGO（start=${cs} end=${ce}）`);
const clampVelocityGO = new Function(
  'const _clampV3=[0,0,0];\n' + src.slice(cs, ce) + '\nreturn clampVelocityGO;')();

const ds = src.indexOf('function dragVelocityGO(');
const de = src.indexOf('\nfunction tickLobbyParticles(', ds);
assert.ok(ds > 0 && de > ds, `找不到 dragVelocityGO（start=${ds} end=${de}）`);
const dragVelocityGO = new Function(
  'const _dragV3=[0,0,0];\n' + src.slice(ds, de) + '\nreturn dragVelocityGO;')();

const prewarmAdvance = new Function(
  'sysAxes', 'clampVelocityGO', 'dragVelocityGO', 'mmcAt', 'worldToLocal', 'GRAV_MUL', '_clampV3', '_dragV3',
  src.slice(ps, pe) + '\nreturn prewarmAdvance;',
)(
  (sys) => sys._ax || { kV: 1 },
  clampVelocityGO, dragVelocityGO,
  () => 0,                        // mmcAt（本測試不跑 gravityCurve）
  (rot, v) => v,                  // worldToLocal
  1,
  [0, 0, 0], [0, 0, 0],
);

let pass = 0;
const near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
function check(cond, msg, detail) {
  assert.ok(cond, `${msg}\n  ${detail}`);
  pass++;
  console.log(`  PASS ${msg} — ${detail}`);
}
const base = (over) => Object.assign({
  q: [0, 0, 0], v: [0, 0, 0], f: null, spd: 1, life: 10, orbC: null, rad: 0,
  gravCurve: null, gravWorld: 0, gravRot: null, orb: null, clampSpec: null, drag: 0, age: 1,
}, over);

// 1) force：q = Σ_{k=1..n} k·f·dt² = f·age²·(n+1)/(2n)（n=60, age=1 → 61/120）
{
  const p = base({ f: [1, 0, 0] });
  prewarmAdvance({ def: { simulationSpeed: 1 }, kV: 1 }, p, 1);
  check(near(p.q[0], 61 / 120, 1e-6),
    'force：prewarm 有積分 f（q=0.50833；舊版線性=0）', `q0=${p.q[0]}`);
  check(near(p.v[0], 1, 1e-6), 'force：v 累積 f·age=1', `v0=${p.v[0]}`);
}

// 2) orbital：ω=1 rad/s、q0=(1,0,0)、age=1 → 約轉 1 rad（Euler 離散誤差 <0.01）
{
  const p = base({ q: [1, 0, 0], orb: [0, 0, 1] });
  prewarmAdvance({ def: { simulationSpeed: 1 }, kV: 1 }, p, 1);
  check(Math.abs(p.q[0] - Math.cos(1)) < 0.01 && Math.abs(p.q[1] - Math.sin(1)) < 0.01,
    'orbital：prewarm 有公轉（q≈(cos1,sin1)；舊版線性=(1,0)）', `q=${p.q}`);
}

// 3) clamp：v0=100、limit/magnitude=1、dampen=0.9、age=1 → 每步 clamp 後積分速度
//    ns = 100 + f·(1−100)，f=1−(1−0.9)^(30/60)=0.68377 → ns=32.3065（clamp 不寫回 v，
//    所以每步同值）→ q=32.3065（舊版線性=100）。
{
  const p = base({
    v: [100, 0, 0],
    clampSpec: { limit: 1, limitY: 1, limitZ: 1, separateAxis: false, dampen: 0.9, magnitude: 1 },
  });
  prewarmAdvance({ def: { simulationSpeed: 1 }, kV: 1 }, p, 1);
  check(near(p.q[0], 32.3065488, 1e-4), 'clamp：prewarm 有套 clamp（q≈32.3065；舊版線性=100）', `q0=${p.q[0]}`);
  check(near(p.v[0], 100, 1e-9), 'clamp：不寫回 p.v（維持 100）', `v0=${p.v[0]}`);
}

// 4) simulationSpeed 不影響步長（R2 native：prewarm 步長=Time.fixedDeltaTime，不是
//    simulationSpeed/60）→ sim=5 與 sim=1 同為 n=60、q=61/120
{
  const p = base({ f: [1, 0, 0] });
  prewarmAdvance({ def: { simulationSpeed: 5 }, kV: 1 }, p, 1);
  check(near(p.q[0], 61 / 120, 1e-6),
    'simulationSpeed=5：步長仍 1/60（n=60）→ q=61/120', `q0=${p.q[0]}`);
}

// 5) spd 只乘一次（與 prewarm_double_apply_test 互補）：無 f/orb/clamp 時 q=v·spd·age
{
  const p = base({ v: [1, 0, 0], spd: 2 });
  prewarmAdvance({ def: { simulationSpeed: 1 }, kV: 1 }, p, 1);
  check(near(p.q[0], 2, 1e-9), 'spd：q=v·spd·age=2（乘一次）', `q0=${p.q[0]}`);
  check(near(p.v[0], 1, 1e-9), 'spd：p.v 不寫回（保持 1）', `v0=${p.v[0]}`);
}

console.log(`\nprewarm_fullsim: PASS ${pass} checks`);
