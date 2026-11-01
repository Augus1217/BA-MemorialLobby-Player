---
name: ba-apk-boot-camera-truth
description: 2026-11-01 拆 XAPK 取到大廳相機真值——boot 場景 level1 的常駐相機是 **perspective
  vfov 10°／near 9／far 100**，大廳不改它（SetClipPlane=0/SetFieldOfView=0）； **far=100 ⇒
  D<100，與現行 charScale=vw/2800 反解的 D=120 矛盾**； 同時挖到遊戲有
  **UIManualScaleByAspect**（19.5:9 ×1.0 → 4:3 ×1.15，275/277 廳） 這層我們原本完全沒有
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

來源：`~/Blue+Archive_1.93.454564_APKPure.xapk`（172 MB）→ 內含
`com.nexon.bluearchive.apk`（100 MB）→ `assets/bin/Data/level0/level1/level2`
＋`sharedassets*.assets`。**boot 場景是 level1**（244 物件），level0 是登入/logo。
解包暫存放在 `~/BA-APK-Dig/`（不是 /tmp）。

## 相機真值（level1 的 `Camera` GameObject）

```
orthographic = False        ← 透視，不是正交
field of view = 10.0        ← 垂直 FOV（Unity 語意）
near clip    = 9.0
far clip     = 100.0
world pos    = (0,0,0)，identity rotation
```

`assets/data/lobby_camera_config.json`：`SetClipPlane=0`、`SetFieldOfView=0`
（`CameraConfigData` 的欄位語意：0＝不覆寫，見 dump.cs 的韓文 Tooltip）
⇒ **大廳沿用 boot 相機的 10°/9/100，不改**。`FieldOfView: 10.0` 只是同一份資料的
旁證（雙源一致）。

## 硬矛盾：D=120 超出遠平面

現行引擎 `charScale = vw/2800`，註解反解 D=120（除數 200·tan5°·4/3·D）。
但 far=100 ⇒ 角色必須在 100 單位內。**D=120 不可能**。
除數裡的「200」＝2×節點 scale 100 這個假設沒有 authored 背書——
`Hanako_home` 節點的 scale 確實是 100（prefab 樹），但 skeleton 自己的 scale 未知。
其他候選參考面：用 16:9 → D=90；用 2960×1440(2.0556) → D=77.9。兩者都 <100。

**下一址**：skeleton 的實際 scale（SkeletonDataAsset.scale）或大廳 director 是否移動相機。
在拿到之前**不要動 2800**（單一 aspect 的量測無法分離「基準錯」與「缺 aspect 層」）。

## 新發現：UIManualScaleByAspect（我們完全沒有）

每個大廳 prefab 掛一個，`scaleTransforms` 指向角色容器 `HanakoLobbySpine`
（**背景 Hanako_BG 也在裡面** ⇒ 角色與背景一起縮放，相對位置不變）。
序列化值（275/277 廳有）：
- `mostWideScale = 1.0`（[Header]「19.5 : 9 일 때의 확대량」），266 廳是 1.0，9 廳 1.013–1.052
- `mostNarrowScale = 1.15`（[Header]「4 : 3 일 때의 확대량」），274 廳

公式（native `UIManualScaleByAspect.Refresh` libil2cpp **0x3B6DE20**，
主路徑 **0x3B6E044–0x3B6E0C8**；wide 分支 0x3B6DEFC 用 0x18、narrow 分支用 0x1C）：

```
t = clamp((2.1667 − aspect) / (2.1667 − 1.3333), 0, 1)
scale = 1 + (mostNarrowScale − 1) · t
```

即 19.5:9 → ×1.0、4:3 → ×1.15、更窄夾 1.15、更寬夾 1.0。

## 落地狀態（Player 2d53786 → **dfa5bdb**／Assets 0676df3）

`lobby_aspect_scale.json`（275 廳）＋`aspectScaleFor()`＋測試。
**閘已改為預設開啟**（`?aspectScale=off` 可 A/B）——因為基準已經釘住了：

**可見寬 2800 → 3000**。眼球量測（`scripts/gt_eye_metric.py`，4 張遊戲幀
129.82px vs 我們舊版 131.15px）顯示舊版只大 1.02%，但舊版沒有 aspect 層；
把 ×1.0596（@1.836:1）算進去 → 2800 × 1.0102 × 1.0596 = 2997.2 → **3000**。
實測新值 129.6px = **-0.15%**。

⚠️ 這推翻了 `ba-ground-truth-first-clip` 裡「我們大 11%」的舊結論——那是
**不可重跑的量測方法**（沒留腳本，同一批幀用可重跑方法量是 129.8 不是 105.4）。

## 靜態取不到的那一段

大廳 prefab 自己的 scale 鏈是**中性**的：`Hanako_home` 節點 100 ×
`SkeletonDataAsset.scale` 0.01 = 1。所以「1 spine 單位 = 多少世界單位」完全由
**執行期的父階層**決定，而那不在 prefab 裡。

試過並**否決**的路：假設掛在 boot 的 `UI Root`（z=11.430000305175781、
scale=0.000786472694016993）→ 可見高 2543 spine 單位 ⇒ 寬 3391。
實測套用後眼球 114.6px（比遊戲小 11.5%）→ **不成立**。UI Root 只是候選之一。

## 順手抓到的兩個真 bug（同型）

資料未載入時 `LOBBY_NAMES`/`LOBBY_ASPECT` 是 null，快取判斷 `_xxxFor !== DATA`
在 `null === null` 時成立 → 小寫索引永遠不建立 → `_aspectLower.get()` 直接崩潰。
修法：哨兵 `const _UNSET = Symbol('unset')` 初始化 `_xxxFor`。
**混合大小寫鍵**（`Hanako_home` vs 資料的 `hanako_home`）也要小寫索引才命中。

## 相關

[[ba-workorder11-outcomes]]（工單 11 的 T2 把下一址指到這裡）、
[[ba-ground-truth-first-clip]]（1.11× 量測）、[[ba-dug-not-guessed]]
