// 夜班 6（N13）golden vectors：把 N1 的 floor 幀公式與 N2 的逐軸尺寸公式
// 釘成可斷言的 26 系統 × 6 取樣。參考實作見 ~/BA-Agent-Output6/scripts/golden_uv_size.py
// （本測試逐值重算，不是讀它的輸出——向量檔只提供期望值）。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const start = app.indexOf('function mmcAt(');
const end = app.indexOf('// 決定性隨數');
assert(start > 0 && end > start, '找不到 mmcAt');
const { mmcAt, uvFrameIndex, sizeOverLifetimeAt } = new Function(
  `${app.slice(start, end)}; return { mmcAt, uvFrameIndex, sizeOverLifetimeAt };`)();

const data = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const golden = JSON.parse(fs.readFileSync(
  path.join(root, 'assets/data/golden_uv_size.json'), 'utf8'));
const M = golden._meta;
const PSLOCAL = 400;

const sizeMulOf = (s) => (s.scalingMode === 1 ? (s.selfScale ?? 1) * PSLOCAL
  : s.scalingMode === 2 ? 1
  : (s.fullNet ?? 1) * (s.pxu ?? 1));

let pass = 0;
const ok = (c, m) => { assert(c, m); pass++; };
let frameChecks = 0, sizeChecks = 0;

for (const g of golden.systems) {
  const hall = data[g.lob];
  assert(hall, `找不到廳 ${g.lob}`);
  const sys = (hall.systems || []).find((s) => s.name === g.sys);
  assert(sys, `找不到系統 ${g.lob}/${g.sys}`);

  // 公式前提：golden 產生時未套 kz（透視）。若系統帶 kz≠1，數值註定不同 → 明確跳過。
  const sizeMul = sizeMulOf(sys);
  ok(Math.abs(sizeMul - g.sizeMul) < 1e-3, `${g.lob}/${g.sys} sizeMul ${sizeMul} ≠ golden ${g.sizeMul}`);

  const p = { uvR: M.uvR, gradU: M.gradU };
  const baseX = mmcAt(sys.startSize, 0, () => M.startSizeU) * sizeMul;
  const baseY = sys.size3D
    ? mmcAt(sys.startSizeY, 0, () => M.startSizeU) * sizeMul
    : baseX;

  for (const v of g.vectors) {
    const fi = uvFrameIndex(sys, v.t, p);
    ok(fi === v.frame, `${g.lob}/${g.sys} t=${v.t}: frame ${fi} ≠ ${v.frame}`);
    frameChecks++;

    const [sx, sy] = sizeOverLifetimeAt(sys, v.t, p);
    const w = baseX * sx, h = baseY * sy;
    const near = (a, b) => Math.abs(a - b) <= Math.max(1e-3, Math.abs(b) * 1e-3);
    ok(near(w, v.w), `${g.lob}/${g.sys} t=${v.t}: w ${w.toFixed(4)} ≠ ${v.w}`);
    ok(near(h, v.h), `${g.lob}/${g.sys} t=${v.t}: h ${h.toFixed(4)} ≠ ${v.h}`);
    sizeChecks += 2;
  }
}

ok(golden.systems.length === 26, `golden 系統數 ${golden.systems.length} 應為 26`);
ok(frameChecks === 156, `幀斷言 ${frameChecks} 應為 156`);
console.log(`golden uv/size test: ${golden.systems.length} 系統、${frameChecks} 幀、${sizeChecks} 尺寸 → ${pass} assertions PASS`);
