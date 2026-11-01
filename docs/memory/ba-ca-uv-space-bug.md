---
name: ba-ca-uv-space-bug
description: 2026-11-01 夜班 T1 找到的真兇——**CA（色差）套在 postWrap 內容邊界，而 URP 套在
  螢幕空間**；Hanako 現況偏離螢幕中心 +86,+96px 且邊界隨內容浮動 ⇒ 樹叢處 CA 位移只有
  遊戲的 1/2.9，該抬亮的暗 texel 沒被抬亮
metadata:
  node_type: memory
  type: project
---

## 結論（夜班 T1，2026-11-01 11:08）

- **CA 公式本身是對的**：`intensity × 0.05` 的換算正確。
  （白天工單裡寫的「×0.2×對角比例」**不存在於 URP 2021.3**，那是錯的。）
- **錯的是 uv 空間**：URP 的 CA 以**螢幕中心**為原點取樣；我們套在
  **postWrap 的內容邊界**上。Hanako 現況偏離螢幕中心 **+86,+96 px**，
  而且那個邊界會隨內容浮動。
- 後果：Hanako 樹叢處的 CA 位移 ≈ 遊戲的 **1/2.9** ⇒ 該被 CA 抬亮的暗 texel
  沒被抬亮 ⇒ 我們多出 80–95 bin 的暗像素（遊戲任何相位 0.00–0.01%，我們最低 1.72%）。

## A/B 證據（16 拍單調）

CA 越強，樹叢 80–95 暗像素越少：

| CA | 80–95 比例 |
|---|---|
| off | 4.95% |
| on（現況） | 2.74% |
| 螢幕等效 | 1.10% |
| ×3 | 0.92% |
| **遊戲（全相位）** | **0.00–0.01%** |

## 順帶否證的假設（別再走）

- **貼圖取樣鏈完全 parity**（T2）：遊戲貼圖**無 mipmap**、bilinear、aniso 1、
  非 PMA straight-alpha；repo PNG 與 ETC2 解碼**逐 texel bit-identical**（mean=0 max=0）。
  sRGB vs 線性域過濾差 ≤0.1pt。**暗 texel 是貼圖本質**（18.5% 落 80–95），
  遊戲渲染時被抬亮 ≥96——抬亮者就是 CA 的位移混色。
- **邊緣處理非來源**（T3）：全幅邊緣密度 parity（+0.3~0.7pt）。
  樹叢區 +25% 是「貼圖細節沒被 CA 抬亮 ＋ 遊戲側 VP9 模糊」。
- **粒子不是暗像素來源**（T4）：隱藏後逐值吻合。
- **toplight 是常駐暖洗光**（隱藏 → R −32）。
- **背景是單一 slot quad `01-backgrund`**。

## 未解

- 遊戲的 `msaaSampleCount` 還沒讀到（卡在 789 個 CRC 雜湊檔名裡認出
  `globalgamemanagers.assets`）。

## 相關

[[ba-dynamic-scene-phase-matching]]（為什麼白天會量錯）、[[ba-ui-theme-kit-v3]]
