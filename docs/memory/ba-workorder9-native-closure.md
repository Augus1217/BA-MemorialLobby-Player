---
name: ba-workorder9-native-closure
description: 工單 9 結案：CD 時間輸入＝age/startLifetime（每顆×scalar）、trail lifetime＝粒子生命倍數；關鍵 RVA 與前作修正
metadata:
  node_type: memory
  type: project
  originSessionId: sess_c8fa9886-f3a8-4882-93e1-100b373187e1
---

工單 9（2026-10-31，產出在 `~/BA-Agent-Output9/`，REPORT.md 照工單 8 格式）把粒子層最後兩個「推論值」native 結案，零 UNRESOLVED：

- **T1 CD 時間輸入**：`t = age/startLifetime`（正規化歲數 0..1），每顆粒子各自 Evaluate。CDM::Update＝0x983634（派發器 0x95a034 間接呼叫）；t＝B[i]×0.01，B（ctx+0x3c0）由累加器 0x94fa04 每子步 `B += dt×100×C[i]`（C=1/startLifetime @ctx+0x3e0）。恆等式雙鎖：0x943c50（剩餘壽命）＋0x93dfe0（排序鍵，餵工單 8 的 0x949890 排序）。mode0/mode1＝CD 槽開關（Disabled/Vector/Color），非 Scalar/Curve、無 Particle-vs-Emitter 取樣源分流。工單 8 的「實機 CD 探針 A/B」免除。
- **T2 trail lifetime**：**倍數讀法**——`trailLife = Lifetime.Evaluate(t,rnd) × [sizeAffectsLifetime? size:1] × startLifetime[i]`，關鍵＝`fdiv s0,s0,C[i]` @0x99251c（＝×粒子壽命）。17 條 trail ⇒ 尾長＝粒子自己的 startLifetime（0.7–1.x s 浮動）；引擎 tickTrailFor 修法 `lifeV = trailLifetime × p.life`（1 行）。sizeAffectsLifetime 乘 size 非 p.life 也在同函式 native 級確認。
- **前作修正（Output8 N3 漏乘）**：Evaluate 輸出 **× m_Scalar**（0x960e08）；26,000 CD 通道中 25,823 scalar≠1，引擎 evaluateCD 必須乘 scalar。ch0302 Fireworks_1 (1) age=0.2/life=0.45 的 CD1.x 正確值＝0.269888（非 0.2766）。
- 工具遺產：`~/BA-Agent-Output9/scripts/psr9.py`（capstone＋scanoff/scan_movz/callers/dump_transfer）。

相關：[[ba-libunity-reverse-method]]
