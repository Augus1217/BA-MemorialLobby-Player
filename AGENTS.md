# AGENTS.md — BA-MemorialLobby-Player

給任何 agent session（Freebuff / ZCode / Claude / Cursor…）的入口文件。**先讀這裡**，
再讀 `docs/memory/`（記憶鏡像）與 `docs/`（規格/審計）。人類可讀的專案說明在 `README.md`。

最後更新：2026-10-30（夜班 6 裁定落地：PSR pivot/flip、mesh UV repeat、subEmitter 材質
fallback、trail 色方向、golden 向量回歸；見 `docs/particles-audit-2026-10-26.md` §7）。

---

## 1. 這是什麼

《蔚藍檔案》紀念大廳（Memorial Lobby）重製播放器：Electron + pixi v8 + pixi-spine，
以遊戲 bundle 抽出的 spine 資產＋Unity 側參數真值，做像素級校準的渲染，並支援
互動（抓眼/摸頭/說話）、桌布模式與影片導出。三個 repo：

| repo | 角色 |
|---|---|
| `~/BA-MemorialLobby-Player`（本 repo） | Electron app、`renderer/app.js` 是主戰場（12 101 行） |
| `~/BA-MemorialLobby-Assets` | 抽取/打包管線（`scripts/*.py`）、`data/*.json` 資料源頭 |
| `~/ba-assets-worker` | Cloudflare Worker CDN（只在打包/下載工作用得到） |
| `~/JP_Bundles_Unzipped/` | **唯讀遊戲真值**（26 565 bundle；常用子集：`ui-uilobbyelement-*` prefab、`spinelobbies-*` assets/materials/timelines、`shaders`、`effectsfreezed-texture`） |
| `~/BA-Agent-Output/`、`~/BA-Agent-Output2/` | 夜車 agent 產出（`lobbies/<key>/{particles,prefab,materials,timeline_curves,volumes}.json` 277 廳原始 typetree、`docs/game_semantics.md`、`native/FORMULAS.md`） |

`assets/data/*.json` 與 `assets/particles/**`、`assets/spine/**` 是 **build 同步產物**（gitignore）——
改資料要在 Assets repo 改並重跑管線，不要手改 Player 端。

## 2. 常用指令

```bash
npm start                       # electron .（dev：vite 未開會自拉；永遠走 repo 最新 code）
HASH="#lobby=Hanako_home&fx=1" npm start        # 帶 URL 參數啟動（app 讀 process.env.HASH）
DISPLAY=:0 ./node_modules/.bin/electron tests/unit_main.js   # 單元測試（16 項；unit_main.js）
npm run test:unit               # node 端測試（含 spine 值比值閘；缺 golden 會 SKIP）
npm run test:spine-values       # 只跑 L3 值比值閘（10 golden，約 1 秒；見 docs/spine-value-gate.md）
npm run verify:spine            # 閘＋sabotage 自證（改 spine/著色路徑後跑這個）
npm run verify:spine -- --bounds # 再加 27 廳解析器 bounds 對帳（Python vs runtime byte-exact）
npm run verify:spine -- --rebuild # 先用獨立參考實作重建 golden，再驗
npm run lint                    # i18n＋asset-core 一致性
npm run build                   # vite build ＋ copy_web_assets.py
npm run copy-assets             # 從 Assets repo 同步資產
bash scripts/wallpaper_acceptance.sh            # 桌布模式驗收（單實例紀律）
node scripts/harness_starfollow.js              # 粒子/骨骼跟隨對位 harness
bash scripts/sync_memory.sh                     # ZCode 記憶 → docs/memory 鏡像（見 docs/memory/README.md）

# 粒子層實跑探針（可重跑；量同一顆粒子的螢幕速度，需 DISPLAY、一次一實例）
LOBBY=Hanako_home,Airi_home DISPLAY=:0 WAIT_S=60 ./node_modules/.bin/electron tests/particles_probe_main.js
```

除錯 URL 旋鈕（`HASH="#lobby=<key>&<k>=<v>"`）——改渲染行為前先確認這些逃生閘：

| 旋鈕 | 作用 |
|---|---|
| `fx=1/0` | 環境粒子總開關（**預設關**，設定→實驗性分頁的 `ba_particles`；URL 強制覆寫） |
| `mode=v2/plain/auto` | 逐廳渲染模式（auto＝T3/LGG→plain；強制覆寫用） |
| `hdr=0`、`POST=0`、`chain=1&tm=neutral`、`vcg2l=0`、`pmaLegacy=1` | 光線/後製逃生閘（見 `docs/render_mode_ruling.md`） |
| `psOnly=<regex>` | 粒子單系統隔離；`boneFollow=0` 退回靜態；`pFrame=flip`；`psLocal=<f>`（預設 400） |
| `gravMul=<f>` | 粒子重力倍率（量綱殘項 A/B 用，預設 1） |
| `pivot=0` / `flip=0` | 關閉 PSR pivot（98 顆）／flip（58 顆），夜班 6 N4 的 A/B 逃生閘 |
| `dsfx=legacy` / `dsfx=off` | DSFX 綁定 A/B：legacy＝只認舊 4 個硬編材質（390 顆）；off＝全部退回 Sprite。預設＝資料驅動（`matShader` 是 Additive_0 就綁，4,643 顆／258 廳） |
| `velmod=0` | **關閉本輪新增的粒子速度語意**（orbital/radial/speedModifier/ClampVelocity/startSpeed+Z）＝回到 2026-10-26 前行為，供 A/B |
| `orbMul=<f>` / `radMul=<f>` | orbital／radial 強度（量綱仲裁用；未設＝1） |
| `waterStr=<f>` | 水面波光強度（預設 0＝關） |
| `vignette=0` | **死參數**（沒人解析）；#fx 暈影由 localStorage `ba_vignette` 控制 |
| `BA_WALLPAPER=1`、`BA_WALLPAPER_TYPE=normal`、`CAPTURE_WORKER=<png>` | 桌布模式除錯 |

## 3. 硬規則（來自有代價的教訓，違反會被用戶抓包）

1. **機器只有 16 GiB RAM**：Electron/瀏覽器測試一次只跑一個實例，跑完 `pkill -x electron`
   後必須 `pgrep -a electron` 驗證歸零；重載測試用 CDP `Page.reload`，不要開新實例。
   重負載分析（numpy/UnityPy dump）與長跑測試錯開。
2. **禁止把解包/暫存資料放 `/tmp`**（tmpfs＝RAM，會被清）。產物一律放 workspace 持久目錄。
   `/tmp/bq`（electron userData/截圖基線）是既有的例外，但跑完要清（每廳 ~140 MB）。
3. **不要改寫像素校準的渲染程式碼**（等於歸零重驗）。也不要另寫「白話文副本」文件——
   app.js 內已有密集中文註解，那才是白話文。
4. **證據紀律**：任何數值主張要能回答「量還是猜」。開發儀器＝遊戲資料堆＋native 反彙編
   推出的公式（向前相容新角色）；**影片只是驗收夾具**（且必須同變體、同時代——同名角色
   的本體/Band/泳裝是不同 prefab）。磁碟有限，禁止大量下載影片。
5. **用戶目視是最可靠驗收儀器**（至今約十連中、零誤報）：用戶說「不對勁」時，先假設有
   真 bug 去挖資料，而不是先懷疑主觀感受；但宣稱「遊戲本來就長這樣」之前必須已有同變體
   逐幀對照。
6. **舊 SPEC/舊結論要獨立重驗再用**（`~/MEMORIAL_LOBBY_SPEC.md` 是早期 agent 寫的）。
7. **用戶會平行動 repo**（main.js/package.json/README/LICENSE 等 uncommitted 是他的 WIP）：
   只 stage 自己改的檔案，絕不 `git add -A`，不碰不提交他的變更。
8. **subagent 基礎設施不可靠**（concurrency 全陣亡、background「成功啟動」≠會跑完）：
   大搜索可以派，但要有主執行緒兜底。
9. 每個修正配一個可重跑的迴歸探針（`tests/`、`scripts/harness_*`），不要一輪目視就 commit。

## 4. 目前狀態（2026-10-31）

- **版本 0.5.0**；HEAD 已推進到粒子 9 家族落地（見下）；設定「實驗性」分頁＋特殊效果
  開關仍是預設關閉。
- **渲染**：`mode=auto` 為預設（逐廳 plain/v2）；亮度企劃已結案（17 輪，見記憶）。
- **粒子：9 個 DSFX 家族走真 shader，覆蓋 5,298/5,335＝99.3%**（Additive_0／
  AlphaBlend_Add／AlphaBlend_0／Mask_0／Distort_0／Step_0／Step_Distort_0／
  Distort_1a／Double_Distort_1a／Matcap_0）；軸尺度模型已定案（`vAxes`、px 幀）。
  驗收工具：`tests/particle_pixels_probe_main.js`（**驗亮像素，不是驗 live 顆數**）、
  `tests/app_boot_probe_main.js`（真 main.js＋sandbox＋CSP，dev/prod 雙路徑）。
- **出貨**：粒子貼圖進 core 包、`build.files` 收 `assets/particles/**`；Assets 的
  `check_lobby_coverage.py --min-ratio 0.8` 在封 meta 前擋「粒子資料只剩幾廳」；
  `scripts/verify_release_meta.py` 驗**釋出的 tar**（不是本機檔）。
- **產品檔 83 顆無發射系統已查證為 prefab 惰性殘留**（raw typetree 的 `subEmitters`
  是 null 引用 `m_PathID=0`、timeline 無粒子軌）＝不是引擎漏作。
- **第四輪（2026-10-27）模組補完（審計 §3.3）**：worldSpace 軸轉換（`wRot`＋`worldToLocal()`；
  2112 顆，只轉軸不轉量綱）、size3D 逐軸尺寸（174）、rotation3D \|cos\| 壓扁（203，`rot3d=0`）、
  alignToDirection／randomDirection／sphericalDirection／randomPosition（39/23/9/127）、
  ringBuffer=2 回收（23）、ColorBySpeed（2）、rateOverDistance（12）、birth 子發射器（35）、
  Trail 緞帶（17）、決定性 RNG（`sysRng()`；4891 顆）、BoxShell/BoxEdge（14）、cone.length（1092）、
  重力曲線（93）、startColor 梯度態（21）。新旋鈕：`wsp=0`／`rot3d=0`／`rng=time`／`sub=0`／`trail=0`。
  驗證：資料 non-predicted 0、幾何 0 變動、單元測試 15/1（T11 既有）、探針 hanako 128／airi 41–77px/s
  與 CH0334／CH0347／Hoshino／Koharu／Akari／Ibuki 全 PASS。**限制**：trail／ColorBySpeed／SubModule
  只在 ch0172／ch0318（本機資產不齊，Loading 後停在上一廳）→ 需資產齊備才能目視驗收。
- **第五、六輪（2026-10-28/29）渲染模式與模組落地**：dump 新增 PSR `renderer` 整包＋
  `rendererPathId`（parity 非預期 0）→ Stretched billboard（22，`stretch=0` 可回退）；
  `maxParticleSize` 定案（世界單位×sizeMul、夾每幀最終尺寸、mesh 不吃；2,690/5,037 顆撞上限）；
  Mesh 渲染 H1（253 顆中 233 有真幾何、20 退回 sprite，`tests/mesh_particles_test.mjs` 9）；
  dump 加 `sizeOverLifetimeY/Z`、`uvFrame/uvFps/uvRowMode` → `uvFrameIndex()`（191 顆常數態
  固定幀、SingleRow 只跑 tilesX）、`sizeOverLifetimeAt()`（81 顆 x→寬 y→高）、
  `meshInitialUV()`（71 顆 mesh 固定幀）。驗證：`tests/uv_size_modules_test.mjs` 32 assertions、
  `test:unit` exit 0。
- **第七輪（2026-10-30）夜班 6 落地**：N1 floor 定案＋SingleRow `rowMode=1` 隨機列；
  N2 逐軸高度經 golden 逐值確認；N4 `pivot`（98 顆，`pivot=0`）／`flip`（58 顆，`flip=0`）；
  N6 mesh UV `repeat`（8/50，sea2/3 真受益）；N7 subEmitter 材質→貼圖 fallback（35/35，
  貼圖資產未進 repo 前為佔位圖）；N14 trail `colorOverTrail` 方向修正（17 條）。
  N13 golden 26 系統×6 取樣進 `tests/golden_uv_vectors_test.mjs`（496 assertions）。
  **仍未實作（資料/能力缺口）**：10 個非平面 mesh 的 z（需 3D 投影）、`startFrame`、
  emitter rotation（alignment=2）、`sortMode` 49（加法混合順序無關，低優先）、
  RT-2 重力量綱 66 顆（待目視）。`m_SortingFudge`／`moveWithTransform`／`placementMode`／
  `useUnscaledTime` 已由夜班 6 裁定可 no-op。
- **第八輪（2026-11-03）工單 16 落地**：發現完整性審計（不是量測）——26,565 bundle 全庫普查
  → 313 個 lobby prefab 6,803 顆 PS → 逐顆對帳產品 5,335 顆，**MISSING=0**。落地三件：
  ① `psrEnabled`（PSR `m_Enabled`）進資料＋`particleGate` 最前面擋 → 50 顆幽靈（27 廳，
  含 Akari 4 顆 rate=1000/s 光柱）不再畫；② `playOnAwake=false` 無窗不播（7 顆，ch0176
  CameraFlash 的 idle 幽靈閃光消失）；③ `lobby_toggles.json`＋`toggleOpenNow()`：spine 事件
  開關（SpineEventToggleObjects，ch0217 7 容器／20 顆）——語意出自 `dump.cs` Header，
  窗是動畫本地時間。審計腳本在 Assets：`scripts/audit_effect_discovery.py`（2×2 對帳，
  MISSING／GHOST_ACTIONABLE／孤兒任一 >0 就 exit 1）。回歸：`tests/particle_gate_test.mjs`、
  `tests/toggle_windows_test.mjs`。
- **桌布模式 v1 已完成**（`wallpaper.js`＋`wallpaper-win.js`／`wallpaper-x11.js`＋tray＋
  設定分頁＋驗收腳本）；Windows/GNOME 實機與 macOS 實體機尚待驗證，見 `docs/wallpaper-mode.md`。
- 殘項：水層 `screen_map` 重校、`dofDepth` 遊戲截圖校準、tsurugi sprite 漂移仲裁、
  CA/LGG/Panini 後製拋光、EV fallback 7 廳、S\* 掛載點 UNRESOLVED。

## 5. 記憶與文件索引

| 位置 | 內容 |
|---|---|
| `docs/memory/` | **ZCode 記憶鏡像**（19 檔，唯讀副本；來源＝`~/.zcode/cli/memories/projects/*/memory/`）。寫新記憶請寫回 ZCode 目錄再跑 `bash scripts/sync_memory.sh`（見 `docs/memory/README.md`） |
| `docs/memory/MEMORY-default.md` / `MEMORY-draft.md` | 兩份原始索引 |
| `docs/` | `render_mode_ruling.md`、`parameter_audit.md`、`light_census.md`、`game_shader_ref/`、`urp_2021_3_ref/`、`wallpaper-mode.md`、`particles-audit-2026-10-26.md`、`spine-value-gate.md`（L3 值比值閘）、`physics-inheritance-factor.md`（已結案 no-op） |
| `~/BA-Agent-Output/docs/game_semantics.md` | Unity/spine 語意考據（附出處） |
| `~/BA-Agent-Output2/native/FORMULAS.md` | libunity.so 反彙編的五條粒子公式（scalingMode/×400/prewarm/排序/剔除） |

## 6. 主戰場檔案地圖（renderer/app.js）

行號為 2026-10-26 現況（改動後請順手更新此表）：

| 行 | 內容 |
|---|---|
| 1–430 | HUD／i18n／`BA_DEBUG` URL 參數／state |
| 431–640 | 自研光線管線（hdr、G2L、逐廳模式、頁面級線性化、貼圖快取） |
| 639–900 | 相機（`lobby_camera_config.json`）、`fitScene`、letterbox |
| 896–1500 | 語音/lip-sync、字幕、聊天氣泡、眼球跟隨、互動（pinch/touch/handfollow） |
| 1500–7700 | 載入/大廳切換/資產串流、設定面板、UI 綁定 |
| 7700–10850 | 光線/後製/後製參數、語音、UI 其餘 |
| 10880–10894 | 粒子旋鈕（`PSLOCAL_DEFAULT=400`／`PSLOCAL`／`GRAV_MUL`／`VELMOD_OFF`／`ORB_MUL`／`RAD_MUL`） |
| 10931／10977 | `particleTex()`／`frameTexture()`（快取 key 含 matColor/uvTiles；teardown 清 frame） |
| 10997／11026 | `mmcAt()`（MinMaxCurve 求值）／`emissionRateOf()`（two-constants 的 scalar 是上限值） |
| 11067／11075 | `colAlphaAt()`／`colRgbAt()`（TwoGradients 的 min/max×u 插值） |
| 11084 | `teardownLobbyParticles()`（**兩層都要拆**） |
| 11158 | `particlesFxEnabled()`（`ba_particles` 實驗性開關＋`fx=1/0` 覆寫） |
| 11164–11332 | `initLobbyParticles()`（前後層由 PSR `m_SortingOrder` 決定；`zSane` 只擋 startSpeed+Z；inactive 但有 activation 窗→以窗為準；幾何讀 px 幀） |
| 11333–11373 | `prewarmRefill()`（比較 spawn 前後長度，不抓既有粒子） |
| 11374–11544 | `tickLobbyParticles()`（GO 空間積分＋orbital/radial/ClampVelocity） |
| **11545–11596** | **`sysAxes`／`goProj`**（px 幀：mode0＝`fullNet×pxu×kz`、`vAxes` 直接用；mode1/2 只取方向） |
| 11597–11798 | `spawnParticle`（形狀真值／生命週期曲線／貼圖 key） |
| 11799–11834 | `rotOLAt`（rotationOverLifetime＝rad/秒 × 已活秒數） |
| **11835–11990** | **水面波光層**（`initLobbyWater`／`tickLobbyWater`，`waterStr` 預設 0＝關） |
| 11990–12115 | 水槽渲染探針（`PROBE_MODE=water`） |
