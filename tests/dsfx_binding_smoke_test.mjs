// dsfx_binding_smoke_test.mjs — materialFromSystem 的 22 家族冒煙 + Flowmap 實料回歸。
//
// 背景（2026-11-20 修）：2026-11-19 新增的 6 個家族（Flowmap_0 / Explosion_Smoke /
// WAKAMOFire×3 / Lobby_Order）spec 沒有 matFloats，而 materialFromSystem 內原本寫
// `for (const k of family.matFloats)` → 對這 6 族丟 `family.matFloats is not iterable`，
// 那些材質的 uniform 一個都沒送 GPU（ch0144_home 的 4 顆 BLK Dust 煙正好是 Flowmap_0）。
// 本探針釘住：22 家族逐一建表不得拋錯，且 Flowmap 的 GLSL 用到 uniform 真的在表裡。
//
//   node tests/dsfx_binding_smoke_test.mjs

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DSFX_FAMILIES, materialFromSystem } from '../renderer/dsfx-shader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let pass = 0;
function ok(cond, desc) {
  if (!cond) throw new Error(`FAIL ${desc}`);
  pass += 1;
  console.log(`PASS ${desc}`);
}

const names = Object.keys(DSFX_FAMILIES);
ok(names.length === 22, `DSFX_FAMILIES 應 22 族（實際 ${names.length}）`);

// 1. 每族都能建出非空 uniform 表（且不得拋錯）。
for (const name of names) {
  const family = DSFX_FAMILIES[name];
  const def = {
    material: { m_PathID: -123456789 },
    matShader: name,
    matColor: [0.5, 0.25, 0.125, 1],
    matColorA: 1,
    matSlots: {},
    matFloats: {},
    matParams: { floats: {}, colors: {} },
  };
  let m = null;
  let err = null;
  try {
    m = materialFromSystem(def, family);
  } catch (e) {
    err = e;
  }
  ok(err === null, `${name}: materialFromSystem 不得拋錯（實際 ${err && err.message}）`);
  ok(m !== null && typeof m === 'object' && Object.keys(m).length > 0,
    `${name}: uniform 表不得為空`);
}

// 2. Flowmap 家族：GLSL 用到且 Player 必須上傳的 uniform 全部要在表裡。
//    （清單取自 shader_glsl/DSFX_FX_SHADER_Explosion_Smoke_Blur_Flowmap_0_s0p0g1.glsl
//     的 UnityPerMaterial 區塊；_Time 是全域 group，不在材質表。）
//    這族的參數來自每個系統的 matParams（paramSource='matParams'），所以用真實系統驗。
const FLOW_UNIFORMS = [
  '_FlowTexRGB_ST', '_GColor', '_RColor', '_Cull_Mode', '_GColor_Sharpness',
  '_GDisappear_Offset', '_GCustom_Data_Use', '_Color_Custom_Data_Use',
  '_Shadow_Glow_Value', '_Shadow_Value', '_Shadow_Value_Data_Use',
  '_BDisappear_Offset', '_BCustom_Data_Use', '_Shadow_Color_Multiply',
  '_FlowSpeed', '_Flowspeed_Data_Use', '_ZWrite_Mode', '_ZTest_Mode',
  '_Mutiply', '_BStep_Glow_Value',
];

// 3. 真實資料：ch0144_home 的 4 顆 BLK Dust 煙必須建得出完整 uniform 表
//    （這是本 bug 的原始受害者）。
{
  const data = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'assets/data/lobby_particles.json'), 'utf8'),
  );
  const halls = data.halls || data;
  const sys = (halls.ch0144_home && halls.ch0144_home.systems) || [];
  const blk = sys.filter((s) => typeof s.name === 'string' && s.name.includes('BLK Dust'));
  ok(blk.length === 4, `ch0144_home 的 BLK Dust 應 4 顆（實際 ${blk.length}）`);
  for (const s of blk) {
    const family = DSFX_FAMILIES[s.matShader];
    ok(!!family, `${s.name}: matShader ${s.matShader} 應在 DSFX_FAMILIES`);
    const m = materialFromSystem(s, family);
    const missing = FLOW_UNIFORMS.filter((k) => !(k in m));
    ok(missing.length === 0, `${s.name}: 缺 Flowmap uniform ${missing.join(',')}（應為 0）`);
    ok(typeof m._FlowSpeed === 'number', `${s.name}: _FlowSpeed 應為數字`);
    ok(Array.isArray(m._GColor) && m._GColor.length === 4, `${s.name}: _GColor 應為 vec4`);
    ok(m._Mutiply === 1 || typeof m._Mutiply === 'number', `${s.name}: _Mutiply 應為數字`);
  }
}

// 4. 靜態守門：不准再出現未加 guard 的 matFloats 迭代（先剔除註解行，否則會打到說明文字）。
{
  const src = fs.readFileSync(path.join(ROOT, 'renderer/dsfx-shader.js'), 'utf8');
  const code = src
    .split('\n')
    .filter((l) => !/^\s*\/\//.test(l))
    .join('\n');
  ok(!/of\s+family\.matFloats\s*\)/.test(code),
    'dsfx-shader.js 不得有未加 guard 的 `of family.matFloats)`');
  ok(/of\s+\(family\.matFloats\s*\|\|\s*\[\]\)\)/.test(code),
    'dsfx-shader.js 應有 `of (family.matFloats || [])` 的 guard');
}

console.log(`\ndsfx_binding_smoke_test: ${pass} 斷言通過`);
