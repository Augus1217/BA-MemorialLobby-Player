---
name: workstyle-429-incremental-persist
description: 用戶要求：長工每個確定發現立刻落盤，429 中斷不丟進度；分析步驟拉長思考
metadata:
  node_type: memory
  type: feedback
  originSessionId: session_845b736e4d4b9a65ed587145803c0aa5
---

夜班 3 進行中（2026-10-27）用戶插入指示：「然後，思考久一點。像剛剛那樣我就因為 429 而被中斷。」——此前一個反彙編歸因步驟因 API 限流被掐斷。

**Why**: 長工（夜車/批量分析）遇上 429 會整個 turn 消失；若發現只存在上下文，重跑成本極高。
**How to apply**: 開工即建 `tmp/working_notes.md`（產出目錄內），**每個確定的發現立即 append 落盤**（偏移表、公式、位址、勘誤），不要等收工才寫報告；單一步驟前多想清楚再下工具（減少被掐斷後重試的浪費）。實測這套做法讓 429 中斷後能無痛續做。相關：[[ba-night3-psr-native]]
