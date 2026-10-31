---
name: ba-night3-psr-native
description: 夜班3 PSR 渲染面 native 結論——欄位偏移表、拉伸/夾限/排序公式位址、fudge 是活欄位、UNRESOLVED 六條
metadata:
  node_type: memory
  type: project
  originSessionId: session_845b736e4d4b9a65ed587145803c0aa5
---

夜班工單 3（2026-10-27/28）認領任務 1＋3，產出在 `~/BA-Agent-Output3/`（native/PSR_FORMULAS.md、native/FORMULAS2.md、REPORT-task1.md、REPORT-task3.md；REPORT.md 彙總依工單留給最後一位）。關鍵可重用結論：

- libunity.so native PSR 欄位偏移（accessor 驗證）：m_RenderMode=0x1c8(u16)、m_SortMode=0x1cb(byte)、m_SortingFudge=0x1e0、m_Flip=0x1fc(float3)、m_RenderAlignment=0x1ec（typetree 實名，不是 m_Alignment）、freeform=0x20c。
- 渲染呼叫鏈：BakeMesh 0x942578 → 參數彙集 0x941b54（param struct 在 render context+0x460）→ 分派 0xaa6fec → Stretch builder 0xabcf54／Mesh 0x941094 → 排序前置 0x93dd74。**用偏移掃描找消費端必須以 context+0x460 基準重掃**（PSR 物件偏移掃描多為跨類誤報，0xdb3xxx/0x51fxxx 都是別的類）。
- 資料結論：22 顆 Stretch 全 velScale=0（len=size×LengthScale，負值反向）；freeformStretching 全庫 false＝死碼；minParticleSize 全 0；maxParticleSize 預設 0.5 viewport 即生效（白天引擎未實作此 clamp，建議補）；sortMode=4 存在且 17 顆=ch0172 全部 trail 系統；m_SortingFudge 是 runtime 活欄位（render node+0x108），但 per-particle 排序鍵（−|p−cam|²、max(0,(100−age))/life）不含它。本庫 17 顆 trail 全同構（Stretch/ribbon1/dieWith=true）——白天近似的缺口全庫不存在，會露餡的只有 UV V 連續映射與彎折接縫。
- gravity 量綱：a_sim=G×modifier 不除 scale，世界加速度掛 sizeWorld 鏈（與 size 同鏈），不是 velMul；G=9.81 常數不在 libunity。
- moveWithTransform：無 managed accessor（dump.cs 0 命中）、Transfer@0x970948 讀入但不消費 → 不實作。ringBuffer mode1（12 顆）=凍結直到替換，白天未實作。
- 工單勘誤：「93 顆 gravityCurve」實為 two-constants（m_Curve 全空）；trail 材質=m_Materials[1]（無 m_TrailMaterial 鍵）；−50000 fudge 是 ch0302 Fireworks 非 ch0113。

**UNRESOLVED 六條**（詳 REPORT-task1/3）：①Stretch 速度項暫存器接線（本庫零影響）②node+0x108 排序鍵公式 ③ribbon 邊向量 ④G=9.81 出處（實機確認花瓣是否下沉）⑤moveWithTransform 槽零讀者嚴格證明 ⑥alignToDirection 混合係數。

**Why**: 下一輪粒子拋光（trail strip 化、maxParticleSize clamp、mode1 ringBuffer）與目視驗收會直接用這些公式與位址；重開 native 工作不必重掃。
**How to apply**: 反彙編用 `~/BA-Agent-Output3/scripts/psr_dis.py <rva>`；全庫普查在 `~/BA-Agent-Output3/data/psr_census*.json`；工作日誌/中斷續點在 `~/BA-Agent-Output3/tmp/working_notes.md`。相關：[[ba-particles-axis-frame]]
