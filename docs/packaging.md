# 打包版路徑（`file://` ＋ `app://`）

dev 與打包版走的是**不同的執行路徑**，dev 全綠不代表打包版能動：

| | dev／網頁版 | 打包版 |
|---|---|---|
| 頁面來源 | `http://127.0.0.1:5173`（vite） | `file://…/app.asar/dist/index.prod.html` |
| 資源 URL | 相對路徑（`assets/…`） | `app://assets/…`（帶協議的絕對 URL） |
| 小圖 `<img src>` | 相對路徑 | vite 內聯成 `data:` URL |
| 頁面 ↔ 媒體 | 同源 | 跨來源（WebAudio 會把跨來源媒體輸出成靜音） |
| 主行程模組 | 從 repo 目錄載入 | 只有 `package.json` 的 `build.files` 白名單會進 asar |

既有 dev 探針（ui20／ui26）都沒有測到這條路徑。2026-12-20 第一次在本機實際打包
（`npm run build:dir`）並啟動，連抓到五個缺陷——每一個都是「每個打包版本都有、dev 看不到」。

## 2026-12-20：實打包抓到的五個缺陷

| # | 症狀 | 根因 | 修正 | 迴歸探針 |
|---|---|---|---|---|
| 1 | 啟動即閃退 `Cannot find module './main-i18n'` | `main-i18n.js`（543b8d5，10-22 新增）沒列進 `build.files`；桌面包 workflow 只 build 不啟動，兩個月沒人發現 | `package.json` 補列 | `tests/package_files_test.mjs`（主行程 require 圖 ⊆ 白名單；三平台 job＋Pages CI） |
| 2 | Now Loading 16 張 sprite 破圖 | vite 把小圖內聯成 `data:`，`assetUrl()` 無條件加前綴變成 `app://data:…` | `assetUrl()` 中央防護（已有協議就不加）＋`nlSpriteSrc()` | `tests/nl_sprite_src_test.mjs`（對建置後的 `index.prod.html` 跑真正的函式；CI） |
| 3 | BGM／語音台詞／PV 音軌載入失敗（`MEDIA_ERR_SRC_NOT_SUPPORTED`） | `app://` 回應沒有 `Content-Length`、忽略 `Range`——Chromium 媒體管線需要 | `main.js`：只有帶 `Range` 的請求走切片（206），其餘沿用 `net.fetch` 串流 | `tests/app_protocol_range_main.js`（Electron 主行程；Range 語意、8 個突變體、真實 Ogg）＋煙霧 G2–G7 |
| 4 | BGM 與語音接進 WebAudio 後變靜音 | `file://` 頁面 ↔ `app://` 媒體是跨來源，`createMediaElementSource` 輸出靜音 | `graphAudio()`：打包版設 `crossOrigin='anonymous'` | `tests/media_cors_test.mjs`＋煙霧 G7（Analyser 實測 rms > 0） |
| 5 | **重訪任一廳後畫面永久停在白閃**（開場動畫永不結束） | 見下節 | `unloadLobbyAssets()` 兩種鍵都卸載＋`ensureLiveAtlas()` 驗活 | `tests/unload_lobby_assets_test.mjs`（用 Pixi 真實的 `path.toAbsolute` 當鍵規則；CI）＋煙霧 R／S3／H3 |

### 缺陷 5 的完整鏈（打包版專屬）

1. `lobby_index` 的 `skel`／`atlas` 是 `./X.skel` 這種寫法，載入端原樣呼叫 `Assets.load`。
2. Pixi `Loader.load`／`unload` 都以 `path.toAbsolute(url)` 當快取鍵；**帶協議的 URL（`app://…`）原樣當鍵、不會消掉 `./`**（相對路徑才走 `join()`→`normalize()`）。
3. 拆廳時 `unloadLobbyAssets()` 先去掉 `./` 再 `Assets.unload` → 鍵對不上 → **靜默 no-op**。
4. 舊的 `TextureAtlas` 物件留在快取裡，而它的頁貼圖已被 `destroyTextures()` 銷毀（頁貼圖是 atlas 解析器用正規化 URL 載入的，卸載得到）。
5. 重訪時 `Spine.from` 重建 SkeletonData，沿用這個舊 atlas → 每個 attachment 都指向已銷毀的貼圖。
6. 渲染第一個可見 slot 時批次管線讀 `texture._source.alphaMode` → `TypeError`。
7. Pixi `Ticker._tick` 是「先 `update()` 呼叫回呼、才排下一幀」→ **任何未捕捉例外都讓主迴圈永久停止**（`started` 仍為 true）→ 開場時鐘凍結、`#whiteflash` 卡在 opacity ≈ 0.9、`introBlock` 永遠是 true。

v2 模式的廳（Hanako）會被 HDR 烘焙的 `page.setTexture()` 順帶換掉整本頁貼圖而「自己好起來」，plain 模式的廳不會——所以長期以來最常測的 Hanako 看起來沒事。

現成診斷工具：`window.ba_debug.deadTexScan()`（走訪舞臺、連 spine 頁貼圖一起查；舊的 `scanStage` 看不到 spine 內部）。

## 發布前檢查清單（本機，Linux）

```bash
npm run lint
npm run test:unit        # 註：spine_noise_l3_test 是既有失敗（CH0326 位移容差 2e-6），chain 會中斷在它；
                         #     其後的 hdr_colorspace_test／lobby_audio_probe／post_gaps_probe 要另行補跑
npm run build:dir        # vite build ＋ electron-builder --linux dir（產出 release/linux-unpacked）
xvfb-run -a node tests/prod_package_smoke.mjs     # ＝ npm run test:package，需要 DISPLAY
```

煙霧測試（`tests/prod_package_smoke.mjs`）會**真的啟動打包版**（冷啟動、全新 profile、靜音），約 2 分鐘。判準同時驗機制與輸出：

- 開場必須播完（`introBlock` 變 false）、舞臺上沒有持著已銷毀貼圖的物件、白閃已退；
- **螢幕截圖**要有內容（彩色像素 > 2%、亮度標準差 > 10；空白案實測是 0% 與 4）——量螢幕，不量內部狀態：空白案裡 DOM／BGM 都活著；
- 全程 0 個未捕捉例外（`pageerror`）；
- 重訪段（R）用真的滑鼠按畫面邊緣箭頭回到看過的廳；壓力段（S）載入途中連切 6 次後同樣要播完開場。

## 出貨缺口（2026-12-21 已補，Assets repo `5047c17` → core pack v2026.1221.0）

- **粒子貼圖**：core pack 現在含 `assets/particles/common/` 365 張（＋`Hanako_home/` 8 張舊檔）。
  來源＝Assets `manual/particles/common/`（從 Player `assets/particles/common` 拷入）→ `copy_assets.py` 的
  manual/particles 迴圈 → `assets/particles/common` → `CORE_DIRS` 的 `particles`。
  2026-12-20 以前 core pack 的 `particles/` 只有 8 張舊 `Hanako_home/*` → 全新安裝粒子全 404（粒子自 11-20 預設開）。
- **大廳 SFX**：core pack 現在含 `assets/sfx/` 565 顆 `.ogg`（`lobby_sfx_manifest.json` 對齊）。
  `CORE_DIRS` 加 `sfx`（不進 asar，與 particles 同理）；Player 鏡像：`main.js` `packPaths('core')`、
  `renderer/ba-web.js` `CORE_DIRS`、`scripts/check_asset_core_parity.py` `ASAR_PLAN`。
- 出貨守衛：`build_assets.py` 在封 core 前檢 `particles/common` ≥300、`sfx` ≥500，缺了中止建置。
- **孤兒清理**：`main.js` `orphanDirs()` 原本會把 `assets/particles/common` 當孤兒刪掉（core 只宣告
  `assets/particles` 本體）→ 已跳過 `common`，探針 `tests/orphan_dirs_common_test.mjs`。
- 煙霧 `tests/prod_package_smoke.mjs` 對 `app://assets/sfx/` 的豁免已移除。
- 驗收（2026-12-21，core v2026.1221.0）：打包版煙霧 **62/62 PASS**（修正前 61/62）、HTTP ≥400 0 次、pageerror 0。

## 結構性風險（已識別、未修，各自需要可重跑的探針再動）

- **Pixi 主迴圈不耐單一例外**（上面第 7 點）。任何 render／ticker 回呼的例外都等於畫面永久凍結。現階段的對策是「不讓死貼圖進舞臺」＋煙霧 H3；是否另外給 ticker 加防護屬失敗語意的設計決定，留給專案擁有者。
- `loadScene()` 與 `playExtraSkeleton()` 在 `await` 之後**沒有世代檢查**就 `app.stage.addChild(...)`：開場沒載完就被切走時，被超車的舊流程可能把舊廳的 scene／額外骨架掛回舞臺。Hanako／Asuna 沒有 scene／額外骨架，這次沒有再現。
- 桌面包 CI 的 Linux job 用 `electronuserland/builder:20`（Node 20），而 vite 8 的 engines 是 `^20.19.0 || >=22.12.0`；這條管線自 10-21 起沒跑過，版本相容未經驗證。
