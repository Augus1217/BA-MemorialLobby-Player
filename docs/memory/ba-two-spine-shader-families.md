---
name: ba-two-spine-shader-families
description: 2026-11-02 夜班 13 的頭號發現——277 廳的 Spine 渲染**不是單一 shader**，而是
  兩個家族：官方 `Spine/Skeleton`（418 頁，頂點色做 rgb/a ＋ GammaToLinear 多項式）＋
  Yostar 自訂 `Spine/Skeleton MX Standard`（258 頁，**頂點色直通零轉換**）。
  98 廳走 MX ⇒ 我們對那些廳多套了一次 gamma，tint 可差到 ×0.43/通道
metadata:
  node_type: memory
  type: project
---

## 證據（編譯 ESSL，從遊戲 bundle 直接抽）

`~/BA-Agent-Output13/logs/official_skeleton_gles3.glsl` 與 `mx_standard_gles3.glsl`
（`#ifdef VERTEX` 之後的 `main()`）：

**官方 `Spine/Skeleton`：**
```glsl
u_xlat16_2.xyz = in_COLOR0.xyz / in_COLOR0.www;              // 反預乘
u_xlat0.xyz = u_xlat16_2.xyz * 0.305306017 + 0.682171106;    // Unity GammaToLinearSpace
u_xlat0.xyz = u_xlat16_2.xyz * u_xlat0.xyz + 0.0125228781;   //   的三項式近似
```

**`Spine/Skeleton MX Standard`：**
```glsl
vs_COLOR0 = in_COLOR0;    // 直通，零轉換
```

片段端兩者也不同：官方 `out = tex × vColor`；MX 無條件 `out.rgb = (tex.rgb×tex.a) × vColor.rgb`。

## 普查（688 頁 / 277 廳）

| shader | 頁數 |
|---|---|
| `Spine/Skeleton` | **418** |
| `Spine/Skeleton MX Standard` | **258** |
| MX Portrait / NoiseFlow / PMA Multiply 等 | 12 |

- **98 廳**用到 MX（97 廳純 MX ＋ fuuka 混用），該 98 廳內有 **5,242 條 RGBA timeline**。
- **使用者三廳（hanako／kayoko／yuuka）全部是官方家族**，不受影響。
- keyword 分布：`["_STRAIGHT_ALPHA_INPUT"]` × 419、無 keyword × 269
  —— 與「官方頁有 keyword、MX 頁沒有」完全吻合。

## 我們的偏差（C3）

`renderer/app.js` L466-492 的 `BatchableSpineSlot.color` getter 對**所有廳**做 G2L。
對 MX 廳來說，遊戲乘的是 gamma 域的原值 `t`，我們乘 `G2L(t)`：
t=0.5 時 0.5 vs 0.218 ⇒ **我們暗 ×0.43/通道**；t=1（純白）兩者相同。
⇒ MX 廳的所有非白 tint 我們都過暗。

## 修法（尚未實作）

1. 把 T3 的頁→shader 家族普查出成資料檔（每廳每頁一個 family 標記）。
2. `BatchableSpineSlot.color` 依 family 分流：官方做 G2L、MX 直通。
3. 驗收不能靠截圖（見 [[ba-spec-from-data-not-measurement]]）——
   用「同一 tint 值 t，兩家族各自應輸出多少」的手算表驗。

## 順帶定案的（別再查）

- `Spine/Blend Modes/Skeleton PMA Additive` 在 277 廳 **0 材質引用**＝dead code。
- 兩個家族的頂點輸入都**只有 POSITION/TEXCOORD0/COLOR0**，沒有 dark 通道
  ⇒ **遊戲完全忽略 darkColor/two-color**；我們的 darkTint batcher 是「多做」
  （8 槽／7 廳）。
- Unity 2021.3 的 Material typetree **沒有 `m_ShaderKeywords`**，真值在 `m_ValidKeywords`
  （`docs/game_shader_ref/README.md` 那句 `m_ShaderKeywords = ''` 是讀到不存在的欄位）。
- 官方 shader 的 fragment 對 Hanako 80–95 殘差**逐項相等**（含 half-float ±0 LSB）
  ⇒ 殘差不在渲染公式。

## 相關

[[ba-spec-from-data-not-measurement]]（為什麼這條要用 ESSL 而不是 A/B）、
[[ba-workorder12-outcomes]]
