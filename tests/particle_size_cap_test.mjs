// maxParticleSize／minParticleSize 夾限的量綱與行為回歸測試。
// 量綱定案 2.0（mech_audit M14，2026-11-21 CONFIRMED）：Unity 的 min/maxParticleSize
// 是「螢幕空間分數」（fraction of viewport height），不是世界單位——
//   · 2022.3 Scripting API 範例的 GUI 標籤就叫「Minimum/Maximum Screen Space Size」
//     （滑桿範圍 0..1）；
//   · Unity manual Renderer module：「The largest particle size (regardless of other
//     settings), expressed as a fraction of viewport size」；
//   · native：0xac28d4 fmul v5,v5,v16 → 0xac2a80 fmin(size, maxPS×K)，K＝逐幀視口
//     換算係數（libunity.so sha256 726855b90a704e3a…）；
//   · 歸謬：Unity 預設 maxPS=0.5＋startSize=1 世界單位——世界單位讀法＝每個預設
//     系統出生就被夾半（荒謬）；螢幕分數讀法（0.5＝半視口高）永不咬＝與常識一致。
// 舊解讀（2026-10-29「世界單位×sizeMul」）把 3,476/5,596 非 mesh 系統硬夾到 ~50px
// （其中 3,214 顆是 Unity 預設 0.5，akane dust_1 自然峰 139.86px vs capPx=50）。
// 引擎換算：layerPx × (layerScale×charScale×camScale) ＝ screenPx ⇒
//   cap_layerPx = maxPS × screenH / layerToScreenPx。
// 從 renderer/app.js 抽 particleSizeCap＋sizeCapViewportPx＋sysAxes（含快取路徑的
// 每幀視口刷新），用真實 lobby_particles.json 驗。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const start = app.indexOf('function particleSizeCap(');
const end = app.indexOf('function goProj(');
assert(start > 0 && end > start, '找不到 particleSizeCap..goProj 區段');

// 探針視窗模型（與 engine 同構）：1920×1080 視窗、charScale=vw/2800（app.js fitScene
// 公式、水平 fov 恆定）、cam.scale=1（無使用者縮放，app.js:1357）、particleLayer 骨隨
// idle＝恆等（app.js:14160）。
const PSLOCAL = 400;
const charScale = 1920 / 2800;
const cam = { scale: 1 };
const particleLayerStub = { scale: { x: 1 } };
const appStub = { screen: { height: 1080 } };
const { particleSizeCap, sysAxes } = new Function(
  'PSLOCAL', 'charScale', 'cam', 'particleLayer', 'app',
  `${app.slice(start, end)}; return { particleSizeCap, sysAxes };`,
)(PSLOCAL, charScale, cam, particleLayerStub, appStub);
const VP = appStub.screen.height / charScale;   // 1575：視口高（layer px／視口分數 1 單位）

const data = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const findSys = (lobby, name, pred) => data[lobby].systems.filter((s) => s.name === name && (!pred || pred(s)));
const maxOf = (v) => {
  if (typeof v === 'number') return v;
  if (!v) return null;
  if (Array.isArray(v.keys)) {
    const vals = v.keys.map((k) => (typeof k === 'number' ? k : k.v)).filter((x) => typeof x === 'number');
    return vals.length ? Math.max(...vals) : null;
  }
  for (const k of ['max', 'maxScalar', 'scalar']) if (typeof v[k] === 'number') return v[k];
  return null;
};
// 自然峰（上限模型）：startSize 峰 × sizeOL 峰 × sizeMul。two-constants 只取 max 側
// ＝較寬鬆的上界（max<min 的少數系統實際峰是 min 側，普查計數僅用於數量級斷言）。
const peakOf = (s, sizeMul) => (maxOf(s.startSize) ?? 0) * (maxOf(s.sizeOverLifetime) ?? 1) * sizeMul;

let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };

// 1. 真實系統 akane dust_1（Unity 預設 maxPS=0.5、startSize 1.0–1.5、sizeOL 峰 0.932432、
//    mode0 fullNet 100）：門檻＝半視口高 787.5 layer-px → 自然峰 139.86px 不咬。
//    舊碼 capPx=0.5×sizeMul=50px 會咬 → 本測試在舊碼上 FAIL（M14 缺陷重現）。
{
  const [s] = findSys('akane_home', 'dust_1');
  assert(s, 'akane dust_1 應存在');
  const sysRec = { def: s };
  const ax = sysAxes(sysRec);
  ok(ax.capPx === 0.5 * VP, `dust_1 capPx=${ax.capPx} 應為 0.5×VP=${0.5 * VP}（視口分數；非 0.5×sizeMul=50）`);
  ok(ax.floorPx === null, 'dust_1 minParticleSize=0 → 不設下限');
  const natural = peakOf(s, ax.sizeMul);
  ok(Math.abs(natural - 139.8648) < 1e-2, `dust_1 自然峰=${natural.toFixed(4)} 應為 139.86（1.5×0.932432×100）`);
  ok(natural < ax.capPx, `maxPS=0.5（半視口 ${ax.capPx}px）對 dust_1 自然峰 ${natural.toFixed(1)}px 不咬——舊碼 50px 硬夾即 M14`);
}

// 2. 每幀刷新：_ax 已快取後視窗變高（1080→1440）→ 再呼 sysAxes，capPx 要跟著視口變。
//    舊碼快取路徑直接 return _ax（capPx 恆 50）→ 本測試在舊碼上 FAIL。
{
  const [s] = findSys('akane_home', 'dust_1');
  const sysRec = { def: s };
  sysAxes(sysRec);                       // 建快取
  appStub.screen.height = 1440;
  const cap2 = sysAxes(sysRec).capPx;    // 快取路徑也要刷新
  ok(Math.abs(cap2 - 0.5 * 1440 / charScale) < 1e-6,
    `resize 後 capPx=${cap2} 應刷新為 ${0.5 * 1440 / charScale}（視口分數隨視窗變）`);
  appStub.screen.height = 1080;
}

// 3. mesh renderer 不吃這個欄位（官方論壇與 API 語意；renderMode=4 → 不夾）
{
  const meshSys = { renderMode: 4, renderer: { minParticleSize: 0, maxParticleSize: 0.5 }, scalingMode: 0, fullNet: 100 };
  const [floor, cap] = particleSizeCap(meshSys, VP);
  ok(floor === null && cap === null, 'renderMode=4 → 不夾');
}

// 4. 「不夾」哨兵：cap=100（視口分數×100=157,500px）對 8 世界單位×100=800px 粒子無效；
//    舊語意下 cap=100×sizeMul=10000 同樣不咬——哨兵等價，但語意換成視口分數。
{
  const sysRec = { def: { renderMode: 0, renderer: { minParticleSize: 0, maxParticleSize: 100 }, scalingMode: 0, fullNet: 100 } };
  const ax = sysAxes(sysRec);
  ok(ax.capPx === 100 * VP && 8 * 100 < ax.capPx, `cap=100 → ${100 * VP}px，8 單位粒子（800px）不受夾`);
}

// 5. 真巨粒子仍要被夾（Unity 的 fillrate 保護語意保留，不可把夾限整個拿掉）：
//    ch0334 第 4 個 F_boke_2（startSize 100–200 世界單位）自然峰 20000px > 半視口。
{
  const [s] = findSys('ch0334_home', 'F_boke_2', (x) => x.startSize?.max === 200);
  assert(s, 'ch0334 F_boke_2（startSize max=200）應存在');
  const sysRec = { def: s };
  const ax = sysAxes(sysRec);
  const natural = peakOf(s, ax.sizeMul);
  ok(natural > ax.capPx, `boke 自然峰 ${natural}px > 半視口 ${ax.capPx}px → 仍被夾（巨粒子 fillrate 保護）`);
  ok(ax.capPx === 0.5 * VP, `boke capPx=${ax.capPx} 應為 0.5×VP=${0.5 * VP}`);
}

// 6. 全庫普查（探針視窗模型 1920×1080）：新語意咬合應集中在真巨粒子（boke/meteor/
//    ayane_multi，startSize 100–200）≈371 顆；舊語意咬合（世界單位讀法）中被釋放的
//    系統（3,037−371）>2,500——舊 50px 硬夾回歸。
{
  let total = 0, nonmesh = 0, biteNew = 0, biteNewDef50 = 0, freed = 0;
  for (const hall of Object.values(data)) {
    for (const s of hall.systems || []) {
      if (maxOf(s.startSize) == null || !s.renderer) continue;
      total++;
      if (s.renderMode === 4) continue;
      nonmesh++;
      const ax = sysAxes({ def: s });
      const peak = peakOf(s, ax.sizeMul);
      const mps = s.renderer.maxParticleSize ?? 0.5;
      const oldBite = peak > mps * ax.sizeMul;              // 舊語意（世界單位×sizeMul）
      const newBite = ax.capPx != null && peak > ax.capPx;  // 新語意（視口分數）
      if (oldBite && !newBite) freed++;
      if (newBite) { biteNew++; if (mps === 0.5) biteNewDef50++; }
    }
  }
  console.log(`  全庫 ${total}（非 mesh ${nonmesh}）：新語意咬合 ${biteNew}（maxPS=0.5：${biteNewDef50}）；舊語意咬合中被釋放 ${freed}`);
  ok(biteNew > 250 && biteNew < 500, `新語意咬合 ${biteNew} 應 ≈371（上限模型、視窗 1920×1080；max<min 系統以 max 側計）`);
  ok(freed > 2500, `被釋放系統 ${freed} 應 >2,500（舊 50px 硬夾的 3,037 顆回歸）`);
}

// 7. particleSizeCap 直接呼：退化視口（非有限 vpPx）→ 不夾防爆（防 Infinity 進 floor）。
{
  const d = { renderMode: 0, renderer: { minParticleSize: 0.1, maxParticleSize: 0.5 } };
  const [f, c] = particleSizeCap(d, Infinity);
  ok(f === null && c === null, 'vpPx=Infinity（視窗退化）→ [null,null] 不夾');
  const [f2, c2] = particleSizeCap(d, VP);
  ok(f2 === 0.1 * VP && c2 === 0.5 * VP, `minPS/maxPS>0 時分數×VP：floor=${f2} cap=${c2}`);
}

console.log(`particle size cap test: ${pass} assertions PASS`);
