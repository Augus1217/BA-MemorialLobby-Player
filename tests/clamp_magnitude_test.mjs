// clamp_magnitude_test.mjs — ClampVelocityModule magnitude 補抽的資料/接線迴歸探針（純 node）。
//
// 任務 B 背景（physics_clampvelocity.json，libunity.so native 證明）：
//   separateAxis=0 時上限 L 取自 magnitude 曲線（0x977d20 ld1r v17,[x10=x22+0x7c]），
//   不是 x 曲線。dump_lobby_particles.py:806-810 只抽 x/y/z，magnitude 由
//   extract_clamp_magnitude.py 補抽進 systems[].clampVelocity.magnitude；app.js
//   clampVelocityGO separateAxis=false 分支用 spec.magnitude ?? spec.limit。
//
// 三條斷言（每條失敗印「期望 vs 實際」）：
//   A) 所有 clampVelocity 系統都有 magnitude，或明確標記 fallback（__fallback__）。
//   B) magnitude≠x 的系統，Player 取到的 L 等於 magnitude 不是 x（≥3 個真實案例）。
//   C) magnitude 為 curve 形態時，取值函式 mmcAt 在 t=0/0.5/1 的輸出與資料 key 相符。
//
// app.js top-level import pixi.js 碰 window，無法直接 node import；照
// particle_physics_test.mjs 做法抽原始碼函式出來跑。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');

// 抽 mmcAt
const ms = src.indexOf('function mmcAt(');
const me = src.indexOf('\nfunction ', ms + 1);
assert.ok(ms > 0 && me > ms, `找不到 mmcAt（start=${ms} end=${me}）`);
const mmcAt = new Function(src.slice(ms, me) + '\nreturn mmcAt;')();

// 抽 clampVelocityGO
const cs = src.indexOf('function clampVelocityGO(');
const ce = src.indexOf('\nfunction tickLobbyParticles(', cs);
assert.ok(cs > 0 && ce > cs, `找不到 clampVelocityGO（start=${cs} end=${ce}）`);
const clampVelocityGO = new Function('const _clampV3=[0,0,0];\n' + src.slice(cs, ce) + '\nreturn clampVelocityGO;')();

// 資料
const dataPath = path.join(root, 'assets/data/lobby_particles.json');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

let pass = 0;
const fmt = (v) => typeof v === 'number' ? (+v).toFixed(6) : JSON.stringify(v);
function isTrue(cond, msg, expected, actual) {
  assert.ok(cond, `${msg}｜期望=${expected} 實際=${actual}`);
  pass++;
}
function near(actual, expected, tol, msg) {
  assert.ok(Math.abs(actual - expected) <= tol,
    `${msg}｜期望=${fmt(expected)} 實際=${fmt(actual)} 差=${fmt(Math.abs(actual - expected))} tol=${tol}`);
  pass++;
}
// 常數 rng（回傳固定值），讓 two-constants/two-curves 取值可預期。
const rngConst = (u) => () => u;

// ── 收集所有 clampVelocity 系統 ──────────────────────────────────────────
const systems = [];
for (const [lobby, h] of Object.entries(data)) {
  for (const s of (h.systems || [])) {
    if (s.clampVelocity) systems.push({ lobby, s, cv: s.clampVelocity });
  }
}
console.log(`clamp_magnitude: 讀取 ${Object.keys(data).length} 廳 / ${systems.length} clampVelocity 系統`);

// ── 斷言 A：都有 magnitude 或明確 fallback ───────────────────────────────
{
  const missing = [], fallback = [];
  for (const { lobby, s, cv } of systems) {
    if (!('magnitude' in cv)) missing.push(`${lobby}/${s.name}`);
    else if (cv.magnitude && cv.magnitude.mode === '__fallback__') fallback.push(`${lobby}/${s.name}`);
  }
  isTrue(missing.length === 0,
    'A) 所有 clampVelocity 系統都有 magnitude key（或明確 fallback 標記）',
    '缺 magnitude 數=0', `缺 ${missing.length}：${missing.slice(0, 5).join(', ')}`);
  console.log(`  A) magnitude key 齊備；明確 __fallback__ 標記 ${fallback.length} 顆（4 顆 ch0144 無 bundle 來源）`);
  // fallback 系統本身要能被 Player 正確降級（spec.magnitude 為 null 時用 limit）
  const fb = fallback[0] && systems.find(x => `${x.lobby}/${x.s.name}` === fallback[0]);
  if (fb) {
    const fallbackOut = [3, 0, 0];
    // F2（§2-E，N4 裁決 b.le 0x9780bc）：d<=0 改為跳過鉗制，硬夾預期改用 dampen:1（f=1）精確，期望值不變。
    clampVelocityGO(3, 0, 0, { limit: 1, separateAxis: false, dampen: 1, magnitude: null }, 1 / 30, fallbackOut);
    near(Math.hypot(...fallbackOut), 1, 1e-9,
      '  A-fallback) __fallback__ 系統 Player 以 spec.limit 夾限（L=1）',
      Math.hypot(...fallbackOut));
  }
}

// ── 斷言 B：magnitude≠x 的系統，Player L 取 magnitude 不是 x（≥3 真實案例）──
{
  // 用 deterministic 案例（scalar / two-constants；two-constants 以 rng=0 取 min、
  // rng=1 取 max）。對每個案例：算 L_mag = mmcAt(magnitude,u,rng)，L_x = mmcAt(limit,u,rng)，
  // 再驗證 clampVelocityGO 用到的 L 等於 magnitude（超速粒子被夾到 L_mag，不是 L_x）。
  const u = 0; // 固定取 min，讓 two-constants 明確
  const divergent = systems.filter(({ cv }) => {
    const mag = cv.magnitude;
    if (!mag || mag.mode === '__fallback__') return false;
    const Lm = mmcAt(mag, u, rngConst(u));
    const Lx = mmcAt(cv.limit, u, rngConst(u));
    return Math.abs(Lm - Lx) > 1e-9;
  });
  isTrue(divergent.length >= 3,
    'B) magnitude≠x 的真實案例至少 3 個', '>=3', divergent.length);
  // 取前 6 個（分散不同廳）
  const picked = divergent.slice(0, 6);
  for (const { lobby, s, cv } of picked) {
    const Lm = mmcAt(cv.magnitude, u, rngConst(u));
    const Lx = mmcAt(cv.limit, u, rngConst(u));
    // F2（§2-E）：d<=0 已改為跳過鉗制，硬夾預期改用 dampen:1（f=1 精確），用超速 v 暴露 L，期望值不變。
    const spec = { limit: Lx, limitY: Lx, limitZ: Lx, separateAxis: false,
                   dampen: 1, magnitude: Lm };
    const v = [Lm * 5 + 10, 0, 0];   // 一定超速（也 > Lx）
    const out = [0, 0, 0];
    clampVelocityGO(v[0], v[1], v[2], spec, 1 / 30, out);
    near(Math.hypot(...out), Lm, 1e-6,
      `  B) ${lobby}/${s.name} Player L=magnitude(${fmt(Lm)}) 不是 x(${fmt(Lx)})`,
      Math.hypot(...out));
    // 反證：若用 x 當 L，結果會是 Lx（與實際不同）→ 證明取的是 magnitude
    isTrue(Math.abs(Lm - Lx) > 1e-6,
      `  B) ${lobby}/${s.name} magnitude 與 x 確實分歧（不是同值巧合）`,
      `差 > 1e-6`, `差=${fmt(Math.abs(Lm - Lx))}`);
  }
  console.log(`  B) 全庫 magnitude≠x 系統 ${divergent.length} 顆；實測 ${picked.length} 個真實案例均取 magnitude`);
}

// ── 斷言 C：curve 形態 magnitude，mmcAt 在 t=0/0.5/1 與資料 key 相符 ──────
{
  // 'curve' 模式：keys + mul，mmcAt 做線性插值 × mul。
  // 'two-curves' 模式：min/max 兩條曲線以 rng 插值 × mul；用 rng=0 → 取 min 曲線，rng=1 → max。
  const curves = systems.filter(({ cv }) => cv.magnitude && cv.magnitude.mode === 'curve');
  isTrue(curves.length >= 1,
    'C) 至少一個 curve 形態 magnitude 案例', '>=1', curves.length);

  // 獨立的曲線取值（線性插值），與 mmcAt 的 curveAt 實現一致；用來對照資料 key。
  const curveAt = (keys, t, s) => {
    const k = keys || [];
    if (!k.length) return s;
    if (t <= k[0].t) return k[0].v * s;
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i].t) {
        const a = k[i - 1], b = k[i];
        const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
        return (a.v + (b.v - a.v) * u) * s;
      }
    }
    return k[k.length - 1].v * s;
  };
  const cases = curves.slice(0, 3);
  for (const { lobby, s, cv } of cases) {
    const m = cv.magnitude;
    for (const t of [0, 0.5, 1]) {
      const expected = curveAt(m.keys, t, m.mul ?? 1);
      const actual = mmcAt(m, t, rngConst(0));
      near(actual, expected, 1e-6,
        `  C) ${lobby}/${s.name} curve @t=${t} 與資料 key 相符`, actual);
    }
  }
  // 另一個 'two-curves' 真實案例（ch0286）：rng=1 → max 曲線 × mul
  const twoCurves = systems.find(({ cv }) => cv.magnitude && cv.magnitude.mode === 'two-curves');
  if (twoCurves) {
    const m = twoCurves.cv.magnitude;
    const actual0 = mmcAt(m, 0, rngConst(1));   // u=1 → max 曲線 @t=0 = 1.0 * mul
    near(actual0, (m.max[0].v) * (m.mul ?? 1), 1e-6,
      `  C) ${twoCurves.lobby}/${twoCurves.s.name} two-curves @t=0,u=1 與 max key 相符`, actual0);
  }
  console.log(`  C) curve 形態 ${curves.length} 顆，實測 ${cases.length} 個 × t∈{0,0.5,1} 與資料 key 相符`);
}

console.log(`clamp magnitude: ${pass} assertions passed`);
