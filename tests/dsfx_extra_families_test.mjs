// 任務 D 探針：DSFX 家族表註冊 + 新家族 patchFragment 輸出 + 資料車道產物。
// ES module，node 直接跑（不啟 Electron、不載入 Pixi）。
//   node tests/dsfx_extra_families_test.mjs
// 每條斷言成功印 'PASS <描述>'，失敗拋錯；全過印 'dsfx_extra_families: N PASS' 並 exit 0。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { DSFX_FAMILIES, patchFragment } from '../renderer/dsfx-shader.js';
import { EXTRA_FAMILY_SPECS } from '../renderer/dsfx-families-extra.js';
import { EXTRA_FAMILY_SPECS2 } from '../renderer/dsfx-families-extra2.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

let n = 0;
function ok(desc) {
  n += 1;
  console.log(`PASS ${desc}`);
}
function assert(cond, desc) {
  if (!cond) throw new Error(`FAIL ${desc}`);
  ok(desc);
}
function deepEq(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ── (a) Flowmap smoke 家族 ───────────────────────────────────────────────
const FLOW = 'DSFX/FX_SHADER_Explosion_Smoke_Blur_Flowmap_0';
const flow = DSFX_FAMILIES[FLOW];
assert(!!flow, `a1 DSFX_FAMILIES 有 ${FLOW}`);
assert(!!flow && Array.isArray(flow.textures)
  && flow.textures.includes('_FlowTexRGB')
  && flow.textures.includes('_MainTexRGBA'),
  `a2 ${FLOW}.textures 含 _FlowTexRGB 與 _MainTexRGBA（實際 ${JSON.stringify(flow && flow.textures)}）`);
assert(!!flow && flow.blendMode === 'normal-npm',
  `a3 ${FLOW}.blendMode==='normal-npm'（實際 ${JSON.stringify(flow && flow.blendMode)}）`);

// ── (b) Lobby_Order 家族 ─────────────────────────────────────────────────
const ORDER = 'FX/FX_SHADER_Lobby_Order';
const order = DSFX_FAMILIES[ORDER];
assert(!!order, `b1 DSFX_FAMILIES 有 ${ORDER}`);
assert(!!order && order.blendMode === 'add',
  `b2 ${ORDER}.blendMode==='add'（實際 ${JSON.stringify(order && order.blendMode)}）`);

// ── (c) 每個新家族的 patchFragment 輸出 ──────────────────────────────────
// 「新家族」= 兩個 SPECS 模組展開進來的所有 key。
const NEW_NAMES = [...Object.keys(EXTRA_FAMILY_SPECS), ...Object.keys(EXTRA_FAMILY_SPECS2)];
assert(NEW_NAMES.length === 6, `c0 新家族共 6 個（實際 ${NEW_NAMES.length}）`);
for (const name of NEW_NAMES) {
  const fam = DSFX_FAMILIES[name];
  assert(!!fam, `c-Reg DSFX_FAMILIES 有 ${name}`);
  const out = patchFragment(fam.frag);
  assert(!out.includes('UNITY_BINDING'), `c1 ${name}: 無 UNITY_BINDING`);
  assert(!out.includes('layout(location'), `c2 ${name}: 無 layout(location`);
  assert(!out.includes('SV_Target0'), `c3 ${name}: 無 SV_Target0`);
  assert(out.includes('finalColor'), `c4 ${name}: 含 finalColor`);
}

// ── (d) 既有家族名一個不少（改檔前從 dsfx-shader.js 實測為 16 個）────────
// 註：工單寫「17 個」，但改檔前 Object.keys(DSFX_FAMILIES).length === 16；
//     這裡把實際存在的 16 個寫死，逐個檢查沒被新 key 覆蓋。
const EXISTING_16 = [
  'DSFX/FX_SHADER_Additive_0',
  'DSFX/FX_SHADER_AlphaBlend_Add',
  'DSFX/FX_SHADER_AlphaBlend_0',
  'DSFX/FX_SHADER_AlphaBlend_Add_Mask_0',
  'DSFX/FX_SHADER_AlphaBlend_Add_Distort_0',
  'DSFX/FX_SHADER_Step_0',
  'DSFX/FX_SHADER_Step_Distort_0',
  'DSFX/FX_SHADER_Matcap_0',
  'DSFX/FX_SHADER_AlphaBlend_Add_Distort_1a',
  'DSFX/FX_SHADER_AlphaBlend_Add_Double_Distort_1a',
  'DSFX/FX_SHADER_Step_0_MXChar',
  'DSFX/FX_SHADER_Explosion_Smoke_Blur_0',
  'DSFX/FX_SHADER_AlphaBlend_Add_Mask_Channel_0',
  'DSFX/FX_SHADER_AlwaysView_Add',
  'DSFX/FX_SHADER_AlphaBlend_2_Roz',
  'FX/FX_SHADER_WAKAMOFire_Ptcle',
];
for (const name of EXISTING_16) {
  assert(!!DSFX_FAMILIES[name], `d 既有家族仍在：${name}`);
}
// 額外保障：沒有任何既有家族的 spec 被新 key 換掉（key 欄位不為空）。
assert(Object.values(DSFX_FAMILIES).every((f) => f && typeof f.key === 'string' && f.key.length > 0),
  'd-all 所有家族 spec 都有非空的 key');

// ── (e) 資料車道：ch0144_home 的 4 筆 BLK Dust ───────────────────────────
const dataPath = path.join(ROOT, 'assets', 'data', 'lobby_particles.json');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const systems = (data.ch0144_home && data.ch0144_home.systems) || [];
const dust = systems.filter((s) => typeof s.name === 'string' && s.name.includes('BLK Dust'));
assert(dust.length === 4, `e0 ch0144_home.systems 中名稱含 'BLK Dust' 恰 4 筆（實際 ${dust.length}）`);
for (const [i, s] of dust.entries()) {
  assert(s.matShader === FLOW,
    `e1[${i}] ${s.name}.matShader==='${FLOW}'（實際 ${JSON.stringify(s.matShader)}）`);
  const slots = s.matSlots || {};
  assert(Object.prototype.hasOwnProperty.call(slots, '_FlowTexRGB')
    && Object.prototype.hasOwnProperty.call(slots, '_MainTexRGBA'),
    `e2[${i}] ${s.name}.matSlots 同時含 _FlowTexRGB 與 _MainTexRGBA（實際 ${JSON.stringify(Object.keys(slots))}）`);
  assert(!!(s.cd && s.cd.enabled === true),
    `e3[${i}] ${s.name}.cd.enabled===true（實際 ${JSON.stringify(s.cd && s.cd.enabled)}）`);
  assert(deepEq(s.uvTiles, [2, 2]),
    `e4[${i}] ${s.name}.uvTiles===[2,2]（實際 ${JSON.stringify(s.uvTiles)}）`);
}

// ── (f) 資料車道：兩張貼圖存在且 >1000 bytes ─────────────────────────────
for (const rel of [
  'assets/particles/common/FX_TEX_CH0144_Lobby_Flowmap_03a.png',
  'assets/particles/common/FX_TEX__CH0144_Lobby_Smoke_01.png',
]) {
  const p = path.join(ROOT, rel);
  assert(fs.existsSync(p), `f1 ${rel} 存在`);
  const size = fs.statSync(p).size;
  assert(size > 1000, `f2 ${rel} >1000 bytes（實際 ${size}）`);
}

console.log(`dsfx_extra_families: ${n} PASS`);
