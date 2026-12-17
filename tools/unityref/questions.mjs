// questions.mjs — 粒子題庫生成器（Unity 直譯器 × 引擎函式）
//
// 每題＝一顆粒子的一個機制、一組輸入、一個期望值。期望值由 tools/unityref 的
// 獨立參考實作算出；`run(engine)` 用 app.js 抽出的真實函式算引擎答案。
// 題庫自測（tests/questions_selftest.mjs）要求兩者逐題相等；mutation harness
// 注入已知 bug 後，要求題庫檢出（≥1 題翻盤）。
//
// 題目 schema：
//   id / lobby / systemName / pathId / mechanism / phase / inputs / expected /
//   choices / answer / trap / evidence / difficulty / verdict / run
//
// verdict：PROVEN＝有 native/官方文件證據；UNPROVEN＝語意未證（不得列入必須全過）。
import { evalMinMaxCurve, evalGradientRgb, evalGradientAlpha } from './curves.mjs';
import { sizeOverLifetime, rotationOverLifetime, colorOverLifetime, colorBySpeed, sizeBySpeed, uvFrameIndex } from './lifetime.mjs';
import { clampVelocity, dragVelocity, stepMotion } from './motion.mjs';
import { emissionRate, createEmissionState, burstTimes } from './emission.mjs';
import { sysAxes, goProj, worldToLocal } from './projection.mjs';
import { sampleShape } from './shape.mjs';
import { unityRng } from './rng.mjs';
import { createSystem, spawnParticle } from './system.mjs';

// 策劃過的 MinMaxCurve 欄位（依機制分組；只收有語意意義的）
const CURVE_FIELDS = [
  ['startLifetime', 'initial.startLifetime'],
  ['startSpeed', 'initial.startSpeed'],
  ['startSize', 'initial.startSize'],
  ['startSizeY', 'initial.startSizeY'],
  ['startRotation', 'initial.startRotation'],
  ['startRotationX', 'initial.startRotationX'],
  ['startRotationY', 'initial.startRotationY'],
  ['emissionRateCurve', 'emission.rateCurve'],
  ['gravityCurve', 'motion.gravityCurve'],
  ['rateOverDistance', 'emission.rateOverDistance'],
  ['sizeOverLifetime', 'lifetime.size'],
  ['sizeOverLifetimeY', 'lifetime.sizeY'],
  ['rotationOL', 'lifetime.rotation'],
  ['rotationOLx', 'lifetime.rotationX'],
  ['rotationOLy', 'lifetime.rotationY'],
  ['uvFrame', 'lifetime.uvFrame'],
  ['uvStartFrame', 'lifetime.uvStartFrame'],
];

const EVIDENCE = {
  curve: 'game_semantics.md:85-93（MinMaxCurve.Evaluate 原文）＋ native 0x80cf2c（Hermite）',
  gradient: 'game_semantics.md:113-128（MinMaxGradient/Gradient 鍵表）',
  clamp: 'physics_clampvelocity.json（verdict=PROVEN，0x977b68）',
  drag: 'drag_formula.json（verdict=PROVEN，0x9780bc..0x978260）',
  size: 'app.js sizeOverLifetimeAt＋Unity Size over Lifetime 語意',
  rot: 'app.js rotOLAt（∫v dt）＋ M-series 修正紀錄',
  color: 'app.js colAlphaAt/colRgbAt（M1/M18/N1 修正）',
  uv: 'app.js uvFrameIndex（M11a/M11b）＋ Unity UVModule 語意',
  emission: 'app.js emissionRateOf（M2）＋ WO35 emissionEnabled',
  burst: 'n10_ledger.md:107-118（startDelay 相位）＋ Unity Burst 語意',
  projection: 'FORMULAS.md:35-109（scalingMode 三路）＋ app.js sysAxes',
};

const isCurve = (mm) => mm && typeof mm === 'object' && typeof mm.mode === 'string';

/** 固定順序的選項洗牌（以字串雜湊為種，不用 Math.random）。 */
function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
function shuffleChoices(expected, traps, seedKey) {
  const opts = [expected, ...traps];
  let seed = hashStr(seedKey) || 1;
  for (let i = opts.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = seed % (i + 1);
    const t = opts[i]; opts[i] = opts[j]; opts[j] = t;
  }
  const fmt = (v) => Array.isArray(v) ? v.map((x) => +(+x).toFixed(5)).join(', ')
    : (typeof v === 'number' ? +v.toFixed(5) : String(v));
  const labels = opts.map(fmt);
  return { choices: labels, answer: labels.indexOf(fmt(expected)) };
}
const num = (x) => (typeof x === 'number' ? +x.toFixed(6) : x);

/**
 * 建題庫。
 * @param {object} DATA lobby_particles.json
 * @param {object} [opts]
 * @param {string[]} [opts.lobbies] 只收這些廳（預設全庫）
 * @param {number} [opts.maxPerMech=2] 每系統每機制最多幾題
 */
export function buildQuestions(DATA, opts = {}) {
  const lobbies = opts.lobbies || Object.keys(DATA).filter((k) => k !== '_meta');
  const maxPerMech = opts.maxPerMech ?? 2;
  const qs = [];
  let seq = 0;
  const add = (q) => {
    seq++;
    const baseId = q.id || `${q.lobby}.${q.systemName}.${q.mechanism}`;
    qs.push({ ...q, id: `${baseId}.${String(seq).padStart(5, '0')}` });
  };

  for (const lobby of lobbies) {
    const hall = DATA[lobby];
    if (!hall || !hall.systems) continue;
    for (const def of hall.systems) {
      const where = `${lobby}/${def.name}`;
      const base = { lobby, systemName: def.name, pathId: String(def.path_id) };

      // ── 1) MinMaxCurve ─────────────────────────────────────────────────
      for (const [field, mech] of CURVE_FIELDS) {
        const mm = def[field];
        if (!isCurve(mm)) continue;
        const t = [0.13, 0.62][seq % 2];
        const r = [0.37, 0.81][seq % 2];
        const expected = num(evalMinMaxCurve(mm, t, () => r));
        const traps = [];
        if (mm.mode === 'curve') {
          // 陷阱：線性內插（忽略 slope）／忽略 mul
          const lin = (() => {
            const k = mm.keys || [];
            if (!k.length) return expected;
            if (t <= k[0].t) return k[0].v * (mm.mul ?? 1);
            for (let i = 1; i < k.length; i++) {
              if (t <= k[i].t) {
                const a = k[i - 1], b = k[i];
                const u = (t - a.t) / Math.max(1e-6, b.t - a.t);
                return (a.v + (b.v - a.v) * u) * (mm.mul ?? 1);
              }
            }
            return k[k.length - 1].v * (mm.mul ?? 1);
          })();
          traps.push(num(lin), num(expected / (mm.mul ?? 1) || 0));
        } else if (mm.mode === 'two-constants') {
          traps.push(num(mm.max), num(mm.min), num((mm.min + mm.max) / 2));
        } else if (mm.mode === 'two-curves') {
          traps.push(num(evalMinMaxCurve({ ...mm, mode: 'curve', keys: mm.max }, t, () => r)),
            num(evalMinMaxCurve({ ...mm, mode: 'curve', keys: mm.min }, t, () => r)));
        } else {
          traps.push(num((mm.v ?? 1) * 1.5), 0);
        }
        const sh = shuffleChoices(expected, traps.filter((x) => x !== expected).slice(0, 3),
          `${where}.${mech}.${t}`);
        add({
          ...base, mechanism: mech, phase: 'sample', inputs: { t, r },
          expected, choices: sh.choices, answer: sh.answer,
          trap: mm.mode === 'curve' ? '線性內插（漏 Hermite slope）'
            : mm.mode === 'two-constants' ? '只取 max 或只取 min' : '忽略曲線乘數',
          evidence: EVIDENCE.curve, difficulty: '中',
          verdict: (mm.mode === 'curve' && mm.keys?.some((k) => !Number.isFinite(k.inSlope))) ? 'UNPROVEN' : 'PROVEN',
          run: (e) => num(e.mmcAt(mm, t, () => r)),
        });
      }

      // ── 2) Size over Lifetime ──────────────────────────────────────────
      if (def.sizeOverLifetime || def.sizeOverLifetimeY) {
        const t = 0.42, u = 0.63;
        const ex = sizeOverLifetime(def, t, u);
        const sh = shuffleChoices(num(ex[0]), [num(ex[1] * 0.5), num(ex[0] * 0.5), 1],
          `${where}.sizeOL`);
        add({
          ...base, mechanism: 'lifetime.size', phase: 'sample', inputs: { t, u },
          expected: num(ex[0]), choices: sh.choices, answer: sh.answer,
          trap: '把 y 曲線或未縮放尺寸當成 x', evidence: EVIDENCE.size, difficulty: '易',
          verdict: 'PROVEN',
          run: (e) => num(e.sizeOverLifetimeAt(def, t, { gradU: u })[0]),
        });
        if (def.sizeOverLifetimeY) {
          const sh2 = shuffleChoices(num(ex[1]), [num(ex[0]), 1, num(ex[1] * 1.5)], `${where}.sizeOLY`);
          add({
            ...base, mechanism: 'lifetime.sizeY', phase: 'sample', inputs: { t, u },
            expected: num(ex[1]), choices: sh2.choices, answer: sh2.answer,
            trap: 'y 軸回退成 x 曲線', evidence: EVIDENCE.size, difficulty: '易',
            verdict: 'PROVEN',
            run: (e) => num(e.sizeOverLifetimeAt(def, t, { gradU: u })[1]),
          });
        }
      }

      // ── 3) Rotation over Lifetime ──────────────────────────────────────
      for (const [field, mech] of [['rotationOL', 'lifetime.rotation'],
        ['rotationOLx', 'lifetime.rotationX'], ['rotationOLy', 'lifetime.rotationY']]) {
        const mm = def[field];
        if (!isCurve(mm)) continue;
        const t = 0.58, u = 0.44, life = 1.2;
        const age = t * life;
        const expected = num(rotationOverLifetime(mm, t, age, u));
        const vNow = evalMinMaxCurve(mm, t, () => u);
        const traps = [num(vNow * age), num(vNow * life), 0];
        const sh = shuffleChoices(expected, traps.filter((x) => x !== expected), `${where}.${mech}`);
        add({
          ...base, mechanism: mech, phase: 'sample', inputs: { t, u, life },
          expected, choices: sh.choices, answer: sh.answer,
          trap: 'v(t)×age（漏積分）', evidence: EVIDENCE.rot, difficulty: '中',
          // 引擎 rotOLAt 的 curve 態用 8 段 Simpson；參考實作用 64 段。差異 ~1e-5
          // 是數值積分近似，不是語意分歧（mutation v×age 仍是 O(1) 差異）。
          verdict: 'PROVEN',
          tol: (mm.mode === 'curve' || mm.mode === 'two-curves') ? 1e-4 : 1e-6,
          run: (e) => num(e.rotOLAt(mm, t, age, u)),
        });
      }

      // ── 4) Color over Lifetime ─────────────────────────────────────────
      if (def.colorOverLifetime) {
        const t = 0.37, u = 0.71;
        const ex = colorOverLifetime(def, t, u, () => 0.5);
        const sh = shuffleChoices(num(ex.a), [num(1 - ex.a), 1, num(ex.a * 0.5)], `${where}.colorA`);
        add({
          ...base, mechanism: 'lifetime.colorAlpha', phase: 'sample', inputs: { t, u },
          expected: num(ex.a), choices: sh.choices, answer: sh.answer,
          trap: 'two-gradients 只取 max 側（M1）', evidence: EVIDENCE.color, difficulty: '中',
          verdict: 'PROVEN',
          run: (e) => num(e.colAlphaAt(def.colorOverLifetime, t, u)),
        });
        if (ex.rgb) {
          const sh2 = shuffleChoices(num(ex.rgb[0]), [num(1 - ex.rgb[0]), 1, num(ex.rgb[0] * 0.5)],
            `${where}.colorR`);
          add({
            ...base, mechanism: 'lifetime.colorRgb', phase: 'sample', inputs: { t, u, channel: 0 },
            expected: num(ex.rgb[0]), choices: sh2.choices, answer: sh2.answer,
            trap: '首鍵外插（N1）或忽略 two-gradients lerp', evidence: EVIDENCE.color,
            difficulty: '中', verdict: 'PROVEN',
            run: (e) => num(e.colRgbAt(def.colorOverLifetime, t, u, [1, 1, 1])[0]),
          });
        }
      }

      // ── 5) ClampVelocity ───────────────────────────────────────────────
      if (def.clampVelocity) {
        const cv = def.clampVelocity;
        const lim = cv.limit?.v ?? 1;
        const mag = (cv.magnitude && cv.magnitude.mode !== '__fallback__')
          ? (cv.magnitude.v ?? cv.magnitude.max ?? lim) : null;
        const spec = {
          limit: lim, limitY: cv.limitY?.v ?? lim, limitZ: cv.limitZ?.v ?? lim,
          separateAxis: !!cv.separateAxis, dampen: cv.dampen || 0, magnitude: mag,
        };
        const v = [3.2, -4.1, 0.7], dt = 1 / 60;
        const ex = clampVelocity(v, spec, dt);
        const sh = shuffleChoices(num(ex[0]), [num(v[0]), num(v[0] * 0.5), num(lim)], `${where}.clampX`);
        add({
          ...base, mechanism: 'motion.clamp', phase: 'motion', inputs: { v, dt, spec },
          expected: num(ex[0]), choices: sh.choices, answer: sh.answer,
          trap: '用 x 曲線上限取代 magnitude（10×）／dampen<=0 硬夾',
          evidence: EVIDENCE.clamp, difficulty: '難', verdict: 'PROVEN',
          run: (e) => num(e.clampVelocityGO(v[0], v[1], v[2], spec, dt)[0]),
        });
        if (mag != null) {
          const speed = Math.hypot(v[0], v[1], v[2]);
          const ex2 = clampVelocity(v, spec, dt);
          const speed2 = Math.hypot(ex2[0], ex2[1], ex2[2]);
          const sh2 = shuffleChoices(num(speed2), [num(lim), num(speed), num(mag)], `${where}.clampMag`);
          add({
            ...base, mechanism: 'motion.clampMagnitude', phase: 'motion', inputs: { v, dt, L: mag },
            expected: num(speed2), choices: sh2.choices, answer: sh2.answer,
            trap: '把 limit（x 曲線）當球形上限', evidence: EVIDENCE.clamp,
            difficulty: '難', verdict: 'PROVEN',
            run: (e) => {
              const r = e.clampVelocityGO(v[0], v[1], v[2], spec, dt);
              return num(Math.hypot(r[0], r[1], r[2]));
            },
          });
        }
      }

      // ── 6) Drag ────────────────────────────────────────────────────────
      if (def.clampVelocity?.drag) {
        const dg = def.clampVelocity.drag.v ?? 0;
        if (dg > 0) {
          const size = def.startSize?.v ?? def.startSize?.min ?? 1;
          const v = [2.5, 1.5, 0], dt = 1 / 60;
          const ms = !!def.clampVelocity.multDragBySize;
          const mv = !!def.clampVelocity.multDragByVel;
          const ex = dragVelocity(v, dg, dt, ms, size, mv);
          const sh = shuffleChoices(num(ex[0]), [num(v[0]), num(v[0] * Math.exp(-dg * dt)), num(v[0] * 0.5)],
            `${where}.drag`);
          add({
            ...base, mechanism: 'motion.drag', phase: 'motion', inputs: { v, dg, dt, size, ms, mv },
            expected: num(ex[0]), choices: sh.choices, answer: sh.answer,
            trap: 'exp(-k·dt) 舊式／漏 π(size/2)² 或 |v|²',
            evidence: EVIDENCE.drag, difficulty: '難', verdict: 'PROVEN',
            run: (e) => num(e.dragVelocityGO(v[0], v[1], v[2], dg, dt, ms, size, mv)[0]),
          });
          // 多步寫回：drag 必須累積（T1 §3 PROVEN_WRITEBACK）。30 步後 q/v 逐值對照。
          {
            const sysD = createSystem(def, { seed: 909 });
            const p0 = spawnParticle(sysD);
            const cloneP = () => JSON.parse(JSON.stringify({
              ...p0, q: p0.q, v: p0.v, f: p0.f, orb: p0.orb, orbC: p0.orbC,
              clampSpec: p0.clampSpec, gravCurve: p0.gravCurve, gravRot: p0.gravRot,
            }));
            const steps = 30, sdt = 1 / 60;
            const pI = cloneP();
            for (let i = 0; i < steps; i++) {
              pI.age += sdt;
              const r = stepMotion(pI, sdt, {
                kV: sysD.axes.kV, tNorm: pI.age / pI.life, worldToLocal, persist: 'drag',
              });
              pI.q = r.q; pI.v = r.v;
            }
            const expected = { q: pI.q.map(num), v: pI.v.map(num) };
            add({
              ...base, mechanism: 'motion.dragWriteback', phase: 'motion',
              inputs: { steps, dt: sdt, seed: 909 },
              expected, choices: [], answer: 0,
              trap: 'drag 只作用當幀、不寫回速度流（T1 §3 PROVEN_WRITEBACK）',
              evidence: 'T1 ledger §3（native 0x97822c/0x978244/0x978260）',
              difficulty: '難', verdict: 'PROVEN',
              run: (e) => {
                const p = cloneP();
                for (let i = 0; i < steps; i++) {
                  p.age += sdt;
                  e.motionBlock(p, sdt, sysD.axes, { alignDir: false },
                    e.goProj, e.clampVelocityGO, e.dragVelocityGO,
                    [0, 0, 0], [0, 0, 0], 1, e.mmcAt, e.worldToLocal);
                }
                return { q: p.q.map(num), v: p.v.map(num) };
              },
            });
          }
        }
      }

      // ── 7) UV frame ────────────────────────────────────────────────────
      if (def.uvTiles && def.uvTiles[0] * def.uvTiles[1] > 1) {
        // 2026-11-23：sf 舊版硬編 0，等於從不測 startFrame 進 frame 索引 → wrap/clamp
        // 這個 bug 只有 80 題抓到。改成取系統真正的 startFrame（two-constants 用 max），
        // 讓 1,567 顆「平 1.0 曲線＋隨機 startFrame」的系統真的被測到。
        const sfDef = def.uvStartFrame || {};
        const sf = sfDef.mode === 'two-constants' ? num(sfDef.max ?? 0)
          : (sfDef.mode === 'scalar' || sfDef.mode === 'constant') ? num(sfDef.v ?? 0) : 0;
        const t = 0.47, uvR = 0.62;
        const ex = uvFrameIndex(def, t, { uvR, uvStartFrame: sf, uvRow: 0.5 });
        const n = def.uvTiles[0] * def.uvTiles[1];
        const sh = shuffleChoices(ex, [(ex + 1) % n, 0, n - 1], `${where}.uv`);
        add({
          ...base, mechanism: 'lifetime.uvFrame', phase: 'sample', inputs: { t, uvR, sf },
          expected: ex, choices: sh.choices, answer: sh.answer,
          trap: '常數態仍線性輪播／SingleRow 跑全表', evidence: EVIDENCE.uv,
          difficulty: '中', verdict: 'PROVEN',
          run: (e) => e.uvFrameIndex(def, t, { uvR, uvStartFrame: sf, uvRow: 0.5 }),
        });
      }

      // ── 8) Emission rate ───────────────────────────────────────────────
      {
        const st = createEmissionState(def);
        const sys = { rateConst: null };
        const t = 0.33, r = 0.57;
        const ex = emissionRate(def, st, t, () => r);
        const sh = shuffleChoices(num(ex), [num(def.emissionRate || 0), 0, num(ex * 2)], `${where}.rate`);
        add({
          ...base, mechanism: 'emission.rate', phase: 'event', inputs: { phase: t, r },
          expected: num(ex), choices: sh.choices, answer: sh.answer,
          trap: 'two-constants 每幀重抽／emissionEnabled=false 仍發射',
          evidence: EVIDENCE.emission, difficulty: '中', verdict: 'PROVEN',
          run: (e) => num(e.emissionRateOf(def, () => r, t, sys)),
        });
      }

      // ── 9) Burst 首發時刻（state machine）─────────────────────────────
      if (def.bursts && def.bursts.length) {
        const times = burstTimes(def, (def.startDelay || 0) + (def.duration ?? 5) * 2 + 1);
        if (times.length) {
          const expected = num(times[0].time);
          const b0 = def.bursts[times[0].burstIndex];
          // 邊界：burst.t >= duration（全庫 80 顆）。2026-11-23 T1 ledger §4 以
          // native 0x969d7c..0x969e08（wrapped end +1e-4）證明 Unity 會在邊界發射；
          // 引擎已改成跨 loop 補發，故這裡標 PROVEN。
          const edgeBurst = (b0.t || 0) >= (def.duration ?? 5) - 1e-9;
          const sh = shuffleChoices(expected, [num(b0.t || 0), num(expected + (def.duration ?? 5)),
            num((def.startDelay || 0) + (b0.t || 0) + 1)], `${where}.burst`);
          add({
            ...base, mechanism: 'emission.burstFirst', phase: 'event',
            inputs: { startDelay: def.startDelay || 0, duration: def.duration ?? 5, burstT: b0.t || 0 },
            expected, choices: sh.choices, answer: sh.answer,
            trap: 'burst 不扣 startDelay（F3 的 bug）／邊界 t==dur 不補發',
            evidence: EVIDENCE.burst + (edgeBurst ? '＋T1 ledger §4（native 0x969d7c）' : ''),
            difficulty: '難', verdict: 'PROVEN', tol: 0.002,
            run: (e) => num(burstFirstFire(e, def, b0)),
          });
        }
      }

      // ── 9b) 運動管線（order-sensitive）─────────────────────────────
      const hasMotion = def.gravity || def.gravityCurve || def.forceOL
        || (def.velocityOL && (def.velocityOL.orbital || def.velocityOL.radial
          || (def.velocityOL.speedModifier && (def.velocityOL.speedModifier.v ?? 1) !== 1)))
        || def.clampVelocity;
      if (hasMotion) {
        const seed = 4242;
        const sysM = createSystem(def, { seed });
        const p0 = spawnParticle(sysM);
        const dt = 1 / 60, tn = 0.3;
        const cloneP = () => JSON.parse(JSON.stringify({
          ...p0, q: p0.q, v: p0.v, f: p0.f, orb: p0.orb, orbC: p0.orbC,
          clampSpec: p0.clampSpec, gravCurve: p0.gravCurve, gravRot: p0.gravRot,
        }));
        const pI = cloneP();
        pI.age = tn * p0.life;
        const rI = stepMotion(pI, dt, { kV: sysM.axes.kV, tNorm: tn, worldToLocal });
        const expected = { q: rI.q.map(num), speed: num(rI.speed) };
        add({
          ...base, mechanism: 'motion.pipeline', phase: 'motion',
          inputs: { dt, tn, seed, q0: p0.q.map(num), v0: p0.v.map(num) },
          expected, choices: [], answer: 0,
          trap: 'speedModifier 在 clamp 之後／積分再乘一次 spd／重力乘 velMul',
          evidence: 'app.js tick 運動區塊＋n4_native_ledger §2-B/§2-E＋drag_formula.json',
          difficulty: '難', verdict: 'PROVEN',
          run: (e) => {
            const p = cloneP();
            p.age = tn * p0.life;
            const r = e.motionBlock(p, dt, sysM.axes, { alignDir: false },
              e.goProj, e.clampVelocityGO, e.dragVelocityGO, [0, 0, 0], [0, 0, 0], 1,
              e.mmcAt, e.worldToLocal);
            return { q: r.q.map(num), speed: num(r.speedNow) };
          },
        });
      }

      // ── 9c) Burst cycle（真引擎 burst 區塊；cycles>=2 的第 2 次）──────
      if (def.bursts && def.bursts.length) {
        const bi = def.bursts.findIndex((b) => (b.cycles | 0) >= 2);
        if (bi >= 0) {
          const b = def.bursts[bi];
          const all = burstTimes(def, (def.startDelay || 0) + (def.duration ?? 5) * 2 + 1)
            .filter((x) => x.burstIndex === bi);
          if (all.length >= 2) {
            const expected = num(all[1].time);
            add({
              ...base, mechanism: 'emission.burstCycle', phase: 'event',
              inputs: { startDelay: def.startDelay || 0, duration: def.duration ?? 5,
                burstT: b.t || 0, repeat: b.repeat, cycles: b.cycles },
              expected, choices: [], answer: 0,
              trap: '每 loop 只發一次（舊版漏 cycles-1 次）',
              evidence: EVIDENCE.burst, difficulty: '難', verdict: 'PROVEN', tol: 0.002,
              run: (e) => {
                const times = engineBurstTimes(e, def, 2);
                return num(times[1] ?? -1);
              },
            });
          }
        }
      }

      // ── 12) ColorBySpeed / SizeBySpeed ──────────────────────────────
      if (def.colorBySpeed) {
        const speed = 0.5;
        const ex = colorBySpeed(def, speed);
        add({
          ...base, mechanism: 'lifetime.colorBySpeed', phase: 'sample', inputs: { speed },
          expected: num(ex.rgbMul ? ex.rgbMul[0] : 1), choices: [], answer: 0,
          trap: '替換顏色而非逐通道相乘（M18 前）',
          evidence: 'app.js colorBySpeed 區塊＋M18',
          difficulty: '難', verdict: 'PROVEN',
          run: (e) => {
            const r = e.colorBySpeedBlock(def, { speedNow: speed }, [1, 1, 1], 1,
              e.gradRgbAt, e.gradAlphaAt);
            return num(r.rgb ? r.rgb[0] : 1);
          },
        });
      }
      if (def.sizeBySpeed) {
        const speed = 0.5;
        const ex = sizeBySpeed(def, speed);
        add({
          ...base, mechanism: 'lifetime.sizeBySpeed', phase: 'sample', inputs: { speed },
          expected: num(ex[0]), choices: [], answer: 0,
          trap: '速度未夾進 range 或忽略 separateAxes',
          evidence: 'app.js sizeBySpeed 區塊（ch0328 唯一實例）',
          difficulty: '難', verdict: 'PROVEN',
          run: (e) => num(e.sizeBySpeedBlock(def, { speedNow: speed }, e.mmcAt).x),
        });
      }

      // ── 11) Shape 取樣（型別＋offset/rotation＋randomPos）──────────────
      {
        const seed = 2468;
        const gI = sampleShape(def, unityRng(seed), { randomPosMode: 'native' });
        const axS = sysAxes(def, { viewportPx: 800 });
        const [oxI] = goProj(axS, gI[0], gI[1], gI[2], axS.sScale);
        // randomPositionAmount 已由 R2 native 取證（單位球面×rpa×m_Scale）→ 不再 UNPROVEN。
        const unproven = false;
        add({
          ...base, mechanism: 'shape.position', phase: 'spawn',
          inputs: { seed, shapeType: def.shape?.type ?? 5,
            scale: def.shape?.scale, radius: def.shape?.radius, arc: def.shape?.arc },
          expected: num(gI[0]), choices: [], answer: 0,
          trap: 'BoxShell 當體積／Cone 套 length／arc 從 -X 置中',
          evidence: 'game_semantics.md §2＋app.js shape 區塊',
          difficulty: '難', verdict: unproven ? 'UNPROVEN' : 'PROVEN',
          run: (e) => num(e.shapeBlock(def, { rng: unityRng(seed) }, axS, e.goProj).g[0]),
        });
        add({
          ...base, mechanism: 'shape.projected', phase: 'spawn',
          inputs: { seed, shapeType: def.shape?.type ?? 5 },
          expected: num(oxI), choices: [], answer: 0,
          trap: 'shape 投影漏 vAxes 或 y 翻轉',
          evidence: 'FORMULAS.md §1（scalingMode）＋app.js goProj',
          difficulty: '中', verdict: unproven ? 'UNPROVEN' : 'PROVEN',
          run: (e) => num(e.shapeBlock(def, { rng: unityRng(seed) }, axS, e.goProj).ox),
        });
      }

      // ── 10) 投影（scalingMode）───────────────────────────────────────
      {
        const ax = sysAxes(def, { viewportPx: 800 });
        const sh = shuffleChoices(num(ax.sizeMul), [num(def.fullNet ?? 1), num(def.selfScale ?? 1), 1],
          `${where}.sizeMul`);
        add({
          ...base, mechanism: 'projection.sizeMul', phase: 'spawn',
          inputs: { scalingMode: def.scalingMode ?? 0, fullNet: def.fullNet ?? 1, selfScale: def.selfScale ?? 1 },
          expected: num(ax.sizeMul), choices: sh.choices, answer: sh.answer,
          trap: '三模式用同一個乘數（airi 花瓣 217× 事故）', evidence: EVIDENCE.projection,
          difficulty: '難', verdict: 'PROVEN',
          run: (e) => {
            const s = e.sysAxes({ def, kz: 1 });
            return num(s.sizeMul);
          },
        });
      }
    }
  }
  // ── 單元題（合成輸入；補資料面沒有的邊界，例如 dampen=0／separateAxis）──
  const unit = (id, mech, inputs, expected, trap, evidence, verdict, run) => add({
    lobby: '__unit__', systemName: id, pathId: 'unit', mechanism: mech, phase: 'unit',
    inputs, expected, choices: [], answer: 0, trap, evidence, difficulty: '難', verdict, run,
  });
  {
    const v = [3, 4, 0];
    const spec = { limit: 1, limitY: 1, limitZ: 1, separateAxis: false, dampen: 0, magnitude: 1 };
    unit('clamp.dampen0', 'motion.clampDampen0', { v, spec },
      v.map(num), 'dampen<=0 硬夾（native 是整段跳過）', EVIDENCE.clamp, 'PROVEN',
      (e) => e.clampVelocityGO(v[0], v[1], v[2], spec, 1 / 60).map(num));
  }
  {
    const v = [3, 0.2, 0];
    const spec = { limit: 1, limitY: 5, limitZ: 1, separateAxis: true, dampen: 1, magnitude: null };
    unit('clamp.separateAxis', 'motion.clampSeparateAxis', { v, spec },
      [1, 0.2, 0], '逐軸上限被忽略（永遠球形）', EVIDENCE.clamp, 'PROVEN',
      (e) => e.clampVelocityGO(v[0], v[1], v[2], spec, 1 / 60).map(num));
  }
  {
    const v = [2, 0, 0], drag = 1, dt = 1 / 60;
    const expected = 2 - drag * dt;
    unit('drag.linear', 'motion.dragLinear', { v, drag, dt },
      num(expected), 'exp(-k·dt) 舊式（native 已 REJECTED）', EVIDENCE.drag, 'PROVEN',
      (e) => num(e.dragVelocityGO(v[0], v[1], v[2], drag, dt, false, 1, false)[0]));
  }
  {
    const defU = { emissionRateCurve: { mode: 'scalar', v: 7 }, emissionRate: 3 };
    unit('emission.scalar-curve-v', 'emission.scalarCurveV', {}, 7,
      'scalar 態誤用 emissionRate（WO35 停用發射器事故）', EVIDENCE.emission, 'PROVEN',
      (e) => num(e.emissionRateOf(defU, () => 0.5, 0, {})));
  }
  {
    const defU = { emissionRateCurve: { mode: 'two-constants', min: 2, max: 5 }, emissionRate: 5 };
    const expected = 2 + 3 * 0.1;
    unit('emission.two-constants-persist', 'emission.twoConstantsPersist', { min: 2, max: 5, r: 0.1 },
      num(expected), 'two-constants 每幀重抽（M2 前的 bug）', EVIDENCE.emission, 'PROVEN',
      (e) => {
        const sys = { rateConst: null };
        let c = 0;
        const r = () => (c++ === 0 ? 0.1 : 0.9);
        e.emissionRateOf(defU, r, 0.2, sys);
        return num(e.emissionRateOf(defU, r, 0.3, sys));
      });
  }
  {
    const defUV = {
      uvTiles: [8, 8], uvAnim: { type: 1, cycles: 1 },
      uvFrame: { mode: 'scalar', v: 0.5 }, uvStartFrame: { mode: 'scalar', v: 0 },
      uvRowIndex: 0, uvRowMode: 0,
    };
    const expected = Math.floor(0.5 * 8);
    unit('uv.single-row', 'lifetime.uvSingleRow', { tiles: [8, 8], v: 0.5 },
      expected, 'SingleRow 跑全表（M11a 前的 bug）', EVIDENCE.uv, 'PROVEN',
      (e) => e.uvFrameIndex(defUV, 0.3, { uvR: 0, uvStartFrame: 0, uvRow: 0 }));
  }
  {
    const defUV = {
      uvTiles: [8, 8], uvAnim: { type: 0, cycles: 1 },
      uvFrame: { mode: 'scalar', v: 0.25 }, uvStartFrame: { mode: 'scalar', v: 0.25 },
      uvRowIndex: 0, uvRowMode: 0,
    };
    const expected = Math.floor((0.25 + 0.25) * 64);
    unit('uv.start-frame', 'lifetime.uvStartFrameUnit', { v: 0.25, sf: 0.25 },
      expected, 'startFrame 偏移被忽略（M11b 前的 bug）', EVIDENCE.uv, 'PROVEN',
      (e) => e.uvFrameIndex(defUV, 0.3, { uvR: 0, uvStartFrame: 0.25, uvRow: 0 }));
  }
  {
    const defP = {
      scalingMode: 0, vAxes: [[2, 0], [0, 3], [0, 0]], axLen: [2, 3, 0],
      fullNet: 1, selfScale: 1, pxu: 1, renderMode: 0, renderer: {},
    };
    const axP = sysAxes(defP, { viewportPx: 800 });
    const expected = goProj(axP, 1, 2, 3, 1).map(num);
    unit('projection.goProj', 'projection.goProj', { v: [1, 2, 3] },
      expected, 'Hierarchy 模式把 vAxes 正規化（尺寸規則失效）', EVIDENCE.projection, 'PROVEN',
      (e) => {
        const a = e.sysAxes({ def: defP, kz: 1 });
        return e.goProj(a, 1, 2, 3, 1).map(num);
      });
  }

  {
    const gradU = {
      rgb: [{ t: 0, rgb: [1, 1, 1] }, { t: 1, rgb: [0, 0, 0] }],
      alpha: [{ t: 0, a: 1 }, { t: 1, a: 0.5 }],
    };
    unit('gradient.clamp-end', 'gradient.clampEnd', { t: 1.2 }, 0.5,
      '末鍵不鉗位（回 0）', EVIDENCE.gradient, 'PROVEN',
      (e) => num(e.gradAlphaAt(gradU, 1.2)));
  }

  {
    const defCB = {
      colorBySpeed: {
        range: [0, 1],
        gradient: {
          max: {
            rgb: [{ t: 0, rgb: [0.5, 0.2, 0.1] }, { t: 1, rgb: [0.5, 0.2, 0.1] }],
            alpha: [{ t: 0, a: 0.8 }, { t: 1, a: 0.8 }],
          },
        },
      },
    };
    // 輸入 rgb=[2,2,2]：相乘 → 1.0；替換 → 0.5（M18 前的 bug）。
    unit('colorBySpeed.multiply', 'lifetime.colorBySpeedUnit', { speed: 0.5, rgb: [2, 2, 2] },
      1, '速度色替換而非逐通道相乘（M18 前）', 'app.js colorBySpeed＋M18', 'PROVEN',
      (e) => {
        const r = e.colorBySpeedBlock(defCB, { speedNow: 0.5 }, [2, 2, 2], 1,
          e.gradRgbAt, e.gradAlphaAt);
        return num(r.rgb[0]);
      });
  }
  {
    const defSB = {
      sizeBySpeed: {
        range: [0, 1], separateAxes: true,
        curve: { mode: 'scalar', v: 0.5 },
        y: { mode: 'scalar', v: 2 },
      },
    };
    unit('sizeBySpeed.separate', 'lifetime.sizeBySpeedUnit', { speed: 0.5 },
      2, 'separateAxes 被忽略（x/y 同曲線）', 'app.js sizeBySpeed', 'PROVEN',
      (e) => num(e.sizeBySpeedBlock(defSB, { speedNow: 0.5 }, e.mmcAt).y));
  }

  return qs;
}

// burst 首發：抽 app.js tick 的真實相位碼（F3 修正後），逐毫秒掃到第一次發射。
export function burstFirstFire(engine, def, bs) {
  const dur = def.duration ?? 5;
  const sd = def.startDelay || 0;
  const dt = 0.001;
  const steps = Math.ceil((sd + dur * 2 + 1) / dt);
  for (let i = 0; i <= steps; i++) {
    const t = i * dt;
    const delayed = t < sd;
    const oneShotDone = delayed || (def.looping === false && t > dur + sd);
    if (oneShotDone) continue;
    const { ttEff } = engine.burstPhase(def, { clock: t }, dur, bs);
    if (ttEff >= (bs.t || 0)) return t;
  }
  return -1;
}

/**
 * 用**真引擎 burst 區塊**（extractBurstBlock）逐毫秒推進，回傳前 want 次發射時刻。
 * 這會走引擎自己的 cycles/firedCount/loopIdx 邏輯，所以「每 loop 只發一次」的
 * mutation 會直接改變回傳值。
 */
export function engineBurstTimes(engine, def, want) {
  const dur = def.duration ?? 5;
  const sd = def.startDelay || 0;
  const dt = 0.001;
  const steps = Math.ceil((sd + dur * 2 + 1) / dt);
  const times = [];
  const sys = {
    clock: 0, noEmit: false, parts: [],
    rng: () => 0.01,
    burstState: (def.bursts || []).map((b) => ({
      ...b, t: b.t || 0, cycles: b.cycles | 0,
      repeat: Math.max(b.repeat || 0.01, 0.01),
      probability: b.probability ?? 1,
      next: b.t || 0, firedLoop: -1, firedCount: 0,
    })),
  };
  const spawn = () => {
    // 一次 burst 事件可能 spawn 多顆（count>1）：同一 clock 只記一次事件。
    if (times[times.length - 1] !== sys.clock) times.push(sys.clock);
    // 真引擎的 spawnParticle 會 push 進 sys.parts；stub 也必須 push，否則
    // 「貼圖未就緒」守衛會讓 firedCount 不前進（會變成每幀重發）。
    sys.parts.push(1);
  };
  for (let i = 0; i <= steps; i++) {
    sys.clock = i * dt;
    sys.parts.length = 0;   // 每步清空（模擬舊粒子已死，cap 不阻塞）
    const delayed = sys.clock < sd;
    const oneShotDone = delayed || (def.looping === false && sys.clock > dur + sd);
    if (oneShotDone) continue;
    engine.burstBlock(def, sys, oneShotDone, spawn, evalMinMaxCurve);
    if (times.length >= want) break;
  }
  return times;
}
