// interp_trace_compare.mjs — 引擎逐粒子 trace vs Unity 參考模擬器（同出生參數重播）
//
// 輸入：tests/particle_trace_probe_main.js 產出的 trace JSON
// 用法：node tests/interp_trace_compare.mjs --trace=/path/trace.json [--lobby=ch0184_home]
// 輸出：report JSON（預設與 trace 同目錄 .compare.json）＋ console 摘要。
//
// 方法：
//   1. trace 的 spawns 帶完整出生參數（引擎實測）→ 參考模擬器不再抽 RNG，
//      直接以同一組參數建粒子（排除隨數差異）。
//   2. 每幀用「age 差」當 sdt 推進（引擎的 age += simulationSpeed·dt，故 age 差
//      就是引擎實際用的模擬步長），逐幀比對 q/v/尺寸/alpha/frame。
//   3. 任何超出容差的分歧都列出第一個發生點（系統、粒子 id、幀、欄位、兩值），
//      由裁決員判定是引擎錯還是參考實作錯。
import fs from 'node:fs';
import path from 'node:path';

import { createSystem, particleFromSpawn, particleView } from '../tools/unityref/system.mjs';
import { stepMotion } from '../tools/unityref/motion.mjs';
import { goProj, worldToLocal } from '../tools/unityref/projection.mjs';
import { uvFrameIndex } from '../tools/unityref/lifetime.mjs';

const argv = Object.fromEntries(process.argv.slice(2).map((a) => {
  const i = a.indexOf('=');
  return i > 0 ? [a.slice(2, i), a.slice(i + 1)] : [a.replace(/^--/, ''), true];
}));
const TRACE = argv.trace;
if (!TRACE) {
  console.error('用法：node tests/interp_trace_compare.mjs --trace=/path/trace.json [--lobby=ch0184_home]');
  process.exit(2);
}
const OUT = argv.out || TRACE.replace(/\.json$/, '') + '.compare.json';
const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const trace = JSON.parse(fs.readFileSync(TRACE, 'utf8'));
const lobby = argv.lobby || trace.meta?.lobby || 'ch0184_home';
// app 的 lobby_index 是混合大小寫（Hanako_home）；資料鍵是小寫（hanako_home）。
// 2026-12-17：Lobby*_multi（LobbyHoshino_multi…）→ 資料鍵是 <名>_multi_home
// （與 app.js initLobbyParticles 的 Lobby 前綴剝離 fallback 同規則）。
let lobbyKey = Object.keys(DATA).find((k) => k.toLowerCase() === String(lobby).toLowerCase()) || lobby;
if (!DATA[lobbyKey] && /^lobby/i.test(lobby)) {
  const b0 = String(lobby).slice(5).toLowerCase();
  for (const c of [b0, b0 + '_home']) if (DATA[c]) { lobbyKey = c; break; }
}
const defs = DATA[lobbyKey]?.systems;
if (!defs) {
  console.error(`找不到廳 ${lobby}（data key ${lobbyKey}）的粒子資料`);
  process.exit(2);
}

const byPath = new Map(defs.map((s) => [String(s.path_id), s]));
const byName = new Map();
for (const s of defs) {
  if (!byName.has(s.name)) byName.set(s.name, []);
  byName.get(s.name).push(s);
}
const spawnsByKey = new Map();
for (const sp of trace.spawns || []) {
  const key = `${sp.path_id}|${sp.name}`;
  if (!spawnsByKey.has(key)) spawnsByKey.set(key, []);
  spawnsByKey.get(key).push(sp);
}

const qTol = (q) => 2e-3 + 0.01 * Math.hypot(q[0], q[1], q[2]);
const vTol = (v) => 2e-3 + 0.02 * Math.hypot(v[0], v[1], v[2]);

const systemsReport = [];
let totalSamples = 0, totalBad = 0;
const firstDivergences = [];

// 取 trace 中每個系統的名稱（frames[0] 有所有系統）
const sysNames = [];
for (const fr of trace.frames || []) {
  for (const s of fr.systems) if (!sysNames.includes(s.name)) sysNames.push(s.name);
}

for (const name of sysNames) {
  const candidates = byName.get(name) || [];
  // 用 trace 內系統的 path_id 對到 def（同名多份時）
  let def = candidates[0];
  let tracePathId = null;
  for (const fr of trace.frames || []) {
    const s = fr.systems.find((x) => x.name === name);
    if (s) { tracePathId = String(s.path_id); break; }
  }
  if (tracePathId && byPath.has(tracePathId)) def = byPath.get(tracePathId);
  if (!def) {
    systemsReport.push({ name, status: 'NO_DEF' });
    continue;
  }
  const key = `${def.path_id}|${name}`;
  const spawnList = spawnsByKey.get(key) || spawnsByKey.get(`${tracePathId}|${name}`) || [];
  const spawnById = new Map(spawnList.map((s) => [s.id, s]));
  const sys = createSystem(def, {});
  // 2026-11-23 起引擎對 drag>0 寫回速度流（T1 §3 PROVEN_WRITEBACK）；參考模擬器
  // 用 persist='drag' 對齊。
  const dg = def.clampVelocity?.drag;
  const persist = dg && ((dg.v ?? 0) > 0 || (dg.max ?? 0) > 0) ? 'drag' : undefined;
  const parts = new Map();
  let samples = 0, bad = 0;
  let maxQ = 0, maxV = 0, maxW = 0, maxH = 0, maxA = 0, maxFrame = 0;
  let first = null;
  let liveBad = 0, firstLive = null;
  for (const fr of trace.frames || []) {
    const s = fr.systems.find((x) => x.name === name);
    if (!s) continue;
    // 引擎回報的尺寸下限/上限（視口分數×實際視口 px）——參考軸用它，
    // 避免「引擎夾到 floor、參考沒夾」的假分歧。capPx 隨視窗／charScale 變動
    // （CH0060_home 實測 254.66→283.58），所以每幀更新而不是只取第一幀。
    if (s.floorPx !== undefined) {
      sys.axes.floorPx = s.floorPx;
      sys.axes.capPx = s.capPx;
    }
    const refSdt = (s.sdt > 1e-9) ? s.sdt : null;
    for (const rec of s.parts) {
      const [id, age, qx, qy, qz, vx, vy, vz, w, h, alpha, frame] = rec;
      let p = parts.get(id);
      if (!p) {
        const sp = spawnById.get(id);
        if (!sp) { // 沒有出生記錄（trace 開始前就存在的粒子）→ 跳過
          continue;
        }
        p = particleFromSpawn(sys, sp);
        parts.set(id, p);
        // 推進到這個 frame 的 age：用 trace 的 sdt 換算 tick 數，
        // 讓 clamp/drag 的套用次數與引擎一致（不是用任意小步長）。
        // 2026-12-16：prewarm 粒子（首次出現 age 遠大於 1 tick）改以引擎 prewarm
        // 的固定步長 simulationSpeed/60 推進（與 app.js prewarmAdvance 一致）；
        // 舊版用 refSdt 且 n 上限 64（CH0252 Dust_F_1 simSpeed 0.15 → 需 437 步）。
        // 2026-12-17 R2：native prewarm 步長 = Time.fixedDeltaTime（非 simulationSpeed/60）→ 用 1/60。
        // 若 spawn record 帶 preAge（app.js markPrewarmAge）：先以 1/60 走 preAge，剩下的
        // （prewarm 之後到首次 trace 之間的 tick）用 refSdt 走——避免把 tick 的 sdt 也拆成 1/60。
        const stepPrewarm = 1 / 60;
        if (sp.preAge > 0 && age >= sp.preAge - 1e-9) {
          advanceN(sys, p, sp.preAge, stepPrewarm, persist, 4096);
          const rest = age - sp.preAge;
          if (rest > 1e-9) {
            const tail = stepListForAge(s.sdtLog, rest);
            if (tail) for (const sdt of tail) advance(sys, p, sdt, persist);
            else advanceN(sys, p, rest, refSdt, persist);
          }
        } else {
          // 2026-12-17：先試 sdtLog 尾段（粒子在取樣間隔內出生跨多 tick）——用引擎真正
          // 逐步 sdt，不要用 1/60 拆成 n=1 步。
          const tail = stepListForAge(s.sdtLog, age);
          if (tail) {
            for (const sdt of tail) advance(sys, p, sdt, persist);
          } else {
            const firstStep = (age > 1.5 * (refSdt || stepPrewarm)) ? stepPrewarm : refSdt;
            advanceN(sys, p, age, firstStep, persist, 4096);
          }
        }
      } else {
        const dt = age - p.age;
        if (!(dt > 0) || dt > 1.0) continue;   // 時鐘重置/跳幀：跳過這一幀
        // 2026-12-17：重複取樣（同一 tick 被取樣兩次 → sdtLog === null）時 age 是
        // toFixed(4) 的四捨五入值，可能比 p.age 大 ≤5e-5 → 舊版 advanceN 走一小步 dt
        // （假時間膨脹；在 sizeOverLifetime 陡坡末端放大成 3% w 差：Tsubaki Dust_01F
        // age 0.204、w 0.726 vs 0.702）。新 trace 的 sdtLog===null 且 dt<1e-4 → 同一 tick、不推進。
        if (s.sdtLog === null && dt < 1e-4) continue;
        advanceStepList(sys, p, dt, s.sdtLog, refSdt, persist);
      }
      // 比對
      const view = particleView(sys, p);
      const eq = [qx, qy, qz], ev = [vx, vy, vz];
      const dq = Math.max(Math.abs(p.q[0] - eq[0]), Math.abs(p.q[1] - eq[1]), Math.abs(p.q[2] - eq[2]));
      const dv = Math.max(Math.abs(p.v[0] - ev[0]), Math.abs(p.v[1] - ev[1]), Math.abs(p.v[2] - ev[2]));
      const dw = Math.abs(view.sizeX - w) / Math.max(1e-6, Math.abs(w));
      const dh = Math.abs(view.sizeY - h) / Math.max(1e-6, Math.abs(h));
      const dwAbs = Math.abs(view.sizeX - w);
      const dhAbs = Math.abs(view.sizeY - h);
      const da = Math.abs(view.alpha - alpha);
      const df = view.frame === frame ? 0 : 1;
      samples++;
      totalSamples++;
      maxQ = Math.max(maxQ, dq); maxV = Math.max(maxV, dv);
      maxW = Math.max(maxW, dw); maxH = Math.max(maxH, dh);
      maxA = Math.max(maxA, da); maxFrame = Math.max(maxFrame, df);
      // 尺寸相對誤差在「兩邊都 <1px」時沒有意義（曲線端點 0.008 vs 0.012 會放大成 33%）；
      // 加絕對下限 0.01px，避免把次像素差誤判成 bug。
      // age===0 的取樣點：粒子剛在 update 中被 spawn（例：sub-emitter 在父粒子死亡時
      // spawn，本 tick 的更新迴圈已走過）→ 引擎的 drawW/frame 還沒被第一次 update
      // 設定（drawW 退回 sp.width＝mesh bounds、frame 仍是 meshInitialUV 值）。這是
      // 取樣時序假象（CH0172 Particle、CH0113 Particle (4)/(7)），不判 w/h/frame。
      const birthFrame = age === 0;
      const badHere = dq > qTol(eq) || dv > vTol(ev)
        || (!birthFrame && ((dw > 0.03 && dwAbs > 0.01) || (dh > 0.03 && dhAbs > 0.01)))
        || da > 0.02 || (!birthFrame && df);
      if (badHere) {
        bad++; totalBad++;
        if (!first) {
          first = { frame: fr.t, id, age, field: dq > qTol(eq) ? 'q' : dv > vTol(ev) ? 'v'
            : (dw > 0.03 && dwAbs > 0.01) ? 'w' : (dh > 0.03 && dhAbs > 0.01) ? 'h'
              : da > 0.02 ? 'alpha' : 'frame',
            engine: { q: eq, v: ev, w, h, alpha, frame },
            interp: { q: p.q.slice(), v: p.v.slice(), w: view.sizeX, h: view.sizeY, alpha: view.alpha, frame: view.frame },
            detail: { dq, dv, dw, dh, da, df } };
        }
      }
    }
    // 存活數對照：只看「trace 期間出生」的粒子（有 spawn 記錄），排除 trace 前
    // 就存在的粒子。引擎與參考的死亡時刻若一致，兩邊應相等。
    // 2026-12-16 修：引擎已移除的粒子不在 s.parts，舊版就不推進 interp 的同一顆
    // （p.alive 永遠 true）→ liveBad 必然累積假分歧。先把「這一幀不在引擎 parts」
    // 的 interp 粒子按 sdt 推進一次（讓它自然死亡），再比存活數。
    const seenIds = new Set(s.parts.map((r) => r[0]));
    for (const [id, p] of parts) {
      if (!seenIds.has(id) && p.alive !== false && refSdt) advance(sys, p, refSdt, persist);
    }
    const engineTracked = s.parts.reduce((a, r) => a + (spawnById.has(r[0]) ? 1 : 0), 0);
    const interpAlive = [...parts.values()].reduce((a, p) => a + (p.alive !== false ? 1 : 0), 0);
    if (engineTracked !== interpAlive) {
      liveBad++;
      if (firstLive == null) firstLive = { frame: fr.t, engine: engineTracked, interp: interpAlive };
    }
  }
  const row = { name, path_id: String(def.path_id), spawns: spawnList.length, samples, bad,
    maxQ, maxV, maxW, maxH, maxA, maxFrame, liveBad, firstLive, first };
  systemsReport.push(row);
  if (first) firstDivergences.push({ name, ...first });
}

// 2026-12-16：跨多 tick 的取樣間隔要用引擎「真正逐步 sdt」（trace 的 sdtLog）。
// 舊版只有 lastSdt → n=round(total/lastSdt) 把 0.01+0.005 拆成 3×0.005，clamp 的
// dampen 非線性（f=1-(1-d)^(30·dt)）→ 假分歧（CH0259 dust_1 age 0.4）。
function advanceStepList(sys, p, total, log, refSdt, persist) {
  if (Array.isArray(log) && log.length && log.every((x) => x > 0)) {
    const sum = log.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - total) <= Math.max(1e-4, total * 0.02)) {
      for (const sdt of log) advance(sys, p, sdt, persist);
      return;
    }
  }
  advanceN(sys, p, total, refSdt, persist);
}

// 2026-12-17：首次看到的粒子若在取樣間隔內出生、跨了多個 tick，sdtLog 的「尾段」和
// 就是它實際經歷的步（粒子出生點在間隔中段 ⇒ 只用尾部 k 個）。回傳符合 age 的尾段或 null。
// 背景：CH0161_home dust_2 首見 age=0.01、sdtLog=[0.00504,0.00498]；舊版 firstStep=1/60
// 拆成 n=1 步 dt=0.01 → clamp dampen 非線性（1×0.01 ≠ 2×0.005）→ 假分歧 dq=0.072。
function stepListForAge(log, age) {
  if (!Array.isArray(log) || !log.length || !(age > 0)) return null;
  const tol = Math.max(1e-4, age * 0.02);
  let s = 0;
  for (let i = log.length - 1; i >= 0; i--) {
    s += log[i];
    if (s >= age - tol) {
      const tail = log.slice(i);
      const sum = tail.reduce((a, b) => a + b, 0);
      return Math.abs(sum - age) <= tol ? tail : null;
    }
  }
  return null;
}

function advanceN(sys, p, total, refSdt, persist, maxN = 64) {
  // refSdt＝引擎這一幀的模擬步長（新 trace 有記錄）。沒有記錄（舊 trace）時
  // 用「一個 sample＝一個 tick」的保守假設：age 差本身就是引擎套用過的量。
  const n = refSdt > 1e-9
    ? Math.max(1, Math.min(maxN, Math.round(total / refSdt)))
    : 1;
  const dt = total / n;
  for (let i = 0; i < n; i++) advance(sys, p, dt, persist);
}

function advance(sys, p, sdt, persist) {
  const d = sys.def;
  const ax = sys.axes;
  p.age += sdt;
  const t = p.age / p.life;
  if (t >= 1) { p.alive = false; return; }
  const res = stepMotion(p, sdt, { kV: ax.kV, tNorm: t, worldToLocal, persist });
  p.q = res.q; p.v = res.v; p.speedNow = res.speed;
  const [px, py] = goProj(ax, p.q[0], p.q[1], p.q[2], ax.sScale);
  p.x = px; p.y = py;
  p.frame = uvFrameIndex(d, t, p);
}

const liveBadTotal = systemsReport.reduce((a, r) => a + (r.liveBad || 0), 0);
const summary = {
  trace: TRACE,
  lobby,
  frames: (trace.frames || []).length,
  spawns: (trace.spawns || []).length,
  systems: systemsReport.length,
  samples: totalSamples,
  badSamples: totalBad,
  badRatio: totalSamples ? totalBad / totalSamples : 0,
  liveBadTotal,
  systemsWithDivergence: systemsReport.filter((r) => r.bad > 0).map((r) => r.name),
  systemsWithLiveDivergence: systemsReport.filter((r) => (r.liveBad || 0) > 0).map((r) => r.name),
};
fs.writeFileSync(OUT, JSON.stringify({ summary, systems: systemsReport, firstDivergences }, null, 1));
console.log(`[interp-trace] lobby=${lobby} frames=${summary.frames} spawns=${summary.spawns} systems=${summary.systems}`);
console.log(`samples=${totalSamples} bad=${totalBad} (${(summary.badRatio * 100).toFixed(2)}%) liveBad=${liveBadTotal}`);
for (const r of systemsReport) {
  if (r.status === 'NO_DEF') { console.log(`  ${r.name}: NO_DEF`); continue; }
  if (r.bad || r.maxQ > 1e-6 || r.maxV > 1e-6 || r.liveBad) {
    console.log(`  ${r.name}: samples=${r.samples} bad=${r.bad} liveBad=${r.liveBad} maxQ=${r.maxQ.toExponential(2)} maxV=${r.maxV.toExponential(2)} maxW=${r.maxW.toExponential(2)} maxH=${r.maxH.toExponential(2)} maxA=${r.maxA.toExponential(2)} frameDiff=${r.maxFrame}`);
  }
}
if (firstDivergences.length) {
  console.log('--- first divergence per system ---');
  for (const f of firstDivergences) console.log(`  ${f.name} id=${f.id} age=${f.age.toFixed(3)} field=${f.field} engine=${JSON.stringify(f.engine)} interp=${JSON.stringify(f.interp)}`);
}
console.log(`report=${OUT}`);
// liveBad 是診斷（環形缓冲/上限回收、出生/死亡跨幀會造成 ±1），不作為硬失敗；
// 硬失敗只看逐粒子狀態（totalBad）。
process.exit(totalBad ? 1 : 0);
