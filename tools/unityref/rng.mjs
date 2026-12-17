// Unity Random（xorshift128）— 獨立參考實作
//
// 證據：libunity.so 反彙編（WO34 A2，見 renderer/app.js:13021-13053 的註解與
// tests/sysrng_unity_test.mjs 的 6760/6760 逐值驗證）：
//   InitState 0xf4c68：s1 = seed*0x6C078965+1; s2 = s1*K+1; s3 = s2*K+1
//   get_value 0xf4d68：t = s0^(s0<<11); t ^= t>>>8; t ^= s3; t ^= s3>>>19;
//                      s0=s1; s1=s2; s2=s3; s3=t
//   取值：(t & 0x7FFFFF) / 2^23
//
// 本檔不 import app.js；語意直接由反彙編重建。JS 的 `|0` / `>>>` 與 native 的
// 32-bit wrap 等價（Math.imul 保證 32-bit 乘法）。
export const UNITY_RNG_K = 0x6c078965;

/** 建立 Unity Random 序列；回傳 () => [0,1) 的函式。 */
export function unityRng(seed) {
  let s0 = seed | 0;
  let s1 = (Math.imul(s0, UNITY_RNG_K) + 1) | 0;
  let s2 = (Math.imul(s1, UNITY_RNG_K) + 1) | 0;
  let s3 = (Math.imul(s2, UNITY_RNG_K) + 1) | 0;
  return function next() {
    let t = s0 ^ (s0 << 11);
    t ^= t >>> 8;
    t ^= s3;
    t ^= s3 >>> 19;
    s0 = s1; s1 = s2; s2 = s3; s3 = t;
    return (t & 0x7fffff) / 8388608;
  };
}

/**
 * 固定序列 RNG：用於「同一顆粒子的出生隨數已知」時重播運動。
 * 序列耗盡後丟錯，避免靜默回 0 讓差分看起來通過。
 */
export function seqRng(values) {
  let i = 0;
  const f = () => {
    if (i >= values.length) throw new Error(`seqRng exhausted at ${i}/${values.length}`);
    return values[i++];
  };
  f.remaining = () => values.length - i;
  return f;
}

/** 由系統 def 建 RNG（autoRandomSeed=false 時可重建；true 時 seed 由呼叫端提供）。 */
export function rngForSystem(def, autoSeed = 0) {
  return unityRng(def.autoRandomSeed !== false ? (autoSeed | 0) : (def.randomSeed | 0));
}
