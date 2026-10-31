---
name: ba-workorder10-scope
description: 工單 10 定稿（16 題、464 行、12 小時）——使用者要求「不要客氣、一次寫多一點」，追加
  T11–T16（atlas filter/pma、CH#### 廳名、subEmitter death、trail 可見性、全庫資料自檢、spine 動畫）；
  **T1 的突破口寫進工單：lobby_transforms.json 每廳有 pos[0,-962]＋scale 100**；含派工提示詞
metadata:
  node_type: memory
  type: project
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

2026-10-31 深夜使用者「派了」。定稿 `~/BA-Agent-WorkOrder10.md`（464 行、16 題、12 小時）。
這是**第一次有 12 小時班**（前幾班最長 4 小時），使用者明確要求「不要客氣、一次寫多一點」。

## 三輪修訂的經過（重要的 WHY）

1. **初版**：10 題，把影片驅動的 4 題（相機／速度／逐系統歸因／Star 檢視）排在最前面。
2. **使用者否決**：「不要太過依賴影片…治標不治本…每一行程式碼都要能從遊戲資料找到出處」，
   並問「這高機率只能解決 Hanako 一廳，對吧？」→ **他是對的**。改版成
   階段 A（T1–T8 純資料／native，影片完全不出現）＋階段 B（T9 只有驗收門檻表）。
3. **使用者說「量還是客氣」** → 追加 T11–T16＋時間表重排＋派工提示詞。

## 追加的六題（全部資料驅動，寫之前都先確認過線索存在）

| # | 題目 | 已確認的線索 |
|---|---|---|
| T11 | spine 貼圖管線 atlas 的 `filter`／`pma`（全廳） | Hanako 的 atlas 是 `filter: Linear,Linear`、**沒有 `pma:` 行**（預設 false），而 pixi-spine 預設可能不同 → 半透明邊會整體偏移 |
| T12 | 14 個 `CH####` 廳的官方名稱 | `MemoryLobbyDBSchema.json` 每筆都有 `LocalizeEtcId`（例 CH0344=3214097952），本地化表在 ExcelDB |
| T13 | subEmitter 的 death／collision 事件（35 顆） | 我們只實作 `birth`；先量化「每秒漏幾顆」再決定 |
| T14 | trail 是否真的會顯示（17 顆） | 已實作但**從未目視驗證**；用 `lifetime × 速度` 預測尾長，<2px 等於看不見 |
| T15 | **全庫資料驅動自檢**（不用影片、不用 spine 素材掃 277 廳） | 影片只有 Hanako，這是唯一能覆蓋全庫的驗收 |
| T16 | spine 動畫播放（clip／timeScale／loop） | 資料源 `.skel` 動畫名／`lobby_timelines.json`／`clip_graph.json` |

## T1 的突破口（寫進工單，別讓夜班重找）

`~/BA-MemorialLobby-Player/assets/data/lobby_transforms.json` 每廳有
`{"home":{"pos":[0,-962],"scale":100}}`：

- **962 正好是 `app.js` 寫死的 `cameraTargetY`**
- **`scale: 100` 可能與歷史上的「×400 之謎」同源**

而 `app.js` 的註解自承「2800 是**目測值**反解 D≈120」＝可見寬這個全域常數是看畫面猜的。
T1 就是要把相機從資料反解（這對應 [[ba-dug-not-guessed]] 的 smell 條目）。

## 時間分配（必做 vs 延伸）

- **必做**：T1、T2、T8（公式自洽稽核）、T9、T10
- **次優先**：T3、T6、T7、T11、T15
- **延伸（允許 UNRESOLVED）**：T4、T5、T13、T14、T12、T16

## 派工提示詞（已寫在工單末尾，使用者直接貼）

要點：先讀 §0 最高原則與「已結案不要重查」；影片只能在 T9；查不到寫
UNRESOLVED＋已排除＋下一址；三 repo 零寫入、產物只寫 `~/BA-Agent-Output10/`；
一次一個 Electron 且跑完 `pkill -x electron` 驗證；每題 1.5 小時上限。

## 相關

[[ba-dug-not-guessed]]（最高原則的出處）、[[ba-ground-truth-first-clip]]（基準數字）、
[[delegated-agent-delivery-audit]]（驗收夜班交付時對帳用）
