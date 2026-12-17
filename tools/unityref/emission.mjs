// EmissionModule 排程 — 獨立參考實作
//
// 權威：
//   * Unity EmissionModule：rateOverTime＝每秒粒子數（乘 curve 隨循環相位）；
//     rateOverDistance＝每移動一單位距離的粒子數；bursts＝在發射時間軸上的
//     (time, count, cycleCount, repeatInterval, probability)。
//   * startDelay：整個系統的模擬時間軸延後 startDelay 秒——rate 與 burst 共用
//     同一條時間軸（N10 ledger：burst 首發＝startDelay + t，不是 max(startDelay,t)）。
//   * looping=false：播完 duration 後停發，既有粒子自然死亡。
//   * cycleCount=0：無限重複（每 repeatInterval 秒一次）；>0：每個 loop 內
//     t, t+repeat, … 共 cycleCount 次（Unity 文件＋N10 資料核對）。
//
// 未證（UNPROVEN，題庫不得列入必須全過）：
//   * 第一顆 rate 粒子的相位：Unity 內部累加器可能等到 1/rate 才發；本庫引擎
//     在 t=0 就發。此為相位常數，不是機制語意（opts.emitPhase 可切換）。
//   * burst count 的 curve 態取樣時間（全庫 2 顆；Unity 文件未明載）。
//
// 本檔不 import app.js。

import { evalMinMaxCurve } from './curves.mjs';

/** 建立系統的發射排程狀態。 */
export function createEmissionState(def) {
  return {
    clock: 0,
    emitT: 0,            // 'immediate' 相位的倒數計時器（秒）
    emitAcc: 0,          // 'accumulator' 相位的分數粒子累加器
    rateConst: null,     // two-constants rate：整場只抽一次
    rodAcc: 0,
    bursts: (def.bursts || []).map((b) => ({
      t: b.t || 0,
      cycles: b.cycles | 0,
      repeat: Math.max(b.repeat || 0.01, 0.01),
      probability: b.probability ?? 1,
      next: b.t || 0,
      firedLoop: -1,
      firedCount: 0,
    })),
  };
}

/** rateOverTime 的當下值（每模擬秒粒子數）。 */
export function emissionRate(def, st, phase, rnd) {
  if (def.emissionEnabled === false) return 0;
  const rc = def.emissionRateCurve;
  if (rc) {
    if (rc.mode === 'scalar' || rc.mode === 'constant') {
      const v = typeof rc.v === 'number' ? rc.v : def.emissionRate;
      return Math.max(0, v || 0);
    }
    if (rc.mode === 'two-constants') {
      if (st.rateConst == null) st.rateConst = evalMinMaxCurve(rc, 0, rnd);
      return Math.max(0, st.rateConst);
    }
    return Math.max(0, evalMinMaxCurve(rc, phase, rnd));
  }
  return Math.max(0, def.emissionRate || 0);
}

/**
 * 推進一個模擬步，回傳這一步應發射的粒子數（尚未 spawn）。
 * @param {object} def
 * @param {object} st createEmissionState 的狀態
 * @param {number} dtSim 已乘 simulationSpeed 的模擬秒
 * @param {() => number} rnd
 * @param {object} [opts]
 * @param {'immediate'|'accumulator'} [opts.emitPhase='immediate']
 * @param {number} [opts.movedDistance=0] 發射器本步移動距離（本地單位）
 * @returns {{total:number, rate:number, bursts:number, distance:number, events:Array<{kind:string,n:number,t:number}>}}
 */
export function stepEmission(def, st, dtSim, rnd, opts = {}) {
  const events = [];
  const emitPhase = opts.emitPhase ?? 'immediate';
  const sd = def.startDelay || 0;
  const dur = def.duration ?? 5;
  st.clock += dtSim;
  if (st.clock < sd) {
    return { total: 0, rate: 0, bursts: 0, distance: 0, events };
  }
  const sysT = st.clock - sd;
  const oneShotDone = def.looping === false && sysT > dur;
  const phase = dur > 1e-9 ? (sysT % dur) / dur : 0;
  let nRate = 0, nBurst = 0, nDist = 0;

  if (!oneShotDone && def.emissionEnabled !== false) {
    // rateOverTime
    const rate = emissionRate(def, st, phase, rnd);
    if (rate > 0) {
      if (emitPhase === 'immediate') {
        st.emitT -= dtSim;
        let guard = 0;
        while (st.emitT <= 0 && guard++ < 4096) {
          st.emitT += 1 / rate;
          nRate++;
        }
      } else {
        st.emitAcc += rate * dtSim;
        while (st.emitAcc >= 1) { st.emitAcc -= 1; nRate++; }
      }
      if (nRate) events.push({ kind: 'rate', n: nRate, t: st.clock });
    }
    // rateOverDistance
    const rod = def.rateOverDistance;
    if (rod && opts.movedDistance > 0) {
      st.rodAcc += opts.movedDistance * evalMinMaxCurve(rod, 0, rnd);
      while (st.rodAcc >= 1) { st.rodAcc -= 1; nDist++; }
      if (nDist) events.push({ kind: 'distance', n: nDist, t: st.clock });
    }
    // bursts
    for (const bs of st.bursts) {
      if (bs.cycles === 0) {
        let guard = 0;
        while (sysT >= bs.next && guard++ < 4096) {
          if (rnd() < bs.probability) {
            // E15（R7 2026-12-17 PROVEN）：count 的 MinMaxCurve 以 tick 末時鐘/duration 求值
            // （native 0x969d4c fdiv end/dur → 0x9693ec；fmin 夾 0.9999899864）。
            const n = Math.max(0, Math.round(evalMinMaxCurve(bs.count, burstTNorm(st.clock, dur, def.looping), rnd)));
            if (n) { nBurst += n; events.push({ kind: 'burst', n, t: st.clock }); }
          }
          bs.next += bs.repeat;
        }
      } else {
        const loopIdx = def.looping === false ? 0 : Math.floor(sysT / Math.max(1e-9, dur));
        const tt = sysT - loopIdx * dur;
        if (bs.firedLoop !== loopIdx) { bs.firedLoop = loopIdx; bs.firedCount = 0; }
        while (bs.firedCount < bs.cycles && tt >= bs.t + bs.firedCount * bs.repeat) {
          if (rnd() < bs.probability) {
            const n = Math.max(0, Math.round(evalMinMaxCurve(bs.count, burstTNorm(tt, dur, false), rnd)));
            if (n) { nBurst += n; events.push({ kind: 'burst', n, t: st.clock }); }
          }
          bs.firedCount++;
        }
      }
    }
  }
  return { total: nRate + nBurst + nDist, rate: nRate, bursts: nBurst, distance: nDist, events };
}

// E15（R7 2026-12-17 PROVEN）：burst.count 的 MinMaxCurve 取樣時間＝tick 末系統時鐘 / duration
// （looping 以 duration 回繞；非 looping clamp 到 duration；native 查表時間夾 ≤0.9999899864）。
function burstTNorm(clock, dur, looping) {
  if (!(dur > 1e-9)) return 0;
  let t = clock;
  if (looping === false) t = Math.min(t, dur);
  else t = t - Math.floor(t / dur) * dur;
  return Math.min(0.9999899864, Math.max(0, t / dur));
}

/**
 * 解析 burst 在 [0, tEnd] 內的所有發射時刻（不含 RNG；給題庫的期望值用）。
 * 回 [{burstIndex, time, cycle}]，time 已含 startDelay。
 */
export function burstTimes(def, tEnd) {
  const sd = def.startDelay || 0;
  const dur = def.duration ?? 5;
  const out = [];
  (def.bursts || []).forEach((b, bi) => {
    const t0 = b.t || 0;
    const rep = Math.max(b.repeat || 0.01, 0.01);
    const cyc = b.cycles | 0;
    if (cyc === 0) {
      for (let k = 0; ; k++) {
        const t = sd + t0 + k * rep;
        if (t > tEnd) break;
        out.push({ burstIndex: bi, time: t, cycle: k });
        if (k > 100000) break;
      }
    } else if (def.looping === false) {
      for (let k = 0; k < cyc; k++) {
        const t = sd + t0 + k * rep;
        if (t > tEnd) break;
        out.push({ burstIndex: bi, time: t, cycle: k });
      }
    } else {
      for (let loop = 0; ; loop++) {
        const base = sd + loop * dur;
        if (base > tEnd) break;
        for (let k = 0; k < cyc; k++) {
          const t = base + t0 + k * rep;
          if (t > tEnd) break;
          out.push({ burstIndex: bi, time: t, cycle: loop * cyc + k });
        }
        if (loop > 100000) break;
      }
    }
  });
  return out.sort((a, b) => a.time - b.time);
}
