// 其餘四個未實作家族（任務 C）：WAKAMOFire 三變體 + Lobby_Order。
// fragment 逐字保留 GLES3 原文；只由 dsfx-shader.js 的 patchFragment 處理包裝。
// 來源 GLSL：
//   FX_FX_SHADER_WAKAMOFire_s0p0g1.glsl
//   FX_FX_SHADER_WAKAMOFire_Blur_s0p0g1.glsl
//   FX_FX_SHADER_WAKAMOFire_Blur_2_s0p0g1.glsl
//   FX_FX_SHADER_Lobby_Order_s0p0g1.glsl
// 三者差異只在時間係數與縮放常數，各自保留、不合併。

export const WAKAMO_FIRE_FRAGS = {
  'FX/FX_SHADER_WAKAMOFire': `#version 300 es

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
	UNITY_UNIFORM vec4 _Color0;
	UNITY_UNIFORM float _Smooth;
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
};
#endif
UNITY_LOCATION(0) uniform mediump sampler2D _MainTex;
UNITY_LOCATION(1) uniform mediump sampler2D _B;
UNITY_LOCATION(2) uniform mediump sampler2D _D;
in highp vec4 vs_TEXCOORD3;
layout(location = 0) out mediump vec4 SV_Target0;
vec4 u_xlat0;
mediump float u_xlat16_0;
vec4 u_xlat1;
mediump float u_xlat16_1;
vec2 u_xlat2;
mediump float u_xlat16_2;
vec2 u_xlat4;
mediump float u_xlat16_4;
void main()
{
    u_xlat0 = vs_TEXCOORD3.xyxy * vec4(1.08000004, 0.889999986, 4.69000006, 1.25) + vec4(-0.100000001, 0.0, 0.75999999, 0.0);
    u_xlat4.xy = _Time.yy * vec2(-0.225000009, -2.25) + u_xlat0.zw;
    u_xlat16_0 = texture(_MainTex, u_xlat0.xy).x;
    u_xlat16_2 = texture(_B, u_xlat4.xy).x;
    u_xlat0.x = (-u_xlat16_2) + u_xlat16_0;
    u_xlat2.xy = vs_TEXCOORD3.xy + vec2(0.0500000007, 0.0);
    u_xlat16_2 = texture(_MainTex, u_xlat2.xy).x;
    u_xlat1 = vs_TEXCOORD3.xyxy * vec4(3.0, 4.0, 1.21000004, 1.63999999) + vec4(5.82000017, 0.0, -0.100000001, 0.0);
    u_xlat4.xy = _Time.yy * vec2(-0.997500062, -1.125) + u_xlat1.xy;
    u_xlat16_1 = texture(_MainTex, u_xlat1.zw).x;
    u_xlat16_4 = texture(_D, u_xlat4.xy).x;
    u_xlat2.x = (-u_xlat16_4) + u_xlat16_2;
    u_xlat0.x = u_xlat2.x + u_xlat0.x;
    u_xlat0.x = u_xlat16_1 + u_xlat0.x;
    u_xlat0.x = u_xlat0.x + (-_Smooth);
    u_xlat2.x = (-_Smooth) + 1.0;
    u_xlat2.x = float(1.0) / u_xlat2.x;
    u_xlat0.x = u_xlat2.x * u_xlat0.x;
    u_xlat0.x = clamp(u_xlat0.x, 0.0, 1.0);
    u_xlat2.x = u_xlat0.x * -2.0 + 3.0;
    u_xlat0.x = u_xlat0.x * u_xlat0.x;
    u_xlat0.w = u_xlat0.x * u_xlat2.x;
    u_xlat0.xyz = _Color0.xyz;
    SV_Target0 = u_xlat0;
    return;
}

#endif`,
  'FX/FX_SHADER_WAKAMOFire_Blur': `#version 300 es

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
	UNITY_UNIFORM vec4 _Color0;
	UNITY_UNIFORM float _Smooth;
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
};
#endif
UNITY_LOCATION(0) uniform mediump sampler2D _MainTex;
UNITY_LOCATION(1) uniform mediump sampler2D _B;
UNITY_LOCATION(2) uniform mediump sampler2D _D;
in highp vec4 vs_TEXCOORD3;
layout(location = 0) out mediump vec4 SV_Target0;
vec4 u_xlat0;
mediump float u_xlat16_0;
vec4 u_xlat1;
mediump float u_xlat16_1;
vec2 u_xlat2;
mediump float u_xlat16_2;
vec2 u_xlat4;
mediump float u_xlat16_4;
void main()
{
    u_xlat0.xy = _Time.yy * vec2(-0.225000009, -1.875);
    u_xlat0.xy = vs_TEXCOORD3.xy * vec2(2.0, 0.5) + u_xlat0.xy;
    u_xlat16_0 = texture(_B, u_xlat0.xy).x;
    u_xlat2.xy = vs_TEXCOORD3.xy * vec2(1.08000004, 0.889999986) + vec2(-0.100000001, 0.0);
    u_xlat16_2 = texture(_MainTex, u_xlat2.xy).x;
    u_xlat0.x = (-u_xlat16_0) + u_xlat16_2;
    u_xlat2.xy = vs_TEXCOORD3.xy + vec2(0.0500000007, 0.0);
    u_xlat16_2 = texture(_MainTex, u_xlat2.xy).x;
    u_xlat1 = vs_TEXCOORD3.xyxy * vec4(2.0, 3.0, 1.21000004, 1.63999999) + vec4(5.82000017, 0.0, -0.100000001, 0.0);
    u_xlat4.xy = _Time.yy * vec2(-0.900000036, -1.125) + u_xlat1.xy;
    u_xlat16_1 = texture(_MainTex, u_xlat1.zw).x;
    u_xlat16_4 = texture(_D, u_xlat4.xy).x;
    u_xlat2.x = (-u_xlat16_4) + u_xlat16_2;
    u_xlat0.x = u_xlat2.x + u_xlat0.x;
    u_xlat0.x = u_xlat16_1 + u_xlat0.x;
    u_xlat0.x = u_xlat0.x + (-_Smooth);
    u_xlat2.x = (-_Smooth) + 1.0;
    u_xlat2.x = float(1.0) / u_xlat2.x;
    u_xlat0.x = u_xlat2.x * u_xlat0.x;
    u_xlat0.x = clamp(u_xlat0.x, 0.0, 1.0);
    u_xlat2.x = u_xlat0.x * -2.0 + 3.0;
    u_xlat0.x = u_xlat0.x * u_xlat0.x;
    u_xlat0.w = u_xlat0.x * u_xlat2.x;
    u_xlat0.xyz = _Color0.xyz;
    SV_Target0 = u_xlat0;
    return;
}

#endif`,
  'FX/FX_SHADER_WAKAMOFire_Blur_2': `#version 300 es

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
	UNITY_UNIFORM vec4 _Color0;
	UNITY_UNIFORM float _Smooth;
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
};
#endif
UNITY_LOCATION(0) uniform mediump sampler2D _MainTex;
UNITY_LOCATION(1) uniform mediump sampler2D _B;
UNITY_LOCATION(2) uniform mediump sampler2D _D;
in highp vec4 vs_TEXCOORD3;
layout(location = 0) out mediump vec4 SV_Target0;
vec4 u_xlat0;
mediump float u_xlat16_0;
vec4 u_xlat1;
mediump float u_xlat16_1;
vec2 u_xlat2;
mediump float u_xlat16_2;
vec2 u_xlat4;
mediump float u_xlat16_4;
void main()
{
    u_xlat0.xy = _Time.yy * vec2(-0.225000009, -1.6500001);
    u_xlat0.xy = vs_TEXCOORD3.xy * vec2(2.0, 1.0) + u_xlat0.xy;
    u_xlat16_0 = texture(_B, u_xlat0.xy).x;
    u_xlat2.xy = vs_TEXCOORD3.xy * vec2(1.08000004, 0.889999986) + vec2(-0.100000001, 0.0);
    u_xlat16_2 = texture(_MainTex, u_xlat2.xy).x;
    u_xlat0.x = (-u_xlat16_0) + u_xlat16_2;
    u_xlat2.xy = vs_TEXCOORD3.xy + vec2(0.0500000007, 0.0);
    u_xlat16_2 = texture(_MainTex, u_xlat2.xy).x;
    u_xlat1 = vs_TEXCOORD3.xyxy * vec4(3.0, 3.5, 1.21000004, 1.63999999) + vec4(1.0, 0.0, -0.100000001, 0.0);
    u_xlat4.xy = _Time.yy * vec2(-0.900000036, -0.974999964) + u_xlat1.xy;
    u_xlat16_1 = texture(_MainTex, u_xlat1.zw).x;
    u_xlat16_4 = texture(_D, u_xlat4.xy).x;
    u_xlat2.x = (-u_xlat16_4) + u_xlat16_2;
    u_xlat0.x = u_xlat2.x + u_xlat0.x;
    u_xlat0.x = u_xlat16_1 + u_xlat0.x;
    u_xlat0.x = u_xlat0.x + (-_Smooth);
    u_xlat2.x = (-_Smooth) + 1.0;
    u_xlat2.x = float(1.0) / u_xlat2.x;
    u_xlat0.x = u_xlat2.x * u_xlat0.x;
    u_xlat0.x = clamp(u_xlat0.x, 0.0, 1.0);
    u_xlat2.x = u_xlat0.x * -2.0 + 3.0;
    u_xlat0.x = u_xlat0.x * u_xlat0.x;
    u_xlat0.w = u_xlat0.x * u_xlat2.x;
    u_xlat0.xyz = _Color0.xyz;
    SV_Target0 = u_xlat0;
    return;
}

#endif
`,
};

export const LOBBY_ORDER_FRAG = `#version 300 es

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
	UNITY_UNIFORM vec4 _TextureSample0_ST;
	UNITY_UNIFORM vec4 _Color0;
#if HLSLCC_ENABLE_UNIFORM_BUFFERS
};
#endif
UNITY_LOCATION(0) uniform mediump sampler2D _TextureSample0;
in highp vec4 vs_TEXCOORD3;
in highp vec4 vs_COLOR0;
layout(location = 0) out mediump vec4 SV_Target0;
vec3 u_xlat0;
mediump vec3 u_xlat16_0;
void main()
{
    u_xlat0.xy = vs_TEXCOORD3.xy * _TextureSample0_ST.xy + _TextureSample0_ST.zw;
    u_xlat16_0.xyz = texture(_TextureSample0, u_xlat0.xy).xyz;
    u_xlat0.xyz = u_xlat16_0.xyz * _Color0.xyz;
    u_xlat0.xyz = u_xlat0.xyz * vs_COLOR0.xyz;
    SV_Target0.xyz = u_xlat0.xyz;
    SV_Target0.w = 1.0;
    return;
}

#endif`;

// spec 形狀同 dsfx-shader.js 的 DSFX_FAMILIES。
// WAKAMO 三變體：SrcBlend=5/DstBlend=10 (SRC_ALPHA/ONE_MINUS_SRC_ALPHA) → normal-npm。
//   _MainTex/_B/_D 三張同源貼圖以不同縮放採樣、差值當火焰、_Time.yy 上捲；
//   RGB=_Color0、alpha=(1/((1-_Smooth)))*clamp(diff-_Smooth)。
// Lobby_Order：SrcBlend=1/DstBlend=1 (One/One) → add；fragment 的 a 硬編 1.0。
export const EXTRA_FAMILY_SPECS2 = {
  'FX/FX_SHADER_WAKAMOFire': {
    key: 'extraWakamoFire', frag: WAKAMO_FIRE_FRAGS['FX/FX_SHADER_WAKAMOFire'], blendMode: 'normal-npm', colorAlpha: true,
    textures: ["_MainTex","_B","_D"], usesTime: true, paramSource: 'matParams',
  varyings: { vs_TEXCOORD3: 'vec4(uv, 0.0, 0.0)' },
  },
  'FX/FX_SHADER_WAKAMOFire_Blur': {
    key: 'extraWakamoFireBlur', frag: WAKAMO_FIRE_FRAGS['FX/FX_SHADER_WAKAMOFire_Blur'], blendMode: 'normal-npm', colorAlpha: true,
    textures: ["_MainTex","_B","_D"], usesTime: true, paramSource: 'matParams',
  varyings: { vs_TEXCOORD3: 'vec4(uv, 0.0, 0.0)' },
  },
  'FX/FX_SHADER_WAKAMOFire_Blur_2': {
    key: 'extraWakamoFireBlur2', frag: WAKAMO_FIRE_FRAGS['FX/FX_SHADER_WAKAMOFire_Blur_2'], blendMode: 'normal-npm', colorAlpha: true,
    textures: ["_MainTex","_B","_D"], usesTime: true, paramSource: 'matParams',
  varyings: { vs_TEXCOORD3: 'vec4(uv, 0.0, 0.0)' },
  },
  'FX/FX_SHADER_Lobby_Order': {
    key: 'extraLobbyOrder', frag: LOBBY_ORDER_FRAG, blendMode: 'add', colorAlpha: false,
    textures: ['_TextureSample0'], usesTime: false, paramSource: 'matParams',
    varyings: { vs_TEXCOORD3: 'vec4(uv, 0.0, 0.0)', vs_COLOR0: 'vec4(uTint, uAlpha)' },
  },
};
