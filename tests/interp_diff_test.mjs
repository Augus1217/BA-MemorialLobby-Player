// interp_diff_test.mjs — Unity 直譯器 vs 引擎函式的逐機制差分（全 5,849 系統）
//
// 目的：驗證 tools/unityref/* 的「獨立參考實作」與 renderer/app.js 的引擎函式
// 在同一資料、同一輸入下逐值相等。任何 mismatch 都是候選 bug——由裁決員判定
// 是引擎錯還是參考實作錯，不准靜默放寬。
//
// 執行：node tests/interp_diff_test.mjs [--out=/path/interp_diff.json]
// 純 node、無 Electron、唯讀 app.js 與資料。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

import { evalMinMaxCurve, evalMinMaxGradient } from '../tools/unityref/curves.mjs';
import { sizeOverLifetime, rotationOverLifetime, colorOverLifetime, uvFrameIndex } from '../tools/unityref/lifetime.mjs';
import { clampVelocity, dragVelocity } from '../tools/unityref/motion.mjs';
import { emissionRate, createEmissionState, burstTimes } from '../tools/unityref/emission.mjs';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const argOut = process.argv.find((a) => a.startsWith('--out='));
const OUT = argOut ? argOut.slice(6) : '/home/augus/BA-Agent-Output39/data/prep/interp_diff.json';

// ── 抽取引擎純函式（與 mech_diff2 同一套 slice 契約）─────────────────────────
function slice(from, to, label) {
  const s = src.indexOf(from);
  assert.ok(s > 0, `找不到 ${label} 起點: ${from}`);
  const e = src.indexOf(to, s + from.length);
  assert.ok(e > s, `找不到 ${label} 終點: ${to}`);
  return src.slice(s, e);
}
const defs = [
  ['mmcAt', slice('function mmcAt(', '\n// UVModule 幀 index', 'mmcAt')],
  ['uvFrameIndex', slice('function uvFrameIndex(', '\n// Mesh 初始幀', 'uvFrameIndex')],
  ['startFrameAt', slice('function startFrameAt(', '\nfunction uvFrameIndex(', 'startFrameAt')],
  ['sizeOverLifetimeAt', slice('function sizeOverLifetimeAt(', '\n// 決定性隨數', 'sizeOverLifetimeAt')],
  ['emissionRateOf', slice('function emissionRateOf(', '\nfunction gradAlphaAt(', 'emissionRateOf')],
  ['gradAlphaAt', slice('function gradAlphaAt(', '\nfunction rgbTint(', 'gradAlphaAt')],
  ['gradRgbAt', slice('function gradRgbAt(', '\n// colorOverLifetime 的 MinMaxGradient', 'gradRgbAt')],
  ['colAlphaAt', slice('function colAlphaAt(', '\nfunction colRgbAt(', 'colAlphaAt')],
  ['colRgbAt', slice('function colRgbAt(', '\n\n// ---- 工單14', 'colRgbAt')],
  ['clampVelocityGO', slice('function clampVelocityGO(', '\n\n// ClampVelocity drag', 'clampVelocityGO')],
  ['dragVelocityGO', slice('function dragVelocityGO(', '\n\nfunction tickLobbyParticles(', 'dragVelocityGO')],
  ['rotOLAt', slice('function rotOLAt(', '\n\n// ---- 大廳水層', 'rotOLAt')],
  ['worldToLocal', slice('function worldToLocal(', '\n// 發射率真值', 'worldToLocal')],
];
const engine = new Function(
  `const _clampV3=[0,0,0]; const _dragV3=[0,0,0]; const GRAV_MUL=1;\n`
  + defs.map((d) => d[1]).join('\n')
  + `\nreturn { ${defs.map((d) => d[0]).join(', ')} };`,
)();

// ── 收集全庫系統 ────────────────────────────────────────────────────────────
const systems = [];
for (const [lobby, v] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  for (const s of v.systems || []) systems.push({ lobby, s });
}

const results = { systems: systems.length, checks: 0, mismatches: [] };
const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
const push = (mech, where, got, want, detail) => {
  results.mismatches.push({ mech, where, got, want, detail });
};
const rngConst = (v) => () => v;

// 1) MinMaxCurve：全庫所有帶 mode 的物件（遞迴 walk），t 網格 × 兩個 rnd 值
{
  const ts = [0, 0.13, 0.25, 0.5, 0.77, 1];
  const rs = [0.0, 0.37, 1 - 1e-9];
  const seen = new Set();
  const walk = (v, where) => {
    if (!v || typeof v !== 'object') return;
    if (typeof v.mode === 'string' && !seen.has(v)
        && !(v.min != null && typeof v.min !== 'number')) {   // 排除 startColor/梯度（min 是陣列/物件）
      seen.add(v);
      for (const t of ts) {
        for (const r of rs) {
          const a = engine.mmcAt(v, t, rngConst(r));
          const b = evalMinMaxCurve(v, t, rngConst(r));
          results.checks++;
          if (!close(a, b, 1e-9)) push('minmaxcurve', where, a, b, `t=${t} r=${r}`);
        }
      }
    }
    for (const [k, val] of Object.entries(v)) {
      if (k === 'keys' || k === 'min' || k === 'max' || k === 'rgb' || k === 'alpha') continue;
      walk(val, `${where}.${k}`);
    }
  };
  for (const { lobby, s } of systems) walk(s, `${lobby}/${s.name}`);
}

// 2) Size over Lifetime
for (const { lobby, s } of systems) {
  if (!s.sizeOverLifetime && !s.sizeOverLifetimeY) continue;
  for (const t of [0, 0.2, 0.5, 0.9, 1]) {
    for (const u of [0.1, 0.5, 0.9]) {
      const p = { gradU: u };
      const a = engine.sizeOverLifetimeAt(s, t, p);
      const b = sizeOverLifetime(s, t, u);
      results.checks += 2;
      if (!close(a[0], b[0], 1e-9)) push('sizeOL.x', `${lobby}/${s.name}`, a[0], b[0], `t=${t} u=${u}`);
      if (!close(a[1], b[1], 1e-9)) push('sizeOL.y', `${lobby}/${s.name}`, a[1], b[1], `t=${t} u=${u}`);
    }
  }
}

// 3) Rotation over Lifetime（curve 態引擎用 8 段 Simpson；容差 5e-3）
for (const { lobby, s } of systems) {
  const fields = [['rotationOL', s.rotationOL], ['rotationOLx', s.rotationOLx], ['rotationOLy', s.rotationOLy]];
  for (const [nm, mm] of fields) {
    if (!mm) continue;
    const life = 1.3;
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      for (const u of [0.15, 0.85]) {
        const a = engine.rotOLAt(mm, t, t * life, u);
        const b = rotationOverLifetime(mm, t, t * life, u, 64);
        results.checks++;
        const tol = (mm.mode === 'curve' || mm.mode === 'two-curves') ? 5e-3 : 1e-9;
        if (!close(a, b, tol)) push(`rotOL.${nm}`, `${lobby}/${s.name}`, a, b, `t=${t} u=${u} mode=${mm.mode}`);
      }
    }
  }
}

// 4) Color over Lifetime（引擎 fallback 用 [1,1,1]）
for (const { lobby, s } of systems) {
  if (!s.colorOverLifetime) continue;
  for (const t of [0, 0.11, 0.4, 0.73, 1]) {
    for (const u of [0.05, 0.5, 0.95]) {
      const aA = engine.colAlphaAt(s.colorOverLifetime, t, u);
      const aR = engine.colRgbAt(s.colorOverLifetime, t, u, [1, 1, 1]);
      const b = colorOverLifetime(s, t, u, rngConst(0.5));
      const bR = b.rgb || [1, 1, 1];
      results.checks += 4;
      if (!close(aA, b.a, 1e-9)) push('colorOL.a', `${lobby}/${s.name}`, aA, b.a, `t=${t} u=${u}`);
      for (let j = 0; j < 3; j++) {
        if (!close(aR[j], bR[j], 1e-9)) push(`colorOL.rgb${j}`, `${lobby}/${s.name}`, aR[j], bR[j], `t=${t} u=${u}`);
      }
    }
  }
}

// 5) ClampVelocity：全庫 clamp 系統 × 速度/上限/步長網格
{
  const vs = [];
  for (const x of [-6, -2.5, -1, -0.1, 0, 0.1, 1, 2.5, 6]) {
    for (const y of [-6, 0, 2.5, 6]) vs.push([x, y, 0.5]);
  }
  const dts = [1 / 60, 1 / 30, 0.25];
  for (const { lobby, s } of systems) {
    const cv = s.clampVelocity;
    if (!cv) continue;
    const lim = cv.limit?.v ?? 1;
    const mag = (cv.magnitude && cv.magnitude.mode !== '__fallback__') ? (cv.magnitude.v ?? cv.magnitude.max ?? lim) : null;
    const spec = {
      limit: lim,
      limitY: cv.limitY?.v ?? lim,
      limitZ: cv.limitZ?.v ?? lim,
      separateAxis: !!cv.separateAxis,
      dampen: cv.dampen || 0,
      magnitude: mag,
    };
    for (const v of vs) {
      for (const dt of dts) {
        const a = engine.clampVelocityGO(v[0], v[1], v[2], spec, dt);
        const b = clampVelocity(v, spec, dt);
        results.checks += 3;
        for (let j = 0; j < 3; j++) {
          if (!close(a[j], b[j], 1e-9)) push('clamp', `${lobby}/${s.name}`, a, b, `v=${v} dt=${dt} j=${j}`);
        }
      }
    }
  }
}

// 6) Drag
{
  const dts = [1 / 60, 0.1];
  for (const { lobby, s } of systems) {
    const cv = s.clampVelocity;
    if (!cv || !cv.drag) continue;
    const dg = cv.drag.v ?? 0;
    if (!(dg > 0)) continue;
    const size = (s.startSize?.v ?? s.startSize?.min ?? 1);
    for (const v of [[1, 0, 0], [3, 4, 0], [0.2, -0.3, 0.1], [10, 0, 0]]) {
      for (const dt of dts) {
        for (const ms of [false, true]) {
          for (const mv of [false, true]) {
            const a = engine.dragVelocityGO(v[0], v[1], v[2], dg, dt, ms, size, mv);
            const b = dragVelocity(v, dg, dt, ms, size, mv);
            results.checks += 3;
            for (let j = 0; j < 3; j++) {
              if (!close(a[j], b[j], 1e-9)) push('drag', `${lobby}/${s.name}`, a, b, `v=${v} dt=${dt} ms=${ms} mv=${mv}`);
            }
          }
        }
      }
    }
  }
}

// 7) UV frame
for (const { lobby, s } of systems) {
  if (!s.uvTiles || s.uvTiles[0] * s.uvTiles[1] <= 1) continue;
  for (const t of [0, 0.2, 0.5, 0.99, 1]) {
    for (const uvR of [0, 0.33, 0.99]) {
      for (const sf of [0, 0.25]) {
        const p = { uvR, uvStartFrame: sf, uvRow: 0.5 };
        const a = engine.uvFrameIndex(s, t, p);
        const b = uvFrameIndex(s, t, p);
        results.checks++;
        if (a !== b) push('uvFrame', `${lobby}/${s.name}`, a, b, `t=${t} uvR=${uvR} sf=${sf}`);
      }
    }
  }
}

// 8) Emission rate
for (const { lobby, s } of systems) {
  const st = createEmissionState(s);
  const sys = { rateConst: null };
  for (const t of [0, 0.2, 0.5, 0.9]) {
    const a = engine.emissionRateOf(s, rngConst(0.37), t, sys);
    const b = emissionRate(s, st, t, rngConst(0.37));
    results.checks++;
    if (!close(a, b, 1e-9)) push('emissionRate', `${lobby}/${s.name}`, a, b, `t=${t}`);
  }
}

// 9) Burst 首發時刻（startDelay 對齊；N10 修正後語意）
for (const { lobby, s } of systems) {
  if (!s.bursts || !s.bursts.length) continue;
  const times = burstTimes(s, (s.startDelay || 0) + (s.duration ?? 5) * 2 + 1);
  if (!times.length) continue;
  const sd = s.startDelay || 0;
  const first = times[0].time;
  const want = sd + Math.min(...s.bursts.map((b) => b.t || 0));
  results.checks++;
  if (!close(first, want, 1e-9)) push('burstFirst', `${lobby}/${s.name}`, first, want, `sd=${sd}`);
}

// ── 輸出 ────────────────────────────────────────────────────────────────────
const byMech = {};
for (const m of results.mismatches) byMech[m.mech] = (byMech[m.mech] || 0) + 1;
const summary = {
  systems: results.systems,
  checks: results.checks,
  mismatches: results.mismatches.length,
  byMech,
  samples: results.mismatches.slice(0, 40),
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ summary, all: results.mismatches }, null, 1));
console.log(`[interp-diff] systems=${results.systems} checks=${results.checks} mismatches=${results.mismatches.length}`);
console.log(JSON.stringify(byMech, null, 1));
if (results.mismatches.length) {
  console.log('--- first 10 ---');
  for (const m of results.mismatches.slice(0, 10)) {
    console.log(`${m.mech} ${m.where} got=${JSON.stringify(m.got)} want=${JSON.stringify(m.want)} (${m.detail})`);
  }
}
console.log(`report=${OUT}`);
process.exit(results.mismatches.length ? 1 : 0);
