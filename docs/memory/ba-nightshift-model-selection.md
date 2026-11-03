---
name: ba-nightshift-model-selection
description: 夜班模型選型的判準——不是「誰最聰明」，而是「這班的失敗模式是什麼、哪個模型最容易踩」。 工單 16 選 GLM 5.3
  Flash：因為它的形狀（讀規格→逐項審→寫 ledger）正好對上工單 13 交出的乾淨 conformance table；Qwen
  的語意讀錯／敘述漂移是這班最致命的失敗模式；DeepSeek 1/3 速度會「沒跑完 卻宣稱 MISSING=0」；Hy3 200k 上下文放不下。
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 可選模型與已知特性（2026-11-02 使用者提供）

| 模型 | 特性 |
|---|---|
| GLM 5.3 Flash | 速度快；WO13（27 題實作審計）交出乾淨 conformance table；WO15 卡在「從零寫 parser」＋背景迴圈 OOM |
| Qwen 3.8 Flash | 速度快、產量大（WO15 接手交出 835,569 項對照）；**但 4 個缺陷裡 3 個是「產物對、描述錯」，1 個是語意讀錯** |
| DeepSeek V4.1 Flash | **智商最高，但速度約前兩者的 1/3** |
| Hy3 | 較弱，**只有 20 萬上下文** |

## 選型判準（寫成可執行的流程）

1. **先問「這班最主要的失敗模式是什麼」**，再問「哪個模型最容易踩」。
   - 硬工程／從零寫 parser → 看誰被證明扛得住（GLM 在 WO15 這裡翻車過）。
   - 逐項審規格＋寫帳（ledger／conformance table）→ GLM（WO13 證明）。
   - 大產量吞吐 → Qwen（WO15 證明），但要配「報告句子→產物」回查閘。
2. **速度是風險不是優點**：`DeepSeek 1/3 速度` 對 30 題＋700 bundle 的班幾乎必然交不完，
   而**「沒跑完卻宣稱 MISSING=0」比沒派更糟**——一份不完整的審計會被誤讀成完整審計。
3. **上下文要看最壞情況**：工單＋分批 dump＋多份 ledger 一起放，200k 會在中途截斷。
4. **工單本身能不能封死該模型的已知弱點**——若能（如 WO16 §0 已用 ulimit／一次一 bundle／
   禁背景迴圈封死 GLM 的 OOM），風險就從「選型問題」變成「已控制」。

## 工單 16 的決定：GLM 5.3 Flash

理由：這班最怕的是**語意讀錯＋過度宣稱**（要交的是 6,236 顆逐一分類的 ledger 與
「MISSING=0」的陰性證明）。GLM 在 WO13 同樣形狀（讀規格→逐項審→寫報告）交出的是
沒有「大致相同」、沒有假證據的表；Qwen 在 WO15 正好這兩種都犯過。GLM 的主要風險
（OOM）已被工單條款封死。

**備援**：若 GLM 卡死改 Qwen，但**強制加閘**——每一句「N/N」都要附 `wc -l`／`jq length`
的回查輸出，否則不收。

## 相關

[[ba-nightshift-model-comparison]]（Qwen 的缺陷形狀與回查閘）、
[[ba-workorder13-delivery]]（GLM 交出乾淨 conformance table 的那一班）、
[[ba-workorder16-discovery-audit]]（本判準的第一個應用）、
[[ba-verification-hierarchy]]（同一種病：拿弱證據冒充強證據）
