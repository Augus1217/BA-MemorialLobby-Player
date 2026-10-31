// custom data 曲線取樣測試（純函式）。
// 依據：工單 7 A4（三種模式）＋工單 8 N3（t＝age/startLifetime、每顆粒子各自 Evaluate）。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cdCurveAt, cdChannelAt, cdVecInto, distort1aVecs, doubleDistort1aVecs } from '../renderer/custom-data.js';

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

// ---- 曲線插值 ----
const lin = [{ time: 0, value: 0 }, { time: 0.5, value: 1 }, { time: 1, value: 0 }];
ok(Math.abs(cdCurveAt(lin, 0.25) - 0.5) < 1e-9, '線性段中點');
ok(Math.abs(cdCurveAt(lin, 0.75) - 0.5) < 1e-9, '第二段中點');
ok(cdCurveAt(lin, -1) === 0, 't<0 夾在首 key');
ok(cdCurveAt(lin, 2) === 0, 't>1 夾在末 key');
ok(cdCurveAt([], 0.5) === 0, '空曲線回 0');
ok(cdCurveAt(null, 0.5) === 0, 'null 回 0');
// 單點曲線（常數）
ok(cdCurveAt([{ time: 0.3, value: 7 }], 0.9) === 7, '單 key＝常數');

// ---- 三模式 ----
ok(cdChannelAt({ mode: 0, scalar: -1.84 }, 0.5) === -1.84, 'mode0 用 scalar');
ok(Math.abs(cdChannelAt({ mode: 1, scalar: 1, maxCurve: lin }, 0.25) - 0.5) < 1e-9, 'mode1 用 maxCurve');
ok(Math.abs(cdChannelAt({ mode: 1, scalar: 2, maxCurve: lin }, 0.25) - 1.0) < 1e-9, 'mode1 再乘 scalar（工單 9 T1）');
const two = { mode: 2, scalar: 1, minCurve: [{ time: 0, value: 0 }, { time: 1, value: 0 }],
              maxCurve: [{ time: 0, value: 10 }, { time: 1, value: 10 }] };
ok(cdChannelAt(two, 0.5, 0) === 0, 'mode2 rnd=0 → min');
ok(cdChannelAt(two, 0.5, 1) === 10, 'mode2 rnd=1 → max');
ok(cdChannelAt(two, 0.5, 0.25) === 2.5, 'mode2 rnd 線性插值');
ok(cdChannelAt(null, 0.5) === 0, '缺通道回 0');

// ---- vec4 寫入（重用同一個 Float32Array，不配置新陣列）----
const out = new Float32Array(4);
cdVecInto(out, { x: { mode: 0, scalar: 1 }, y: { mode: 0, scalar: 2 },
                 z: { mode: 0, scalar: 3 }, w: { mode: 0, scalar: 4 } }, 0.5, 0);
assert.deepEqual([...out], [1, 2, 3, 4]);
pass++;
cdVecInto(out, null, 0.5, 0);
assert.deepEqual([...out], [0, 0, 0, 0]);
pass++;

// ---- 實資料驗算（ch0293_home waterfall_1 的 cd1.y，工單 8 的曲線）----
{
  const p = path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'assets/data/custom_data_curves.json');
  if (fs.existsSync(p)) {
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    const keys = Object.keys(data);
    ok(keys.length >= 100, `CD 曲線資料應有 ≥100 顆 enabled 系統（實際 ${keys.length}）`);
    // 找一個有 mode1 曲線的通道，驗證端點與單調段
    let checked = 0;
    for (const pid of keys) {
      for (const cd of ['cd1', 'cd2']) {
        for (const ax of ['x', 'y', 'z', 'w']) {
          const ch = data[pid]?.[cd]?.[ax];
          if (ch && ch.mode === 1 && Array.isArray(ch.maxCurve) && ch.maxCurve.length >= 2) {
            const k0 = ch.maxCurve[0], k1 = ch.maxCurve[ch.maxCurve.length - 1];
            const sc = Number(ch.scalar) || 0;
            ok(Math.abs(cdChannelAt(ch, 0) - k0.value * sc) < 1e-6, `${pid} ${cd}.${ax} t=0 應等於首 key×scalar`);
            ok(Math.abs(cdChannelAt(ch, 1) - k1.value * sc) < 1e-6, `${pid} ${cd}.${ax} t=1 應等於末 key×scalar`);
            checked++;
            break;
          }
        }
        if (checked) break;
      }
      if (checked) break;
    }
    ok(checked === 1, '至少要驗到一條實資料曲線');
  } else {
    console.log('  （略過實資料驗算：assets/data/custom_data_curves.json 不在）');
  }
}


// ---- 1a 的 vertex 端組裝（公式取自 spike/dsfx_shaders.json 的 vertex 原文）----
{
  const out = { t3: [0, 0], t5: [0, 0, 0, 0] };
  // 只有 DistortOffset_CD1.xy 有值：(1,1,0,0)；CD1=(2,3,0,0)、CD2=0
  distort1aVecs([2, 3, 0, 0], [0, 0, 0, 0], { dOff1: [1, 1, 0, 0] }, out);
  ok(out.t3[0] === 2 && out.t3[1] === 3, 'T3.zw = CD1.xy × DistortOffset1.xy');
  ok(out.t5[0] === 0 && out.t5[2] === 0, '其餘選擇器為 0 → T5 為 0');

  // CD2 的 tiling 與 offset 在 T3 相加：Tiling(1,1,0,0)+Offset(1,1,0,0)=2
  distort1aVecs([0, 0, 0, 0], [1, 1, 0, 0], { dTil2: [1, 1, 0, 0], dOff2: [1, 1, 0, 0] }, out);
  ok(out.t3[0] === 2 && out.t3[1] === 2, 'T3 = CD2.xy × (Tiling2 + Offset2)');

  // Main：CD1.xy×(Tiling1.xy+Offset1.xy) + CD1.zw×Offset1.zw
  distort1aVecs([1, 1, 1, 1], [0, 0, 0, 0],
    { mTil1: [1, 1, 0, 0], mOff1: [0, 0, 1, 1] }, out);
  ok(out.t5[0] === 2 && out.t5[1] === 2, 'T5.xy = CD1.xy×Til + CD1.zw×Off');
  ok(out.t5[2] === 0, '未給 Mask 選擇器 → T5.zw 為 0');
  pass += 4;
}


// ---- Double_Distort_1a（R/G 兩層；G 層沒有 tiling）----
{
  const out = { t3: [0, 0], t5: [0, 0, 0, 0], t6: [0, 0] };
  // R 層：CD2.xy × (TilR2+OffR2)
  doubleDistort1aVecs([0, 0, 0, 0], [1, 2, 0, 0],
    { dTilR2: [1, 1, 0, 0], dOffR2: [1, 1, 0, 0] }, out);
  ok(out.t3[0] === 2 && out.t3[1] === 4, 'T3.zw = CD2.xy × (TilR2+OffR2)');

  // G 層只有 offset：CD1.xy × OffG1.xy
  doubleDistort1aVecs([3, 4, 0, 0], [0, 0, 0, 0], { dOffG1: [1, 1, 0, 0] }, out);
  ok(out.t5[0] === 3 && out.t5[1] === 4, 'T5.xy = G 層 offset（無 tiling）');

  // Mask 走 T6
  doubleDistort1aVecs([1, 1, 0, 0], [0, 0, 0, 0],
    { kTil1: [1, 1, 0, 0], kOff1: [1, 1, 0, 0] }, out);
  ok(out.t6[0] === 2 && out.t6[1] === 2, 'T6.xy = CD1.xy × (MaskTil+MaskOff)');
  pass += 3;
}


// ---- 1a 的 ST 乘數與 .zw tiling（2026-10-31 稽核修正的回歸）----
{
  const out = { t3: [0, 0], t5: [0, 0, 0, 0], t6: [0, 0] };
  // xy tiling 要乘 ST.xy：til=[1,1], ST=[2,3], cd2=[1,1] → [2,3]
  distort1aVecs([0, 0, 0, 0], [1, 1, 0, 0],
    { dTil2: [1, 1, 0, 0], stD: [2, 3, 0, 0] }, out);
  ok(out.t3[0] === 2 && out.t3[1] === 3, 'T3：tiling×ST.xy（ST=[2,3]）');

  // zw tiling 要乘 ST.zw：til=[0,0,1,1], ST=[1,1,4,5], cd1=[0,0,1,1] → [4,5]
  distort1aVecs([0, 0, 1, 1], [0, 0, 0, 0],
    { dTil1: [0, 0, 1, 1], stD: [1, 1, 4, 5] }, out);
  ok(out.t3[0] === 4 && out.t3[1] === 5, 'T3：zw tiling×ST.zw（舊版整項漏算）');

  // Double 的 R 層吃 TilR1（CD1），不是 TilR2
  doubleDistort1aVecs([1, 0, 0, 0], [0, 0, 0, 0],
    { dTilR1: [3, 1, 0, 0], stRG: [1, 1, 0, 0] }, out);
  ok(out.t3[0] === 3, 'Double T3：TilR1（CD1）係數 3');
  pass += 3;
}

console.log(`custom data: ${pass} assertions passed`);
