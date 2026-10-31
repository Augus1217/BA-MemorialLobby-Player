# 粒子透明佇列排序（renderOrder ＋ sortingFudge）

2026-10-31。接 `renderer/particle-sort.js`（純函式）與 `renderer/app.js` 的
`particleLayer`／`particleBehind` 分流。

## 結論

| 欄位 | 語意 | 實作 |
|---|---|---|
| `renderOrder` | Unity `ParticleSystemRenderer.m_SortingOrder` | 直接當 Pixi `zIndex`；`order<0` 進 `particleBehind`（角色後） |
| `zWorld` | 粒子世界 z（`world3d[2]`） | `order===0 && z<−0.05m` → 角色後 |
| `renderFudge` | `m_SortingFudge` | **只有 `\|fudge\| ≥ 1000` 當「強制前/後」布林旗標**（負→前、正→後）；`<1000` 忽略 |

強制前/後在 `zIndex` 上位移 ±1000（`FUDGE_ZINDEX_OFFSET`），大於 dump 實測的
`renderOrder` 值域（−2…6），保證「強制最前」真的在最前。

## 為什麼不是 `depth + k×fudge`

夜班 4（`~/BA-Agent-Output4/native/FUDGE.md` §2–§6）＋夜班 5
（`~/BA-Agent-Output5/native/FUDGE_N3.md`）共**排除 10 條 CPU 路徑**：

- fudge raw bits 進 `0x32cb24` hash → 只當 draw-call **批次鍵**（`0x754524`→`0x7545a0`
  `blr x9` 提交參數 `(list, 旗標, hash, index)`，之後無 `fcmp`）。
- il2cpp 全 dump 只有 `ParticleSystemRenderer.sortingFudge` 屬性宣告，
  **0 個遊戲碼呼叫者**；大廳 prefab 無 SortingGroup。
- `depth + k×fudge` 的浮點合成在已查範圍不存在。

所以 `k` 未知且不需要：資料分佈支持二值判讀（`−50000` 煙火必須最前、
`−30000` glow 在前、`+550/+560` starline 在後，而 487 顆 `fudge=1.0` 與
4,549 顆 `0` 在資料上不可區分）。

## 修正的實際疊錯

`ch0302_home`：11 顆 boke `renderOrder=6`（zIndex 6）、19 顆煙火
`renderOrder=0`＋`fudge=−50000`。修正前煙火 zIndex 0 → **被 boke 蓋住**；
修正後煙火 1000 → 在 boke 之上。`ch0113_home` 同型（13 顆 −50000／−30000）。

全庫 `|fudge| ≥ 1000` 只有 **21 顆**（19 煙火＋2 glow，僅這兩廳）。

## A/B 逃生閘

| 旋鈕 | 行為 |
|---|---|
| （預設） | `|fudge| ≥ 1000` 強制前/後 |
| `fudge=off` | 忽略 `renderFudge`，完全回到改動前的 `renderOrder`＋z 規則 |

## 驗證

- `node tests/particle_sort_test.mjs` → **21 assertions**（含門檻邊界、A/B 閘、
  ch0302 煙火 vs boke 的 zIndex 迴歸）。
- `npx vite build` → exit 0；`npm run test:unit` → exit 0。
- **實機 A/B（2026-10-31，兩廳已安裝）**，探針 `tests/sort_probe_main.js`：

| 廳 | fudge | 系統 | 排序強制 | Fireworks maxZ | boke maxZ | 結果 |
|---|---|---|---|---|---|---|
| CH0302_home | on | 28 | **3** | **1000** | 6 | PASS（煙火在 boke 之上） |
| CH0302_home | `off` | 28 | 0 | **0** | 6 | PASS（重現原疊錯：煙火被壓） |
| CH0113_home | on | 13 | **3** | **1000** | 1 | PASS |

  素材由 `scripts/install_lobby_spine.py CH0302_home CH0113_home` 安裝
  （skel／atlas 原 bytes＋圖集頁；`lobby_index.json` 兩個副本同步更新，27→29 廳）。

- **已知限制**：`|fudge|≥1000` 全庫 21 顆，實機只載入 6 顆（ch0302 3＋ch0113 3）。
  其餘 15 顆的材質 `_Texture` 未解析（`tex=None` → 引擎既有的「無貼圖映射」規則
  直接跳過）。例：`FX_MAT_Scroll_Step_01_3000`（Step_Distort_0，`_Tex_Main` path_id=0）、
  `FX_MAT_Circle_Glow_01_3100`（AlphaBlend_Add，`_Texture` 在已掃 bundle 外）。
  ＝夜班 7 記錄的「43 個貼圖引用在已掃 bundle 外」，需擴 `assets-_mx-effects-*texture*`
  候選重跑 dump；與排序規則本身無關（這 15 顆即使有貼圖也走 Sprite，家族未實作）。


## 尚未覆蓋

- `sortMode`（49 顆非零）：1/2/3＝Distance/Oldest/Youngest 已定（夜班 6
  `PSR_RENDER.md` §5），`4` 未裁決；對加法混合可交換、低優先。
- `|fudge| ∈ [50,1000)`（如 −800 mesh 大廳、−500、±50）：夜班 4 的資料推定
  方向一致，但 native 未證實 → 目前**不套用**，等夜班 8 的 N1 收尾。

## 追加查證（2026-10-31）：renderQueue 不能取代 fudge

假設：煙火與 boke 的差異可能來自材質 `m_CustomRenderQueue`（而非 fudge）。
實測 ch0302_home 的材質 typetree：

| 系統 | 材質 | m_CustomRenderQueue |
|---|---|---|
| Fireworks_1 | `FX_MAT_Scroll_Step_01_3000` | **3000**（顯式） |
| Fireworks_1 (6) | `FX_MAT_Scroll_Step_02_3000` | **3000** |
| boke_1 | `Spine_boke_04` | −1（預設） |
| boke_3 | `Spine_T_Tsurugi_boke_03` | −1 |

−1＝走 shader 預設（透明＝3000）→ **兩者同隊列**，queue 不提供額外排序訊號。
⇒ `|fudge|≥1000` 判別式仍是唯一能重現目視的規則，維持「已知的超遊戲近似」定位
（A/B 閘 `fudge=off` 保留）。此項已無更多資料可挖：native 12 條路徑排除、
queue 相等、該兩廳不在用戶持有的 3 廳內（無法錄影裁決）。
