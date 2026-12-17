// 粒子物理接線迴歸探針（純 node，不開瀏覽器／Electron）。
// 覆蓋三條車道的裁定（皆 verdict=PROVEN；separateAxis=true 分支為 PARTIAL）：
//   physics_dampen.json        — dampen 類比衰減 f=1-powf(1-d,30|dt|)
//   physics_clampvelocity.json — separateAxis=false magnitude |v| 球形夾限；=true 逐軸
//   physics_sortfudge.json     — 結論「維持現狀」，particle-sort.js 不改，驗門檻行為
// 來源 VA／公式寫在 app.js clampVelocityGO 註解；本檔只做可重跑數值斷言。
//
// app.js 直接在 top-level import pixi.js 並碰 window，無法在 node import；照
// tests/particle_size_cap_test.mjs／emission_rate_test.mjs 的做法抽原始碼來跑。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { particleSortKey, FUDGE_FORCE_THRESHOLD, FUDGE_ZINDEX_OFFSET } from '../renderer/particle-sort.js';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const s = src.indexOf('function clampVelocityGO(');
const e = src.indexOf('\nfunction tickLobbyParticles(', s);
assert.ok(s > 0 && e > s,
  `找不到 clampVelocityGO（期望 start>0 且 end>start，實際 start=${s} end=${e}）`);
const clampVelocityGO = new Function('const _clampV3=[0,0,0];\n' + src.slice(s, e) + '\nreturn clampVelocityGO;')();
// drag 純函式（同一段 clampVelocityGO 原始碼尾新增的 dragVelocityGO，見 drag_formula.json）
const dragVelocityGO = new Function('const _clampV3=[0,0,0]; const _dragV3=[0,0,0];\n'
  + src.slice(s, e) + '\nreturn dragVelocityGO;')();

let pass = 0;
const fmt = (v) => Array.isArray(v)
  ? '[' + v.map((x) => (+x).toFixed(6)).join(', ') + ']'
  : (typeof v === 'number' ? (+v).toFixed(6) : JSON.stringify(v));
function near(actual, expected, tol, msg) {
  assert.ok(Math.abs(actual - expected) <= tol,
    `${msg}｜期望=${fmt(expected)} 實際=${fmt(actual)} 差=${fmt(Math.abs(actual - expected))} tol=${tol}`);
  pass++;
}
function vecNear(actual, expected, tol, msg) {
  const bad = !Array.isArray(actual) || actual.length !== expected.length
    || !actual.every((x, i) => Math.abs(x - expected[i]) <= tol);
  assert.ok(!bad,
    `${msg}｜期望=${fmt(expected)} 實際=${fmt(actual)} tol=${tol}`);
  pass++;
}
function eq(actual, expected, msg) {
  assert.deepEqual(actual, expected,
    `${msg}｜期望=${JSON.stringify(expected)} 實際=${JSON.stringify(actual)}`);
  pass++;
}
function isTrue(cond, msg, expected = 'true', actual = String(cond)) {
  assert.ok(cond, `${msg}｜期望=${expected} 實際=${actual}`);
  pass++;
}
const run = (v, spec, dt) => {
  const o = [0, 0, 0];
  clampVelocityGO(v[0], v[1], v[2], spec, dt, o);
  return o;
};
const mag = (v) => Math.hypot(v[0], v[1], v[2]);

// ─────────────────────────────────────────────────────────────────────────
// 1) dampen（PROVEN）：1 - powf(1-d, 30|dt|)，超速 lerp 向 L，非硬夾。
//    証據 VA：dampen@0x977b84、powf@0x977bf8(PLT 0xc2e80→GOT 0x13c11a8)、
//             lerp@0x977d38/0x977d3c/0x977d48/0x977d4c、常數 1.0@0x977ba0、
//             30.0@0x977be8。
// ─────────────────────────────────────────────────────────────────────────
const magSpec = { limit: 1, limitY: 1, limitZ: 1, separateAxis: false, dampen: 0.9 };
{
  // 合成粒子 A：超速 v=(2,0,0), L=1, d=0.9, dt=1/30 → f≈0.9 → 0.1·2+0.9·1=1.1
  const over = run([2, 0, 0], magSpec, 1 / 30);
  vecNear(over, [1.1, 0, 0], 1e-5, 'dampen 超速 @30fps d=0.9 → 1.1（類比 lerp，不是硬夾到 1）');
  isTrue(mag(over) > 1, 'dampen 超速單步後仍 > limit（證明非硬夾）',
    '> 1', fmt(mag(over)));
  isTrue(mag(over) < 2, 'dampen 超速速率下降（朝 L 收斂）',
    '< 2', fmt(mag(over)));

  // 合成粒子 B：未超速 v=(0.3,0,0) → 原速不變（0x977d4c bsl 選原值）
  const under = run([0.3, 0, 0], magSpec, 1 / 30);
  vecNear(under, [0.3, 0, 0], 1e-9, 'dampen 未超速 → 原速不變');

  // 60fps：f=1-0.1^0.5≈0.683772 → 2+0.683772·(1-2)=1.3162278
  const over60 = run([2, 0, 0], magSpec, 1 / 60);
  near(mag(over60), 1 + Math.pow(0.1, 0.5), 1e-5,
    'dampen @60fps f=1-0.1^0.5：new|v| = 2 + f·(1-2) = 1+sqrt(0.1)');

  // f 公式本身：30·dt=1 @30fps → f=d；常數與指數取自反彙編。
  const f30 = 1 - Math.pow(1 - 0.9, 30 * Math.abs(1 / 30));
  near(f30, 0.9, 1e-9, 'f(30fps,d=0.9)=0.9（30·dt=1）');
  const f60 = 1 - Math.pow(1 - 0.9, 30 * Math.abs(1 / 60));
  near(f60, 0.683772233983162, 1e-9, 'f(60fps,d=0.9)=0.683772233983162');

  // F2 修正（n4_native_ledger.md §2-E，N4 裁決員本輪 capstone 重跑）：
  //   d<=0 → native `fcmp s0,#0.0` (0x977b9c) / `b.le 0x9780bc` (0x977ba8)
  //   整段跳過鉗制（0x9780bc 已進入下一模組區，非硬夾）。引擎舊版 d<=0 用 f=1
  //   硬夾到 L，行為相反 → 改為輸出=輸入。本庫 0 系統 dampen<=0，休眠 edge case。
  const zeroSpec = { limit: 1, limitY: 1, limitZ: 1, separateAxis: false, dampen: 0 };
  vecNear(run([2, 0, 0], zeroSpec, 1 / 30), [2, 0, 0], 1e-9,
    'dampen=0 → native b.le 0x9780bc 跳過鉗制（輸出=輸入；N4 §2-E）');

  // 方向保持：超速斜向量等比例縮三軸。d=1 → f=1（精確硬夾，等價舊 hardSpec 預期）。
  const hardSpec = { limit: 1, limitY: 1, limitZ: 1, separateAxis: false, dampen: 1 };
  vecNear(run([3, 4, 0], hardSpec, 1 / 30), [0.6, 0.8, 0], 1e-9,
    'magnitude 夾限等比例縮三軸、保持方向');
}

// ─────────────────────────────────────────────────────────────────────────
// 2) separateAxis（PROVEN；=true 分支 PARTIAL）：
//    0x977c58 ldrb +0xb1、0x977c5c cbz；=0 → 0x977ca8 magnitude |v| 球形夾
//    （0x977d18..0x977d30 fsqrt、0x977d44 fcmgt、上限 0x977d20 ld1r +0x7c）；
//    ≠0 → 0x977c60 x/y/z 三曲線逐軸（+0x10/+0x30/+0x50）。
// ─────────────────────────────────────────────────────────────────────────
// F2：原本 dampen:0 當「硬夾 f=1」proxy；d<=0 已改為跳過鉗制（§2-E），
// 故硬夾預期改用 dampen:1（f=1 精確），不變動任何期望值或容差。
const hardMag = { limit: 1, limitY: 1, limitZ: 1, separateAxis: false, dampen: 1 };
{
  // separateAxis=false：(3,0,0) 與 (0,3,0) 被「同樣對待」——同為 |v|=3 → 同縮到 1。
  const a = run([3, 0, 0], hardMag, 1 / 60);
  const b = run([0, 3, 0], hardMag, 1 / 60);
  vecNear(a, [1, 0, 0], 1e-9, 'separateAxis=false v=(3,0,0) → magnitude 夾到 (1,0,0)');
  vecNear(b, [0, 1, 0], 1e-9, 'separateAxis=false v=(0,3,0) → magnitude 夾到 (0,1,0)');
  near(mag(a), mag(b), 1e-9,
    'separateAxis=false 兩向量速率相同（magnitude 語意，不因軸而異）');

  // 球形 vs 逐軸的判別：(1,1,1), L=1 → |v|=1.732>1 要縮；逐軸則會原樣放行。
  const diag = run([1, 1, 1], hardMag, 1 / 60);
  near(mag(diag), 1, 1e-9, 'separateAxis=false (1,1,1) 球形夾限 → |v|=1');
  isTrue(diag.every((x) => x < 1), 'separateAxis=false 球形夾限縮到球內（不是逐軸立方體）',
    '每一分量 < 1', fmt(diag));

  // separateAxis=true：逐軸各用自己 L（x=1, y=2, z=0.5）。
  const per = { limit: 1, limitY: 2, limitZ: 0.5, separateAxis: true, dampen: 1 };
  const px = run([3, 0, 0], per, 1 / 60);
  const py = run([0, 3, 0], per, 1 / 60);
  const pz = run([0, 0, 3], per, 1 / 60);
  vecNear(px, [1, 0, 0], 1e-9, 'separateAxis=true x 軸用自己的 L=1');
  vecNear(py, [0, 2, 0], 1e-9, 'separateAxis=true y 軸用自己的 L=2');
  vecNear(pz, [0, 0, 0.5], 1e-9, 'separateAxis=true z 軸用自己的 L=0.5');
  isTrue(mag(px) !== mag(py) || px[0] !== py[1],
    'separateAxis=true (3,0,0) 與 (0,3,0) 不再對稱（逐軸語意）',
    '(3,0,0) 與 (0,3,0) 結果不同', `${fmt(px)} vs ${fmt(py)}`);

  // dampen + separateAxis=true 合疊：dampen PROVEN 規則 §4 明言 true 走逐軸曲線 helper，
  // 故每軸各自 lerp 向自己的 L（此為 task A 定案後與 task B 的合併語意）。
  // v=(2,3,4)、Lx=1/Ly=2/Lz=3、d=0.9、dt=1/30 → f=0.9，各軸 = s+0.9*(L−s)。
  const perDamp = { limit: 1, limitY: 2, limitZ: 3, separateAxis: true, dampen: 0.9 };
  const pd = run([2, 3, 4], perDamp, 1 / 30);
  // 三軸全部超速：x s=2>Lx=1 → 2+0.9*(1−2)=1.1；y s=3>Ly=2 → 3+0.9*(2−3)=2.1；
  // z s=4>Lz=3 → 4+0.9*(3−4)=3.1。
  vecNear(pd, [1.1, 2.1, 3.1], 1e-5,
    'dampen+separateAxis=true 三軸各自 lerp 向自己的 L');
}

// ─────────────────────────────────────────────────────────────────────────
// 3) sortingFudge：裁定「維持現狀」，particle-sort.js 未改。
//    理由（physics_sortfudge.json）：native 0x93e850 把 0x1e0 raw bits 原樣進
//    node+0x108，唯一讀者 0x754524 當整數 hash 鍵 → 批次識別，從未進 fcmp/fadd；
//    il2cpp 0 呼叫者。故 depth+k×fudge 不存在、k 不可发明；|fudge|≥1000 布林門檻
//    正確，|fudge|<1000（含全部 1.0/0.0）忽略。此處只驗證現行門檻行為。
// ─────────────────────────────────────────────────────────────────────────
{
  eq(FUDGE_FORCE_THRESHOLD, 1000, 'FUDGE_FORCE_THRESHOLD 維持 1000');
  eq(FUDGE_ZINDEX_OFFSET, 1000, 'FUDGE_ZINDEX_OFFSET 維持 1000');

  // 門檻以下（含 487 顆 1.0 與 4550 顆 0）完全等價 → 忽略。
  for (const f of [0, 1, -1, 500, -800, 999.9]) {
    const withF = particleSortKey({ renderOrder: 1, renderFudge: f, zWorld: 0 });
    const zero = particleSortKey({ renderOrder: 1, renderFudge: 0, zWorld: 0 });
    eq(withF, zero, `fudge=${f}（|f|<1000）與 fudge=0 等價`);
  }
  eq(particleSortKey({ renderOrder: 1, renderFudge: 1 }).force, 0, 'fudge=1.0 force=0（無連續效果）');

  // 門檻以上：負→強制前（behind=false, zIndex=ord+1000）；正→強制後（ord−1000）。
  const fire = particleSortKey({ renderOrder: 0, renderFudge: -50000 });
  eq(fire, { behind: false, zIndex: 1000, force: -1 }, '−50000 煙火強制最前');
  eq(particleSortKey({ renderOrder: 0, renderFudge: -30000 }),
    { behind: false, zIndex: 1000, force: -1 }, '−30000 glow 強制最前');
  eq(particleSortKey({ renderOrder: 3, renderFudge: 50000 }),
    { behind: true, zIndex: 3 - FUDGE_ZINDEX_OFFSET, force: 1 }, '正值強制後');

  // 邊界：門檻本體觸發、內側不觸發。
  eq(particleSortKey({ renderOrder: 1, renderFudge: FUDGE_FORCE_THRESHOLD }).force, 1,
    '+門檻本體觸發');
  eq(particleSortKey({ renderOrder: 1, renderFudge: -FUDGE_FORCE_THRESHOLD }).force, -1,
    '−門檻本體觸發');
  eq(particleSortKey({ renderOrder: 1, renderFudge: FUDGE_FORCE_THRESHOLD - 0.1 }).force, 0,
    '門檻內側不觸發');

  // 排序單調性（門檻設計意圖）：強制前 zIndex 高於任何非強制、強制後低於任何非強制
  // （renderOrder 實際值域 −2…6，位移量 1000 遠大於值域）。
  const nonForcedMax = Math.max(...[-2, -1, 0, 1, 6].map((o) => particleSortKey({ renderOrder: o }).zIndex));
  const forcedFront = particleSortKey({ renderOrder: -2, renderFudge: -50000 }).zIndex;
  const forcedBack = particleSortKey({ renderOrder: 6, renderFudge: 50000 }).zIndex;
  isTrue(forcedFront > nonForcedMax, '強制前 zIndex 高於所有非強制（單調）',
    `> ${nonForcedMax}`, String(forcedFront));
  isTrue(forcedBack < Math.min(...[-2, -1, 0, 1, 6].map((o) => particleSortKey({ renderOrder: o }).zIndex)),
    '強制後 zIndex 低於所有非強制（單調）', '低於非強制最小值',
    String(forcedBack));
  console.log('  sortingFudge：維持現狀（native 證 fudge 為整數批次鍵，非深度偏移；不引入比例常數 k）');
}

// ─────────────────────────────────────────────────────────────────────────
// 3b) sortkey_formula.json verdict=PROVEN（2026-11-21，mechanism NOT_EQUIVALENT）：
//     native 比較器 0x7aafc8 完全不讀 node+0x108(fudge)；fudge 只是 draw-call
//     批次鍵。Player 現行 force hack 是 ch0302_home 視覺補償，非 native sort key。
//     依 fix_spec.caveat 保留行為、標註為啟發式（不放寬上面任何既有斷言）。
//     此處驗證「註記存在＋行為未變」，機制等價性另見 sortkey_formula.json。
// ─────────────────────────────────────────────────────────────────────────
{
  const sortSrc = fs.readFileSync(path.join(root, 'renderer/particle-sort.js'), 'utf8');
  isTrue(sortSrc.includes('不是 native sort key') && sortSrc.includes('0x7aafc8'),
    'particle-sort.js 已標註 force hack 為視覺補償、非 native sort key（fix_spec.caveat）');
  isTrue(sortSrc.includes('node+0x108') && sortSrc.includes('0x754524'),
    'particle-sort.js 註記 native fudge 比較器不讀 +0x108、唯一讀者為批次鍵');
  // 機制不等價的可觀測例子：-50000 在 native 排序鍵中與 0 同順序；Player 推到最前。
  const p0 = particleSortKey({ renderOrder: 0, renderFudge: 0 });
  const pNeg = particleSortKey({ renderOrder: 0, renderFudge: -50000 });
  isTrue(p0.zIndex === 0 && pNeg.zIndex === 1000 && pNeg.force === -1,
    '機制不等價：-50000 被 Player 強制最前（native 不因 fudge 改順序）');
}

// ─────────────────────────────────────────────────────────────────────────
// 4) ClampVelocity drag 乘子（drag_formula.json verdict=PROVEN，libunity.so
//    0x9780bc..0x97822c）：显式 Euler、速率線性遞減、方向保持。
//    A = drag·dt·S·Q；S=multSize?π(size/2)²:1；Q=multVel?|v|²:1；
//    speedNew=max(|v|−A,0)；v*=speedNew/|v|。
//    三處舊式 exp(-k dt)/÷size²/÷|v| 皆 REJECTED，不得回退。
// ─────────────────────────────────────────────────────────────────────────
{
  const drun = (v, drag, dt, ms, size, mv) => {
    const o = [0, 0, 0];
    dragVelocityGO(v[0], v[1], v[2], drag, dt, ms, size, mv, o);
    return o;
  };
  // 證據 0x9781e0..0x97822c：size=2, drag=0.1, dt=1/30, v=(3,4,0), |v|=5
  // → A=0.1·(1/30)·π·25 ≈ 0.261799，dvx≈−0.157079 (=−A·3/5)。
  const full = drun([3, 4, 0], 0.1, 1 / 30, true, 2, true);
  near(full[0] - 3, -0.15707963267948966, 1e-9,
    '兩 flag true：A=drag·dt·π(size/2)²·|v|² → dvx=−A·vx/|v|≈−0.157079');
  near(mag(full) - (5 - 0.1 * (1 / 30) * Math.PI * 4 * 25 / 4), 0, 1e-9,
    '兩 flag true：new|v|=|v|−A（線性遞減，非 exp、非 1/(1+k dt)）');
  vecNear(full, [3, 4, 0].map((x) => x * (5 - 0.2617993877991494) / 5), 1e-6,
    '方向保持：v 等比例縮到 newSpeed');

  // sizeFlag only：size=2, drag=0.7, dt=1 → A=0.7·π·1=2.199115（乘 π(size/2)² 非除 size²）。
  const onlySize = drun([3, 4, 0], 0.7, 1, true, 2, false);
  near(mag(onlySize), Math.max(5 - 0.7 * Math.PI, 0), 1e-9,
    'size flag：S=π(size/2)² 當乘子（÷size² 被推翻）');

  // velFlag only：|v|² 當乘子（÷|v| 被推翻）；A=drag·dt·1·25。
  const onlyVel = drun([3, 4, 0], 0.1, 1 / 30, false, 2, true);
  near(mag(onlyVel), 5 - 0.1 * (1 / 30) * 25, 1e-9,
    'velocity flag：Q=|v|² 當乘子（÷|v| 被推翻）');

  // 無 flag：A=drag·dt，單純線性遞減。
  near(mag(drun([3, 4, 0], 0.1, 1 / 30, false, 2, false)), 5 - 0.1 / 30, 1e-9,
    '無 flag：A=drag·dt');

  // drag<=0 → 不變（0x9780c0 fcmp / 0x9780c4 b.eq）。
  vecNear(drun([3, 4, 0], -1, 1 / 30, true, 2, true), [3, 4, 0], 1e-12,
    'drag<=0 → 速度不變');
  vecNear(drun([3, 4, 0], 0, 1 / 30, true, 2, true), [3, 4, 0], 1e-12,
    'drag==0 → 速度不變');

  // 大到 newSpeed 鉗 0（0x978220 fmax with v6=0），不得變負或反轉方向。
  vecNear(drun([3, 4, 0], 1000, 1, true, 2, true), [0, 0, 0], 1e-12,
    'A>|v| → newSpeed 鉗 0，速度歸零不反轉');

  // |v| 極小（<eps）→ 不寫回，避免除以近零（0x978214 fcmgt）。
  vecNear(drun([1e-20, 0, 0], 1, 1, true, 2, true), [1e-20, 0, 0], 1e-30,
    '|v|≈0 → 維持原速（不除以近零）');

  // 真實系統：Sweat drag=1000, startSize=0.04, |v|=1, dt=1/60
  // → S=π·0.02²≈0.0012566, A=1000·(1/60)·0.0012566·1≈0.020944 → new|v|≈0.979056。
  const sweat = drun([1, 0, 0], 1000, 1 / 60, true, 0.04, true);
  near(mag(sweat), 1 - 1000 * (1 / 60) * Math.PI * 0.02 * 0.02 * 1, 1e-9,
    'Sweat(drag=1000,size=0.04)：new|v|=1−A，A=drag·dt·π(0.02)²·1');

  //  appetite： exp 舊式在這些點會給不同結果——防止回退。
  isTrue(full[0] !== 3 * Math.exp(-0.1 * (1 / 30) / (2 * 2)),
    '新公式 != 舊 exp(-k·dt/k=size²) 結果（未回退）');
}

console.log(`particle physics: ${pass} assertions passed`);
