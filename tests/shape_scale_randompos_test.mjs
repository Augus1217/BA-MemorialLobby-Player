// shape_scale_randompos_test.mjs — R2/R3 native shape 語意回歸探針（2026-12-17）
//
// 驗證（皆為 R2/R3 native 取證後的語意）：
//  1) randomPositionAmount = rpa × 單位球面均勻向量（|jitter| = rpa；不是 0.5、不是 ±uniform）
//  2) jitter 受 m_Scale 逐軸縮放（scale=(2,3,4) → 分量 ×(2,3,4)）
//  3) jitter 於 local 加入、跟 shape rotation 一起轉（rotZ=90° → (x,y)→(-y,x)）
//  4) 非盒 shape base 也乘 m_Scale（type 10 radius 0.5 scale [2,1,1] → x 半軸 1）
//  5) shape 平移（m_Position）在 rotation 之後才加（不經 m_Rotation）
//  6) 引擎 shapeBlock 與參考 sampleShape（randomPosMode='native'）對 129 顆 randomPos>0 系統逐值一致
//
// 執行：cd ~/BA-MemorialLobby-Player && node tests/shape_scale_randompos_test.mjs
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { sampleShape } from '../tools/unityref/shape.mjs';
import { extractEngine, extractShapeBlock, readAppSrc } from '../tools/unityref/engine_extract.mjs';
import { sysAxes, goProj } from '../tools/unityref/projection.mjs';
import { unityRng } from '../tools/unityref/rng.mjs';

const root = path.resolve(import.meta.dirname, '..');
const DATA = JSON.parse(fs.readFileSync(path.join(root, 'assets/data/lobby_particles.json'), 'utf8'));
const src = readAppSrc(root);
const shapeBlock = extractShapeBlock(src);

let pass = 0;
function check(cond, msg, detail) {
  assert.ok(cond, `${msg}\n  ${detail}`);
  pass++;
  console.log(`  PASS ${msg} — ${detail}`);
}
const near = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;
const mag = (v) => Math.hypot(v[0], v[1], v[2]);

// 1) 單位球面 × rpa（radius=0 → base 樣本=0，只剩 jitter）
{
  const def = { shape: { enabled: true, type: 10, radius: 0, scale: [1, 1, 1], arc: 360 },
    dirMod: { randomPos: 0.2 } };
  const g = sampleShape(def, unityRng(123), { randomPosMode: 'native' });
  check(near(mag(g), 0.2, 1e-9), 'jitter 模長 = rpa（單位球面；不是 0.5×rpa）', `|g|=${mag(g)}`);
}

// 2) m_Scale 逐軸縮放
{
  const mk = (scale) => ({ shape: { enabled: true, type: 10, radius: 0, scale, arc: 360 },
    dirMod: { randomPos: 0.2 } });
  const a = sampleShape(mk([1, 1, 1]), unityRng(42), { randomPosMode: 'native' });
  const b = sampleShape(mk([2, 3, 4]), unityRng(42), { randomPosMode: 'native' });
  check(near(b[0], a[0] * 2) && near(b[1], a[1] * 3) && near(b[2], a[2] * 4),
    'jitter 分量 × m_Scale (2,3,4)', `a=${a} b=${b}`);
}

// 3) 旋轉不變性：jitter 與 base 一起被 rotZ 轉
{
  const mk = (rotZ) => ({ shape: { enabled: true, type: 10, radius: 0, scale: [1, 1, 1], arc: 360, rotZ },
    dirMod: { randomPos: 0.3 } });
  const a = sampleShape(mk(0), unityRng(7), { randomPosMode: 'native' });
  const b = sampleShape(mk(90), unityRng(7), { randomPosMode: 'native' });
  check(near(b[0], -a[1], 1e-9) && near(b[1], a[0], 1e-9),
    'rotZ=90° → jitter (x,y)→(-y,x)（在 local 加、跟 R 一起轉）', `a=${a} b=${b}`);
}

// 4) 非盒 base 乘 m_Scale（circle radius 0.5、scale x=2 → x 半軸 1）
{
  const def = { shape: { enabled: true, type: 10, radius: 0.5, scale: [2, 1, 1], arc: 360 } };
  let maxX = 0;
  const rng = unityRng(9);
  for (let i = 0; i < 200; i++) maxX = Math.max(maxX, Math.abs(sampleShape(def, rng, {} )[0]));
  check(maxX > 0.95 && maxX <= 1.0000001, '非盒 base × m_Scale：circle radius .5 × scale.x 2 → x 半軸 1', `maxX=${maxX}`);
}

// 5) 平移在旋轉之後（不經 m_Rotation）
{
  const def = { shape: { enabled: true, type: 10, radius: 0, scale: [1, 1, 1], arc: 360,
    pos: [1, 0, 0], rotZ: 90 } };
  const g = sampleShape(def, unityRng(1), {});
  check(near(g[0], 1, 1e-9) && near(g[1], 0, 1e-9), 'm_Position 不經 m_Rotation（pos=(1,0,0), rotZ=90 → (1,0,0)）', `g=${g}`);
}

// 6) 引擎 shapeBlock vs 參考：129 顆 randomPos>0 系統 × 3 seed 逐值一致
{
  const seeds = [12345, 777, 424242];
  let bad = 0, checks = 0;
  for (const [lobby, hall] of Object.entries(DATA)) {
    if (lobby === '_meta') continue;
    for (const def of hall.systems || []) {
      if (!(def.dirMod && def.dirMod.randomPos > 0)) continue;
      const ax = sysAxes(def, { viewportPx: 800 });
      for (const seed of seeds) {
        const e = shapeBlock(def, { rng: unityRng(seed) }, ax, goProj);
        const gI = sampleShape(def, unityRng(seed), { randomPosMode: 'native' });
        checks += 3;
        for (let k = 0; k < 3; k++) {
          if (!(Math.abs(e.g[k] - gI[k]) <= 1e-9 * Math.max(1, Math.abs(e.g[k]), Math.abs(gI[k])))) bad++;
        }
      }
    }
  }
  check(bad === 0, '引擎 shapeBlock == sampleShape(native) 對 129 顆 randomPos 系統（3 seeds）', `checks=${checks} bad=${bad}`);
}

// 7) RNG 消耗契約（R4 複核）：native 抖動用 2 個均勻值（u1=方位角、u2=高度；0xb038xx 同一步
//    xorshift 的兩個輸出）→ 引擎 rng() 抽 2 次（舊 ±uniform 抽 3 次）。這裡把契約釘死，
//    任何改動會讓 129 顆 randomPos 系統後續（life/size/rot…）的抽取序號位移而被抓到。
{
  const countDraws = (def) => {
    let n = 0;
    const rng = () => { n++; return 0.37; };
    sampleShape(def, rng, { randomPosMode: 'native' });
    return n;
  };
  const circle = (rp) => ({ shape: { enabled: true, type: 10, radius: 1, scale: [1, 1, 1], arc: 360 },
    dirMod: { randomPos: rp } });
  const box = (rp) => ({ shape: { enabled: true, type: 5, scale: [1, 1, 1] }, dirMod: { randomPos: rp } });
  const c0 = countDraws(circle(0)), c1 = countDraws(circle(0.2));
  const b0 = countDraws(box(0)), b1 = countDraws(box(0.2));
  check(c1 - c0 === 2 && b1 - b0 === 2,
    'randomPos 抖動消耗 2 次 rng()（u1 方位、u2 高度）', `circle ${c0}→${c1}, box ${b0}→${b1}`);
}

console.log(`\nshape_scale_randompos: PASS ${pass} checks`);
