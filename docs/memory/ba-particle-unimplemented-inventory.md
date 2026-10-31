---
name: ba-particle-unimplemented-inventory
description: BA 粒子層未實作清單的實測盤點（2026-10-31）＋關鍵判斷：瓶頸是 3 個未知公式＋1 條共用管線，不是 357 顆逐一做
metadata:
  node_type: memory
  type: project
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

2026-10-31 使用者要求「先完成」Distort／Step／Trail／Sorting／Alignment 後，我對
`lobby_particles.json` 做的盤點（數字是量出來的，不是估的）：

| 項目 | 受影響系統 | 現況 |
|---|---|---|
| Sorting：`renderFudge≠0` | **786 顆**（40 個不同值） | `renderOrder` 已接（容器 zIndex）；fudge／sortMode 完全沒用 |
| Sorting：`sortMode≠0` | **49 顆** | 同上 |
| Alignment：`alignment=2`（Local） | **313 顆** | 全部當 View billboard 畫 |
| Trail | **17 顆／1 廳（ch0172）** | **已實作**（`tickTrailFor`，sprite 逐點池）——問題是「沒驗過對不對」，不是「沒有」 |
| Distort | **154 顆**（75 billboard＋79 mesh） | 未接 |
| Mask | **75 顆**（69 mesh） | 未接 |
| Matcap_0 | **50 顆**（全 mesh） | 未接 |
| Step_* | **78 顆** | 未接 |

（另：`renderMode=1` Stretch 22 顆、mesh 粒子 253 顆、`mesh` 幾何 296 顆，dump 已有路徑，引擎在做。）

**核心判斷**：357 顆 Distort/Mask/Matcap/Step 不是 357 次工作，它們共用同一條
「mesh 粒子的 DSFX 材質 ＋ custom data stream」管線。

**2026-10-31 更正（重要）**：上面原本列的「3 個沒有儀器的未知」，重讀夜班 4/5/6 前作後
只剩 **1 個**：

1. ~~Unity 排序鍵公式~~ → **已解**（夜班 4 `FUDGE.md`／夜班 5 `FUDGE_N3.md`：`k×fudge`
   浮點深度不存在、fudge 只是批次 hash 鍵；可實作語意＝`|fudge|≥1000` 強制前/後）。
   白天已落地見 [[ba-particle-sorting]]，並修掉 ch0302 煙火被 boke 蓋住的實疊錯。
2. ~~RenderSpace 基向量~~ → **大部分已解**（夜班 6 `PSR_RENDER.md` §4：0=View／2=Local
   由跳表五 builder 釘死；錨點無旋轉時 Local≡View，真正風險只＝127 顆 billboard 中
   錨點帶旋轉的子集，解法是 dump 補 `emitterRotation`，不是 native）。
3. **custom data 曲線的時間輸入** → 仍是唯一真未知（244 顆／158 high），資料與機制全齊，
   只差 t 的定義。已排入工單 8 N3。

**教訓**：夜班 7 的「跳號清單」讓我誤判為「未知」——**跳號≠沒做**，前幾班的
`native/*.md` 有大量已排除路徑；派新工單前必須先 grep 全部前作的已排除清單。


**How to apply**：估工時或派班時，先問「這是 N 顆系統還是 1 條管線＋3 個公式」；
排序鍵優先做，因為它是唯一會讓已驗收部分也錯的項目。補驗收儀器（逐廳 idle 錄影＋
`psOnly` 疊圖）比再讀資料更缺。

關聯：[[ba-serialization-vs-runtime-adjudication]]、[[delegated-agent-delivery-audit]]、
[[unity-material-particle-serialization-traps]]。
