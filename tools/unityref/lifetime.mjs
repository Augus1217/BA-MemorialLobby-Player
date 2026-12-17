// Over-lifetime 模組 — 獨立參考實作
//
// 權威：
//   * Size over Lifetime：MinMaxCurve 在 t=age/life 求值；separateAxes 時 x/y 各自
//     曲線（z 對正交 billboard 面積無影響）。
//   * Rotation over Lifetime：模組值是**角速度**（Unity 文件：degrees per second；
//     本庫序列化為 rad/s，startRotation 0..2π 可證）。總角＝∫0^age v(t)dt，
//     不是 v(t)×age（curve 態 14 顆才有差；M-series 已修）。
//   * Color over Lifetime：MinMaxGradient(t)；two-gradients 以每顆粒子的固定 u
//     在 min/max 間 Lerp。
//   * ColorBySpeed：u = clamp((|v|−lo)/(hi−lo))，顏色與 alpha **相乘**（M18）。
//   * SizeBySpeed：u 同上，尺寸乘數。
//   * UVModule：frameOverTime 是 MinMaxCurve；scalar＝固定幀、two-constants＝出生抽
//     一次、curve＝對 (t×cycles mod 1) 取樣；SingleRow 只跑第一列（或 rowMode=1 抽列）。
//
// 本檔不 import app.js。

import { evalMinMaxCurve, evalMinMaxGradient } from './curves.mjs';

/** Size over Lifetime：回 [x,y] 乘數（t＝age/life）。 */
export function sizeOverLifetime(def, t, gradU) {
  const u = () => gradU ?? 0.5;
  const x = def.sizeOverLifetime
    ? (Array.isArray(def.sizeOverLifetime)
      ? evalMinMaxCurve({ mode: 'curve', keys: def.sizeOverLifetime }, t, u)
      : evalMinMaxCurve(def.sizeOverLifetime, t, u))
    : 1;
  const y = def.sizeOverLifetimeY ? evalMinMaxCurve(def.sizeOverLifetimeY, t, u) : x;
  return [x, y];
}

/**
 * Rotation over Lifetime：回總角度（rad）。
 * @param {object} mm 角速度 MinMaxCurve
 * @param {number} tNorm age/life
 * @param {number} age 秒
 * @param {number} u 出生隨數（two-constants 用）
 * @param {number} [segments=64] 曲線積分解析度
 */
export function rotationOverLifetime(mm, tNorm, age, u, segments = 64) {
  if (!mm) return 0;
  if (mm.mode === 'scalar' || mm.mode === 'constant') return (mm.v ?? 0) * age;
  if (mm.mode === 'two-constants') {
    const v = mm.min + (mm.max - mm.min) * (u ?? 0.5);
    return v * age;
  }
  if (tNorm <= 1e-9) return 0;
  // 複合 Simpson（segments 必須是偶數）
  const n = Math.max(2, segments + (segments % 2));
  const h = tNorm / n;
  let sum = evalMinMaxCurve(mm, 0, () => u ?? 0.5)
    + evalMinMaxCurve(mm, tNorm, () => u ?? 0.5);
  for (let i = 1; i < n; i++) {
    sum += (i % 2 ? 4 : 2) * evalMinMaxCurve(mm, i * h, () => u ?? 0.5);
  }
  const integral = (h / 3) * sum;        // ∫0^tNorm v(s)ds（s 為正規化生命）
  return integral * (age / tNorm);       // ×life = ∫0^age v dt
}

/** Color over Lifetime：回 {rgb|null, a}；two-gradients 抽 1 個 rnd。 */
export function colorOverLifetime(def, t, gradU, rnd) {
  const col = def.colorOverLifetime;
  if (!col || col.mode === 'scalar' || col.mode === 'constant') return { rgb: null, a: 1 };
  if (col.mode === 'two-gradients' && col.min && col.max) {
    // 每顆粒子固定 u＝gradU；這裡不另外抽（Unity 的 lerpFactor 是出生隨數）。
    return evalMinMaxGradient(col, t, () => gradU ?? 0.5);
  }
  return evalMinMaxGradient(col, t, () => gradU ?? 0.5);
}

/** ColorBySpeed：u 由速度映射；回 {rgbMul|null, aMul}。 */
export function colorBySpeed(def, speed) {
  const cb = def.colorBySpeed;
  if (!cb) return { rgbMul: null, aMul: 1 };
  const lo = cb.range?.[0] ?? 0, hi = cb.range?.[1] ?? 1;
  const u = Math.max(0, Math.min(1, (speed - lo) / Math.max(1e-6, hi - lo)));
  const g = cb.gradient && (cb.gradient.max || cb.gradient.min);
  if (!g) return { rgbMul: null, aMul: 1 };
  const res = evalMinMaxGradient({ mode: 'gradient', max: g }, u, () => 0.5);
  return { rgbMul: res.rgb, aMul: res.a };
}

/** SizeBySpeed：回 [x,y] 乘數。 */
export function sizeBySpeed(def, speed) {
  const sb = def.sizeBySpeed;
  if (!sb) return [1, 1];
  const lo = sb.range?.[0] ?? 0, hi = sb.range?.[1] ?? 1;
  const u = Math.max(0, Math.min(1, (speed - lo) / Math.max(1e-6, hi - lo)));
  if (sb.separateAxes) {
    const x = evalMinMaxCurve(sb.curve, u, () => 1);
    const y = sb.y ? evalMinMaxCurve(sb.y, u, () => 1) : x;
    return [x, y];
  }
  const v = evalMinMaxCurve(sb.curve, u, () => 1);
  return [v, v];
}

/** UVModule startFrame（正規化 0..1）；two-constants/curve 抽 1 次。 */
export function startFrameAt(def, rnd) {
  const sf = def.uvStartFrame;
  if (!sf) return 0;
  if (sf.mode === 'scalar' || sf.mode === 'constant') return sf.v ?? 0;
  return evalMinMaxCurve(sf, 0, rnd);
}

/**
 * UV 幀索引。
 * @param {object} def
 * @param {number} t age/life
 * @param {object} p { uvR, uvStartFrame, uvRow }
 */
export function uvFrameIndex(def, t, p = {}, clampFrame = false) {
  const tiles = def.uvTiles;
  const uvN = tiles ? tiles[0] * tiles[1] : 0;
  if (uvN <= 1) return 0;
  const sf = p.uvStartFrame || 0;
  const anim = def.uvAnim || {};
  const single = anim.type === 1;
  const nx = Math.max(1, tiles[0] | 0), ny = Math.max(1, tiles[1] | 0);
  const n = single ? nx : uvN;
  const cyc = anim.cycles ?? 1;
  let fi;
  if (def.uvFrame) {
    const tt = cyc > 0 ? (t * cyc) % 1 : 0;
    const v = evalMinMaxCurve(def.uvFrame, tt, () => p.uvR ?? 0);
    // 2026-11-23：與產品同步改為 wrap（見 app.js 同段註解與 t3 帳本）。
    const raw = Math.floor((v + sf) * n);
    fi = clampFrame ? Math.min(n - 1, Math.max(0, raw)) : ((raw % n) + n) % n;
    if (!(fi >= 0)) fi = 0;
  } else {
    fi = Math.max(0, Math.floor((t + sf) * cyc * n) % n);
  }
  if (single) {
    let row;
    if ((def.uvRowMode ?? 0) === 1 && p.uvRow != null) row = Math.floor(p.uvRow * ny);
    else row = def.uvRowIndex || 0;
    row = Math.min(ny - 1, Math.max(0, row));
    fi += row * nx;
  }
  return fi;
}
