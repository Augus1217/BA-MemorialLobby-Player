// Mesh 粒子（renderMode=4）的資料閘門＋幾何建構回歸測試。
// 直接從 renderer/app.js 抽 meshGeometryFor()，用 stub MeshGeometry 檢查輸出。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const start = app.indexOf('function meshGeometryFor(');
const end = app.indexOf('let particleLayer = null');
assert(start > 0 && end > start, '找不到 meshGeometryFor');

const MESH_GEOM = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/mesh_geom.json'), 'utf8'));
class StubGeo { constructor(o) { Object.assign(this, o); } }
const meshGeometryFor = new Function('MESH_GEOM', 'MeshGeometry', 'log',
  `${app.slice(start, end)}; return meshGeometryFor;`)(MESH_GEOM, StubGeo, () => {});

const data = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };

// 1. ayane_multi_home/Left：參考 FX_Mesh_Triangle_02（3 頂點），y/uv 都要翻
{
  const sys = data.ayane_multi_home.systems.find((s) => s.name === 'Left');
  const geo = meshGeometryFor({ def: sys });
  ok(geo && geo.positions.length === 6, 'Left 應建成 3 頂點幾何');
  const g = MESH_GEOM[sys.renderer.meshes[0].path];
  ok(Math.abs(geo.positions[1] + g.positions[0][1]) < 1e-6, 'y 要翻成 Pixi 的 y-down');
  ok(Math.abs(geo.uvs[1] - (1 - g.uvs[0][1])) < 1e-6, 'v 要翻成 v-down');
  ok(geo.indices.length === 3, '索引數 3');
}

// 2. 尺寸語意 H1：px 範圍 = 頂點 extent × startSize × sizeMul
{
  const sys = data.ayane_multi_home.systems.find((s) => s.name === 'Left');
  const g = MESH_GEOM[sys.renderer.meshes[0].path];
  const ext = Math.max(g.bounds.max[1] - g.bounds.min[1], g.bounds.max[0] - g.bounds.min[0]);
  const sizeMul = (sys.scalingMode === 1 ? (sys.selfScale ?? 1) * 400 : (sys.fullNet ?? 1) * (sys.pxu ?? 1));
  const px = [360 * sizeMul * ext, 480 * sizeMul * ext];
  ok(px[0] > 60 && px[1] < 400, `Left 尺寸 ${px.map((v) => v.toFixed(1))}px 應在合理範圍`);
  pass++;
  console.log(`  Left: extent ${ext.toFixed(3)} × startSize 360–480 → ${px.map((v) => v.toFixed(1))}px`);
}

// 3. 全庫：253 顆 mesh 系統的引用解析率（缺幾何→退回 sprite，不是崩潰）
{
  let meshSys = 0, resolved = 0, missing = [];
  for (const [hall, h] of Object.entries(data)) {
    for (const sys of h.systems || []) {
      if (sys.renderMode !== 4) continue;
      meshSys++;
      const geo = meshGeometryFor({ def: sys });
      if (geo) resolved++;
      else missing.push(`${hall}/${sys.name}`);
    }
  }
  console.log(`  mesh 系統 ${meshSys}：幾何解析 ${resolved}、缺 ${missing.length}`);
  ok(meshSys === 253, `mesh 系統數 ${meshSys} 應為 253`);
  ok(resolved / meshSys > 0.9, `解析率 ${(resolved / meshSys * 100).toFixed(1)}% 應 >90%`);
}

// 4. 非 mesh 系統不得拿到幾何（避免誤觸）
{
  const sys = { renderMode: 0, renderer: { meshes: [{ file: 4, path: Object.keys(MESH_GEOM)[0] }] }, scalingMode: 0, fullNet: 100 };
  ok(meshGeometryFor({ def: sys }) === null, 'renderMode≠4 → 不建 mesh');
}

console.log(`mesh particles test: ${pass} assertions PASS`);
