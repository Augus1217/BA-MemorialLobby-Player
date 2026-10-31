---
name: wo7-key-corrections
description: 工單 7 對既有結論的推翻——0x95d424=stack_chk_fail、CA/LGG/Panini 已實作、(0,0)
  tiling 指紋、G 不在 binary
metadata:
  node_type: memory
  type: project
  originSessionId: sess_ece4853a-01fa-4123-8674-244192ee48ad
---

工單 7 推翻的舊結論（引用時以本條為準）：

1. **工單 5 MESH_UNIT §3 勘誤**：libunity 0x95d424「job 參數束」＝`__stack_chk_fail` 死路徑
   （0x95d3e4 canary `b.ne 0x95d424`；`bl 0xc2e70`＝PLT，.rela.plt GOT 0x13c11a0→dynsym 41
   `__stack_chk_fail`）。「param+0x38/40/48＝mesh 專屬 vec3」作廢。H1（mesh 頂點×size，不除
   bounds、無 0.05）仍是唯一存活；真消費者＝ctx+0x180/1a0/1c0 的讀取者（0xaafca0–0xabc42c 帶狀區）。
2. **工單 7 前提勘誤**：POST_FRAG（app.js L7025）**已實作** CA（UberPost 3 取樣式）／Panini
   （Panini_Generic）／LGG（LutBuilderLdr 式），並已接 lobby_post_components.json 真值
   （prepareLGG＝ColorUtils 換算、resolveLGG 單一來源）。真值：CA 268/270 廳非零 0~0.245、
   panini active 198/270（d=1 crop=1）、LGG gain 非中性 92 廳。
3. **(0,0) tiling 指紋釘死**：77 個 `_Texture` tiling=(0,0) 材質全部帶
   `m_InvalidKeywords=('_CUSTOM_DATA_OFFSET_USE_ON',)` 且只有 `_Texture` 中招＝同一轉換工具
   批次漏初始化；`normalizeTexST((0,0)→identity)` 維持正確。
4. **G=9.81 不在 binary**：float/double 在 libunity+libil2cpp 全 0 命中＝Unity Physics
   專案設定序列化值；引擎用常數 9.81 即可。
5. **AlphaBlend_Add blend 勘誤**：＝One/OneMinusSrcAlpha（premult-over），不是工單猜的
   SRC_ALPHA/ONE；AlphaBlend_0＝SrcAlpha/OneMinusSrcAlpha straight-over。
6. **工單 §2 事實 3 放寬**：keyword 材質＝11/273（bundle 級）；工單的 7＝被大廳引用者（全數確認）。
7. **maxParticleSize**：builder 已見 min/max splat（0xac1f80/84 `ld1r` from x1+0x140/0x144），
   夾限精確式 UNRESOLVED。**startFrame**：typetree `UVModule.startFrame` 已驗（MinMaxCurve，
   加在 frame 相位），dump 未帶需補。
