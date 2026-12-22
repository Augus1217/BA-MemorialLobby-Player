// 粒子欄位「全覆蓋」帳本探針（2026-12-21）。
//
// 目的：lobby_particles.json 的每一個系統欄位，都必須二選一有交代——
//   ① 引擎有讀（renderer/*.js 出現該欄位名 token），或
//   ② 在 INERT_LEDGER 裡有明確的資料面理由與筆數（不是「大概沒用」）。
// 沒交代的欄位＝下一個「只學一半」的洞（N1 審計的 MISSING_CONSUME 就是這樣被抓的）。
//
// 本輪收尾的 6 個未消費欄位（2026-12-21）：
//   cullingMode / useUnscaledTime / emitterVelocityMode / startSizeZ / sizeOverLifetimeZ / uvFps
// 以及 6 個別名／死欄位（velOrbital / velRadial / customEmitterVelocity / chainTrunc / shapeTexture / rendererPathId）。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const halls = DATA.halls || DATA;
const all = [];
for (const v of Object.values(halls)) {
  const syss = Array.isArray(v) ? v : v.systems;
  if (Array.isArray(syss)) all.push(...syss);
}
const rendererSrc = fs.readdirSync(path.join(root, 'renderer')).filter(f => f.endsWith('.js'))
  .map(f => fs.readFileSync(path.join(root, 'renderer', f), 'utf8')).join('\n');

let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };
const cnt = (pred) => all.reduce((n, s) => n + (pred(s) ? 1 : 0), 0);

// ---- 0. 分母 ----
ok(all.length === 5849, `系統總數應為 5849，實際 ${all.length}`);
ok(Object.keys(halls).length === 286, `廳數應為 286，實際 ${Object.keys(halls).length}`);

// ---- 1. 欄位帳本：consumed（token 在 renderer）或 INERT_LEDGER ----
// 每條 ledger：reason（為什麼引擎不讀也不影響畫面）＋ note（資料面證據）。
const INERT_LEDGER = {
  cullingMode: '引擎沒有視錐剔除：所有系統每幀都模擬（＝Unity AlwaysSimulate=3）。lobby 粒子層恆可見，mode 1（PauseAndCatchup）在可見期間也是連續模擬 → 等價。',
  useUnscaledTime: '引擎粒子積分吃 ticker 的 performance.now() dt，不乘 spine.timeScale／任何 timeScale（＝永遠 unscaled）。useUnscaledTime=false 的系統在 Unity 也只受 Time.timeScale 影響，而本 App 從不縮放粒子時鐘。',
  emitterVelocityMode: '只餵 InheritVelocityModule；全庫 modules.InheritVelocityModule 啟用 0 顆（customEmitterVelocity 也全是 [0,0,0]）。',
  startSizeZ: '2D 正交投影：粒子螢幕尺寸＝startSize(X)×sizeOverLifetime（size3D 的 Y 走 startSizeY）；Z 沒有螢幕延伸量。',
  sizeOverLifetimeZ: '同 startSizeZ：Z 軸尺寸在 2D 投影不進畫面（mesh renderMode=4 也以 bx/by 平面縮放繪製）。',
  uvFps: 'dump 無 timeMode 欄位；1,786 顆 uvFps 全等於 30.0（Unity 預設值），變動欄是 uvAnim.cycles（1.0/1.4/1.5/3.0）→ 引擎走 Lifetime 語意（cycles），uvFps 只在 FPS timeMode 生效。',
  velOrbital: '布林旗標別名（true 3,480／false 2,369）；實際 orbital 強度由 velocityOL.orbital 消費（3,574 顆非零）。',
  velRadial: '布林旗標別名（true 1,191／false 4,658）；實際 radial 強度由 velocityOL.radial 消費（3,574 顆非零）。',
  customEmitterVelocity: 'emitterVelocityMode=2 才用的自訂速度；全庫 [0,0,0] 且無 InheritVelocityModule。',
  chainTrunc: 'dump 標記（全庫 false）。',
  shapeTexture: 'dump 標記（全庫 false；形狀貼圖取樣本庫 0 顆）。',
  rendererPathId: 'ParticleSystemRenderer 的 PathID（除錯／溯源用），不是模擬輸入。',
};
const fieldCount = {};
for (const s of all) for (const k of Object.keys(s)) fieldCount[k] = (fieldCount[k] || 0) + 1;
function classify(fields, src) {
  const unknown = [];
  for (const k of Object.keys(fields)) {
    if (Object.prototype.hasOwnProperty.call(INERT_LEDGER, k)) continue;
    if (new RegExp(`(?<![A-Za-z0-9_])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_])`).test(src)) continue;
    unknown.push(k);
  }
  return unknown;
}
{
  const unknown = classify(fieldCount, rendererSrc);
  ok(unknown.length === 0, `有欄位既沒被 renderer 讀、也不在 INERT_LEDGER：${unknown.join(',')}`);
  ok(Object.keys(fieldCount).length === 95, `欄位數應為 95，實際 ${Object.keys(fieldCount).length}`);
  ok(Object.keys(INERT_LEDGER).length === 12, `INERT_LEDGER 應 12 條，實際 ${Object.keys(INERT_LEDGER).length}`);
}

// ---- 2. 資料面筆數（INERT 的證據；數字變了要重新裁決，不是放寬） ----
{
  // emitterVelocityMode：124 顆 mode 1；InheritVelocityModule 0 顆
  ok(cnt(s => s.emitterVelocityMode === 1) === 124, 'emitterVelocityMode=1 應 124');
  ok(cnt(s => s.emitterVelocityMode === 2) === 0, 'emitterVelocityMode=2 應 0');
  ok(cnt(s => s.modules && s.modules.InheritVelocityModule === true) === 0, 'InheritVelocityModule 啟用應 0');
  ok(cnt(s => Array.isArray(s.customEmitterVelocity) && s.customEmitterVelocity.every(v => v === 0)) === 5849, 'customEmitterVelocity 全 0');
  // cullingMode：0:5755 / 1:3 / 3:91
  ok(cnt(s => s.cullingMode === 0) === 5755, 'cullingMode=0 應 5755');
  ok(cnt(s => s.cullingMode === 1) === 3, 'cullingMode=1 應 3');
  ok(cnt(s => s.cullingMode === 3) === 91, 'cullingMode=3 應 91');
  // useUnscaledTime：2 顆 true
  ok(cnt(s => s.useUnscaledTime === true) === 2, 'useUnscaledTime=true 應 2');
  // startSizeZ：非預設 92（其中 size3D 17）；size3D 174
  const szNonDef = (s) => { const z = s.startSizeZ || {}; const isDef = (z.mode === 'two-constants' && z.min === 1 && z.max === 1) || (z.mode === 'scalar' && z.v === 1); return !isDef; };
  ok(cnt(s => s.size3D === true) === 174, 'size3D 應 174');
  ok(cnt(szNonDef) === 92, 'startSizeZ 非預設應 92');
  ok(cnt(s => s.size3D === true && szNonDef(s)) === 17, 'startSizeZ 非預設 & size3D 應 17');
  // sizeOverLifetimeZ：非 null 81（其中 size3D 56）
  ok(cnt(s => s.sizeOverLifetimeZ != null) === 81, 'sizeOverLifetimeZ 非 null 應 81');
  ok(cnt(s => s.sizeOverLifetimeZ != null && s.size3D === true) === 56, 'sizeOverLifetimeZ & size3D 應 56');
  // uvFps：1,786 顆全 30.0；uvAnim 1,786（cycles 有變動值）
  ok(cnt(s => s.uvFps === 30) === 1786, 'uvFps=30 應 1786');
  ok(cnt(s => s.uvFps != null && s.uvFps !== 30) === 0, 'uvFps 不得有非 30 值（有就要重新裁決）');
  ok(cnt(s => s.uvAnim != null) === 1786, 'uvAnim 應 1786');
  const cyc = new Set(all.filter(s => s.uvAnim).map(s => s.uvAnim.cycles));
  ok(cyc.has(1.4) && cyc.has(1.5) && cyc.has(3), `uvAnim.cycles 應含變動值（1.4/1.5/3），實際 ${[...cyc].join(',')}`);
  // trail：17 顆全預設
  const tr = all.filter(s => s.trail);
  ok(tr.length === 17, 'trail 系統應 17');
  ok(tr.every(s => s.trail.ratio === 1 && s.trail.dieWithParticles === true && s.trail.textureMode === 0 && s.trail.ribbonCount === 1), 'trail ratio/dieWithParticles/textureMode/ribbonCount 全預設');
  // 別名旗標：velOrbital/velRadial 是布林旗標；真值在 velocityOL.orbital/radial（3,574 非零）
  ok(cnt(s => s.velOrbital === true) === 3480, 'velOrbital=true 應 3480');
  ok(cnt(s => s.velRadial === true) === 1191, 'velRadial=true 應 1191');
  ok(cnt(s => s.velocityOL && s.velocityOL.orbital && JSON.stringify(s.velocityOL.orbital) !== '0') === 3574, 'velocityOL.orbital 非零應 3574');
  ok(cnt(s => s.velocityOL && s.velocityOL.radial && JSON.stringify(s.velocityOL.radial) !== '0') === 3574, 'velocityOL.radial 非零應 3574');
  // dump 標記全 false
  ok(cnt(s => s.chainTrunc === false) === 5849, 'chainTrunc 全 false');
  ok(cnt(s => s.shapeTexture === false) === 5849, 'shapeTexture 全 false');
  ok(cnt(s => typeof s.rendererPathId === 'string' && s.rendererPathId.length > 0) === 5849, 'rendererPathId 全有值');
}

// ---- 3. 突變測試（帳本要能殺掉「新欄位沒交代」） ----
{
  const fake = { ...fieldCount, brandNewParticleField: 1 };
  ok(classify(fake, rendererSrc).includes('brandNewParticleField'), '突變：新欄位沒在 ledger → 要被 classify 抓到');
  const srcNoStartSize = rendererSrc.replace(/\bstartSize\b/g, 'startSize_RENAMED');
  ok(classify(fieldCount, srcNoStartSize).includes('startSize'), '突變：引擎不再讀 startSize → 要被抓到');
  const ledgerNoCull = { ...INERT_LEDGER };
  delete ledgerNoCull.cullingMode;
  const unknown2 = Object.keys(fieldCount).filter(k => !Object.prototype.hasOwnProperty.call(ledgerNoCull, k) &&
    !new RegExp(`(?<![A-Za-z0-9_])${k}(?![A-Za-z0-9_])`).test(rendererSrc));
  ok(unknown2.includes('cullingMode'), '突變：ledger 少了 cullingMode → 要被抓到');
}

console.log(`particle_fields_full_coverage_test: ${pass} pass / 0 fail`);
