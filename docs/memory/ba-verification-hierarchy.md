---
name: ba-verification-hierarchy
description: 2026-11-02 確立的「驗證層級」四級框架——輸出比輸出（最弱，訊號<變異）→ 公式比公式 （工單 13）→
  **值比值（獨立參考實作 vs runtime 中間值，工單 15）**→ 從原始碼推導（最強）。 工單 13 的 conformance table
  只到第二級；**六層還沒被驗**，其中 physics 約束 **29,639 條／70 廳**——若我們的 runtime 不跑，那 70
  廳的頭髮/裝飾物就是靜止的
metadata:
  node_type: memory
  type: feedback
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 四級驗證層級（從弱到強）

| 級 | 方法 | 訊號品質 | 用在哪 |
|---|---|---|---|
| **L1** | 輸出比輸出（截圖/直方圖/A/B） | **最差**——大廳是隨機動態系統，比的是兩個不同抽樣 | ❌ 已被證明不可靠（一天騙四次，見 [[ba-spec-from-data-not-measurement]]） |
| **L2** | 公式比公式（遊戲 shader 原始碼 vs 我們程式碼） | 好，但**只證「輸入相同時輸出相同」** | ✅ 工單 13 的 conformance table（20 行、6 項 ❌） |
| **L3** | **值比值**（獨立從 .skel 算中間值 vs runtime 實際中間值，凍結時間 t） | **好，且能定位到哪一層錯** | ✅ 工單 15 的方法 |
| **L4** | 從原始碼/資料直接推導（typetree、編譯 ESSL、native 反組譯） | **最強，確定性** | ✅ 相機參數、aspect 公式、blendModeMaterials |

## L2 → L3 為什麼必須補

conformance table 證明「公式對」，但**沒有證明輸入相同**，
也**沒有證明我們的程式在執行期真的算出那個值**。
公式對＋輸入錯＝畫錯。

L3 的對照表（工單 15 T5）設計：

| 類別 | 項目 | 容差 | 超容差時指向 |
|---|---|---|---|
| 骨骼 | worldX/Y/Rotation/Scale | 1e-4 | spine runtime 或動畫取樣 |
| 頂點 | x/y | 1e-3 | attachment 變換或 mesh deform |
| 頂點 | u/v | 1e-6 | **atlas 解析** |
| 頂點 | color rgba | 1/255 | **頂點色合成**（含 C3 家族分流） |

## 六層還沒被驗（工單 13 之後的差距清單）

| 層 | 風險 |
|---|---|
| **Spine runtime 本身** | 我們用 `spine-pixi-v8`（TS），遊戲用 `spine-unity 4.2`（C#）——兩套獨立實作 |
| **physics 約束** | **29,639 條／70 廳**（13 班 T20 普查）。**已澄清**：live 模式確實有跑 physics（autoUpdate=true→Physics.update）⇒「70 廳靜止」不成立；inheritance factor 已結案為 no-op（見 [[ba-physics-inheritance-factor-closed]]）。殘留＝跨時間軌跡等值性未證 |
| **.skel 解析** | 3 廳解析失敗（ch9996/hare/juri） |
| **動畫取樣** | 曲線插值、mix 權重——13 班只有規格，沒驗執行期 |
| **數值精度** | ESSL 顯示遊戲用 mediump 取樣、highp 計算 |
| **時間基準** | delta time 來源、timeScale、掉幀 |

## 資料層還有七個洞（工單 15 階段 C2）

atlas 的 rotate 三態/split/取樣器 wrap｜clipping attachment（Hanako 的 `useClipping: 1`）｜
drawOrder timeline 19 條｜mesh 三角化是照用原始 triangles 還是重算｜
`SkeletonAnimation` 的 20 個 runtime 欄位（`zSpacing`/`fixDrawOrder`/
`physicsPositionInheritanceFactor`…）｜skin 與 attachment 載入｜event timeline。

## 相關

[[ba-spec-from-data-not-measurement]]（L1 為什麼不可靠）、
[[ba-workorder13-delivery]]（L2 的成果）、[[ba-workorder15-scope]]（L3 的執行計畫）、
[[ba-two-spine-shader-families]]（C3 的細節）
