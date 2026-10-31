---
name: ba-dsfx-multitex-mesh
description: DSFX 多貼圖＋mesh 管線（2026-10-31 第四輪）——Mask_0／Distort_0 接入、renderMode=4
  解禁；**關鍵發現：244 顆被 CustomDataModule 閘擋住，CD stream 才是剩下視覺缺口的主因**；兩個實機坑（frag 的
  layout(location)、dump 的 Infinity 讓整層靜默消失）
metadata:
  node_type: memory
  type: project
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

**狀態：已落地（Player／Assets 未 commit）**。`renderer/dsfx.js` 新增
`createDsfxMesh()`／多 sampler／per-family vertex；`app.js` 的 `renderMode=4` 不再排除
DSFX（有 `MESH_GEOM` 就走 mesh 版）。文件 `docs/dsfx-shader-loader.md` §第四輪。

## 事實

- **家族表擴到 5 個**：Additive_0／AlphaBlend_Add／AlphaBlend_0／
  **AlphaBlend_Add_Mask_0**（72，可綁 3）／**AlphaBlend_Add_Distort_0**（62，可綁 32）。
- **varying 對映逐家族不同**（夜班 7 A4 的坑，實作照抄）：
  Additive_0/AlphaBlend_0＝UV 在 T3、CD 在 T4；AlphaBlend_Add＝UV T3、CD 在 T3.zw；
  Mask_0＝UV T4、CD1 在 T3；Distort_0＝UV T5、CD1 在 T3、CD2 在 T4。
- **`_Time.yy` 捲動**：Mask／Distort 的動畫全靠它，引擎每幀 `updateDsfxTime()`
  寫共享 UniformGroup（Unity 慣例 `(t/20,t,2t,3t)`）。
- **CD 閘是主要瓶頸**：`CustomDataModule=true` 的 244 顆一律退回 Sprite——
  Mask_0 72 顆裡 **69 顆**、Distort_0 62 裡 30 顆、Step 系列幾乎全部。
  ⇒ 繼續加家族的邊際效益低，**下一步應該是 custom data stream**。
  **（同日已解）**：custom data stream 接上後，CDM 系統改走 `needsCD` 標記；
  家族表最終擴到 **9 個、覆蓋 5,298/5,335（99.3%）**，只剩 19 顆小家族。
  見 [[ba-cd-trail-native-closed]]、[[ba-night8-landing]]。

## 兩個實機坑（都造成「靜默全消失」）

1. **frag 原文帶 `layout(location = 0) out mediump vec4 finalColor;`** →
   Pixi 編譯 `ERROR: 0:42: 'layout' : syntax error`。`patchFragment()` 已加規則剝除。
2. **dump 的 `Infinity`**：Unity 材質有 2 個非有限 float，Python `json.dump` 默認寫成
   `Infinity`（非法 JSON）→ 瀏覽器 `JSON.parse` 失敗 → **整個粒子層 0 系統、console 全乾淨**。
   已加遞迴清洗＋`allow_nan=False`；診斷線索是「探針 0 系統但無錯誤」＝先驗 JSON 合法性。

## 資料面

`matSlots`（全庫 5,318 系統；`_Tex_Mask` 236/241、`_Tex_Main` 209/221、
`_Tex_Distort` 107/120 解析成功）＋ `matParams`（324 系統的完整 floats／colors，
1a 家族的通道選擇器在 colors）。主貼圖仍以材質名命名（向後相容）。

## 驗證

- `dsfx_loader_test` 89 assertions、`test:unit` 全綠、`vite build` exit 0。
- Hoshino_home：8 系統 `DSFX=8`（Distort_0 全綁）、console 0 錯、PASS。
- CH0113_home：13 系統 `DSFX=7`（4 顆 Mask_0 皆 CDM=true，正確留在 Sprite）。

## 相關

- [[ba-particle-sorting]]（同一輪的排序）、[[ba-particle-unimplemented-inventory]]。
- 夜班 7 規格：`BA-Agent-Output7/native/{DSFX_FAMILIES,DISTORT}.md`＋`native/frag/*.glsl`。

## 稽核輪（2026-10-31）：三個子代理並行，抓到 4 個真 bug

1. **P0**：`VERT_HEAD` 沒宣告 `uCD3/uCD4` → 1a 家族 vertex 編譯失敗（24 顆）。
2. **P1**：`AlphaBlend_Add` 的 CD 在 **T3.zw**（原文），家族表沒寫 `cd1` → 走錯槽。
3. **P1**：**Matcap 50 顆全部沒被畫**——貼圖 fallback 硬編四選一不含 `_Main_Tex`。
   改成 `Object.values(t).find(Boolean)`；`LobbyAyane_multi` 也修了 `Lobby` 前綴映射
   → **Matcap 第一次實機渲染**（6 系統、console 0 錯）。
4. **P1**：**1a 公式漏項**（ST 乘數＋CD1/CD2 tiling）——原因是讀 vertex 時用 grep
   漏掉不含關鍵字的乘法行。重寫成 `pair()` 通式。
5. **CD 曲線 138 → 244**：在 `dump_lobby_particles.py` 直接輸出（`_cdm_out()`），
   補齊 106 顆，61 顆 active 不再退回 Sprite。

**教訓**：`grep 關鍵字` 讀 shader 會漏乘法行——要讀完整 main()。

### 修復結果（同日）

- 四個 bug 全修；`custom_data_test` 新增 ST 乘數／`.zw` tiling／TilR1 三條回歸，
  全套 **176 assertions 全綠**（dsfx 111／custom data 41／sort 21／psr 23）。
- 實機：CH0188（22 系統 DSFX=22）、**LobbyAyane_multi（6 系統 DSFX=6，Matcap 首渲）**、
  CH0172（69 系統 DSFX=69，15 顆 Step_0 從 Sprite 改走真 shader），console 全 0 錯。
- 另修兩個休眠項：`patchFragment` 保留 sampler 的 `mediump`；trail 的 `lifeV`
  移進粒子迴圈（逐粒子用 `age/life` 取樣）。
- **Lobby 前綴映射**：資源包廳名是 `LobbyAyane_multi`，dump 鍵是 `ayane_multi_home`
  → `app.js` 加「剝 `Lobby` 前綴後試 `<name>`／`<name>_home`」。
- 仍缺：23 顆的 `_Tex_Mask`／`_Tex_Distort` 貼圖（見 [[ba-heavy-scan-discipline]]）。

## 發佈鏈缺口（2026-10-31 發現並修）

**正式版從來沒有粒子貼圖**：`meta` 只帶 `lobby_particles.json`（資料），`core` 是
students/ui/loading/fonts/voice_title/clickfx，`lobby/<Lobby>` 只有 spine+bgm，
`package.json` 的 `build.files` 也沒有 `assets/particles/**` → 打包版一律走
`makePlaceholderTex`（佔位圖）。本機 `npm start` 看得到是因為 repo 裡有那個目錄。

三件修復（都已落地）：
1. `build_assets.py` 新增 `step_dump_particles()`（bundle 抽完後重跑 dump，非致命）
2. `CORE_DIRS` += `particles`；Player `main.js` 的 `packPaths('core')` 同步；
   `build.files` += `assets/particles/**`
3. `scripts/check_lobby_coverage.py` 接進 workflow lint（預設警告，`--strict` 才失敗）

注意：core 包 +約 10MB（473 張 PNG）。7 個廳本來就沒有 ParticleSystem（Hasumi 等）。

## m_Externals 的替代方案（2026-10-31）

**m_Externals 找不回來**（打包剝除；Addressables catalog 不在本機）。
但依賴圖可重建：每個 bundle 的 **內部 CAB 名**（`env.file.files` 的 `CAB-<hash>`）
＋ AssetBundle 物件的 **m_Dependencies**（`cab-<hash>`）對起來就等效。

- 工具：`Assets/scripts/build_bundle_index.py` → `data/bundle_index.json`
  （26,565 包 / 33,027 cab / 574 秒 / 記憶體有界）
- dump 已接入：解析不到的貼圖沿「材質 bundle → deps → 候選 bundle」定向找，
  **不再暴力掃描**（那曾把 16GiB 機器打爆）
- 結果：貼圖 5,206 → 5,220；剩 30 顆是材質本身沒有該 slot（Unity 取預設，白圖忠實）

**教訓**：`m_Externals` 被剝 ≠ 依賴資訊消失；AssetBundle 的 CAB 目錄還在。

## 出貨完整性第二輪（2026-10-31）

子代理連續兩次逾時（`inactive 600s`），改由主執行緒自查。發現 **4 個 data 檔
只存在於 Player repo**，Assets 沒有 → meta 包不會發、打包版靜默 404：
`custom_data_curves.json`（CD 曲線）、`alignment_roll.json`（錨點 roll）、
`lobby_render_mode_override.json`、（`display_lut.json` 未被引用，不需）。

處置：`build_custom_data_curves.py` 從 dump 的 `cd` 欄位衍生（已進每週流程）；
另兩個補進 `Assets/data/`。

**教訓**：新功能的資料檔要同時放進 Assets 的 `data/`，否則只在本機 dev 有效。
檢查方法：`ls Player/assets/data/*.json` 減 `ls Assets/data/*.json` 應為空
（除了 CI 才產生的 `lobby_index.json`）。

## P0（2026-10-31 稽核抓到）：`uTint`/`uAlpha` 從未上傳 → DSFX 粒子全隱形

`materialUniforms()` 在 `new UniformGroup(defs)` **建構之後**才寫
`ug.uniforms.uTint = …`，而 **Pixi v8 的 `uniformStructures` 在建構時固定** →
後掛的鍵永遠不在 sync 清單 → 不送 GPU → vertex 的 `vs_COLOR0` 恆 `(0,0,0,0)` →
加法混合輸出 0。**我改寫 materialUniforms 時引入的**，而且前幾輪的探針全都沒抓到。

- 修法：`uTint`/`uAlpha` 必須放進 `materialUniforms()` 的 defs（建構時宣告）。
- 這也適用於任何「每顆粒子才決定的 uniform」：**一律在 group 建構時給預設值**，
  之後只改值（陣列就地寫入，不要換新陣列）。

## 為什麼之前的探針抓不到（方法論）

`particles_probe` 只檢查 `live` 顆數＝JS 狀態。粒子「活著但隱形」它完全看不出來。
已新增 `tests/particle_pixels_probe_main.js`：
`renderer.extract.pixels(particleLayer)` → 統計亮像素比例與 max。
Hanako（bright 106,322／max 255）、CH0172（71,650／255）PASS。
⇒ 見 [[ba-verify-output-not-state]]。

## 效能稽核的待辦（2026-10-31，未修）

| 問題 | 量級 | 建議 |
|---|---|---|
| 每顆粒子一個 `UniformGroup`，在 Pixi `uniformDirtyGroups` 留永久 key | ~95 B/筆；高生成率廳 **1.3 GB/小時** | 以系統為單位的 group 池（重用），長期解是 instancing |
| 每顆一個 `MeshGeometry`（quad 只差 UV） | 489 次 VAO 切換/幀 | 依 `(tx,ty)` 快取 geometry |
| `GlProgram` | **已快取**（Pixi 以 vertex+fragment 字串為 key，每 family 只編譯一次） | 不需修 |
| 單廳穩態粒子 median 95／p90 216／max 489 | draw call 489/幀 | 可接受 |

（`createDsfxQuad` 實測 24.5 µs/顆；geometry+program 快取可降到 ~20 µs。）

## 兩個 P0（2026-10-31 稽核輪）

1. **`uTint`/`uAlpha` 從未上傳 → DSFX 粒子全隱形**：Pixi 的 `uniformStructures`
   在 UniformGroup **建構時**固定，之後才掛的鍵永遠不 sync。修法＝放進
   `materialUniforms()` 的 defs。**教訓：`live` 顆數不等於「看得見」**，
   已加 `tests/particle_pixels_probe_main.js`（extract 粒子層統計亮像素）。
2. **`build_assets.py` 用未定義的 `ROOT`**（19 處）→ 每週 CI 會在 Step 3c NameError。
   已全改 `PROJECT_ROOT`。

另修：桌面 CI 的 `--exclude='assets/loading/title*'` 與驗證 `ls title_h264.mp4`
互相矛盾（3 平台），已移除該檔驗證。

## UniformGroup 洩漏（已修）

Pixi `programData.uniformDirtyGroups[group.uid]` 只增不刪；每顆粒子一個 group
→ ~95 B/spawn（高生成率廳 1.3 GB/小時）。修法：`releaseDsfxMesh()` 在 destroy
前 `delete programData.uniformDirtyGroups[ug.uid]`，粒子死亡路徑改走它；
實機驗證 created 571 / released 547（差額＝存活數，修正前 released 恆 0）。

- **回歸機制**：`tests/dsfx_release_test.mjs`（7 assertions：條目刪除／重複釋放／
  無 renderer／非 DSFX mesh）已進 `test:unit`（全套 187 條）。
- `globalThis.__dsfxStats = { created, released }` 由 `dsfx.js` 維護；像素探針
  在 `created>50 && released===0` 時直接 FAIL ⇒ 同類洩漏以後會自己現形。
- 仍未修：每顆一個 `MeshGeometry`（quad 只差 UV）→ 489 次 VAO 切換/幀；
  修法＝依 `(tx,ty)` 快取 geometry（動 `createDsfxQuad` 建立路徑，尚未動工）。
