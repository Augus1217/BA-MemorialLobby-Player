# 工單 8 落地（2026-10-31）：錨點 roll、trail 修正、mesh 幾何補齊

夜班產物在 `~/BA-Agent-Output8/`（N1–N7 全交，無跳號）。本檔記錄**白天實際改了什麼**。

## 1. 錨點 roll（N2）——推翻「alignment=2 可 no-op」

夜班掃 127 顆 alignment=2 非 mesh 系統的發射器 Transform 全鏈：**94 顆 roll 非恆等**
（22 廳，−180°..+180°，waterfall 157°/178° 最極端），33 顆安全；出平面傾角 ≤0.02。

- 資料：`assets/data/alignment_roll.json`（`{ps_pid: deg}`，95 筆；由
  `BA-Agent-Output8/data/alignment_audit.json` 轉出）。
- 引擎：`spawnParticle` 把 roll 存進 `p.anchorRoll`（rad），
  `rotOut = -(p.rot0 + rotOL + p.anchorRoll)`——Pixi 的負號慣例與現有 rot0 一致。
- A/B 閘：`?anchorRoll=off` 回到改動前（純 View 朝向）。
- **未定**：符號（+／−）尚未用遊戲畫面裁決；夜班指定 ch0188/ch0293 的 waterfall 定案。
- 場景擺放旋轉（lobby scene instance）未計入——夜班標 caveat，需 dump 補 `emitterPlacementQuat`。

## 2. Trail 兩個休眠 bug（N5）

| # | 真值 | 舊碼 | 修正 |
|---|---|---|---|
| 7 | sizeAffectsLifetime＝粒子 **SIZE** 乘 trail 壽命 | 乘 `p.life`（秒） | `p.baseSize` |
| 8 | widthOverTrail t=0 在粒子端 | 直接取 `u`（方向反） | `trailWidthAt(td, 1−u)` |

兩者對現有 17 顆皆休眠（sizeAffectsLifetime=false、width 常數 0.5）→ 畫面不變，
屬正確性修正。仍未定：trail lifetime 單位（秒 vs 粒子生命倍數，差 ±20%），需 ch0172 錄影。

## 3. mesh 幾何補齊（N4）

夜班找出 5 個缺口 mesh 的來源 bundle（`prologdepengroup-assets-_mx-effectsfreezed-mesh-*`）：
neru `FX_Mesh_Sphere_Distort_1/2`（321 頂點）、ch9999 `FX_Circle_01`、ch0113 `FX_Flare_1/Flare_Circle`。

- 做法：把 5 筆補進 Assets `data/mesh_aabb.json`（含 bundle），重跑
  `scripts/extract_mesh_geom.py` → **55/55 mesh 全解**（含 UV／indices，可直接餵引擎）。
- Player `assets/data/mesh_geom.json` 同步 50 → 55；UV 越界集合 8 → 10
  （`FX_Mesh_Sphere_Distort_1/2`），`psr_render_test` 已改成「成員必須在」而非寫死總數。

## 4. 夜班的其他結論（不改碼）

- **fudge 判別式保留但定性為「超遊戲近似」**：`depth+k×fudge` 累計 12 條路徑排除；
  PSR+0x1e0 全 .text 零讀者；sortMode=4＝no-op；`renderOrder==m_SortingOrder` 5,220/5,220 驗證。
- **sortMode**：只有 1（Distance）有鍵 `(100−z)/range`，≥2 全 no-op；平手＝出生序。
- **CD 時間輸入（N3）＝ `age/startLifetime`，每顆粒子各自 Evaluate**（資料面定案）。
- **maxParticleSize（N6）**：門檻 ≥1101px、實際最大 540px → 永不咬，引擎 no-op。
- **tsurugi 漂移（N7）**：粒子側四嫌疑全排除，機制在 sprite 通道消費端。

## 5. 驗證

- `npm run test:unit` 全綠（psr 23、dsfx 89、sort 21）、`vite build` exit 0。
- CH0060_home 實機：10 系統、DSFX=10、console 0 錯、PASS（6 顆帶 roll）。

## 6. 下一步

**custom data stream**（N3 已定案 t＝正規化歲數）：解鎖 244 顆 CDM 系統
（Mask_0 69、Distort_0 30、Step_0 33、Step_Distort 42）。

## UI 稽核（285 廳側欄，2026-10-31）

子代理實測結論：**效能問題不在排序也不在 CSS**（側欄沒有 clip-path／will-change，
`ORDER.indexOf` 比較器在 n=285 下 <0.4ms），真正成本在「每次按鍵重建 ~284 列、
約 2,000 個 DOM 節點」。

| 已修 | 內容 |
|---|---|
| 搜尋 debounce＋IME 守衛 | 150ms debounce；`compositionstart/end` 期間不重繪（CJK 組字每鍵都觸發 input） |
| KR 語音檢查 | 預建 `Set`（原本每次重繪 270 組 × manifest 數千 key 的 `startsWith`） |
| `lobbyGroupInfo` 的 Airi0 分支 | 預建小寫 `Set`（原本每次呼叫 `Object.keys(LOBBY_INDEX)`，每次重繪 8 萬次比較） |

驗證（實機）：側欄 **284 列**；搜尋 `hanako` → **2 列**；清空 → 回到 284。

**未修（無資料來源）**：14 個廳沒有顯示名稱，會露出 `CH0252` 這種技術 ID
（`students_data.csv` 沒有 `ch0*` 列、`char_profiles.json` 無 name 欄位）。
不憑空造名——要補得從遊戲 ExcelDB 的在地化表取。

## 粒子語意稽核與修復（2026-10-31）

子代理逐項核對引擎模擬 vs Unity 語意，找到 5 個問題，已修 5 個：

| # | 問題 | 影響 | 修法 |
|---|---|---|---|
| **1** | **actWin 的 1e9 哨兵**：idle 時 `t=Infinity`，`Infinity < 1e9` 為 false → 所有「開到最後」的窗被誤判關閉 | **1010 顆**（986 顆是 prefab 靜態 active＝本來就該顯示，98 廳） | `b >= 1e9` 視為 Infinity |
| 2 | **Cone(4) 套了 `length`**：Unity 的 Cone 是底面圓盤，length 只對 ConeVolume(8/9) 有效 | 288 顆（47 顆 >500px，ch0217 達 3977px） | 只有 8/9 用 length |
| 3 | **Rectangle(18) 有 z 厚度**：Unity 是 GO 平面內的矩形 | 17 顆（airi boke ±17.9px） | `gz0 = 0` |
| 4 | **prewarm rate 過填**：duration < life 時穩態是 rate×duration，不是 rate×life | 811 顆 >1.5×、98 顆 >10×（最壞 400×） | `rate × min(life, duration)` |
| 5 | **prewarm 沒推進位置**：只改 age → 載入瞬間全部堆在發射器 | 3693 顆有運動的系統 | `prewarmAdvance()` 沿初速推進 age 秒 |
| 6 | **burst `cycles>=1` 被忽略**：每 loop 只發一次（應按 repeat 發 cycles 次）；prewarm 也只收 cycles=0 且 t=0 | 65 條 burst 少發；**1313 顆**漏掉殘粒（1022 顆前 t 秒空白） | tick 用 `firedCount` 按 repeat 連發；prewarm 列舉 `(dur−life, dur)` 內的所有發射時刻 |

### 驗證

- `test:unit` 全綠、`vite build` exit 0
- Hanako：13 系統、活粒子 12→53、console 0 錯
- CH0172：69 系統、活粒子 50→23、console 0 錯
- 像素探針 CH0172：bright 49k、max 255、created 552/released 532/geometries 2、PASS

### 未修（有理由）

- **burst `probability`**（6 條 <1）：dump 沒讀這個欄位，要先補 dump
- **50 顆 intro 無窗系統**在 intro 結束被硬清（Unity 應自然死亡）
- **Sphere/Hemisphere 用 2D 圓盤取樣**（27 顆被壓平）

### burst probability（2026-10-31 補完）

dump 原本沒讀 `Burst.probability`（Unity 每次發射前擲一次，<1 時只有該比例的批會發）。
全庫 **6 條 <1**（airi 5×0.75、mashiro Star 1×0.15）——沒讀就會永遠發，過發 1/p 倍。

- Assets：`bursts[]` 新增 `probability`（`_r(b.get("probability", 1), 4)`）
- 引擎：tick 的兩條 burst 路徑（無限批／cycles≥1）與 prewarm 都先擲 `sys.rng() < probability`
- 重 dump 驗證：`probability<1` 恰 6 條、parity 只多這個欄位
- 實機：Hanako 13 系統／CH0172 69 系統、console 0 錯、像素探針 bright 53k／max 255

### 最後兩項（2026-10-31 補完）

**1. intro 專屬系統的自然死亡**（50 顆）
舊版在 intro 結束（`ft < 0`）時硬清所有粒子。Unity 的 intro 結束是**停發**、
不是 GO 停用，既有粒子應該老化到死。修法：把「窗外（GO 停用）」與
「intro 結束（停發）」拆開——前者照舊硬清，後者設 `sys.noEmit` 並讓更新迴圈
把粒子自然老化；`noEmit` 併進 `oneShotDone` 與 burst 條件。

**2. Sphere(0)／Hemisphere(2) 的 3D 取樣**（27 顆）
舊版與圓盤共用 2D 分支（無 z、徑向律錯）→ 粒子被壓平在一個平面上。
修法：獨立分支做球體積取樣——`r = radius × cbrt(th³ + u(1−th³))`
（`radiusThickness` 為殼層厚度）、球面均勻方向（z 均勻＋方位角均勻）、
半球取 `|z|`（+Z 半邊，與錐的 +Z 一致）。

### 驗證

- `test:unit` 全綠、`vite build` exit 0
- Hanako：13 系統、活粒子 26→60、像素探針 bright 112,858／max 255、PASS
- CH0172：69 系統、活粒子 13→17、console 0 錯
