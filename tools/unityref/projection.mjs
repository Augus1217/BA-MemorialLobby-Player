// scalingMode → GO 空間↔螢幕 px 的線性投影 — 獨立參考實作
//
// 權威：
//   * Unity ParticleSystemScalingMode 三值（game_semantics §1）
//   * native 0x94ceac 三路分支（FORMULAS.md 公式 1）：
//       kHierarchy(0) = |lossyScale|（全祖先乘積）→ 資料 fullNet
//       kLocal(1)     = |自身 localScale| × 400（S*=1/400 場景父層，native 推導）
//       kShape(2)     = 尺寸 1；只有 shape 吃自身 scale
//   * 投影：vAxes＝dump 端給的「node 本地 1 單位 = 幾 px」三軸（螢幕分量）。
//     mode0 直接使用（已含鏈上旋轉/非均勻縮放）；mode1/2 只取方向，大小由
//     selfScale×400 決定。
//
// 本檔不 import app.js；常數由呼叫端注入（預設值＝產品資料的語意常數）。

export const PSLOCAL_DEFAULT = 400;

/**
 * @param {object} def 系統資料
 * @param {object} [opts]
 * @param {number} [opts.psLocal=400] Local 模式的 px 係數
 * @param {number} [opts.viewportPx=Infinity] 「1 個視口分數」等於幾 layer px
 * @param {number} [opts.kz=1] 透視 z 放大係數（本庫 idle 皆 1）
 */
export function sysAxes(def, opts = {}) {
  const psLocal = opts.psLocal ?? PSLOCAL_DEFAULT;
  const viewportPx = opts.viewportPx ?? Infinity;
  const kz = opts.kz ?? 1;
  const mode = def.scalingMode ?? 0;
  const lc = mode === 1 ? psLocal : 1;
  const sizeMul = (mode === 1 ? (def.selfScale ?? 1) * lc
    : mode === 2 ? 1
      : (def.fullNet ?? 1) * (def.pxu ?? 1)) * kz;
  const shapeMul = (mode === 0 ? (def.fullNet ?? 1) * (def.pxu ?? 1)
    : (def.selfScale ?? 1) * lc) * kz;
  const velMul = sizeMul;

  const VA = Array.isArray(def.vAxes) && def.vAxes.length === 3 ? def.vAxes : null;
  let AXx = [1, 0], AXy = [0, 1], AXz = [0, 0];
  let vScale = velMul, sScale = shapeMul;
  if (VA) {
    if (mode === 0) {
      AXx = [VA[0][0], VA[0][1]];
      AXy = [VA[1][0], VA[1][1]];
      AXz = [VA[2][0], VA[2][1]];
      vScale = sScale = kz;
    } else {
      const nrm = (a) => {
        const l = Math.hypot(a[0], a[1]) || 1;
        return [a[0] / l, a[1] / l];
      };
      AXx = nrm(VA[0]); AXy = nrm(VA[1]); AXz = nrm(VA[2]);
    }
  }
  // z 軸離群安全閥：axLen 是投影前軸長；單軸超過其他軸 4 倍＝該軸指向深度。
  // 只影響 startSpeed 沿 +Z 的慣例（見 app.js sysAxes 註解），orbital/radial/
  // clamp 照套。
  const fn = def.fullNet ?? 0;
  const an = Array.isArray(def.axLen) && def.axLen.length === 3 ? def.axLen.map(Math.abs) : null;
  const zSane = !an || !(fn > 1e-9) || an[2] <= 4 * Math.max(an[0], an[1], fn);
  const pu = (VA && mode === 0)
    ? (Math.hypot(AXx[0], AXx[1]) + Math.hypot(AXy[0], AXy[1])) / 2
    : vScale;
  // Renderer 的 min/maxParticleSize 是「視口高度分數」（native 0xac28d4/0xac2a80
  // ＋ 官方文件；見 app.js particleSizeCap 註解）。mesh renderMode=4 不吃。
  let floorPx = null, capPx = null;
  if (def.renderMode !== 4 && Number.isFinite(viewportPx)) {
    const r = def.renderer || {};
    const mx = Number(r.maxParticleSize), mn = Number(r.minParticleSize);
    floorPx = mn > 0 ? mn * viewportPx : null;
    capPx = mx > 0 ? mx * viewportPx : null;
  }
  return {
    AXx, AXy, AXz, vScale, sScale,
    kV: vScale / (sScale || 1),
    sizeMul, shapeMul, velMul, zSane, pu, floorPx, capPx,
  };
}

/** GO 三分量 → 螢幕位移（Unity y-up → 螢幕 y-down 只翻一次）。 */
export function goProj(ax, gx, gy, gz, sc = 1) {
  return [
    (gx * ax.AXx[0] + gy * ax.AXy[0] + gz * ax.AXz[0]) * sc,
    -(gx * ax.AXx[1] + gy * ax.AXy[1] + gz * ax.AXz[1]) * sc,
  ];
}

/** 世界軸→node 本地（velocityOL/forceOL space=World）：v_local_i = Σ_j w_j·wRot[j][i]。 */
export function worldToLocal(wr, w) {
  return [
    w[0] * wr[0][0] + w[1] * wr[1][0] + w[2] * wr[2][0],
    w[0] * wr[0][1] + w[1] * wr[1][1] + w[2] * wr[2][1],
    w[0] * wr[0][2] + w[1] * wr[1][2] + w[2] * wr[2][2],
  ];
}

/** PSR pivot 位移：offset = pivot⊙最終尺寸，隨粒子旋轉（y 取負＝螢幕 y-down）。 */
export function pivotOffset(def, w, h, rot) {
  const pv = def.renderer && def.renderer.pivot;
  if (!pv || (!pv[0] && !pv[1])) return null;
  const lx = pv[0] * w, ly = -pv[1] * h;
  const c = Math.cos(rot || 0), s = Math.sin(rot || 0);
  return [lx * c - ly * s, lx * s + ly * c];
}

/** PSR flip：逐軸以機率鏡射，回 ±1 或 null（無鏡射）。 */
export function flipSigns(def, rnd) {
  const f = def.renderer && def.renderer.flip;
  if (!f) return null;
  const sx = f[0] > 0 && rnd() < f[0] ? -1 : 1;
  const sy = f[1] > 0 && rnd() < f[1] ? -1 : 1;
  return (sx < 0 || sy < 0) ? [sx, sy] : null;
}
