// 夜班 6（N4/N6/N7/EB-1）回歸測試：PSR pivot／flip、mesh UV wrap、trail 色方向、
// subEmitter 材質→貼圖 fallback。函式直接從 renderer/app.js 抽出，資料用真 dump。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const sliceFn = (name) => {
  const s = app.indexOf(`function ${name}(`);
  assert(s > 0, `找不到 ${name}`);
  const e = app.indexOf('\nfunction ', s + 1);
  assert(e > s, `找不到 ${name} 的結尾`);
  return app.slice(s, e);
};
const { particlePivotOffset, particleFlipSigns, trailPaletteAt, gradAlphaAt } = new Function(
  `${sliceFn('gradAlphaAt')}\n${sliceFn('gradRgbAt')}\n${sliceFn('trailPaletteAt')}\n` +
  `${sliceFn('particlePivotOffset')}\n${sliceFn('particleFlipSigns')}\n` +
  `return { particlePivotOffset, particleFlipSigns, trailPaletteAt, gradAlphaAt };`)();

const data = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const systems = Object.entries(data).flatMap(([lob, h]) => (h.systems || []).map((s) => ({ lob, s })));
let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };

// 1. pivot：offset = pivot⊙size（y 反號＝Unity y-up → 螢幕 y-down；z 不投影）
{
  const d = { renderer: { pivot: [0, 0.06, 1] } };
  const o = particlePivotOffset(d, 100, 50, 0);
  ok(Math.abs(o[0]) < 1e-9 && Math.abs(o[1] + 3) < 1e-9, `pivot y=0.06 → (0,−3)，got ${o}`);

  const top = particlePivotOffset({ renderer: { pivot: [0, -0.5, 0] } }, 100, 50, 0);
  ok(Math.abs(top[1] - 25) < 1e-9, `pivot y=−0.5（頂邊錨點）→ +0.5H，got ${top}`);

  const rot = particlePivotOffset({ renderer: { pivot: [0.5, 0, 0] } }, 100, 40, Math.PI / 2);
  ok(Math.abs(rot[0]) < 1e-9 && Math.abs(rot[1] - 50) < 1e-9, `pivot 隨粒子旋轉 90°，got ${rot}`);

  ok(particlePivotOffset({ renderer: { pivot: [0, 0, 1] } }, 100, 50, 0) === null, 'z-only pivot 不投影 → null');
  ok(particlePivotOffset({ renderer: {} }, 100, 50, 0) === null, '無 pivot → null');
}

// 2. flip：逐軸機率鏡射（出生抽一次）；0=不抽、1=全鏡射
{
  const seq = (vals) => { let i = 0; return () => vals[i++]; };
  const a = particleFlipSigns({ renderer: { flip: [0.5, 0, 0] } }, seq([0.1]));
  ok(a && a[0] === -1 && a[1] === 1, `flipU 0.5 + rng 0.1 → −1，got ${a}`);
  const b = particleFlipSigns({ renderer: { flip: [0.5, 0, 0] } }, seq([0.9]));
  ok(b === null, 'flipU 0.5 + rng 0.9 → 不鏡射（null）');
  const c = particleFlipSigns({ renderer: { flip: [0, 1, 0] } }, seq([0.999]));
  ok(c && c[0] === 1 && c[1] === -1, `flipV 1.0 → 全鏡射，got ${c}`);
  ok(particleFlipSigns({ renderer: {} }, () => 0) === null, '無 flip → null（不耗隨數）');
}

// 3. 全庫計數：98 顆 pivot 非零、58 顆 flip 非零（與夜班 6 raw 統計一致）
{
  let np = 0, nf = 0;
  for (const { s } of systems) {
    const r = s.renderer || {};
    if (r.pivot && (r.pivot[0] || r.pivot[1] || r.pivot[2])) np++;
    if (r.flip && (r.flip[0] || r.flip[1] || r.flip[2])) nf++;
  }
  // 2026-11-19：pivot 分母 98→102＝ch0144_home 的 4 顆 BLK Dust 都有非零 pivot
  // （ControlPlayableAsset 外部 prefab，patch_control_prefab_particles.py 補入）。
  // flip 不變（4 顆的 flip 皆為 0）。這是資料真的長大，不是放寬斷言。
  ok(np === 102, `pivot 非零 ${np} 應為 102`);
  ok(nf === 58, `flip 非零 ${nf} 應為 58`);
  console.log(`  PSR：pivot 非零 ${np}、flip 非零 ${nf}`);
}

// 4. trail colorOverTrail 方向（EB-1）：梯度 t=0 在粒子端、t=1 在尾尖
{
  const oil = data.ch0172_home.systems.find((s) => s.name === 'Oil_01');
  assert(oil && oil.trail, '找不到 ch0172 Oil_01 trail');
  const td = oil.trail;
  const gT = td.colorOverTrail && (td.colorOverTrail.max || td.colorOverTrail.min);
  const gL = td.colorOverLifetime && (td.colorOverLifetime.max || td.colorOverLifetime.min);
  assert(gT, 'Oil_01 應有 colorOverTrail');
  ok(gradAlphaAt(gT, 0) === 1 && gradAlphaAt(gT, 1) === 0,
    `Oil_01 梯度應是粒子端 1 → 尾尖 0（got ${gradAlphaAt(gT, 0)}→${gradAlphaAt(gT, 1)}）`);
  const p = { rgb: [1, 1, 1], baseAlpha: 1 };
  const head = trailPaletteAt(td, 1, p);   // u=1＝粒子端
  const tail = trailPaletteAt(td, 0, p);   // u=0＝尾尖
  // u=1（粒子端）→ colorOverTrail 的 t=0；colorOverLifetime 取 1−u=0（出生）。
  const expectHead = gradAlphaAt(gT, 0) * (gL ? gradAlphaAt(gL, 0) : 1);
  ok(Math.abs(head.a - expectHead) < 1e-9, `粒子端 alpha ${head.a} 應為 ${expectHead}`);
  ok(head.a > tail.a, `粒子端應比尾尖亮（head ${head.a.toFixed(3)} > tail ${tail.a.toFixed(3)}）`);
}

// 5. subEmitter 材質→貼圖 fallback（N7）：35/35 目標都能解析出 texName
{
  const matMap = new Function(`return ${app.match(/const PARTICLE_TEX_BY_MAT = (\{[\s\S]*?\n\});/)[1]};`)();
  let links = 0, viaDump = 0, viaMat = 0, unresolved = [];
  for (const [lob, hall] of Object.entries(data)) {
    const byPath = new Map((hall.systems || []).map((s) => [String(s.path_id), s]));
    for (const s of (hall.systems || [])) {
      for (const se of (s.subEmitters || [])) {
        const t = byPath.get(String(se.target));
        if (!t || t === s) continue;          // 引擎只連結同廳、非自我引用
        links++;
        if (t.tex) { viaDump++; continue; }
        const key = t.material && String(t.material.m_PathID);
        if (key && matMap[key]) { viaMat++; continue; }
        unresolved.push(`${lob}/${t.name}`);
      }
    }
  }
  ok(links === 35, `subEmitter 可連結目標 ${links} 應為 35`);
  ok(unresolved.length === 0, `未解析目標：${unresolved.slice(0, 4).join(', ')}`);
  // 不變量＝35/35 全解析；來源可以是 dump 的 tex（2026-10-31 貼圖掃描擴到
  // characters/npcs/unitybuiltinshaders 後有 5 個目標直接帶 tex）或材質 fallback。
  ok(viaDump + viaMat === 35, `subEmitter 目標解析 ${viaDump + viaMat}/35（dump tex ${viaDump}、材質 fallback ${viaMat}）`);
  // 貼圖檔已從 bundle 抽出（就地快取；assets/particles/common 是 build 產物）。
  for (const n of ['FX_TEX_Splash_01', 'FX_TEX_Water_2', 'FX_TEX_Water_Trail_1']) {
    ok(fs.existsSync(path.join(root, 'assets/particles/common', n + '.png')), `缺少貼圖 ${n}.png`);
  }
  console.log(`  subEmitter：${links} 條目標全數解析（dump tex ${viaDump}、材質 fallback ${viaMat}）`);
}

// 6. mesh UV wrap（N6）：8/50 mesh 越界；sea2/3 必須標記 repeat
{
  const MESH_GEOM = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/mesh_geom.json'), 'utf8'));
  class StubGeo { constructor(o) { Object.assign(this, o); } }
  const meshGeometryFor = new Function('MESH_GEOM', 'MeshGeometry', 'log',
    `${app.slice(app.indexOf('function meshGeometryFor('), app.indexOf('let particleLayer = null'))}; return meshGeometryFor;`)(
    MESH_GEOM, StubGeo, () => {});
  const wrap = [];
  for (const key of Object.keys(MESH_GEOM)) {
    const g = meshGeometryFor({ def: { renderMode: 4, renderer: { meshes: [{ path: key }] } } });
    if (g && g.uvWrap) wrap.push(MESH_GEOM[key].name);
  }
  // 2026-10-31：幾何從 50 → 55（工單 8 N4 補齊 neru/ch9999/ch0113 的 5 個 mesh），
  // 其中 FX_Mesh_Sphere_Distort_1/2 的 UV 也越界 → 越界集合從 8 變 10。
  // 不寫死總數（幾何會再長），改驗「已知成員必須在裡面」。
  const mustWrap = [/sea1/i, /sea2/i, /sea3/i, /Sphere_Distort_1/i, /Sphere_Distort_2/i];
  ok(wrap.length >= 8, `UV 越界 mesh ${wrap.length} 應 ≥ 8（${wrap.join(', ')}）`);
  ok(mustWrap.every((re) => wrap.some((n) => re.test(n))),
    `必要成員缺漏：${mustWrap.filter((re) => !wrap.some((n) => re.test(n))).map(String).join(', ')}（實際：${wrap.join(', ')}）`);
  const flatKey = Object.keys(MESH_GEOM).find((k) => /Triangle/i.test(MESH_GEOM[k].name));
  const left = meshGeometryFor({ def: { renderMode: 4, renderer: { meshes: [{ path: flatKey }] } } });
  ok(left && left.uvWrap === false, '平面 mesh 不應標記 wrap');
  console.log(`  mesh wrap：${wrap.length} 個 mesh → repeat`);
}

console.log(`psr/trail/subemitter test: ${pass} assertions PASS`);
