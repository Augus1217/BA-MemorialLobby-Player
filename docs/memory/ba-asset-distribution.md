---
name: ba-asset-distribution
description: BA 素材發佈鏈（2026-10-31）——Assets repo 因 DMCA 風險設為私人；Worker 擋非瀏覽器
  UA；lobby_index 已修回 285 廳；**兩個致命缺口（粒子貼圖不進包、dump 不在每週流程）已修**：
  core 收 particles／build.files 加 assets/particles／新增 step_dump_particles＋step_build_custom_data_curves
  ／CI 覆蓋檢查；另補 3 個只存在 Player repo 的 data 檔
metadata:
  node_type: memory
  type: project
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

**2026-10-31 使用者告知：`~/BA-MemorialLobby-Assets` 是私人 repo**——未經許可公開散佈官方資源有 DMCA 風險。推論：dev 用的 key 不可進 repo（環境變數或 `.env`＋gitignore）。

## 發佈鏈

- GitHub Actions **每週四**建置 → Releases；產物 `assets_version.json`（schema 2，記 sha256/size＋lobby→packs 索引）＋增量包：
  `core`（students/ui/loading/fonts/voice_title/clickfx）／`intro`／`lobby/<Lobby>`（spine＋scene＋該廳 BGM）／`voice/<Folder>`。
- **三個 release 分流**（GitHub 單 release 上限 1000 assets）：主版 `vX`、語音 `vX-voice`、伴隨 `vX-m4a`。
- 代理：`~/ba-assets-worker`（Cloudflare Worker，`https://ba-assets.imlindora.workers.dev`），路徑 `/<tag>/<檔名>`、`/latest/assets_version.json`；私有 repo 靠 `env.GH_TOKEN`（fine-grained PAT，contents:read）。

## 為什麼本機抓不到（403 的真因＝UA，不是 key）— 2026-10-31 更正

- **我第一次的結論（「403 是 ACCESS_KEY 沒帶」）是錯的**，使用者用一句話推翻：
  「那為什麼 Web Client 還能正常下載資源？」——因為瀏覽器 UA 過得去。
- 實測：`curl -A "Mozilla/5.0 … Chrome/120"` → **200、284KB**；
  Python urllib 預設 UA（`Python-urllib/3.x`）→ **403**。
  ⇒ **Worker 會擋非瀏覽器 UA**。之後所有 worker 探測都要帶瀏覽器 UA。
- `env.ACCESS_KEY` 機制確實存在（`?key=` 或 `x-ba-key`；app 端 `main.js:545
  process.env.BA_ASSET_KEY`），但**目前部署沒有啟用它**——Web Client 匿名可下載
  就是證據。key 是備用門檻，不是現在的障礙。
- GitHub releases 直連 404 ＝ 私人 repo（匿名不可讀），與 worker 無關。

## 遠端 index 的真實形狀（2026-10-31 實測）

```json
{ "version": "2026.1029.0", "schema": 2, "packages": {...},
  "lobbies": { "Airi0_home": { "packs": ["lobby/Airi0_home", "voice/JP_Airi", "voice/KR_Airi"] }, ... } }
```

- **295 廳**；每筆**只有 `packs`**，**沒有** `skel`／`atlas`／`png`。
- ⇒ 那些檔名在**每個廳包裡面**，要下載後才知道。

## 側欄只剩 30 廳＝**回歸**，不是設計限制（2026-10-31 使用者指出）

使用者原話：「以前在本地跑 `npm start` 時，是可以列出全部清單的。」
⇒ 這是**壞掉**，不是「dev 本來就只列本機廳」。

**查證結果**：

- `app.js:8980`：`ORDER = Object.keys(本地 assets/data/lobby_index.json)` 是唯一來源；
  `git diff` 裡**沒有任何** `ORDER`／`LOBBY_INDEX`／`lobby_index` 的改動 → 不是我改壞的。
- 本地檔現在 **30 筆**（本輪開始時量到就是 **27**，我為測試加了 CH0302／CH0113／CH0188）。
- ⇒ 完整版（≈295 筆）原本就放在**本地**，某個流程把它**重新產生**成「只含本機已安裝
  spine 的廳」。最可能是跑過 `scripts/copy_assets.py`（它依 `assets/spine/` 重建 index，
  本機只有 27 個廳）。

## 修法（明確、可執行）

**立刻修（dev 與打包都受益）**：把完整版 `lobby_index.json` 放回 `assets/data/`。
它在 release 的 `meta`（或 `core`）資料包裡：

```
1. curl -A "Mozilla/5.0 … Chrome/120" https://ba-assets.imlindora.workers.dev/latest/assets_version.json
2. 從 packages.meta（或 core）下載 tar.gz
3. 取出 lobby_index.json，確認筆數 ≈295
4. 覆蓋 assets/data/lobby_index.json（先備份）＋同步 assets/lobby_index.json
5. 重啟 → 側欄應列 295 廳
```

**治本（較大工程）**：dev 啟動時抓遠端 index 並合併 `ORDER`，失敗才退回本地；
搭配「進廳才下載 `lobby/<Lobby>` 包、從包裡讀 spine 檔名」——因為遠端 `lobbies`
只有 `packs`、沒有 skel/atlas/png，光列名字點不進去。

**仍未驗證**：打包版是否已列 295 廳（若已列，代表按需下載在打包路徑是通的，
只需修 dev 的 index 來源）。

## 已修：lobby_index 從 285 廳恢復（2026-10-31）

從 worker 抓 `assets-meta-v2026.1029.0.tar.gz`（1MB，帶瀏覽器 UA）→ 取出
`assets/data/lobby_index.json` → **285 廳**（帶完整 skel/atlas/png；`Airi0_home`
指向共用的 `Airi_home.skel`）→ 與本地合併（本地無獨有條目）→ 寫回兩份，舊檔備份
`.bak-2026-10-31-pre-full`。側欄從 30 → 285。

## 致命缺口：粒子貼圖不在任何發佈物（2026-10-31 實測）

| 來源 | 內容 | 有粒子貼圖 |
|---|---|---|
| `meta` 包（34 檔） | 29 個 data JSON，**含 `lobby_particles.json`** | ❌ |
| `core` 包（831 檔） | voice_title／students／clickfx／loading／fonts／ui | ❌ |
| `lobby/<Lobby>` 包 | 只有 `assets/spine/` ＋ `assets/bgm/` | ❌ |
| `package.json` `build.files` | dist／main.js／…／`assets/ui`／`assets/loading`／`assets/clickfx/FX_TEX_*.png` | ❌ 無 `assets/particles/**` |

⇒ **打包版執行時 `particleTex()` 找不到 PNG → 全部退回 `makePlaceholderTex`**：
這幾天做的 9 個家族／CD 流動／排序在正式版看不到（本機 `npm start` 有，是因為 repo
裡有 `assets/particles/common/`，只是沒進打包清單）。

## 停止開發後會自動活嗎（2026-10-31 使用者提問）

| 層 | 自動？ | 依據 |
|---|---|---|
| spine／語音／BGM／UI | ✅ | 每週四 Action（`.github/workflows/update_assets.yml`，cron `0 3 * * 4`）抓最新 JP/GL → 重打包 → release；`lobby_index.json` 由流程重生成 |
| 資料 JSON | ⚠️ 半自動 | `meta` 會發佈，但**產生它的 `dump_lobby_particles.py` 不在 `build_assets.py` 的 step 清單裡** → 新角色不會有粒子資料 |
| 粒子貼圖 | ❌ | 見上表 |
| 新 shader 家族 | ❌ | 要改程式（目前 9 家族覆蓋 99.3%） |

**治本三件事**：①把 dump 加進 `build_assets.py`（新角色粒子資料自動產生）；
②粒子貼圖進 `core` 包＋`build.files` 加 `assets/particles/**`；
③CI 加覆蓋檢查（`lobby_index` 每廳都要有 `lobby_particles` 條目，缺了要警告）。

## 三件事已全部落地（2026-10-31 同日）

1. `build_assets.py` 新增 **`step_dump_particles()`**（bundle 抽完、清理前重跑 dump，
   非致命）＋ **`step_build_custom_data_curves()`**（從 dump 的 `cd` 欄位衍生 CD 曲線）。
2. `CORE_DIRS` += `particles`；Player `main.js` 的 `packPaths('core')` 同步；
   `build.files` += `assets/particles/**`。**代價：core 包 +約 10MB（473 張 PNG）。**
3. `scripts/check_lobby_coverage.py` 接進 workflow lint（預設警告，`--strict` 才失敗；
   變體廳 `_gl/_teen` 與本來就沒有 ParticleSystem 的 7 廳屬正常）。

## 第二個出貨缺口：data 檔只存在 Player repo（同日修）

稽核發現 **4 個執行期資料檔只存在於 `Player/assets/data/`，Assets 的 `data/` 沒有**
→ meta 包不會發 → 打包版靜默 404（功能失效但沒有錯誤訊息）：
`custom_data_curves.json`（CD 曲線）、`alignment_roll.json`（錨點 roll）、
`lobby_render_mode_override.json`（`display_lut.json` 未被引用，不需）。

- `custom_data_curves.json` 改由 `build_custom_data_curves.py` 自動衍生（已進流程）。
- 另兩個直接補進 `Assets/data/`。
- **檢查法**：`ls Player/assets/data/*.json` 減 `ls Assets/data/*.json` 應只剩
  CI 才產生的 `lobby_index.json` 與 audit 產物。

## 稽核再抓三個 P0（2026-10-31，子代理）

1. **`build_assets.py` 用了未定義的 `ROOT`（19 處）**：我新增的
   `step_build_bundle_index`／`step_dump_particles`／`step_build_custom_data_curves`
   都寫 `ROOT / …`，但檔案裡只有 `PROJECT_ROOT` → 每週 CI 會在 Step 3c
   NameError 掛掉，而且擋掉整輪建置。**加新 step 後必須做「未定義全域」檢查**
   （AST 掃 `ast.Name/Load` 比對已定義名）。
2. **桌面 CI 的 asar 與驗證互相矛盾**：`build_desktop.yml` 用
   `tar … --exclude='assets/loading/title*'` 排除標題影片，但驗證步驟
   `ls assets/loading/title_h264.mp4`（**三個平台都有**）→ 下次 tag 必在 Verify 失敗。
   已移除該檔的驗證（它由 core 包在執行期提供）。
3. **資料檔未進版控 = 不會出貨**：`alignment_roll`、`custom_data_curves`、
   `lobby_post_slots`、`lobby_render_mode_override`、`mesh_geom` 五個在 Assets
   **untracked**（`git ls-files` 空、`check-ignore` 也空）→ CI checkout 拿不到。
   已 `git add`（**未 commit**，留給使用者）。

## 第三個出貨缺口：釋出的 meta 包只有 1 廳粒子資料（2026-10-31 抓）

直接抓 Worker 上的 `assets-meta-v2026.1029.0.tar.gz` 驗：

- `lobby_particles.json` **27 KB＝只有 Hanako_home（8 系統）**，其他 284 廳全空
- 另有 **7 個 app 直接載入的資料檔完全不在包裡**：`activation_windows`／
  `alignment_roll`／`custom_data_curves`／`lobby_post_components`／
  `lobby_post_slots`／`lobby_render_mode_override`／`mesh_geom`
- 根因：release 是從**比 `dbf7286`（275 廳全量 dump）更早的 commit** 建的；
  當時 repo 的 `data/lobby_particles.json` 就是 1 廳版（blob `782938b`）。
- **教訓**：`check_lobby_coverage.py` 當時只是 warn-only，所以完全靜默。

**修法（已做）**
1. `check_lobby_coverage.py` 加 `--min-ratio`／`--index`／`--parts`；
   workflow lint 改成 `--min-ratio 0.8`。
2. `build_assets.py` 在 `tar_pack("meta")` **之前**用同一支腳本驗選定的檔
   （覆蓋率 <80% 直接中止建置）。
3. `scripts/tests/test_coverage_guard.py`（8 assertions，含「1 廳事故形狀」回歸）。
4. `scripts/verify_release_meta.py`：抓**釋出的 tar** 驗（不要驗本機檔）；
   對 2026.1029.0 實測 FAIL、修好後應 PASS。
5. `test_meta_merge.py` 的 CORE_DIRS 斷言改成「成員必須在」（particles 進 core 後
   舊的整串 tuple 會紅燈，會擋下建置）。

**2026-10-31 已 dispatch 新一輪建置**（run 41190674708，`gh workflow run`），
產物版本由 workflow 自動解析為 `2026.1031.x`。

## 相關

- [[ba-user-lobbies-scope]]：使用者只有 Hanako／Kayoko／Yuuka 三廳，所以他做這個專案的目的就是「看遍所有廳、不用刷羈絆」——素材可得性比粒子精度更貼近他的主線目標。
- [[ba-heavy-scan-discipline]]：補貼圖時把機器掃到 OOM 的教訓。
- [[ba-dsfx-multitex-mesh]]：粒子層本身（含 uTint/uAlpha 隱形事故）。
