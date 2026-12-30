// DSFX loader 的純函式測試（不需要 WebGL/DOM）。
// 驗證：GLSL patch 去掉 HLSLCC 包裝、UBO → plain uniform、輸出改名；
//        ch0172 Oil_01 的實際材質/UV 資料與 frame offset。
import assert from 'node:assert/strict';
import {
  ADDITIVE_FRAG,
  DSFX_ADDITIVE_MATERIAL,
  DSFX_ADDITIVE_MATERIALS,
  DSFX_ADDITIVE_BINDINGS,
  CH0172_OIL01,
  dsfxBindingFor,
  normalizeTexST,
  patchFragment,
  uvOffsetForFrame,
} from '../renderer/dsfx-shader.js';

let pass = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); pass++; };

const f = patchFragment(ADDITIVE_FRAG);
ok(!/#version\s+300\s+es/.test(f), 'no #version (Pixi adds it)');
ok(!/^\s*#\s*(?:if|ifdef|ifndef|else|endif|define)\b/m.test(f), 'no HLSLCC preprocessor lines');
ok(!f.includes('UNITY_BINDING'), 'no UNITY_BINDING');
ok(!f.includes('UNITY_LOCATION'), 'no UNITY_LOCATION');
ok(!f.includes('SV_Target0'), 'output renamed');
ok(/uniform\s+vec4\s+_Texture_ST\s*;/.test(f), '_Texture_ST is a plain uniform');
ok(/uniform\s+vec4\s+_Color\s*;/.test(f), '_Color is a plain uniform');
ok(/uniform\s+float\s+_Custom_Data_Offset_Use\s*;/.test(f), '_Custom_Data_Offset_Use is a plain uniform');
ok(/uniform\s+(?:mediump\s+)?sampler2D\s+_Texture\s*;/.test(f), 'sampler is plain sampler2D（保留原文精度）');
ok(/out\s+vec4\s+finalColor\s*;/.test(f), 'fragment output is finalColor');
ok((f.match(/\{/g) || []).length === (f.match(/\}/g) || []).length, 'braces balanced');
ok(/finalColor\.xyz\s*=\s*u_xlat0\.xyz\s*;/.test(f), 'main writes finalColor.xyz');

assert.deepEqual(uvOffsetForFrame(0, [2, 2]), [0, 0]);
assert.deepEqual(uvOffsetForFrame(1, [2, 2]), [0.5, 0]);
assert.deepEqual(uvOffsetForFrame(2, [2, 2]), [0, 0.5]);
assert.deepEqual(uvOffsetForFrame(3, [2, 2]), [0.5, 0.5]);
assert.deepEqual(uvOffsetForFrame(7, [2, 2]), [0.5, 0.5], 'wraps frame index');
pass += 5;

assert.equal(CH0172_OIL01.system, 'Oil_01');
assert.equal(CH0172_OIL01.frame, 3);
assert.deepEqual(CH0172_OIL01.uvTiles, [2, 2]);
assert.equal(DSFX_ADDITIVE_MATERIAL.shader, 'DSFX/FX_SHADER_Additive_0');
assert.equal(DSFX_ADDITIVE_MATERIAL.texture, 'FX_Dirt_02_F_04');
assert.ok(Math.abs(DSFX_ADDITIVE_MATERIAL._Color[0] - 11.984314) < 1e-4, 'HDR _Color from material');
assert.deepEqual(DSFX_ADDITIVE_MATERIAL._Texture_ST, [1, 1, 0, 0]);
pass += 7;

// 材質 path_id → shader 綁定：必須精確命中，未知材質不能誤套 HDR/UV 規則。
const oil = { material: { m_PathID: '-3621002762312381852' } };
// JSON 的 m_PathID 是字串（負 64-bit id 超出 JS number 精確範圍）；
// 若上游誤傳 number，String() 已經失真，寧可 null 也不要亂套材質。
const oilNum = { material: { m_PathID: -3621002762312381852 } };
assert.equal(dsfxBindingFor(oil), DSFX_ADDITIVE_BINDINGS['-3621002762312381852']);
assert.equal(dsfxBindingFor(oilNum), null);
assert.equal(dsfxBindingFor({ material: { m_PathID: '123' } }), null);
assert.equal(dsfxBindingFor({ material: null }), null);
assert.equal(dsfxBindingFor(null), null);
assert.equal(dsfxBindingFor(oil).material, DSFX_ADDITIVE_MATERIAL);
pass += 6;

// Additive_0 共 4 個材質（FX_Dirt_01/02 家族）：各自 _Color 不同，ST/Z 同值。
assert.equal(Object.keys(DSFX_ADDITIVE_MATERIALS).length, 4);
assert.equal(Object.keys(DSFX_ADDITIVE_BINDINGS).length, 4);
assert.deepEqual(DSFX_ADDITIVE_MATERIALS['-1780908080068266133']._Color, [4, 4, 4, 1]);
assert.equal(DSFX_ADDITIVE_MATERIALS['-1780908080068266133']._Custom_Data_Offset_Use, 0);
for (const m of Object.values(DSFX_ADDITIVE_MATERIALS)) {
  assert.equal(m._Custom_Data_Offset_Use, 0, 'offset 材質不進表');
  assert.deepEqual(m._Texture_ST, [1, 1, 0, 0]);
}
pass += 8;

// renderMode=4（Mesh）：2026-10-31 起支援（引擎改用 MESH_GEOM 幾何＋createDsfxMesh）。
assert.equal(dsfxBindingFor({ material: { m_PathID: '-3621002762312381852' }, renderMode: 4 })?.family.key, 'additive');
assert.equal(dsfxBindingFor({ material: { m_PathID: '-3621002762312381852' }, renderMode: 0 }), DSFX_ADDITIVE_BINDINGS['-3621002762312381852']);
pass += 2;

// ---- 2026-10-30：資料驅動綁定（matShader／matTexST）----
// _Texture_ST 歸一化：序列化殘留的 (0,0) tiling 一律視為 identity。
// 依據＝實機錄影（Hanako 30s）boke 是完整貼圖的柔和圓，不是單一 texel 的單色方塊。
assert.deepEqual(normalizeTexST([0, 0, 0, 0]), [1, 1, 0, 0]);
assert.deepEqual(normalizeTexST([0, 0, 0.5, 0.25]), [1, 1, 0.5, 0.25]);
assert.deepEqual(normalizeTexST([1, 1, 0, 0]), [1, 1, 0, 0]);
assert.deepEqual(normalizeTexST([2, 3, 0, 0]), [2, 3, 0, 0]);
assert.deepEqual(normalizeTexST(null), [1, 1, 0, 0]);
pass += 5;

// 任何 Additive_0 材質都自動綁定（不再需要白名單），_Color 取系統的 matColor。
const bokeDef = {
  name: 'boke_M_3', material: { m_PathID: '-7072478924192317810' }, renderMode: 0,
  matShader: 'DSFX/FX_SHADER_Additive_0', matColor: [2.996078, 2.996078, 2.996078],
  matTexST: [0, 0, 0, 0], modules: { CustomDataModule: false },
};
const bokeBind = dsfxBindingFor(bokeDef);
ok(!!bokeBind, 'data-driven: Additive_0 材質自動綁定');
ok(bokeBind.material._Color[0] === 2.996078 && bokeBind.material._Color[3] === 1,
  '_Color 來自 matColor（m_Flags bit5=0 ⇒ bit30=0 直通，不再 g2l；alpha 不轉）');
assert.deepEqual(bokeBind.material._Texture_ST, [1, 1, 0, 0], 'ST (0,0) 歸一化為 identity');
pass += 1;

// 2026-10-31 起 AlphaBlend_Add／AlphaBlend_0／Mask_0／Distort_0／Step_0 已收錄；
// 仍未收錄的 Matcap／Step_Distort／1a 家族不套任何現有 fragment。
// Step_0_MXChar 於 2026-10-31 第九輪接上（原本這裡斷言「未實作 → null」）。
assert.equal(dsfxBindingFor({ ...bokeDef, matShader: 'DSFX/FX_SHADER_Step_0_MXChar' })?.family.key, 'step0MXChar');
// custom data（2026-10-31 第五輪）：CDM 系統現在可以綁，但標記 needsCD——由呼叫端
// 確認曲線資料存在（沒有資料就退回 Sprite）。
const cdBind = dsfxBindingFor({ ...bokeDef, modules: { CustomDataModule: true } });
ok(!!cdBind && cdBind.needsCD === true, 'CDM=true → 綁定並標記 needsCD');
// mesh 粒子自 2026-10-31 起可綁（幾何由引擎選）。
assert.equal(dsfxBindingFor({ ...bokeDef, renderMode: 4 })?.family.key, 'additive');
pass += 3;

// A/B 逃生閘：off＝全部退回 Sprite；legacy＝只認舊白名單。
assert.equal(dsfxBindingFor(bokeDef, 'off'), null);
assert.equal(dsfxBindingFor(bokeDef, 'legacy'), null, 'legacy 模式不認資料驅動材質');
assert.equal(dsfxBindingFor(oil, 'legacy'), DSFX_ADDITIVE_BINDINGS['-3621002762312381852']);
assert.equal(dsfxBindingFor(oil, 'off'), null);
pass += 4;

// 舊資料（沒有 matShader）仍走白名單，不會因為升級而全部失效。
assert.equal(dsfxBindingFor({ material: { m_PathID: '-3621002762312381852' } }).material, DSFX_ADDITIVE_MATERIAL);
pass += 1;

// ---- 2026-10-31：AlphaBlend 家族（工單 7 A2）----
// 規格來源：BA-Agent-Output7/native/ALPHABLEND.md
//   AlphaBlend_Add ＝ premultiplied-over（blend One/OneMinusSrcAlpha）→ Pixi 'normal'
//   AlphaBlend_0   ＝ straight-over（SrcAlpha/OneMinusSrcAlpha）→ Pixi 'normal-npm'
const abAdd = {
  name: 'water_splash', material: { m_PathID: '6263296805733814342' }, renderMode: 0,
  matShader: 'DSFX/FX_SHADER_AlphaBlend_Add', matColor: [1.3, 1.3, 1.3], matColorA: 0.8,
  matTexST: [1, 1, 0, 0],
  matFloats: { _Multiply: 1.48, _RGBRGBA: 1, _Main_Texture_No: 1, _Custom_Data_Offset_Use: 0 },
};
const bAdd = dsfxBindingFor(abAdd);
ok(!!bAdd, 'AlphaBlend_Add 綁定');
assert.equal(bAdd.blendMode, 'normal', 'AlphaBlend_Add 是 premultiplied-over');
assert.equal(bAdd.family.key, 'alphaAdd');
ok(Math.abs(bAdd.material._Color[3] - 0.8) < 1e-9, 'AlphaBlend_Add 的 _Color.a 取自 matColorA');
assert.equal(bAdd.material._Multiply, 1.48);
assert.equal(bAdd.material._RGBRGBA, 1);
assert.equal(bAdd.material._Main_Texture_No, 1);
pass += 6;

const ab0 = {
  name: 'boke', material: { m_PathID: '7104481436448505008' }, renderMode: 0,
  matShader: 'DSFX/FX_SHADER_AlphaBlend_0', matColor: [0.5, 0.6, 0.7], matColorA: 0.3,
  matTexST: [0, 0, 0, 0], matFloats: { _Multiply: 0.7, _RGBRGBA: 0, _Main_Texture_No: 0 },
};
const b0 = dsfxBindingFor(ab0);
ok(!!b0, 'AlphaBlend_0 綁定');
assert.equal(b0.blendMode, 'normal-npm', 'AlphaBlend_0 是 straight-over');
assert.equal(b0.material._Color[3], 1, 'AlphaBlend_0 不乘 _Color.a（固定 1）');
assert.equal(b0.material._Multiply, 0.7);
assert.deepEqual(b0.material._Texture_ST, [1, 1, 0, 0], 'ST (0,0) 同樣歸一化');
pass += 5;

// custom data 只有 CustomDataModule 這個來源；模組沒開時材質 use flag 無害
// （2026-10-31 普查：AlphaBlend 5 顆 CDUse=1 的系統 CDM 全 false）。
ok(!!dsfxBindingFor({ ...abAdd, matFloats: { ...abAdd.matFloats, _Custom_Data_Offset_Use: 1 } }),
   'CDUse=1 但 CDM=false → 仍可綁（TEXCOORD 恆 0）');
// Mask_Channel_0 於 2026-10-31 第八輪接上（原本這裡斷言「未實作 → null」）。
assert.equal(dsfxBindingFor({ ...ab0, matShader: 'DSFX/FX_SHADER_AlphaBlend_Add_Mask_Channel_0' })
  ?.family.key, 'alphaMaskChannel0');
pass += 3;

// ---- 2026-10-31 第四輪：多貼圖家族（Mask_0／Distort_0）----
// 規格來源：BA-Agent-Output7/native/{DSFX_FAMILIES,DISTORT}.md＋frag 原文。
// 兩家族都要第二張貼圖（_Tex_Mask；Distort 另有 _Tex_Distort），且 fragment 用
// _Time.yy 捲動 → 引擎每幀更新 _Time。
const maskDef = {
  name: 'smoke', material: { m_PathID: '111' }, renderMode: 4,
  matShader: 'DSFX/FX_SHADER_AlphaBlend_Add_Mask_0',
  matColor: [1, 1, 1], matColorA: 1, matTexST: [1, 1, 0, 0],
  matSlots: {
    _Tex_Main: { tex: 'FX_TEX_Smoke_01', st: [1, 1, 0, 0] },
    _Tex_Mask: { tex: 'FX_TEX_Smoke_Mask_01', st: [0, 0, 0, 0] },
  },
  matParams: { floats: { _Multiply: 1.2, _Main_Speed_X: 0.3, _Mask_Speed_Y: -0.1 }, colors: {} },
};
const bMask = dsfxBindingFor(maskDef);
ok(!!bMask, 'Mask_0 綁定');
assert.equal(bMask.blendMode, 'normal', 'Mask_0 是 premultiplied-over');
assert.deepEqual(bMask.textures, { _Tex_Main: 'FX_TEX_Smoke_01', _Tex_Mask: 'FX_TEX_Smoke_Mask_01' }, '多貼圖 slot 帶到引擎');
assert.equal(bMask.material._Multiply, 1.2, '家族 float 取自 matParams');
assert.equal(bMask.material._Main_Speed_X, 0.3);
assert.deepEqual(bMask.material._Tex_Main_ST, [1, 1, 0, 0], '_Tex_Main_ST 來自 slot ST');
assert.deepEqual(bMask.material._Tex_Mask_ST, [1, 1, 0, 0], 'slot ST (0,0) 同樣歸一化為 identity');
pass += 7;

const distDef = {
  ...maskDef, matShader: 'DSFX/FX_SHADER_AlphaBlend_Add_Distort_0',
  matSlots: { ...maskDef.matSlots, _Tex_Distort: { tex: 'FX_TEX_Distort_01', st: [2, 2, 0, 0] } },
};
const bDist = dsfxBindingFor(distDef);
ok(!!bDist, 'Distort_0 綁定');
assert.equal(bDist.family.uvSlot, 'T5', 'Distort_0 的 UV 在 vs_TEXCOORD5');
assert.equal(bDist.textures._Tex_Distort, 'FX_TEX_Distort_01');
assert.deepEqual(bDist.material._Tex_Distort_ST, [2, 2, 0, 0], '非零 ST 照原樣');
ok(bDist.family.usesTime, 'Distort_0 需要 _Time 捲動');
pass += 5;

// ---- Step_0（2026-10-31）：主貼圖可為 null（Unity def_texture="white"）----
const stepDef = {
  name: 'Particle', material: { m_PathID: '222' }, renderMode: 4,
  matShader: 'DSFX/FX_SHADER_Step_0', matColor: [1, 1, 1], matColorA: 1,
  matSlots: { _Tex_Mask: { tex: 'FX_TEX_Splash_01', st: [1, 1, 0, 0] } },
  matParams: { floats: { _Step_Power: 0.35, _Step_Scroll_Use: 0, _Step_Custom_DataVertex_color_Use: 0 }, colors: {} },
  modules: { CustomDataModule: true },
};
const bStep = dsfxBindingFor(stepDef);
ok(!!bStep && bStep.family.key === 'step0', 'Step_0 綁定');
assert.equal(bStep.blendMode, 'normal', 'Step_0 是 One/OneMinusSrcAlpha（premult-over）');
assert.deepEqual(bStep.textures, { _Tex_Main: null, _Tex_Mask: 'FX_TEX_Splash_01' },
  '主貼圖 null 保留（引擎綁白圖），遮罩有值');
assert.equal(bStep.material._Step_Power, 0.35, 'Step_Power 取自 matParams');
ok(bStep.needsCD === true, 'Step_0 需要 CD stream');
assert.equal(bStep.family.varyings.vs_TEXCOORD4, 'uCD', 'CD1 全四分量走 T4');
pass += 6;


// ---- Step_Distort_0 / Matcap_0（2026-10-31 第七輪）----
const sdDef = {
  ...stepDef, matShader: 'DSFX/FX_SHADER_Step_Distort_0',
  matSlots: { ...stepDef.matSlots, _Tex_Distort: { tex: 'FX_TEX_Distort_02', st: [1, 1, 0, 0] } },
};
const bSd = dsfxBindingFor(sdDef);
ok(!!bSd && bSd.family.key === 'stepDistort0', 'Step_Distort_0 綁定');
assert.equal(bSd.blendMode, 'normal', 'Step_Distort_0 是 premult-over');
assert.equal(bSd.family.varyings.vs_TEXCOORD5, 'uCD2', 'CD2 全四分量走 T5');
assert.equal(bSd.textures._Tex_Distort, 'FX_TEX_Distort_02');
pass += 4;

const mcDef = {
  name: 'tri', material: { m_PathID: '333' }, renderMode: 4,
  matShader: 'DSFX/FX_SHADER_Matcap_0', matColor: [1, 1, 1], matColorA: 1,
  matSlots: { _Main_Tex: { tex: 'FX_TEX_Tri', st: [1, 1, 0, 0] },
              _Matcap_Tex: { tex: 'FX_TEX_Matcap', st: [1, 1, 0, 0] } },
  matParams: { floats: { _Multiply: 1 }, colors: {} },
};
const bMc = dsfxBindingFor(mcDef);
ok(!!bMc && bMc.family.key === 'matcap0', 'Matcap_0 綁定');
assert.equal(bMc.blendMode, 'normal-npm', 'Matcap_0 是 SrcAlpha/OneMinusSrcAlpha');
assert.equal(bMc.textures._Matcap_Tex, 'FX_TEX_Matcap');
ok(!/hlslcc_mtx4x4unity_MatrixV\[0\]/.test(bMc.family.frag), 'MatrixV 乘法已化簡（2D 正交）');
ok(/u_xlat1\.xy = vs_TEXCOORD4\.xy;/.test(bMc.family.frag), 'matcapUV 改由 vs_TEXCOORD4 提供');
pass += 5;

// ---- 2026-10-31 第七輪：剩下三族（AlwaysView_Add／AlphaBlend_2_Roz／WAKAMOFire）----
// 原文出自 spike/dsfx_shaders.json（extract_dsfx_glsl.py --all）。
// blend 值取自 shader pass 的 rtBlend0（不是材質的 _SrcBlend/_DstBlend——
// 那兩個沒有被 pass 用 name 綁定，改它們不影響混合）。
const avDef = {
  name: 'Flare_1', material: { m_PathID: '701' }, renderMode: 0,
  matShader: 'DSFX/FX_SHADER_AlwaysView_Add', matColor: [4.237, 4.237, 4.237], matColorA: 1,
  matSlots: { _FX_TEX_FocusLine: { tex: 'FX_TEX_Flare_00', st: [1, 1, 0, 0] } },
  matParams: { floats: {}, colors: { _Color: [4.237, 4.237, 4.237, 1] } },
};
const bAv = dsfxBindingFor(avDef);
ok(!!bAv && bAv.family.key === 'alwaysViewAdd', 'AlwaysView_Add 綁定');
assert.equal(bAv.blendMode, 'add-npm', 'AlwaysView_Add 是 SrcAlpha/One（不是 ONE/ONE）');
assert.equal(bAv.textures._FX_TEX_FocusLine, 'FX_TEX_Flare_00');
assert.equal(bAv.textures._TextureSample0, null, '缺少的 _TextureSample0 由引擎綁白圖');
ok(/texture\(_TextureSample0, u_xlat0\.xy\)\.w/.test(bAv.family.frag), 'Frag 只用 _TextureSample0 的 .w');
pass += 5;

const rozDef = {
  name: 'Cherryblossom', material: { m_PathID: '702' }, renderMode: 0,
  matShader: 'DSFX/FX_SHADER_AlphaBlend_2_Roz', matColor: [2.297, 2.297, 2.297], matColorA: 1,
  matSlots: { _Texture: { tex: 'FX_TEX_Cherryblossom', st: [1, 1, 0, 0] } },
  matParams: { floats: { _Float0: 1.35 }, colors: { _Color0: [2.297, 2.297, 2.297, 1] } },
};
const bRoz = dsfxBindingFor(rozDef);
ok(!!bRoz && bRoz.family.key === 'alpha2Roz', 'AlphaBlend_2_Roz 綁定');
assert.equal(bRoz.blendMode, 'normal-npm', '2_Roz 是 straight-over');
assert.equal(bRoz.material._Float0, 1.35, '_Float0 從 matParams 取');
assert.deepEqual(bRoz.material._Color0, [2.297, 2.297, 2.297, 1],
  '_Color0 取材質值（直通，不是 matColor 別名）');
pass += 4;

const wakDef = {
  name: 'particle', material: { m_PathID: '703' }, renderMode: 0,
  matShader: 'FX/FX_SHADER_WAKAMOFire_Ptcle', matColor: [1, 0, 0.04265], matColorA: 1,
  matSlots: { _MainTex: { tex: 'FX_TEX_Dirt_03', st: [1.4, 1.29, -0.14, 1.59] },
              _B: { tex: 'FX_TEX_Dirt_03', st: [1, 1, 0, 0] },
              _D: { tex: 'FX_TEX_Dirt_03', st: [1, 1, 0, 0] } },
  matParams: { floats: {}, colors: {} },
};
const bWak = dsfxBindingFor(wakDef);
ok(!!bWak && bWak.family.key === 'wakamoFire', 'WAKAMOFire 綁定（非 DSFX/ 前綴也要命中）');
ok(bWak.family.usesTime, 'WAKAMOFire 需要 _Time 捲動');
assert.equal(bWak.textures._B, 'FX_TEX_Dirt_03');
assert.deepEqual(bWak.material._Color0.slice(0, 3), [1, 0, 0.04265],
  'matParams 沒有 _Color0 時沿用 matColor（火焰的橘紅；直通）');
pass += 4;

// ---- 2026-10-31 第八輪：AlphaBlend_Add_Mask_Channel_0（ch0092）----
// varying 與 Mask_0 同配置（UV 在 T4、CD1 在 T3）；遮罩取 .x，blend 是 premult-over。
const mchDef = {
  name: 'particle1', material: { m_PathID: '704' }, renderMode: 4,
  matShader: 'DSFX/FX_SHADER_AlphaBlend_Add_Mask_Channel_0', matColor: [1, 1, 1], matColorA: 1,
  matSlots: { _Tex_Main: { tex: 'FX_TEX_Main_01', st: [1, 1, 0, 0] },
              _Tex_Mask: { tex: 'FX_TEX_Mask_01', st: [1, 1, 0, 0] } },
  matParams: { floats: { _Multiply: 1, _RGBRGBA: 0, _Main_Speed_X: 0.1 }, colors: {} },
};
const bMch = dsfxBindingFor(mchDef);
ok(!!bMch && bMch.family.key === 'alphaMaskChannel0', 'Mask_Channel_0 綁定');
assert.equal(bMch.family.uvSlot, 'T4', 'UV 在 T4');
assert.equal(bMch.family.cd1, 'T3', 'CD1（offset 用）在 T3');
assert.equal(bMch.blendMode, 'normal', 'blend 是 premult-over（One/OneMinusSrcAlpha）');
ok(/texture\(_Tex_Mask, u_xlat1\.xy\)\.x/.test(bMch.family.frag), '遮罩取 .x 通道');
assert.equal(bMch.material._Main_Speed_X, 0.1, '捲動速度從 matParams 取');
pass += 6;

// ---- 2026-10-31 第九輪：最後兩族（都吃 custom data）----
const mxDef = {
  name: 'star', material: { m_PathID: '705' }, renderMode: 0,
  matShader: 'DSFX/FX_SHADER_Step_0_MXChar', matColor: [1, 1, 1], matColorA: 1,
  modules: { CustomDataModule: true },
  matSlots: { _Tex_Mask: { tex: 'FX_TEX_Mask', st: [1, 1, 0, 0] } },
  matParams: { floats: { _Step_Power: 1.2 }, colors: {} },
};
const bMx = dsfxBindingFor(mxDef);
ok(!!bMx && bMx.family.key === 'step0MXChar', 'Step_0_MXChar 綁定');
ok(bMx.needsCD, 'MXChar 標記 needsCD（CDM=true）');
assert.equal(bMx.family.varyings.vs_TEXCOORD4, 'vec4(uv, 0.0, 0.0)', 'UV 在 T4');
assert.equal(bMx.family.varyings.vs_TEXCOORD5, 'uCD', 'CD1 全四分量在 T5');
assert.equal(bMx.family.varyings.vs_TEXCOORD6, 'uCD2', 'CD2 在 T6');
assert.equal(bMx.blendMode, 'normal-npm', 'blend 由材質 _SrcBlend/_DstBlend 決定 → straight-over');
pass += 6;

const smDef = {
  name: 'smoke3', material: { m_PathID: '706' }, renderMode: 0,
  matShader: 'DSFX/FX_SHADER_Explosion_Smoke_Blur_0', matColor: [1, 1, 1], matColorA: 1,
  modules: { CustomDataModule: true },
  matSlots: { _Tex_Main: { tex: 'Spine_TEX_Smoke_Trail_2', st: [1, 1, 0, 0] } },
  matParams: { floats: {}, colors: {} },
};
const bSm = dsfxBindingFor(smDef);
ok(!!bSm && bSm.family.key === 'explosionSmokeBlur0', 'Explosion_Smoke_Blur_0 綁定');
assert.equal(bSm.family.uvSlot, 'T3');
assert.equal(bSm.family.cd1, 'T4');
assert.equal(bSm.family.cd2, 'T5');
assert.equal(bSm.blendMode, 'normal-npm');
ok(!/^y$/m.test(bSm.family.frag), 'fragment 尾端沒有抽取雜訊（曾出現孤立 "y" 讓 shader 編不過）');
pass += 6;

console.log(`dsfx loader: ${pass} assertions passed`);
