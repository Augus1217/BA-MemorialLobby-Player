---
name: ba-workorder16-outcomes
description: 工單 16（發現完整性審計）交付與我的獨立驗算——MISSING=0 成立（宇宙是推導的： 26,565 bundle
  普查）；但原報告兩個數字錯：ghost 2,414→實際 502（activation_windows 大小寫 bug）、ch0217「25
  顆」→toggle 子樹實際 20 顆（13 顆會發射）。三件修復已落地： psrEnabled、playOnAwake 無窗不播、spine 事件開關窗。
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 交付（2026-11-03 夜班，約 8.5 小時）

30 題／8 階段全交，產物在 `~/BA-Agent-Output16/`（scratch）。三 repo 零寫入（pre/post HEAD 相同）。

**核心成立**：lobby 粒子宇宙 6,803 顆 → 歸屬 lobby 6,236 顆 → 產品 5,335＋null-mat 901，
**MISSING=0**。宇宙是**推導**的（26,565 bundle 全庫普查 → 283,354 顆 PS → 313 個 lobby bundle），
不是宣告的——這是我上一輪指定的判准，達成了。

**頭號發現（自由探索 F-2a）**：ch0217 的 root 掛 `SpineEventToggleObjects`，7 個 inactive
FX 容器由 **spine 事件**開關。我們只建模 Timeline Control 軌 ⇒ 整批丟掉。這是「齊全」的
第二根軸：**不是有沒有 dump 到，是有沒有建模「誰把它打開」**。

## 我驗出的兩個錯數字（報告句子回查產物）

| 原報告 | 實際 | 原因 |
|---|---|---|
| GHOST 2,476／gate 已處理 2,414 | inactive-no-window 實際 **502** | `activation_windows` key 是小寫、scan 的 lobby 是 `CH0176_home`，lookup 大小寫不符 ⇒ 2,144 顆有窗的系統被誤算成幽靈 |
| ch0217「底下 25 顆」 | toggle 子樹 **20 顆**（13 顆會發射） | 25 是該廳「inactive＋會發射」的全廳風險值；toggle 只涵蓋其中 13 顆，另外 12 顆的開啟機制仍 UNKNOWN |
| 審計 exit code 0 | 應該 1 | docstring 寫 GHOST>0 → 1，程式只檢查 MISSING ⇒ 閘門不會失敗 |

## 落地（Player 17766f4／479f514／7d5cd36；Assets 7b7d60b／33a9333）

1. **P1 `psrEnabled`**：dump 補欄位＋`merge_psr_enabled.py` 併回產品資料（5,335/5,335）＋
   `particleGate` 最前面擋。50 顆幽靈（27 廳）消失，含 **Akari 4 顆 rate=1000/s 光柱**。
2. **P2 `playOnAwake=false` 無窗**：7 顆（ch0176 CameraFlash 的 idle 幽靈閃光）。
3. **P7 spine 事件開關窗**：`lobby_toggles.json`＋`toggleOpenNow()`。語意**不是猜的**——
   `dump.cs` 的 `SpineEventToggleObjects` 自帶 Header：
   `이벤트명 = EnableObject | int = 아래 오브젝트 번호` ⇒ 事件名＋`Event.Int`＝toggleObjects 索引，
   窗由 .skel event timeline 決定（ch0217：Idle_01 5–13.3／23.3–30、BG_Loop 3–10／29–33.3、
   Talk_04_M 0.4–4.3）。窗是**動畫本地時間**，要用 `trackTime % duration`，不能套 director 時鐘。

## 閘門（Assets `scripts/audit_effect_discovery.py`）

2×2 對帳：`gameWillDraw`（prefab 真值）vs `prodWillDraw`（產品欄位＋gate 規則）。
MISSING／GHOST_ACTIONABLE／PRODUCT_ORPHAN 任一 >0 → exit 1。現況全 0（OK 4,750／GATED 585）。
scan 輸入在 `testdata/scan/`（**不是 data/**：build_assets 的 rglob 會把 data/ 全打包出貨）。

## 仍未解

- **ch0217 另外 12 顆** inactive＋會發射、不在 toggle 表 ⇒ 開啟機制 UNKNOWN（需 il2cpp xref）
- **110 廳 activation 缺口**（5 廳可即補）、U-1/U-2/U-5（48 個獨立 FX prefab 的 runtime 命運）
- ch0217 本機無 spine 資產 ⇒ P7 **未經目視驗收**（與 trail／ColorBySpeed 同）

## 相關

[[ba-verification-hierarchy]]（齊全的第二根軸）、[[ba-workorder16-discovery-audit]]（派工）、
[[ba-dug-not-guessed]]（Header 註解＝L4 證據）
