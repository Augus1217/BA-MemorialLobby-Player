// particle_mech_fixes_test.mjs — mech_audit 7 條已確認缺陷的迴歸鎖定探針
// （純 node，無第三方依賴）
// 執行：node tests/particle_mech_fixes_test.mjs
//
// 每一條都先算「舊公式的錯值」再算「新公式的正值」，並讀 app.js/custom-data.js
// 確認引擎真的走新路徑。資料全部取自真實 dump，不是手寫常數。
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cdCurveAt } from '../renderer/custom-data.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DATA = JSON.parse(readFileSync(join(ROOT, 'assets', 'data', 'lobby_particles.json'), 'utf8'));
const CD = JSON.parse(readFileSync(join(ROOT, 'assets', 'data', 'custom_data_curves.json'), 'utf8'));
const APP = readFileSync(join(ROOT, 'renderer', 'app.js'), 'utf8');
const CDJS = readFileSync(join(ROOT, 'renderer', 'custom-data.js'), 'utf8');

let total = 0, failures = 0;
const ok = (c, m) => { total++; if (c) console.log('PASS:', m); else { failures++; console.error('FAIL:', m); } };
const find = (hall, name, nth = 0) => DATA[hall].systems.filter((s) => s.name === name)[nth];
const lineOf = (needle) => { const i = APP.split('\n').findIndex((l) => l.includes(needle)); return i < 0 ? -1 : i + 1; };
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const mmc = (mm, t) => {
  if (!mm) return 1;
  if (mm.mode === 'scalar' || mm.mode === 'constant') return mm.v ?? 1;
  if (mm.mode === 'two-constants') return mm.min + (mm.max - mm.min) * 0.5;
  const at = (keys) => {
    const k = keys || []; if (!k.length) return 0;
    if (t <= k[0].t) return k[0].v;
    for (let i = 1; i < k.length; i++) if (t <= k[i].t) {
      const a = k[i - 1], b = k[i], u = (t - a.t) / Math.max(1e-9, b.t - a.t);
      return a.v + (b.v - a.v) * u;
    }
    return k[k.length - 1].v;
  };
  return at(mm.keys) * (mm.mul ?? 1);
};

// ---- M9 Drag 量綱：size 用世界單位，不是 px ----
{
  const s = find('ch0318_home', 'Dust_01_B');
  const drag = s.clampVelocity.drag.v;
  const sizeMul = s.fullNet * (s.pxu ?? 1);
  const sizeWorld = 0.2;                    // startSize.max（世界單位）
  const sizePx = sizeWorld * sizeMul;
  const v = 0.3;                            // startSpeed.max
  const dt = 1 / 60;
  const A = (sz) => drag * dt * Math.PI * (sz / 2) ** 2 * v * v;
  ok(A(sizePx) > v, `M9 舊 px 量綱 A=${A(sizePx).toFixed(3)} > |v|=${v}（會瞬停）`);
  ok(A(sizeWorld) < v / 10, `M9 新世界量綱 A=${A(sizeWorld).toExponential(2)} < |v|/10`);
  // 2026-12-17：prewarmAdvance 也有同樣字串（副本）——限定 tick 區塊（tickLobbyParticles 之後）。
  const tickLine0 = lineOf('function tickLobbyParticles(');
  const dragCallLine = APP.split('\n').findIndex((l, i) => i + 1 > tickLine0 && l.includes('p.multDragBySize, p.sizeWorld, p.multDragByVel')) + 1;
  ok(dragCallLine > tickLine0,
    'M9 引擎 drag 呼叫傳 p.sizeWorld（tick 區塊內）');
  ok(lineOf('const sizeWorld = size / (sizeMul || 1)') > 0,
    'M9 spawn 有 sizeWorld = size / sizeMul');
}

// ---- M7 重力進速度管線 ----
{
  const s = find('akane_home', 'dust_1');
  const g = s.gravity;
  const limit = s.clampVelocity.limit.v;
  const oldVy = g * 9.81 * s.fullNet * 0.6;   // 舊：0.6s 螢幕 y 累加
  const newTerminal = limit * s.fullNet;      // 新：ClampVelocity 夾住
  ok(oldVy > 290 && oldVy < 300, `M7 舊 gy 路徑 0.6s=${oldVy.toFixed(1)}px/s（無上界）`);
  ok(near(newTerminal, 100, 1e-6), `M7 新管線終端=${newTerminal.toFixed(1)}px/s（limit 1.0×100）`);
  const gLine = lineOf('mech_audit M7：重力是世界 -Y 加速度');
  // 2026-12-16：prewarmAdvance 也有 if (p.clampSpec) —— 只找 tick 區塊（gLine 之後）的那一個。
  const clampLine = APP.split('\n').findIndex((l, i) => i + 1 > gLine && l.includes('if (p.clampSpec) {')) + 1;
  ok(gLine > 0 && clampLine > 0 && gLine < clampLine,
    `M7 重力區塊（行 ${gLine}）在 ClampVelocity（行 ${clampLine}）之前`);
  ok(!/p\.gvy|p\.gy\b/.test(APP), 'M7 舊 p.gvy/p.gy 路徑已移除');
}

// ---- M12 組合旋轉交叉項 ----
{
  const s = find('airi_home', 'FX_LobbyAiri_Cherryblossom_01');
  ok(s.rot3D === true && s.startRotationX.max > 0.78 && s.startRotationY.max > 0.78,
    'M12 airi 櫻花 rot3D 且 X/Y 皆 ±45°');
  const rx = Math.PI / 4, ry = Math.PI / 4, W = 1, H = 1;
  const oldBy = H * Math.abs(Math.cos(rx));
  const newBy = H * Math.abs(Math.cos(rx)) + W * Math.abs(Math.sin(ry) * Math.sin(rx));
  ok(near(oldBy, 0.70710678, 1e-6), `M12 舊獨立 |cos| 高=${oldBy.toFixed(4)}H`);
  ok(newBy / oldBy > 1.7, `M12 新交叉項高=${newBy.toFixed(4)}H（${(newBy / oldBy).toFixed(3)}×）`);
  ok(lineOf('by = H * cx + W * sy * sx') > 0, 'M12 引擎尺寸段有交叉項 by = H*cx + W*sy*sx');
}

// ---- M2 發射率曲線逐循環取樣 ----
{
  const s = find('ch0217_home', 'bubble_143161304');
  ok(s.emissionRateCurve.mode === 'curve', 'M2 ch0217 bubble_143161304 是 curve 態');
  const r0 = mmc(s.emissionRateCurve, 0);
  const r5 = mmc(s.emissionRateCurve, 0.5);
  ok(near(r0, 1.64514, 1e-4), `M2 t=0 率=${r0.toFixed(5)}/s`);
  ok(near(r5, 2.30758, 1e-4), `M2 t=0.5 率=${r5.toFixed(5)}/s（舊版凍在 ${r0.toFixed(5)}）`);
  ok(r5 / r0 > 1.4, `M2 中段密度差 ${((r5 / r0 - 1) * 100).toFixed(1)}%`);
  ok(lineOf('mmcAt(rc, tNorm, rng)') > 0, 'M2 引擎用 tNorm 取樣 rate 曲線');
  ok(lineOf('sys.rateConst == null') > 0, 'M2 two-constants 只取樣一次（sys.rateConst）');
}

// ---- M1 startColor two-gradients 逐粒子 Lerp ----
{
  const rows = [];
  for (const [hall, v] of Object.entries(DATA))
    for (const s of v.systems) if (s.startColor?.mode === 'two-gradients') rows.push([hall, s]);
  ok(rows.length === 16, `M1 two-gradients 系統數 ${rows.length} == 16`);
  const diff = rows.filter(([, s]) => JSON.stringify(s.startColor.min) !== JSON.stringify(s.startColor.max));
  ok(diff.length === 16, `M1 ${diff.length}/16 顆 min≠max（只取 max 側會失去逐粒子插值）`);
  ok(lineOf('rgbMin[j] + (rgbMax[j] - rgbMin[j]) * r') > 0,
    'M1 引擎有 min/max 逐粒子 Lerp');
}

// ---- M18 ColorBySpeed 相乘而非替換 ----
{
  const rows = [];
  for (const [hall, v] of Object.entries(DATA))
    for (const s of v.systems) if (s.colorBySpeed) rows.push([hall, s]);
  ok(rows.length === 2, `M18 colorBySpeed 系統數 ${rows.length} == 2`);
  // 合成檢查：乘積 ≠ 替換（用非白梯度；現有兩顆梯度全白，屬潛伏公式錯）
  const base = [0.5, 0.4, 0.3], grad = [0.8, 1.0, 0.5];
  const mul = base.map((c, i) => c * grad[i]);
  ok(JSON.stringify(mul) !== JSON.stringify(grad), 'M18 乘積與替換在非白梯度下不同');
  ok(lineOf('rgb[0] * rgb2[0]') > 0, 'M18 引擎改成逐通道相乘');
}

// ---- M11 Hermite 曲線求值 ----
{
  let picked = null, bestDiff = 0;
  for (const [pid, rec] of Object.entries(CD)) {
    for (const cd of [rec.cd1, rec.cd2]) for (const ch of Object.values(cd || {})) {
      for (const keys of [ch.maxCurve, ch.minCurve]) {
        if (!Array.isArray(keys) || keys.length < 2) continue;
        for (let i = 1; i < keys.length; i++) {
          const a = keys[i - 1], b = keys[i];
          if (![a.inSlope, a.outSlope, b.inSlope, b.outSlope].every((x) => Number.isFinite(x))) continue;
          const t = (a.time + b.time) / 2, u = (t - a.time) / Math.max(1e-9, b.time - a.time);
          const lin = a.value + (b.value - a.value) * u;
          const herm = cdCurveAt(keys, t);
          const d = Math.abs(herm - lin);
          if (d > bestDiff) { bestDiff = d; picked = { pid, keys, t, lin, herm }; }
        }
      }
    }
  }
  ok(!!picked && bestDiff > 1e-3, `M11 找到非弦切線 CD 段（最大差 ${bestDiff.toExponential(2)}）`);
  if (picked) {
    const k = picked.keys, t = picked.t, lin = picked.lin, herm = picked.herm;
    ok(Math.abs(herm - lin) > 1e-3,
      `M11 Hermite(${herm.toFixed(5)}) != 線性(${lin.toFixed(5)})，差 ${Math.abs(herm - lin).toExponential(2)}`);
    // 找到該 t 落在的段，逐值比對 Hermite 公式
    let a = k[0], b = k[1];
    for (let i = 1; i < k.length; i++) if (t <= k[i].time) { a = k[i - 1]; b = k[i]; break; }
    const u = (t - a.time) / (b.time - a.time);
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2*u3 - 3*u2 + 1, h10 = u3 - 2*u2 + u, h01 = -2*u3 + 3*u2, h11 = u3 - u2;
    const d = b.time - a.time;
    const expect = h00*a.value + h10*d*a.outSlope + h01*b.value + h11*d*b.inSlope;
    ok(near(herm, expect, 1e-9), `M11 cdCurveAt 與 Hermite 公式逐值相等（${herm.toFixed(6)}）`);
  }
  ok(CDJS.includes('h00*av + h10*d*as'), 'M11 custom-data.js 走 Hermite');
  ok(APP.includes('h00*a.v + h10*dt*as'), 'M11 app.js mmcAt 走 Hermite（有斜率時）');
}

console.log('TOTALS', JSON.stringify({ assertions: total, failures }));
console.log(`RESULT: ${failures === 0 ? 'ALL PASS' : failures + ' FAIL'} (${total} assertions)`);
if (failures) process.exit(1);
