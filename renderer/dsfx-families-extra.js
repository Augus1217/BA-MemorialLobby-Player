// 工單 B：DSFX/FX_SHADER_Explosion_Smoke_Blur_Flowmap_0 與 DSFX/FX_SHADER_Explosion_Smoke
// 的 GLSL ES 3.00 fragment（GLES3 / Unity HLSLcc 產物）。兩段都保留原文逐字，
// 連 HLSLCC 包裝（#version / #define / UNITY_BINDING / layout(location / SV_Target0）
// 也留著，交給 renderer/dsfx-shader.js 的 patchFragment() 清理。本檔不 import 任何東西；
// 把這兩個 spec 接進 dsfx.js／app.js 是下一階段的工作。
//
// 來源（2026-11-19 讀到的原文）：
//   /home/augus/BA-Agent-Output39/data/prep/shader_glsl/DSFX_FX_SHADER_Explosion_Smoke_Blur_Flowmap_0_s0p0g1.glsl
//   /home/augus/BA-Agent-Output39/data/prep/shader_glsl/DSFX_FX_SHADER_Explosion_Smoke_s0p0g1.glsl
//
// ── EXPLOSION_SMOKE_FRAG 的時間改寫（檔頭註解，逐行對照）─────────────────────
// 現行 Player 的 vertex 只提供 vs_TEXCOORD3 = vec4(uv, 0.0, 0.0)，不產生原文那
// 三種 float 形態。Unity vertex 裡那三個 float 都是 _Time.y 的純函數（不依賴任何
// 頂點屬性），所以移到 fragment 內逐像素重算，值與原本逐頂點算完全相同：
//   原文 vs_TEXCOORD0 (vec2 uv)
//     → 改寫成 vs_TEXCOORD3.xy；等價：varying 對映就是 vec4(uv,0,0)，.xy 是同一個 uv。
//   原文 vs_TEXCOORD3 (float) = fract(t*0.5+0.5)
//     → 改寫成 fract(_Time.y * 0.5 + 0.5)；等價：Unity vertex 原文即此式，
//       它進 phase0_Input0_1.z，當第一張 _MainTex 取樣的 phase 係數（.zzww 的前兩分量）。
//   原文 vs_TEXCOORD4 (float) = fract(t*0.5)
//     → 改寫成 fract(_Time.y * 0.5)；等價：Unity vertex 原文即此式，
//       它進 phase0_Input0_1.w，當第二張 _MainTex 取樣的 phase 係數（.zzww 的後兩分量）。
//   原文 vs_TEXCOORD5 (float) = abs(2*(0.5-fract(t*0.5+0.5)))
//     → 改寫成 abs(2.0 * (0.5 - fract(_Time.y * 0.5 + 0.5)))；等價：Unity vertex
//       原文即此式，它是兩次取樣的線性混合權重 w（結果 = w*(B-A)+A）。
// 另加一條 `uniform vec4 _Time;`（原文 fragment 沒讀 _Time，改寫後才需要）；
// 四個 in 宣告合成一條 `in highp vec4 vs_TEXCOORD3;`。其餘算式、SV_Target0 寫出
// 與 HLSLCC 包裝全部逐字不動。

export const FLOWMAP_SMOKE_FRAG = `#version 300 es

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
uniform 	vec4 _Time;
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
UNITY_BINDING(0) uniform UnityPerMaterial {
#endif
	UNITY_UNIFORM vec4 _FlowTexRGB_ST;
	UNITY_UNIFORM vec4 _GColor;
	UNITY_UNIFORM vec4 _RColor;
	UNITY_UNIFORM float _Cull_Mode;
	UNITY_UNIFORM float _GColor_Sharpness;
	UNITY_UNIFORM float _GDisappear_Offset;
	UNITY_UNIFORM float _GCustom_Data_Use;
	UNITY_UNIFORM float _Color_Custom_Data_Use;
	UNITY_UNIFORM float _Shadow_Glow_Value;
	UNITY_UNIFORM float _Shadow_Value;
	UNITY_UNIFORM float _Shadow_Value_Data_Use;
	UNITY_UNIFORM float _BDisappear_Offset;
	UNITY_UNIFORM float _BCustom_Data_Use;
	UNITY_UNIFORM float _Shadow_Color_Multiply;
	UNITY_UNIFORM float _FlowSpeed;
	UNITY_UNIFORM float _Flowspeed_Data_Use;
	UNITY_UNIFORM float _ZWrite_Mode;
	UNITY_UNIFORM float _ZTest_Mode;
	UNITY_UNIFORM float _Mutiply;
	UNITY_UNIFORM float _BStep_Glow_Value;
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
};
#endif
UNITY_LOCATION(0) uniform mediump sampler2D _FlowTexRGB;
UNITY_LOCATION(1) uniform mediump sampler2D _MainTexRGBA;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_TEXCOORD4;
in highp vec4 vs_COLOR0;
in highp vec4 vs_TEXCOORD5;
layout(location = 0) out mediump vec4 SV_Target0;
vec4 u_xlat0;
mediump vec2 u_xlat16_0;
vec4 u_xlat1;
mediump vec4 u_xlat16_1;
vec3 u_xlat2;
mediump vec4 u_xlat16_2;
vec4 u_xlat3;
float u_xlat4;
float u_xlat5;
bvec2 u_xlatb5;
vec2 u_xlat8;
bool u_xlatb8;
float u_xlat9;
bool u_xlatb9;
float u_xlat13;
bool u_xlatb13;
void main()
{
    u_xlat0.xy = vs_TEXCOORD3.xy * _FlowTexRGB_ST.xy + _FlowTexRGB_ST.zw;
    u_xlat16_0.xy = texture(_FlowTexRGB, u_xlat0.xy).xy;
    u_xlat0.xy = u_xlat16_0.xy * vec2(2.0, 2.0) + vec2(-1.0, -1.0);
    u_xlatb8 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_Flowspeed_Data_Use);
    u_xlat8.x = (u_xlatb8) ? vs_TEXCOORD4.y : _FlowSpeed;
    u_xlat0.xy = u_xlat8.xx * u_xlat0.xy;
    u_xlat8.x = _Time.y * 0.5;
    u_xlat8.x = fract(u_xlat8.x);
    u_xlat8.xy = (-u_xlat0.xy) * u_xlat8.xx + vs_TEXCOORD3.xy;
    u_xlat16_1 = texture(_MainTexRGBA, u_xlat8.xy);
    u_xlat8.x = _Time.y * 0.5 + 0.5;
    u_xlat8.x = fract(u_xlat8.x);
    u_xlat0.xy = (-u_xlat0.xy) * u_xlat8.xx + vs_TEXCOORD3.xy;
    u_xlat8.x = (-u_xlat8.x) + 0.5;
    u_xlat8.x = u_xlat8.x + u_xlat8.x;
    u_xlat16_2 = texture(_MainTexRGBA, u_xlat0.xy);
    u_xlat1 = u_xlat16_1 + (-u_xlat16_2);
    u_xlat0 = abs(u_xlat8.xxxx) * u_xlat1 + u_xlat16_2;
    u_xlat1.x = (-u_xlat0.x) + _Shadow_Color_Multiply;
    u_xlatb5.xy = notEqual(vec4(0.0, 0.0, 0.0, 0.0), vec4(_Shadow_Value_Data_Use, _Color_Custom_Data_Use, _Shadow_Value_Data_Use, _Shadow_Value_Data_Use)).xy;
    u_xlat5 = (u_xlatb5.x) ? vs_TEXCOORD4.x : _Shadow_Value;
    u_xlat2.xyz = (u_xlatb5.y) ? vs_TEXCOORD5.xyz : _GColor.xyz;
    u_xlat5 = u_xlat0.z + u_xlat5;
    u_xlatb9 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_BCustom_Data_Use);
    u_xlat9 = (u_xlatb9) ? vs_TEXCOORD4.w : _BDisappear_Offset;
    u_xlat5 = (-u_xlat5) + u_xlat9;
    u_xlat8.x = u_xlat0.z + (-u_xlat9);
    u_xlat8.x = u_xlat8.x * _BStep_Glow_Value;
    u_xlat8.x = clamp(u_xlat8.x, 0.0, 1.0);
    u_xlat8.x = u_xlat8.x * u_xlat0.w;
    u_xlat8.x = u_xlat8.x * vs_COLOR0.w;
    u_xlat8.x = u_xlat8.x * _RColor.w;
    u_xlat3.w = u_xlat8.x * _Mutiply;
    u_xlat8.x = u_xlat5 * _Shadow_Glow_Value;
    u_xlat8.x = clamp(u_xlat8.x, 0.0, 1.0);
    u_xlat0.x = u_xlat8.x * u_xlat1.x + u_xlat0.x;
    u_xlat0.xzw = u_xlat0.xxx * vs_COLOR0.xyz;
    u_xlat1.xyz = (-u_xlat0.xzw) * _RColor.xyz + u_xlat2.xyz;
    u_xlat0.xzw = u_xlat0.xzw * _RColor.xyz;
    u_xlatb13 = vec4(0.0, 0.0, 0.0, 0.0)!=vec4(_GCustom_Data_Use);
    u_xlat13 = (u_xlatb13) ? vs_TEXCOORD4.z : _GDisappear_Offset;
    u_xlat4 = u_xlat0.y + (-u_xlat13);
    u_xlat4 = u_xlat4 * _GColor_Sharpness;
    u_xlat4 = clamp(u_xlat4, 0.0, 1.0);
    u_xlat0.xyz = vec3(u_xlat4) * u_xlat1.xyz + u_xlat0.xzw;
    u_xlat3.xyz = u_xlat0.xyz * vec3(vec3(_Mutiply, _Mutiply, _Mutiply));
    SV_Target0 = u_xlat3;
    return;
}

#endif`;

export const EXPLOSION_SMOKE_FRAG = `#version 300 es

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
uniform 	mediump vec4 _Tint;
uniform 	mediump vec4 _Color1;
uniform 	float _FlowSpeed;
uniform 	mediump vec4 _Color2;
uniform 	float _GlowStr;
uniform 	float _DisappearValue;
uniform 	float _DisappearOffset;
uniform 	float _Col2Sharp;
uniform 	float _Col1Sharp;
uniform vec4 _Time;
UNITY_LOCATION(0) uniform mediump sampler2D _FlowTex;
UNITY_LOCATION(1) uniform mediump sampler2D _MainTex;
in highp vec4 vs_TEXCOORD3;
highp vec4 phase0_Input0_1;
layout(location = 0) out mediump vec4 SV_Target0;
vec4 u_xlat0;
mediump vec2 u_xlat16_0;
vec3 u_xlat1;
vec3 u_xlat2;
float u_xlat3;
vec2 u_xlat6;
mediump vec2 u_xlat16_6;
float u_xlat9;
void main()
{
    phase0_Input0_1 = vec4(vs_TEXCOORD3.xy, fract(_Time.y * 0.5 + 0.5), fract(_Time.y * 0.5));
    u_xlat16_0.xy = texture(_FlowTex, phase0_Input0_1.xy).xy;
    u_xlat0 = u_xlat16_0.xyxy * vec4(2.0, 2.0, 2.0, 2.0) + vec4(-1.0, -1.0, -1.0, -1.0);
    u_xlat0 = u_xlat0 * vec4(_FlowSpeed);
    u_xlat0 = (-u_xlat0) * phase0_Input0_1.zzww + phase0_Input0_1.xyxy;
    u_xlat16_6.xy = texture(_MainTex, u_xlat0.zw).xw;
    u_xlat16_0.xy = texture(_MainTex, u_xlat0.xy).xw;
    u_xlat6.xy = (-u_xlat16_0.xy) + u_xlat16_6.xy;
    u_xlat0.xy = vec2(abs(2.0 * (0.5 - fract(_Time.y * 0.5 + 0.5)))) * u_xlat6.xy + u_xlat16_0.xy;
    u_xlat6.x = (-u_xlat0.x) + 1.0;
    u_xlat9 = _DisappearOffset + _DisappearValue;
    u_xlat6.x = (-u_xlat9) + u_xlat6.x;
    u_xlat6.x = u_xlat6.x * _Col2Sharp;
    u_xlat6.x = clamp(u_xlat6.x, 0.0, 1.0);
    u_xlat1.xyz = u_xlat0.xxx * _Color1.xyz;
    u_xlat2.xyz = _Color2.xyz * vec3(_GlowStr) + (-u_xlat1.xyz);
    u_xlat1.xyz = u_xlat6.xxx * u_xlat2.xyz + u_xlat1.xyz;
    u_xlat0.x = u_xlat0.x + (-_DisappearValue);
    u_xlat0.x = u_xlat0.x * _Col1Sharp;
    u_xlat0.x = clamp(u_xlat0.x, 0.0, 1.0);
    u_xlat0.x = u_xlat0.x * u_xlat0.y;
    u_xlat3 = u_xlat0.x;
    u_xlat3 = clamp(u_xlat3, 0.0, 1.0);
    u_xlat0.x = u_xlat0.x * _Tint.w;
    SV_Target0.w = u_xlat0.x;
    u_xlat0.xyz = u_xlat1.xyz * vec3(u_xlat3);
    SV_Target0.xyz = u_xlat0.xyz * _Tint.xyz;
    return;
}

#endif`;

export const EXTRA_FAMILY_SPECS = {
  'DSFX/FX_SHADER_Explosion_Smoke_Blur_Flowmap_0': {
    key: 'explosionSmokeBlurFlowmap0',
    frag: FLOWMAP_SMOKE_FRAG,
    blendMode: 'normal-npm',
    colorAlpha: true,
    textures: ['_FlowTexRGB', '_MainTexRGBA'],
    usesTime: true,
    paramSource: 'matParams',
    varyings: {
      vs_TEXCOORD3: 'vec4(uv, 0.0, 0.0)',
      vs_TEXCOORD4: 'uCD',
      vs_TEXCOORD5: 'uCD2',
    },
  },
  'DSFX/FX_SHADER_Explosion_Smoke': {
    key: 'explosionSmoke',
    frag: EXPLOSION_SMOKE_FRAG,
    blendMode: 'normal-npm',
    colorAlpha: true,
    textures: ['_FlowTex', '_MainTex'],
    usesTime: true,
    paramSource: 'matParams',
    varyings: {
      vs_TEXCOORD3: 'vec4(uv,0.0,0.0)',
    },
  },
};
