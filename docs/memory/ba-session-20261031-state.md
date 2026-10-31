---
description: 2026-10-31 大輪狀態快照——粒子 9 家族 99.3%／14 bug 修完／發佈鏈自動化／285 廳；**Qoder WIP 已審查並全部落地（安全硬化、UI 主題、GPL、electron 45）**；**抓到釋出 meta 包只有 1 廳粒子資料的出貨 P0，已加守衛並 dispatch 重建**---

**壓縮前的狀態快照（2026-10-31 深夜）。** 新 session 接手先讀這份。

## 已完成（全部驗證過）

### 粒子層
- **9 個 DSFX 家族全接**（5,298/5,335＝99.3%）：Additive_0、AlphaBlend_Add/_0、
  Mask_0、Distort_0、Step_0、Step_Distort_0、Distort_1a、Double_Distort_1a、Matcap_0。
  fragment/vertex 原文都在 `Assets/spike/dsfx_shaders.json`（73 shader，含 vertex）。
- **多貼圖＋mesh 管線**：`matSlots`（dump 逐 slot 貼圖名＋ST）、per-family varying
  （Mask_0=UV T4/CD1 T3、Distort_0=UV T5/CD1 T3/CD2 T4、Step_0=UV T3/CD1 T4/CD2 T5）、
  `_Time` 捲動（`updateDsfxTime`）、缺 slot 綁 `Texture.WHITE`。
- **CD stream**：`renderer/custom-data.js`（MinMaxCurve 三模式、**輸出要 ×m_Scalar**）、
  t=`age/startLifetime` 每顆（native 0x94fa04/0x983634/0x960dd8 閉合）；
  曲線資料 **244/244**（dump 的 `_cdm_out()` 直接輸出，Player `assets/data/custom_data_curves.json`）。
- **1a 的 vertex 組裝**＝`pair()` 通式（`cdSel` 需帶所有 `_CustomData_*XYXY` 選擇器＋
  `_Tex_*_ST`）。**教訓：讀 shader 要讀完整 main()，grep 關鍵字會漏乘法行。**

### 本輪修掉的 14 個 bug（全有實機/單元驗證）
1. **uTint/uAlpha 未進 uniformStructures → DSFX 全隱形**（Pixi 在建構時固定結構；
   之後掛的鍵永遠不 sync）。修：放進 `materialUniforms()` 的 defs。
   **教訓：`live` 顆數 ≠ 看得見**——新增 `tests/particle_pixels_probe_main.js`
   （`renderer.extract.pixels(particleLayer)` 統計亮像素；`window.__particleLayerRef`/`__baApp` 鉤子）。
2. **actWin 的 1e9 哨兵**：idle 時 t=Infinity → `Infinity<1e9` false → **986 顆靜態 active
   被誤關**（98 廳）。修：`b>=1e9` 視為 Infinity。
3. **Cone(4) 誤套 length**（288 顆、47 顆 >500px）→ 只有 ConeVolume(8/9) 用。
4. **Rectangle(18) 忽略 scale.z**（17 顆）。
5. **prewarm rate 過填**（811 顆 >1.5×）→ `rate×min(life,duration)`。
6. **prewarm 不推進位置**（3,693 顆堆在發射器）→ `prewarmAdvance()` 沿初速推 age 秒。
7. **burst cycles>=1 被忽略**（65 條）→ tick 用 firedCount 按 repeat 連發。
8. **prewarm 漏 burst 殘粒**（1,313 顆、1,022 顆前 t 秒空白）→ 列舉 (dur−life,dur) 內的發射時刻。
9. **burst probability**（6 條 <1）→ dump 新欄位＋引擎三處擲骰。
10. **intro 無窗系統硬清**（50 顆）→ `sys.noEmit` 自然死亡。
11. **Sphere(0)/Hemisphere(2) 2D 取樣**（27 顆壓平）→ 3D 體積取樣（半球取 +Z）。
12. **UniformGroup 洩漏 1.3GB/小時**：Pixi `uniformDirtyGroups[uid]` 只增不刪 →
    `releaseDsfxMesh()`（dsfx.js）destroy 前刪 key；實機 created 571/released 547。
13. **每顆 MeshGeometry**（574→2，依 tx×ty 快取；`Mesh.destroy()` 不毀 geometry）。
14. **Matcap 50 顆全沒畫**：貼圖 fallback 硬編四選一不含 `_Main_Tex` → 改
    `Object.values(t).find(Boolean)`；`LobbyAyane_multi` 對不到 dump 鍵 → 加 `Lobby` 前綴映射。

### 發佈鏈（Assets）
- `build_assets.py`：`step_dump_particles()`＋`step_build_bundle_index()`＋
  `step_build_custom_data_curves()`（都用 **PROJECT_ROOT 不是 ROOT**——ROOT 曾 19 處未定義會炸 CI）；
  `CORE_DIRS` += `particles`；Player `main.js packPaths('core')` 與 `package.json build.files`
  同步加 `assets/particles/**`（**正式版原本完全沒有粒子貼圖**）。
- **`scripts/build_bundle_index.py`** → `build_cache/bundle_index.json`（16MB，26,565 包/33,027 cab，
  574s，記憶體有界）：`m_Externals` 被剝掉，但 `m_Dependencies`（cab hash）＋bundle 內部
  CAB 目錄可重建依賴圖；dump 的貼圖解析已改沿依賴圖定向找（**不再暴力掃描**——那曾把
  16GiB 機器打爆）。
- `scripts/check_lobby_coverage.py` 接進 workflow lint（預設警告，--strict 失敗）。
- Assets 五個資料檔已 `git add` 未 commit：alignment_roll/custom_data_curves/lobby_post_slots/
  lobby_render_mode_override/mesh_geom。

### 排序與其他
- **sortingFudge**：不是深度（12 條路徑排除，含 renderQueue 實測兩者同為 3000）；
  唯一可用＝`|fudge|≥1000` 強制前/後（21 顆），**已標記為超遊戲近似**（A/B 閘 `fudge=off`）。
  `renderOrder==m_SortingOrder` 5,220/5,220 驗證。
- **anchorRoll**：94 顆 alignment=2 billboard 錨點 roll（符號由座標慣例決定，非猜）；
  資料 `assets/data/alignment_roll.json`；A/B 閘 `anchorRoll=off`。
- **側欄 285 廳**：`lobby_index.json` 被重建過只剩 30 → 從 release 的 `meta` 包取回
  （**worker 擋非瀏覽器 UA**：`curl -A "Mozilla/5.0..."`）；285 廳、`lobbyayane_multi`
  → `ayane_multi_home` 的映射已修。
- **探針 userData 全部移出 /tmp**（tmpfs）：`~/.cache/ba-probe/*`（8 支 harness）。
- UI：搜尋 150ms debounce＋IME 守衛、KR 語音 Set、lobbyIndexLower Set；
  側欄 284 列實測 PASS。14 個 `CH####` 廳無名稱來源（不造名）。

## 已完成（本輪收尾，2026-10-31 晚）

### Qoder WIP 審查與落地（用戶裁定「全部採用」）
- **安全硬化**（main.js／preload.js）：導覽與開窗限權、`sandbox:true`、IPC 用
  `event.sender` 限權（截圖/匯出/下載）、下載取消 per-controller、`version` 白名單＋
  `pathInside`、`app://` CORS 只回 `Origin: null`、ffmpeg 失敗快取 30 秒 TTL、
  preload 補 `setUiLang`。**7 個都是真 bug 修正，不是風格改寫。**
- **UI 主題層**（index.html +162 行）：色值/斜角 28°/圓角全部從 bundle 貼圖量測；
  `scripts/extract_ui_theme.py`、`docs/ui-theme.md`、`tests/ui_theme_probe_main.js`。
  截圖驗證 6 張、console 0 錯。
- **授權** MIT → GPL-2.0-or-later（LICENSE＋README 授權段；素材不在授權內）。
- **依賴**：electron 33→45、electron-builder 25→26；`playwright` 從 dependencies
  移到 devDependencies（原本完全沒用到）。
- 刪除根目錄 34 MB 遊戲影片（公開 repo 的 DMCA 風險，git 歷史仍可還原）；
  `.gitignore` 收掉 `!assets/loading/` 例外。
- **CSP 收尾（我的鍋）**：`e19fcf1` 只提交了 index.html 的 `__CSP_SCRIPT_SRC__`
  佔位符，注入雜湊的 Vite 外掛沒進版控 → **HEAD snapshot 會擋掉 inline script**。
  已補提交 `inject-csp-hashes`；`vite build` 產出兩組 sha256 已驗。
- **驗證工具**：`tests/app_boot_probe_main.js` 直接 require 真 main.js，用同一組
  webPreferences（sandbox/contextIsolation/preload），檢查 preload bridge、CSP
  放行 inline script、app:// 資產可 fetch；**dev 與 PROD=1（file://＋app://）兩路徑 PASS**。

### 四個背景 agent（不再重派）
額度中斷後未回報。「軸尺度」已由 `f06f11f`（vAxes）＋Assets `186b51d` 結案；
其餘三項的等價資料已在 `docs/particles-audit-2026-10-26.md`、
`data/particle_module_audit.json`、`audit_particles_*.py`。

### 出貨 P0（新發現、已修）
釋出的 `assets-meta-v2026.1029.0` **只有 Hanako 一廳的粒子資料**，另缺 7 個 app
直接載入的資料檔。已加：覆蓋率守衛（`--min-ratio 0.8`，封 meta 前擋）、
8-assertion 回歸測試、`scripts/verify_release_meta.py`（驗釋出的 tar，不是本機檔）。
2026-10-31 已 dispatch 重建（run 41190674708）。細節見 [[ba-asset-distribution]]。

## 夜班 10 已開單（2026-10-31 深夜，使用者允許 12 小時）

`~/BA-Agent-WorkOrder10.md`（312 行）——**這一班第一次有遊戲畫面真值**，目標從
「挖資料」改成「量出差距→歸因→可驗證的修正」。10 題：

| # | 題目 |
|---|---|
| T1 | Hanako boke 動態量是遊戲的 2–4 倍（native 追速度量綱／套用順序） |
| T2 | 我們比遊戲大 1.11×（多剛體地標分離「全域 vs 角色」＋相機模型反解） |
| T3 | `FX_Intro*`／`FX_0_00` 變體群組由什麼決定（502 顆的殘餘風險） |
| T4 | 系統內逐粒子排序（先量化「不做誤差多大」） |
| T5 | 粒子 vs 角色遮擋語意（365 顆 \|z\| 1–500） |
| T6 | Additive_0 顏色/alpha 是否乘兩次（Hanako 13 顆全這族） |
| T7 | 逐系統歸因的對拍工具（現在只能說「某區差 2 倍」） |
| T8 | 全庫乾跑：10 秒內真的會生粒子（普查只驗「建立了」） |
| T9 | `Star_*` 的 intro 窗與 idle 行為 |
| T10 | 忠實度計分表（每列都要有數字） |

工單把**已結案清單**（fudge 浮點深度、CD 時間、trail 單位、87 顆、502 顆查證、
mesh 253/253）与**基準數字**（眼距 105.4 vs 117.3、四區域時間變異表）直接寫死，
避免重查；並註明陷阱「Hanako 要等 60 秒 intro 收斂，22 秒量到 1.35× 是錯的」。
產物只寫 `~/BA-Agent-Output10/`，三個 repo 零寫入，一次只跑一個 Electron。

## 待辦

1. **release 驗收**：等 run 41190674708 跑完（約 50–60 分）→
   `python3 ~/BA-MemorialLobby-Assets/scripts/verify_release_meta.py` 應 PASS
   （現在對 2026.1029.0 實測是 FAIL：缺 7 檔、覆蓋 0.4%）。
2. **Player repo 尚未 push**（8 個 commit 在本地；Assets 已 push 到 main）。
3. **未修（有理由）**：側欄 14 個 `CH####` 無名稱（無資料來源）；
   效能長期解 instancing（現況 draw call 489/幀可接受）。

### 3. 未修（有理由）
- 側欄 14 個 `CH####` 無名稱（無資料來源，需遊戲 ExcelDB 在地化表）。
- `patchFragment` 的 sampler 精度已修（保留 mediump）。
- 效能長期解：instancing（現況 draw call 上限 489/幀，可接受）。

## 關鍵檔案索引
- 文件：`Player/docs/dsfx-shader-loader.md`（九輪完整記錄）、`particle-fidelity-round8.md`、
  `particle-sorting.md`、`ui-theme.md`
- 測試：`tests/{dsfx_loader,particle_sort,custom_data,dsfx_release}_test.mjs`（187 assertions）、
  `tests/{particles_probe,particle_pixels_probe,sort_probe}_main.js`
- 資料：`Player/assets/data/{custom_data_curves,alignment_roll,mesh_geom,lobby_index}.json`、
  `Assets/build_cache/bundle_index.json`、`Assets/data/bundle_index.json`（同檔，別動 data/ 版）
- 部署：`Assets/build_assets.py`（每週四 UTC 03:00）、`ba-assets-worker`（擋非瀏覽器 UA、
  私人 repo 用 GH_TOKEN）
