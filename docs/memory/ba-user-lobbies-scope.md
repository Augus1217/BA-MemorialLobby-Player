---
name: ba-user-lobbies-scope
description: 使用者只有 Hanako／Kayoko／Yuuka 三廳，且這三廳 100% 是 Additive_0（共 32 顆）——新接的 6
  個家族／CD／fudge／trail／anchorRoll 對他的體驗是零收益；驗收與優化應以這三廳像素級對拍為準
metadata:
  node_type: memory
  type: project
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

**使用者帳號只有三個紀念大廳：Hanako、Kayoko、Yuuka**（2026-10-31 告知，這是專案
存在的理由——他想在自己有的廳裡重現遊戲體驗）。

## 這三廳的實際內容（實測）

| 廳 | 系統數 | 家族 | CD 系統 |
|---|---|---|---|
| hanako_home | 13 | 全部 `Additive_0` | 0 |
| kayoko_home | 15 | 全部 `Additive_0` | 0 |
| yuuka_home | 4 | 全部 `Additive_0` | 0 |

三廳**完全沒有** Mask／Distort／Step／1a／Matcap／CustomDataModule／fudge／trail／
alignment=2 roll。使用者實際看到的就是 **32 顆 Additive_0 粒子**＋角色＋水。

**Why**：在那之前我把目標設成「全庫 99.3% 家族覆蓋」，花了多輪接 Mask／Distort／
Step／1a／Matcap（317 顆系統）——那些廳使用者一個都沒有。覆蓋率不等於他的體驗。

**專案的目的（使用者原話）**：「讓我可以把全部廳一次看完，不用刷羈絆等級。」
⇒ 目標其實有兩層，不要混：
- **體驗層**（他自己的三廳）＝像素級對拍，這是唯一能驗的。
- **產品層**（其餘 274 廳）＝**能不能載得進來、畫得出來**；他沒有遊戲畫面可比，
  所以這些廳的品質保證只能靠「每個數值都是挖來的」（見 [[ba-dug-not-guessed]]）。
⇒ 對 274 廳而言，「素材可得性／可載入性」比「粒子扭曲相位對不對」重要得多。

**產品層的機制已經有了（2026-10-31 查證 Assets README）**：`BA-MemorialLobby-Assets`
每週四由 GitHub Actions 建置並發佈到 Releases，產物是**每廳一包的 `lobby/<Lobby>`**
（spine＋scene＋該廳 BGM）＋ `assets_version.json` 索引；App 啟動做增量更新、
**進大廳時隨需下載該廳包**。
（單廳安裝工具：`Player/scripts/install_lobby_spine.py`。）

## 但「列表」只列已安裝的廳（2026-10-31 使用者提問才發現）

使用者問「側邊列表怎麼只有幾個廳，不是 200 多個嗎」。查證：側邊列表由
**本地 `assets/data/lobby_index.json`** 驅動（`ORDER = Object.keys(idx)`，app.js:8980），
**不是** 277 廳的清單：

- 本地 index 只有 **30 個條目**＝本機已裝 spine 的廳（原始 27＋我測試加的 CH0302／
  CH0113／CH0188）。沒有 spine 的廳點進去也載不出角色，所以不列。
- **277 廳只存在於 `lobby_particles.json`（粒子資料），不是可載入的廳清單。**
- ⇒ **`npm run dev` 永遠只看得到 30 廳**；dev 模式沒有去抓遠端 index。

**未驗證的關鍵一步**：打包／串流版是否會用 `assets_version.json` 的 `lobbies` 表
列出全部 277 廳——若不會，使用者「一次看完所有廳」的目的其實**還沒達成**，
只是素材下載機制存在。兩條修法：①打包後實測列表數量；②讓 dev 在聯網時合併遠端
`lobbies` 表進 `LOBBY_INDEX`。
**不要把「素材可下載」與「列表列得出來」混為一談**——這是本輪最大的認知修正。

### 使用者已選定修法 ②，但目前卡住（2026-10-31）

使用者明確要求「**讓 dev 也能列全部**」。查證結果：

- **零件都在**：`ba-web.js:10` 的 `LATEST_VERSION_URL`、`ba-web.js:698 ensureLobby()`
  （依 `lobbies[lobby].packs` 下載）、`main.js:1039 runEnsureLobby()`、
  `assets_version.json` 的 `lobbies` 表。
- **卡在拿不到遠端 index 的格式**：本機兩個入口都不通——
  worker `https://ba-assets.imlindora.workers.dev/latest/assets_version.json` → **403 Forbidden**；
  GitHub `Augus1217/BA-MemorialLobby-Assets/releases/latest/download/assets_version.json` → **404**。
- **為什麼不能先寫**：若 `lobbies` 條目只帶 `packs`（不含 skel／atlas／png 檔名），
  合併進 `ORDER` 也載不出角色——那要先下載該廳包、再從包裡讀自己的 index，是另一條流程。
  依 [[ba-dug-not-guessed]]，不憑空猜格式寫死。
- **下一步需要使用者提供**（任一）：正確的 `assets_version.json` 網址／repo 是否改名／
  worker 是否要 header 或 token／或把該檔放到專案目錄讓我讀。
  拿到格式後要寫成「遠端失敗就退回本地 30 廳」的防護，不能讓 dev 起不來。

## 粒子層預設是關的（2026-10-31 使用者實際踩到）

`npm run dev` 直接開**看不到任何粒子**——`particlesFxEnabled()` 讀
`settingsPref('ba_particles', false)`，預設 false，藏在「設定 → 實驗性」分頁。
我這幾天跑探針都帶 `fx=1` 所以無感，使用者照預設啟動就以為特效沒做。

三種開法：①設定→實驗性→大廳環境粒子（持久）②URL `#lobby=<Lobby>&autostart=1&fx=1`
③再加 `psOnly=<關鍵字>` 只留名字符合的系統。

開啟後的預期 console 行（可當回歸基準）：

```
[particles] Hanako_home: 13 系統（Star=7 boke=4 dust=2）DSFX=13 排序強制=0
[particles] Kayoko_home: 15 系統 … DSFX=15
[particles] Yuuka_home: 4 系統 … DSFX=4
```

**判讀法**：`DSFX=` 等於系統數＝全部走真 shader；小於＝有系統退回 Sprite；
整行沒出現＝粒子層沒開（`fx` 沒帶或設定沒勾）。

**How to apply**：
1. 評估任何粒子工作前，先問「這影響 Hanako／Kayoko／Yuuka 嗎」；不影響＝正確性
   工作而非體驗工作，可以排後面。
2. 驗收優先序＝這三廳的**像素級對拍**（Hanako 已有 30 秒錄影可逐幀疊圖；Kayoko／
   Yuuka 需各錄 10–15 秒）。全庫其他 274 廳維持「機制正確、未目視驗證」。
3. 不要再用「全庫覆蓋率」當進度指標——對這個使用者，Additive_0 的 32 顆才是 100%。

## 重要推論：他的錄影只能驗證 Additive_0（2026-10-31 使用者自述）

使用者原話：「**我只有 Hanako、Kayoko、Yuuka 三廳。這就是為什麼我想要作這個專案，
讓我可以把全部廳一次看完，不用刷羈絆等級。**」

⇒ 這三廳 100% 是 Additive_0，所以**他拍的遊戲畫面無法驗收 Mask／Distort／Step／
1a／Double／Matcap 任何一個新家族**。那些家族的品質保證只能靠「來源忠實」
（fragment／vertex 原文、typetree、native），不是靠對拍。
⇒ 驗收策略定案：三廳＝**回歸基準**（改動後 DSFX=13/15/4 不能掉）；其餘廳＝
「能載入、能畫、無 console 錯」＋證據等級。

## 列表已修回 285 廳（2026-10-31 稍晚）

從 release `meta` 包取回完整 `lobby_index.json`（285 筆）覆蓋本地 30 筆 → 側欄
現在列 200 多廳；`ensureLobbyAssets`（app.js:7952）會在進廳時下載缺的包。
細節見 [[ba-asset-distribution]]。

## 相關

- [[ba-night8-landing]]、[[ba-dsfx-multitex-mesh]]、[[ba-particle-unimplemented-inventory]]、
  [[ba-asset-distribution]]
