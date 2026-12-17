// speedmodifier_order_test.mjs — speedModifier 次序（R7/R8 2026-12-17 PROVEN）+ separateAxis d<=0 guard 探針。
// 純 node，無 Electron。
//
// native 依據（R7 r7_velocity_dataflow.md / R8 r8_velocity_v3.md，capstone 逐指令）：
//   * 位置積分器 0x94fc14-0x94fc50：pos += (A+B)×speedMod[i]×dt（+0x4c0 = speedMod 陣列）
//     → speedModifier 在「積分時」乘一次。
//   * clamp 0x977b68 讀 A+B（+0x60/+0xc0…）求和鉗制；全函式 +0x4c0 讀取數 = 0 → clamp 看不到 spd。
//   * B 組每 substep 被 gravity 0x98cc48 清零（0x98d47c/84/8c），非跨幀累加。
//   * §2-E d<=0 → native fcmp/b.le 跳過鉗制。
//   （2026-11-22 的 F2 曾把 spd 移到 clamp 前；R7/R8 證明那是誤讀，本輪改回 clamp→spd。）
//
// 做法（照 particle_physics_test.mjs / mech_diff2_test.mjs 的 fs 抽原始碼 + new Function）：
//   1. 從 renderer/app.js 抽真正的 clampVelocityGO（測 d<=0 guard）。
//   2. 抽 tick 的積分區塊（`let vx = v[0]…` ～ `p.y = py2;`）包成函式。
//   3. 對比兩個 independent reference：
//        舊次序 OLD（F2）：先把 sm 乘進速度向量、再 clamp  → eff = clamp(sm·v)
//        native NEW：先 clamp 原速度、積分時乘 sm        → eff = sm·clamp(v)
//      案例 sm=1.4、L=1.0、|v|=2.0、d=0.5、dt=1/60（f=1-0.5^0.5≈0.2929，不飽和）。
//      斷言引擎 == NEW、且 != OLD；p.speedNow 為未乘 sm 的鉗制後速度（native clamp 看到的量）。
//
// 執行：cd ~/BA-MemorialLobby-Player && node tests/speedmodifier_order_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const TOL = 1e-9;

// ── 抽引擎 clampVelocityGO ─────────────────────────────────────────────────
const cs = src.indexOf('function clampVelocityGO(');
const ce = src.indexOf('\nfunction dragVelocityGO(', cs);
assert.ok(cs > 0 && ce > cs, `找不到 clampVelocityGO（start=${cs} end=${ce}）`);
const clampVelocityGO = new Function('const _clampV3=[0,0,0];\n' + src.slice(cs, ce) + '\nreturn clampVelocityGO;')();

// ── 抽 tick 積分區塊 ────────────────────────────────────────────────────────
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

// ── independent references ─────────────────────────────────────────────────
function clampMag(v, L, d, dt) {
  const f = 1 - Math.pow(1 - d, 30 * Math.abs(dt));
  const s = Math.hypot(...v);
  if (s <= L || !(L > 1e-9)) return v.slice();
  const k = (s + f * (L - s)) / s;
  return v.map((x) => x * k);
}
// 舊次序（F2 誤讀）：sm 先進速度向量，再 clamp → eff=clamp(sm·v)
const oldOrder = (v, sm, L, d, dt) => clampMag(v.map((x) => x * sm), L, d, dt);
// native（R7/R8）：clamp 未乘 sm 的 v，積分時乘 sm → eff=sm·clamp(v)
const nativeOrder = (v, sm, L, d, dt) => clampMag(v, L, d, dt).map((x) => x * sm);

const near = (a, b, tol = TOL) => Math.abs(a - b) <= tol;
const fmt = (v) => Array.isArray(v) ? '[' + v.map((x) => (+x).toFixed(8)).join(', ') + ']'
  : (typeof v === 'number' ? (+v).toFixed(8) : String(v));
let pass = 0;
function check(cond, msg, detail) {
  assert.ok(cond, `${msg}\n  ${detail}`);
  pass++;
  console.log(`  PASS ${msg} — ${detail}`);
}

console.log('=== speedModifier 次序（sm=1.4, L=1.0, |v|=2.0, d=0.5, dt=1/60, kV=1）===');
{
  const sm = 1.4, L = 1.0, d = 0.5, dt = 1 / 60, kV = 1;
  const v0 = [2, 0, 0];
  const spec = { magnitude: L, limit: L, dampen: d, separateAxis: false };
  const p = {
    q: [0, 0, 0], v: v0.slice(), spd: sm, clampSpec: spec, drag: 0,
    speedNow: 0, stretch: null, alignDir: false,
  };
  const out = engineStep(
    clampVelocityGO, [0, 0, 0], () => { throw new Error('unexpected drag'); }, [0, 0, 0],
    (ax, gx, gy) => [gx, gy], kV, dt, { capPx: null }, 1, { alignDir: false }, p);
  const eff = out.q.map((x) => x / (kV * dt));
  const oldEff = oldOrder(v0, sm, L, d, dt);
  const newEff = nativeOrder(v0, sm, L, d, dt);
  const clampedUnscaled = clampMag(v0, L, d, dt);

  console.log(`  old(F2) eff=${fmt(oldEff)}  native eff=${fmt(newEff)}  engine eff=${fmt(eff)}`);
  console.log(`  engine speedNow=${fmt(out.speedNow)}  |clamp(v)|=${fmt(Math.hypot(...clampedUnscaled))}`);

  check(Math.abs(oldEff[0] - newEff[0]) > 1e-3,
    '案例可區分：舊(F2)/native 次序期望值不同',
    `|old-new|=${fmt(Math.abs(oldEff[0] - newEff[0]))} > 1e-3`);
  check(eff.every((x, i) => near(x, newEff[i], TOL)),
    '引擎位移速度 == native 次序（clamp → 積分時乘 spd）',
    `engine=${fmt(eff)} native=${fmt(newEff)} tol=${TOL}`);
  check(!eff.every((x, i) => near(x, oldEff[i], TOL)),
    '引擎位移速度 != F2 舊次序（spd 在 clamp 前）',
    `engine=${fmt(eff)} old=${fmt(oldEff)}`);
  check(near(out.speedNow, Math.hypot(...clampedUnscaled), TOL),
    'p.speedNow == |clamp(v)|（未乘 spd；native clamp 看到的量）',
    `engine=${fmt(out.speedNow)} |clamp(v)|=${fmt(Math.hypot(...clampedUnscaled))}`);
}

console.log('=== separateAxis d<=0 guard（v=[2,0,0], L=1, d=0）===');
{
  const v = [2, 0, 0];
  const specSpherical = { magnitude: 1.0, limit: 1.0, dampen: 0, separateAxis: false };
  const specSepAxis = { magnitude: 1.0, limit: 1.0, limitY: 1.0, limitZ: 1.0, dampen: 0, separateAxis: true };
  const o1 = clampVelocityGO(v[0], v[1], v[2], specSpherical, 1 / 60, [0, 0, 0]);
  const o2 = clampVelocityGO(v[0], v[1], v[2], specSepAxis, 1 / 60, [0, 0, 0]);
  check(o1.every((x, i) => near(x, v[i], TOL)),
    '球形分支 d<=0 不鉗制（輸出=輸入）',
    `engine=${fmt(o1)} input=${fmt(v)}`);
  check(o2.every((x, i) => near(x, v[i], TOL)),
    'separateAxis 分支 d<=0 不鉗制（輸出=輸入）',
    `engine=${fmt(o2)} input=${fmt(v)}`);
}

console.log(`\nspeedmodifier_order: PASS ${pass} checks`);
