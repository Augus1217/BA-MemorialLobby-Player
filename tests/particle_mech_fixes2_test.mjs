// particle_mech_fixes2_test.mjs — 第二輪新增 4 條修正的迴歸鎖定
// （純 node，無第三方依賴）
// 執行：node tests/particle_mech_fixes2_test.mjs
//
// N1 colorOverLifetime.rgb 首鍵鉗位（23 系統）
// N2 rotationOL 曲線積分（14 系統）
// N3 Cone startSpeed 正規化（306 系統）
// N4 radial 使用 orbitalOffset 中心（17 系統）
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const APP = readFileSync(join(ROOT, 'renderer', 'app.js'), 'utf8');
const DATA = JSON.parse(readFileSync(join(ROOT, 'assets', 'data', 'lobby_particles.json'), 'utf8'));

let total = 0, failures = 0;
const ok = (c, m) => { total++; if (c) console.log('PASS:', m); else { failures++; console.error('FAIL:', m); } };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
function grab(name, endMark) {
  const start = APP.indexOf(name);
  if (start < 0) throw new Error(`找不到 ${name}`);
  const end = APP.indexOf(endMark, start);
  if (end < 0) throw new Error(`找不到 ${name} 結尾`);
  return APP.slice(start, end);
}

// ---- N1 gradRgbAt 首鍵鉗位 ----
{
  const src = grab('function gradRgbAt(', '\nfunction ');
  const gradRgbAt = new Function(`${src}\nreturn gradRgbAt;`)();
  const grad = { rgb: [{ t: 0.2, rgb: [1, 0.5, 0.25] }, { t: 1, rgb: [1, 1, 1] }] };
  const got = gradRgbAt(grad, 0.1, [0, 0, 0]);
  ok(JSON.stringify(got) === JSON.stringify([1, 0.5, 0.25]),
    `N1 t<首鍵鉗到首鍵（got ${JSON.stringify(got)}）`);
  const old = [1, 0.5 + (1 - 0.5) * ((0.1 - 0.2) / 0.8), 0.25 + (1 - 0.25) * ((0.1 - 0.2) / 0.8)];
  ok(JSON.stringify(got) !== JSON.stringify(old),
    `N1 與舊外插不同（舊 ${JSON.stringify(old.map((x) => +x.toFixed(4)))}）`);
  // 真實案例：ako_home/Bokeh_00 的 colorOverLifetime 首 key t>0
  const rows = [];
  for (const [hall, v] of Object.entries(DATA))
    for (const s of v.systems) {
      const g = s.colorOverLifetime?.max;
      if (g && Array.isArray(g.rgb) && g.rgb.length >= 2 && g.rgb[0].t > 0) rows.push([hall, s.name, g.rgb[0].t]);
    }
  ok(rows.length >= 20, `N1 全庫首 RGB key t>0 的系統 ${rows.length} 顆`);
  ok(rows.some(([h, n]) => h === 'ako_home' && n.startsWith('Bokeh_00')),
    'N1 案例 ako_home/Bokeh_00 存在');
}

// ---- N2 rotOLAt 曲線積分 ----
{
  const mmcSrc = grab('function mmcAt(', '\nfunction ');
  const rotSrc = grab('function rotOLAt(', '\nfunction ');
  const rotOLAt = new Function(`${mmcSrc}\n${rotSrc}\nreturn rotOLAt;`)();
  // v(s)=2-2s、life=2、age=1（tNorm=0.5）：∫0^0.5 (2-2s) ds = 0.75；×life 2 = 1.5
  const mm = { mode: 'curve', keys: [{ t: 0, v: 2 }, { t: 1, v: 0 }], mul: 1 };
  const got = rotOLAt(mm, 0.5, 1, 0.5);
  ok(near(got, 1.5, 1e-3), `N2 曲線積分=${got.toFixed(4)} rad（舊 v×age=1.0）`);
  const old = 1 * 1;
  ok(!near(got, old, 1e-3), `N2 與舊 v(t)×age=${old} 不同`);
  // 常數態不受影響
  const cst = { mode: 'scalar', v: 2 };
  ok(near(rotOLAt(cst, 0.5, 1, 0.5), 2, 1e-9), 'N2 常數態仍 v×age=2');
  // 真實案例：wakamo_home/fire1 的 curve 態 rotationOL（life=1.7、mul=1.745329）
  const fire = DATA.wakamo_home.systems.find((s) => s.name === 'fire1' && s.rotationOL?.mode === 'curve');
  ok(!!fire && near(fire.startLifetime.v, 1.7, 1e-9), 'N2 wakamo fire1 rotationOL 是 curve 態（life=1.7）');
}

// ---- N3 Cone startSpeed 正規化 ----
{
  ok(APP.includes('const cosT = 1 - sys.rng() * (1 - Math.cos(half))'),
    'N3 引擎用固體角均勻 cosθ 取樣');
  ok(APP.includes('dz = spd * cosT'), 'N3 軸向分量 = spd·cosθ');
  ok(APP.includes('dx = spd * sinT * Math.cos(phi)'), 'N3 徑向分量 = spd·sinθ·cosφ');
  // 公式檢查：|v| = spd（任意 θ）
  for (const halfDeg of [25, 45, 90]) {
    const half = halfDeg * Math.PI / 180;
    let maxErr = 0;
    for (let k = 0; k < 100; k++) {
      const cosT = 1 - (k / 99) * (1 - Math.cos(half));
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const spd = 1;
      const mag = Math.hypot(spd * sinT, spd * cosT);
      maxErr = Math.max(maxErr, Math.abs(mag - spd));
    }
    ok(maxErr < 1e-12, `N3 half=${halfDeg}° |v|=startSpeed（maxErr=${maxErr.toExponential(1)}）`);
  }
  const cone = Object.values(DATA).flatMap((h) => h.systems).filter((s) => [4, 8, 9].includes(s.shape?.type));
  ok(cone.length === 306, `N3 Cone 系系統數 ${cone.length} == 306`);
}

// ---- N4 radial 使用 orbitalOffset 中心 ----
{
  // 2026-12-17：prewarmAdvance 也有同樣字串（副本）——限定 tick 區塊。
  const tickAt = APP.indexOf('function tickLobbyParticles(');
  const tickSrc = tickAt >= 0 ? APP.slice(tickAt) : '';
  ok(tickSrc.includes('const qx = q[0] - (oc ? oc[0] : 0)'), 'N4 先算 q−orbC（tick 區塊）');
  ok(tickSrc.includes('v[0] += qx * kk'), 'N4 radial 用 q−orbC 方向（tick 區塊）');
  const OFF = JSON.parse(readFileSync(join(ROOT, 'assets', 'data', 'orbital_offsets.json'), 'utf8'));
  const rows = [];
  for (const [hall, v] of Object.entries(DATA))
    for (const s of v.systems) {
      if (!OFF[String(s.path_id)]) continue;
      const rad = s.velocityOL?.radial;
      const nonzero = rad && (rad.mode === 'two-constants'
        ? Math.abs(rad.min || 0) > 1e-9 || Math.abs(rad.max || 0) > 1e-9
        : Math.abs(rad.v || 0) > 1e-9);
      if (nonzero) rows.push([hall, s.name]);
    }
  ok(rows.length >= 1, `N4 radial+offset 重疊系統 ${rows.length} 顆（官方說 offset 同管 radial）`);
}

// ---- N5 Shape arc 起始軸（round3 形狀取證）----
{
  ok(APP.includes('? rng() * Math.PI * 2 : rng() * arc'),
    'N5 部分弧從 +X 起算、單向掃 [0,arc]');
  ok(!APP.includes('(rng() - 0.5) * arc'), 'N5 舊的 +X 置中取樣已移除');
  const rows = [];
  for (const [hall, v] of Object.entries(DATA))
    for (const s of v.systems) {
      const st = s.shape?.type | 0;
      const arc = s.shape?.arc;
      if ([4, 8, 9, 10, 11].includes(st) && arc != null && Math.abs(arc - 360) > 1e-4) rows.push([hall, s.name, arc]);
    }
  ok(rows.length === 16, `N5 arc≠360 徑向系 ${rows.length} == 16`);
  const sample = rows.find(([h]) => h === 'ch9999_home') || rows[0];
  ok(sample && sample[2] > 0, `N5 案例 ${sample[0]}/${sample[1]} arc=${sample[2]}°（舊置中整段偏 ${(sample[2] / 2).toFixed(2)}°）`);
}

// ---- N6 BoxShell 軸向迴圈（comma expression 會 TypeError）----
{
  ok(APP.includes('for (const sg of [1, -1])'), 'N6 BoxShell 軸向迴圈可迭代');
  ok(!APP.includes('for (const sg of (1, -1))'), 'N6 舊 comma expression 已移除');
  const shells = [];
  for (const [hall, v] of Object.entries(DATA))
    for (const s of v.systems) if ((s.shape?.type | 0) === 15) shells.push([hall, s.name, (s.bursts || []).length]);
  ok(shells.length >= 2, `N6 BoxShell 系統 ${shells.length} 顆`);
  ok(shells.some(([h, n, b]) => h === 'ayane_multi_home' && b > 0), 'N6 案例 ayane_multi_home BoxShell 有 burst');
}

console.log('TOTALS', JSON.stringify({ assertions: total, failures }));
console.log(`RESULT: ${failures === 0 ? 'ALL PASS' : failures + ' FAIL'} (${total} assertions)`);
if (failures) process.exit(1);
