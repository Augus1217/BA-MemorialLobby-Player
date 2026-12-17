// Unity MinMaxCurve 取樣（custom data 用）。
//
// 依據（工單 7 A4 ＋ 工單 8 N3）：
// - custom data 的 cd1/cd2 各 4 通道，每通道是一個 MinMaxCurve：
//   mode 0=Scalar（用 scalar）、1=Curve（用 maxCurve）、2=TwoCurves（min/max 之間
//   用每顆粒子的隨機值插值）。
// - **t ＝ age / startLifetime（正規化歲數 0→1），每顆粒子各自 Evaluate**——
//   工單 8 N3 的資料面證據：82 條曲線 key 全落 0..1、末端恰=1.0（秒制會超出）。
// - keyframe 的 time 也是 0..1；取樣用三次 Hermite（Unity AnimationCurve::Evaluate
//   @0x80cf2c；key 的 in/outSlope 參與，weightedMode=0 也一樣——2026-11-21 M11 修正）。
export function cdCurveAt(keys, t) {
  if (!Array.isArray(keys) || !keys.length) return 0;
  if (t <= keys[0].time) return Number(keys[0].value) || 0;
  const last = keys[keys.length - 1];
  if (t >= last.time) return Number(last.value) || 0;
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i];
    if (t <= b.time) {
      const a = keys[i - 1];
      const d = b.time - a.time;
      const av = Number(a.value) || 0;
      const bv = Number(b.value) || 0;
      if (d <= 1e-9) return bv;
      const u = (t - a.time) / d;
      // mech_audit M11：Unity AnimationCurve::Evaluate 是三次 Hermite；CD 曲線
      // 的 key 帶 in/outSlope（例：ch0069 star outSlope=36.083），不能線性內插。
      const as = Number(a.outSlope), bs = Number(b.inSlope);
      if (Number.isFinite(as) && Number.isFinite(bs)) {
        const u2 = u * u, u3 = u2 * u;
        const h00 = 2*u3 - 3*u2 + 1, h10 = u3 - 2*u2 + u;
        const h01 = -2*u3 + 3*u2, h11 = u3 - u2;
        return h00*av + h10*d*as + h01*bv + h11*d*bs;
      }
      return av + (bv - av) * u;
    }
  }
  return Number(last.value) || 0;
}

export function cdChannelAt(ch, t, rnd = 0.5) {
  if (!ch) return 0;
  const mode = ch.mode | 0;
  const scalar = Number(ch.scalar) || 0;
  if (mode === 0) return scalar;
  // 工單 9 T1（native 0x960e08 `fmul s0,s0,[x20,#0xc]`）：MinMaxCurve::Evaluate
  // 的輸出**再乘 m_Scalar**。Curve/TwoCurves 模式都一樣——漏乘會讓 112 條
  // 有鍵通道的振幅全錯（26,000 通道中 25,823 條 scalar≠1）。
  if (mode === 2) {
    const lo = cdCurveAt(ch.minCurve, t);
    const hi = cdCurveAt(ch.maxCurve, t);
    return (lo + (hi - lo) * rnd) * scalar;
  }
  return cdCurveAt(ch.maxCurve, t) * scalar;
}

// 把一個 vec4 CD 寫進 out（Float32Array(4)），避免每幀配置新陣列。
export function cdVecInto(out, cd, t, rnd = 0.5) {
  if (!cd) { out[0] = 0; out[1] = 0; out[2] = 0; out[3] = 0; return out; }
  out[0] = cdChannelAt(cd.x, t, rnd);
  out[1] = cdChannelAt(cd.y, t, rnd);
  out[2] = cdChannelAt(cd.z, t, rnd);
  out[3] = cdChannelAt(cd.w, t, rnd);
  return out;
}

// ---- 1a 家族的 vertex 端組裝（原文：Assets/spike/dsfx_shaders.json）----
// 兩族的算式其實是**同一個形狀**（逐分量、xy 用 ST.xy、zw 用 ST.zw）：
//
//   pair(i) = CD1[i]·(Til1[i]·ST[i] + Off1[i])
//           + CD2[i]·(Til2[i]·ST[i] + Off2[i])
//           + CD1[i+2]·(Til1[i+2]·ST[i+2] + Off1[i+2])
//           + CD2[i+2]·(Til2[i+2]·ST[i+2] + Off2[i+2])
//
// 各輸出只是「換哪一組選擇器與哪一張 ST」：
//   Distort_1a   T3.zw = pair(Distort*, ST=_Tex_Distort_ST)
//                T5.xy = pair(Main*,    ST=_Tex_Main_ST)
//                T5.zw = pair(Mask*,    ST=_Tex_Mask_ST)
//   Double       T3.zw = pair(DistortR*, ST=_Tex_DistortRG_ST)
//                T5.xy = pair(DistortG*, ST=_Tex_DistortRG_ST)
//                T5.zw = pair(Main*,     ST=_Tex_Main_ST)
//                T6.xy = pair(Mask*,     ST=_Tex_Mask_ST)
//
// 註：2026-10-31 第一版漏了 ST 乘數與 CD1/CD2 的 tiling 項（因為當時用 grep 讀
// vertex，漏掉不含關鍵字的乘法行）；已由三份稽核＋原文逐行核對修正。
const g = (a, i) => (Array.isArray(a) ? (Number(a[i]) || 0) : 0);
const st4 = (a) => (Array.isArray(a) && a.length >= 4 ? a : [1, 1, 0, 0]);

function pair(cd1, cd2, til1, off1, til2, off2, ST, i) {
  const j = i + 2;
  return cd1[i] * (g(til1, i) * ST[i] + g(off1, i))
       + cd2[i] * (g(til2, i) * ST[i] + g(off2, i))
       + cd1[j] * (g(til1, j) * ST[j] + g(off1, j))
       + cd2[j] * (g(til2, j) * ST[j] + g(off2, j));
}

export function distort1aVecs(cd1, cd2, s, out) {
  const S = s || {};
  const stD = st4(S.stD), stM = st4(S.stM), stK = st4(S.stK);
  out.t3[0] = pair(cd1, cd2, S.dTil1, S.dOff1, S.dTil2, S.dOff2, stD, 0);
  out.t3[1] = pair(cd1, cd2, S.dTil1, S.dOff1, S.dTil2, S.dOff2, stD, 1);
  out.t5[0] = pair(cd1, cd2, S.mTil1, S.mOff1, S.mTil2, S.mOff2, stM, 0);
  out.t5[1] = pair(cd1, cd2, S.mTil1, S.mOff1, S.mTil2, S.mOff2, stM, 1);
  out.t5[2] = pair(cd1, cd2, S.kTil1, S.kOff1, S.kTil2, S.kOff2, stK, 0);
  out.t5[3] = pair(cd1, cd2, S.kTil1, S.kOff1, S.kTil2, S.kOff2, stK, 1);
  return out;
}

export function doubleDistort1aVecs(cd1, cd2, s, out) {
  const S = s || {};
  const stRG = st4(S.stRG), stM = st4(S.stM), stK = st4(S.stK);
  out.t3[0] = pair(cd1, cd2, S.dTilR1, S.dOffR1, S.dTilR2, S.dOffR2, stRG, 0);
  out.t3[1] = pair(cd1, cd2, S.dTilR1, S.dOffR1, S.dTilR2, S.dOffR2, stRG, 1);
  out.t5[0] = pair(cd1, cd2, S.dTilG1, S.dOffG1, S.dTilG2, S.dOffG2, stRG, 0);
  out.t5[1] = pair(cd1, cd2, S.dTilG1, S.dOffG1, S.dTilG2, S.dOffG2, stRG, 1);
  out.t5[2] = pair(cd1, cd2, S.mTil1, S.mOff1, S.mTil2, S.mOff2, stM, 0);
  out.t5[3] = pair(cd1, cd2, S.mTil1, S.mOff1, S.mTil2, S.mOff2, stM, 1);
  out.t6[0] = pair(cd1, cd2, S.kTil1, S.kOff1, S.kTil2, S.kOff2, stK, 0);
  out.t6[1] = pair(cd1, cd2, S.kTil1, S.kOff1, S.kTil2, S.kOff2, stK, 1);
  return out;
}
