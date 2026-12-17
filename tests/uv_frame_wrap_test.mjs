// uv_frame_wrap_test.mjs — UV 貼圖集幀索引「wrap 不是 clamp」的回歸探針
//
// 2026-11-23：Unity 手冊（Texture Sheet Animation）
//   - Cycles＝「序列在粒子生命期內重複的次數」→ 序列會重複＝會繞回（wrap）
//   - Start Frame＝「指定粒子動畫從哪一格開始（用來逐粒子隨機相位）」
// 資料面：1,567 顆／177 廳的 frameOverTime 是平的 1.0、uvTiles 全 2×2、startFrame
// 隨機 0..0.75。舊版 app.js 把 floor((v+sf)*n) 夾到 n-1，於是每一顆都停在最後一格
// （startFrame 的隨機完全失效、2×2 貼圖有 3/4 永遠不出現）。
//
// 本探針釘住三件事：
//   1. 引擎（抽 app.js 真函式）與參考實作（tools/unityref）逐值一致。
//   2. 已知值的期望（wrap）：sf=0→3、0.25→0、0.5→1、0.75→2（2×2、flat 1.0）。
//   3. 舊版 clamp 在多數 sf 上與 wrap 不同（證明這個修正有實際影響，不是 no-op）。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { extractEngine, readAppSrc } from '../tools/unityref/engine_extract.mjs';
import { uvFrameIndex as refUvFrameIndex } from '../tools/unityref/lifetime.mjs';

const root = path.resolve(import.meta.dirname, '..');
const src = readAppSrc(root);
const engine = extractEngine(src);

let checks = 0, pass = 0;
const ok = (cond, msg) => { checks++; if (cond) pass++; else { console.error('FAIL ' + msg); } };

// --- 固定案例 ---------------------------------------------------------------
const flat = { mode: 'curve', keys: [{ t: 0, v: 1, inSlope: 0, outSlope: 0 },
  { t: 1, v: 1, inSlope: 0, outSlope: 0 }], mul: 0.9999 };
const lin = { mode: 'curve', keys: [{ t: 0, v: 0, inSlope: 0, outSlope: 1 },
  { t: 1, v: 1, inSlope: 1, outSlope: 0 }], mul: 0.9999 };

const def22 = { uvTiles: [2, 2], uvAnim: { type: 0, cycles: 1 }, uvFrame: flat, uvStartFrame: { mode: 'scalar', v: 0 } };
const cases = [
  { sf: 0.0, want: 3 },   // 0.9999*4=3.9996 → 3（與 clamp 相同）
  { sf: 0.25, want: 0 },  // 1.2499*4=4.9996 → 4 % 4 = 0（clamp 會是 3）
  { sf: 0.5, want: 1 },
  { sf: 0.75, want: 2 },
  { sf: 0.1, want: 0 },
];
for (const c of cases) {
  const p = { uvStartFrame: c.sf, uvR: 0 };
  const got = engine.uvFrameIndex(def22, 0.3, p);
  ok(got === c.want, `flat 2x2 sf=${c.sf} → ${got}（期望 ${c.want}）`);
  const ref = refUvFrameIndex(def22, 0.3, p);
  ok(ref === got, `unityref flat sf=${c.sf}: ${ref} != engine ${got}`);
}

// 線性曲線：0→1，sf=0 → 0..3 依時間前進（wrap 與 clamp 同值，因為不會超過 n-1）
const defLin = { ...def22, uvFrame: lin };
for (const [t, want] of [[0, 0], [0.3, 1], [0.5, 1], [0.9, 3]]) {
  const p = { uvStartFrame: 0, uvR: 0 };
  const got = engine.uvFrameIndex(defLin, t, p);
  ok(got === want, `linear t=${t} → ${got}（期望 ${want}）`);
  ok(refUvFrameIndex(defLin, t, p) === got, `unityref linear t=${t} 不一致`);
}

// 8×8（n=64）：sf=0.5 → floor(1.4999*64)=95 → 95 % 64 = 31
const def88 = { uvTiles: [8, 8], uvAnim: { type: 0, cycles: 1 }, uvFrame: flat, uvStartFrame: { mode: 'scalar', v: 0.5 } };
{
  const p = { uvStartFrame: 0.5, uvR: 0 };
  const got = engine.uvFrameIndex(def88, 0.2, p);
  ok(got === 31, `8x8 sf=0.5 → ${got}（期望 31）`);
  ok(refUvFrameIndex(def88, 0.2, p) === got, 'unityref 8x8 不一致');
}

// SingleRow：n=nx=4，sf=0.5 → 5 % 4 = 1，row=floor(0.5*4)=2 → 1 + 2*4 = 9
const defSR = { uvTiles: [4, 4], uvAnim: { type: 1, cycles: 1 }, uvFrame: flat,
  uvStartFrame: { mode: 'scalar', v: 0.5 }, uvRowMode: 1, uvRowIndex: 0 };
{
  const p = { uvStartFrame: 0.5, uvR: 0, uvRow: 0.5 };
  const got = engine.uvFrameIndex(defSR, 0.2, p);
  ok(got === 9, `SingleRow 4x4 sf=0.5 row=0.5 → ${got}（期望 9）`);
  ok(refUvFrameIndex(defSR, 0.2, p) === got, 'unityref SingleRow 不一致');
}

// A/B 逃生閘：clampFrame=true 必須回到舊值（?uvwrap=0 用的同一條路徑）
for (const c of [{ sf: 0.0, want: 3 }, { sf: 0.25, want: 3 }, { sf: 0.5, want: 3 }, { sf: 0.75, want: 3 }]) {
  const p = { uvStartFrame: c.sf, uvR: 0 };
  const got = engine.uvFrameIndex(def22, 0.3, p, true);
  ok(got === c.want, `clampFrame sf=${c.sf} → ${got}（期望 ${c.want}）`);
  ok(refUvFrameIndex(def22, 0.3, p, true) === got, `unityref clampFrame sf=${c.sf} 不一致`);
}
ok(/uvwrap=0/.test(src), '必須有 ?uvwrap=0 A/B 逃生閘');
ok(/uvFrameIndex\(d, t, p, UVWRAP_OFF\)/.test(src), '每幀呼叫必須把 UVWRAP_OFF 接進去');

// --- 全庫 parity：所有帶 uvTiles 的系統，engine vs unityref ------------------
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
let sysN = 0, diffN = 0, changedN = 0;
for (const [lobby, hall] of Object.entries(DATA)) {
  if (lobby === '_meta') continue;
  for (const def of hall.systems || []) {
    if (!def.uvTiles) continue;
    sysN++;
    const sfMode = def.uvStartFrame?.mode;
    const sfMax = sfMode === 'two-constants' ? (def.uvStartFrame.max ?? 0)
      : sfMode === 'scalar' || sfMode === 'constant' ? (def.uvStartFrame.v ?? 0) : 0;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const p = { uvStartFrame: sfMax, uvR: 0.37, uvRow: 0.5 };
      const a = engine.uvFrameIndex(def, t, p);
      const b = refUvFrameIndex(def, t, p);
      if (a !== b) {
        diffN++;
        if (diffN <= 5) console.error(`parity diff ${lobby}/${def.name} t=${t}: ${a} vs ${b}`);
      }
      // 舊版 clamp 的結果
      const n0 = def.uvTiles[0] * def.uvTiles[1];
      const single = (def.uvAnim?.type === 1);
      const n = single ? Math.max(1, def.uvTiles[0] | 0) : n0;
      const cyc = def.uvAnim?.cycles ?? 1;
      let vOld;
      if (def.uvFrame) {
        const tt = cyc > 0 ? (t * cyc) % 1 : 0;
        const mm = def.uvFrame;
        let v = 0;
        if (mm.mode === 'scalar' || mm.mode === 'constant') v = mm.v ?? 0;
        else if (mm.mode === 'curve') {
          const ks = mm.keys || [];
          v = ks.length ? ks[0].v : 0;
          for (let k = 0; k + 1 < ks.length; k++) {
            if (tt >= ks[k].t && tt <= ks[k + 1].t) {
              const f = (tt - ks[k].t) / Math.max(1e-9, ks[k + 1].t - ks[k].t);
              v = ks[k].v + (ks[k + 1].v - ks[k].v) * f;
              break;
            }
          }
          v *= (mm.mul ?? 1);
        } else v = (mm.min ?? 0) + ((mm.max ?? 0) - (mm.min ?? 0)) * 0.37;
        vOld = Math.min(n - 1, Math.max(0, Math.floor((v + sfMax) * n)));
      } else {
        vOld = Math.max(0, Math.floor((t + sfMax) * cyc * n) % n);
      }
      if (vOld !== a) changedN++;
    }
  }
}
ok(diffN === 0, `全庫 parity：${sysN} 系統、diff=${diffN}`);
ok(changedN > 0, `wrap 相對舊 clamp 必須有實際差異（changed=${changedN}）`);

console.log(`uv_frame_wrap test: ${checks} assertions, ${pass} pass, systems=${sysN}, changedSamples=${changedN}`);
process.exit(pass === checks ? 0 : 1);
