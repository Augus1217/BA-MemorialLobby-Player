// 發射率與 prewarm burst 排程的回歸測試（2026-10-31 第七輪的兩個真 bug）。
//
// 事故 1：`emissionRateOf` 對 scalar/constant 模式直接回 `d.emissionRate`，但 dump 的
//   這個欄位少數系統是 0，真值在 `emissionRateCurve.v`（WAKAMOFire 火焰：0 vs 10）
//   → airi／chise／serina／ch9999／mutsuki_newyear 的火整組不生。
// 事故 2：`prewarmRefill` 的 burst 段在貼圖還沒載入（spawnParticle 沒新增粒子）時
//   仍然把 `burstState.next` 推到 loop 末端（airi 櫻花 next=2.05）→ 載入後要再等
//   兩個模擬秒才發，實測整族空白。
//
// 兩個都在 app.js 內（非 export），照 particle_size_cap_test 的做法抽原始碼來跑。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const data = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));

function grab(name, endMark) {
  const start = src.indexOf(name);
  assert(start > 0, `找不到 ${name}`);
  const end = src.indexOf(endMark, start);
  assert(end > start, `找不到 ${name} 的結尾`);
  return src.slice(start, end);
}
const mmcAtSrc = grab('function mmcAt(', '\nfunction ');
const rateSrc = grab('function emissionRateOf(', '\nfunction ');
const emissionRateOf = new Function(`${mmcAtSrc}\n${rateSrc}\nreturn emissionRateOf;`)();

let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };

// 1. WAKAMOFire 的資料形狀：emissionRate=0、rc={mode:'scalar', v:10} → 10
{
  ok(emissionRateOf({ emissionRate: 0, emissionRateCurve: { mode: 'scalar', v: 10 } }, Math.random) === 10,
     'scalar 模式用 rc.v（事故 1）');
  ok(emissionRateOf({ emissionRate: 40, emissionRateCurve: { mode: 'scalar', v: 40 } }, Math.random) === 40,
     '兩者一致時不受影響');
  ok(emissionRateOf({ emissionRate: 7 }, Math.random) === 7, '沒有曲線時退回 emissionRate');
  ok(emissionRateOf({ emissionRate: 0, emissionRateCurve: { mode: 'constant', v: 3 } }, Math.random) === 3,
     'constant 模式同樣用 rc.v');
  const twoC = { mode: 'two-constants', min: 2, max: 4, mul: 1 };
  const v = emissionRateOf({ emissionRate: 99, emissionRateCurve: twoC }, () => 0.5);
  ok(v > 1.9 && v < 4.1, `two-constants 走取樣（得到 ${v}）`);
}

// 2. 全庫掃描：scalar/constant 且 rc.v>0 的系統，舊式（只看 emissionRate）會有幾顆 0
{
  let affected = 0, affectedSystems = 0;
  const names = [];
  for (const [lobby, v] of Object.entries(data)) {
    for (const s of v.systems || []) {
      const rc = s.emissionRateCurve;
      if (!rc || (rc.mode !== 'scalar' && rc.mode !== 'constant')) continue;
      if (typeof rc.v === 'number' && rc.v > 0 && !((s.emissionRate || 0) > 0)) {
        affected++;
        affectedSystems++;
        names.push(`${lobby}/${s.name}`);
      }
    }
  }
  // WO35（2026-11-11）判準更正：這 87 顆原本被當成「rc.v 優先有實益」的證據，
  // 但 UnityPy 逐廳讀原始 typetree 證實它們全是 EmissionModule.enabled=False 的
  // 停用發射器（連 WAKAMOFire 2 顆也是）⇒ rc.v=10 是殘留，不是真值。
  // 資料端已把 curve 一併歸零並帶出 emissionEnabled，故此矛盾**必須為 0**。
  ok(affected === 0, '全庫不應再有「emissionRate=0 但 rc.v>0」的矛盾（WO35 根因修）');
  let disabled = 0;
  for (const [lobby, v] of Object.entries(data)) {
    if (lobby === '_meta') continue;
    for (const s of v.systems || []) if (s.emissionEnabled === false) disabled++;
  }
  ok(disabled === 87, `停用發射器應 87 顆帶 emissionEnabled=false（got ${disabled}）`);
  console.log(`  [info] emissionRate=0／rc.v>0 矛盾: ${affectedSystems}；停用發射器: ${disabled}`);
}

// 3. prewarm 的 burst 排程只有在真的生出粒子後才推進（事故 2 的原始碼守衛）
{
  ok(/if \(sys\.parts\.length === partsBefore\) continue;/.test(src),
     'prewarm burst 段有「沒生粒子就不推進排程」的守衛');
  ok(/const partsBefore = sys\.parts\.length;/.test(src), 'burst 段有記 partsBefore');
}

// 4. 多貼圖家族的主貼圖可以缺席（WAKAMOFire 的 tex 是材質名，沒有 PNG）
{
  ok(/const multiTex = !!\(dsfx && dsfx\.family\.textures/.test(src),
     'spawnParticle 對多貼圖家族不再等主貼圖');
  ok(/const slots = \(family && family\.textures\) \|\| \[\];/.test(fs.readFileSync(
    path.join(root, 'renderer/dsfx.js'), 'utf8')), 'createDsfxQuad 允許多貼圖家族沒有主貼圖');
}

// 5. 「祖先 inactive＋無窗＋intro」不該被整批丟掉（沒有 activation 資料的 102 廳）
{
  // 2026-10-31 把判準抽成 particleGate（init 與普查共用同一份，避免「普查用自己
  // 重寫的規則」自我安慰）——所以這裡驗的是 gate 的內容 + init 確實呼叫它。
  ok(/if \(!actWin && !sys\.intro(?: && !toggleWin)?\) return \{ reason: 'inactive-no-window' \};/.test(src),
     'particleGate 對 ancInactive 的系統保留 intro 旗標者（無窗時 intro 期仍要發）');
  ok(/const gate = particleGate\(sys, pKey\);/.test(src),
     'init 迴圈呼叫 particleGate（判準只有一份）');
  const windows = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/activation_windows.json'), 'utf8'));
  let kept = 0;
  for (const [lobby, v] of Object.entries(data)) {
    const w = windows[lobby.toLowerCase()] || windows[lobby] || null;
    for (const sy of v.systems || []) {
      const act = w ? w[String(sy.path_id)] : null;
      if ((sy.goActive === false || sy.ancInactive === true) && !act && sy.intro) kept++;
    }
  }
  ok(kept > 0, `有 ${kept} 顆靠這條規則才畫得到（ch0092 particle1/2 這一類）`);
}

// 6. tick 的 burst 也不能在「貼圖未就緒、沒生粒子」時消耗掉這次發射
{
  const guards = (src.match(/sys\.parts\.length === before && before < cap/g) || []).length;
  ok(guards >= 2, `tick 的兩個 burst 分支都有「沒生粒子就不消耗」守衛（找到 ${guards} 處）`);
  ok(/if \(!spawned\) break;/.test(src), 'cycles>=1 分支不會吞掉發射');
  // ch0355 的 smoke：actWin 在 intro 9.17s 才開、cycles=1
  const sm = data.ch0355_home.systems.filter((x) => /Explosion_Smoke_Blur_0/.test(x.matShader || ''));
  ok(sm.length === 2 && sm.every((x) => (x.modules || {}).CustomDataModule),
     'ch0355 的 smoke3/smoke4 是 cycles=1＋CDM（正是會被吞掉的形狀）');
}

console.log(`emission rate / prewarm burst: ${pass} assertions passed`);
