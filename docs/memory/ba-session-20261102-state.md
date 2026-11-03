---
name: ba-session-20261102-state
description: 2026-11-02 狀態快照——UI Kit v3 上線（遊戲 NGUI 真 sprite）；工單 11/12/13 全部驗算收案；
  **方法論確立「從資料推規格、不要用量測找答案」**；兩個 shader 家族定案（98 廳 MX 頂點色多套 gamma）； 工單 14（修 6 項）與
  15（驗值）已寫好待派；release 仍是 v2026.1031.0（之後的修正都只在 source）
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 这两天（11-01 → 11-02）做完的

| 項 | 落地 |
|---|---|
| **UI Kit v3** | 面板/按鈕/分頁/勾選全換遊戲 NGUI Common atlas 真 sprite＋遊戲 mColor tint；Player fc8ca1a／Assets 23930f2。見 [[ba-ui-theme-kit-v3]] |
| **HUD 圖示** | 改用遊戲原版 sprite（CSS mask 上色，白 sprite×深藍墨 tint）；Player 2b78095 |
| **工單 11 驗算** | 廳名 176 筆上線；T7 推翻我的 zTest 假設（全庫 LessEqual 零 Always）。見 [[ba-workorder11-outcomes]] |
| **APK 取證** | boot 相機真值（perspective vfov 10°/near 9/far 100）；發現 **UIManualScaleByAspect**（19.5:9 ×1.0→4:3 ×1.15）並實作；**可見寬 2800→3000**（眼球量測 −0.15%）。見 [[ba-apk-boot-camera-truth]] |
| **工單 12 驗算** | 顏色幾乎全對；「多 17% 暗像素」是相位假象；全庫零 Bloom 零 Tonemapping；water 結案（alpha 0 非缺口）；zTest 重校（使用者三廳僅 5 顆）。見 [[ba-workorder12-outcomes]] |
| **工單 13** | 27 題全交（<2 小時）：**兩個 Spine shader 家族**、6 項不一致（都不在你三廳）、dumper `m_ValidKeywords` bug。見 [[ba-workorder13-delivery]] |
| **工單 14** | 6 項修正落 `night14`（F1–F5＋R1），22 測試綠；見 `~/BA-Agent-Output14/` |
| **工單 15** | 23 題全交：獨立參考實作＋835,569 項值對照（14 項 float 噪聲）＋27/27 解析器 bounds；**收穫已落地成 Player 的 L3 迴歸閘**（`tests/spine_value_golden_test.mjs`＋`scripts/spine_ref/`＋`npm run verify:spine`）；golden 放 Assets `testdata/`。見 [[ba-workorder15-scope]] |
| **physics inheritance 結案** | C# 原始碼證明是 root-motion 注入開關，70 廳根節點靜止 ⇒ **no-op 不需實作**。見 [[ba-physics-inheritance-factor-closed]] |
| **notex 修正** | 無貼圖材質改用 Unity 預設白（2 顆真閃光救回、11 顆 MXDefaultMaterial 正確丟棄）；uPanini resize 落後修掉。Player c751b2b／d7b98ff |

## 方法論的轉向（最重要）

使用者點破：「凡測量必有誤差，像隻無頭蒼蠅一直量、一直測，真的是你想走的路嗎？」
→ 我承認並確立：**不要驗輸出，要驗實作**。
一天內同一個「輸出比輸出」結構騙我四次（11% 尺度／boke／CA uv／光效 50 倍），
而真正解決問題的全來自資料。詳見 [[ba-spec-from-data-not-measurement]]
與 [[ba-verification-hierarchy]]（四級驗證層級）。

## 待派

- **工單 16**（`~/BA-Agent-WorkOrder16.md`，489 行／28 題）：**發現完整性審計**——證明沒有漏掉
  遊戲裡的效果。派工前調查已抓到：prefab 6,236 顆 ParticleSystem vs 產品資料 5,335 顆
  （差 901 顆、244/277 廳）、`PSR m_Enabled` 沒進資料、18 個 lobby prefab bundle 未比對、
  11 個 Animator 有非空 controller、`effectsfreezed` 114 個 prefab bundle 從沒掃過。
  見 [[ba-workorder16-discovery-audit]]。派工提示詞在 §13。

工單 14 已 merge（Player `2d4ec5c` 之前的 5 個 commit）；工單 15 的收穫已落地成
L3 迴歸閘（見 [[ba-workorder15-scope]] 收尾一節）。

## 仍未解（誠實帳）

- **physics 跨時間軌跡等值性**（29,639 條／70 廳）：inheritance factor 已結案 no-op，
  但「跑出的軌跡和遊戲一樣嗎」仍 UNRESOLVED（單 t 值法測不到）
- **齊全性未知**：粒子層 prefab 6,236 vs 產品 5,335（901 顆未分類）→ 工單 16
- 3 廳 `.skel` 解析失敗（ch9996/hare/juri）
- 22 廳 extra mesh 未渲染（全屏 bg quad＋LensDirt；你三廳不受影響）
- Hanako 80–95 殘差：13 班 T17 說「我們的值符合規格、遊戲影片反而與規格衝突」
  → 閉案條件＝同變體逐幀對照（唯一合法量測）
- AnimationState 多軌混色（talk/idle 切換）：L3 用單動畫 setup-blend 繞過
- **release**：v2026.1031.0 之後的所有修正（aspect 層、可見寬 3000、notex、UI v3、
  WO14 六項、L3 閘）都只在 source 與本地 `main`，**尚未 push、也未發新版**

## 環境提醒

- 16 GiB：Electron 一次一實例，跑完 `pgrep -a electron` 驗歸零
- `/tmp` 是 tmpfs：探針 userData 用 `~/.cache/ba-probe`
- 使用者會平行動 repo：只 stage 自己的檔案，絕不 `git add -A`
- 解包暫存：`~/BA-APK-Dig`（XAPK 拆出的 base.apk 與 boot 場景，103MB，保留供後續挖）
