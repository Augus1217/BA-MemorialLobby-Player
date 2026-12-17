// mutations.mjs — 已知 bug 的文字注入表（mutation testing 用）
//
// 每個 mutation 都對應一個真實修過（或 HEAD 仍帶）的 bug；find 必須在 app.js
// 恰好出現一次。harness 會把 mutation 套在記憶體中的 src，不改產品檔。
//
// 目的不是「製造錯誤」，而是量題庫的靈敏度：如果題庫偵測不到某個已知 bug，
// 就代表題庫在該機制有覆蓋破口。
export const MUTATIONS = [
  {
    id: 'curve.hermite-linear', mech: 'MinMaxCurve Hermite',
    find: '        if (Number.isFinite(as) && Number.isFinite(bs)) {',
    replace: '        if (false) {',
    note: 'M11 前的線性內插（漏 in/outSlope）',
  },
  {
    id: 'curve.two-constants-max', mech: 'MinMaxCurve TwoConstants',
    find: "  if (mm.mode === 'two-constants') return mm.min + (mm.max - mm.min) * rng();",
    replace: "  if (mm.mode === 'two-constants') return mm.max;",
    note: 'TwoConstants 只取 max（忽略 lerp）',
  },
  {
    id: 'curve.two-curves-max', mech: 'MinMaxCurve TwoCurves',
    find: '    const mn = curveAt(mm.min, 1), mx = curveAt(mm.max, 1);\n    return (mn + (mx - mn) * rng()) * s;',
    replace: '    const mx = curveAt(mm.max, 1);\n    return mx * s;',
    note: 'TwoCurves 只取 max 曲線',
  },
  {
    id: 'curve.ignore-mul', mech: 'MinMaxCurve multiplier',
    find: "  if (mm.mode === 'curve') return curveAt(mm.keys, mm.mul ?? 1);",
    replace: "  if (mm.mode === 'curve') return curveAt(mm.keys, 1);",
    note: 'Curve 忽略 m_CurveMultiplier',
  },
  {
    id: 'size.y-fallback-x', mech: 'Size over Lifetime Y',
    find: '  const y = d.sizeOverLifetimeY ? mmcAt(d.sizeOverLifetimeY, t, () => p.gradU) : x;',
    replace: '  const y = x;',
    note: 'separateAxes 的 y 曲線被丟棄',
  },
  {
    id: 'rot.curve-v-times-age', mech: 'Rotation over Lifetime',
    find: '    return integral * (age / tNorm);',
    replace: '    return mmcAt(mm, tNorm, () => u) * age;',
    note: 'v(t)×age（漏 ∫v dt；M-series 修正前）',
  },
  {
    id: 'rot.two-constants-max', mech: 'Rotation over Lifetime',
    find: 'v = mm.min + (mm.max - mm.min) * u;',
    replace: 'v = mm.max;',
    note: 'TwoConstants 忽略每顆粒子的 u',
  },
  {
    id: 'color.two-gradients-max', mech: 'Color over Lifetime',
    find: '    const mn = gradAlphaAt(col.min, t), mx = gradAlphaAt(col.max, t);\n    return mn + (mx - mn) * u;',
    replace: '    return gradAlphaAt(col.max, t);',
    note: 'TwoGradients 只取 max（M1 前的 bug）',
  },
  {
    id: 'gradient.rgb-first-key-extrapolate', mech: 'Gradient RGB',
    find: '  if (t <= ks[0].t) return ks[0].rgb;',
    replace: '  if (t < -1) return ks[0].rgb;',
    note: '首鍵不鉗位（N1 前的 bug）',
  },
  {
    id: 'gradient.alpha-last-key-zero', mech: 'Gradient Alpha',
    find: '  return ks[ks.length-1].a;',
    replace: '  return 0;',
    note: '末鍵不鉗位（回 0）',
  },
  {
    id: 'clamp.magnitude-uses-limit', mech: 'LimitVelocity magnitude',
    find: '  const L = spec.magnitude ?? spec.limit;',
    replace: '  const L = spec.limit;',
    note: '球形上限誤用 x 曲線（10× 事故）',
  },
  {
    id: 'clamp.dampen0-hard', mech: 'LimitVelocity dampen<=0',
    find: '  if (!(spec.dampen > 0)) return out;',
    replace: '  if (!(spec.dampen > 0)) { const s2 = Math.hypot(out[0], out[1], out[2]); const L2 = spec.magnitude ?? spec.limit; if (s2 > L2) { const k2 = L2 / s2; out[0] *= k2; out[1] *= k2; out[2] *= k2; } return out; }',
    note: 'dampen<=0 硬夾（F2 前的 bug；native 是整段跳過）',
  },
  {
    id: 'clamp.dampen-linear', mech: 'LimitVelocity dampen',
    find: '  const f = d > 0 ? 1 - Math.pow(1 - d, 30 * Math.abs(sdt)) : 1;',
    replace: '  const f = d > 0 ? d : 1;',
    note: 'dampen 收斂用線性而非 1-(1-d)^(30dt)',
  },
  {
    id: 'clamp.ignore-separate-axis', mech: 'LimitVelocity separateAxis',
    find: '  if (spec.separateAxis) {',
    replace: '  if (false) {',
    note: '逐軸上限被忽略（永遠球形）',
  },
  {
    id: 'drag.no-writeback', mech: 'Drag writeback',
    find: `        if (p.drag) {
          const orbX = p.orb ? (p.orb[1] * qz - p.orb[2] * qy) : 0;`,
    replace: `        if (false) {
          const orbX = p.orb ? (p.orb[1] * qz - p.orb[2] * qy) : 0;`,
    note: 'drag 不寫回速度流（7 顆拖曳不累積；T1 §3 PROVEN_WRITEBACK）',
  },
  {
    id: 'burst.no-edge', mech: 'Burst boundary',
    find: 'const ttEff = edgeFire ? dur : tt;',
    replace: 'const ttEff = tt;',
    note: '邊界 burst 不補發（80 顆；T1 §4 PROVEN_FIRES_AT_BOUNDARY）',
  },
  {
    id: 'drag.exp-old', mech: 'Drag',
    find: '  const scale = newSpeed / speed;',
    replace: '  const scale = Math.exp(-drag * dt);',
    note: '舊式 exp(-k·dt)（native 已 REJECTED）',
  },
  {
    id: 'drag.ignore-size', mech: 'Drag size',
    find: '  const S = multSize ? Math.PI * (size * 0.5) * (size * 0.5) : 1;',
    replace: '  const S = 1;',
    note: '漏 π(size/2)² 面積乘子',
  },
  {
    id: 'drag.ignore-velocity', mech: 'Drag velocity',
    find: '  const Q = multVel ? speed * speed : 1;',
    replace: '  const Q = 1;',
    note: '漏 |v|² 二次阻力乘子',
  },
  {
    id: 'emission.two-constants-resample', mech: 'Emission rate TwoConstants',
    find: '      if (sys.rateConst == null) sys.rateConst = mmcAt(rc, 0, rng);\n      return Math.max(0, sys.rateConst);',
    replace: '      return Math.max(0, mmcAt(rc, 0, rng));',
    note: 'two-constants 每幀重抽（M2 前的 bug）',
  },
  {
    id: 'emission.scalar-ignores-curve-v', mech: 'Emission enabled/rate',
    find: '      const v = typeof rc.v === \'number\' ? rc.v : d.emissionRate;\n      return Math.max(0, v || 0);',
    replace: '      return Math.max(0, d.emissionRate || 0);',
    note: 'scalar rate 誤用 emissionRate（WO35 前的停用發射器事故）',
  },
  {
    id: 'emission.curve-frozen-t0', mech: 'Emission rate Curve',
    find: '    return Math.max(0, mmcAt(rc, tNorm, rng));',
    replace: '    return Math.max(0, mmcAt(rc, 0, rng));',
    note: 'rateOverTime 曲線凍在 t=0（M2 前的 bug）',
  },
  {
    id: 'uv.ignore-start-frame', mech: 'UV startFrame',
    find: '  const sf = (p && p.uvStartFrame) || 0;',
    replace: '  const sf = 0;',
    note: 'startFrame 偏移被忽略（M11b 前的 bug）',
  },
  {
    id: 'uv.ignore-single-row', mech: 'UV SingleRow',
    find: '  const single = anim.type === 1;',
    replace: '  const single = false;',
    note: 'SingleRow 跑全表（M11a 前的 bug）',
  },
  {
    id: 'uv.scalar-animates', mech: 'UV constant frame',
    find: '    const v = mmcAt(d.uvFrame, tt, () => (p && p.uvR != null ? p.uvR : 0));',
    replace: '    const v = tt;',
    note: '常數態 frameOverTime 被當成動畫（舊版 bug）',
  },
  {
    id: 'burst.raw-clock', mech: 'Burst startDelay',
    find: '          const sysT = Math.max(0, sys.clock - (d.startDelay || 0));',
    replace: '          const sysT = Math.max(0, sys.clock);',
    note: 'burst 相位不扣 startDelay（F3 前的 bug）',
  },
  {
    id: 'burst.cycles-only-once', mech: 'Burst cycles',
    find: '          while ((bs.firedCount | 0) < bs.cycles && ttEff >= bs.t + (bs.firedCount | 0) * rep) {',
    replace: '          while ((bs.firedCount | 0) < 1 && ttEff >= bs.t) {',
    note: '每 loop 只發一次（漏 cycles-1 次）',
  },
  {
    id: 'motion.speedmod-before-clamp', mech: 'SpeedModifier order',
    pairs: [
      {
        find: '        const spd = p.spd ?? 1;\n        // ClampVelocity',
        replace: '        const spd = p.spd ?? 1;\n        if (spd !== 1) { vx *= spd; vy *= spd; vz *= spd; }\n        // ClampVelocity',
      },
      {
        find: '        const kk = kV * spd * sdt;',
        replace: '        const kk = kV * sdt;',
      },
    ],
    note: 'spd 在 clamp 前乘（F2 舊 bug；R7/R8 PROVEN：native clamp→積分時 spd 一次）',
  },
  {
    id: 'motion.gravity-times-velmul', mech: 'Gravity scaling',
    find: '            v[0] += gL[0] * sdt; v[1] += gL[1] * sdt; v[2] += gL[2] * sdt;',
    replace: '            v[0] += gL[0] * sdt * (ax.velMul ?? 1); v[1] += gL[1] * sdt * (ax.velMul ?? 1); v[2] += gL[2] * sdt * (ax.velMul ?? 1);',
    note: '重力誤乘 velMul（HEAD 3b06498 仍帶的 bug）',
  },
  {
    id: 'colorBySpeed.replace-not-multiply', mech: 'ColorBySpeed',
    find: 'if (rgb2) rgb = [rgb[0] * rgb2[0], rgb[1] * rgb2[1], rgb[2] * rgb2[2]];',
    replace: 'if (rgb2) rgb = rgb2;',
    note: '速度色替換而非逐通道相乘（M18 前）',
  },
  {
    id: 'sizeBySpeed.ignore-separate', mech: 'SizeBySpeed',
    find: 'if (sb.separateAxes) {',
    replace: 'if (false) {',
    note: 'separateAxes 被忽略（x/y 同曲線）',
  },
  {
    id: 'shape.cone-disk-uses-length', mech: 'Shape Cone',
    find: 'const coneLen = (st === 8 || st === 9) ? (sh.length || 0) : 0;',
    replace: 'const coneLen = (st === 4 || st === 8 || st === 9) ? (sh.length || 0) : 0;',
    note: 'Cone(4) 底面圓盤也套 length（288 顆沿軸散佈）',
  },
  {
    id: 'shape.arc-centered', mech: 'Shape arc',
    find: 'const a2 = arc >= Math.PI * 2 - 1e-4 ? rng() * Math.PI * 2 : rng() * arc;',
    replace: 'const a2 = arc >= Math.PI * 2 - 1e-4 ? rng() * Math.PI * 2 : (rng() - 0.5) * arc;',
    note: 'arc 以 +X 置中（舊版；Unity 從 +X 起算）',
  },
  {
    id: 'shape.box-shell-volume', mech: 'Shape BoxShell',
    find: 'if (st === 15) {',
    replace: 'if (false) {',
    note: 'BoxShell 當體積取樣（粒子浮在盒內）',
  },
  {
    id: 'projection.mode1-uses-fullnet', mech: 'scalingMode Local',
    find: '  const sizeMul = (d.scalingMode === 1 ? (d.selfScale ?? 1) * lc',
    replace: '  const sizeMul = (d.scalingMode === 1 ? (d.fullNet ?? 1) * lc',
    note: 'Local 模式誤用 fullNet（airi 花瓣 217× 事故）',
  },
  {
    id: 'projection.mode0-normalizes', mech: 'scalingMode Hierarchy',
    find: '    if (d.scalingMode === 0) {',
    replace: '    if (false) {',
    note: 'Hierarchy 模式把 vAxes 正規化（尺寸規則失效）',
  },
  {
    id: 'uv.clamp-not-wrap', mech: 'UV 貼圖集幀索引',
    find: 'fi = clampFrame ? Math.min(n - 1, Math.max(0, raw)) : ((raw % n) + n) % n;',
    replace: 'fi = Math.min(n - 1, Math.max(0, raw));',
    note: '舊版 clamp：frameOverTime 平 1.0＋隨機 startFrame 的 1,567 顆全停在最後一格',
  },
];
