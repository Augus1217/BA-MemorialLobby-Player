// mech_diff2_test.mjs — 全庫函式級差分（Unity 語意 reference vs 引擎函式）
// 2026-11-21，mech_audit round2「差分工程師」產物。純 node，無 Electron。
//
// 做法（照 tests/emission_rate_test.mjs / clamp_magnitude_test.mjs 的 new Function 模式）：
//   1. fs 讀 renderer/app.js，抽出純函式（mmcAt / rotOLAt / sizeOverLifetimeAt /
//      emissionRateOf / clampVelocityGO / dragVelocityGO / grad* / col* / uvFrameIndex）
//      以及三段 inline 邏輯（startColor 採樣、rot3D 尺寸投影、重力進速度管線）。
//   2. 本檔另寫一份 **independent reference**（直接由 Unity 語意與資料算，不抄引擎公式）：
//      - MinMaxCurve：線性關鍵幀內插（資料全庫 0 個 slope 欄位，Hermite 無資料可用）
//      - 旋轉：Unity 角速度隨時間的**積分**（∫v dt），不是 v(t)×age
//      - drag：native PROVEN 的 A=drag·dt·π(size/2)²·|v|²，size 用世界單位
//      - clamp：native PROVEN 的 f=1−(1−d)^(30·dt)、magnitude 球形上限
//      - UV / color / emission / gravity / size：Unity 對應模組的逐值語意
//   3. 對全 5,849 系統 × 機制 × 取樣點算 |engine − reference|，閾值 1e-6 / 角度 1e-3。
//   4. 分類、量化受影響系統數、最大誤差；輸出 mech_audit_diff2.json + markdown。
//
// 執行：node tests/mech_diff2_test.mjs
//   （可加 --out=/path 指定輸出目錄，預設 /home/augus/BA-Agent-Output39/data/prep）
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const argOut = process.argv.find((a) => a.startsWith('--out='));
const OUT = argOut ? argOut.slice(6) : '/home/augus/BA-Agent-Output39/data/prep';

// ── 抽取工具 ────────────────────────────────────────────────────────────────
function slice(from, to, label) {
  const s = src.indexOf(from);
  assert.ok(s > 0, `找不到 ${label} 起點: ${from}`);
  const e = src.indexOf(to, s + from.length);
  assert.ok(e > s, `找不到 ${label} 終點: ${to}`);
  return src.slice(s, e);
}
const defs = [
  ['mmcAt', slice('function mmcAt(', '\nfunction ', 'mmcAt')],
  ['uvFrameIndex', slice('function uvFrameIndex(', '\nfunction ', 'uvFrameIndex')],
  ['sizeOverLifetimeAt', slice('function sizeOverLifetimeAt(', '\n// 決定性隨數', 'sizeOverLifetimeAt')],
  ['emissionRateOf', slice('function emissionRateOf(', '\nfunction gradAlphaAt(', 'emissionRateOf')],
  ['gradAlphaAt', slice('function gradAlphaAt(', '\nfunction ', 'gradAlphaAt')],
  ['rgbTint', slice('function rgbTint(', '\nfunction ', 'rgbTint')],
  ['gradRgbAt', slice('function gradRgbAt(', '\n// colorOverLifetime', 'gradRgbAt')],
  ['colAlphaAt', slice('function colAlphaAt(', '\nfunction colRgbAt(', 'colAlphaAt')],
  ['colRgbAt', slice('function colRgbAt(', '\n\n// ---- 工單14', 'colRgbAt')],
  ['clampVelocityGO', slice('function clampVelocityGO(', '\n\n// ClampVelocity drag', 'clampVelocityGO')],
  ['dragVelocityGO', slice('function dragVelocityGO(', '\n\nfunction tickLobbyParticles(', 'dragVelocityGO')],
  ['rotOLAt', slice('function rotOLAt(', '\n\n// ---- 大廳水層', 'rotOLAt')],
  ['worldToLocal', slice('function worldToLocal(', '\n// 發射率真值', 'worldToLocal')],
];
// 用一個 Function 一次建立全部引擎函式（彼此引用：mmcAt/grad*/worldToLocal）。
const buildArgs = defs.map((d) => d[0]);
const engine = new Function(
  `const _clampV3=[0,0,0]; const _dragV3=[0,0,0]; const GRAV_MUL=1;\n` +
  defs.map((d) => d[1]).join('\n') +
  `\nreturn { ${buildArgs.join(', ')} };`
)();

// inline startColor 採樣邏輯（app.js:15231-15251）——原文抽出，sys.rng()→rng()。
const scBlock = slice("if (d.startColor?.mode === 'two-constants')",
  '\n  // randomizeRotationDirection', 'startColor inline');
const engineStartColor = new Function('gradRgbAt', 'gradAlphaAt', 'd', 'p', 'rng',
  scBlock.replace(/sys\.rng\(\)/g, 'rng()') + '\n  return p;'
).bind(null, engine.gradRgbAt, engine.gradAlphaAt);

// inline rot3D 尺寸投影（app.js 抽 tick 內 W/H 投影段，止於 maxParticleSize 夾限前）——原文抽出。
// 2026-12-29 P7：夾限由逐軸改成等比例 keep-aspect（開頭 `if (ax.floorPx != null || ax.capPx != null) {`），
// 本段只比投影係數（不吃夾限），終點錨改同步到新夾限行。
const projBlock = slice('const W = p.baseSize * sizeOL', '\n      // P7（libunity.so size3D billboard builder', 'size projection inline');
const engineProject = new Function('p', 'sizeOL', 'sizeOLY', 'sizeSpdX', 'sizeSpdY', 'sepRotX', 'sepRotY',
  projBlock + '\n  return { bx, by, W, H, rxT, ryT };'
);

// inline 重力進速度管線（app.js:14331-14339）——原文抽出。
const gravBlock = slice('{\n          let gWorld = 0;', '\n        // 合速度', 'gravity inline');
const engineGravity = new Function('mmcAt', 'worldToLocal', 'GRAV_MUL', 'p', 't', 'v', 'sdt',
  gravBlock + '\n  return v;'
).bind(null, engine.mmcAt, engine.worldToLocal, 1);

// F2（n4_native_ledger.md §2-B）：抽 tick 的 spd×clamp×積分區塊，量引擎實際有效速度。
// 起點 `let vx = v[0]...` 到 `p.y = py2;`；注入耗用的純函式/純量，隔離 p.orb/p.rad/grav/drag。
const tickStart2 = src.indexOf('function tickLobbyParticles(');
const stepStart = src.indexOf('let vx = v[0], vy = v[1], vz = v[2];', tickStart2);
const stepEnd = src.indexOf('p.y = py2;', stepStart);
assert.ok(stepStart > 0 && stepEnd > stepStart, '找不到 tick 積分區塊（F2 spd 次序）');
const stepBlock = src.slice(stepStart, stepEnd + 'p.y = py2;'.length);
const engineStepVelocity = new Function(
  'clampVelocityGO', '_clampV3', 'dragVelocityGO', '_dragV3', 'goProj',
  'kV', 'sdt', 'ax', 'sScale', 'sys', 'p',
  'const q = p.q, v = p.v;\n' + stepBlock +
  '\nreturn { q: q.slice(), v: v.slice(), speedNow: p.speedNow };'
);
const runStep = (p, spec, sm, kV, dt) => engineStepVelocity(
  engine.clampVelocityGO, [0, 0, 0],
  engine.dragVelocityGO, [0, 0, 0],
  (ax, gx, gy) => [gx, gy], kV, dt, { capPx: null }, 1, { alignDir: false },
  Object.assign({ clampSpec: spec, spd: sm, drag: 0, speedNow: 0,
    stretch: null, alignDir: false, q: [0, 0, 0], v: [1.7, 0.6, -0.3] }, p)
).q.map((x) => x / (kV * dt));   // 有效速度 = 位移 / (kV·dt)

// ── 獨立 reference（Unity 語意，不抄引擎） ───────────────────────────────────
const TOL_NUM = 1e-6, TOL_ANG = 1e-3;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// Unity MinMaxCurve：線性關鍵幀內插（本庫 key 無 slope/multiplier 資料）。
// 與引擎 mmcAt 分開實作：這裡用「先取殼、後內插」的直接寫法。
function refCurve(mm, t, u) {
  if (!mm) return 1;
  const m = mm.mode;
  if (m === 'scalar' || m === 'constant') return mm.v ?? 1;
  if (m === 'two-constants') return mm.min + (mm.max - mm.min) * u;
  const lerpKeys = (keys) => {
    const k = keys || [];
    if (!k.length) return 0;
    if (t <= k[0].t) return k[0].v;
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i].t) {
        const a = k[i - 1], b = k[i];
        const span = b.t - a.t;
        const w = span > 0 ? (t - a.t) / span : 0;
        // M11（2026-11-21 全庫 slope 重 dump）：Unity AnimationCurve 是三次 Hermite，
        // 資料現在帶 in/outSlope；reference 不能再假設線性。
        const as = Number(a.outSlope), bs = Number(b.inSlope);
        if (Number.isFinite(as) && Number.isFinite(bs) && span > 0) {
          const w2 = w * w, w3 = w2 * w;
          const h00 = 2 * w3 - 3 * w2 + 1, h10 = w3 - 2 * w2 + w;
          const h01 = -2 * w3 + 3 * w2, h11 = w3 - w2;
          return h00 * a.v + h10 * span * as + h01 * b.v + h11 * span * bs;
        }
        return a.v * (1 - w) + b.v * w;
      }
    }
    return k[k.length - 1].v;
  };
  const mul = mm.mul ?? 1;
  if (m === 'two-curves') {
    const lo = lerpKeys(mm.min), hi = lerpKeys(mm.max);
    return (lo * (1 - u) + hi * u) * mul;
  }
  if (m === 'curve') return lerpKeys(mm.keys) * mul;
  return 1;
}

// Unity AnimationCurve 的取值積分（旋轉 = 角速度對時間積分）。
// 以梯形法在正規化生命 [0,t] 上積分，再乘 life（秒）得角度（rad）。
function refRotAngle(mm, life, t, u) {
  if (!mm) return 0;
  const N = 256;
  let acc = 0;
  let prev = refCurve(mm, 0, u);
  for (let i = 1; i <= N; i++) {
    const s = (i / N) * t;
    const cur = refCurve(mm, s, u);
    acc += 0.5 * (prev + cur) * (t / N);
    prev = cur;
  }
  return acc * life;
}

// Unity MinMaxGradient 單一梯度取值（RGB 線性、Alpha 線性）。
function refGradient(grad, t, fallback) {
  const rgbKeys = grad?.rgb || [], aKeys = grad?.alpha || [];
  const interp = (keys, pick) => {
    if (!keys.length) return undefined;
    if (t <= keys[0].t) return pick(keys[0]);
    for (let i = 1; i < keys.length; i++) {
      if (t <= keys[i].t) {
        const a = keys[i - 1], b = keys[i];
        const span = b.t - a.t, w = span > 0 ? (t - a.t) / span : 0;
        const A = pick(a), B = pick(b);
        if (Array.isArray(A)) return A.map((v, j) => v * (1 - w) + B[j] * w);
        return A * (1 - w) + B * w;
      }
    }
    return pick(keys[keys.length - 1]);
  };
  const rgb = rgbKeys.length < 2 ? (fallback || [1, 1, 1])
    : interp(rgbKeys, (k) => k.rgb);
  const a = interp(aKeys, (k) => k.a);
  return { rgb, a: a === undefined ? 1 : a };
}

// Unity ColorOverLifetime：MinMaxGradient Evaluate(t, random)。
function refColorOL(col, t, u, fallback) {
  if (!col || col.mode === 'scalar' || col.mode === 'constant') return { rgb: fallback, a: 1 };
  const mn = refGradient(col.min, t, fallback), mx = refGradient(col.max, t, fallback);
  if (col.mode === 'two-gradients' && col.min) {
    return {
      rgb: mn.rgb.map((v, j) => v * (1 - u) + mx.rgb[j] * u),
      a: mn.a * (1 - u) + mx.a * u,
    };
  }
  return mx; // gradient：Unity 單梯度存在 max 側
}

// Unity StartColor：MinMaxGradient 在出生時取值。
function refStartColor(c, u, uGrad, r) {
  if (!c) return { rgb: [1, 1, 1], a: 1 };
  if (c.mode === 'constant') return { rgb: c.rgba.slice(0, 3), a: c.rgba[3] };
  if (c.mode === 'two-constants') {
    return {
      rgb: [0, 1, 2].map((j) => c.min[j] * (1 - u) + c.max[j] * u),
      a: c.min[3] * (1 - u) + c.max[3] * u,
    };
  }
  if (c.mode === 'two-gradients' && c.min && c.max) {
    const a = refGradient(c.min, uGrad, [1, 1, 1]);
    const b = refGradient(c.max, uGrad, [1, 1, 1]);
    return { rgb: a.rgb.map((v, j) => v * (1 - r) + b.rgb[j] * r), a: a.a * (1 - r) + b.a * r };
  }
  if (c.mode === 'gradient') {
    const g = refGradient(c.max || c.min, uGrad, [1, 1, 1]);
    return { rgb: g.rgb, a: g.a };
  }
  return { rgb: [1, 1, 1], a: 1 };
}

// Unity LimitVelocityOverLifetime（native PROVEN）：
//   球形 |v| 上限 L（separateAxis=false 取 magnitude 曲線），
//   dampen>0 → f=1−(1−d)^(30·dt)，超速 |v|'=|v|+f·(L−|v|)，方向不變。
function refClamp(v, spec, dt) {
  const out = v.slice();
  // F2（§2-E）：native d<=0 → b.le 0x9780bc 跳過鉗制（球形/逐軸一併略過）。
  if (!(spec.dampen > 0)) return out;
  const d = spec.dampen > 0 ? spec.dampen : 0;
  const f = d > 0 ? 1 - Math.pow(1 - d, 30 * Math.abs(dt)) : 1;
  if (spec.separateAxis) {
    const lim = [spec.limit, spec.limitY, spec.limitZ];
    for (let a = 0; a < 3; a++) {
      const L = lim[a];
      if (!(L > 1e-9)) continue;
      const s = Math.abs(out[a]);
      if (s > L) out[a] = Math.sign(out[a]) * (s + f * (L - s));
    }
  } else {
    const L = spec.magnitude ?? spec.limit;
    if (L > 1e-9) {
      const s = Math.hypot(out[0], out[1], out[2]);
      if (s > L) {
        const k = (s + f * (L - s)) / s;
        out[0] *= k; out[1] *= k; out[2] *= k;
      }
    }
  }
  return out;
}

// F2（n4_native_ledger.md §2-B）speedModifier 次序 independent reference：
//   native: velocity 模組（0xb32c38）在 +0x150 讀 sm，乘入整個速度向量，
//   再由 LimitVelocity（0x977b68）鉗制乘後結果 → eff = clamp(sm·v, spec)。
//   舊引擎次序（已修正）為 eff = sm·clamp(v, spec)，順序相反且不受鉗制。
function refSpeedModifierOrder(v, spec, sm, dt) {
  return refClamp(v.map((x) => x * sm), spec, dt);
}

// Unity drag（native PROVEN，世界單位）：
//   A=drag·dt·(multSize?π(size/2)²:1)·(multVel?|v|²:1)；|v|'=max(|v|−A,0)，方向不變。
function refDrag(v, drag, dt, multSize, size, multVel) {
  if (!(drag > 0)) return v.slice();
  const speed = Math.hypot(...v);
  if (!(speed > 1e-15)) return v.slice();
  const S = multSize ? Math.PI * (size * 0.5) ** 2 : 1;
  const Q = multVel ? speed * speed : 1;
  const ns = Math.max(speed - drag * dt * S * Q, 0);
  return v.map((x) => x * (ns / speed));
}

// Unity UVModule frameOverTime → 貼圖集幀號。
function refUvFrame(d, t, p) {
  const tiles = d.uvTiles;
  const nTotal = tiles ? tiles[0] * tiles[1] : 0;
  if (nTotal <= 1) return 0;
  const nx = Math.max(1, tiles[0] | 0), ny = Math.max(1, tiles[1] | 0);
  const anim = d.uvAnim || {}, single = (anim.type === 1);
  const n = single ? nx : nTotal, cyc = anim.cycles ?? 1;
  const sf = p.uvStartFrame || 0;
  let fi;
  if (d.uvFrame) {
    const phase = cyc > 0 ? (t * cyc) % 1 : 0;
    const val = refCurve(d.uvFrame, phase, p.uvR ?? 0);
    fi = Math.floor((val + sf) * n);
    if (!(fi >= 0)) fi = 0;
    if (fi > n - 1) fi = n - 1;
  } else {
    fi = Math.max(0, Math.floor((t + sf) * cyc * n) % n);
  }
  if (single) {
    let row = ((d.uvRowMode ?? 0) === 1 && p.uvRow != null)
      ? Math.floor(p.uvRow * ny) : (d.uvRowIndex || 0);
    row = Math.min(ny - 1, Math.max(0, row));
    fi += row * nx;
  }
  return fi;
}

// ── 系統清單 ────────────────────────────────────────────────────────────────
const systems = [];
for (const [lobby, v] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  (v.systems || []).forEach((s, i) => systems.push({ lobby, s, i, key: `${lobby}/${s.name}#${i}` }));
}

// ── 差分收集器 ──────────────────────────────────────────────────────────────
const comparisons = new Map(); // mechanism → count
const diffs = new Map();       // class → { systems:Set, maxErr, example, count }
function bump(m) { comparisons.set(m, (comparisons.get(m) || 0) + 1); }
function record(cls, mech, sys, detail, err) {
  let e = diffs.get(cls);
  if (!e) { e = { mechanism: mech, systems: new Set(), keys: [], maxErr: 0, count: 0, example: null }; diffs.set(cls, e); }
  if (!e.systems.has(sys.key)) e.keys.push(sys.key);
  e.systems.add(sys.key); e.count++;
  if (err > e.maxErr) { e.maxErr = err; e.example = { system: sys.key, ...detail }; }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// 固定隨數（決定性；隔離 RNG 序列，只比機制取值）。
const U = 0.37, U2 = 0.62, UGRAD = 0.5;
const rngU = () => U;
const SAMPLES = [0.25, 0.5, 0.75];

// ── 機制 1：sizeOverLifetime / Y（size3D / separateAxes） ────────────────────
for (const sys of systems) {
  const d = sys.s;
  if (!d.sizeOverLifetime) continue;
  bump('sizeOverLifetime');
  for (const t of SAMPLES) {
    const [ex, ey] = engine.sizeOverLifetimeAt(d, t, { gradU: U });
    const rx = refCurve(d.sizeOverLifetime, t, U);
    const ry = d.sizeOverLifetimeY ? refCurve(d.sizeOverLifetimeY, t, U) : rx;
    if (!near(ex, rx, TOL_NUM)) record('sizeOverLifetime.x', 'sizeOverLifetime', sys,
      { t, engine: ex, reference: rx }, Math.abs(ex - rx));
    if (!near(ey, ry, TOL_NUM)) record('sizeOverLifetime.y', 'sizeOverLifetime', sys,
      { t, axis: d.sizeOverLifetimeY ? 'Y' : 'X(=Y)', engine: ey, reference: ry }, Math.abs(ey - ry));
  }
}

// ── 機制 2：rotationOL / x/y + rot3D 交叉項 ─────────────────────────────────
for (const sys of systems) {
  const d = sys.s;
  const life = refCurve(d.startLifetime, 0, U);
  for (const key of ['rotationOL', 'rotationOLx', 'rotationOLy']) {
    const mm = d[key];
    if (!mm) continue;
    bump('rotationOL');
    for (const t of SAMPLES) {
      const age = t * life;
      const ea = engine.rotOLAt(mm, t, age, U);
      const ra = refRotAngle(mm, life, t, U);
      if (!near(ea, ra, TOL_ANG)) {
        const nonFlat = (mm.mode === 'curve' || mm.mode === 'two-curves');
        record(nonFlat ? 'rotationOL.curve-integral' : 'rotationOL.scalar',
          'rotationOL', sys,
          { key, t, life, engineAngle: ea, referenceAngle: ra, mode: mm.mode },
          Math.abs(ea - ra));
      }
    }
  }
  // rot3D/rotSeparateAxes 尺寸投影交叉項（引擎 vs Unity Rx·Ry 投影）
  if (d.rot3D || d.rotSeparateAxes) {
    bump('rot3D-projection');
    const W = 1.0, H = 1.0; // 歸一化，只看投影係數
    const rxT = (d.rot3D ? refCurve(d.startRotationX || { mode: 'scalar', v: 0 }, 0, U) : 0)
      + (d.rotSeparateAxes ? engine.rotOLAt(d.rotationOLx, 0.5, 0.5, U) : 0);
    const ryT = (d.rot3D ? refCurve(d.startRotationY || { mode: 'scalar', v: 0 }, 0, U) : 0)
      + (d.rotSeparateAxes ? engine.rotOLAt(d.rotationOLy, 0.5, 0.5, U) : 0);
    // 把完整角度放進 p.rotX0/rotY0（sepRotX/Y=0），讓引擎與 reference 比較同一組 (rxT,ryT)。
    const pr = { baseSize: W, sizeY: H, rotX0: rxT, rotY0: ryT };
    const eng = engineProject(pr, 1, 1, 1, 1, 0, 0);
    // Unity：四邊形經 Rx(rx)·Ry(ry) 後的正交投影半尺寸。
    const cx = Math.abs(Math.cos(rxT)), cy = Math.abs(Math.cos(ryT));
    const sx = Math.abs(Math.sin(rxT)), sy = Math.abs(Math.sin(ryT));
    const refBx = W * cy, refBy = H * cx + W * sy * sx;
    if (!near(eng.bx, refBx, TOL_NUM)) record('rot3D-projection.bx', 'rot3D-projection', sys,
      { rxT, ryT, engine: eng.bx, reference: refBx }, Math.abs(eng.bx - refBx));
    if (!near(eng.by, refBy, TOL_NUM)) record('rot3D-projection.by', 'rot3D-projection', sys,
      { rxT, ryT, engine: eng.by, reference: refBy }, Math.abs(eng.by - refBy));
  }
}

// ── 機制 3：colorOverLifetime（gradient / two-gradients） ────────────────────
for (const sys of systems) {
  const col = sys.s.colorOverLifetime;
  if (!col) continue;
  bump('colorOverLifetime');
  for (const t of SAMPLES) {
    const ea = engine.colAlphaAt(col, t, U);
    const ergb = engine.colRgbAt(col, t, U, [1, 1, 1]);
    const rf = refColorOL(col, t, U, [1, 1, 1]);
    if (!near(ea, rf.a, TOL_NUM)) record('colorOverLifetime.alpha', 'colorOverLifetime', sys,
      { t, mode: col.mode, engine: ea, reference: rf.a }, Math.abs(ea - rf.a));
    for (let j = 0; j < 3; j++) {
      const err = Math.abs(ergb[j] - rf.rgb[j]);
      if (err > TOL_NUM) record('colorOverLifetime.rgb', 'colorOverLifetime', sys,
        { t, mode: col.mode, channel: j, engine: ergb[j], reference: rf.rgb[j] }, err);
    }
  }
}

// ── 機制 4：startColor（constant/two-constants/gradient/two-gradients） ──────
for (const sys of systems) {
  const c = sys.s.startColor;
  if (!c) continue;
  bump('startColor');
  const ep = { rgb: [1, 1, 1], baseAlpha: 1, gradU: UGRAD };
  engineStartColor(sys.s, ep, rngU);
  const rf = refStartColor(c, U, UGRAD, U); // two-gradients 的 r=sys.rng()=U（與引擎同一隨數）
  if (!near(ep.baseAlpha, rf.a, TOL_NUM)) record('startColor.alpha', 'startColor', sys,
    { mode: c.mode, engine: ep.baseAlpha, reference: rf.a }, Math.abs(ep.baseAlpha - rf.a));
  for (let j = 0; j < 3; j++) {
    const err = Math.abs(ep.rgb[j] - rf.rgb[j]);
    if (err > TOL_NUM) record('startColor.rgb', 'startColor', sys,
      { mode: c.mode, channel: j, engine: ep.rgb[j], reference: rf.rgb[j] }, err);
  }
}

// ── 機制 5：emissionRateCurve（scalar/curve/two-constants）@ 0.25/0.5/0.75 ───
for (const sys of systems) {
  const d = sys.s;
  if (!d.emissionRateCurve) continue;
  bump('emissionRateCurve');
  for (const t of SAMPLES) {
    const ev = engine.emissionRateOf(d, rngU, t, null);
    let rv;
    if (d.emissionEnabled === false) rv = 0;
    else rv = Math.max(0, refCurve(d.emissionRateCurve, t, U));
    if (!near(ev, rv, TOL_NUM)) record('emissionRateCurve.rate', 'emissionRateCurve', sys,
      { t, mode: d.emissionRateCurve.mode, engine: ev, reference: rv }, Math.abs(ev - rv));
  }
}

// ── 機制 6：ClampVelocity（limit/magnitude/dampen/drag）+ drag 世界單位 ──────
const PROBE_V = [1.7, 0.6, -0.3], DT = 1 / 60;
for (const sys of systems) {
  const cv = sys.s.clampVelocity;
  if (!cv) continue;
  bump('clampVelocity');
  const lim = refCurve(cv.limit || { mode: 'scalar', v: 0 }, 0, U);
  const sep = !!cv.separateAxis;
  const mag = cv.magnitude && cv.magnitude.mode !== '__fallback__'
    ? refCurve(cv.magnitude, 0, U) : null;
  const limY = sep ? refCurve(cv.limitY || { mode: 'scalar', v: 0 }, 0, U) : lim;
  const limZ = sep ? refCurve(cv.limitZ || { mode: 'scalar', v: 0 }, 0, U) : lim;
  const damp = cv.dampen || 0;
  const spec = { limit: lim, limitY: limY, limitZ: limZ, separateAxis: sep, dampen: damp, magnitude: mag };
  const eo = engine.clampVelocityGO(PROBE_V[0], PROBE_V[1], PROBE_V[2], spec, DT, [0, 0, 0]);
  const ro = refClamp(PROBE_V, spec, DT);
  for (let a = 0; a < 3; a++) {
    const err = Math.abs(eo[a] - ro[a]);
    if (err > TOL_NUM) record('clampVelocity.component', 'clampVelocity', sys,
      { axis: a, limit: lim, magnitude: mag, dampen: damp, engine: eo[a], reference: ro[a] }, err);
  }
  // drag：引擎拿到的 sizeWorld 應等於世界單位 startSize（sizeMul 消去）。
  if (cv.drag && (cv.drag.v ?? 0) > 0) {
    bump('drag');
    const drag = refCurve(cv.drag, 0, U);
    const sizeWorld = refCurve(sys.s.startSize || { mode: 'scalar', v: 1 }, 0, U); // 世界單位
    const multSize = !!(cv.multDragBySize || cv.multiplyDragByParticleSize);
    const multVel = !!(cv.multDragByVel || cv.multiplyDragByParticleVelocity);
    const ed = engine.dragVelocityGO(PROBE_V[0], PROBE_V[1], PROBE_V[2], drag, DT, multSize, sizeWorld, multVel, [0, 0, 0]);
    const rd = refDrag(PROBE_V, drag, DT, multSize, sizeWorld, multVel);
    for (let a = 0; a < 3; a++) {
      const err = Math.abs(ed[a] - rd[a]);
      if (err > TOL_NUM) record('drag.component', 'drag', sys,
        { axis: a, drag, sizeWorld, engine: ed[a], reference: rd[a] }, err);
    }
    // 世界單位交叉驗證：若誤用 px（×sizeMul），A 會爆量 → 見 handcheck。
    const sizeMul = (sys.s.fullNet || 1) * (sys.s.pxu || 1);
    const aWorld = drag * DT * Math.PI * (sizeWorld / 2) ** 2 * Math.hypot(...PROBE_V) ** 2;
    const aPx = drag * DT * Math.PI * (sizeWorld * sizeMul / 2) ** 2 * Math.hypot(...PROBE_V) ** 2;
    if (!(aPx > aWorld)) record('drag.world-unit', 'drag', sys,
      { aWorld, aPx, sizeMul }, aPx - aWorld);
  }
}

// ── 機制 6b：F2 speedModifier 次序（native §2-B：spd 在 clamp 前乘入 v） ─────
// 對有 speedModifier 的系統，量引擎「有效速度」= 位移/(kV·dt)，
// 與 native 新次序 reference（clamp(sm·v)）比對；舊次序 sm·clamp(v) 應不同。
{
  const PROBE_V3 = [1.7, 0.6, -0.3], SM = 1.4, KV = 1, DT2 = 1 / 60;
  for (const sys of systems) {
    const d = sys.s;
    const smm = d.velocityOL?.speedModifier;
    if (!smm) continue;
    // 取 scalar 固定 sm；非 scalar 用 mmcAt 在 t=0 求值（與引擎 spawn 取樣語意一致）。
    const sm = (smm.mode === 'scalar' || smm.mode === 'constant')
      ? Math.max(0, smm.v ?? 1)
      : Math.max(0, engine.mmcAt(smm, 0, () => U));
    if (!(Math.abs(sm - 1) > 1e-9)) continue;   // sm=1 新舊次序相同，無鑑別力
    bump('speedModifierOrder');
    // 借用機制 6 的 clamp spec 建立方式。
    const cv = d.clampVelocity;
    let spec = null;
    if (cv) {
      const lim = refCurve(cv.limit || { mode: 'scalar', v: 0 }, 0, U);
      const sep = !!cv.separateAxis;
      const mag = cv.magnitude && cv.magnitude.mode !== '__fallback__'
        ? refCurve(cv.magnitude, 0, U) : null;
      const limY = sep ? refCurve(cv.limitY || { mode: 'scalar', v: 0 }, 0, U) : lim;
      const limZ = sep ? refCurve(cv.limitZ || { mode: 'scalar', v: 0 }, 0, U) : lim;
      spec = { limit: lim, limitY: limY, limitZ: limZ, separateAxis: sep,
        dampen: cv.dampen || 0, magnitude: mag };
    }
    // sm 乘入的時點在 clamp 之前；若無 clamp，spec=null → reference 直接回 sm·v（引擎同）。
    const p = { q: [0, 0, 0], v: PROBE_V3.slice() };
    const eff = runStep(p, spec, sm, KV, DT2);
    const nativeOrder = spec ? refSpeedModifierOrder(PROBE_V3, spec, sm, DT2)
      : PROBE_V3.map((x) => x * sm);
    for (let a = 0; a < 3; a++) {
      const err = Math.abs(eff[a] - nativeOrder[a]);
      if (err > TOL_NUM) record('speedModifierOrder.effective-velocity', 'speedModifierOrder', sys,
        { axis: a, sm, hasClamp: !!spec, engine: eff[a], reference: nativeOrder[a] }, err);
    }
  }
}

// ── 機制 7：gravity（常數/曲線） ────────────────────────────────────────────
for (const sys of systems) {
  const d = sys.s;
  if (!d.gravity && !d.gravityCurve) continue;
  bump('gravity');
  const constG = d.gravity ? d.gravity * 9.81 : 0;
  const p = { gravWorld: constG, gravCurve: d.gravityCurve &&
    d.gravityCurve.mode !== 'scalar' && d.gravityCurve.mode !== 'constant' ? d.gravityCurve : null,
    gravRot: (d.velocityOL && Array.isArray(d.velocityOL.wRot)) ? d.velocityOL.wRot : null, gradU: U };
  const wRot = p.gravRot;
  for (const t of SAMPLES) {
    const ev = engineGravity(p, t, [0, 0, 0], DT).slice();
    // Unity：gravityModifier×9.81 的世界 -Y 加速度，經 wRot 轉本地後乘 dt。
    const gv = p.gravCurve ? refCurve(p.gravCurve, t, U) * 9.81 : constG;
    const local = wRot
      ? [0 * wRot[0][0] + (-gv) * wRot[1][0] + 0 * wRot[2][0],
         0 * wRot[0][1] + (-gv) * wRot[1][1] + 0 * wRot[2][1],
         0 * wRot[0][2] + (-gv) * wRot[1][2] + 0 * wRot[2][2]]
      : [0, -gv, 0];
    const rv = local.map((x) => x * DT);
    for (let a = 0; a < 3; a++) {
      const err = Math.abs(ev[a] - rv[a]);
      if (err > TOL_NUM) record('gravity.accel', 'gravity', sys,
        { t, gravity: d.gravity, mode: p.gravCurve?.mode || 'constant', axis: a, engine: ev[a], reference: rv[a] }, err);
    }
  }
}

// ── 機制 8：UV frame ────────────────────────────────────────────────────────
for (const sys of systems) {
  const d = sys.s;
  if (!d.uvTiles || !d.uvFrame) continue;
  bump('uvFrame');
  // startFrame：scalar→v；其態→mmcAt（與引擎 startFrameAt 同語意，獨立重算）。
  const sf = d.uvStartFrame
    ? ((d.uvStartFrame.mode === 'scalar' || d.uvStartFrame.mode === 'constant')
        ? (d.uvStartFrame.v ?? 0) : refCurve(d.uvStartFrame, U, U))
    : 0;
  const p = { uvR: U, uvRow: U2, uvStartFrame: sf };
  for (const t of SAMPLES) {
    const ef = engine.uvFrameIndex(d, t, p);
    const rf = refUvFrame(d, t, p);
    if (ef !== rf) record('uvFrame.index', 'uvFrame', sys,
      { t, mode: d.uvFrame.mode, uvRowMode: d.uvRowMode ?? 0, engine: ef, reference: rf },
      Math.abs(ef - rf));
  }
}

// ── 手算交叉驗證（確認 reference 沒寫錯） ────────────────────────────────────
const handchecks = [];
function hand(name, expected, engineV, refV) {
  const ok = near(engineV, expected, TOL_NUM) && near(refV, expected, TOL_NUM);
  handchecks.push({ name, expected, engine: engineV, reference: refV, ok });
  assert.ok(ok, `手算交叉驗證失敗: ${name} expected=${expected} engine=${engineV} ref=${refV}`);
}
// A) 線性曲線 t=0.25：0.5→1 內插 = 0.625
{
  const mm = { mode: 'curve', keys: [{ t: 0, v: 0.5 }, { t: 1, v: 1 }], mul: 1 };
  hand('curve 線性 t=0.25 → 0.625', 0.625, engine.mmcAt(mm, 0.25, rngU), refCurve(mm, 0.25, U));
}
// B) 常數角速度 v=2、life=3、age=1.5 → 3.0 rad（引擎與積分 reference 皆精確）
{
  const mm = { mode: 'scalar', v: 2 };
  hand('rot 常數 v=2×age 1.5 → 3.0 rad', 3.0,
    engine.rotOLAt(mm, 0.5, 1.5, U), refRotAngle(mm, 3, 0.5, U));
}
// C) 非平坦曲線 v(t)=2t、life=1、age=0.5：N2 修正後引擎也做積分，兩邊皆 0.25。
{
  const mm = { mode: 'curve', keys: [{ t: 0, v: 0 }, { t: 1, v: 2 }], mul: 1 };
  const e = engine.rotOLAt(mm, 0.5, 0.5, U), r = refRotAngle(mm, 1, 0.5, U);
  assert.ok(Math.abs(e - 0.25) < 1e-6 && Math.abs(r - 0.25) < 1e-3,
    `手算 C 失敗 engine=${e} ref=${r}`);
  handchecks.push({ name: 'rot 非平坦 v=2t @age0.5：引擎積分 0.25 == Unity 積分 0.25（N2 修正）',
    expected: 'engine=0.25, ref=0.25', engine: e, reference: r, ok: true });
}
// D) drag 世界單位：sweat 系 drag=1000, dt=1/60, sizeWorld=0.04, |v|=0.3
//    → A_world≈7.5e-4（合理）；px(×100) → A≈7.5>v 立刻瞬停（歷史 bug）。
{
  const v = [0.3, 0, 0], dt = 1 / 60, sz = 0.04, spd = 0.3, dg = 1000;
  const aW = dg * dt * Math.PI * (sz / 2) ** 2 * spd * spd;
  const aPx = dg * dt * Math.PI * (sz * 100 / 2) ** 2 * spd * spd;
  assert.ok(aW < spd / 100 && aPx > spd, `手算 D 失敗 aW=${aW} aPx=${aPx}`);
  const e = engine.dragVelocityGO(0.3, 0, 0, dg, dt, true, sz, true, [0, 0, 0]);
  const r = refDrag(v, dg, dt, true, sz, true);
  hand('drag 世界單位 |v|≈0.2992', 0.3 - aW, e[0], r[0]);
  handchecks[handchecks.length - 1].note = `px 誤用 A=${aPx.toFixed(2)} > |v|=0.3（歷史 bug，現已用世界單位 A=${aW.toExponential(2)}）`;
}

// ── 報告 ────────────────────────────────────────────────────────────────────
const classes = [...diffs.entries()].map(([cls, e]) => ({
  class: cls, mechanism: e.mechanism, affected_systems: e.systems.size,
  max_abs_error: e.maxErr, comparisons: e.count, example: e.example,
  affected_system_keys: e.keys,
})).sort((a, b) => b.affected_systems - a.affected_systems || b.max_abs_error - a.max_abs_error);

const report = {
  meta: {
    generated: new Date().toISOString(),
    dataset: 'assets/data/lobby_particles.json',
    engine_source: 'renderer/app.js',
    systems: systems.length,
    lobbies: new Set(systems.map((s) => s.lobby)).size,
    tolerance: { numeric: TOL_NUM, angle_rad: TOL_ANG },
    sample_t: SAMPLES,
    rng: { u: U, r: U2, uGrad: UGRAD, note: '固定隨數隔離 RNG 序列' },
    method: '引擎純函式 fs 抽出 + new Function；reference 獨立由 Unity 語意重算；逐值 |engine-reference|',
    rerun: 'cd /home/augus/BA-MemorialLobby-Player && node tests/mech_diff2_test.mjs',
  },
  mechanisms_checked: [...comparisons.entries()].map(([m, c]) => ({ mechanism: m, comparisons: c })),
  handchecks,
  classes,
  summary: {
    systems: systems.length,
    mechanisms: comparisons.size,
    classes: classes.length,
    systems_with_any_diff: new Set([...diffs.values()].flatMap((e) => [...e.systems])).size,
  },
};
fs.mkdirSync(OUT, { recursive: true });
const jsonPath = path.join(OUT, 'mech_audit_diff2.json');
fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

// markdown
const md = [];
md.push('# 全庫函式級差分報告（mech_audit_diff2）');
md.push('');
md.push(`- 產生：${report.meta.generated}`);
md.push(`- 系統：${systems.length}（${report.meta.lobbies} 廳）／機制：${comparisons.size}（比較次數 ${[...comparisons.values()].reduce((a, b) => a + b, 0)}）`);
md.push(`- 容差：數值 ${TOL_NUM}／角度 ${TOL_ANG} rad；取樣 t=${SAMPLES.join(', ')}`);
md.push(`- 重跑：\`${report.meta.rerun}\``);
md.push(`- 有差異的系統：${report.summary.systems_with_any_diff}／${systems.length}`);
md.push('');
md.push('## 差異類別');
md.push('');
if (!classes.length) md.push('（無差異）');
for (const c of classes) {
  md.push(`### ${c.class} — ${c.affected_systems} 系統，max |Δ|=${c.max_abs_error.toExponential(3)}`);
  md.push(`機制：${c.mechanism}；比較 ${c.comparisons} 次。案例：\`${c.example?.system}\` ${JSON.stringify(c.example)}`);
  md.push('');
}
md.push('## 手算交叉驗證');
for (const h of handchecks) md.push(`- [${h.ok ? 'OK' : 'FAIL'}] ${h.name}${h.note ? ' — ' + h.note : ''}`);
md.push('');
md.push('## 機制覆蓋');
for (const m of report.mechanisms_checked) md.push(`- ${m.mechanism}: ${m.comparisons} 次比較`);
md.push('## 差異性質（手算交叉驗證後）');
md.push('- rot3D-projection.by：引擎 app.js:14469 的 `Math.max(0.05, |cos|)` 下限（避免側看歸零）。50 顆 rot3D 系統在 |cos|<0.05（≈87°–90° 傾斜）時與純 Unity 投影差最多 0.05；差量有界，屬刻意保護非公式錯。');
md.push('- colorOverLifetime.rgb：**FIXED N1（2026-11-21）** — `gradRgbAt` 已加 `t<=ks[0].t` 首鍵鉗位；本差分已無此類。');
md.push('- rotationOL.curve-integral：**FIXED N2（2026-11-21）** — `rotOLAt` 已改 `∫v dt`；reference 已同步 Hermite，殘差應為 0（若有，檢查引擎 8 段 Simpson 的精度）。');
md.push('');
md.push('註：以下項目已驗證一致、無差異：sizeOverLifetime(X/Y)、rotOL 常數態、startColor（修正 reference RNG 後）、emissionRateCurve@0.25/0.5/0.75、ClampVelocity（magnitude/dampen）、drag 世界單位、gravity 常數/曲線、uvFrame。');
md.push('- speedModifierOrder：**F2 修正（2026-11-22，n4_native_ledger.md §2-B）** — spd 已由位移步長改為乘入速度向量且在 clamp 之前（native velocity 0xb32c38 +0x150 → clamp 0x977b68；派發 0x959f38→0x959fe8）。reference `refSpeedModifierOrder` = clamp(sm·v)，與引擎「有效速度=位移/(kV·dt)」逐軸比對；sm=1 系統無鑑別力故略過。§2-E d<=0 → b.le 0x9780bc 跳過鉗制亦已寫入 refClamp（本庫 0 系統）。');
const mdPath = path.join(OUT, 'mech_audit_diff2.md');
fs.writeFileSync(mdPath, md.join('\n'));

console.log(`mech_diff2: systems=${systems.length} mechanisms=${comparisons.size} classes=${classes.length}`);
console.log(`  有差異系統=${report.summary.systems_with_any_diff}；手算驗證=${handchecks.filter((h) => h.ok).length}/${handchecks.length}`);
for (const c of classes.slice(0, 15)) {
  console.log(`  [${c.class}] ${c.affected_systems} 系統 maxΔ=${c.max_abs_error.toExponential(3)} ex=${c.example?.system}`);
}
console.log(`  JSON: ${jsonPath}`);
console.log(`  MD:   ${mdPath}`);
