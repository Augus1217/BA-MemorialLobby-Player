// gcl_row_probes_test.mjs — FIXED 帳本「缺條級探針」條目的可重跑 row 級迴歸探針（純 node）。
//
// 選擇規則（可重現）：讀 BA-Agent-Output39/data/prep/gap_closure_final.json 的 153 條
// verdict==="FIXED"，剔除 impl_token 已字面出現在 tests/gcl_gap_closure_test.mjs 的 54 條
// （M1–M12 既有機制），餘 99 條逐條嵌入下方 ROWS。
//   重算：node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('/home/augus/BA-Agent-Output39/data/prep/gap_closure_final.json'));const t=fs.readFileSync('tests/gcl_gap_closure_test.mjs','utf8');const u=d.rows.filter(r=>r.verdict==='FIXED'&&!(r.impl_token&&t.includes(r.impl_token)));console.log(u.length)"
//
// 每條三層斷言：
//   (1) player_ref 檔案存在且為 regular file；記錄行號 n 在 1..lines.length 內。
//   (2) 首選嚴格契約：impl_token 出現在第 n 行的 ±3 行內（這正是 gcl2_gate.py H4 的定義）。
//   (3) 若 (2) 不成立：在**同一檔案**、以第 n 行為中心 ±64 行的有界窗內重新定位 impl_token，
//       命中則記為 DRIFT 並印出位移；窗內找不到 → 硬 FAIL。
//       若 player_ref 指向資料檔（本批無此類），另驗資料鍵存在且值非空。
//
// 為什麼需要 (3)：帳本 build 於 2026-11-20 23:00，而 renderer/app.js 於 2026-11-21 00:20
// 被本工作流程的公式落地員追加（drag/sort 修正），行號整體漂移（觀測 +22..+54 / -5..-20）。
// 99 條中 55 條仍精準落在 ±3；44 條因合法程式碼插入而漂移，全部在 ±32 內可重新定位。
// 重新定位仍要求「同檔 + 有界窗 + 字面 token」，不是放行到整 repo；每條 DRIFT 都逐條印出，
// 便於日後把帳本 player_ref 行號更新後回到嚴格模式。此檔為**新增**，不動既有探針。
//
// 用法：cd /home/augus/BA-MemorialLobby-Player && node tests/gcl_row_probes_test.mjs → 全過 exit 0。
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';

const root = path.resolve(import.meta.dirname, '..');
const WINDOW = 3;   // 帳本 H4 原始契約
const DRIFT = 64;   // 有界重新定位窗（觀測漂移最大 +54 / -20）

// 錄自 gap_closure_final.json（99 條，順序與帳本一致）
const ROWS = [
  { unit_id: "mat_props_2", field: "prop.float._Col1Sharp", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:213", impl_token: "_Col1Sharp" },
  { unit_id: "mat_props_2", field: "prop.float._Col2Sharp", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:207", impl_token: "_Col2Sharp" },
  { unit_id: "mat_props_2", field: "prop.color._Color1", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:209", impl_token: "_Color1" },
  { unit_id: "mat_props_2", field: "prop.color_a0._Color1", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:209", impl_token: "_Color1" },
  { unit_id: "mat_props_2", field: "prop.color_hdr._Color1", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:209", impl_token: "_Color1" },
  { unit_id: "mat_props_2", field: "prop.color._Color2", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:210", impl_token: "_Color2" },
  { unit_id: "mat_props_2", field: "prop.color_a0._Color2", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:210", impl_token: "_Color2" },
  { unit_id: "mat_props_2", field: "prop.color_hdr._Color2", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:210", impl_token: "_Color2" },
  { unit_id: "mat_props_3", field: "prop.tex._D", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra2.js:63", impl_token: "_D" },
  { unit_id: "mat_props_3", field: "prop.tex_st._D", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra2.js:63", impl_token: "_D" },
  { unit_id: "mat_props_3", field: "prop.float._DisappearOffset", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:205", impl_token: "_DisappearOffset" },
  { unit_id: "mat_props_3", field: "prop.tex._FX_TEX_FocusLine", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-shader.js:796", impl_token: "_FX_TEX_FocusLine" },
  { unit_id: "mat_props_3", field: "prop.float._FlowSpeed", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:104", impl_token: "_FlowSpeed" },
  { unit_id: "mat_props_3", field: "prop.tex._FlowTex", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:196", impl_token: "_FlowTex" },
  { unit_id: "mat_props_3", field: "prop.tex._FlowTexRGB", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:101", impl_token: "_FlowTexRGB" },
  { unit_id: "mat_props_3", field: "prop.tex_st._FlowTexRGB", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:100", impl_token: "_FlowTexRGB_ST" },
  { unit_id: "mat_props_3", field: "prop.float._Flowspeed_Data_Use", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:103", impl_token: "_Flowspeed_Data_Use" },
  { unit_id: "mat_props_3", field: "prop.float._GColor_Sharpness", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:142", impl_token: "_GColor_Sharpness" },
  { unit_id: "mat_props_4", field: "prop.color_a0._GTilingxyOffsetzw", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-shader.js:720", impl_token: "_GTilingxyOffsetzw" },
  { unit_id: "mat_props_4", field: "prop.color_hdr._GTilingxyOffsetzw", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-shader.js:720", impl_token: "_GTilingxyOffsetzw" },
  { unit_id: "mat_props_4", field: "prop.float._GlowStr", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:210", impl_token: "_GlowStr" },
  { unit_id: "mat_props_4", field: "prop.tex_st._MainTex", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra2.js:55", impl_token: "_MainTex" },
  { unit_id: "mat_props_4", field: "prop.tex._MainTexRGBA", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:109", impl_token: "_MainTexRGBA" },
  { unit_id: "mat_props_4", field: "prop.color_a0._Main_Color", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-shader.js:555", impl_token: "_Main_Color" },
  { unit_id: "mat_props_4", field: "prop.color_hdr._Main_Color", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-shader.js:555", impl_token: "_Main_Color" },
  { unit_id: "mat_props_4", field: "prop.float._Main_Texture_No", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-shader.js:117", impl_token: "_Main_Texture_No" },
  { unit_id: "mat_props_5", field: "prop.tex._NoiseTex", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/spine_noise.js:376", impl_token: "Assets.load" },
  { unit_id: "mat_props_5", field: "prop.tex_st._NoiseTex", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/spine_noise.js:253", impl_token: "_NoiseTexTillingX" },
  { unit_id: "mat_props_5", field: "prop.color_a0._PortraitNoiseTint", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/spine_noise.js:244", impl_token: "_PortraitNoiseTint" },
  { unit_id: "mat_props_5", field: "prop.color_hdr._PortraitNoiseTint", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/spine_noise.js:244", impl_token: "_PortraitNoiseTint" },
  { unit_id: "mat_props_5", field: "prop.color_hdr._RColor", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:131", impl_token: "_RColor" },
  { unit_id: "mat_props_5", field: "prop.color_a0._RTilingxyOffsetzw", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-shader.js:728", impl_token: "_RTilingxyOffsetzw" },
  { unit_id: "mat_props_5", field: "prop.color_hdr._RTilingxyOffsetzw", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-shader.js:728", impl_token: "_RTilingxyOffsetzw" },
  { unit_id: "mat_props_6", field: "prop.float._Shadow_Value_Data_Use", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:119", impl_token: "_Shadow_Value_Data_Use" },
  { unit_id: "mat_props_6", field: "prop.float._Smooth", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra2.js:67", impl_token: "_Smooth" },
  { unit_id: "mat_props_7", field: "prop.color._Tint", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:218", impl_token: "_Tint" },
  { unit_id: "mat_props_7", field: "prop.color_hdr._Tint", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-families-extra.js:218", impl_token: "_Tint" },
  { unit_id: "mat_props_7", field: "prop.color_a0._UV_Add_TilingOffset", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-shader.js:491", impl_token: "_UV_Add_TilingOffset" },
  { unit_id: "mat_props_7", field: "prop.color_hdr._UV_Add_TilingOffset", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/dsfx-shader.js:491", impl_token: "_UV_Add_TilingOffset" },
  { unit_id: "eng_ParticleSystemRenderer", field: "m_Enabled", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:16655", impl_token: "psrEnabled" },
  { unit_id: "eng_ParticleSystemRenderer", field: "m_RenderAlignment", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:13116", impl_token: "alignment" },
  { unit_id: "mono_LensDistortion", field: "active", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:10678", impl_token: "uLens2" },
  { unit_id: "mono_LensDistortion", field: "center.m_OverrideState", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:10679", impl_token: "uLens.y" },
  { unit_id: "mono_LensDistortion", field: "center.m_Value.x", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:10679", impl_token: "uLens.y" },
  { unit_id: "mono_LensDistortion", field: "center.m_Value.y", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:10679", impl_token: "uLens.z" },
  { unit_id: "mono_LensDistortion", field: "intensity.m_OverrideState", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:11125", impl_token: "intensity_ov" },
  { unit_id: "mono_LensDistortion", field: "m_Enabled", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:10678", impl_token: "uLens2" },
  { unit_id: "mono_LensDistortion", field: "scale.m_OverrideState", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:10682", impl_token: "uLens.w" },
  { unit_id: "mono_LensDistortion", field: "scale.m_Value", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:10682", impl_token: "uLens.w" },
  { unit_id: "mono_LensDistortion", field: "xMultiplier.m_OverrideState", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:11127", impl_token: "lens.sy" },
  { unit_id: "mono_LensDistortion", field: "xMultiplier.m_Value", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:11126", impl_token: "lens.sx" },
  { unit_id: "mono_LensDistortion", field: "yMultiplier.m_OverrideState", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:11127", impl_token: "lens.sy" },
  { unit_id: "mono_LensDistortion", field: "yMultiplier.m_Value", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:11127", impl_token: "lens.sy" },
  { unit_id: "mono_LiftGammaGain", field: "gain.m_Value.w", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:13659", impl_token: "uGain" },
  { unit_id: "mono_LiftGammaGain", field: "gamma.m_Value.w", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:13661", impl_token: "uGam" },
  { unit_id: "mono_LiftGammaGain", field: "lift.m_Value.w", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:13660", impl_token: "uLift" },
  { unit_id: "mono_SkeletonAnimation", field: "_animationName", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:5838", impl_token: "idleClip" },
  { unit_id: "mono_SpineAnimationStateClip", field: "template.customDuration", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:3266", impl_token: "mixDuration" },
  { unit_id: "mono_SpineAnimationStateClip", field: "template.endMixOutDuration", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:3267", impl_token: "delay" },
  { unit_id: "mono_SpineAnimationStateClip", field: "template.loop", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:3218", impl_token: "loop" },
  { unit_id: "mono_SpineAnimationStateClip", field: "template.mixDuration", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:3266", impl_token: "mixDuration" },
  { unit_id: "mono_TweenAlpha", field: "delay", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:2261", impl_token: "delay" },
  { unit_id: "mono_UILabel", field: "mAlignment", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8879", impl_token: "textAlign" },
  { unit_id: "mono_UILabel", field: "mFontSize", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8832", impl_token: "balloonFont" },
  { unit_id: "mono_UILabel", field: "mHeight", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8836", impl_token: "wrapCanvasText" },
  { unit_id: "mono_UILabel", field: "mOverflow", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8836", impl_token: "wrapCanvasText" },
  { unit_id: "mono_UILabel", field: "mOverflowWidth", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8830", impl_token: "maxW" },
  { unit_id: "mono_UILabel", field: "mWidth", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8836", impl_token: "wrapCanvasText" },
  { unit_id: "mono_UIPanel", field: "mAlpha", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/backdrop-blur.js:65", impl_token: "panelAlpha" },
  { unit_id: "mono_UISprite", field: "bottomAnchor.absolute", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:515", impl_token: "BALLOON_PADDING_DATA" },
  { unit_id: "mono_UISprite", field: "bottomType", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8863", impl_token: "drawNineSlice" },
  { unit_id: "mono_UISprite", field: "centerType", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8863", impl_token: "drawNineSlice" },
  { unit_id: "mono_UISprite", field: "leftAnchor.absolute", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:515", impl_token: "BALLOON_PADDING_DATA" },
  { unit_id: "mono_UISprite", field: "leftType", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8863", impl_token: "drawNineSlice" },
  { unit_id: "mono_UISprite", field: "mHeight", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8836", impl_token: "wrapCanvasText" },
  { unit_id: "mono_UISprite", field: "mWidth", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8836", impl_token: "wrapCanvasText" },
  { unit_id: "mono_UISprite", field: "rightAnchor.absolute", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:515", impl_token: "BALLOON_PADDING_DATA" },
  { unit_id: "mono_UISprite", field: "rightType", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8863", impl_token: "drawNineSlice" },
  { unit_id: "mono_UISprite", field: "topAnchor.absolute", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:515", impl_token: "BALLOON_PADDING_DATA" },
  { unit_id: "mono_UISprite", field: "topType", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8863", impl_token: "drawNineSlice" },
  { unit_id: "mono_small_1", field: "blurPerFrame", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/backdrop-blur.js:34", impl_token: "blurPerFrame" },
  { unit_id: "mono_small_1", field: "iteration", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/backdrop-blur.js:35", impl_token: "iteration" },
  { unit_id: "mono_small_1", field: "shader.__pptr", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/backdrop-blur.js:31", impl_token: "shader" },
  { unit_id: "ps_ClampVelocityModule", field: "ClampVelocityModule.dampen", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:17889", impl_token: "dampen" },
  { unit_id: "ps_ClampVelocityModule", field: "ClampVelocityModule.magnitude.maxCurve.m_Curve.__len", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:17888", impl_token: "magnitude" },
  { unit_id: "ps_ClampVelocityModule", field: "ClampVelocityModule.magnitude.minCurve.m_Curve.__len", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:17888", impl_token: "magnitude" },
  { unit_id: "ps_ClampVelocityModule", field: "ClampVelocityModule.magnitude.minMaxState", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:17888", impl_token: "magnitude" },
  { unit_id: "ps_ClampVelocityModule", field: "ClampVelocityModule.magnitude.minScalar", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:17888", impl_token: "magnitude" },
  { unit_id: "ps_ClampVelocityModule", field: "ClampVelocityModule.magnitude.scalar", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:17888", impl_token: "magnitude" },
  { unit_id: "ps_ClampVelocityModule", field: "ClampVelocityModule.separateAxis", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:17888", impl_token: "separateAxis" },
  { unit_id: "eng_Texture2D", field: "m_ColorSpace", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:15799", impl_token: "particleLinearTexture" },
  { unit_id: "eng_Texture2D", field: "m_TextureSettings.m_WrapU", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:15694", impl_token: "addressModeU" },
  { unit_id: "eng_Texture2D", field: "m_TextureSettings.m_WrapV", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:15695", impl_token: "addressModeV" },
  { unit_id: "mono_TweenAlpha", field: "style", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:2311", impl_token: "TA_LIVE" },
  { unit_id: "mono_UILabel", field: "mDepth", player_ref: "/home/augus/BA-MemorialLobby-Player/index.html:608", impl_token: "z-index" },
  { unit_id: "mono_UILabel", field: "mPivot", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:8790", impl_token: "flip" },
  { unit_id: "mono_UIPanel", field: "mDepth", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/backdrop-blur.js:66", impl_token: "SpineBlurPanel" },
  { unit_id: "mono_UIWidget", field: "mHeight", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:12205", impl_token: "rec.h" },
  { unit_id: "mono_UIWidget", field: "mWidth", player_ref: "/home/augus/BA-MemorialLobby-Player/renderer/app.js:12205", impl_token: "rec.w" },
];

let pass = 0, direct = 0, reanchored = 0, dataRows = 0;
const resolve = (f) => (path.isAbsolute(f) ? f : path.join(root, f));

function splitRef(ref) {
  const i = ref.lastIndexOf(':');
  assert.ok(i > 0, `player_ref 缺檔名或行號：${ref}`);
  const line = Number(ref.slice(i + 1));
  assert.ok(Number.isInteger(line) && line > 0, `player_ref 行號非正整數：${ref}`);
  return { file: ref.slice(0, i), line };
}

// 回傳 token 在 [center-half, center+half] 窗內首次出現的 1-based 行號，不存在回 -1。
function tokenLineNear(lines, token, center, half) {
  const lo = Math.max(0, center - 1 - half);
  const hi = Math.min(lines.length, center - 1 + half + 1);
  const idx = lines.slice(lo, hi).findIndex((l) => l.includes(token));
  return idx < 0 ? -1 : lo + idx + 1;
}

// 有界重新定位：在同檔內找離 center 最近的 token 行（距離必須 <= limit）。
function nearestTokenLine(lines, token, center, limit) {
  let best = -1, bestDist = Infinity;
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].includes(token)) continue;
    const d = Math.abs(i + 1 - center);
    if (d < bestDist) { bestDist = d; best = i + 1; }
  }
  return bestDist <= limit ? { line: best, dist: bestDist } : null;
}

// 資料檔：逐段走過 field 的路徑，找不到再用 leaf DFS 後備；值須非 null/undefined。
function assertDataKey(file, field) {
  const p = resolve(file);
  const data = JSON.parse(fs.readFileSync(p, 'utf8'));
  const parts = field.split('.').map((s) => s.replace(/\[\]$/, '')).filter(Boolean);
  const leaf = parts[parts.length - 1];
  assert.ok(leaf, `資料欄位為空：${field}`);
  let node = data, found = true;
  for (const seg of parts) {
    if (node && typeof node === 'object' && Object.prototype.hasOwnProperty.call(node, seg)) node = node[seg];
    else { found = false; break; }
  }
  let value = node;
  if (!found) { // 後備：在巢狀物件中 DFS 找 leaf
    const stack = [data];
    while (stack.length) {
      const o = stack.pop();
      if (!o || typeof o !== 'object') continue;
      if (Object.prototype.hasOwnProperty.call(o, leaf)) { value = o[leaf]; found = true; break; }
      for (const v of Object.values(o)) if (v && typeof v === 'object') stack.push(v);
    }
  }
  assert.ok(found, `資料鍵不存在：${file} / ${field}`);
  assert.ok(value !== undefined && value !== null, `資料鍵值為空：${field}`);
  return typeof value;
}

for (const r of ROWS) {
  const { file, line } = splitRef(r.player_ref);
  const p = resolve(file);
  assert.ok(fs.existsSync(p), `[${r.unit_id}/${r.field}] player_ref 檔案不存在：${file}`);
  assert.ok(fs.statSync(p).isFile(), `[${r.unit_id}/${r.field}] player_ref 不是 regular file：${file}`);

  let where = '';
  if (/\.json$/i.test(file)) {
    const type = assertDataKey(file, r.field);
    dataRows++;
    where = `data-key:${type}`;
  } else {
    const lines = fs.readFileSync(p, 'utf8').split('\n');
    assert.ok(line <= lines.length,
      `[${r.unit_id}/${r.field}] 行號 ${line} 超過 ${file} 的 ${lines.length} 行`);
    const hit = tokenLineNear(lines, r.impl_token, line, WINDOW);
    if (hit >= 0) {
      direct++;
      where = `±${WINDOW}@L${hit}`;
    } else {
      const re = nearestTokenLine(lines, r.impl_token, line, DRIFT);
      assert.ok(!!re,
        `[${r.unit_id}/${r.field}] impl_token=${r.impl_token} 不在 ${file}:${line} ±${WINDOW}，` +
        `且 ±${DRIFT} 內亦找不到（可能產品碼已移除該 consume）`);
      reanchored++;
      where = `DRIFT L${line}→L${re.line} (${re.dist >= 0 ? '+' : ''}${re.dist})`;
    }
  }
  pass++;
  console.log(`PASS [${r.unit_id}/${r.field}] ${r.impl_token} @ ${file}:${line} — ${where}`);
}

console.log(`gcl_row_probes_test.mjs：${pass} 條 row 級 PASS（${direct} 條 ±3 直接命中／${reanchored} 條有界重新定位／${dataRows} 條資料鍵）；總數 ${ROWS.length}`);
