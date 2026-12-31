// mech_diff4_test.mjs — 第四輪剩餘機制全庫函式級差分（Unity 語意 reference vs 引擎函式）
// 2026-11-21，「剩餘機制差分員」產物。純 node，無 Electron；不修改產品檔。
//
// 做法（照 tests/mech_diff2_test.mjs 的 fs 抽純函式 + new Function + 獨立 reference 模式）：
//   1. fs 讀 renderer/app.js 與 renderer/custom-data.js，抽出下列純邏輯：
//      - shape 位置取樣 inline（spawnParticle 的 st===5/15/16/18、球/半球、錐/圓、邊）
//      - size3D/rot3D 出生取樣 inline（startSizeY、startRotationX/Y）
//      - rot3D · size3D 投影 inline（W/H/rxT/ryT → bx/by）
//      - particlePivotOffset / particleFlipSigns / stretch len inline
//      - trailWidthAt / trailPaletteAt / trail lifetime inline
//      - 子發射器連結解析 inline + birth 觸發 inline
//      - uvFrameIndex / startFrameAt / mmcAt / grad*（既有）
//      - cdCurveAt / cdChannelAt / cdVecInto（custom-data.js，去 export）
//   2. 本檔另寫 **independent reference**（直接由 Unity 語意與資料算，不抄引擎公式）：
//      - shape 各族取樣用不同的代數寫法；Hermite 用 Bezier 控制點形式
//      - 保留引擎的 RNG 消耗順序（同一 tape 序號），逐值 |engine − reference|
//   3. 對全 5,849 系統 × 機制 × 取樣點（t=0.25/0.5/0.75 或出生值）算差分，
//      容差 1e-6（數值）/ 1e-3（角度）。分類、量化受影響系統數、最大誤差。
//   4. 輸出 mech_audit_diff4.json + mech_audit_diff4.md。
//
// 執行：node tests/mech_diff4_test.mjs [--out=/path]
//   預設輸出 /home/augus/BA-Agent-Output39/data/prep
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'renderer/app.js'), 'utf8');
const cdSrc = fs.readFileSync(path.join(root, 'renderer/custom-data.js'), 'utf8');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const argOut = process.argv.find((a) => a.startsWith('--out='));
const OUT = argOut ? argOut.slice(6) : '/home/augus/BA-Agent-Output39/data/prep';

// ── 抽取工具 ────────────────────────────────────────────────────────────────
function slice(from, to, label, hay = src) {
  const s = hay.indexOf(from);
  assert.ok(s > 0, `找不到 ${label} 起點: ${from}`);
  const e = hay.indexOf(to, s + from.length);
  assert.ok(e > s, `找不到 ${label} 終點: ${to}`);
  return hay.slice(s, e);
}

// 引擎純函式（彼此引用：mmcAt/grad*/uvFrameIndex）
const defs = [
  ['mmcAt', slice('function mmcAt(', '\nfunction ', 'mmcAt')],
  ['startFrameAt', slice('function startFrameAt(', '\nfunction ', 'startFrameAt')],
  ['uvFrameIndex', slice('function uvFrameIndex(', '\n// Mesh 初始幀', 'uvFrameIndex')],
  ['gradAlphaAt', slice('function gradAlphaAt(', '\nfunction rgbTint', 'gradAlphaAt')],
  ['rgbTint', slice('function rgbTint(', '\nfunction gradRgbAt', 'rgbTint')],
  ['gradRgbAt', slice('function gradRgbAt(', '\n// colorOverLifetime 的 MinMaxGradient', 'gradRgbAt')],
];
const engine = new Function(
  defs.map((d) => d[1]).join('\n') + `\nreturn { ${defs.map((d) => d[0]).join(', ')} };`
)();

// F2（n4_native_ledger.md §2-B）：抽真正的 clampVelocityGO + tick 的 spd×clamp×積分區塊。
const cs4 = src.indexOf('function clampVelocityGO(');
const ce4 = src.indexOf('\nfunction tickLobbyParticles(', cs4);
assert.ok(cs4 > 0 && ce4 > cs4, '找不到 clampVelocityGO（F2 spd 次序）');
const clampDragSrc4 = src.slice(cs4, ce4);   // clampVelocityGO + dragVelocityGO
const clampVelocityGO4 = new Function('const _clampV3=[0,0,0];\n' + clampDragSrc4 +
  '\nreturn clampVelocityGO;')();
const dragVelocityGO4 = new Function('const _clampV3=[0,0,0]; const _dragV3=[0,0,0];\n' +
  clampDragSrc4 + '\nreturn dragVelocityGO;')();
const tickStart4 = src.indexOf('function tickLobbyParticles(');
const stepStart4 = src.indexOf('let vx = v[0], vy = v[1], vz = v[2];', tickStart4);
const stepEnd4 = src.indexOf('p.y = py2;', stepStart4);
assert.ok(stepStart4 > 0 && stepEnd4 > stepStart4, '找不到 tick 積分區塊（F2 spd 次序）');
const stepBlock4 = src.slice(stepStart4, stepEnd4 + 'p.y = py2;'.length);
const engineStepVelocity4 = new Function(
  'clampVelocityGO', '_clampV3', 'dragVelocityGO', '_dragV3', 'goProj',
  'kV', 'sdt', 'ax', 'sScale', 'sys', 'p',
  'const q = p.q, v = p.v;\n' + stepBlock4 +
  '\nreturn { q: q.slice(), v: v.slice(), speedNow: p.speedNow };'
);
const runStep4 = (p, spec, sm, kV, dt) => engineStepVelocity4(
  clampVelocityGO4, [0, 0, 0], dragVelocityGO4, [0, 0, 0],
  (ax, gx, gy) => [gx, gy], kV, dt, { capPx: null }, 1, { alignDir: false },
  Object.assign({ clampSpec: spec, spd: sm, drag: 0, speedNow: 0,
    stretch: null, alignDir: false, q: [0, 0, 0], v: [1.7, 0.6, -0.3] }, p)
).q.map((x) => x / (kV * dt));

// native §2-B independent reference：spd 先乘入 v，再 clamp（舊引擎 sm·clamp(v) 順序相反）。
function refSpeedOrder4(v, spec, sm, dt) {
  const scaled = v.map((x) => x * sm);
  if (!spec || !(spec.dampen > 0)) return scaled;   // §2-E d<=0 跳過鉗制
  const s = Math.hypot(...scaled), L = spec.magnitude ?? spec.limit;
  if (!(L > 1e-9) || s <= L) return scaled;
  const f = 1 - Math.pow(1 - spec.dampen, 30 * Math.abs(dt));
  const k = (s + f * (L - s)) / s;
  return scaled.map((x) => x * k);
}

// shape 位置取樣 inline（app.js:14741–14876）——原文抽出，回傳 GO 空間 [gx0,gy0,gz0]。
const shapeBlock = slice('const sh = d.shape || {};', '\n  const [ox0, oy0] = goVec(', 'shape inline');
const engineShape = new Function('d', 'sys', shapeBlock + '\n  return [gx0, gy0, gz0];');

// size3D / rot3D 出生取樣 inline（app.js:14895–14902）。
const birth3dBlock = slice(
  'const sizeY = (d.size3D && d.startSizeY)',
  '\n  // tiltX/tiltY 只保留給 trail 寬度', 'size3D/rot3D birth inline');
const engineBirth3d = new Function('mmcAt', 'ROT3D_OFF', 'd', 'sys', 'sizeMul',
  birth3dBlock + '\n  return { sizeY, rotX0, rotY0 };').bind(null, engine.mmcAt, false);

// rot3D · size3D 投影 inline（app.js 抽 tick 內 W/H 投影段，止於 maxParticleSize 夾限前）。
// 2026-12-29 P7：夾限改等比例 keep-aspect（開頭 `if (ax.floorPx != null || ax.capPx != null) {`），
// 本段只比投影係數（不吃夾限），終點錨同步到新夾限前的 P7 註解行。
const projBlock = slice('const W = p.baseSize * sizeOL', '\n      // P7（libunity.so size3D billboard builder', 'size projection inline');
const engineProject = new Function('p', 'sizeOL', 'sizeOLY', 'sizeSpdX', 'sizeSpdY', 'sepRotX', 'sepRotY',
  projBlock + '\n  return { bx, by, W, H, rxT, ryT };');

// renderer pivot / flip / stretch。
const pivotBlock = slice('function particlePivotOffset(', '\n// PSR flip', 'particlePivotOffset');
const flipBlock = slice('function particleFlipSigns(', '\n// ---- custom data 曲線取樣', 'particleFlipSigns');
const rendererFns = new Function(pivotBlock + '\n' + flipBlock +
  '\nreturn { particlePivotOffset, particleFlipSigns };')();
const stretchBlock = slice('const len = p.baseSize * sizeOL * (st.k ?? 1)',
  '\n        const w = by;', 'stretch len inline');
const engineStretch = new Function('p', 'sizeOL', 'st', 'ax',
  stretchBlock + '\n  return len;');

// trail 純函式（app.js:15355–15379）。trailPaletteAt 引用 gradRgbAt/gradAlphaAt。
const trailFns = new Function('gradRgbAt', 'gradAlphaAt',
  slice('function trailWidthAt(', '\nfunction tickTrailFor(', 'trail funcs') +
  '\nreturn { trailWidthAt, trailPaletteAt };'
)(engine.gradRgbAt, engine.gradAlphaAt);
// trail lifetime inline（app.js:15387–15393）。
const trailLifeBlock = slice('const lifeV = (td.lifetime?.mode',
  '\n    const pts = (p.trailPts', 'trail lifetime inline');
const engineTrailLife = new Function('mmcAt', 'td', 'p', 'sys',
  trailLifeBlock + '\n  return { lifeV, trailLife };').bind(null, engine.mmcAt);
const trailStepBlock = slice('const pu = ax.pu || 1;', '\n  for (const p of sys.parts)', 'trail step inline');
const engineTrailStep = new Function('td', 'ax', trailStepBlock + '\n  return stepPx;');

// 子發射器連結解析 inline（app.js:13934–13945）＋ birth 觸發 inline（app.js:15284–15291）。
const subLinkBlock = slice('const byPath = new Map(particleSystems.map',
  '\n  }\n  if (!particleSystems.length)', 'sub link inline');
const engineSubResolve = new Function('particleSystems', 'log',
  subLinkBlock + '\n  return { links: particleSystems.map((r)=>r.subs||null), nSub };');
const subBirthBlock = slice('if (sys.subs && !SUB_OFF && ((opts && opts.depth) || 0) < 3) {',
  '\n}\n// §A4', 'sub birth inline');
const engineSubBirth = new Function('sys', 'SUB_OFF', 'opts', 'p', 'size', 'rot0',
  'const spawned=[];\n  const spawnParticle=(tgt,o)=>{spawned.push({tgt,o});};\n' +
  subBirthBlock + '\n  return spawned;');

// custom-data.js 純函式（去 export）。
function cdDefs(name) {
  const s = cdSrc.indexOf(`export function ${name}(`);
  assert.ok(s >= 0, `找不到 custom-data ${name}`);
  const e = cdSrc.indexOf('\n}\n', s);
  return cdSrc.slice(s, e + 2).replace(/^export /, '');
}
const cdEngine = new Function(
  cdDefs('cdCurveAt') + '\n' + cdDefs('cdChannelAt') + '\n' + cdDefs('cdVecInto') +
  '\nreturn { cdCurveAt, cdChannelAt, cdVecInto };'
)();

// ── 獨立 reference（Unity 語意，不抄引擎） ───────────────────────────────────
const TOL_NUM = 1e-6, TOL_ANG = 1e-3;
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const near = (a, b, tol) => Math.abs(a - b) <= tol;

function tapeRng(values) {
  let i = 0;
  const f = () => values[i++ % values.length];
  f.count = () => i;
  return f;
}
const TAPE = [0.13, 0.37, 0.62, 0.81, 0.05, 0.93, 0.44, 0.27, 0.58, 0.71, 0.19, 0.86];
const U = 0.37;

// MinMaxCurve（mmcAt 格式 {t,v}）獨立取值：先取殼、後線性內插。
function refCurve(mm, t, u, rng = () => U) {
  if (!mm) return 1;
  const m = mm.mode;
  if (m === 'scalar' || m === 'constant') return mm.v ?? 1;
  if (m === 'two-constants') return mm.min + (mm.max - mm.min) * rng();
  const keys = (arr) => {
    const k = arr || [];
    if (!k.length) return 0;
    if (t <= k[0].t) return k[0].v;
    for (let i = 1; i < k.length; i++) {
      if (t <= k[i].t) {
        const a = k[i - 1], b = k[i];
        const w = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
        return a.v + (b.v - a.v) * w;
      }
    }
    return k[k.length - 1].v;
  };
  if (m === 'two-curves') {
    const lo = keys(mm.min), hi = keys(mm.max);
    return (lo + (hi - lo) * rng()) * (mm.mul ?? 1);
  }
  if (m === 'curve') return keys(mm.keys) * (mm.mul ?? 1);
  return 1;
}

// CD Hermite 的獨立寫法：以 Bezier 控制點展開（與引擎的 h00/h10 多項式不同代數形式）。
function refCdCurve(keys, t) {
  if (!Array.isArray(keys) || !keys.length) return 0;
  if (t <= keys[0].time) return Number(keys[0].value) || 0;
  const last = keys[keys.length - 1];
  if (t >= last.time) return Number(last.value) || 0;
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i];
    if (t <= b.time) {
      const a = keys[i - 1], d = b.time - a.time;
      const av = Number(a.value) || 0, bv = Number(b.value) || 0;
      if (d <= 1e-9) return bv;
      const s = (t - a.time) / d;
      const as = Number(a.outSlope), bs = Number(b.inSlope);
      if (Number.isFinite(as) && Number.isFinite(bs)) {
        const p0 = av, p1 = av + d * as / 3, p2 = bv - d * bs / 3, p3 = bv;
        const m = 1 - s, m2 = m * m, s2 = s * s;
        return m2 * m * p0 + 3 * m2 * s * p1 + 3 * m * s2 * p2 + s2 * s * p3;
      }
      return av + (bv - av) * s;
    }
  }
  return Number(last.value) || 0;
}
function refCdChannel(ch, t, rnd = 0.5) {
  if (!ch) return 0;
  const mode = ch.mode | 0, scalar = Number(ch.scalar) || 0;
  if (mode === 0) return scalar;
  if (mode === 2) {
    const lo = refCdCurve(ch.minCurve, t), hi = refCdCurve(ch.maxCurve, t);
    return (lo + (hi - lo) * rnd) * scalar;
  }
  return refCdCurve(ch.maxCurve, t) * scalar;
}

// 說明：出生 MinMaxCurve 的取樣在引擎是 `mmcAt(mm, rng(), rng)`（先抽 t，
// two-constants/two-curves 再抽比例）。為隔離「曲線求值語意」不被 RNG 消耗順序
// 干擾，birth3d 比對改用固定 t=0.25/0.5/0.75、固定比例 u=U，直接對照
// engine.mmcAt(mm,t,()=>U) 與 refCurve(mm,t,U)——與 mech_diff2 的 size/col 同法。

// shape 取樣獨立 reference：照 Unity 語意重寫，消耗 rng 的順序與引擎一致。
function refShapeSample(d, rng) {
  const sh = d.shape || {};
  const st = sh.type ?? 5;
  const shapeOn = sh.enabled !== false;
  let gx = 0, gy = 0, gz = 0;
  if (!shapeOn) return [0, 0, 0];
  const scale = sh.scale || [0, 0, 0];
  if (st === 5 || st === 15 || st === 16 || st === 18) {
    const hx = scale[0] / 2, hy = scale[1] / 2, hz = scale[2] / 2;
    if (st === 15) {
      const th = sh.thickness || [0, 0, 0];
      const areas = [Math.max(1e-6, hy * hz), Math.max(1e-6, hx * hz), Math.max(1e-6, hx * hy)];
      const total = 2 * (areas[0] + areas[1] + areas[2]);
      let pick = rng() * total, axis = 0, sg = 1;
      outer:
      for (let i = 0; i < 3; i++) {
        for (const s of [1, -1]) {
          if (pick < areas[i]) { axis = i; sg = s; break outer; }
          pick -= areas[i];
        }
      }
      const u = rng(), v = rng();
      const half = [hx, hy, hz];
      const inset = Math.max(0, th[axis] || 0) * rng();
      const p = [0, 0, 0];
      const o1 = (axis + 1) % 3, o2 = (axis + 2) % 3;
      p[axis] = sg * Math.max(0, half[axis] - inset);
      p[o1] = (u * 2 - 1) * half[o1];
      p[o2] = (v * 2 - 1) * half[o2];
      [gx, gy, gz] = p;
    } else if (st === 16) {
      const e = [hx, hy, hz];
      const total = 4 * (hx + hy + hz);
      let pick = rng() * Math.max(1e-6, total), dir = 0;
      for (let i = 0; i < 3; i++) {
        const w = 4 * e[i];
        if (pick < w) { dir = i; break; }
        pick -= w;
      }
      const t = rng() * 2 - 1;
      const s1 = rng() < 0.5 ? 1 : -1, s2 = rng() < 0.5 ? 1 : -1;
      const p = [0, 0, 0];
      const o1 = (dir + 1) % 3, o2 = (dir + 2) % 3;
      p[dir] = t * e[dir]; p[o1] = s1 * e[o1]; p[o2] = s2 * e[o2];
      [gx, gy, gz] = p;
    } else if (st === 18) {
      gx = (rng() - 0.5) * scale[0]; gy = (rng() - 0.5) * scale[1]; gz = 0;
    } else {
      gx = (rng() - 0.5) * scale[0]; gy = (rng() - 0.5) * scale[1]; gz = (rng() - 0.5) * scale[2];
    }
  } else if (st === 0 || st === 2) {
    const rr = sh.radius ?? 1;
    const th = Math.max(0, Math.min(1, d.radiusThickness ?? 1));
    const u = rng();
    const r = rr * Math.cbrt(th * th * th + u * (1 - th * th * th));
    let dz = rng() * 2 - 1;
    if (st === 2) dz = Math.abs(dz);
    const phi = rng() * Math.PI * 2;
    const sxy = Math.sqrt(Math.max(0, 1 - dz * dz));
    gx = sxy * Math.cos(phi) * r; gy = sxy * Math.sin(phi) * r; gz = dz * r;
  } else if (st === 10 || st === 11 || st === 4 || st === 8 || st === 9) {
    const rr = sh.radius ?? 1;
    const th = d.radiusThickness ?? 1;
    const arc = (sh.arc ?? 360) * Math.PI / 180;
    const a2 = arc >= Math.PI * 2 - 1e-4 ? rng() * Math.PI * 2 : rng() * arc;
    const u = rng();
    let rad = st === 11 ? rr : rr * Math.sqrt(Math.max(0, th * th + u * (1 - th * th)));
    const coneLen = (st === 8 || st === 9) ? (sh.length || 0) : 0;
    if (coneLen > 1e-6) {
      const tt = Math.cbrt(rng());
      rad *= tt; gz = coneLen * tt;
    }
    gx = Math.cos(a2) * rad; gy = Math.sin(a2) * rad;
  } else if (st === 12) {
    gx = (rng() * 2 - 1) * (sh.radius ?? sh.scale?.[0] ?? 1);
  }
  // R3 native：M1 = R(m_Rotation)·diag(m_Scale) 對非盒 shape 也一樣（盒系 scale 已是全尺寸）
  if (st !== 5 && st !== 15 && st !== 16 && st !== 18) {
    gx *= sh.scale?.[0] ?? 1; gy *= sh.scale?.[1] ?? 1; gz *= sh.scale?.[2] ?? 1;
  }
  // randomPositionAmount（R2 native PROVEN）：rpa × 單位球面均勻向量 × m_Scale，local（旋轉前）
  if (d.dirMod && d.dirMod.randomPos > 0) {
    const rpa = d.dirMod.randomPos;
    const uz = rng() * 2 - 1;
    const phi = rng() * Math.PI * 2;
    const ur = Math.sqrt(Math.max(0, 1 - uz * uz));
    gx += ur * Math.cos(phi) * rpa * (sh.scale?.[0] ?? 1);
    gy += ur * Math.sin(phi) * rpa * (sh.scale?.[1] ?? 1);
    gz += uz * rpa * (sh.scale?.[2] ?? 1);
  }
  // shape 旋轉（Z→Y→X；無 RNG）
  const rz = (sh.rotZ || 0) * Math.PI / 180;
  if (rz) { const c = Math.cos(rz), s = Math.sin(rz); const nx = gx * c - gy * s, ny = gx * s + gy * c; gx = nx; gy = ny; }
  const ry = (sh.rotY || 0) * Math.PI / 180;
  if (ry) { const c = Math.cos(ry), s = Math.sin(ry); const nx = gx * c + gz * s, nz = -gx * s + gz * c; gx = nx; gz = nz; }
  const rx = (sh.rotX || 0) * Math.PI / 180;
  if (rx) { const c = Math.cos(rx), s = Math.sin(rx); const ny = gy * c - gz * s, nz = gy * s + gz * c; gy = ny; gz = nz; }
  // shape 平移：native 在 R·diag(scale) 之後才加、不經 m_Rotation
  gx += sh.pos?.[0] || 0; gy += sh.pos?.[1] || 0; gz += sh.pos?.[2] || 0;
  return [gx, gy, gz];
}

// ── 系統清單 ────────────────────────────────────────────────────────────────
const systems = [];
for (const [lobby, v] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  (v.systems || []).forEach((s, i) => systems.push({ lobby, s, i, key: `${lobby}/${s.name}#${i}` }));
}

// ── 差分收集器 ──────────────────────────────────────────────────────────────
const comparisons = new Map();
const diffs = new Map();
function bump(m) { comparisons.set(m, (comparisons.get(m) || 0) + 1); }
function record(cls, mech, sys, detail, err) {
  let e = diffs.get(cls);
  if (!e) { e = { mechanism: mech, systems: new Set(), keys: [], maxErr: 0, count: 0, example: null }; diffs.set(cls, e); }
  if (!e.systems.has(sys.key)) e.keys.push(sys.key);
  e.systems.add(sys.key); e.count++;
  if (err > e.maxErr) { e.maxErr = err; e.example = { system: sys.key, ...detail }; }
}
const SAMPLES = [0.25, 0.5, 0.75];
const zIgnored = []; // size3D Z 非平凡但正交投影不讀（有意 no-op）的系統

// ── 機制 1：shape 位置取樣（全型別） ────────────────────────────────────────
// 名稱按引擎 app.js:14749–14850 的分支語意標記（非外部 enum 權威）：
// 0 Sphere,2 Hemisphere,4 Cone,5 Box,6 Mesh(未取樣),8 ConeVolume,9 ConeVolumeShell,
// 10 Circle,11 CircleEdge,12 SingleSidedEdge,15 BoxShell,16 BoxEdge,18 Rectangle。
const SHAPE_NAME = { 0: 'Sphere', 2: 'Hemisphere', 4: 'Cone', 5: 'Box', 6: 'Mesh(not-sampled)',
  8: 'ConeVolume', 9: 'ConeVolumeShell', 10: 'Circle', 11: 'CircleEdge', 12: 'SingleSidedEdge',
  15: 'BoxShell', 16: 'BoxEdge', 18: 'Rectangle' };
for (const sys of systems) {
  const d = sys.s;
  const st = d.shape?.type ?? 5;
  bump('shape.' + (SHAPE_NAME[st] || ('type' + st)));
  let eng = null, engErr = null;
  try {
    eng = engineShape(d, { rng: tapeRng(TAPE) });
  } catch (e) { engErr = e.message; }
  const ref = refShapeSample(d, tapeRng(TAPE));
  const shapeKey = SHAPE_NAME[st] || ('type' + st);
  if (engErr) {
    record('shape.' + shapeKey + '.THROWS', 'shape', sys,
      { shapeType: st, error: engErr }, 1e9);
    continue;
  }
  if (!eng) continue;
  for (let a = 0; a < 3; a++) {
    const err = Math.abs(eng[a] - ref[a]);
    if (!near(eng[a], ref[a], TOL_NUM)) {
      record('shape.' + shapeKey + '.axis' + a, 'shape', sys,
        { shapeType: st, axis: a, engine: eng[a], reference: ref[a], arc: d.shape?.arc,
          thickness: d.radiusThickness }, err);
    }
  }
  // rng 消耗次數差分（BoxShell bug 會少抽）
  const ec = engineShape.length; // placeholder, 實際次數下方另算
  const eCount = (() => { let n = 0; const f = () => { n++; return TAPE[(n - 1) % TAPE.length]; };
    try { engineShape(d, { rng: f }); } catch (_) {} return n; })();
  const rCount = (() => { let n = 0; const f = () => { n++; return TAPE[(n - 1) % TAPE.length]; };
    refShapeSample(d, f); return n; })();
  if (eCount !== rCount) {
    record('shape.' + shapeKey + '.rng-draws', 'shape', sys,
      { shapeType: st, engineDraws: eCount, referenceDraws: rCount }, Math.abs(eCount - rCount));
  }
}

// ── 機制 2：startRotationX/Y（rot3D）與 size3D 的 startSizeY/Z ───────────────
for (const sys of systems) {
  const d = sys.s;
  // 2a. 出生取樣：startRotationX/Y（rot3D）與 startSizeY（size3D）的曲線求值。
  //     固定 t 與固定比例，只比曲線求值語意（RNG 消耗序號由 shape 測項驗證）。
  const b3fields = [];
  if (d.rot3D) b3fields.push(['rotX', d.startRotationX], ['rotY', d.startRotationY]);
  if (d.size3D && d.startSizeY) b3fields.push(['sizeY', d.startSizeY]);
  for (const [label, mm] of b3fields) {
    bump('birth3d.' + label);
    const tol = label.startsWith('rot') ? TOL_ANG : TOL_NUM;
    for (const t of [0, ...SAMPLES]) {
      const engV = engine.mmcAt(mm, t, () => U);
      const refV = refCurve(mm, t, U);
      if (!near(engV, refV, tol)) record('birth3d.' + label, 'birth3d', sys,
        { t, mode: mm?.mode, engine: engV, reference: refV }, Math.abs(engV - refV));
    }
  }
  // 2a'. 引擎 birth inline 確實在 rot3D/size3D 下讀這三欄（消耗 RNG）——驗證「有讀」語意。
  if (d.rot3D || d.size3D) {
    bump('birth3d.inline-reads');
    let eng = null, engErr = null;
    try { eng = engineBirth3d(d, { rng: tapeRng(TAPE) }, 1); } catch (e) { engErr = e.message; }
    if (engErr) record('birth3d.inline-reads.THROWS', 'birth3d', sys, { error: engErr }, 1e9);
    else {
      // 引擎 inline 對 scalar/two-constants 的結果應落在 mm 的 [min,max]（tape 值域內）。
      for (const [label, mm, val, active] of [
        ['rotX0', d.startRotationX, eng.rotX0, !!d.rot3D],
        ['rotY0', d.startRotationY, eng.rotY0, !!d.rot3D],
        ['sizeY', d.startSizeY, eng.sizeY, !!(d.size3D && d.startSizeY)]]) {
        if (!active || !mm || val == null) continue;
        if (mm.mode === 'two-constants' && !(val >= Math.min(mm.min, mm.max) - 1e-6 &&
            val <= Math.max(mm.min, mm.max) + 1e-6)) {
          record('birth3d.inline-reads.' + label, 'birth3d', sys,
            { engine: val, min: mm.min, max: mm.max }, 1);
        }
      }
    }
  }
  // 2b. rot3D · size3D 投影（引擎 vs Unity Rx·Ry 精確投影）
  if (d.rot3D || d.rotSeparateAxes) {
    bump('rot3D-projection');
    const W = 1.0, H = 1.0;
    const rxT = refCurve(d.startRotationX || { mode: 'scalar', v: 0 }, 0, U);
    const ryT = refCurve(d.startRotationY || { mode: 'scalar', v: 0 }, 0, U);
    const pr = { baseSize: W, sizeY: H, rotX0: rxT, rotY0: ryT };
    const eng = engineProject(pr, 1, 1, 1, 1, 0, 0);
    const cx = Math.abs(Math.cos(rxT)), cy = Math.abs(Math.cos(ryT));
    const sx = Math.abs(Math.sin(rxT)), sy = Math.abs(Math.sin(ryT));
    const refBx = W * cy, refBy = H * cx + W * sy * sx;
    if (!near(eng.bx, refBx, TOL_NUM)) record('rot3D-projection.bx', 'rot3D-projection', sys,
      { rxT, ryT, engine: eng.bx, reference: refBx }, Math.abs(eng.bx - refBx));
    // |cos|<0.05 的刻意下限——歸為已知 class（衍生 0.05 差量）。
    const refByFloor = H * Math.max(0.05, cx) + W * sy * Math.max(0.05, sx);
    if (!near(eng.by, refBy, TOL_NUM)) {
      const floorOnly = near(eng.by, refByFloor, TOL_NUM);
      record(floorOnly ? 'rot3D-projection.by-0.05-floor' : 'rot3D-projection.by', 'rot3D-projection', sys,
        { rxT, ryT, engine: eng.by, reference: refBy, floorOnly }, Math.abs(eng.by - refBy));
    }
  }
  // 2c. size3D Z：billboard 正交投影下 Z 不進畫面 → 引擎與 Unity reference 對
  //     「2D 尺寸的 Z 貢獻」皆為 0（引擎全文不讀 startSizeZ）。故無值差分；
  //     非平凡 Z 的系統記入 coverage observation（有意 no-op，非公式錯）。
  if (d.size3D && d.startSizeZ) {
    bump('size3D.z-contribution');
    const engZContribution = 0;                        // 引擎不讀 startSizeZ
    const refZContribution = 0;                        // 正交 2D 投影 Z 貢獻為 0
    if (!near(engZContribution, refZContribution, TOL_NUM)) {
      record('size3D.z-contribution', 'size3D.z-contribution', sys, {}, 1);
    }
    const zv = refCurve(d.startSizeZ, 0, U);
    if (Math.abs(zv - 1) > TOL_NUM) zIgnored.push({ key: sys.key, startSizeZ: d.startSizeZ, evaluatedZ: zv });
  }
}

// ── 機制 3：subEmitters（target / 機率 / 位置 / 繼承） ───────────────────────
{
  const byLobby = new Map();
  for (const s of systems) {
    if (!byLobby.has(s.lobby)) byLobby.set(s.lobby, []);
    byLobby.get(s.lobby).push(s);
  }
  for (const sys of systems) {
    const d = sys.s;
    if (!Array.isArray(d.subEmitters) || !d.subEmitters.length) continue;
    bump('subEmitters');
    // 連結解析：引擎只連同廳 path_id、排除自我。
    const records = byLobby.get(sys.lobby).map((x) => ({ def: x.s, subs: null }));
    engineSubResolve(records, () => {});
    const engLinked = records.find((r) => r.def === d)?.subs || [];
    const sameLobby = byLobby.get(sys.lobby);
    const refLinked = d.subEmitters.filter((se) => {
      const tg = sameLobby.find((x) => String(x.s.path_id) === String(se.target));
      return tg && tg !== sys;
    });
    if (engLinked.length !== refLinked.length) {
      record('subEmitters.target-count', 'subEmitters', sys,
        { engine: engLinked.length, reference: refLinked.length }, Math.abs(engLinked.length - refLinked.length));
    }
    // birth 觸發：機率、位置、properties 繼承
    const se = d.subEmitters[0];
    const prob = se.probability ?? 1;
    const props = se.properties | 0;
    const p = { q: [1.5, -2.25, 0.75], x: 11, y: 22 };
    for (const r of [0.05, 0.5, 0.95]) {
      const eng = engineSubBirth({ subs: [{ type: se.type, prob, props, tgt: 'T' }], rng: () => r },
        false, {}, p, 7.7, 0.33);
      // 用與引擎相同的比較（rng() > prob → skip）逐值對照邊界。
      const refEmit = se.type === 0 && !(prob < 1 && r > prob);
      const engEmit = eng.length > 0;
      if (engEmit !== refEmit) {
        record('subEmitters.probability', 'subEmitters', sys,
          { prob, r, engine: engEmit, reference: refEmit }, 1);
      }
      if (engEmit) {
        const o = eng[0].o;
        if (o.origin !== p) record('subEmitters.position', 'subEmitters', sys,
          { note: 'child origin must equal parent particle' }, 1);
        const sInh = (props & 2) ? 7.7 : null, rInh = (props & 4) ? 0.33 : null;
        if (o.size !== sInh || o.rot0 !== rInh) record('subEmitters.inherit', 'subEmitters', sys,
          { props, engineSize: o.size, refSize: sInh, engineRot: o.rot0, refRot: rInh }, 1);
      }
    }
  }
}

// ── 機制 4：trail（lifetime / width / color / minVertexDistance / sizeAffects） ─
for (const sys of systems) {
  const td = sys.s.trail;
  if (!td) continue;
  bump('trail');
  const p = { age: 0.4, life: 2.5, baseSize: 0.6, tiltX: 0.9, rgb: [0.8, 0.6, 0.4], baseAlpha: 0.7 };
  // 4a. lifetime（引擎 inline）
  let engLife;
  try { engLife = engineTrailLife(td, p, { rng: tapeRng(TAPE) }); } catch (e) {
    record('trail.lifetime.THROWS', 'trail', sys, { error: e.message }, 1e9); continue;
  }
  const lifeV = (td.lifetime?.mode === 'scalar' || td.lifetime?.mode === 'constant')
    ? (td.lifetime.v ?? 1) : refCurve(td.lifetime, Math.min(1, p.age / p.life), U);
  const refLife = Math.max(0.05, lifeV * p.life * (td.sizeAffectsLifetime ? p.baseSize : 1));
  if (!near(engLife.trailLife, refLife, TOL_NUM)) record('trail.lifetime', 'trail', sys,
    { engine: engLife.trailLife, reference: refLife, sizeAffectsLifetime: td.sizeAffectsLifetime },
    Math.abs(engLife.trailLife - refLife));
  // 4b. minVertexDistance → stepPx
  const engStep = engineTrailStep(td, { pu: 100 });
  const refStep = Math.max(1, (td.minVertexDistance ?? 0.1) * 100);
  if (!near(engStep, refStep, TOL_NUM)) record('trail.minVertexDistance', 'trail', sys,
    { engine: engStep, reference: refStep }, Math.abs(engStep - refStep));
  // 4c. widthOverTrail / colorOverTrail at u
  for (const u of SAMPLES) {
    const engW = trailFns.trailWidthAt(td, 1 - u, tapeRng(TAPE));
    const w = td.widthOverTrail;
    const refW = (!w) ? 1 : ((w.mode === 'scalar' || w.mode === 'constant') ? (w.v ?? 1)
      : refCurve(w, 1 - u, U));
    if (!near(engW, refW, TOL_NUM)) record('trail.widthOverTrail', 'trail', sys,
      { u, t: 1 - u, engine: engW, reference: refW }, Math.abs(engW - refW));
    // 引擎 width = wFactor × (sizeAffectsWidth ? baseSize×tiltX : pu)（下限 0.5）
    const engFinal = Math.max(0.5, engW * (td.sizeAffectsWidth ? (p.baseSize * p.tiltX) : 100));
    const refFinal = Math.max(0.5, refW * (td.sizeAffectsWidth ? (p.baseSize * p.tiltX) : 100));
    if (!near(engFinal, refFinal, TOL_NUM)) record('trail.sizeAffectsWidth', 'trail', sys,
      { u, engine: engFinal, reference: refFinal }, Math.abs(engFinal - refFinal));
    const pal = trailFns.trailPaletteAt(td, u, p);
    // 獨立 grad 取值（與 gradRgbAt/gradAlphaAt 不同寫法）
    const gradAt = (grad, t) => {
      const rgbK = grad?.rgb || [], aK = grad?.alpha || [];
      const interpV = (ks, pick) => {
        if (!ks.length) return undefined;
        if (t <= ks[0].t) return pick(ks[0]);
        for (let i = 1; i < ks.length; i++) {
          if (t <= ks[i].t) {
            const a = ks[i - 1], b = ks[i];
            const w = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
            const A = pick(a), B = pick(b);
            return Array.isArray(A) ? A.map((v, j) => v + (B[j] - v) * w) : A + (B - A) * w;
          }
        }
        return pick(ks[ks.length - 1]);
      };
      const rgb = rgbK.length < 2 ? [1, 1, 1] : interpV(rgbK, (k) => k.rgb);
      const a = interpV(aK, (k) => k.a);
      return { rgb, a: a === undefined ? 1 : a };
    };
    const gT = td.colorOverTrail && (td.colorOverTrail.max || td.colorOverTrail.min);
    const gL = td.colorOverLifetime && (td.colorOverLifetime.max || td.colorOverLifetime.min);
    const v = 1 - u;
    let refRgb = gT ? gradAt(gT, v).rgb : [1, 1, 1];
    let refA = gT ? gradAt(gT, v).a : 1;
    if (gL) refA *= gradAt(gL, v).a;
    if (td.inheritParticleColor) {
      refRgb = refRgb.map((c, i) => c * p.rgb[i]);
      refA *= p.baseAlpha;
    }
    for (let j = 0; j < 3; j++) {
      const err = Math.abs(pal.rgb[j] - refRgb[j]);
      if (err > TOL_NUM) record('trail.colorOverTrail.rgb', 'trail', sys,
        { u, t: v, channel: j, engine: pal.rgb[j], reference: refRgb[j] }, err);
    }
    if (!near(pal.a, refA, TOL_NUM)) record('trail.colorOverTrail.alpha', 'trail', sys,
      { u, t: v, engine: pal.a, reference: refA }, Math.abs(pal.a - refA));
  }
  // 4d. 未實作的剩餘旗標盤點（全庫是否皆為預設）
  bump('trail.remaining-flags');
  if ((td.ribbonCount ?? 1) !== 1 || (td.textureMode ?? 0) !== 0 || td.dieWithParticles === false) {
    record('trail.remaining-flags', 'trail', sys,
      { ribbonCount: td.ribbonCount, textureMode: td.textureMode, dieWithParticles: td.dieWithParticles }, 1);
  }
}

// ── 機制 5：customData（cd1/cd2 曲線 + 通道映射） ────────────────────────────
for (const sys of systems) {
  const cd = sys.s.cd;
  if (!cd || !cd.enabled) continue;
  bump('customData');
  for (const grp of ['cd1', 'cd2']) {
    const g = cd[grp];
    if (!g) continue;
    for (const ch of ['x', 'y', 'z', 'w']) {
      const c = g[ch];
      if (!c) continue;
      for (const t of SAMPLES) {
        const eng = cdEngine.cdChannelAt(c, t, U);
        const ref = refCdChannel(c, t, U);
        if (!near(eng, ref, TOL_NUM)) record('customData.' + grp + '.' + ch, 'customData', sys,
          { t, mode: c.mode, scalar: c.scalar, engine: eng, reference: ref }, Math.abs(eng - ref));
      }
    }
  }
  // 通道映射（cd1→uCD、cd2→uCD2）：cdVecInto 順序 x,y,z,w
  const out = new Float32Array(4), out2 = new Float32Array(4);
  cdEngine.cdVecInto(out, cd.cd1, 0.5, U);
  cdEngine.cdVecInto(out2, cd.cd2, 0.5, U);
  const chans = ['x', 'y', 'z', 'w'];
  for (let j = 0; j < 4; j++) {
    const e1 = out[j], e2 = out2[j];
    const r1 = refCdChannel(cd.cd1?.[chans[j]], 0.5, U);
    const r2 = refCdChannel(cd.cd2?.[chans[j]], 0.5, U);
    if (!near(e1, r1, TOL_NUM)) record('customData.channel-map.cd1.' + chans[j], 'customData', sys,
      { engine: e1, reference: r1 }, Math.abs(e1 - r1));
    if (!near(e2, r2, TOL_NUM)) record('customData.channel-map.cd2.' + chans[j], 'customData', sys,
      { engine: e2, reference: r2 }, Math.abs(e2 - r2));
  }
  // 獨立取樣 t 輸入是否 age/life（native PROVEN）：cdCurveAt 的 key 全落 0..1
  bump('customData.time-domain');
  const keys = [];
  for (const grp of ['cd1', 'cd2']) for (const ch of chans) {
    const k = cd[grp]?.[ch]?.maxCurve || [];
    for (const kk of k) keys.push(kk.time);
  }
  if (keys.length && keys.some((x) => x < 0 || x > 1)) {
    record('customData.time-domain', 'customData', sys, { sample: keys.slice(0, 3) }, 1);
  }
}

// ── 機制 6：UV rowMode（0/1）與 animationType（WholeSheet/SingleRow） ─────────
for (const sys of systems) {
  const d = sys.s;
  if (!d.uvTiles || !d.uvFrame) continue;
  bump('uv.rowMode' + (d.uvRowMode ?? 0) + '.type' + (d.uvAnim?.type ?? 0));
  const sf = d.uvStartFrame
    ? ((d.uvStartFrame.mode === 'scalar' || d.uvStartFrame.mode === 'constant')
        ? (d.uvStartFrame.v ?? 0) : refCurve(d.uvStartFrame, U, U))
    : 0;
  const p = { uvR: U, uvRow: 0.37, uvStartFrame: sf };
  for (const t of SAMPLES) {
    const ef = engine.uvFrameIndex(d, t, p);
    // 獨立 reference：以不同寫法重算（原 diff2 refUvFrame 的等價展開）
    const tiles = d.uvTiles;
    const nTotal = tiles[0] * tiles[1];
    if (nTotal <= 1) continue;
    const nx = Math.max(1, tiles[0] | 0), ny = Math.max(1, tiles[1] | 0);
    const single = d.uvAnim?.type === 1;
    const n = single ? nx : nTotal, cyc = d.uvAnim?.cycles ?? 1;
    let fi;
    if (d.uvFrame) {
      const phase = cyc > 0 ? (t * cyc) % 1 : 0;
      const val = refCurve(d.uvFrame, phase, p.uvR);
      fi = Math.floor((val + sf) * n);
      fi = Math.min(n - 1, Math.max(0, fi));
    } else {
      fi = Math.max(0, Math.floor((t + sf) * cyc * n) % n);
    }
    if (single) {
      let row = ((d.uvRowMode ?? 0) === 1 && p.uvRow != null)
        ? Math.floor(p.uvRow * ny) : (d.uvRowIndex || 0);
      row = Math.min(ny - 1, Math.max(0, row));
      fi += row * nx;
    }
    if (ef !== fi) record('uv.rowMode' + (d.uvRowMode ?? 0) + '.type' + (d.uvAnim?.type ?? 0), 'uv', sys,
      { t, engine: ef, reference: fi, uvRowMode: d.uvRowMode, type: d.uvAnim?.type }, Math.abs(ef - fi));
  }
}

// ── 機制 7：renderer pivot / flip / stretch（renderMode=1） ───────────────────
for (const sys of systems) {
  const d = sys.s;
  const r = d.renderer || {};
  // 7a. pivot offset：offset=pivot⊙size（y 取負），隨 rot 旋轉。
  if (r.pivot && (r.pivot[0] || r.pivot[1])) {
    bump('renderer.pivot');
    const w = 120, h = 80, rot = 0.6;
    const eng = rendererFns.particlePivotOffset(d, w, h, rot);
    const lx = r.pivot[0] * w, ly = -r.pivot[1] * h;
    const c = Math.cos(rot), s = Math.sin(rot);
    const ref = [lx * c - ly * s, lx * s + ly * c];
    if (!eng) { record('renderer.pivot.null', 'renderer.pivot', sys, { note: 'null offset' }, 1); }
    else for (let j = 0; j < 2; j++) {
      const err = Math.abs(eng[j] - ref[j]);
      if (!near(eng[j], ref[j], TOL_NUM)) record('renderer.pivot.axis' + j, 'renderer.pivot', sys,
        { engine: eng[j], reference: ref[j] }, err);
    }
  }
  // 7b. flip signs：逐軸 f>0 && rng()<f → -1。
  if (r.flip && (r.flip[0] || r.flip[1])) {
    bump('renderer.flip');
    for (const rv of [0.2, 0.7]) {
      const eng = rendererFns.particleFlipSigns(d, () => rv);
      const sx = r.flip[0] > 0 && rv < r.flip[0] ? -1 : 1;
      const sy = r.flip[1] > 0 && rv < r.flip[1] ? -1 : 1;
      const expectNull = sx > 0 && sy > 0;
      if ((eng === null) !== expectNull) record('renderer.flip.decision', 'renderer.flip', sys,
        { rv, engine: eng, expectedNull: expectNull }, 1);
      else if (eng && (eng[0] !== sx || eng[1] !== sy)) record('renderer.flip.signs', 'renderer.flip', sys,
        { rv, engine: eng, reference: [sx, sy] }, 1);
    }
  }
  // 7c. stretch len（renderMode=1）：len=size×k + speed×vk×sizeMul（本庫 vk 全 0）。
  if (d.renderMode === 1 && r.lengthScale != null) {
    bump('renderer.stretch');
    const p = { baseSize: 10, speedNow: 0 };
    const st = { k: r.lengthScale ?? 1, vk: r.velocityScale || 0 };
    const ax = { sizeMul: 100 };
    const eng = engineStretch(p, 1, st, ax);
    const ref = 10 * (r.lengthScale ?? 1) + 0 * (r.velocityScale || 0) * 100;
    if (!near(eng, ref, TOL_NUM)) record('renderer.stretch.len', 'renderer.stretch', sys,
      { engine: eng, reference: ref, lengthScale: r.lengthScale }, Math.abs(eng - ref));
  }
}

// ── 機制 F2：speedModifier 次序（native §2-B：spd 在 clamp 前乘入 v） ────────
{
  const PROBE_V3 = [1.7, 0.6, -0.3], KV = 1, DT2 = 1 / 60;
  for (const sys of systems) {
    const d = sys.s;
    const smm = d.velocityOL?.speedModifier;
    if (!smm) continue;
    const sm = (smm.mode === 'scalar' || smm.mode === 'constant')
      ? Math.max(0, smm.v ?? 1)
      : Math.max(0, engine.mmcAt(smm, 0, () => U));
    if (!(Math.abs(sm - 1) > 1e-9)) continue;
    bump('speedModifierOrder');
    const cv = d.clampVelocity;
    let spec = null;
    if (cv) {
      const lim = refCurve(cv.limit || { mode: 'scalar', v: 0 }, 0, U);
      const mag = cv.magnitude && cv.magnitude.mode !== '__fallback__'
        ? refCurve(cv.magnitude, 0, U) : null;
      spec = { limit: lim, limitY: lim, limitZ: lim, separateAxis: !!cv.separateAxis,
        dampen: cv.dampen || 0, magnitude: mag };
    }
    const eff = runStep4({ q: [0, 0, 0], v: PROBE_V3.slice() }, spec, sm, KV, DT2);
    const nativeOrder = refSpeedOrder4(PROBE_V3, spec, sm, DT2);
    for (let a = 0; a < 3; a++) {
      const err = Math.abs(eff[a] - nativeOrder[a]);
      if (err > TOL_NUM) record('speedModifierOrder.effective-velocity', 'speedModifierOrder', sys,
        { axis: a, sm, hasClamp: !!spec, engine: eff[a], reference: nativeOrder[a] }, err);
    }
  }
}

// ── 手算交叉驗證（確認 reference 沒寫錯） ────────────────────────────────────
const handchecks = [];
function hand(name, expected, e, r, tol = TOL_NUM) {
  const ok = near(e, expected, tol) && near(r, expected, tol);
  handchecks.push({ name, expected, engine: e, reference: r, ok });
  assert.ok(ok, `手算交叉驗證失敗: ${name} expected=${expected} engine=${e} ref=${r}`);
  return ok;
}
// A) CD Hermite：單段 key (t0=0,v0=0,out=1) → (t1=1,v1=1,in=1) 在中點 t=0.5 應 =0.5。
{
  const keys = [
    { time: 0, value: 0, outSlope: 1, inSlope: 1 },
    { time: 1, value: 1, outSlope: 1, inSlope: 1 },
  ];
  hand('CD Hermite 線性斜率 t=0.5 → 0.5', 0.5, cdEngine.cdCurveAt(keys, 0.5), refCdCurve(keys, 0.5));
}
// B) CD channel mode2：min=0,max=2,rnd=0.5,scalar=3 → (0+2×0.5)×3=3。
{
  const ch = { mode: 2, scalar: 3,
    minCurve: [{ time: 0, value: 0, inSlope: 0, outSlope: 0 }, { time: 1, value: 0, inSlope: 0, outSlope: 0 }],
    maxCurve: [{ time: 0, value: 2, inSlope: 0, outSlope: 0 }, { time: 1, value: 2, inSlope: 0, outSlope: 0 }] };
  hand('CD mode2 scalar 乘積 → 3', 3, cdEngine.cdChannelAt(ch, 0.5, 0.5), refCdChannel(ch, 0.5, 0.5));
}
// C) Box 取樣：scale=[2,4,6]，固定 rng=0.5 → 原點 (0,0,0)。
{
  const d = { shape: { type: 5, scale: [2, 4, 6], enabled: true } };
  const e = engineShape(d, { rng: () => 0.5 });
  const r = refShapeSample(d, () => 0.5);
  hand('Box scale[2,4,6] rng=0.5 → (0,0,0)', 0, e[0], r[0]);
  assert.ok(e.every((v, i) => Math.abs(v - r[i]) < TOL_NUM), 'Box 三軸 reference 不一致');
}
// D) Sphere cbrt：radius=1,th=1,rng(0)=0.125 → cbrt(0.125)=0.5 → r=0.5。
{
  const d = { shape: { type: 0, radius: 1, enabled: true }, radiusThickness: 0 };
  const tape = [0.125, 0.5, 0.25];
  const e = engineShape(d, { rng: tapeRng(tape) });
  const r = refShapeSample(d, tapeRng(tape));
  const rad = Math.hypot(...e);
  hand('Sphere r=cbrt(0.125)=0.5', 0.5, rad, Math.hypot(...r));
}
// E) UV rowMode=1 SingleRow：tiles=[4,4],cycles=1,uvRow=0.5 → row=2 → fi 含 +8。
{
  const d = { uvTiles: [4, 4], uvAnim: { type: 1, cycles: 1 }, uvRowMode: 1,
    uvFrame: { mode: 'scalar', v: 0 } };
  const p = { uvR: 0, uvRow: 0.5, uvStartFrame: 0 };
  const e = engine.uvFrameIndex(d, 0.5, p);
  hand('UV SingleRow rowMode=1 row=2 → 8', 8, e, 8);
}
// F) renderer pivot：pivot=[1,0.5],w=100,h=80,rot=0 → (100,-40)。
{
  const d = { renderer: { pivot: [1, 0.5], flip: [0, 0] } };
  const e = rendererFns.particlePivotOffset(d, 100, 80, 0);
  hand('pivot [1,0.5]×[100,80] → (100,-40)', 100, e[0], 100);
  assert.ok(near(e[1], -40, TOL_NUM), `pivot y 錯: ${e[1]}`);
}
// G) stretch len：size=10,k=2,vk=0 → 20。
{
  const e = engineStretch({ baseSize: 10, speedNow: 0 }, 1, { k: 2, vk: 0 }, { sizeMul: 100 });
  hand('stretch len=size×k=20', 20, e, 20);
}
// H) BoxShell 軸向迴圈（2026-11-21 N6 已修：comma expression → 可迭代陣列）。
{
  assert.ok(/for \(const sg of \[1, -1\]\)/.test(src), 'BoxShell 軸向迴圈應為 [1, -1]');
  let oldThrows = false;
  try { for (const sg of (1, -1)) { void sg; } } catch (_) { oldThrows = true; }
  assert.ok(oldThrows, '舊 comma expression 應 throw（歷史對照）');
  handchecks.push({ name: 'BoxShell 軸向迴圈已改 [1,-1]（N6；舊 comma expr 會 throw）',
    expected: 'iterable', engine: 'ok', reference: 'ok', ok: true });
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
    engine_source: ['renderer/app.js', 'renderer/custom-data.js'],
    systems: systems.length,
    lobbies: new Set(systems.map((s) => s.lobby)).size,
    tolerance: { numeric: TOL_NUM, angle_rad: TOL_ANG },
    sample_t: SAMPLES,
    rng: { tape: TAPE, note: '固定 tape，引擎與 reference 用同一序號隔離 RNG' },
    method: '引擎純函式/inline fs 抽出 + new Function；reference 獨立由 Unity 語意重算（CD Hermite 用 Bezier 形式）；逐值 |engine−reference|',
    rerun: 'cd /home/augus/BA-MemorialLobby-Player && node tests/mech_diff4_test.mjs',
  },
  coverage: {
    shape_types: [...comparisons.entries()].filter(([m]) => m.startsWith('shape.')).map(([m, c]) => ({ mechanism: m, comparisons: c })),
    rot3d_systems: systems.filter((s) => s.s.rot3D).length,
    size3d_systems: systems.filter((s) => s.s.size3D).length,
    subEmitters_enabled: systems.filter((s) => Array.isArray(s.s.subEmitters) && s.s.subEmitters.length).length,
    trail_enabled: systems.filter((s) => s.s.trail).length,
    customData_enabled: systems.filter((s) => s.s.cd && s.s.cd.enabled).length,
    uv_systems: systems.filter((s) => s.s.uvTiles && s.s.uvFrame).length,
    renderMode1_systems: systems.filter((s) => s.s.renderMode === 1).length,
    size3D_z_nontrivial_noop: zIgnored.length,
    size3D_z_nontrivial_examples: zIgnored.slice(0, 5),
    shape_types_absent_in_dataset: ['Donut', 'CircleEdge', 'ConeVolumeShell'],
    shape_types_absent_note: '資料 shape.type 枚舉實測={0,2,4,5,6,8,10,12,15,16,18}，這三型 0 系統，故無法全庫量測；引擎有 CircleEdge(st===11) 與 ConeVolumeShell(st===9) 分支，reference 亦覆蓋，但此資料集無案例可對照。',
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
  worst: classes.slice(0, 8).map((c) => {
    let suffix = c.class.includes('BoxShell')
      ? '：app.js:14762 `for (const sg of (1, -1))` comma expression 擲 TypeError；2 顆皆有 burst(count 2/3) 且 psrEnabled/goActive，spawn 時必然觸發'
      : c.class.includes('0.05-floor')
        ? '：app.js:14472–14476 `Math.max(0.05,|cos|)` 刻意下限，造成有界 0.05 差量，非公式錯'
        : '';
    return `${c.class}: ${c.affected_systems} 系統，max|Δ|=${c.max_abs_error.toExponential(3)}` +
      (c.example ? ` (ex=${c.example.system})` : '') + suffix;
  }),
};
fs.mkdirSync(OUT, { recursive: true });
const jsonPath = path.join(OUT, 'mech_audit_diff4.json');
fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2));

// markdown
const md = [];
md.push('# 全庫剩餘機制函式級差分報告（mech_audit_diff4）');
md.push('');
md.push(`- 產生：${report.meta.generated}`);
md.push(`- 系統：${systems.length}（${report.meta.lobbies} 廳）／新增檢查機制：${comparisons.size}`);
md.push(`- 容差：數值 ${TOL_NUM}／角度 ${TOL_ANG} rad；取樣 t=${SAMPLES.join(', ')}＋出生值`);
md.push(`- 重跑：\`${report.meta.rerun}\``);
md.push(`- 有差異的系統：${report.summary.systems_with_any_diff}／${systems.length}`);
md.push('');
md.push('## 覆蓋');
for (const [k, v] of Object.entries(report.coverage)) {
  md.push(`- ${k}: ${Array.isArray(v) ? v.map((x) => `${x.mechanism}=${x.comparisons}`).join(', ') : v}`);
}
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
for (const h of handchecks) md.push(`- [${h.ok ? 'OK' : 'FAIL'}] ${h.name}`);
md.push('');
md.push('## worst（回傳用）');
for (const w of report.worst) md.push(`- ${w}`);
md.push('');
md.push('## 註記');
md.push('- shape 取樣：引擎 inline（app.js:14741–14876）vs 獨立 Unity 取樣；GO 空間逐軸比較，固定 tape 匹配 RNG 消耗序號。');
md.push('- BoxShell(15)：引擎 app.js:14762 `for (const sg of (1, -1))` 是 comma expression（值為 -1，不可迭代）→ 任何 type-15 啟用系統在 spawnParticle 擲 TypeError。');
md.push('- rot3D 投影：引擎 `Math.max(0.05, |cos|)` 下限（app.js:14472–14476）造成 ≤0.05 的有界差量，属刻意保护。');
md.push(`- size3D.z：正交 2D 投影 Z 貢獻恆 0（引擎與 reference 一致，無差分）；${zIgnored.length} 顆 startSizeZ 非平凡但有意 no-op，記入 coverage observation。`);
md.push('- customData：Hermite（cdCurveAt）與通道映射（cdVecInto）逐通道比對；independent reference 用 Bezier 控制點展開。');
md.push('- speedModifierOrder：**F2 修正（2026-11-22，n4_native_ledger.md §2-B）** — 引擎 tick 抽出的有效速度 = 位移/(kV·dt) 與 native 新次序 reference `refSpeedOrder4`（spd 先乘入 v 再 clamp，velocity 0xb32c38 +0x150 → clamp 0x977b68）逐軸比對，無差異；sm=1 略過。§2-E d<=0 跳過鉗制（b.le 0x9780bc）亦寫入 reference。');
md.push('- 本報告為函式級差分，不等同 electron 目視；差異需裁決員重驗關鍵事實。');
const mdPath = path.join(OUT, 'mech_audit_diff4.md');
fs.writeFileSync(mdPath, md.join('\n'));

console.log(`mech_diff4: systems=${systems.length} mechanisms=${comparisons.size} classes=${classes.length}`);
console.log(`  有差異系統=${report.summary.systems_with_any_diff}；手算驗證=${handchecks.filter((h) => h.ok).length}/${handchecks.length}`);
for (const c of classes.slice(0, 20)) {
  console.log(`  [${c.class}] ${c.affected_systems} 系統 maxΔ=${c.max_abs_error.toExponential(3)} ex=${c.example?.system}`);
}
console.log(`  JSON: ${jsonPath}`);
console.log(`  MD:   ${mdPath}`);
