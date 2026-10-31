---
name: workorder8-outcomes
description: 工單 8（夜班 8）交付與翻案結論——查 ~/BA-Agent-Output8/REPORT.md 勿重挖
metadata:
  node_type: memory
  type: project
  originSessionId: sess_9f9e67be-47d0-49ac-b4c9-68c6fed96b99
---

工單 8 已於 2026-10-31 07:50–08:24 交付，全部產物在 `~/BA-Agent-Output8/`
（REPORT.md＋native/*.md 六檔＋data/*.json 五檔＋scripts/ 六支可重跑）。後續 session
先讀該 REPORT，勿重挖。三個翻案級結論：

1. **fudge 排序結案（否定）**：submit 全鏈＝0x75434c→node+0x168 函式指標
   （表 0x139e6b8，renderMode=PSR+0x1c8 分流）→0x7cfee8 批次快取（鍵只選槽）；
   PSR+0x1e0 全 .text 零讀者；per-particle 排序＝CPU SIMD（0x93dd74 跳表，
   Distance 鍵=(100−z)/range，byte≥5 no-op）。白天判別式（|fudge|≥1000 強制前後）
   ＝超遊戲行為，保留但須註明。
2. **alignment no-op 被推翻**：127 顆 alignment=2 billboard 中 94 顆錨點 roll 非恆等
   （22 廳，waterfall 157°/178° 最極端）；逐顆 roll 在
   `Output8/data/alignment_audit.json`（anchorRollDeg 查表即修）。
3. **CD 曲線時間輸入＝粒子正規化歲數 age/startLifetime（每顆各自 Evaluate）**；
   native 閉合留下一址（0x1447a48 API 表 update 端），探針
   `Output8/scripts/probe_cd_time.js` 已備。

其餘定案：renderOrder=m_SortingOrder 全庫 5,220/5,220 驗證；mesh 幾何缺口歸零
（neru/circle3/flare 在 prologdepengroup-assets-_mx-effectsfreezed-mesh bundle）；
maxParticleSize 全庫永不咬（no-op）；ch0172 trail 現狀基本對（2 個休眠 bug 各 1 行）；
tsurugi 漂移粒子側四嫌疑全排除（剩 sprite 通道消費端）。PSR_RENDER §5 兩處修正：
sortMode 與 queue bits 是 max 非 min、0x8af7b8 是布林述詞非排序進入點。
相關 [[ba-lobby-particles-infinity-token]]。
