---
name: ba-particle-sorting
description: 粒子透明佇列排序落地（2026-10-31）——sortingFudge 不是浮點深度（10 條 CPU 路徑已排除，它只是
  draw-call 批次 hash 鍵）；唯一可用語意是 |fudge|≥1000 的「強制前/後」布林旗標；修正了 ch0302 煙火被 boke
  蓋住的實疊錯；A/B 閘 fudge=off
metadata:
  node_type: memory
  type: project
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

**狀態：已落地（Player 未 commit）**。`renderer/particle-sort.js`（純函式
`particleSortKey`）＋ `app.js` 的 `particleLayer`／`particleBehind` 分流；
文件 `docs/particle-sorting.md`，測試 `tests/particle_sort_test.mjs`（21 assertions）。

## 事實（勿重推）

- **`sortingFudge` 不是深度權重**。夜班 4 `FUDGE.md` §2–§6 ＋ 夜班 5 `FUDGE_N3.md`
  合計排除 **10 條 CPU 路徑**：fudge raw bits → `0x32cb24` hash → draw-call 批次鍵
  （`0x754524`→`0x7545a0` `blr x9`，參數 `(list, 旗標, hash, index)`，之後無 fcmp）。
  il2cpp 全 dump 只有 `ParticleSystemRenderer.sortingFudge` 屬性宣告、**0 個呼叫者**。
  ⇒ `depth + k×fudge` 不存在，`k` 不需要也不該發明。
- **唯一可用語意**：`|fudge| ≥ 1000` → 強制前/後（負→前、正→後）；`<1000` 忽略。
  依據＝分佈：`−50000` 煙火（ch0113 13／ch0302 8）必須最前、`−30000` glow 在前、
  `+550/+560` starline 在後；487 顆 `fudge=1.0` 與 4,549 顆 `0` 在資料上不可區分。
  全庫 `|fudge|≥1000` 只有 **21 顆**（19 煙火＋2 glow，僅兩廳）。
- **修掉的真實疊錯**：ch0302 11 顆 boke `renderOrder=6`（zIndex 6）原本壓在
  19 顆煙火（order=0、fudge=−50000）之上 → 修正後煙火 zIndex 1000。
  `FUDGE_ZINDEX_OFFSET=1000` 必須大於 `renderOrder` 值域（dump 實測 −2…6）。
- `sortMode`（49 顆）1/2/3＝Distance/Oldest/Youngest 已定、`4` 未裁決；
  加法混合可交換 → 低優先，等夜班 8 N1。
- `|fudge| ∈ [50,1000)`（−800 mesh 大廳／−500／±50）方向推定一致但 native 未證實，
  **目前不套用**。

## 驗證與缺口

- 21 assertions ＋ `vite build` exit 0 ＋ `npm run test:unit` exit 0。
- **實機 A/B（2026-10-31，`tests/sort_probe_main.js`）**：CH0302_home fudge=on →
  強制 3 顆、Fireworks maxZ=1000 vs boke 6（PASS）；`EXTRA="&fudge=off"` → 0 強制、
  Fireworks maxZ=0 < boke 6（重現原疊錯）；CH0113_home → 強制 3 顆、1000 vs 1。
- 素材安裝：`Player/scripts/install_lobby_spine.py CH0302_home CH0113_home`
  （skel/atlas 原 bytes＋圖集頁，`lobby_index.json` 兩副本 27→29 廳）。
- **限制**：21 顆強制系統實機只載入 6 顆，其餘 `tex=None` 被「無貼圖映射」濾掉
  （`FX_MAT_Scroll_Step_01_3000` 等，貼圖在未掃 bundle）——屬夜班 7 的
  「43 個貼圖引用在已掃 bundle 外」，要擴 `assets-_mx-effects-*texture*` 重跑 dump。

## 相關

- [[ba-dsfx-normal-path]]：DSFX 家族綁定（同一個 `particleSystems` 迴圈）。
- 夜班前作：`BA-Agent-Output4/native/FUDGE.md`、`Output5/native/FUDGE_N3.md`、
  `Output6/native/PSR_RENDER.md`（pivot/flip/alignment/sortMode）。
