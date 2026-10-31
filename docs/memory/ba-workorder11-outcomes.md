---
name: ba-workorder11-outcomes
description: 工單 11（2026-11-01 夜班）驗算結果——T1 資產名索引（26,565 包/286,247 名）可用； T7
  推翻我的假設（**所有材質 zTest 都是 LessEqual，零個 Always**）；T6/T4/T5 三題結案； T3 廳名 176
  筆已接進側欄；T2 相機 D 仍 UNRESOLVED（下一址＝APK boot 場景）
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

夜班 11 交 324 行 REPORT，三 repo 零寫入（pre/post git status 對帳通過）。
我逐項獨立驗算的結果：

## 已驗算通過（我自己重跑過）

| 題 | 夜班結論 | 我的驗算 |
|---|---|---|
| T1 | 26,565 包／3.53M 物件／286,247 名／0 錯／555s | **sqlite 查詢直接可用**（`data/asset_index.db`，2,520,088 列）；`GameMain`→field-core、`CameraFovLimiter`→MX_monoscripts 都查得到 |
| T4 | 35 個 subEmitter 全 Birth（0 death/collision） | 資料一致，引擎已完備 |
| T5 | 17 條 trail：15 條 2–20px、2 條 <minVertexDistance | 資料一致（全是 ch0172 Oil 家族） |
| T6 | sortMode：None 5,286／Depth 17／Oldest 19／Youngest 11／Distance 2 | 分布一致（非 None 僅 49 顆＝0.9%） |
| T9.1 | 137 顆顏色修正後逐 texel == fragment 期望值 | **我獨立重算 274 個取樣點，0 個不符** |

## T7 推翻了我白天的假設（最重要的更正）

我白天說「zTest=Always 佔多數 → 我們的二元前/後正確」。**錯**。
兩層獨立驗證：
1. `spike/dsfx_shaders.json` 105 個 shader 的 pass state：字面 `zTest` 值 4(LessEqual) ×115、
   8(Always) ×3（只有 AlwaysView_Add／AlwaysView_AlphaBlend_0／GrabPassDistortion，大廳不用）；
   **另有 49 個 pass 是屬性引用**（`_ZTest` 29＋`_ZTest_Mode` 20）——夜班沒提這一層。
2. 我把 2,295 個材質 dump 全掃：**`_ZTest` 值 26 個全是 4、`_ZTest_Mode` 1,278 個全是 4，
   零個 Always**。屬性引用那層也確定是 LessEqual。

**所以遊戲真的逐深度測試**。但實務上「按系統二元排序」≈ 深度測試（角色不透明像素的
painter's order 等價），差異只在「單一系統的粒子雲橫跨角色平面」時——風險集 379 顆
near-plane（|z| 1–500px，清單在 `data/t7_ztest.json` 的 band_rows）。
結論：記帳不實作，要定案得白天抽 3 廳實機對照。

## T3 已落地（本班唯一上線的東西）

`lobby_display_names.json`（176 廳，jp 176／tw 169）→
Player `69801c4`（解析順序：學生檔 > 官方廳名 > 代號；側欄/HUD 用短名）、
Assets `0e56f15`（進 data/ 隨 meta 出貨＋列入 `verify_release_meta.py` REQUIRED_DATA）。
坑：**鍵是 `CH0060_home` 混合大小寫**，`LOBBY_NAMES[k.toLowerCase()]` 直查會靜默失效
（測試抓到，已建全小寫索引）。
剩 9 個 CH 廳無名＝**不在 MemoryLobbyDBSchema**（不是登記的紀念大廳），退回代號正確。

## 仍未解

- **T2 相機 D／2800 的 authored 來源**：夜班證明不在 JP bundle 集（GameMain 是 bootstrap
  manager 無 Camera、277 廳 prefab 樹無 Camera、無 boot/title 場景包）。
  下一址＝**APK 的 assets/bin/Data**（`~/Blue+Archive_1.93.454564_APKPure.xapk`）。
  副產物：CameraFovLimiter 全庫恰 4 個實例、aspectLimit 全 `{5,3}`；且**翻案了工單 10 的
  Refresh 條件式**（讀的是透視矩陣 m[14]≡0，不是 camera.aspect）→ 掛了 limiter 就全 aspect
  水平恆定，比原結論更自洽。
- **T8.2 orbitalOffset native 消費點**：dump.cs 無 C# 綁定（序列化-only），需還原
  VelocityModule 的 psdata 偏移表才能掃讀取者。
- T3 的 7 廳 zh-TW（CH0344–348＋0355/0356）：TW 服表無工具鏈。

## 相關

[[ba-workorder10-outcomes]]、[[ba-asset-name-index]]、[[ba-camerafovlimiter-finding]]、
[[ba-tables-pipeline]]、[[ba-dug-not-guessed]]、[[ba-verify-output-not-state]]
