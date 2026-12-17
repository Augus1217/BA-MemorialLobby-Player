// 粒子運動模組 — 獨立參考實作
//
// 順序（與引擎一致；每段的證據等級見 verdict）：
//   1. ForceModule            v += f·dt
//   2. Radial（VelocityOL）    v += rad·(q−c)/|q−c|·dt
//   3. GravityModifier         v += worldToLocal(rot, [0,−g,0])·dt
//   4. Orbital（VelocityOL）   v += ω×(q−c)          ← 以速度表達，才能被 LimitVelocity 夾
//   5. LimitVelocity(clamp)    球形/逐軸 dampen 收斂（native 0x977b68 PROVEN；讀未乘 spd 的 v）
//   6. Drag                    |v| ← max(|v|−drag·dt·S·Q, 0)（native 0x9780bc PROVEN）
//   7. 積分                    q += v·kV·spd·dt      ← speedModifier 在此乘一次
//      （R7/R8 2026-12-17 PROVEN：native 積分器 0x94fc14-0x94fc50 pos+=(A+B)×speedMod×dt；
//       clamp 0x977b68 全函式 0 個 +0x4c0 讀取 → clamp 在 spd 之前）
//
// 未證（PARTIAL/UNPROVEN）：
//   * Force/Radial/Gravity/Orbital 彼此的順序：R6 2026-12-17 PROVEN 四者寫分離累加緩衝、
//     clamp 才相加 → 完全交換（不限 dt→0）。
//
// 本檔不 import app.js。

import { evalMinMaxCurve } from './curves.mjs';

/** LimitVelocityOverLifetime 的 dampen 收斂（native 0x977b68）。 */
export function clampVelocity(v, spec, dt) {
  const out = [v[0], v[1], v[2]];
  if (!(spec && spec.dampen > 0)) return out;   // native: dampen<=0 整段跳過
  const f = 1 - Math.pow(1 - spec.dampen, 30 * Math.abs(dt));
  if (spec.separateAxis) {
    const lims = [spec.limit, spec.limitY, spec.limitZ];
    for (let a = 0; a < 3; a++) {
      const L = lims[a];
      if (!(L > 1e-9)) continue;
      const s = Math.abs(out[a]);
      if (s > L) out[a] = Math.sign(out[a]) * (s + f * (L - s));
    }
    return out;
  }
  const L = spec.magnitude ?? spec.limit;
  if (!(L > 1e-9)) return out;
  const s = Math.hypot(out[0], out[1], out[2]);
  if (s <= L) return out;
  const k = (s + f * (L - s)) / s;
  return [out[0] * k, out[1] * k, out[2] * k];
}

/** LimitVelocity 的 drag（native 0x9780bc..0x978260）。size＝世界單位。 */
export function dragVelocity(v, drag, dt, multSize, size, multVel) {
  const out = [v[0], v[1], v[2]];
  if (!(drag > 0)) return out;
  const speed = Math.hypot(v[0], v[1], v[2]);
  if (!(speed > 1e-15)) return out;
  const S = multSize ? Math.PI * (size * 0.5) * (size * 0.5) : 1;
  const Q = multVel ? speed * speed : 1;
  const A = drag * dt * S * Q;
  const k = Math.max(speed - A, 0) / speed;
  return [out[0] * k, out[1] * k, out[2] * k];
}

/**
 * 推進一顆粒子的運動。
 * @param {object} p 粒子狀態：q/v/f/orb/orbC/rad/spd/clampSpec/drag/multDragBySize/
 *   multDragByVel/sizeWorld/gravWorld/gravCurve/gravRot/gradU
 * @param {number} dtSim 模擬秒
 * @param {object} ctx { kV, worldToLocal(wr,v), tNorm, persist? }
 *   persist='none'（預設）＝與引擎一致：只把 force/radial/gravity 寫回 p.v；
 *   orbital/speedModifier/clamp/drag 只作用在當幀的積分速度。
 *   persist='all'＝把 spd/clamp/drag 也寫回（Unity「速度流持久」的另一種讀法，
 *   用於 drag 持久性 A/B；未證，預設不開）。
 * @returns {{q:number[], v:number[], vIntegrate:number[], speed:number}}
 *   v＝下一個模擬步要讀的基礎速度；vIntegrate＝本步實際用於積分的速度。
 */
export function stepMotion(p, dtSim, ctx) {
  const v = [p.v[0], p.v[1], p.v[2]];
  const q = [p.q[0], p.q[1], p.q[2]];
  if (p.f) {
    v[0] += p.f[0] * dtSim;
    v[1] += p.f[1] * dtSim;
    v[2] += p.f[2] * dtSim;
  }
  const c = p.orbC || [0, 0, 0];
  const qx = q[0] - c[0], qy = q[1] - c[1], qz = q[2] - c[2];
  if (p.rad) {
    const L = Math.hypot(qx, qy, qz);
    if (L > 1e-6) {
      const k = p.rad * dtSim / L;
      v[0] += qx * k; v[1] += qy * k; v[2] += qz * k;
    }
  }
  if (p.gravWorld || p.gravCurve) {
    // gravityModifier 的曲線值也要 ×9.81（引擎 tick：mmcAt(...)×9.81×GRAV_MUL）；
    // p.gravWorld 在出生時已乘過，曲線態則在這裡乘。
    const g = p.gravCurve
      ? evalMinMaxCurve(p.gravCurve, ctx.tNorm ?? 0, () => p.gradU ?? 0) * 9.81 * (p.gravMul ?? 1)
      : p.gravWorld;
    if (g) {
      const gL = p.gravRot ? ctx.worldToLocal(p.gravRot, [0, -g, 0]) : [0, -g, 0];
      v[0] += gL[0] * dtSim; v[1] += gL[1] * dtSim; v[2] += gL[2] * dtSim;
    }
  }
  // 到這裡為止＝引擎會寫回 p.v 的基礎速度（力/徑向/重力）。
  const vBase = [v[0], v[1], v[2]];
  let vx = v[0], vy = v[1], vz = v[2];
  if (p.orb) {
    vx += p.orb[1] * qz - p.orb[2] * qy;
    vy += p.orb[2] * qx - p.orb[0] * qz;
    vz += p.orb[0] * qy - p.orb[1] * qx;
  }
  const spd = p.spd ?? 1;
  if (p.clampSpec) {
    const cv = clampVelocity([vx, vy, vz], p.clampSpec, dtSim);
    vx = cv[0]; vy = cv[1]; vz = cv[2];
  }
  if (p.drag) {
    const dv = dragVelocity([vx, vy, vz], p.drag, dtSim,
      p.multDragBySize, p.sizeWorld ?? 1, p.multDragByVel);
    vx = dv[0]; vy = dv[1]; vz = dv[2];
  }
  // R7/R8：speedModifier 在積分步乘一次（native 0x94fc40/44；clamp 看不到 spd）。
  const k = (ctx.kV ?? 1) * spd * dtSim;
  const nq = [q[0] + vx * k, q[1] + vy * k, q[2] + vz * k];
  const vIntegrate = [vx, vy, vz];
  // persist='drag'：與引擎一致——drag 結果寫回速度流（native 0x97822c PROVEN_WRITEBACK），
  // orbital 是當幀修飾，寫回前拆掉；spd 不在 vx 裡（只在積分步乘）→ 不用拆。
  let vOut = vBase;
  if (ctx.persist === 'drag' && p.drag) {
    const orbX = p.orb ? (p.orb[1] * qz - p.orb[2] * qy) : 0;
    const orbY = p.orb ? (p.orb[2] * qx - p.orb[0] * qz) : 0;
    const orbZ = p.orb ? (p.orb[0] * qy - p.orb[1] * qx) : 0;
    vOut = [vx - orbX, vy - orbY, vz - orbZ];
  }
  return {
    q: nq,
    v: ctx.persist === 'all' ? vIntegrate : vOut,
    vIntegrate,
    speed: Math.hypot(vx, vy, vz),
  };
}

/**
 * 由系統資料建立一顆粒子的運動參數（不含 RNG 抽樣；抽樣在 system.mjs）。
 * 只做「資料 → 參數」的無隨機映射，方便題庫列期望值。
 */
export function motionParamsFromData(def, opts = {}) {
  const p = {
    f: null, orb: null, orbC: null, rad: 0, spd: 1,
    clampSpec: null, drag: 0, multDragBySize: false, multDragByVel: false,
    sizeWorld: opts.sizeWorld ?? 1,
    gravWorld: def.gravity ? def.gravity * 9.81 * (opts.gravMul ?? 1) : 0,
    gravCurve: null,
    gravRot: (def.velocityOL && Array.isArray(def.velocityOL.wRot)) ? def.velocityOL.wRot : null,
    gradU: opts.gradU ?? 0.5,
  };
  if (def.gravityCurve && def.gravityCurve.mode !== 'scalar' && def.gravityCurve.mode !== 'constant') {
    p.gravCurve = def.gravityCurve;
  }
  const cv = def.clampVelocity;
  if (cv) {
    const lim = opts.clampLimit ?? 0;
    if (lim > 1e-9) {
      p.clampSpec = {
        limit: lim,
        limitY: opts.clampLimitY ?? lim,
        limitZ: opts.clampLimitZ ?? lim,
        separateAxis: !!cv.separateAxis,
        dampen: cv.dampen || 0,
        magnitude: opts.clampMagnitude ?? null,
      };
      const dg = opts.clampDrag ?? 0;
      if (dg > 1e-9) p.drag = dg;
      p.multDragBySize = !!cv.multDragBySize;
      p.multDragByVel = !!cv.multDragByVel;
    }
  }
  return p;
}
