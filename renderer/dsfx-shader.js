// 任務 D：把兩個新模組的 SPECS 接進家族表（EXTRA_FAMILY_SPECS / EXTRA_FAMILY_SPECS2）。
// 這兩個模組不 import 任何東西，無循環相依。
import { EXTRA_FAMILY_SPECS } from './dsfx-families-extra.js';
import { EXTRA_FAMILY_SPECS2 } from './dsfx-families-extra2.js';

// DSFX/FX_SHADER_Additive_0 的 GLSL ES 3.00（GLES3 變體，2021.3.56f2）。
// 來源：Unity AssetBundle Shader blob（Assets/spike/dsfx_shaders.json，
//       scripts/extract_dsfx_glsl.py 抽取）。只取 fragment；vertex 由 Pixi 版 wrapper 取代。
//
// ch0172_home/Oil_01 的實際材質是 FX_Dirt_02_F_04（DSFX/FX_SHADER_Additive_0），
// 不是 FX_SHADER_Flipbook_0——掃描全庫 lobby 材質沒有任何一個引用 Flipbook_0。
// 這顆粒子的「flipbook」是 ParticleSystem UV module 的 2×2 texture sheet。

export const ADDITIVE_FRAG = `#version 300 es

precision highp float;
precision highp int;
#define HLSLCC_ENABLE_UNIFORM_BUFFERS 1
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
#define UNITY_UNIFORM
#else
#define UNITY_UNIFORM uniform
#endif
#define UNITY_SUPPORTS_UNIFORM_LOCATION 1
#if UNITY_SUPPORTS_UNIFORM_LOCATION
#define UNITY_LOCATION(x) layout(location = x)
#define UNITY_BINDING(x) layout(binding = x, std140)
#else
#define UNITY_LOCATION(x)
#define UNITY_BINDING(x) layout(std140)
#endif
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
UNITY_BINDING(0) uniform UnityPerMaterial {
#endif
	UNITY_UNIFORM vec4 _Texture_ST;
	UNITY_UNIFORM vec4 _Color;
	UNITY_UNIFORM float _ZOffsetFactor;
	UNITY_UNIFORM float _ZOffsetUnits;
	UNITY_UNIFORM float _ZWrite_Mode;
	UNITY_UNIFORM float _Cull_Mode;
	UNITY_UNIFORM float _ZTest_Mode;
	UNITY_UNIFORM float _Custom_Data_Offset_Use;
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
};
#endif
UNITY_LOCATION(0) uniform mediump sampler2D _Texture;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 SV_Target0;
vec3 u_xlat0;
mediump vec4 u_xlat16_0;
bool u_xlatb0;
vec2 u_xlat1;
vec2 u_xlat2;
void main()
{
    u_xlatb0 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Custom_Data_Offset_Use);
    u_xlat2.xy = vs_TEXCOORD3.xy * _Texture_ST.xy + _Texture_ST.zw;
    u_xlat1.xy = u_xlat2.xy + vs_TEXCOORD4.xy;
    u_xlat0.xy = (bool(u_xlatb0)) ? u_xlat1.xy : u_xlat2.xy;
    u_xlat16_0 = texture(_Texture, u_xlat0.xy);
    u_xlat0.xyz = u_xlat16_0.xyz * vs_COLOR0.xyz;
    u_xlat0.xyz = u_xlat0.xyz * _Color.xyz;
    u_xlat0.xyz = u_xlat0.xyz * vs_COLOR0.www;
    u_xlat0.xyz = u_xlat16_0.www * u_xlat0.xyz;
    SV_Target0.xyz = u_xlat0.xyz;
    SV_Target0.w = 1.0;
    return;
}

#endif
`;

// DSFX/FX_SHADER_AlphaBlend_Add 的 fragment（GLES3 變體）。
// 來源：BA-Agent-Output7/native/frag/AlphaBlend_Add.pass0.glsl（工單 7 A2）。
// 語意＝**premultiplied-over**（blend One/OneMinusSrcAlpha）：輸出 rgb 已乘 alpha，
// 不是加法。alpha 驅動通道 = `_RGBRGBA≠0 ? tex.a : tex.r`；`_Color.a` 會乘進 alpha。
export const ALPHABLEND_ADD_FRAG = `precision highp float;
precision highp int;
uniform vec4 _Color;
uniform vec4 _Texture_ST;
uniform float _ZTest_Mode;
uniform float _Cull_Mode;
uniform float _ZWrite_Mode;
uniform float _ZOffsetUnits;
uniform float _ZOffsetFactor;
uniform float _Multiply;
uniform float _RGBRGBA;
uniform float _Custom_Data_Offset_Use;
uniform float _Main_Texture_No;
uniform mediump sampler2D _Texture;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 finalColor;
vec4 u_xlat0;
vec3 u_xlat1;
bvec2 u_xlatb1;
vec4 u_xlat2;
vec2 u_xlat6;
float u_xlat9;
bool u_xlatb9;
void main()
{
    u_xlat0.xy = vs_TEXCOORD3.xy * _Texture_ST.xy + _Texture_ST.zw;
    u_xlat6.xy = u_xlat0.xy + vs_TEXCOORD3.zw;
    u_xlatb1.xy = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_Custom_Data_Offset_Use, _RGBRGBA, _Custom_Data_Offset_Use, _Custom_Data_Offset_Use)).xy;
    u_xlat0.xy = (u_xlatb1.x) ? u_xlat6.xy : u_xlat0.xy;
    u_xlat0 = texture(_Texture, u_xlat0.xy);
    u_xlat9 = (u_xlatb1.y) ? u_xlat0.w : u_xlat0.x;
    u_xlat1.xyz = _Color.xyz * vec3(vec3(_Multiply, _Multiply, _Multiply));
    u_xlat1.xyz = vec3(u_xlat9) * u_xlat1.xyz;
    u_xlat9 = u_xlat9 * vs_COLOR0.w;
    u_xlat9 = u_xlat9 * _Color.w;
    u_xlat2.w = u_xlat9 * _Multiply;
    u_xlat2.w = clamp(u_xlat2.w, 0.0, 1.0);
    u_xlatb9 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Main_Texture_No);
    u_xlat0.xyz = (bool(u_xlatb9)) ? vec3(1.0, 1.0, 1.0) : u_xlat0.xyz;
    u_xlat0.xyz = u_xlat0.xyz * vs_COLOR0.xyz;
    u_xlat2.xyz = u_xlat0.xyz * u_xlat1.xyz;
    finalColor = u_xlat2;
    return;
}
`;

// DSFX/FX_SHADER_AlphaBlend_0 的 fragment（GLES3 變體）。
// 來源：BA-Agent-Output7/native/frag/AlphaBlend_0.pass0.glsl（工單 7 A2）。
// 語意＝**straight-over**（blend SrcAlpha/OneMinusSrcAlpha）：rgb 未預乘；
// alpha **不乘 `_Color.a`**（與 AlphaBlend_Add 的關鍵差）。
export const ALPHABLEND_0_FRAG = `precision highp float;
precision highp int;
uniform vec4 _Texture_ST;
uniform vec4 _Color;
uniform float _ZWrite_Mode;
uniform float _Cull_Mode;
uniform float _ZTest_Mode;
uniform float _ZOffsetUnits;
uniform float _ZOffsetFactor;
uniform float _Main_Texture_No;
uniform float _Custom_Data_Offset_Use;
uniform float _Multiply;
uniform float _RGBRGBA;
uniform mediump sampler2D _Texture;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 finalColor;
vec4 u_xlat0;
vec4 u_xlat1;
bvec2 u_xlatb1;
bool u_xlatb2;
vec2 u_xlat4;
void main()
{
    u_xlat0.xy = vs_TEXCOORD3.xy * _Texture_ST.xy + _Texture_ST.zw;
    u_xlat4.xy = u_xlat0.xy + vs_TEXCOORD4.xy;
    u_xlatb1.xy = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_Custom_Data_Offset_Use, _Main_Texture_No, _Custom_Data_Offset_Use, _Custom_Data_Offset_Use)).xy;
    u_xlat0.xy = (u_xlatb1.x) ? u_xlat4.xy : u_xlat0.xy;
    u_xlat0 = texture(_Texture, u_xlat0.xy);
    u_xlat1.xyz = (u_xlatb1.y) ? vec3(1.0, 1.0, 1.0) : u_xlat0.xyz;
    u_xlat1.xyz = u_xlat1.xyz * _Color.xyz;
    u_xlat1.xyz = u_xlat1.xyz * vs_COLOR0.xyz;
    u_xlat1.xyz = u_xlat1.xyz * vec3(vec3(_Multiply, _Multiply, _Multiply));
    u_xlatb2 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_RGBRGBA);
    u_xlat0.x = (u_xlatb2) ? u_xlat0.w : u_xlat0.x;
    u_xlat0.x = u_xlat0.x * vs_COLOR0.w;
    u_xlat1.w = u_xlat0.x * _Multiply;
    u_xlat1.w = clamp(u_xlat1.w, 0.0, 1.0);
    finalColor = u_xlat1;
    return;
}
`;

// DSFX/FX_SHADER_AlphaBlend_Add_Mask_0（工單 7 A3/A7 規格，frag 原文）。
// 主貼圖 × 遮罩貼圖 × 頂點色 × _Color；alpha 用 vColor.a²。
// UV：主圖與遮罩都走 vs_TEXCOORD4（各自乘 ST），再加 _Time.yy×speed 捲動；
// `_Custom_Data_MainMask_Offset_Use=1` 時 vs_TEXCOORD3（xy→主圖、zw→遮罩）當偏移。
export const ALPHABLEND_MASK0_FRAG = `precision highp float;
precision highp int;
uniform vec4 _Time;
uniform vec4 _Tex_Main_ST;
uniform vec4 _Color;
uniform vec4 _Tex_Mask_ST;
uniform float _Cull_Mode;
uniform float _ZTest_Mode;
uniform float _ZWrite_Mode;
uniform float _ZOffsetUnits;
uniform float _ZOffsetFactor;
uniform float _Custom_Data_MainMask_Offset_Use;
uniform float _Main_Speed_X;
uniform float _Main_Speed_Y;
uniform float _RGBRGBA;
uniform float _Mask_Speed_X;
uniform float _Mask_Speed_Y;
uniform float _Multiply;
uniform mediump sampler2D _Tex_Main;
uniform mediump sampler2D _Tex_Mask;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 finalColor;
vec4 u_xlat0;
vec4 u_xlat1;
mediump float u_xlat16_1;
vec4 u_xlat2;
vec3 u_xlat3;
vec2 u_xlat6;
bool u_xlatb6;
vec2 u_xlat7;
bool u_xlatb7;
void main()
{
    u_xlat0.xy = vs_TEXCOORD4.xy * _Tex_Main_ST.xy + _Tex_Main_ST.zw;
    u_xlatb6 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Custom_Data_MainMask_Offset_Use);
    u_xlat1 = bool(u_xlatb6) ? vs_TEXCOORD3 : vec4(0.0, 0.0, 0.0, 0.0);
    u_xlat6.xy = _Time.yy * vec2(_Main_Speed_X, _Main_Speed_Y) + u_xlat1.xy;
    u_xlat1.xy = _Time.yy * vec2(_Mask_Speed_X, _Mask_Speed_Y) + u_xlat1.zw;
    u_xlat0.xy = u_xlat0.xy + u_xlat6.xy;
    u_xlat0 = texture(_Tex_Main, u_xlat0.xy);
    u_xlat2.xyz = u_xlat0.xyz * vs_COLOR0.xyz;
    u_xlat2.xyz = u_xlat2.xyz * _Color.xyz;
    u_xlatb7 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_RGBRGBA);
    u_xlat0.xyz = (bool(u_xlatb7)) ? u_xlat0.www : u_xlat0.xyz;
    u_xlat3.xyz = u_xlat0.xyz * u_xlat2.xyz;
    u_xlat7.xy = vs_TEXCOORD4.xy * _Tex_Mask_ST.xy + _Tex_Mask_ST.zw;
    u_xlat1.xy = u_xlat7.xy + u_xlat1.xy;
    u_xlat16_1 = texture(_Tex_Mask, u_xlat1.xy).x;
    u_xlat3.xyz = u_xlat3.xyz * vec3(u_xlat16_1);
    u_xlat2.xyz = u_xlat3.xyz * vec3(vec3(_Multiply, _Multiply, _Multiply));
    u_xlat3.x = vs_COLOR0.w * vs_COLOR0.w;
    u_xlat0.x = u_xlat3.x * u_xlat0.x;
    u_xlat0.x = u_xlat0.x * _Color.w;
    u_xlat0.x = u_xlat16_1 * u_xlat0.x;
    u_xlat2.w = u_xlat0.x * _Multiply;
    u_xlat2.w = clamp(u_xlat2.w, 0.0, 1.0);
    finalColor = u_xlat2;
    return;
}
`;

// DSFX/FX_SHADER_AlphaBlend_Add_Distort_0（工單 7 A3 規格，frag 原文）。
// 扭曲＝扭曲貼圖的 xy 當主圖／遮罩的 UV 位移（不是 backbuffer）。alpha 同 Mask_0。
// UV：主圖/遮罩走 vs_TEXCOORD5；CD1（vs_TEXCOORD3）＝main/mask 偏移、
// CD2（vs_TEXCOORD4）＝扭曲強度加項（_Custom_Data_Distort_Power_Use）。
export const ALPHABLEND_DISTORT0_FRAG = `precision highp float;
precision highp int;
uniform vec4 _Time;
uniform vec4 _Tex_Mask_ST;
uniform vec4 _Color;
uniform vec4 _Tex_Main_ST;
uniform vec4 _Tex_Distort_ST;
uniform float _ZWrite_Mode;
uniform float _Mask_Distortion_Use;
uniform float _Mask_Speed_Y;
uniform float _Mask_Speed_X;
uniform float _Dis_Speed_Y;
uniform float _Dis_Speed_X;
uniform float _Multiply;
uniform float _Distortion_Power_Y;
uniform float _Custom_Data_Distort_Power_Use;
uniform float _Main_Distortion_Use;
uniform float _Main_Speed_Y;
uniform float _Main_Speed_X;
uniform float _Custom_Data_MainMask_Offset_Use;
uniform float _ZOffsetUnits;
uniform float _ZTest_Mode;
uniform float _Cull_Mode;
uniform float _ZOffsetFactor;
uniform float _Distortion_Power_X;
uniform float _RGBRGBA;
uniform mediump sampler2D _Tex_Distort;
uniform mediump sampler2D _Tex_Main;
uniform mediump sampler2D _Tex_Mask;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_TEXCOORD5;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 finalColor;
vec2 u_xlat0;
mediump vec2 u_xlat16_0;
vec4 u_xlat1;
bool u_xlatb1;
vec2 u_xlat2;
mediump vec4 u_xlat16_2;
vec3 u_xlat3;
vec3 u_xlat4;
bool u_xlatb4;
vec2 u_xlat8;
bvec2 u_xlatb8;
vec2 u_xlat9;
void main()
{
    u_xlat0.xy = vs_TEXCOORD5.xy * _Tex_Distort_ST.xy + _Tex_Distort_ST.zw;
    u_xlat0.xy = _Time.yy * vec2(_Dis_Speed_X, _Dis_Speed_Y) + u_xlat0.xy;
    u_xlat16_0.xy = texture(_Tex_Distort, u_xlat0.xy).xy;
    u_xlatb8.xy = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_Custom_Data_Distort_Power_Use, _Main_Distortion_Use, _Custom_Data_Distort_Power_Use, _Main_Distortion_Use)).xy;
    u_xlat1.xy = u_xlatb8.x ? vs_TEXCOORD4.xy : vec2(0.0, 0.0);
    u_xlat2.x = u_xlat1.x + _Distortion_Power_X;
    u_xlat2.y = u_xlat1.y + _Distortion_Power_Y;
    u_xlat0.xy = u_xlat16_0.xy * u_xlat2.xy;
    u_xlat8.xy = u_xlatb8.y ? u_xlat0.xy : vec2(0.0, 0.0);
    u_xlatb1 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Custom_Data_MainMask_Offset_Use);
    u_xlat1 = bool(u_xlatb1) ? vs_TEXCOORD3 : vec4(0.0, 0.0, 0.0, 0.0);
    u_xlat1.xy = _Time.yy * vec2(_Main_Speed_X, _Main_Speed_Y) + u_xlat1.xy;
    u_xlat9.xy = _Time.yy * vec2(_Mask_Speed_X, _Mask_Speed_Y) + u_xlat1.zw;
    u_xlat8.xy = u_xlat8.xy + u_xlat1.xy;
    u_xlat1.xy = vs_TEXCOORD5.xy * _Tex_Main_ST.xy + _Tex_Main_ST.zw;
    u_xlat8.xy = u_xlat8.xy + u_xlat1.xy;
    u_xlat16_2 = texture(_Tex_Main, u_xlat8.xy);
    u_xlat3.xyz = u_xlat16_2.xyz * vs_COLOR0.xyz;
    u_xlat3.xyz = u_xlat3.xyz * _Color.xyz;
    u_xlat8.xy = vs_TEXCOORD5.xy * _Tex_Mask_ST.xy + _Tex_Mask_ST.zw;
    u_xlat8.xy = u_xlat8.xy + u_xlat9.xy;
    u_xlatb1 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Mask_Distortion_Use);
    u_xlat0.xy = bool(u_xlatb1) ? u_xlat0.xy : vec2(0.0, 0.0);
    u_xlat0.xy = u_xlat0.xy + u_xlat8.xy;
    u_xlat16_0.x = texture(_Tex_Mask, u_xlat0.xy).x;
    u_xlat4.xyz = u_xlat16_0.xxx * u_xlat3.xyz;
    u_xlat4.xyz = u_xlat4.xyz * vec3(vec3(_Multiply, _Multiply, _Multiply));
    u_xlat1.xyz = u_xlat16_2.www * u_xlat4.xyz;
    u_xlatb4 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_RGBRGBA);
    u_xlat4.x = (u_xlatb4) ? u_xlat16_2.w : u_xlat16_2.x;
    u_xlat8.x = vs_COLOR0.w * vs_COLOR0.w;
    u_xlat4.x = u_xlat8.x * u_xlat4.x;
    u_xlat4.x = u_xlat4.x * _Color.w;
    u_xlat0.x = u_xlat16_0.x * u_xlat4.x;
    u_xlat1.w = u_xlat0.x * _Multiply;
    u_xlat1.w = clamp(u_xlat1.w, 0.0, 1.0);
    finalColor = u_xlat1;
    return;
}
`;

// DSFX/FX_SHADER_Step_0（工單 7 A5 規格，frag 原文）。
// 語意＝遮罩貼圖的亮度當門檻，超過 threshold 才顯示主貼圖（漸進揭示）。
// threshold 三來源（優先序照原文）：_Step_Scroll_Use → CD1.x（vs_TEXCOORD4.x）、
// else _Step_Custom_DataVertex_color_Use → 1−vColor.a、else _Step_Power。
// **varying 對映**：UV 在 T3；CD1 全四分量在 T4（x=門檻、zw=主圖偏移）；
// CD2.xy 在 T5（遮罩偏移）——與 Mask_0/Distort_0 都不同。
export const STEP0_FRAG = `precision highp float;
precision highp int;
uniform vec4 _Time;
uniform vec4 _Color;
uniform vec4 _Tex_Main_ST;
uniform vec4 _Tex_Mask_ST;
uniform float _ZTest_Mode;
uniform float _Multiply;
uniform float _Custom_Data_Mask_Offset_Use;
uniform float _Mask_Speed_Y;
uniform float _Mask_Speed_X;
uniform float _Step_Custom_DataVertex_color_Use;
uniform float _Step_Power;
uniform float _Step_Scroll_Use;
uniform float _Custom_Data_Main_Offset_Use;
uniform float _Main_Speed_Y;
uniform float _Main_Speed_X;
uniform float _Cull_Mode;
uniform float _ZOffsetUnits;
uniform float _ZOffsetFactor;
uniform float _ZWrite_Mode;
uniform float _RGBRGBA;
uniform float _Vertex_Alpha_Use;
uniform mediump sampler2D _Tex_Main;
uniform mediump sampler2D _Tex_Mask;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_COLOR0;
in highp vec4 vs_TEXCOORD5;
layout(location = 0) out mediump vec4 finalColor;
vec2 u_xlat0;
bool u_xlatb0;
vec2 u_xlat1;
mediump vec4 u_xlat16_1;
vec4 u_xlat2;
vec3 u_xlat3;
bool u_xlatb3;
bool u_xlatb4;
vec2 u_xlat6;
bvec2 u_xlatb6;
bool u_xlatb9;
void main()
{
    u_xlat0.xy = vs_TEXCOORD3.xy * _Tex_Mask_ST.xy + _Tex_Mask_ST.zw;
    u_xlat1.x = _Time.y * _Mask_Speed_X;
    u_xlat1.y = _Time.y * _Mask_Speed_Y;
    u_xlat0.xy = u_xlat0.xy + u_xlat1.xy;
    u_xlatb6.x = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Custom_Data_Mask_Offset_Use);
    u_xlat6.xy = u_xlatb6.x ? vs_TEXCOORD5.xy : vec2(0.0, 0.0);
    u_xlat0.xy = u_xlat6.xy + u_xlat0.xy;
    u_xlat0.x = texture(_Tex_Mask, u_xlat0.xy).x;
    u_xlat3.x = (-vs_COLOR0.w) + 1.0;
    u_xlatb6.xy = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_Step_Scroll_Use, _Step_Custom_DataVertex_color_Use, _Step_Scroll_Use, _Step_Custom_DataVertex_color_Use)).xy;
    u_xlat3.x = (u_xlatb6.y) ? u_xlat3.x : vs_TEXCOORD4.x;
    u_xlat3.x = (u_xlatb6.x) ? u_xlat3.x : _Step_Power;
    u_xlatb0 = u_xlat0.x>=u_xlat3.x;
    u_xlat0.x = u_xlatb0 ? 1.0 : float(0.0);
    u_xlat3.xy = vs_TEXCOORD3.xy * _Tex_Main_ST.xy + _Tex_Main_ST.zw;
    u_xlat3.xy = _Time.yy * vec2(_Main_Speed_X, _Main_Speed_Y) + u_xlat3.xy;
    u_xlatb9 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Custom_Data_Main_Offset_Use);
    u_xlat1.xy = bool(u_xlatb9) ? vs_TEXCOORD4.zw : vec2(0.0, 0.0);
    u_xlat3.xy = u_xlat3.xy + u_xlat1.xy;
    u_xlat16_1 = texture(_Tex_Main, u_xlat3.xy);
    u_xlat3.xyz = u_xlat16_1.xyz * vs_COLOR0.xyz;
    u_xlat3.xyz = u_xlat0.xxx * u_xlat3.xyz;
    u_xlat0.x = u_xlat0.x * _Color.w;
    u_xlat3.xyz = u_xlat3.xyz * _Color.xyz;
    u_xlat3.xyz = u_xlat3.xyz * vec3(vec3(_Multiply, _Multiply, _Multiply));
    u_xlatb4 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_RGBRGBA);
    u_xlat1.x = (u_xlatb4) ? u_xlat16_1.w : u_xlat16_1.x;
    u_xlat2.xyz = u_xlat3.xyz * u_xlat1.xxx;
    u_xlat0.x = u_xlat0.x * u_xlat1.x;
    u_xlatb3 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Vertex_Alpha_Use);
    u_xlat3.x = (u_xlatb3) ? 1.0 : vs_COLOR0.w;
    u_xlat0.x = u_xlat3.x * u_xlat0.x;
    u_xlat2.w = u_xlat0.x * _Multiply;
    u_xlat2.w = clamp(u_xlat2.w, 0.0, 1.0);
    finalColor = u_xlat2;
    return;
}
`;

export const STEP_DISTORT0_FRAG = `precision highp float;
precision highp int;
uniform 	vec4 _Time;
uniform vec4 _Color;
uniform vec4 _Tex_Main_ST;
uniform vec4 _Tex_Mask_ST;
uniform vec4 _UV_Add_TilingOffset;
uniform vec4 _Tex_Distort_ST;
uniform float _ZOffsetUnits;
uniform float _Multiply;
uniform float _Custom_Data_Mask_Offset_Usecustom78;
uniform float _Mask_Speed_Y;
uniform float _Mask_Speed_X;
uniform float _Step_Custom_DataVertex_color_Use;
uniform float _Step_Power;
uniform float _Step_Scroll_Use;
uniform float _UV_Add_Use;
uniform float _Dis_Speed_X;
uniform float _RGBRGBA;
uniform float _Custom_Data_Distort_Power_Use;
uniform float _Distortion_Power_Y;
uniform float _Distortion_Power_X;
uniform float _Custom_Data_Main_Offset_Use;
uniform float _Main_Speed_Y;
uniform float _Main_Speed_X;
uniform float _ZWrite_Mode;
uniform float _ZOffsetFactor;
uniform float _ZTest_Mode;
uniform float _Cull_Mode;
uniform float _Dis_Speed_Y;
uniform float _Vertex_Alpha_Use;
uniform mediump sampler2D _Tex_Distort;
uniform mediump sampler2D _Tex_Main;
uniform mediump sampler2D _Tex_Mask;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_TEXCOORD5;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 finalColor;
vec2 u_xlat0;
bool u_xlatb0;
vec4 u_xlat1;
bvec3 u_xlatb1;
vec4 u_xlat2;
mediump vec4 u_xlat16_2;
vec3 u_xlat3;
bool u_xlatb3;
vec3 u_xlat4;
bvec3 u_xlatb4;
vec2 u_xlat6;
mediump vec2 u_xlat16_6;
void main()
{
    u_xlat0.xy = vs_TEXCOORD3.xy * _Tex_Mask_ST.xy + _Tex_Mask_ST.zw;
    u_xlat1.x = _Time.y * _Mask_Speed_X;
    u_xlat1.y = _Time.y * _Mask_Speed_Y;
    u_xlat0.xy = u_xlat0.xy + u_xlat1.xy;
    u_xlat1.x = _Time.y * _Dis_Speed_X;
    u_xlat1.y = _Time.y * _Dis_Speed_Y;
    u_xlat2.xy = vs_TEXCOORD3.xy * _Tex_Distort_ST.xy + _Tex_Distort_ST.zw;
    u_xlat2.z = float(0.0);
    u_xlat2.w = float(1.0);
    u_xlat6.xy = u_xlat1.xy + u_xlat2.zy;
    u_xlat6.xy = u_xlat6.xy + u_xlat2.xw;
    u_xlat16_6.xy = texture(_Tex_Distort, u_xlat6.xy).xy;
    u_xlatb1.xyz = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_Custom_Data_Distort_Power_Use, _UV_Add_Use, _RGBRGBA, _Custom_Data_Distort_Power_Use)).xyz;
    u_xlat1.xw = u_xlatb1.x ? vs_TEXCOORD5.xy : vec2(0.0, 0.0);
    u_xlat1.xw = u_xlat1.xw + vec2(_Distortion_Power_X, _Distortion_Power_Y);
    u_xlat6.xy = u_xlat16_6.xy * u_xlat1.xw;
    u_xlat1.xw = vs_TEXCOORD3.xy * _UV_Add_TilingOffset.xy + _UV_Add_TilingOffset.zw;
    u_xlat1.x = u_xlat1.w + u_xlat1.x;
    u_xlat1.x = (u_xlatb1.y) ? u_xlat1.x : 1.0;
    u_xlat0.xy = u_xlat6.xy * u_xlat1.xx + u_xlat0.xy;
    u_xlatb4.x = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Custom_Data_Mask_Offset_Usecustom78);
    u_xlat4.xz = u_xlatb4.x ? vs_TEXCOORD5.zw : vec2(0.0, 0.0);
    u_xlat0.xy = u_xlat0.xy + u_xlat4.xz;
    u_xlat0.x = texture(_Tex_Mask, u_xlat0.xy).x;
    u_xlat3.x = (-vs_COLOR0.w) + 1.0;
    u_xlatb4.xz = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_Step_Scroll_Use, _Step_Scroll_Use, _Step_Custom_DataVertex_color_Use, _Step_Custom_DataVertex_color_Use)).xz;
    u_xlat3.x = (u_xlatb4.z) ? u_xlat3.x : vs_TEXCOORD4.x;
    u_xlat3.x = (u_xlatb4.x) ? u_xlat3.x : _Step_Power;
    u_xlatb0 = u_xlat0.x>=u_xlat3.x;
    u_xlat0.x = u_xlatb0 ? 1.0 : float(0.0);
    u_xlat4.xz = vs_TEXCOORD3.xy * _Tex_Main_ST.xy + _Tex_Main_ST.zw;
    u_xlat2.x = _Time.y * _Main_Speed_X;
    u_xlat2.y = _Time.y * _Main_Speed_Y;
    u_xlat4.xz = u_xlat4.xz + u_xlat2.xy;
    u_xlatb3 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Custom_Data_Main_Offset_Use);
    u_xlat2.xy = bool(u_xlatb3) ? vs_TEXCOORD4.zw : vec2(0.0, 0.0);
    u_xlat4.xz = u_xlat4.xz + u_xlat2.xy;
    u_xlat3.xy = u_xlat6.xy * u_xlat1.xx + u_xlat4.xz;
    u_xlat16_2 = texture(_Tex_Main, u_xlat3.xy);
    u_xlat3.xyz = u_xlat16_2.xyz * vs_COLOR0.xyz;
    u_xlat1.x = (u_xlatb1.z) ? u_xlat16_2.w : u_xlat16_2.x;
    u_xlat3.xyz = u_xlat0.xxx * u_xlat3.xyz;
    u_xlat0.x = u_xlat0.x * _Color.w;
    u_xlat0.x = u_xlat1.x * u_xlat0.x;
    u_xlat3.xyz = u_xlat3.xyz * _Color.xyz;
    u_xlat3.xyz = u_xlat3.xyz * vec3(vec3(_Multiply, _Multiply, _Multiply));
    u_xlat1.xyz = u_xlat1.xxx * u_xlat3.xyz;
    u_xlatb3 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Vertex_Alpha_Use);
    u_xlat3.x = (u_xlatb3) ? 1.0 : vs_COLOR0.w;
    u_xlat0.x = u_xlat3.x * u_xlat0.x;
    u_xlat1.w = u_xlat0.x * _Multiply;
    u_xlat1.w = clamp(u_xlat1.w, 0.0, 1.0);
    finalColor = u_xlat1;
    return;
}`;

export const MATCAP0_FRAG = `precision highp float;
precision highp int;
uniform 	vec4 hlslcc_mtx4x4unity_MatrixV[4];
uniform vec4 _Main_Color;
uniform vec4 _Main_Tex_ST;
uniform float _Cull_Mode;
uniform float _ZWrite_Mode;
uniform float _ZTest_Mode;
uniform float _Multiply;
uniform mediump sampler2D _Matcap_Tex;
uniform mediump sampler2D _Main_Tex;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_COLOR0;
in highp vec4 vs_TEXCOORD4;
layout(location = 0) out mediump vec4 finalColor;
vec4 u_xlat0;
mediump vec3 u_xlat16_0;
vec4 u_xlat1;
mediump vec4 u_xlat16_1;
float u_xlat6;
void main()
{
    u_xlat0.xy = vs_TEXCOORD3.xy * _Main_Tex_ST.xy + _Main_Tex_ST.zw;
    u_xlat16_0.xyz = texture(_Main_Tex, u_xlat0.xy).xyz;
    u_xlat0.xyz = u_xlat16_0.xyz * _Main_Color.xyz;
    u_xlat0.xyz = u_xlat0.xyz * vs_COLOR0.xyz;
    u_xlat1.xy = vs_TEXCOORD4.yy * hlslcc_mtx4x4unity_MatrixV[1].xy;
    u_xlat1.xy = hlslcc_mtx4x4unity_MatrixV[0].xy * vs_TEXCOORD4.xx + u_xlat1.xy;
    u_xlat1.xy = hlslcc_mtx4x4unity_MatrixV[2].xy * vs_TEXCOORD4.zz + u_xlat1.xy;
    u_xlat1.xy = u_xlat1.xy * vec2(0.5, 0.5) + vec2(0.5, 0.5);
    u_xlat16_1 = texture(_Matcap_Tex, u_xlat1.xy);
    u_xlat0.xyz = u_xlat0.xyz * u_xlat16_1.xyz;
    u_xlat6 = u_xlat16_1.w * vs_COLOR0.w;
    u_xlat0.w = u_xlat6 * _Main_Color.w;
    u_xlat1 = u_xlat0 * vec4(vec4(_Multiply, _Multiply, _Multiply, _Multiply));
    finalColor = u_xlat1;
    return;
}`;

export const DISTORT1A_FRAG = `precision highp float;
precision highp int;
uniform 	vec4 _Time;
uniform vec4 _CustomData_MainTiling_CD1XYXY;
uniform vec4 _CustomData_MainOffset_CD2XYXY;
uniform vec4 _CustomData_MainOffset_CD1XYXY;
uniform vec4 _CustomData_MainTiling_CD2XYXY;
uniform vec4 _CustomData_DistortOffset_CD2XYXY;
uniform vec4 _CustomData_DistortTiling_CD2XYXY;
uniform vec4 _CustomData_DistortOffset_CD1XYXY;
uniform vec4 _Color;
uniform vec4 _CustomData_DistortTiling_CD1XYXY;
uniform vec4 _CustomData_MaskTiling_CD1XYXY;
uniform vec4 _Tex_Distort_ST;
uniform vec4 _CustomData_DistortPower_CD2XYXY;
uniform vec4 _CustomData_MaskTiling_CD2XYXY;
uniform vec4 _CustomData_MaskOffset_CD1XYXY;
uniform vec4 _Tex_Main_ST;
uniform vec4 _CustomData_MaskOffset_CD2XYXY;
uniform vec4 _Tex_Mask_ST;
uniform float _Tex_Mask_Speed_X;
uniform float _Tex_Mask_Speed_Y;
uniform float _Main_Speed_X;
uniform float _Dis_Speed_Y;
uniform float _Dis_Speed_X;
uniform float _Distortion_Power_Y;
uniform float _Distortion_Power_X;
uniform float _Main_Speed_Y;
uniform float _Multiply;
uniform float _Alphaclip_Value;
uniform mediump sampler2D _Tex_Distort;
uniform mediump sampler2D _Tex_Main;
uniform mediump sampler2D _Tex_Mask;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_TEXCOORD5;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 finalColor;
vec4 u_xlat0;
mediump float u_xlat16_0;
vec4 u_xlat1;
mediump vec4 u_xlat16_1;
vec4 u_xlat2;
vec3 u_xlat3;
bool u_xlatb3;
vec2 u_xlat5;
vec2 u_xlat6;
mediump vec2 u_xlat16_6;
void main()
{
    u_xlat0 = vs_TEXCOORD4 * _CustomData_DistortPower_CD2XYXY;
    u_xlat0.xy = u_xlat0.zw + u_xlat0.xy;
    u_xlat0.xy = u_xlat0.xy + vec2(_Distortion_Power_X, _Distortion_Power_Y);
    u_xlat6.xy = vs_TEXCOORD3.xy * _Tex_Distort_ST.xy + _Tex_Distort_ST.zw;
    u_xlat1.xw = _Time.yy * vec2(_Dis_Speed_X, _Main_Speed_Y);
    u_xlat1.yz = _Time.yy * vec2(_Dis_Speed_Y, _Main_Speed_X);
    u_xlat1.xy = fract(u_xlat1.xy);
    u_xlat6.xy = u_xlat6.xy + u_xlat1.xy;
    u_xlat6.xy = u_xlat6.xy + vs_TEXCOORD3.zw;
    u_xlat16_6.xy = texture(_Tex_Distort, u_xlat6.xy).xy;
    u_xlat1.xy = vs_TEXCOORD3.xy * _Tex_Main_ST.xy + _Tex_Main_ST.zw;
    u_xlat1.xy = u_xlat1.xy + u_xlat1.zw;
    u_xlat1.xy = u_xlat0.xy * u_xlat16_6.xy + u_xlat1.xy;
    u_xlat1.xy = u_xlat1.xy + vs_TEXCOORD5.xy;
    u_xlat16_1 = texture(_Tex_Main, u_xlat1.xy);
    u_xlat2.x = u_xlat16_1.w * vs_COLOR0.w;
    u_xlat2.x = u_xlat2.x * _Color.w;
    u_xlat5.xy = vs_TEXCOORD3.xy * _Tex_Mask_ST.xy + _Tex_Mask_ST.zw;
    u_xlat0.xy = u_xlat0.xy * u_xlat16_6.xy + u_xlat5.xy;
    u_xlat0.xy = vec2(_Tex_Mask_Speed_X, _Tex_Mask_Speed_Y) * _Time.yy + u_xlat0.xy;
    u_xlat0.xy = u_xlat0.xy + vs_TEXCOORD5.zw;
    u_xlat16_0 = texture(_Tex_Mask, u_xlat0.xy).x;
    u_xlat2.w = u_xlat16_0 * u_xlat2.x;
    u_xlat2.w = clamp(u_xlat2.w, 0.0, 1.0);
    u_xlat3.x = u_xlat2.w + (-_Alphaclip_Value);
    u_xlatb3 = u_xlat3.x<0.0;
    if(u_xlatb3){discard;}
    u_xlat3.xyz = u_xlat16_1.xyz * _Color.xyz;
    u_xlat0.xyz = vec3(u_xlat16_0) * u_xlat3.xyz;
    u_xlat0.xyz = u_xlat0.xyz * vec3(_Multiply);
    u_xlat0.xyz = u_xlat16_1.www * u_xlat0.xyz;
    u_xlat0.xyz = u_xlat0.xyz * vs_COLOR0.xyz;
    u_xlat2.xyz = u_xlat2.www * u_xlat0.xyz;
    finalColor = u_xlat2;
    return;
}`;

export const DISTORT_DOUBLE1A_FRAG = `precision highp float;
precision highp int;
uniform 	vec4 _Time;
uniform vec4 _Color;
uniform vec4 _CustomData_MaskOffset_CD1XYXY;
uniform vec4 _CustomData_MaskTiling_CD2XYXY;
uniform vec4 _Tex_Mask_ST;
uniform vec4 _CustomData_MaskTiling_CD1XYXY;
uniform vec4 _CustomData_MainOffset_CD2XYXY;
uniform vec4 _CustomData_MainOffset_CD1XYXY;
uniform vec4 _CustomData_MainTiling_CD2XYXY;
uniform vec4 _CustomData_MainTiling_CD1XYXY;
uniform vec4 _CustomData_DistortPowerG_CD2XYXY;
uniform vec4 _CustomData_DistortOffsetG_CD2XYXY;
uniform vec4 _CustomData_DistortTilingG_CD2XYXY;
uniform vec4 _CustomData_DistortOffsetG_CD1XYXY;
uniform vec4 _CustomData_MaskOffset_CD2XYXY;
uniform vec4 _GTilingxyOffsetzw;
uniform vec4 _CustomData_DistortTilingG_CD1XYXY;
uniform vec4 _RTilingxyOffsetzw;
uniform vec4 _CustomData_DistortTilingR_CD2XYXY;
uniform vec4 _CustomData_DistortOffsetR_CD1XYXY;
uniform vec4 _Tex_DistortRG_ST;
uniform vec4 _CustomData_DistortTilingR_CD1XYXY;
uniform vec4 _Tex_Main_ST;
uniform vec4 _CustomData_DistortOffsetR_CD2XYXY;
uniform vec4 _CustomData_DistortPowerR_CD2XYXY;
uniform float _Main_Speed_X;
uniform float _Main_Speed_Y;
uniform float _RDistort_Power_X;
uniform float _Mask_Speed_Y;
uniform float _Mask_Speed_X;
uniform float _GDistort_Speed_X;
uniform float _RDistort_Power_Y;
uniform float _RDistort_Speed_X;
uniform float _RDistort_Speed_Y;
uniform float _GDistort_Power_Y;
uniform float _GDistort_Power_X;
uniform float _GDistort_Speed_Y;
uniform float _Multiply;
uniform float _Alphaclip_Value;
uniform mediump sampler2D _Tex_DistortRG;
uniform mediump sampler2D _Tex_Main;
uniform mediump sampler2D _Tex_Mask;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_TEXCOORD5;
in highp vec4 vs_COLOR0;
in highp vec4 vs_TEXCOORD6;
layout(location = 0) out mediump vec4 finalColor;
vec4 u_xlat0;
mediump float u_xlat16_0;
bool u_xlatb0;
vec4 u_xlat1;
mediump vec4 u_xlat16_1;
vec4 u_xlat2;
vec2 u_xlat6;
mediump float u_xlat16_6;
void main()
{
    u_xlat0.xz = _Time.yy * vec2(_RDistort_Speed_X, _GDistort_Speed_X);
    u_xlat0.yw = _Time.yy * vec2(_RDistort_Speed_Y, _GDistort_Speed_Y);
    u_xlat0 = fract(u_xlat0);
    u_xlat1.xy = vs_TEXCOORD3.xy * _GTilingxyOffsetzw.xy + _GTilingxyOffsetzw.zw;
    u_xlat6.xy = u_xlat0.zw + u_xlat1.xy;
    u_xlat6.xy = u_xlat6.xy + vs_TEXCOORD5.xy;
    u_xlat16_6 = texture(_Tex_DistortRG, u_xlat6.xy).y;
    u_xlat1 = vs_TEXCOORD4 * _CustomData_DistortPowerG_CD2XYXY;
    u_xlat1.xy = u_xlat1.zw + u_xlat1.xy;
    u_xlat1.xy = u_xlat1.xy + vec2(_GDistort_Power_X, _GDistort_Power_Y);
    u_xlat6.xy = vec2(u_xlat16_6) * u_xlat1.xy;
    u_xlat1.xy = vs_TEXCOORD3.xy * _RTilingxyOffsetzw.xy + _RTilingxyOffsetzw.zw;
    u_xlat0.xy = u_xlat0.xy + u_xlat1.xy;
    u_xlat0.xy = u_xlat0.xy + vs_TEXCOORD3.zw;
    u_xlat16_0 = texture(_Tex_DistortRG, u_xlat0.xy).x;
    u_xlat1 = vs_TEXCOORD4 * _CustomData_DistortPowerR_CD2XYXY;
    u_xlat1.xy = u_xlat1.zw + u_xlat1.xy;
    u_xlat2.x = u_xlat1.x + _RDistort_Power_X;
    u_xlat2.y = u_xlat1.y + _RDistort_Power_Y;
    u_xlat0.xy = u_xlat2.xy * vec2(u_xlat16_0) + u_xlat6.xy;
    u_xlat6.y = _Time.y * _Mask_Speed_Y;
    u_xlat6.x = _Time.y * _Mask_Speed_X;
    u_xlat6.xy = u_xlat6.xy + u_xlat0.xy;
    u_xlat6.xy = u_xlat6.xy + vs_TEXCOORD6.xy;
    u_xlat1.xy = vs_TEXCOORD3.xy * _Tex_Mask_ST.xy + _Tex_Mask_ST.zw;
    u_xlat6.xy = u_xlat6.xy + u_xlat1.xy;
    u_xlat16_6 = texture(_Tex_Mask, u_xlat6.xy).x;
    u_xlat1.xy = vs_TEXCOORD3.xy * _Tex_Main_ST.xy + _Tex_Main_ST.zw;
    u_xlat1.xy = vec2(_Main_Speed_X, _Main_Speed_Y) * _Time.yy + u_xlat1.xy;
    u_xlat0.xy = u_xlat0.xy + u_xlat1.xy;
    u_xlat0.xy = u_xlat0.xy + vs_TEXCOORD5.zw;
    u_xlat16_1 = texture(_Tex_Main, u_xlat0.xy);
    u_xlat0.x = vs_COLOR0.w * vs_COLOR0.w;
    u_xlat0.x = u_xlat0.x * u_xlat16_1.w;
    u_xlat0.x = u_xlat0.x * _Color.w;
    u_xlat0.x = u_xlat0.x * _Multiply;
    u_xlat2.w = u_xlat16_6 * u_xlat0.x;
    u_xlat2.w = clamp(u_xlat2.w, 0.0, 1.0);
    u_xlat0.x = u_xlat2.w + (-_Alphaclip_Value);
    u_xlatb0 = u_xlat0.x<0.0;
    if(u_xlatb0){discard;}
    u_xlat0.xyw = u_xlat16_1.xyz * vs_COLOR0.xyz;
    u_xlat0.xyw = u_xlat0.xyw * _Color.xyz;
    u_xlat0.xyw = u_xlat0.xyw * vec3(_Multiply);
    u_xlat0.xyw = u_xlat16_1.www * u_xlat0.xyw;
    u_xlat0.xyz = vec3(u_xlat16_6) * u_xlat0.xyw;
    u_xlat2.xyz = u_xlat2.www * u_xlat0.xyz;
    finalColor = u_xlat2;
    return;
}`;

// ── 2026-10-31 第七輪：剩下三族（都是 UV 在 T3、不需要 custom data）────────────
// 原文出自 spike/dsfx_shaders.json（`extract_dsfx_glsl.py --all` 抽了 234 個
// shader，含 FX/ 前綴的非 DSFX 家族）。

// DSFX/FX_SHADER_AlwaysView_Add —— 貼在鏡頭上的加算光暈（hibiki 的 Flare_1）。
// 主形狀 RGB 來自 _FX_TEX_FocusLine；_TextureSample0 只取 .w 當遮罩；
// 再乘材質 _Color（HDR 4.24）與頂點色。pass 的 blend 是 SRC_ALPHA/ONE
// （材質的 _SrcBlend/_DstBlend 沒有被 pass 用 name 綁定，所以不影響）。
export const ALWAYSVIEW_ADD_FRAG = `precision highp float;
precision highp int;
uniform vec4 _FX_TEX_FocusLine_ST;
uniform vec4 _Color;
uniform vec4 _TextureSample0_ST;
uniform mediump sampler2D _FX_TEX_FocusLine;
uniform mediump sampler2D _TextureSample0;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 finalColor;
vec2 u_xlat0;
mediump float u_xlat16_0;
vec4 u_xlat1;
mediump vec4 u_xlat16_1;
vec2 u_xlat2;
void main()
{
    u_xlat0.xy = vs_TEXCOORD3.xy * _TextureSample0_ST.xy + _TextureSample0_ST.zw;
    u_xlat16_0 = texture(_TextureSample0, u_xlat0.xy).w;
    u_xlat2.xy = vs_TEXCOORD3.xy * _FX_TEX_FocusLine_ST.xy + _FX_TEX_FocusLine_ST.zw;
    u_xlat16_1 = texture(_FX_TEX_FocusLine, u_xlat2.xy);
    u_xlat1 = u_xlat16_1 * _Color;
    u_xlat0.x = u_xlat16_0 * u_xlat1.w;
    u_xlat1.xyz = u_xlat1.xyz * vs_COLOR0.xyz;
    u_xlat1.w = u_xlat0.x * vs_COLOR0.w;
    finalColor = u_xlat1;
    return;
}
`;

// DSFX/FX_SHADER_AlphaBlend_2_Roz —— 櫻花瓣（airi 的 Cherryblossom）。
// texture × 頂點色 × _Color0，RGB 再乘 _Float0；blend SRC_ALPHA/ONE_MINUS_SRC_ALPHA。
export const ALPHABLEND_2ROZ_FRAG = `precision highp float;
precision highp int;
uniform vec4 _Texture_ST;
uniform vec4 _Color0;
uniform float _Float0;
uniform mediump sampler2D _Texture;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 finalColor;
vec4 u_xlat0;
mediump vec4 u_xlat16_0;
void main()
{
    u_xlat0.xy = vs_TEXCOORD3.xy * _Texture_ST.xy + _Texture_ST.zw;
    u_xlat16_0 = texture(_Texture, u_xlat0.xy);
    u_xlat0 = u_xlat16_0 * vs_COLOR0;
    u_xlat0 = u_xlat0 * _Color0;
    u_xlat0.xyz = u_xlat0.xyz * vec3(_Float0);
    finalColor = u_xlat0;
    return;
}
`;

// FX/FX_SHADER_WAKAMOFire_Ptcle —— 程式化火焰（airi／chise／serina／ch9999／
// mutsuki_newyear 各一組）。三張貼圖同源（Dirt_03）：_MainTex 與 _B/_D 以不同
// 縮放／偏移採樣，差值當火焰形狀，_Time.yy 做上捲；alpha 由 `vColor.a × diff`
// 夾限，RGB = 頂點色 × _Color0（材質的橘紅 [1, 0, 0.043]）。
export const WAKAMOFIRE_FRAG = `precision highp float;
precision highp int;
uniform vec4 _Time;
uniform vec4 _Color0;
uniform mediump sampler2D _MainTex;
uniform mediump sampler2D _B;
uniform mediump sampler2D _D;
in highp vec4 vs_COLOR0;
in highp vec4 vs_TEXCOORD3;
layout(location = 0) out mediump vec4 finalColor;
vec4 u_xlat0;
mediump float u_xlat16_0;
vec4 u_xlat1;
vec2 u_xlat2;
mediump float u_xlat16_2;
mediump float u_xlat16_6;
void main()
{
    u_xlat0.xy = vs_TEXCOORD3.xy * vec2(1.0, 2.0) + vec2(5.82000017, 0.0);
    u_xlat0.xy = _Time.yy * vec2(-0.450000018, 0.0) + u_xlat0.xy;
    u_xlat16_0 = texture(_D, u_xlat0.xy).x;
    u_xlat2.xy = vs_TEXCOORD3.xy + vec2(0.0500000007, 0.0);
    u_xlat16_2 = texture(_MainTex, u_xlat2.xy).x;
    u_xlat0.x = (-u_xlat16_0) + u_xlat16_2;
    u_xlat1 = vs_TEXCOORD3.xyxy * vec4(1.08000004, 0.889999986, 0.800000012, 0.699999988) + vec4(-0.100000001, 0.0, 0.75999999, 0.0);
    u_xlat2.xy = _Time.yy * vec2(0.0, -2.0) + u_xlat1.zw;
    u_xlat16_6 = texture(_MainTex, u_xlat1.xy).x;
    u_xlat16_2 = texture(_B, u_xlat2.xy).x;
    u_xlat2.x = (-u_xlat16_2) + u_xlat16_6;
    u_xlat0.x = u_xlat0.x + u_xlat2.x;
    u_xlat0.x = vs_COLOR0.w * u_xlat0.x + -0.949999988;
    u_xlat0.x = u_xlat0.x * 19.9999962;
    u_xlat0.x = clamp(u_xlat0.x, 0.0, 1.0);
    u_xlat2.x = u_xlat0.x * -2.0 + 3.0;
    u_xlat0.x = u_xlat0.x * u_xlat0.x;
    u_xlat0.w = u_xlat0.x * u_xlat2.x;
    u_xlat0.xyz = vs_COLOR0.xyz * _Color0.xyz;
    finalColor = u_xlat0;
    return;
}
`;

// DSFX/FX_SHADER_AlphaBlend_Add_Mask_Channel_0 —— 主圖 × 遮罩的「通道」版（ch0092）。
// 與 Mask_0 的差別：遮罩取 .x 通道（Mask_0 取 alpha）、且 premultiplied-over
// （pass blend src=One／dst=OneMinusSrcAlpha → Pixi 'normal'）。varying 同 Mask_0：
// UV 在 T4，CD1（offset 用）在 T3。原文：spike/dsfx_shaders.json。
export const ALPHABLEND_MASKCHANNEL0_FRAG = `precision highp float;
precision highp int;
uniform vec4 _Time;
uniform vec4 _Tex_Main_ST;
uniform vec4 _Color;
uniform vec4 _Tex_Mask_ST;
uniform float _ZWrite_Mode;
uniform float _ZOffsetFactor;
uniform float _ZOffsetUnits;
uniform float _Cull_Mode;
uniform float _Custom_Data_MainMask_Offset_Use;
uniform float _Main_Speed_X;
uniform float _Main_Speed_Y;
uniform float _RGBRGBA;
uniform float _Mask_Speed_X;
uniform float _Mask_Speed_Y;
uniform float _Multiply;
uniform mediump sampler2D _Tex_Main;
uniform mediump sampler2D _Tex_Mask;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 finalColor;
vec3 u_xlat0;
vec4 u_xlat1;
vec4 u_xlat2;
bvec2 u_xlatb6;
vec2 u_xlat7;
mediump float u_xlat16_9;
void main()
{
    u_xlat0.xy = vs_TEXCOORD4.xy * _Tex_Main_ST.xy + _Tex_Main_ST.zw;
    u_xlatb6.xy = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_Custom_Data_MainMask_Offset_Use, _RGBRGBA, _Custom_Data_MainMask_Offset_Use, _RGBRGBA)).xy;
    u_xlat1 = u_xlatb6.x ? vs_TEXCOORD3 : vec4(0.0, 0.0, 0.0, 0.0);
    u_xlat1.xy = _Time.yy * vec2(_Main_Speed_X, _Main_Speed_Y) + u_xlat1.xy;
    u_xlat7.xy = _Time.yy * vec2(_Mask_Speed_X, _Mask_Speed_Y) + u_xlat1.zw;
    u_xlat0.xy = u_xlat0.xy + u_xlat1.xy;
    u_xlat2 = texture(_Tex_Main, u_xlat0.xy);
    u_xlat0.xyz = u_xlat2.xyz * vs_COLOR0.xyz;
    u_xlat2.xyz = (u_xlatb6.y) ? u_xlat2.www : u_xlat2.xyz;
    u_xlat0.xyz = u_xlat0.xyz * _Color.xyz;
    u_xlat0.xyz = u_xlat2.xyz * u_xlat0.xyz;
    u_xlat1.xy = vs_TEXCOORD3.xy * _Tex_Mask_ST.xy + _Tex_Mask_ST.zw;
    u_xlat1.xy = u_xlat1.xy + u_xlat7.xy;
    u_xlat16_9 = texture(_Tex_Mask, u_xlat1.xy).x;
    u_xlat0.xyz = vec3(u_xlat16_9) * u_xlat0.xyz;
    u_xlat1.xyz = u_xlat0.xyz * vec3(vec3(_Multiply, _Multiply, _Multiply));
    u_xlat0.x = vs_COLOR0.w * vs_COLOR0.w;
    u_xlat0.x = u_xlat0.x * u_xlat2.x;
    u_xlat0.x = u_xlat0.x * _Color.w;
    u_xlat0.x = u_xlat16_9 * u_xlat0.x;
    u_xlat1.w = u_xlat0.x * _Multiply;
    u_xlat1.w = clamp(u_xlat1.w, 0.0, 1.0);
    finalColor = u_xlat1;
    return;
}
`;

// DSFX/FX_SHADER_Step_0_MXChar —— 角色剪影遮罩版的 Step_0（ch0069/ch0294 的星）。
// varying：UV 在 T4、CD1 全四分量 T5、CD2 在 T6（與 Step_0 的 T3/T4/T5 不同）。
// 材質 _EnableDither=0／_EnableGrayscale=0 → 用非 dither 變體（k1）。
// blend 由材質 _SrcBlend=5/_DstBlend=10 決定（pass 用 name 綁定）→ straight-over。
export const STEP0_MXCHAR_FRAG = `precision highp float;
precision highp int;
uniform 	vec4 _Time;
vec4 _Tex_Main_ST;
vec4 _Color;
vec4 _Tex_Mask_ST;
float _Cull_Mode;
float _Multiply;
float _Custom_Data_Mask_Offset_Use;
float _Mask_Speed_Y;
float _Mask_Speed_X;
float _Step_Custom_DataVertex_color_Use;
float _Step_Power;
float _Step_Scroll_Use;
float _Custom_Data_Main_Offset_Use;
float _Main_Speed_Y;
float _Main_Speed_X;
float _ZWrite_Mode;
float _RGBRGBA;
float _Vertex_Alpha_Use;
mediump float _DitherThreshold;
mediump float _GrayBrightness;
uniform mediump sampler2D _Tex_Main;
uniform mediump sampler2D _Tex_Mask;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_TEXCOORD5;
in highp vec4 vs_COLOR0;
in highp vec4 vs_TEXCOORD6;
layout(location = 0) out mediump vec4 finalColor;
vec2 u_xlat0;
bool u_xlatb0;
vec2 u_xlat1;
mediump vec4 u_xlat16_1;
vec4 u_xlat2;
vec3 u_xlat3;
float u_xlat4;
bvec2 u_xlatb4;
vec2 u_xlat6;
bvec2 u_xlatb6;
bool u_xlatb9;
void main()
{
    u_xlat0.xy = vs_TEXCOORD4.xy * _Tex_Mask_ST.xy + _Tex_Mask_ST.zw;
    u_xlat1.x = _Time.y * _Mask_Speed_X;
    u_xlat1.y = _Time.y * _Mask_Speed_Y;
    u_xlat0.xy = u_xlat0.xy + u_xlat1.xy;
    u_xlatb6.x = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Custom_Data_Mask_Offset_Use);
    u_xlat6.xy = u_xlatb6.x ? vs_TEXCOORD6.xy : vec2(0.0, 0.0);
    u_xlat0.xy = u_xlat6.xy + u_xlat0.xy;
    u_xlat0.x = texture(_Tex_Mask, u_xlat0.xy).x;
    u_xlat3.x = (-vs_COLOR0.w) + 1.0;
    u_xlatb6.xy = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_Step_Scroll_Use, _Step_Custom_DataVertex_color_Use, _Step_Scroll_Use, _Step_Custom_DataVertex_color_Use)).xy;
    u_xlat3.x = (u_xlatb6.y) ? u_xlat3.x : vs_TEXCOORD5.x;
    u_xlat3.x = (u_xlatb6.x) ? u_xlat3.x : _Step_Power;
    u_xlatb0 = u_xlat0.x>=u_xlat3.x;
    u_xlat0.x = u_xlatb0 ? 1.0 : float(0.0);
    u_xlat3.xy = vs_TEXCOORD4.xy * _Tex_Main_ST.xy + _Tex_Main_ST.zw;
    u_xlat3.xy = _Time.yy * vec2(_Main_Speed_X, _Main_Speed_Y) + u_xlat3.xy;
    u_xlatb9 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Custom_Data_Main_Offset_Use);
    u_xlat1.xy = bool(u_xlatb9) ? vs_TEXCOORD5.zw : vec2(0.0, 0.0);
    u_xlat3.xy = u_xlat3.xy + u_xlat1.xy;
    u_xlat16_1 = texture(_Tex_Main, u_xlat3.xy);
    u_xlat3.xyz = u_xlat16_1.xyz * vs_COLOR0.xyz;
    u_xlat3.xyz = u_xlat0.xxx * u_xlat3.xyz;
    u_xlat0.x = u_xlat0.x * _Color.w;
    u_xlat3.xyz = u_xlat3.xyz * _Color.xyz;
    u_xlat3.xyz = u_xlat3.xyz * vec3(vec3(_Multiply, _Multiply, _Multiply));
    u_xlatb4.xy = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_RGBRGBA, _Vertex_Alpha_Use, _RGBRGBA, _RGBRGBA)).xy;
    u_xlat1.x = (u_xlatb4.x) ? u_xlat16_1.w : u_xlat16_1.x;
    u_xlat4 = (u_xlatb4.y) ? 1.0 : vs_COLOR0.w;
    u_xlat2.xyz = u_xlat3.xyz * u_xlat1.xxx;
    u_xlat0.x = u_xlat0.x * u_xlat1.x;
    u_xlat0.x = u_xlat4 * u_xlat0.x;
    u_xlat2.w = u_xlat0.x * _Multiply;
    u_xlat2.w = clamp(u_xlat2.w, 0.0, 1.0);
    finalColor = u_xlat2;
    return;
}
`;

// DSFX/FX_SHADER_Explosion_Smoke_Blur_0 —— 兩層煙（R/G 色各自隨 CD 淡出）＋
// 「Blur」其實是同一張煙貼圖的多重取樣（單 pass，不是額外模糊）。ch0355。
// varying：UV 在 T3、CD1 在 T4、CD2 在 T5。
export const EXPLOSION_SMOKE_BLUR0_FRAG = `precision highp float;
precision highp int;
uniform 	vec4 _Time;
vec4 _Tex_Main_ST;
vec4 _GColor;
vec4 _RColor;
float _ZTest_Mode;
float _Mutiply;
float _GColor_Glow_Value;
float _GDisappear_Offset;
float _GCustom_Data_Use;
float _Color_Custom_Data_Use;
float _Shadow_Glow_Value;
float _Shadow_Value;
float _Step_Custom_DataVertex_color_Use;
float _BDisappear_Offset;
float _BCustom_Data_Use;
float _Shadow_Color_Multiply;
float _Custom_Data_Main_Offset_Use;
float _Main_Speed_Y;
float _Main_Speed_X;
float _Cull_Mode;
float _ZWrite_Mode;
float _BStep_Glow_Value;
float _Vertex_Alpha_Use;
uniform mediump sampler2D _Tex_Main;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_COLOR0;
in highp vec4 vs_TEXCOORD5;
layout(location = 0) out mediump vec4 finalColor;
float u_xlat0;
vec4 u_xlat1;
mediump vec4 u_xlat16_1;
vec4 u_xlat2;
bvec2 u_xlatb2;
vec3 u_xlat3;
bvec2 u_xlatb3;
float u_xlat4;
float u_xlat5;
float u_xlat6;
bool u_xlatb9;
void main()
{
    u_xlat0 = (-vs_COLOR0.w) + 1.0;
    u_xlatb3.xy = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_BCustom_Data_Use, _Step_Custom_DataVertex_color_Use, _BCustom_Data_Use, _BCustom_Data_Use)).xy;
    u_xlat0 = (u_xlatb3.y) ? u_xlat0 : vs_TEXCOORD4.w;
    u_xlat0 = (u_xlatb3.x) ? u_xlat0 : _BDisappear_Offset;
    u_xlat3.xy = vs_TEXCOORD3.xy * _Tex_Main_ST.xy + _Tex_Main_ST.zw;
    u_xlat3.xy = _Time.yy * vec2(_Main_Speed_X, _Main_Speed_Y) + u_xlat3.xy;
    u_xlatb9 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Custom_Data_Main_Offset_Use);
    u_xlat1.xy = bool(u_xlatb9) ? vs_TEXCOORD4.xy : vec2(0.0, 0.0);
    u_xlat3.xy = u_xlat3.xy + u_xlat1.xy;
    u_xlat16_1 = texture(_Tex_Main, u_xlat3.xy);
    u_xlat3.x = u_xlat16_1.z + _Shadow_Value;
    u_xlat3.x = (-u_xlat3.x) + u_xlat0;
    u_xlat0 = (-u_xlat0) + u_xlat16_1.z;
    u_xlat0 = u_xlat0 * _BStep_Glow_Value;
    u_xlat0 = clamp(u_xlat0, 0.0, 1.0);
    u_xlat0 = u_xlat0 * u_xlat16_1.w;
    u_xlat0 = u_xlat0 * _RColor.w;
    u_xlat0 = u_xlat0 * _Mutiply;
    u_xlat3.x = u_xlat3.x * _Shadow_Glow_Value;
    u_xlat3.x = clamp(u_xlat3.x, 0.0, 1.0);
    u_xlat6 = (-u_xlat16_1.x) + _Shadow_Color_Multiply;
    u_xlat3.x = u_xlat3.x * u_xlat6 + u_xlat16_1.x;
    u_xlat3.xyz = u_xlat3.xxx * vs_COLOR0.xyz;
    u_xlat1.xzw = u_xlat3.xyz * _RColor.xyz;
    u_xlatb2.xy = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_Color_Custom_Data_Use, _GCustom_Data_Use, _Color_Custom_Data_Use, _Color_Custom_Data_Use)).xy;
    u_xlat2.xzw = (u_xlatb2.x) ? vs_TEXCOORD5.xyz : _GColor.xyz;
    u_xlat5 = (u_xlatb2.y) ? vs_TEXCOORD4.z : _GDisappear_Offset;
    u_xlat4 = u_xlat16_1.y + (-u_xlat5);
    u_xlat4 = u_xlat4 * _GColor_Glow_Value;
    u_xlat4 = clamp(u_xlat4, 0.0, 1.0);
    u_xlat3.xyz = (-u_xlat3.xyz) * _RColor.xyz + u_xlat2.xzw;
    u_xlat3.xyz = vec3(u_xlat4) * u_xlat3.xyz + u_xlat1.xzw;
    u_xlat1.xyz = u_xlat3.xyz * vec3(vec3(_Mutiply, _Mutiply, _Mutiply));
    u_xlatb3.x = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Vertex_Alpha_Use);
    u_xlat3.x = (u_xlatb3.x) ? 1.0 : vs_COLOR0.w;
    u_xlat1.w = u_xlat3.x * u_xlat0;
    finalColor = u_xlat1;
    return;
}
`;

// 家族表：shader 名 → fragment／blend／需要哪些材質參數。
// blend 值用 Pixi 的混合模式名：
//   'add'        = ONE / ONE（Additive_0）
//   'normal'     = ONE / ONE_MINUS_SRC_ALPHA（premultiplied-over；AlphaBlend_Add 的輸出已預乘）
//   'normal-npm' = SRC_ALPHA / ONE_MINUS_SRC_ALPHA（straight-over；AlphaBlend_0）
//   'add-npm'    = SRC_ALPHA / ONE（AlwaysView_Add；Pixi v8 的 blendMap 有這個鍵）
export const DSFX_FAMILIES = {
  'DSFX/FX_SHADER_Additive_0': {
    key: 'additive', frag: ADDITIVE_FRAG, blendMode: 'add', colorAlpha: false,
    matFloats: [],
  },
  'DSFX/FX_SHADER_AlphaBlend_Add': {
    key: 'alphaAdd', frag: ALPHABLEND_ADD_FRAG, blendMode: 'normal', colorAlpha: true,
    // 原文：vs_TEXCOORD3 = (uv.xy, in_TEXCOORD1.xy)——CD 在 T3.zw，不是 T4。
    uvSlot: 'T3', cd1: 'T3',
    matFloats: ['_Multiply', '_RGBRGBA', '_Main_Texture_No', '_Custom_Data_Offset_Use'],
  },
  'DSFX/FX_SHADER_AlphaBlend_0': {
    key: 'alpha0', frag: ALPHABLEND_0_FRAG, blendMode: 'normal-npm', colorAlpha: false,
    matFloats: ['_Multiply', '_RGBRGBA', '_Main_Texture_No', '_Custom_Data_Offset_Use'],
  },
  // 2026-10-31 第四輪：多貼圖家族。uvSlot／cd1／cd2 是「varying 編號對映」——
  // 每個家族的 fragment 對 TEXCOORD 的用法不同（夜班 7 A4 警告的坑）：
  //   Mask_0    ：UV 在 T4；CD1 在 T3（xy→主圖偏移、zw→遮罩偏移）
  //   Distort_0 ：UV 在 T5；CD1 在 T3、CD2 在 T4（扭曲強度加項）
  // 兩者都用 _Time.yy 做捲動 → 引擎必須每幀更新 _Time。
  'DSFX/FX_SHADER_AlphaBlend_Add_Mask_0': {
    key: 'alphaMask0', frag: ALPHABLEND_MASK0_FRAG, blendMode: 'normal', colorAlpha: true,
    textures: ['_Tex_Main', '_Tex_Mask'], uvSlot: 'T4', cd1: 'T3',
    usesTime: true, paramSource: 'matParams', matFloats: [],
  },
  'DSFX/FX_SHADER_AlphaBlend_Add_Distort_0': {
    key: 'alphaDistort0', frag: ALPHABLEND_DISTORT0_FRAG, blendMode: 'normal', colorAlpha: true,
    textures: ['_Tex_Main', '_Tex_Mask', '_Tex_Distort'], uvSlot: 'T5', cd1: 'T3', cd2: 'T4',
    usesTime: true, paramSource: 'matParams', matFloats: [],
  },
  // Step_0：varying 對映最特別（UV 在 T3、CD1 全四分量在 T4、CD2.xy 在 T5），
  // 所以直接寫死 varyings 表達式而不是靠 uvSlot/cd1/cd2 推導。
  // `_Tex_Main` 常為 null（夜班 A5：def_texture="white"）→ 引擎綁白圖。
  'DSFX/FX_SHADER_Step_0': {
    key: 'step0', frag: STEP0_FRAG, blendMode: 'normal', colorAlpha: true,
    textures: ['_Tex_Main', '_Tex_Mask'], usesTime: true, paramSource: 'matParams',
    varyings: {
      vs_TEXCOORD3: 'vec4(uv, 0.0, 0.0)',
      vs_TEXCOORD4: 'uCD',
      vs_TEXCOORD5: 'vec4(uCD2.xy, 0.0, 0.0)',
    },
    matFloats: [],
  },
  // Step_Distort_0：Step_0 的門檻邏輯＋扭曲層。varying：UV 在 T3、
  // CD1 全四分量在 T4（x=門檻、zw=主圖偏移）、CD2 在 T5（xy=扭曲強度、zw=遮罩偏移）。
  'DSFX/FX_SHADER_Step_Distort_0': {
    key: 'stepDistort0', frag: STEP_DISTORT0_FRAG, blendMode: 'normal', colorAlpha: true,
    textures: ['_Tex_Main', '_Tex_Mask', '_Tex_Distort'], usesTime: true, paramSource: 'matParams',
    varyings: {
      vs_TEXCOORD3: 'vec4(uv, 0.0, 0.0)',
      vs_TEXCOORD4: 'uCD',
      vs_TEXCOORD5: 'uCD2',
    },
    matFloats: [],
  },
  // Matcap_0：matcapUV = (View×worldNormal).xy*0.5+0.5。本引擎是 2D 正交相機
  // → MatrixV＝identity，且 50 顆都是平面三角形（夜班 A6：面法線 (0,0,+1)）
  // → 三行 MatrixV 乘法化簡成 `u_xlat1.xy = vs_TEXCOORD4.xy`，vs_TEXCOORD4
  // 固定 (0,0,1,0) ⇒ matcapUV=(0.5,0.5)＝中心色常數（A6 預期的退化）。
  'DSFX/FX_SHADER_Matcap_0': {
    key: 'matcap0',
    frag: MATCAP0_FRAG.replace(
      /u_xlat1\.xy = vs_TEXCOORD4\.yy \* hlslcc_mtx4x4unity_MatrixV\[1\]\.xy;\s*\n\s*u_xlat1\.xy = hlslcc_mtx4x4unity_MatrixV\[0\]\.xy \* vs_TEXCOORD4\.xx \+ u_xlat1\.xy;\s*\n\s*u_xlat1\.xy = hlslcc_mtx4x4unity_MatrixV\[2\]\.xy \* vs_TEXCOORD4\.zz \+ u_xlat1\.xy;/,
      'u_xlat1.xy = vs_TEXCOORD4.xy;',
    ),
    blendMode: 'normal-npm', colorAlpha: true,
    textures: ['_Main_Tex', '_Matcap_Tex'], paramSource: 'matParams',
    varyings: {
      vs_TEXCOORD3: 'vec4(uv, 0.0, 0.0)',
      vs_TEXCOORD4: 'vec4(0.0, 0.0, 1.0, 0.0)',
    },
    matFloats: [],
  },
  // AlphaBlend_Add_Distort_1a：varying 由 **vertex 端**用 CD 選擇器乘出來
  // （本機 spike/dsfx_shaders.json 的 vertex 原文，2026-10-31 抽出）：
  //   T3.xy=uv、T3.zw = CD2·DistortTiling + CD2·DistortOffset + CD1·DistortOffset
  //   T4 = CD2 原值（fragment 再乘 _CustomData_DistortPower_CD2XYXY）
  //   T5.xy = CD1·MainTiling + CD1·MainOffset + CD2·MainOffset
  //   T5.zw = CD1·MaskTiling + CD1·MaskOffset + CD2·MaskOffset
  // 這些量在 JS 端逐顆算好（cdKind），uniform 直接餵 uCD/uCD2/uCD3。
  'DSFX/FX_SHADER_AlphaBlend_Add_Distort_1a': {
    key: 'distort1a', frag: DISTORT1A_FRAG, blendMode: 'normal', colorAlpha: true,
    textures: ['_Tex_Main', '_Tex_Mask', '_Tex_Distort'], usesTime: true,
    paramSource: 'matParams', cdKind: 'distort1a',
    varyings: {
      vs_TEXCOORD3: 'vec4(uv, uCD.xy)',
      vs_TEXCOORD4: 'uCD2',
      vs_TEXCOORD5: 'uCD3',
    },
    matFloats: [],
  },
  // AlphaBlend_Add_Double_Distort_1a：R/G 兩層扭曲（vertex 原文，2026-10-31）：
  //   T3.zw = R 扭曲（同 1a 形式：CD2·TilR/OffR + CD1·OffR1）
  //   T4    = CD2
  //   T5.xy = G 扭曲（只有 offset 項，**沒有 tiling**）
  //   T5.zw = Main*（同 1a）；T6.xy = Mask*；T6.zw = 0
  'DSFX/FX_SHADER_AlphaBlend_Add_Double_Distort_1a': {
    key: 'doubleDistort1a', frag: DISTORT_DOUBLE1A_FRAG, blendMode: 'normal', colorAlpha: true,
    textures: ['_Tex_Main', '_Tex_Mask', '_Tex_DistortRG'], usesTime: true,
    paramSource: 'matParams', cdKind: 'doubleDistort1a',
    varyings: {
      vs_TEXCOORD3: 'vec4(uv, uCD.xy)',
      vs_TEXCOORD4: 'uCD2',
      vs_TEXCOORD5: 'uCD3',
      vs_TEXCOORD6: 'uCD4',
    },
    matFloats: [],
  },
  // ── 第九輪（最後兩族，都吃 custom data）────────────────────────────────
  'DSFX/FX_SHADER_Step_0_MXChar': {
    key: 'step0MXChar', frag: STEP0_MXCHAR_FRAG, blendMode: 'normal-npm', colorAlpha: true,
    textures: ['_Tex_Main', '_Tex_Mask'], usesTime: true, paramSource: 'matParams', matFloats: [],
    varyings: {
      vs_TEXCOORD4: 'vec4(uv, 0.0, 0.0)',
      vs_TEXCOORD5: 'uCD',
      vs_TEXCOORD6: 'uCD2',
    },
  },
  'DSFX/FX_SHADER_Explosion_Smoke_Blur_0': {
    key: 'explosionSmokeBlur0', frag: EXPLOSION_SMOKE_BLUR0_FRAG, blendMode: 'normal-npm', colorAlpha: true,
    textures: ['_Tex_Main'], usesTime: true, paramSource: 'matParams',
    uvSlot: 'T3', cd1: 'T4', cd2: 'T5', matFloats: [],
  },
  // AlphaBlend_Add_Mask_Channel_0（3 顆，ch0092）：Mask_0 的通道版，
  // varying 同配置（UV 在 T4、CD1 在 T3），blend 是 premult-over。
  'DSFX/FX_SHADER_AlphaBlend_Add_Mask_Channel_0': {
    key: 'alphaMaskChannel0', frag: ALPHABLEND_MASKCHANNEL0_FRAG, blendMode: 'normal', colorAlpha: true,
    textures: ['_Tex_Main', '_Tex_Mask'], uvSlot: 'T4', cd1: 'T3',
    usesTime: true, paramSource: 'matParams', matFloats: [],
  },
  // ── 第七輪：剩下三族。UV 都在 T3、都不吃 custom data。──────────────────────
  // AlwaysView_Add（2 顆，hibiki Flare_1）：blend 是 SRC_ALPHA/ONE，
  // 對應 Pixi 的 'add-npm'（'add' 是 ONE/ONE，會少了 alpha 權重而過亮）。
  'DSFX/FX_SHADER_AlwaysView_Add': {
    key: 'alwaysViewAdd', frag: ALWAYSVIEW_ADD_FRAG, blendMode: 'add-npm', colorAlpha: true,
    textures: ['_FX_TEX_FocusLine', '_TextureSample0'], uvSlot: 'T3',
    paramSource: 'matParams', matFloats: [],
  },
  // AlphaBlend_2_Roz（5 顆，airi Cherryblossom）：straight alpha blend。
  'DSFX/FX_SHADER_AlphaBlend_2_Roz': {
    key: 'alpha2Roz', frag: ALPHABLEND_2ROZ_FRAG, blendMode: 'normal-npm', colorAlpha: true,
    textures: ['_Texture'], uvSlot: 'T3',
    paramSource: 'matParams', matFloats: [],
  },
  // WAKAMOFire_Ptcle（7 顆，5 廳的火）：吃 _Time 上捲，是三族裡唯一要 uTime。
  'FX/FX_SHADER_WAKAMOFire_Ptcle': {
    key: 'wakamoFire', frag: WAKAMOFIRE_FRAG, blendMode: 'normal-npm', colorAlpha: true,
    textures: ['_MainTex', '_B', '_D'], uvSlot: 'T3', usesTime: true,
    paramSource: 'matParams', matFloats: [],
  },
  // 任務 D：新家族（EXTRA_FAMILY_SPECS：Flowmap smoke／Explosion smoke；
  // EXTRA_FAMILY_SPECS2：WAKAMOFire 三變體／Lobby_Order）。key 與既有 16 族無重複。
  ...EXTRA_FAMILY_SPECS,
  ...EXTRA_FAMILY_SPECS2,
};

// DSFX/FX_SHADER_Additive_0 材質表（值取自
// BA-Agent-Output/lobbies/ch0172_home/materials.json 的 bundle typetree）。
// 這 4 個材質是共享 common materials bundle 的 FX_Dirt_01/02 家族（dust／oil），
// 全部 `_Custom_Data_Offset_Use=0`、`_Texture_ST=(1,1,0,0)`、Z/cull 同值；
// 差異只有 `_Color`（HDR 倍率）與貼圖（貼圖由系統的 d.tex 決定，不在此表）。
const ADDITIVE_PRESET = {
  shader: 'DSFX/FX_SHADER_Additive_0',
  _Texture_ST: [1, 1, 0, 0],
  _ZOffsetFactor: 0,
  _ZOffsetUnits: 0,
  _ZWrite_Mode: 0,
  _Cull_Mode: 2,
  _ZTest_Mode: 4,
  _Custom_Data_Offset_Use: 0,
};
export const DSFX_ADDITIVE_MATERIALS = {
  '-3621002762312381852': { ...ADDITIVE_PRESET, name: 'FX_Dirt_02_F_04', texture: 'FX_Dirt_02_F_04',
    _Color: [11.98431396484375, 11.98431396484375, 11.98431396484375, 1] },
  '-1780908080068266133': { ...ADDITIVE_PRESET, name: 'FX_Dirt_01_B_01', texture: 'FX_Dirt_01_B_01',
    _Color: [4, 4, 4, 1] },
  '-4219075132758752392': { ...ADDITIVE_PRESET, name: 'FX_Dirt_02_B_04', texture: 'FX_Dirt_02_B_04',
    _Color: [11.98431396484375, 11.98431396484375, 11.98431396484375, 1] },
  '-7055999315496382590': { ...ADDITIVE_PRESET, name: 'FX_Dirt_01_F_02', texture: 'FX_Dirt_01_F_02',
    _Color: [11.98431396484375, 11.98431396484375, 11.98431396484375, 1] },
};
// 預設（探針與向後相容）：ch0172_home/Oil_01 的材質。
export const DSFX_ADDITIVE_MATERIAL = DSFX_ADDITIVE_MATERIALS['-3621002762312381852'];

// ch0172_home/Oil_01 系統（lobby_particles.json）；uvFrame 曲線常數 1.0×0.9999
// → frame = floor(0.9999×4) = 3（2×2 sheet 的右下角）。
export const CH0172_OIL01 = {
  lobby: 'ch0172_home',
  system: 'Oil_01',
  pathId: '-6485302937690630902',
  uvTiles: [2, 2],
  frame: 3,
  startColor: [1.0, 0.891715, 0.533019, 1.0],
  startSize: [0.2, 0.25],
  startLifetime: [0.7, 1.0],
  material: 'FX_Dirt_02_F_04',
};

// 材質 path_id → DSFX 繪製綁定（2026-10-30 前的白名單：4 個 Additive_0 材質 → 390 顆
// billboard 系統、116 廳；涵蓋 FX_Dirt_01/02 的 oil／dust 家族）。
// 現在主路徑改成資料驅動（見 dsfxBindingFor 的 matShader 分支），這張表只作為
// 「舊資料沒有 matShader 欄位」時的退路，以及 legacy 模式（?dsfx=legacy）的對照組。
export const DSFX_ADDITIVE_BINDINGS = Object.fromEntries(
  Object.entries(DSFX_ADDITIVE_MATERIALS).map(([pid, material]) => [pid, {
    material,
    family: DSFX_FAMILIES['DSFX/FX_SHADER_Additive_0'],
    blendMode: 'add',
    shaderName: 'DSFX/FX_SHADER_Additive_0',
    textures: {},
    note: `${material.name} / DSFX_ADDITIVE_0`,
  }]),
);

// `_Texture` 的 tiling/offset → `_Texture_ST`（fragment 自己做 uv*ST.xy+ST.zw）。
// 這批材質有一半是從 Standard shader 換過來的（m_InvalidKeywords 還留著
// `_ALPHAPREMULTIPLY_ON` 等），`_Texture` 的 tiling 從未初始化 → 序列化成 (0,0)。
// 照字面套用會讓 uv 塌成單一 texel（整顆變單色），但實機錄影
// （Hanako 30s，2026-10-03，`~/Videos/螢幕錄製/螢幕錄製_20261003_221805_30s.webm`）
// 的 boke 是完整貼圖的柔和圓（t=10s/t=26s 出現在右緣、加法增亮、直徑約 130px）
// → 遊戲實際取樣用的是 identity。故 (0,0) 一律視為 identity，非零值照原樣傳。
export function normalizeTexST(st) {
  if (!Array.isArray(st) || st.length < 2) return [1, 1, 0, 0];
  const sx = Number(st[0]) || 0;
  const sy = Number(st[1]) || 0;
  const ox = Number(st[2]) || 0;
  const oy = Number(st[3]) || 0;
  if (Math.abs(sx) < 1e-6 && Math.abs(sy) < 1e-6) return [1, 1, ox, oy];
  return [sx, sy, ox, oy];
}

// 系統 → DSFX 材質參數（_Color 用系統的 matColor／matColorA，ST 用材質 tiling，
// 家族專屬 float 從 matFloats 取；缺值用 Unity 端語意的預設）。
const MAT_FLOAT_DEFAULTS = {
  _Multiply: 1, _RGBRGBA: 0, _Main_Texture_No: 0, _Custom_Data_Offset_Use: 0,
};
// Linear 色彩空間（globalgamemanagers m_ActiveColorSpace=1；libunity Mathf.GammaToLinearSpace
// 0xf4458 — notes_fs_cull_color §2.1、notes_fix2_particles §2）：粒子 vertex color（startColor）
// 由 PSR m_ApplyActiveColorSpace=True 在 Gradient 烘焙 0x685ef0 做 inline g2l，只轉 rgb、alpha 不轉。
// ≤0.04045 → v/12.92；<1 → ((v+0.055)/1.055)^2.4；≥1 → v^2.2。與 renderer/app.js 同名函式逐位相同。
export function unityGammaToLinear(v) {
  if (v <= 0.04045) return v / 12.92;
  if (v < 1) return Math.pow((v + 0.055) / 1.055, 2.4);
  return Math.pow(v, 2.2);
}
// 2026-12-30 libunity 逐指令閉合（notes_fs_deep2_color_shader_review.md＋notes_fs_deep2_bit30_final.md）：
// 材質 m_Colors 的 g2l 由 PropertySheet per-value flags bit30(0x40000000) 控制——0x30989c
// SetColorProperty 僅在 bit30 有設時轉 RGB（alpha 不轉）；0x313eb8 只依既有 bit30 決定是否 g2l。
// 完整載入鏈：Shader 載入（0x9c6eb8→0x3205fc→0x31d69c）建 m_DefaultProperties 時，Color 型別
// （m_Type=0）走 0x31d958 cbz w9,#0x31d9b4：`tbnz w8,#4`（dump.cs:1127232 ShaderPropertyFlags.HDR=16）
// 若為 HDR 則跳過 `mov w22,#1`，保留 w22=(m_Flags>>5)&1（Gamma=32）傳給 0x31da0c bl 0x30989c。
// 之後 Material::BuildProperties（0x306d0c）以 0x306f4c memcpy 連 bit30 旗標陣列一起拷貝，再於
// 0x320e8c→0x320fec 以 w3=0 寫入 m_SavedProperties.m_Colors（0x311d98 複製亦原樣保留 bit30）。
// 79 筆 shader 普查：所有 DSFX/*／WAKAMOFire*／Lobby_Order 的 _Color/_Color0 皆為 m_Flags=16（HDR=1、
// Gamma=0），且 DSFX_FAMILIES 未綁任何非 HDR shader；故序列化值直通 shader，不再 g2l。
// 2026-11-20：改為 export，讓 tests/dsfx_binding_smoke_test.mjs 能直接驗證 22 家族的
// uniform 表建構（原本未加 guard 的 `of family.matFloats` 就在這裡拋錯）。
export function materialFromSystem(def, family) {
  const c = Array.isArray(def.matColor) && def.matColor.length >= 3 ? def.matColor : [1, 1, 1];
  const ca = family.colorAlpha ? (Number(def.matColorA) || 1) : 1;
  const m = {
    ...ADDITIVE_PRESET,
    name: def.matShader || 'DSFX',
    _Color: [c[0], c[1], c[2], ca],
    // `_Color0` 是幾族的實際顏色槽（2_Roz／WAKAMOFire 的 fragment 讀它）；材質
    // matParams.colors 沒給時沿用 matColor（WAKAMOFire 的橘紅就是走這條）。同為 m_Colors，不二次 g2l。
    _Color0: [c[0], c[1], c[2], ca],
    _Texture_ST: normalizeTexST(def.matTexST),
  };
  // 2026-11-20 修：原本是 `for (const k of family.matFloats)`，但 2026-11-19 新增的 6 個
  // 家族（Flowmap_0 / Explosion_Smoke / WAKAMOFire×3 / Lobby_Order）spec 沒有 matFloats，
  // 這一行會丟 `family.matFloats is not iterable`，導致那些材質的 uniform 一個都沒送 GPU
  // （ch0144_home 的 4 顆 BLK Dust 煙正好是 Flowmap_0）。改成空陣列 fallback。
  // 迴歸探針：tests/dsfx_binding_smoke_test.mjs（22 家族逐一呼叫 dsfxBindingFor 不得拋錯）。
  for (const k of (family.matFloats || [])) {
    const v = def.matFloats ? def.matFloats[k] : undefined;
    m[k] = typeof v === 'number' ? v : (MAT_FLOAT_DEFAULTS[k] ?? 0);
  }
  if (family.paramSource === 'matParams') {
    // 未實作家族的完整參數（dump 的 matParams.floats／colors）：fragment 讀的
    // float 有 20–36 個、1a 家族還讀 m_Colors 的通道選擇器。
    const p = def.matParams || {};
    for (const [k, v] of Object.entries(p.floats || {})) {
      if (typeof v === 'number') m[k] = v;
    }
    // matParams.colors 也是材質 m_Colors，序列化值直通（bit30=0，不 g2l）；floats 不動。
    for (const [k, v] of Object.entries(p.colors || {})) {
      if (Array.isArray(v) && v.length >= 4) m[k] = [v[0], v[1], v[2], v[3]];
    }
    // 多貼圖的 tiling/offset（fragment 自己乘）：每個 sampler 一個 _<slot>_ST。
    for (const slot of family.textures || []) {
      const s = def.matSlots && def.matSlots[slot];
      m[`${slot}_ST`] = normalizeTexST(s && s.st);
    }
  }
  return m;
}

// 系統定義（lobby_particles.json 的 systems[]）→ 綁定或 null。
// m_PathID 在 JSON 是字串（負數），統一轉字串比對。
// renderMode=4（Mesh）不接：mesh 粒子有自己的幾何與 MESH_PARTICLE shader，
// DSFX billboard 會把 mesh 換成 quad（Step_0 的 30 顆系統就是這種）。
//
// mode：
//   'auto'（預設）＝資料驅動：matShader 命中 DSFX_FAMILIES 就綁
//   'legacy'      ＝只認 2026-10-30 前的 4 個硬編 path_id（A/B 對照）
//   'off'         ＝全部退回 Sprite 路徑（A/B 對照）
export function dsfxBindingFor(def, mode = 'auto') {
  if (!def || mode === 'off') return null;
  const pid = def.material && def.material.m_PathID;
  if (pid == null) return null;
  // renderMode=4（Mesh）自 2026-10-31 起也支援：引擎改用 MESH_GEOM 的幾何
  // （createDsfxMesh），不再把 mesh 換成 quad。舊版這裡直接 return null。
  const legacy = DSFX_ADDITIVE_BINDINGS[String(pid)] || null;
  if (mode === 'legacy') return legacy;
  const shader = def.matShader;
  if (shader) {
    const family = DSFX_FAMILIES[shader];
    if (!family) return null;
    // custom data 會寫進 vs_TEXCOORD3.zw（Add）／vs_TEXCOORD4.xy（0／Additive_0），
    // fragment 在 use=1 時拿它當 UV 偏移。**唯一的資料來源是 CustomDataModule**：
    // 模組沒開 → TEXCOORD 恆 0 → 材質的 use flag 無害（2026-10-30/31 兩次普查：
    // Additive_0 4,796 顆與 AlphaBlend 5 顆 CDUse=1 的系統，CDM 全是 false）。
    // 模組有開就保守退回 Sprite（本引擎沒有 custom data stream）。
    // custom data（2026-10-31 第五輪）：t＝age/startLifetime、每顆粒子各自 Evaluate
    // （工單 8 N3 定案）。系統若開了 CustomDataModule 但沒有曲線資料，由呼叫端
    // 依 needsCD 退回 Sprite——這裡只標記需求，不做資料判斷。
    if (def.modules && def.modules.CustomDataModule) {
      const texSlots0 = {};
      for (const slot of family.textures || []) {
        const s = def.matSlots && def.matSlots[slot];
        texSlots0[slot] = (s && s.tex) || null;
      }
      return {
        family,
        material: materialFromSystem(def, family),
        blendMode: family.blendMode,
        shaderName: shader,
        textures: texSlots0,
        needsCD: true,
        note: `data-driven / ${family.key} / CD`,
      };
    }
    // 多貼圖家族：把 matSlots 的貼圖資產名帶給引擎（單貼圖家族回空物件）。
    const texSlots = {};
    for (const slot of family.textures || []) {
      const s = def.matSlots && def.matSlots[slot];
      texSlots[slot] = (s && s.tex) || null;
    }
    return {
      family,
      material: materialFromSystem(def, family),
      blendMode: family.blendMode,
      shaderName: shader,
      textures: texSlots,
      note: `data-driven / ${family.key}`,
    };
  }
  return legacy;   // 舊資料（沒有 matShader）→ 退回白名單
}

// 把 Unity HLSLcc 的 GLSL 轉成 Pixi 可編譯的 fragment：
// - UBO block → 一組 plain uniform（Pixi 的 UniformGroup 不需要 UBO）
// - UNITY_LOCATION(x) sampler → plain sampler2D
// - 移除 HLSLCC 的 #if/#define 包裝與 #version（Pixi 會補）
// - SV_Target0 → Pixi 慣用的 finalColor
export function patchFragment(src) {
  let s = src;

  // UnityPerMaterial / UnityPerDraw block → plain uniforms
  s = s.replace(/UNITY_BINDING\(\d+\)\s+uniform\s+\w+\s*\{([\s\S]*?)\};/g, (_, body) => {
    const out = [];
    for (const line of body.split('\n')) {
      const m = line.match(
        /UNITY_UNIFORM\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)(\s*\[\s*\d+\s*\])?\s*;/,
      );
      if (m) out.push(`uniform ${m[1]} ${m[2]}${m[3] ? m[3].replace(/\s+/g, '') : ''};`);
    }
    return out.join('\n');
  });

  // sampler 的 layout(location) 在 GLSL ES 3.00 不合法
  s = s.replace(
    /UNITY_LOCATION\(\d+\)\s+uniform\s+((?:highp|mediump|lowp)\s+)?sampler2D\s+(\w+)\s*;/g,
    (_m, prec, name) => `uniform ${prec || ''}sampler2D ${name};`,
  );

  // fragment output：Pixi 以 finalColor 為慣例
  s = s.replace(
    /layout\s*\(\s*location\s*=\s*\d+\s*\)\s*out\s+(?:(?:highp|mediump|lowp)\s+)?vec4\s+SV_Target0\s*;/g,
    'out vec4 finalColor;',
  );
  s = s.replace(/\bSV_Target0\b/g, 'finalColor');
  // 工單 7 的 frag 原文已是 finalColor，但仍帶 `layout(location = 0) out mediump vec4
  // finalColor;`——Pixi 的 fragment 不需要（也不能吃）location qualifier（實機
  // 編譯錯誤：`ERROR: 0:42: 'layout' : syntax error`）。
  s = s.replace(
    /layout\s*\(\s*location\s*=\s*\d+\s*\)\s*out\s+(?:(?:highp|mediump|lowp)\s+)?vec4\s+finalColor\s*;/g,
    'out vec4 finalColor;',
  );

  // Pixi 自己會加 #version 與 precision；HLSLCC 的包裝全部移除
  s = s.replace(/^#version 300 es\s*$/m, '');
  s = s.replace(/^\s*#\s*(?:define|if|else|elif|endif|ifdef|ifndef|undef|pragma)\b.*$/gm, '');
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

// UV module 的 frame → texture 空間 offset（col/tx, row/ty）。
// Additive_0 的 fragment 是 baseUV * ST + uvOffset；baseUV 用 cell-local 0..1/tx，
// offset 用該 frame 的左上角，取樣範圍才落在單一格內。
export function uvOffsetForFrame(frame, tiles) {
  const tx = Math.max(1, tiles[0] | 0);
  const ty = Math.max(1, tiles[1] | 0);
  const n = tx * ty;
  const f = ((frame % n) + n) % n;
  const col = f % tx;
  const row = Math.floor(f / tx);
  return [col / tx, row / ty];
}
