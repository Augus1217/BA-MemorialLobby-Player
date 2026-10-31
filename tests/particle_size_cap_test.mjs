// maxParticleSize／minParticleSize 夾限的量綱與行為回歸測試。
// 直接從 renderer/app.js 抽 particleSizeCap()，量綱用真實資料驗。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const start = app.indexOf('function particleSizeCap(');
const end = app.indexOf('function sysAxes(');
assert(start > 0 && end > start, '找不到 particleSizeCap');

const particleSizeCap = new Function(`${app.slice(start, end)}; return particleSizeCap;`)();

const data = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const PSLOCAL = 400;
// 與 app.js sysAxes 同式（kz=1；測試不比透視）
const sizeMul = (d) => (d.scalingMode === 1 ? (d.selfScale ?? 1) * PSLOCAL
  : d.scalingMode === 2 ? 1
  : (d.fullNet ?? 1) * (d.pxu ?? 1));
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

let pass = 0;
const ok = (cond, msg) => { assert(cond, msg); pass++; };

// 1. 真實系統：akane dust_1（startSize 1.0–1.5、cap 0.5、mode0 fullNet 100）
{
  const sys = data.akane_home.systems.find((s) => s.name === 'dust_1');
  assert(sys, 'akane dust_1 應存在');
  const sm = sizeMul(sys);
  const [floor, cap] = particleSizeCap(sys, sm);
  ok(cap === 0.5 * sm, `dust_1 capPx=${cap} 應為 0.5×${sm}`);
  ok(floor === null, 'dust_1 minParticleSize=0 → 不設下限');
  const raw = maxOf(sys.startSize);            // 1.5 世界單位
  ok(Math.min(raw, sys.renderer.maxParticleSize) * sm === cap, '夾限後 = 0.5×sizeMul（不是 1.5×）');
}

// 2. mesh renderer 不吃這個欄位（官方論壇與 API 語意）
{
  const meshSys = {
    renderMode: 4,
    renderer: { minParticleSize: 0, maxParticleSize: 0.5 },
    scalingMode: 0, fullNet: 100,
  };
  const [floor, cap] = particleSizeCap(meshSys, 100);
  ok(floor === null && cap === null, 'renderMode=4 → 不夾');
}

// 3. cap=100 的系統：等於不夾（全庫最大 startSize 8 世界單位）
{
  const sys = { renderMode: 0, renderer: { minParticleSize: 0, maxParticleSize: 100 }, scalingMode: 0, fullNet: 100 };
  const [, cap] = particleSizeCap(sys, 100);
  ok(cap === 10000 && 8 * 100 < cap, 'cap=100 對 8 單位粒子無效');
}

// 4. 全庫統計：受影響顆數要與 4c ENGINE_GAP 的 3,104 同數量級
{
  let total = 0, over = 0, capped = 0;
  for (const hall of Object.values(data)) {
    for (const sys of hall.systems || []) {
      const raw = maxOf(sys.startSize);
      if (raw == null || !sys.renderer) continue;
      total++;
      const sm = sizeMul(sys);
      const [, cap] = particleSizeCap(sys, sm);
      if (cap != null && raw * sm > cap) over++;
      if ((sys.renderer.maxParticleSize ?? 0.5) !== 0.5) capped++;
    }
  }
  console.log(`  全庫 ${total} 顆：預測超上限 ${over}、非預設 cap ${capped}`);
  ok(over > 2500 && over < 3600, `受影響顆數 ${over} 應在 3,104 附近`);
  pass++;
}

console.log(`particle size cap test: ${pass} assertions PASS`);
