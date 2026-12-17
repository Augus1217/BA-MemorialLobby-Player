// MinMaxCurve / MinMaxGradient — 獨立參考實作
//
// 權威：
//   * MinMaxCurve.Evaluate 的 C# 原文（UnityCsReference 2022.3,
//     Modules/ParticleSystem/Managed/ParticleSystemStructs.cs L82-118）：
//       Constant    → m_ConstantMax
//       TwoCurves   → Lerp(min.Evaluate(t), max.Evaluate(t), rnd) * multiplier
//       TwoConstants→ Lerp(m_ConstantMin, m_ConstantMax, rnd)
//       Curve       → max.Evaluate(t) * multiplier
//   * AnimationCurve::Evaluate 是三次 Hermite（native 0x80cf2c；鍵的
//     inSlope/outSlope 就是 in/out tangent）。本庫新資料帶 slope，舊資料沒有
//     → 沒有 slope 時退線性（唯一可做的防禦性解讀，已在 README 標 UNPROVEN）。
//   * MinMaxGradient：Color→max、TwoColors→Lerp、TwoGradients→Lerp(兩條梯度)、
//     Gradient→max；Gradient 的 rgb 鍵與 alpha 鍵是兩份獨立表（game_semantics §4）。
//
// 本檔不 import app.js。呼叫端的 RNG 消耗契約：
//   scalar/constant 不抽；curve 不抽；two-constants 抽 1；two-curves 抽 1。
//   （與 Unity Evaluate 的 lerpFactor 語意一致；呼叫端要負責「同一顆粒子只抽一次」
//    的出生隨數，本檔每次呼叫都抽。）

const finite = (x) => typeof x === 'number' && Number.isFinite(x);

/** 線性/Hermite 曲線求值。keys=[{t,v,inSlope,outSlope}]，t 已正規化 0..1。 */
export function evalCurveKeys(keys, t, mul = 1) {
  const k = keys || [];
  if (!k.length) return mul; // 資料缺鍵：乘數中性值（與 app.js 相同的防禦解讀）
  if (t <= k[0].t) return k[0].v * mul;
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i].t) {
      const a = k[i - 1], b = k[i];
      const dt = Math.max(1e-6, b.t - a.t);
      const u = (t - a.t) / dt;
      const as = Number(a.outSlope), bs = Number(b.inSlope);
      if (finite(as) && finite(bs)) {
        const u2 = u * u, u3 = u2 * u;
        const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u;
        const h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
        return (h00 * a.v + h10 * dt * as + h01 * b.v + h11 * dt * bs) * mul;
      }
      return (a.v + (b.v - a.v) * u) * mul;
    }
  }
  return k[k.length - 1].v * mul;
}

/** MinMaxCurve 求值。rnd 只在 two-constants/two-curves 消耗一次。 */
export function evalMinMaxCurve(mm, t, rnd) {
  if (!mm) return 1;
  if (mm.mode === 'scalar' || mm.mode === 'constant') return mm.v ?? 1;
  if (mm.mode === 'two-constants') {
    const u = rnd();
    return mm.min + (mm.max - mm.min) * u;
  }
  if (mm.mode === 'two-curves') {
    const mul = mm.mul ?? 1;
    const mn = evalCurveKeys(mm.min, t, 1);
    const mx = evalCurveKeys(mm.max, t, 1);
    const u = rnd();
    return (mn + (mx - mn) * u) * mul;
  }
  if (mm.mode === 'curve') return evalCurveKeys(mm.keys, t, mm.mul ?? 1);
  return 1;
}

/** 梯度 rgb 求值（首/末鍵鉗位；鍵少於 2 回 fallback）。 */
export function evalGradientRgb(grad, t, fallback = null) {
  const ks = grad?.rgb || [];
  if (ks.length < 2) return fallback;
  if (t <= ks[0].t) return ks[0].rgb.slice();
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i].t) {
      const a = ks[i - 1], b = ks[i];
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return [0, 1, 2].map((j) => a.rgb[j] + (b.rgb[j] - a.rgb[j]) * u);
    }
  }
  return ks[ks.length - 1].rgb.slice();
}

/** 梯度 alpha 求值（首/末鍵鉗位；空表回 1）。 */
export function evalGradientAlpha(grad, t) {
  const ks = grad?.alpha || [];
  if (!ks.length) return 1;
  if (t <= ks[0].t) return ks[0].a;
  for (let i = 1; i < ks.length; i++) {
    if (t <= ks[i].t) {
      const a = ks[i - 1], b = ks[i];
      const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
      return a.a + (b.a - a.a) * u;
    }
  }
  return ks[ks.length - 1].a;
}

/**
 * MinMaxGradient 求值（colorOverLifetime 等）。
 * 回 { rgb:[r,g,b]|null, a:number }；rgb=null 表示「沿用初始色」。
 * two-gradients 消耗 1 個 rnd（Unity 的 lerpFactor）；其餘不抽。
 */
export function evalMinMaxGradient(mg, t, rnd) {
  if (!mg || mg.mode === 'scalar' || mg.mode === 'constant') return { rgb: null, a: 1 };
  if (mg.mode === 'two-gradients' && mg.min && mg.max) {
    const u = rnd();
    const mn = evalGradientRgb(mg.min, t, [1, 1, 1]);
    const mx = evalGradientRgb(mg.max, t, [1, 1, 1]);
    const aMn = evalGradientAlpha(mg.min, t);
    const aMx = evalGradientAlpha(mg.max, t);
    return {
      rgb: [0, 1, 2].map((j) => mn[j] + (mx[j] - mn[j]) * u),
      a: aMn + (aMx - aMn) * u,
    };
  }
  const g = mg.max || mg.min;
  if (!g) return { rgb: null, a: 1 };
  return { rgb: evalGradientRgb(g, t, null), a: evalGradientAlpha(g, t) };
}

/**
 * startColor 的 MinMaxGradient 語意（rgb 與 alpha 一起；two-constants 用陣列 lerp）。
 * time：Unity 對 startColor 的梯度態是「每顆粒子抽一個時間點」取樣（引擎用
 * 出生隨數當 lerpFactor/時間；app.js 的 p.gradU 即此值）。呼叫端傳入該粒子的 u。
 */
export function evalStartColor(sc, time, rnd) {
  if (!sc) return { rgb: [1, 1, 1], a: 1 };
  if (sc.mode === 'two-constants') {
    const u = rnd();
    return {
      rgb: [0, 1, 2].map((j) => sc.min[j] + (sc.max[j] - sc.min[j]) * u),
      a: sc.min[3] + (sc.max[3] - sc.min[3]) * u,
    };
  }
  if (sc.mode === 'constant') {
    const c = sc.rgba || [1, 1, 1, 1];
    return { rgb: c.slice(0, 3), a: c[3] };
  }
  if (sc.mode === 'two-gradients' && sc.min && sc.max) {
    const r = rnd();
    const mn = evalGradientRgb(sc.min, time, [1, 1, 1]);
    const mx = evalGradientRgb(sc.max, time, [1, 1, 1]);
    const aMn = evalGradientAlpha(sc.min, time);
    const aMx = evalGradientAlpha(sc.max, time);
    return { rgb: [0, 1, 2].map((j) => mn[j] + (mx[j] - mn[j]) * r), a: aMn + (aMx - aMn) * r };
  }
  if (sc.mode === 'gradient') {
    const g = sc.max || sc.min;
    if (g) return { rgb: evalGradientRgb(g, time, [1, 1, 1]), a: evalGradientAlpha(g, time) };
  }
  return { rgb: [1, 1, 1], a: 1 };
}

/** 取樣整條曲線的 [min,max]（出題／夾限用；不消耗 RNG）。 */
export function curveRange(mm, samples = 33) {
  if (!mm) return [1, 1];
  if (mm.mode === 'scalar' || mm.mode === 'constant') return [mm.v ?? 1, mm.v ?? 1];
  if (mm.mode === 'two-constants') {
    return [Math.min(mm.min, mm.max), Math.max(mm.min, mm.max)];
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < samples; i++) {
    const v = evalMinMaxCurve(mm, i / (samples - 1), () => 0.5);
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return [lo, hi];
}
