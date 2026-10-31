---
name: unity-material-particle-serialization-traps
description: 讀 BA 的 Unity 2021.3 bundle 時，材質/粒子/shader 的序列化陷阱——shader 名在
  m_ParsedForm.m_Name、_Texture tiling (0,0) 是換 shader 的殘留（m_InvalidKeywords
  洩漏原家族）、粒子 TEXCOORD3=UV/TEXCOORD4=custom data、DSFX shader JSON 的 programs[]
  變體結構與 stage 是字串
metadata:
  node_type: memory
  type: reference
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

2026-10-30 DSFX 第二輪踩到的讀檔陷阱（物件是 Unity 2021.3.56f2 的
`assets-_mx-spinelobbies-*` / `*shaders*.bundle`）。DSFX 的應用面見 BA 記憶
`default-ecb6ae0cbb27cc57/ba-dsfx-normal-path.md`；這裡只記「怎麼讀才不會讀錯」。

- **shader 名**：`Shader` 物件的 `m_Name` 這批烘焙多為空字串，真名在
  `m_ParsedForm.m_Name`（同 `dump_lobbies_full.py` 的做法）。材質的 `m_Shader`
  是 PPtr；本庫 24 個 `*shaders*.bundle` 掃完，同一 path_id 只對到一顆 shader
  （`-4115771715742154417` = `DSFX/FX_SHADER_Additive_0`），可安全用 path_id 索引。
- **`m_TexEnvs` 的 `m_Scale`/`m_Offset` 就是 tiling/offset** → shader 端的
  `<prop>_ST`（`uv*ST.xy+ST.zw`）。**(0,0) 不是「tiling 0」的設計，是換 shader
  後未初始化的殘留**：這批 boke/Star 材質原本是 Standard（屬性表還留著
  `_BumpScale`/`_Glossiness`/`_Metallic`/`_WorkflowMode`/`_SrcBlend`），
  `m_InvalidKeywords` 也留著 Additive_0 沒宣告的 `_ALPHAPREMULTIPLY_ON`、
  `_MAIN_TEXTURE_NO_ON` 等。**判別線索＝`m_InvalidKeywords` 非空 ＋ 屬性表是
  別人家族的**。照字面傳給 fragment 會 `uv*0+0` 塌成單一 texel（實測 boke
  貼圖角落是黑的 → 加法下完全隱形）。
- **Shader 屬性旗標**：`m_ParsedForm.m_PropInfo.m_Props[].m_Flags`，
  HDR=16、NoScaleOffset=4、PerRendererData=2；**0＝有 tiling/offset**。
  `_Color` 是 16、`_Texture` 是 0。
- **粒子頂點流**：`ParticleSystemRenderer.m_UseCustomVertexStreams` ＋
  `m_VertexStreams`。預設是 `false` ＋ `[0,1,3,4]`（Position/Normal/Color/UV），
  這時 mesh 只有 **TEXCOORD0**。DSFX 的 vertex 段把 `in_TEXCOORD0.xy →
  vs_TEXCOORD3.xy`、`in_TEXCOORD1 → vs_TEXCOORD4`，所以 fragment 眼裡的
  TEXCOORD3 是 UV、TEXCOORD4 是 custom data；沒有 custom data stream 時後者是 0。
- **custom data 的唯一來源是 `ParticleSystem.CustomDataModule.enabled`**；
  dump 產品資料的 `modules.CustomDataModule` 就是它（不是 PSR 的 vertex streams）。
- **DSFX shader blob 結構**（`~/BA-MemorialLobby-Assets/spike/dsfx_shaders.json`）：
  `subshaders[].passes[].programs[]`，一個 pass 內每個 keyword 變體是一組
  vertex+fragment。`stage` 欄位是**字串** `'vertex'`/`'fragment'`，不是數字
  （曾用 `stage==8` 判斷 → 0 命中；`8` 只是 `len('fragment')` 的巧合）。
  `Additive_0` 有 4 個 fragment 變體：2 個內容相同、2 個是輸出黑色的 fallback；
  pass0 與 pass1 的程式完全相同（blob 重複計數，去重才是真實程式數）。
- **UnityPy 的 key 型別不固定**：`m_TexEnvs` 的 key 有時是 `str`、有時是
  `{'m_Name': ...}`，取值前要兩種都處理（直接 `.get()` 會 AttributeError）。
- **用 path_id 直接索引共用 bundle 可行**（`m_Externals` 已被烘掉）；貼圖在
  `*-_mxdependency-textures-*` 與 `assets-_mx-effectsfreezed-texture-*`。
  材質只存在於單一烘焙日期（例如 boke 材質只在 2025-07-02），不是「新舊版漂移」。

## 2026-10-31 追加（DSFX 家族與掃描範圍）

- **材質的 `_Custom_Data_Offset_Use` 旗標不是綁定條件。** 唯一的資料來源是
  `ParticleSystem.CustomDataModule`（見上）；模組沒開 → TEXCOORD4 恆 0 → use=0/1
  等價。曾把「use flag=1」當成不可綁條件，結果 Hanako 的 11 顆 boke/Star 從
  DSFX 掉回 Sprite（13→2）。閘門只看 `modules.CustomDataModule`。
- **DSFX 家族 blend 語意（實測 enum，非推測）**：`Additive_0`＝One/One（加法）；
  `AlphaBlend_Add`＝One/OneMinusSrcAlpha（**premultiplied-over**，輸出 rgb 已乘
  alpha，**不是加法**）；`AlphaBlend_0`＝SrcAlpha/OneMinusSrcAlpha（straight-over，
  alpha 不乘 `_Color.a`）。13 個家族的 `needs_backbuffer` 全為 NO——不需要 RT 管線。
- **材質／貼圖 bundle 不只 spinelobbies**：characters／npcs／effectsfreezed／
  URP package（材質）、unitybuiltinshaders（ParticlesUnlit 預設貼圖）。只掃
  spinelobbies 會留下 526 個系統的 `matShader` 未解析；擴掃後降到 1。

關聯：[[ba-serialization-vs-runtime-adjudication]]、[[delegated-agent-delivery-audit]]。
