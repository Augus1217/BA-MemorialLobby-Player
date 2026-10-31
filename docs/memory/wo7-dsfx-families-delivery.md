---
name: wo7-dsfx-families-delivery
description: 工單 7（2026-10-30 夜）產出位置與關鍵結論——DSFX 全家族規格、兩處推翻、白天接手清單
metadata:
  node_type: memory
  type: project
  originSessionId: sess_ece4853a-01fa-4123-8674-244192ee48ad
---

工單 7（2026-10-30 23:03–01:41）全部產物在 `~/BA-Agent-Output7/`（REPORT.md 為總表），
白天接手最短清單在 REPORT.md 中段。相關記憶：[[wo7-key-corrections]]。

要點：
- blob 每 program 的 NUL 後藏**該變體的 keyword 表**（此前被 extract_dsfx_glsl.py 丟棄）——
  變體判定不再需要猜。7 個 keyword 材質全對到 pair 級；Distort_1a {USE,OFF,RGB} 有
  no-shift(pair0 無扭曲)/shift(pair1 有扭曲) 兩候補，白天 harness 對拍裁決。
- needs_backbuffer 13/13＝NO（唯一 GrabPassDistortion 無大廳使用）→ 引擎不需 RT 管線。
- 101 顆材質未解析系統全解鎖（materials_extra.json）：大宗 ParticlesUnlit→AlphaBlend_0
  （Star/boke 家族），AlphaBlend_0 實覆蓋 118 系統/46 廳（原估 50/14）、AlphaBlend_Add 75/20。
- custom_data_curves.json：244/244 CDM 系統曲線（dump_custom_data.py 可重跑）；
  `_CustomData_*_XYXY`＝材質 m_Colors 的 vec4 **通道選擇器**（quantity=CD.xy×sel.xy+CD.zw×sel.zw）。
- RandomColor（mmg state 4）恰 35 系統（random_color_systems.json）；語意＝出生逐粒 lerp，
  引擎 two-constants 路徑已等價、不用改。
- mesh 幾何在 `renderer.meshes[0].path`（dump 的 `mesh` 欄位是 null！）；mesh_geom 命中 72/78。
- water 重校走 go_world3d 解析路徑（免截圖）；hanako quat(0,−0.7071,−0.7071,0)＝(x,y,z)→(−x,z,y)。
