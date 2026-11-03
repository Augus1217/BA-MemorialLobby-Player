---
name: ba-workorder15-scope
description: 工單 15（2026-11-02，518 行／23 題）——「值比值」驗證班。 獨立從 .skel 算中間值 vs runtime
  實際值逐項對照。與工單 14（實作班，修 6 項不一致） 並行：14 改程式（night14 分支），15 驗值（零寫入）。含派工提示詞
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 兩班的分工

| | 工單 14（實作班） | 工單 15（驗證班） |
|---|---|---|
| 做什麼 | 把 13 班照出的 6 項不一致**改掉** | 驗證改完之後**值對不對** |
| 寫 repo | `night14` 分支 | **零寫入** |
| 核心產物 | FIXES.md ＋ tests/spine_spec_conformance_test.mjs | audit/intermediate_diff.md ＋ DIFFERENCE_LEDGER.md |

**建議先派 15 的 T1–T3**（獨立參考實作最慢），這樣 14 班改完可以立刻驗。

## 工單 15 的結構（23 題）

- **階段 A（T1–T3）**：獨立參考實作——Python 獨立解析 `.skel`（**禁止用 spine-pixi**，
  否則對照失去意義）→ 動畫取樣（給定 t 算骨骼世界座標）→ 頂點/UV/顏色
- **階段 B（T4–T6）**：runtime 匯出中間值（**必須凍結時間**）→ 逐項對照 → 5 廳 × 4 t
- **階段 C（T7–T12）**：六層未驗（runtime 差異／時間基準／精度／批次／沒渲染的層／分類覆蓋）
- **階段 C2（T15–T21）**：資料層七洞（atlas rotate/split/wrap、clipping、drawOrder、
  mesh 三角化、SkeletonAnimation 20 欄位、skin、event timeline）
- **階段 C3（T22–T23）**：**把驗證固化成迴歸**——golden 向量測試 ＋ `verify_all.sh`
- **階段 D（T13–T14）**：總帳 ＋ 直接回答使用者「修完能確定一致嗎」

## 硬規則（與 13/14 班相同的精神）

1. **禁止量測**（不准截圖/A/B/直方圖）
2. **禁止用 spine-pixi 解 .skel**（對照要有意義）
3. 三 repo 零寫入；產物只寫 `~/BA-Agent-Output15/`
4. Electron 只用於讀 runtime 中間值，一次一實例，跑完 pgrep 歸零
5. **T22 的 golden test 要先對「故意改壞」跑一次確認會 FAIL**
6. 不能砍：T1／T2／T3／T5／T19／T22／T13／T14

## 派工提示詞

在 `~/BA-Agent-WorkOrder15.md` §10，可直接貼。核心一句：
**「你驗的是『值』，不是『公式』，也不是『畫面』——自己從 .skel 算一次，
然後問我們的程式『你算出來是多少』。」**

## 收尾：收穫已落地成專案迴歸閘（2026-11-02）

工單 15 結束後沒有停在報告，而是把 L3 方法變成一等公民：

| 落地 | 位置 |
|---|---|
| 獨立參考實作 | `Player/scripts/spine_ref/`（skel_parser／anim_eval／atlas_parser／vertex_eval／runtime_dump_core／compare_anim_bounds／build_golden.sh）——硬編碼路徑全改成 repo 相對 |
| 值比值閘 | `Player/tests/spine_value_golden_test.mjs`；比骨骼/頂點/UV/三角/頂點色 byte（依 atlas 頁家族分流） |
| 已知噪聲 allowlist | `KNOWN_NOISE` 綁死 `(lobby, clip, t, category, maxItems, maxDiff)`——**不是放寬容差**；只吞 ch0347 Idle t=2 的 14 項 float64 長約束鏈累積（≤1.65e-4 world unit） |
| 一鍵驗 | `scripts/verify_spine_values.sh`＋`npm run verify:spine`（清跑＋sabotage 自證＋可選 `--bounds`）；`npm run test:spine-values` 單跑；併入 `test:unit`，缺 golden/assets 時 **SKIP exit 0** |
| golden fixture | **private Assets repo 的 `testdata/spine_golden/`**（10 檔 5.6MB）＋`testdata/spine_census/`。**刻意放 `testdata/` 而非 `data/`**：`build_assets.py` 只掃 `assets/` 與 `data/`，testdata 不會被打包出貨 |
| 文檔 | `Player/docs/spine-value-gate.md`（證明什麼／不證明什麼）、`docs/physics-inheritance-factor.md` |

**實測**：清跑 10 PASS exit 0、sabotage 4 FAIL exit 1、重建 golden 與 committed **deep equal**、
`test:unit` exit 0。兩個 repo 已 fast-forward merge 進 `main`（Player `2d4ec5c`、Assets `4bd801e`），
**未 push**。

## 相關

[[ba-verification-hierarchy]]（L3 方法的完整框架）、
[[ba-workorder13-delivery]]（L2 的成果與六層缺口）、
[[ba-workorder13-impl-audit]]（13 班的工單設計）、
[[ba-nightshift-velocity]]（為什麼 23 題不算多）、
[[ba-workorder16-discovery-audit]]（下一班：證明「沒有漏」）
