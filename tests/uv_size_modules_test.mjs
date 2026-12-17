// UVModule.frameOverTime 與 SizeModule.separateAxes 的行為回歸測試。
// 直接從 renderer/app.js 抽 uvFrameIndex()／sizeOverLifetimeAt()／mmcAt()。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const start = app.indexOf('function mmcAt(');
const end = app.indexOf('// 決定性隨數');
assert(start > 0 && end > start, '找不到 mmcAt');

const { mmcAt, uvFrameIndex, meshInitialUV, sizeOverLifetimeAt } = new Function(
  `${app.slice(start, end)}; return { mmcAt, uvFrameIndex, meshInitialUV, sizeOverLifetimeAt };`)();

const data = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const systems = Object.values(data).flatMap((h) => h.systems || []);
let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };
const P = (uvR = 0) => ({ uvR, gradU: 0.5 });

// 1. scalar 0.25 × 2×2：固定第 1 幀（floor(0.25×4)），不隨時間輪播
{
  const d = { uvTiles: [2, 2], uvAnim: { type: 0, cycles: 1 }, uvFrame: { mode: 'scalar', v: 0.25 } };
  for (const t of [0, 0.3, 0.6, 0.99]) ok(uvFrameIndex(d, t, P()) === 1, `scalar 0.25 t=${t} 應固定第 1 幀`);
}

// 2. two-constants 0–0.5：每顆出生抽一個固定值（uvR 決定），整條命不變
{
  const d = { uvTiles: [2, 2], uvAnim: { type: 0, cycles: 1 }, uvFrame: { mode: 'two-constants', min: 0, max: 0.5 } };
  const a = uvFrameIndex(d, 0.1, P(0.0));   // v=0 → 0
  const b = uvFrameIndex(d, 0.9, P(0.99));  // v≈0.495 → floor(1.98)=1
  ok(a === 0, `uvR=0 應第 0 幀（got ${a}）`);
  ok(b === 1, `uvR=0.99 應第 1 幀（got ${b}）`);
  ok(uvFrameIndex(d, 0.99, P(0.99)) === b, '同一顆粒子全程固定（不得每幀重抽）');
}

// 3. 線性 curve × 4 幀：0→3 依生命進度
{
  const d = { uvTiles: [2, 2], uvAnim: { type: 0, cycles: 1 }, uvFrame: { mode: 'curve', keys: [{ t: 0, v: 0 }, { t: 1, v: 1 }], mul: 1 } };
  ok(uvFrameIndex(d, 0.0, P()) === 0, 't=0 → 0');
  ok(uvFrameIndex(d, 0.3, P()) === 1, 't=0.3 → 1');
  ok(uvFrameIndex(d, 0.6, P()) === 2, 't=0.6 → 2');
  ok(uvFrameIndex(d, 0.99, P()) === 3, 't=0.99 → 3');
}

// 4. cycles=2：每個生命跑兩圈（相位 mod 1）
{
  const d = { uvTiles: [2, 2], uvAnim: { type: 0, cycles: 2 }, uvFrame: { mode: 'curve', keys: [{ t: 0, v: 0 }, { t: 1, v: 1 }], mul: 1 } };
  ok(uvFrameIndex(d, 0.3, P()) === 2, 't=0.3, cycles=2 → 相位 0.6 → 第 2 幀');
  ok(uvFrameIndex(d, 0.6, P()) === 0, 't=0.6, cycles=2 → 相位 0.2 → 第 0 幀');
}

// 5. SingleRow（8×8，type=1）：只跑第 0 列 8 幀，不是 64 幀
{
  const d = { uvTiles: [8, 8], uvAnim: { type: 1, cycles: 1 }, uvFrame: { mode: 'scalar', v: 0.5 } };
  ok(uvFrameIndex(d, 0.5, P()) === 4, 'SingleRow 0.5×8 → 第 4 幀');
  ok(uvFrameIndex(d, 0.99, P()) <= 7, 'SingleRow 不得超出第 0 列');
}

// 5b. rowMode 語意（Unity：0=Custom、1=Random）：只有 Random 抽列；Custom 用第 0 列。
// 夜班 6 的 RT-1 把 0/1 寫反，這裡把正確枚舉釘住（全庫 SingleRow 皆 rowMode=0）。
{
  const rand = { uvTiles: [8, 8], uvAnim: { type: 1, cycles: 1 }, uvRowMode: 1,
                 uvFrame: { mode: 'scalar', v: 0.5 } };
  ok(uvFrameIndex(rand, 0.5, { uvRow: 0.5 }) === 36, 'rowMode=1 + uvRow 0.5 → 第 4 列第 4 幀（4+4×8）');
  ok(uvFrameIndex(rand, 0.5, { uvRow: 0.0 }) === 4, 'rowMode=1 + uvRow 0 → 第 0 列');
  const custom = { ...rand, uvRowMode: 0 };
  ok(uvFrameIndex(custom, 0.5, { uvRow: 0.5 }) === 4, 'rowMode=0（Custom）不得抽列，維持第 0 列');
}

// 6. 邊界：uvN=1、無 uvFrame（舊資料）都要有定義
{
  ok(uvFrameIndex({ uvTiles: [1, 1] }, 0.5, P()) === 0, 'uvN=1 → 0');
  const leg = { uvTiles: [2, 2], uvAnim: { type: 0, cycles: 1 } };
  ok(uvFrameIndex(leg, 0.75, P()) === 3, '無 uvFrame 走舊線性（回退）');
}

// 7. 全庫：1,618 顆 uvFrame 的 index 必須是 [0,N−1] 整數；非 curve 態全程固定
{
  let n = 0, nonCurve = 0, bad = [];
  for (const s of systems) {
    if (!s.uvFrame) continue;
    n++;
    const nc = s.uvFrame.mode === 'scalar' || s.uvFrame.mode === 'two-constants';
    if (nc) nonCurve++;
    const p = P(0.37);
    const seq = [0, 0.25, 0.5, 0.75, 0.99].map((t) => uvFrameIndex(s, t, p));
    const uvN = (s.uvTiles?.[0] || 1) * (s.uvTiles?.[1] || 1);
    const lim = s.uvAnim?.type === 1 ? (s.uvTiles?.[0] || 1) : uvN;
    for (const fi of seq) {
      if (!Number.isInteger(fi) || fi < 0 || fi > lim - 1) bad.push(`${s.name}:${fi}`);
    }
    if (nc && new Set(seq).size !== 1) bad.push(`${s.name}:非固定`);
  }
  // 2026-11-19：分母 +4＝ch0144_home 的 4 顆 BLK Dust（ControlPlayableAsset 外部
  // prefab，patch_control_prefab_particles.py 補入；uvFrame 皆為 scalar/two-constants，
  // 故 nonCurve 同步 +4）。這是資料真的長大，不是放寬斷言：顆數仍是硬等於。
  // 2026-11-20：分母 1622→1786＝+164 uvFrame＝C04 九廳新抽粒子中帶 uvFrame 的 164 顆
  // （新下載 prefab bundle → dump_lobby_particles.py）。這 164 顆 uvFrame 全為 curve 態，
  // 故 nonCurve 仍 195。顆數仍硬等於，不是放寬。
  ok(n === 1786, `uvFrame 顆數 ${n} 應為 1786`);
  ok(nonCurve === 195, `非 curve 態 ${nonCurve} 應為 195`);
  ok(bad.length === 0, `越界／非固定：${bad.slice(0, 5).join(', ')}`);
  console.log(`  uvFrame ${n}（非 curve ${nonCurve}）全數落在合法幀`);
}

// 7b. Mesh 初始幀：常數 uvFrame 在出生時就要選對（mesh 不逐幀換圖）
{
  const sys = { rng: () => 0.99 };
  const scalar = { uvTiles: [2, 2], uvFrame: { mode: 'scalar', v: 0.25 } };
  const a = meshInitialUV(scalar, sys);
  ok(a.fi === 1 && a.uvR === null, `mesh scalar 0.25 → 第 1 幀（got ${a.fi}）`);

  const two = { uvTiles: [2, 2], uvFrame: { mode: 'two-constants', min: 0, max: 0.5 } };
  const b = meshInitialUV(two, sys);
  ok(b.uvR === 0.99, 'mesh two-constants 要回傳抽到的 uvR 給粒子沿用');
  ok(b.fi === 1, `mesh two-constants 0.99×0.5×4 → 第 1 幀（got ${b.fi}）`);
  ok(b.fi === uvFrameIndex(two, 0.9, { uvR: b.uvR }), '貼圖幀要等於粒子全程的固定幀');

  ok(meshInitialUV({ uvTiles: [2, 2] }, sys).fi === 0, '無 uvFrame → 第 0 幀');
  ok(meshInitialUV({ uvTiles: [1, 1], uvFrame: scalar.uvFrame }, sys).fi === 0, 'uvN=1 → 第 0 幀');
}

// 7c. 全庫 71 顆 mesh UV 系統：初始幀必須在合法範圍且全程固定
{
  let n = 0, bad = 0;
  for (const s of systems) {
    if (s.renderMode !== 4) continue;
    const uvN = (s.uvTiles?.[0] || 1) * (s.uvTiles?.[1] || 1);
    if (uvN <= 1) continue;
    n++;
    const r = meshInitialUV(s, { rng: () => 0.37 });
    const lim = s.uvAnim?.type === 1 ? (s.uvTiles?.[0] || 1) : uvN;
    if (!Number.isInteger(r.fi) || r.fi < 0 || r.fi >= lim) bad++;
    if (r.fi !== uvFrameIndex(s, 0.95, { uvR: r.uvR ?? 0 })) bad++;
  }
  ok(n === 71, `mesh UV 系統 ${n} 應為 71`);
  ok(bad === 0, `mesh 初始幀越界／不固定：${bad}`);
  console.log(`  mesh 固定幀 ${n} 顆全數合法`);
}

// 8. SizeModule：81 顆有 y 曲線；x 用 x、y 用 y（不得共用）
{
  let n = 0, differs = 0, bad = 0;
  for (const s of systems) {
    if (!s.sizeOverLifetimeY) continue;
    n++;
    const p = P();
    const [x0, y0] = sizeOverLifetimeAt(s, 0.5, p);
    const refX = mmcAt(s.sizeOverLifetime, 0.5, () => p.gradU);
    const refY = mmcAt(s.sizeOverLifetimeY, 0.5, () => p.gradU);
    if (Math.abs(x0 - refX) > 1e-9 || Math.abs(y0 - refY) > 1e-9) bad++;
    if (Math.abs(x0 - y0) > 1e-6) differs++;
  }
  ok(n === 81, `sizeOverLifetimeY 顆數 ${n} 應為 81`);
  ok(bad === 0, `x/y 取樣與 mmcAt 不一致：${bad} 顆`);
  ok(differs > 60, `x/y 在 t=0.5 有差異的系統 ${differs} 應為多數`);
  console.log(`  SizeModule 逐軸 ${n} 顆（t=0.5 有差異 ${differs}）`);
}

// 9. 無 y 曲線時 y 必須等於 x（不得誤觸）
{
  const d = { sizeOverLifetime: { mode: 'curve', keys: [{ t: 0, v: 0.5 }, { t: 1, v: 1.5 }], mul: 1 } };
  const [x0, y0] = sizeOverLifetimeAt(d, 0.4, P());
  ok(x0 === y0, 'separateAxes=false → y 跟隨 x');
}

console.log(`uv/size modules test: ${pass} assertions PASS`);
