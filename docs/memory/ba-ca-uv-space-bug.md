---
name: ba-ca-uv-space-bug
description: ⚠️ **此結論已被夜班 12 自己撤回**——CA 的 uv 空間**沒有**問題
  （實測 gUOutputFrame=[0,0,1920,1046]＝畫布，uv 就是螢幕相對）。保留本檔是為了記錄
  「曾經這樣主張、以及為什麼它是錯的」；真正的殘差是樹叢最暗 texel（80–95 bin），根因 UNRESOLVED
metadata:
  node_type: memory
  type: project
---

## 現況（2026-11-01 夜班 12 收尾後的定論）

**CA 公式與 uv 空間都是對的。** 沒有任何 CA bug。

| 項目 | 狀態 |
|---|---|
| CA 公式（3 取樣、`end=uv−c2·dot·A`、`δ=(end−uv)/3`） | **逐行＝URP 2021.3** ✓ |
| ChromaAmount = `intensity × 0.05` | ✓（0.12→0.006）。**工單 12 寫的「×0.2×對角比例」是錯的**，URP 2021.3 沒這回事 |
| CA 的 uv 空間 | **＝螢幕相對**（實測 `gUOutputFrame=[0,0,1920,1046]`，pixi filter frame 被裁到 render surface） |

### 為什麼「uv space bug」是錯的（撤回證據）

1. **執行期實測**：`gUOutputFrame` 是畫布尺寸 1920×1046，不是 postWrap 的內容邊界
   2537×1934。所以 shader 的 `uv = tcoord/k` 還原後就是螢幕相對。
2. **獨立旁證**（panini 亞像素位移）：edge 實測 dx 0.05–0.20px，符合**螢幕相對**預測
   0.18–0.26px，而非 **wrap 相對**預測 1.35–1.60px。

⇒ 兩個獨立量測都指向螢幕相對。早上那個結論是**只讀程式碼、沒讀執行期值**的推論。

## 真正剩下的殘差（UNRESOLVED）

樹叢最暗 texel：**80–95 bin，遊戲在 30 幀裡恆為 0.0%，我們 1.7–5.9%**。

已排除（每一項都做過實驗）：

| 候選 | 怎麼排除的 |
|---|---|
| 貼圖本身 / mipmap / filter / PMA | 遊戲貼圖 **m_MipCount=1（無 mip）**、bilinear、aniso1、straight alpha（`_StraightAlphaInput=1`）；ETC2 解碼與我們 PNG **逐 texel 全等（mean 0, max 0）** |
| sRGB vs 線性域過濾 | numpy 雙線性模擬 scale 0.9–2.2×phase 0–0.75：80–95 差 **≤0.1pt** |
| post 鏈在暗端做怪 | Hanako 的 post config 無 c/s/g/l/gm/cf ⇒ **post＝恆等** |
| 粒子（boke/前後層） | 隱藏後直方圖**逐值吻合**（33.4% vs 33.4%） |
| CA 在貼圖級抬亮暗 texel | 貼圖級 CA 模擬，sRGB/線性兩域 **均僅 +0.2pt** |
| 邊緣/MSAA | 全幅邊緣密度 parity（15.1% vs 15.5%） |

**事實鏈**：atlas 反查顯示對應 texel 全不透明、luma 91–110（我們渲染≈忠實）；
遊戲渲染時把它們抬亮到 ≥96。抬亮者既不是貼圖、不是 post、不是粒子、不是 CA。

下一址（夜班留的）：
(a) 用 **H264 同級參數**重編我們的截圖（排除 codec 差異——VP9 1640k 重編碼沒抬升，
　　但 codec/preset 未必與遊戲錄影相同）；
(b) 以線性 RT ＋ **天空合成層**重現 CA 混色（貼圖級模擬沒有天空合成層）；
(c) 查**遊戲內部渲染解析度**是否高於 1920×1046。

## 教訓

**讀程式碼 ≠ 讀執行期值。** 早上那個「uv space bug」是從 `postWrap` 的程式結構推出來的，
看起來很有道理，但一行 `gUOutputFrame` 印出來就推翻了。
⇒ 任何「A 套在錯誤空間」的宣稱，**先印出那個空間的實際數值**再講。

## 相關

[[ba-dynamic-scene-phase-matching]]（同一班的另一個量測陷阱）、
[[ba-workorder12-outcomes]]（本班完整結論）
