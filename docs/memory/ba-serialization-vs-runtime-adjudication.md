---
name: ba-serialization-vs-runtime-adjudication
description: 序列化值 ≠
  執行期值——資料與畫面矛盾時用用戶自有錄影的空間＋時間特徵裁決（不挑一邊信），把結論寫成顯式歸一化並引用錄影；同輪教訓：先量覆蓋率再改架構（4
  硬編材質只涵蓋 390/4,784 顆）
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

2026-10-30 DSFX 第二輪（BA Memorial Lobby Player）產生的兩條工作方法，補在
`draft-926e95c9.../ba-verification-workflow-feedback.md` 第 20/21 條之後。

1. **序列化值 ≠ 執行期值；矛盾時用錄影裁決，不要挑一邊信。**
   材質的 `_Texture` tiling 在 bundle 裡是 (0,0)（換 shader 後的殘留），照字面
   餵進 fragment 會讓 3,395 顆 boke/Star 的 uv 塌成單一 texel（＝全隱形）；但用戶
   自有錄影裡 boke 明明是清楚可見的柔和圓。裁決方法＝在錄影上找**空間＋時間特徵**：
   固定位置閃爍（而非移動）、徑向剖面是圓不是方、加法增亮（亮背景消失／暗處浮現）。
   確認遊戲取樣的是完整貼圖後，把結論寫成**顯式歸一化函式**（`normalizeTexST`）
   並在註解引用那段錄影。這與第 20/21 條不衝突：影片仍是**驗收／裁決**工具
   （用來否證「資料字面值＝遊戲行為」這個假設），不是量測校準工具。

2. **先量覆蓋率，再改架構。** 4 個硬編材質只涵蓋 390/4,784 顆（8%）；先做全庫
   普查（材質 × 系統 × 廳）才知道真正的目標規模，也才會發現「use=1 不是障礙」
   這種把 3,412 顆誤擋在外的假設。改完必配 **A/B 旋鈕**（`dsfx=legacy`／`dsfx=off`）
   與可重跑的截圖探針（`tests/dsfx_ab_main.js`），並在改動前後量 FPS。

**Why**：這輪如果照字面信任序列化值，會把 258 廳的 boke 全部弄成隱形，而且不會報錯；
如果照舊只綁 4 個材質，覆蓋率停在 8% 卻看起來「已完成」。兩個坑都只有「先量、
再對照實機」才會現形。**How to apply**：任何「資料這樣寫，所以引擎應該這樣做」的
推論，先問一句「遊戲畫面同意嗎」；不同意就設計能證偽的錄影特徵，而不是加特例。

關聯：[[unity-material-particle-serialization-traps]]。
