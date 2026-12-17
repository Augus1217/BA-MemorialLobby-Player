# 工單 36 v1：逐欄對帳原始資料 → 產品 → 引擎（機制完全正確／肉眼看不出差距／Max 加重版）

**狀態**：待派（主線淺查完成 2026-11-11 夜，尚未動產品碼）
**輸出目錄**：`~/BA-Agent-Output36/`
**模型／時間**：由使用者決定。使用者明示「派多一點，操死他」，**不設可砍單、不設時間上限**。
**終止條件（沿用並加嚴 WO35 v3）**：
> 「紅隊自由探索請他全部做完後，探到清晨 6:00，除非整個遊戲資料都肯完
> （幾乎不可能 XD）才能提早結束。深度、廣度 Max，不准有任何遺漏、全部蛛絲馬跡都要探清楚！」

⇒ **一律做到當地時間清晨 06:00 才准收班**。唯一可提早結束的條件是
「整個遊戲資料都肯完」，封閉式定義見 §0.3（E1–E8，比 WO35 多一條）—
**門檻刻意定到幾乎不可能**，班級不得以「我查完了／沒東西了／時間很晚了」自行收班。
**性質**：**唯讀審計班為主**。唯一允許的產品碼／資料改動是 §0.5 明列的「封閉式根因修」，
且每一個修正都必須配一支可重跑迴歸探針＋sabotage 真紅（見 §B）。

---

## §0 使用者裁示（逐字，最高優先）

> 「我看了，但還是與遊戲不同。不同的粒子很多，還是不能一次講完。
> 現在夜幕低垂，可以準備派工單了。稍微調查後，把工單寫好。
> 一樣，派多一點，操死他。以**『肯完所有資料，把所有可能性都調查，
> 以達到機制完全正確、肉眼看不出差距的境界』**為目標。」

前一輪（WO34／WO35／主線 NOTE-005～008）累積的裁示，一併生效：
> 「切記不要再過度依賴量測，也不要再亂猜測、治標囉！」
> 「我說的太多太雜，是指粒子的**項目太多**，不是數量。」
> 「不准有任何遺漏，全部蛛絲馬跡都要探清楚！」
> 「我們一個一個調，絕對不是辦法。」（2026-11-11，第五次目視翻案後）

### 判準解讀（主線自我糾正，寫在最前面）
1. **使用者第五次說「還是不同」後，主線找到第一個全庫統一前提錯**：
   `EmissionModule.enabled=False` 的 87 顆／44 停用發射器，因 dumper 只歸零
   `emissionRate` 而 `emissionRateCurve.v` 仍留 10、引擎又「rc.v 優先」，
   在我們端以 10 顆/秒持續噴（詳 `~/BA-Agent-Output35/MAINLINE_NOTES.md` NOTE-008）。
   ⇒ **「還是不同」不是 N 個獨立 bug，是「序列化殘留被當成真值」的同形前提，
   可能還有第二個、第三個。** 本工單的主軸就是把它們一次啃完。
2. **「肯完所有資料」≠ 再看一次輸出**：是**逐欄對帳三層**
   `原始 Unity typetree（遊戲真值）` → `產品 lobby_particles.json（89 欄衍生）`
   → `renderer/app.js（引擎實際消費）`。
   產品 **89 欄位**裡只有 13 個與原始 typetree 直接同名，**76 個是衍生／正規化**（其中 `emissionEnabled` 是 WO35 主線 2026-11-11 新加；備份 `wo35_emission_backup/lobby_particles.json.before` 為 88 欄）
   ⇒ 每一個衍生欄位都是「映射可能錯」的候選。這是本班的封閉式分母。
3. **「把所有可能性都調查」**：每條線索都要開枝到五態，不准「疑似」、
   不准「低風險略過」、不准「時間關係先跳過」。
4. **「機制完全正確」**：不是調外觀、不是削項目、不是量測、不是 RNG
   （RNG 已 WO34 閉合，別碰）、不是拿截圖反推參數。
5. **「肉眼看不出差距」**：最終仍由使用者目視（E7），**班級不得代填、不得簽「符合遊戲」**。
6. **不准逐廳調**：任何主張「某廳某顆要個別微調」即違反使用者裁示，
   必須回歸到「全庫統一前提」或明確標為 `UNRESOLVED` 並附已追到哪一層。

---

## §0.1 主線淺查已證實的事實（F 表，班級第一題就要拿去證偽，不准照抄）

| 編號 | 事實 | 出處 |
|---|---|---|
| F1 | 產品 `lobby_particles.json` 共 5,335 系統／277 廳，每系統 **89 欄**（WO35 主線加 `emissionEnabled` 前 88）；原始 Unity `ParticleSystem` typetree 頂層 **41 個模組／欄位**，兩者**直接同名僅 13 個**，76 個是衍生或正規化 | 主線親手讀 `dump_lobby_particles.py` 與 UnityPy prefab typetree |
| F2 | dumper 收錄條件：6,236 個 prefab `ParticleSystem` 元件 → 砍掉「無材質」（`material.m_PathID ∈ {0,"",None}`）→ 5,335。**收錄判準從未被逐顆對帳「遊戲是否真的會呈現」** | `dump_lobby_particles.py:1330-1354` |
| F3 | **已修根因 A**：87 顆／44 廳 `EmissionModule.enabled=False`，dumper 只歸零 `emissionRate`、`emissionRateCurve.v` 留 10；引擎 `emissionRateOf()` 因 WAKAMOFire 特例優先取 `rc.v` ⇒ 停用系統 10 顆/秒誤發。封閉式證據：修前 87/87 會發、合計 870/s；修後 0/87、0 | NOTE-008、`tests/wo35_emission_enabled_probe.mjs` 360 斷言 |
| F4 | 87 顆**全部**無 burst／無 subEmitter／無 rateOverDistance、`rc.mode` 全 scalar、46 顆 psrEnabled=False（另 41 顆會畫）；**WAKAMOFire 2 顆原始 `em.enabled` 也是 False** ⇒ 當年「rc.v=10 要保留」特例是誤判 | `data/wo35_emission_disabled_census.json` |
| F5 | 已修根因 B（WO35 主線）：8 顆 product-extra（intro 名稱啟發式無開源）＋ 3 顆 marina missing（ActivationTrack 第四窗源）；N12「窗頭缺失」經原始 binding 首 key 為 OFF 反證為**假陽性** | NOTE-005／006 |
| F6 | 主線 grep 出「產品有值但 renderer 零字面」的 9 個欄位，但**多數是假陽性**：`velOrbital`(3,216)／`velRadial`(1,084) 只是布林旗標，真值在 `velocityOL.orbital/radial`，引擎 `app.js:13543/13551` 有消費；材質類（`matColorA`／`matFloats`／`matParams`／`matSlots`／`matTexST`）由 `dsfx-shader.js` 間接消費。**班級 T01 必須先證偽這批，不准當成缺口交差** | 主線親手 grep 全 renderer |
| F7 | 真正零消費且疑似無害的欄位：`customEmitterVelocity`（5,335 全 `[0,0,0]`）、`emitterVelocityMode`(124)、`uvFps`(1,618 全 30)、`sizeWorld`(5,335)、`startSizeZ`(5,335)、`rendererPathId`(5,335)、`netScale`(5,335)、`modules`(5,335)。**是否影響畫面未定案 ⇒ 五態待裁** | 主線親手統計 |
| F8 | `ClampVelocityModule` 1,002 顆 enabled，引擎 `app.js:13634` 有消費 ⇒ **不是缺口**，別重複挖 | 主線親手讀 |
| F9 | WO35 v3 已交付但 **E1/E2/E5/E7 未成立**：`full_fx_ledger.json` 7,272 列仍有 8 UNRESOLVED／3 NEEDS_REAL_DEVICE／3 NEEDS_VISUAL_ORACLE；`bundle_census_26565.json`、`redteam_findings.json`、`visual_oracle.md` 三個產物不存在 | `BA-Agent-Output35/data/wo35_e_gate_status.md` |
| F10 | 既有對拍素材**相位從未對上**：`hanako_ref.mp4` 前 20s 是劇情，大廳進場 ~21–34s；我們端純大廳 intro 白閃 0–12.83s，鏡位不同 ⇒ 不可逐幀像素比。既有 `game_15s.png` 不是該影片 15s（像素差 88） | NOTE-007 |
| F11 | 遊戲錄影 `~/.cache/ba-probe/ref/hanako_ref.mp4`（2400×1080／29.5fps／222.9s）＋既有對拍幀 `~/.cache/ba-probe/gt/*.png` 都在本機，可用但**只當驗收夾具，不准當參數來源** | AGENTS.md 硬規則 |

**班級第一個動作＝T01：把 F1–F11 全部拿去證偽**，特別是 F6／F8 的「假陽性」結論
（主線可能也錯），以及 F3 的「87 顆」是否真的等於全部同形前提。
主線錯了就照實改，不准替主線找理由。

---

## §0.2 三層對帳矩陣（本工單的封閉式分母，T02–T09 的骨架）

```
Layer A  原始 Unity typetree（遊戲真值）
         ~/JP_Bundles_Unzipped/ 26,565 bundle
         ~/BA-Agent-Archive/BA-Agent-Output/lobbies/<key>/prefab.json（277 廳）
         工具：UnityPy 1.25.0（只用 `/usr/bin/python3`，不加 -I；ulimit -v 5000000）
Layer B  產品資料（衍生）
         assets/data/lobby_particles.json（5,335 × 89 欄）
         其他：activation_windows.json／control_windows.json／lobby_page_queues.json/
               flash_curves.json／clip_*.json／mesh_geom.json／*_curves.json …（全部 data/*.json）
Layer C  引擎消費
         renderer/app.js、renderer/dsfx*.js、renderer/particle-sort.js、
         renderer/spine_noise.js、main.js、ba-web.js
```

**逐欄對帳的定義（不准打折）**：對 Layer B 的**每一個欄位（89 個）**，回答四欄：
1. 來源是 Layer A 的哪個模組／哪個 key（或「衍生自哪幾個」）；
2. 衍生公式是否與 Unity 語意一致（列出公式與出處，不准「大致相同」）；
3. Layer C 是否真的消費（給 `file:line`；沒有＝`UNMAPPED`）；
4. 若 `UNMAPPED`，遊戲端該值是否會影響畫面（五態：CONFIRMED／EXCLUDED／
   UNRESOLVED／NEEDS_VISUAL_ORACLE／NEEDS_REAL_DEVICE）＋已追到哪一層。

**「肯完所有資料」的量化下限**：≥ 89 欄 × 5,335 系統的欄位級覆蓋率報表
（可分批，但 `coverage_over_time.json` 曲線必須單調上升到 100%）。

---

## §0.3 終止條件的封閉式定義（E1–E8，比 WO35 多一條，防止自行宣布「查完了」）

### 收班時鐘
- **一律做到當地時間 06:00**。`data/shift_clock.json` 記錄開工時間、每題 flush、
  最後一次 `run_all`、收班時間；收班時間 < 06:00 一律視為未完成。
- 若開工已過 06:00，以「開工後滿 8 小時」為下限，並在 REPORT 首行註明時段。
- `data/coverage_over_time.json` 必須有隨時間上升的覆蓋率曲線，不得只有最後一點。

### 提早收班的唯一條件：E1–E8 **同時**成立
| 閘 | 封閉式條件 | 產物 |
|---|---|---|
| E1 | 26,565 bundle **逐包**有「已檢視／不需開」判定＋sha256＋理由（不是索引層） | `data/bundle_census_26565.json` |
| E2 | 全庫呈現項帳本無任一 UNRESOLVED／NEEDS_* 格子 | `data/full_fx_ledger_v2.json` 五態全 CONFIRMED 或 EXCLUDED（附理由） |
| E3 | **逐欄對帳矩陣** 89 欄 × 5,335 覆蓋率 100%，且 `UNMAPPED` 欄位全部有五態裁定 | `data/field_reconciliation.json`、`data/field_coverage.json` |
| E4 | top-down（資料真值）與 bottom-up（引擎分支）雙向對帳差異 0，且**兩套獨立腳本不共用程式碼** | `data/topdown_bottomup_v2.json` `diff=[]` |
| E5 | 所有既有閘門盲點補上可重跑探針且 **sabotage 真紅**（含本輪新增的每一支） | `data/gate_blindspots_v2.json` 每支 `sabotage_red=true` |
| E6 | 紅隊自由探索把 §0.5 線索池 **每一支**開枝到五態，覆蓋率 100% | `data/redteam_findings.json` |
| E7 | claim_check 逐句回查 0 不符，兩次 `run_all` 零漂移 | `claim_check.md`＋`DELIVERY_MANIFEST.json` |
| E8 | **使用者目視「正確」一句話**（由使用者給，班級不得代填） | `data/visual_oracle.md` |

> E8 在班級跑的期間使用者不在主機前 ⇒ **實務上必然不成立**。
> 這張單的設計意圖就是**跑滿到 06:00**。06:00 前寫「資料已肯完」＝
> self-confabulation，該次 flush 作廢、繼續跑。

### 題目提前做完時的 8 步循環（不准空轉、不准收班）
1. 從 §0.5 線索池開一條尚未追到五態的支；
2. 對已 CONFIRMED 的格子做**第二份獨立重現**（不准重用自己的腳本）；
3. 擴大反例搜尋空間（換 30→100→300→全庫抽樣、換廳、換時刻、換變體）；
4. typetree 逐包 spotcheck 30→100→300→1,000；
5. 紅隊「出題／解題分離」互相證偽；
6. 重跑全部探針＋`run_all`；
7. 更新 `coverage_over_time.json`；
8. 回到 1，直到 06:00。

---

## §0.4 線索池（L1–L40，全部要開枝到五態；只准 append 不准刪）

**A 類：同形「序列化殘留當真值」（最高優先，F3 已證實一個）**
- L1 其餘模組的 `enabled=False`：Initial/Shape/Size/Rotation/Color/UV/Velocity/Force/Noise/… 逐模組全庫普查（比照 EmissionModule 手法）
- L2 「enabled=True 但曲線值全 0」的模組：是否遊戲也不畫、我們卻建了系統
- L3 `stopAction`／`ringBufferMode`／`cullingMode` 等非曲線欄位的 Unity 語意 vs 引擎
- L4 `cullingMode≠0` 94 顆缺 `_Cull_Mode` 傳遞（WO35 殘留 UNRESOLVED）
- L5 `moveWithTransform` 50 顆／`moveWithCustomTransform`／`customEmitterVelocity` 全庫
- L6 `emitterVelocityMode` 124 顆、SubModule 35 顆、TrailModule 17 顆、ColorBySpeed 2 顆
- L7 `scalingMode`（Local/Hierarchy/Shape）550+19 顆的 `netScale`/`fullNet`/`selfScale` 三套縮放誰被用
- L8 `sizeWorld`／`startSizeZ`／`startSizeY`／`size3D`／`rot3D` 的 3D 軸語意
- L9 `uvFps` 1,618 顆全 30、`uvRowMode`／`uvTiles`／`uvAnim`／`uvFrame` 的幀動畫時鐘
- L10 `prewarm` 4,796 顆：prewarm 對 RNG 的污染（WO34 已修探針，但全庫語意未逐顆對帳）
- L11 `autoRandomSeed` 444 顆：跨執行 seed 值 EXCLUDED（WO34）是否真不影響「在場集合」
- L12 `useUnscaledTime` 2 顆、`simulationSpeed` 33 值：時間軸與 intro flash 時鐘是否同源
- L13 `randomSeed` 與 `path_id` 混用（WO34 已修）是否還有殘留分支
- L14 `modules` 布林表 14 個模組：引擎實際消費了幾個、未消費的是否該 EXCLUDED

**B 類：收錄／在場集合（F2 的 6,236→5,335 鴻溝）**
- L15 6,236 個 prefab PS 逐顆對帳：5,335 收、901 不收（WO23 說 MISSING=0，重驗）
- L16 「無材質」901 顆真的全部不畫？還是其中有 HDR 白閃／預設白圖（WO12 說 13 顆）
- L17 GO active／ancInactive／psrEnabled／playOnAwake 四閘的組合真值表（全庫 5,335 列）
- L18 `activation_windows.json` 4,058 窗（含 WO35 rule4 +3）逐窗回原始 timeline
- L19 ControlTrack／ActivationTrack／m_IsActive binding／SpineEventToggle 四窗源之外有無第五源
- L20 同名雙子樹（WO35 3,248 different-subtree）與同位兄弟 GO（7 組）是否還有第三類
- L21 277 廳 × 6 時點在場集合（WO35 `presence_by_time_277.json`）重算並抽 live 對照
- L22 38 扇零長窗（互斥祖先交集）逐扇回原始曲線
- L23 N11 未解析 `m_IsActive` binding 暴露面（265 廳／2,187 上界）path_id 級重綁
- L24 N12「窗頭缺失」主線判假陽性（首 key OFF）— **獨立重現，主線也可能錯**

**C 類：其他特效域（使用者「不只粒子」）**
- L25 亮度／曝光：`flash_curves.json` 286 廳、`clip_intro_mix` 105、`display_lut.json` 孤兒（已裁定但重驗）
- L26 後處理／Volume：ppp 266 廳、WO12 零 Bloom 零 Tonemapping 是否仍成立
- L27 透明度／混合：9 DSFX 家族 + `matColorA`／`matFloats`／`matParams` 逐欄對帳
- L28 Render queue 三明治 2980/2900/2990、水層跟隨（WO31/32）逐廳回原始 bundle
- L29 extra mesh 31 GO／19 廳、`mesh_geom.json` 頂點 UV 逐值
- L30 spine noise 5 張貼圖出貨鏈四路徑
- L31 相機／尺度：`cameraTargetY`／`sceneBiasY`／UIManualScaleByAspect／`world3d` kz
- L32 Timeline/clip：4,622 clip 直方圖、Control 500、ActivationTrack 1、MixerSnapshot
- L33 非視覺域：語音／字幕／IK／bodytouch／clickfx 是否影響畫面
- L34 shader blob：105 家族／90 未映射／54 變體未選（WO35 L29）逐變體 opcode 級比
- L35 `script.json`／`dump.cs` managed 方法：227 方法／225 不在 148 native icall
- L36 APK `level0/level1` 場景：2 Directional Light、Camera fov10/near9/far100
- L37 未被任何工單引用的 bundle／孤兒資料檔／孤立 render 分支（WO35 L21/L23/L24 重驗）
- L38 `BA-Agent-Output*`/Archive 未被引用產物、資料檔與程式碼的漂移
- L39 現有 62+ 支探針的維度盲點：每個 CONFIRMED 是否有「應該紅」的 sabotage
- L40 使用者三廳（Hanako／Kayoko／Yuuka）逐幀同變體對照是否做過（NEEDS_VISUAL_ORACLE）

**紅隊 append 的新支一律編號 N1…、進 `lead_pool.json`，不准刪除任何一支。**

---

## §0.5 允許的封閉式根因修（唯一可動產品碼／資料的地方）

班級**可以**落地修正，但**每一個**都必須同時滿足：
1. 根因是「全庫統一前提」（不是逐廳、不是微調、不是量測反推）；
2. 有原始 typetree／native／shader blob 的封閉式證據，附受影響系統數與廳數；
3. 一支**可重跑**迴歸探針（放在 `tests/`），含 sabotage 真紅（修好綠／拿掉防線紅／
   舊資料紅三態）；
4. 同步 Player `assets/data/` 與 Assets `data/`（出貨鏈），不改班級交付檔以外的既有檔；
5. 修完跑真實開機 `WAIT_S=35 xvfb-run -a npx electron tests/app_boot_probe_main.js`
   ＋ `npm run test:unit` 逐支＋既有 WO34／WO35 探針，結果照實寫進 REPORT（失敗也寫）。

**禁止**：逐廳白名單、硬編 pid 黑名單、截圖反推乘數、調亮度／大小「看起來像」、
改 RNG 語意、改使用者 WIP 檔、commit／push／tag／`git add -A`。

---

## §A 任務（48 題／7 階段，全部不可砍；0 可砍單）

### 階段一：證偽主線 + 建立分母（T01–T06）
| 題 | 內容 |
|---|---|
| T01 | 把 §0.1 F1–F11 全部拿去證偽（含 F6/F8 假陽性結論、F3 87 顆是否完整），逐條給五態；主線錯了照實改 |
| T02 | 建立三層對帳矩陣骨架：Layer A 41 模組 × Layer B 89 欄 × Layer C 消費點，產 `field_reconciliation.json` 空表＋schema |
| T03 | 全庫 6,236 prefab PS 逐顆普查（UnityPy，一次一包＋gc＋`ulimit -v 5000000`），對帳 5,335 收錄 |
| T04 | 89 欄逐欄「來源模組／衍生公式／引擎消費點」初稿，標 `UNMAPPED` |
| T05 | `dumper → 產品` 衍生公式逐條回查（特別是 `mmc`/`mmg`/`world3d`/`vAxes`/`axLen`/`netScale`） |
| T06 | 26,565 bundle 索引層普查轉「逐包開啟」判定（E1 產物），附 sha256 與理由 |

### 階段二：同形根因搜尋（T07–T16，最高優先）
| 題 | 內容 |
|---|---|
| T07 | L1：14 個模組 `enabled=False` 全庫普查（比照 EmissionModule），找第二個／第三個 F3 |
| T08 | L2：enabled=True 但曲線全 0 的模組，逐顆裁「遊戲畫不畫」 |
| T09 | L3：`stopAction`／`ringBufferMode`／`cullingMode` Unity 語意 vs 引擎 |
| T10 | L4：94 顆 cullingMode≠0 的 `_Cull_Mode` 傳遞，DSFX shader cull 讀點 |
| T11 | L5–L6：moveWithTransform／emitterVelocityMode／Sub／Trail／ColorBySpeed 逐欄 |
| T12 | L7：scalingMode 三套縮放（netScale/fullNet/selfScale）誰被用、是否互相矛盾 |
| T13 | L8–L9：3D 軸（startSizeZ/size3D/rot3D）＋ UV 幀動畫時鐘（uvFps 1,618） |
| T14 | L10–L13：prewarm RNG 污染、autoRandomSeed、時間軸、randomSeed 殘留分支 |
| T15 | L14：`modules` 14 模組消費矩陣，每個 UNMAPPED 給五態 |
| T16 | 階段二彙整：所有新發現的根因候選，逐個給「封閉式證據／影響規模／是否落地／探針」 |

### 階段三：在場集合與收錄（T17–T24）
| 題 | 內容 |
|---|---|
| T17 | L15–L16：901 顆未收錄逐顆裁（無材質／HDR 白閃／預設白圖） |
| T18 | L17：四閘組合真值表 5,335 列，逐列回原始 prefab |
| T19 | L18：4,058 窗逐窗回原始 timeline（含 WO35 rule4 +3） |
| T20 | L19：第五窗源搜尋（全庫 timeline track 類別普查） |
| T21 | L20–L22：同名雙子樹／同位兄弟／38 扇零長窗重現與分類 |
| T22 | L23：N11 path_id 級重綁，收口暴露面 |
| T23 | L24：N12 假陽性獨立重現（主線也可能錯） |
| T24 | L21：277 廳 × 6 時點在場集合重算＋至少 6 廳 live 對照（含新裝的 4 廳） |

### 階段四：其他特效域逐欄清點（T25–T34）
| 題 | 內容 |
|---|---|
| T25 | L25 亮度／曝光：flash_curves 286 廳、clip_intro_mix 105、display_lut 重驗 |
| T26 | L26 後處理／Volume：ppp 266 廳、零 Bloom／零 Tonemapping 重算 |
| T27 | L27 透明度／混合：9 家族＋matColorA/matFloats/matParams/matSlots/matTexST 逐欄 |
| T28 | L28 Render queue 三明治＋水層跟隨逐廳回 bundle |
| T29 | L29 extra mesh 31 GO／19 廳、mesh_geom 頂點 UV 逐值 |
| T30 | L30 spine noise 出貨鏈四路徑 |
| T31 | L31 相機／尺度：cameraTargetY／sceneBiasY／UIManualScaleByAspect／world3d kz |
| T32 | L32 Timeline/clip 4,622 直方圖、Control 500、ActivationTrack 1、MixerSnapshot |
| T33 | L33–L34 非視覺域＋shader blob 105 家族／90 未映射／54 變體 opcode 級 |
| T34 | L35–L36 script.json/dump.cs 227 方法＋APK level0/1 場景 |

### 階段五：深度驗證（T35–T40）
| 題 | 內容 |
|---|---|
| T35 | 階段二每個新根因：UnityPy 原始 typetree 逐值對照（不准用產品資料自證） |
| T36 | 每個衍生公式追到 native／shader blob／typetree 原始值（比照 WO34 FORMULAS.md） |
| T37 | top-down（資料真值）vs bottom-up（引擎分支）**兩套獨立腳本**，diff 必須 0 |
| T38 | typetree spotcheck 30→100→300→1,000 格，0 MISMATCH |
| T39 | 閘門盲點審計：62+ 支既有探針＋本輪新增每支，補 sabotage 真紅 |
| T40 | 全庫欄位覆蓋率曲線 `coverage_over_time.json` 上升到 100% |

### 階段六：紅隊自由探索（T41–T45，前面 40 題全交完才准做，一律到 06:00）
| 題 | 內容 |
|---|---|
| T41 | 出題／解題分離：紅隊 A 出 10 個「同形前提」候選，紅隊 B 獨立證偽 |
| T42 | §0.5 線索池 L1–L40＋N 支逐支開枝到五態，覆蓋率 100% |
| T43 | 反例搜尋：對每個 CONFIRMED 格子找反例（換廳／換時刻／換變體／換 seed） |
| T44 | §0.3 的 8 步循環持續跑到 06:00，每輪 flush INCREMENTS |
| T45 | 紅隊最終報告：搜尋空間、覆蓋率、所有「什麼都沒找到」的附理由 |

### 階段七：自證與交付（T46–T48）
| 題 | 內容 |
|---|---|
| T46 | `claim_check.md`：REPORT 每一句數值主張回查底層產物，0 不符 |
| T47 | 兩次 `run_all` 零漂移；`DELIVERY_MANIFEST.json` 全檔 sha16 |
| T48 | `data/open_items.md`＋最終目視題留使用者（E8），**不簽「符合遊戲」** |

---

## §A.1 逐題驗收判準（48 題都要能回答，不准「已完成」三個字交差）

每題的 `INCREMENTS.md` flush 必須含：**(a) 產物檔名＋sha16；(b) 五態；
(c) 覆蓋率／受影響系統數／廳數；(d) 已追到哪一層；(e) 下一題的具體動作**。
以下是各題的**硬指標**，缺一即該題未完成：

| 題 | 硬指標 |
|---|---|
| T01 | F1–F11 逐條裁決表（11 列），主線錯了幾條照實寫；F6 的 9 個「零消費」欄位逐個給「真缺口／假陽性」 |
| T02 | `field_reconciliation.json` schema 含 89 欄 × 3 層，欄位數可機讀 |
| T03 | 6,236 逐顆列（pid／廳／收錄與否／理由），`MISSING=0` 或逐顆列差異 |
| T04 | 89 欄逐欄表，`UNMAPPED` 欄位清單與數量 |
| T05 | 每條衍生公式給「Unity 語意 → 產品公式 → 引擎公式」三欄，不准「大致相同」 |
| T06 | 26,565 列逐包 sha256＋判定理由，`n_opened=26565`（不是索引層） |
| T07 | 14 模組 × 5,335 的 enabled 真值表；每個「停用但產品仍帶非零值」的模組給受影響數 |
| T08 | 「enabled=True 值全 0」逐顆五態，附「遊戲畫不畫」的原始依據 |
| T09 | stopAction／ringBufferMode／cullingMode 各一張 Unity 語意對照表＋引擎消費點 |
| T10 | 94 顆逐顆側寫＋DSFX shader cull 讀點，收斂或明確 EXCLUDED |
| T11 | 5 個模組（moveWithTransform／emitterVelocityMode／Sub／Trail／ColorBySpeed）逐欄 |
| T12 | 三套縮放誰被用的判定表，矛盾處給五態 |
| T13 | 3D 軸 203+174 顆＋UV 幀動畫 1,618 顆的時鐘對帳 |
| T14 | prewarm 4,796／autoRandomSeed 444／時間軸 33 值／randomSeed 4,870 逐類 |
| T15 | 14 模組消費矩陣，每個 UNMAPPED 五態 |
| T16 | 根因候選表：每個附「封閉式證據／影響規模／是否落地／探針名」 |
| T17 | 901 顆逐顆裁決（無材質／HDR 白閃／預設白圖／其他） |
| T18 | 5,335 列四閘組合真值表，逐列回 prefab |
| T19 | 4,058 窗逐窗來源（control／binding／activation-track／pre-existing） |
| T20 | 全庫 track 類別普查，第五窗源有或無都要附搜尋空間 |
| T21 | 同名雙子樹／同位兄弟／零長窗三類重現，與 WO35 數字對帳 |
| T22 | N11 path_id 級重綁，暴露面上界收斂值 |
| T23 | N12 獨立重現（主線判假陽性），給「支持／推翻」二選一＋原始 keys |
| T24 | 277 廳 × 6 時點表＋≥6 廳 live 對照（含新裝 4 廳） |
| T25 | 286 廳 flash／105 clip mix／display_lut 逐項 |
| T26 | 266 廳 ppp 直方圖＋零 Bloom／零 Tonemapping 重算 |
| T27 | 9 家族 × 5 材質欄位矩陣 |
| T28 | 277 廳 queue 逐廳回 bundle |
| T29 | 31 GO／19 廳 mesh 頂點 UV 逐值 |
| T30 | 出貨鏈四路徑逐條勾選 |
| T31 | 相機／尺度 4 條鏈逐值（含 world3d kz） |
| T32 | 4,622 clip 直方圖＋4 窗源分類 |
| T33 | 非視覺域 5 類＋105 家族／90 未映射／54 變體 opcode 級 |
| T34 | 227 managed 方法＋APK level0/1 場景逐項 |
| T35 | 每個新根因的 UnityPy 逐值對照（不准用產品資料自證） |
| T36 | 衍生公式追到 native／shader blob／typetree 的出處表 |
| T37 | 兩套獨立腳本 diff=0，附「不共用程式碼」的證明 |
| T38 | 30→100→300→1,000 格 spotcheck，0 MISMATCH，附抽樣方法 |
| T39 | 62+ 支既有＋本輪每支新探針的 sabotage 真紅紀錄 |
| T40 | `coverage_over_time.json` 曲線單調上升到 100%，時間點 ≥8 |
| T41 | 紅隊 A 出 10 題／紅隊 B 獨立解，逐題五態 |
| T42 | L1–L40＋N 支全開枝，`lead_pool.json` 無「待查」 |
| T43 | 每個 CONFIRMED 格子的反例搜尋紀錄（換廳／時刻／變體／seed） |
| T44 | `shift_clock.json` loop_events ≥8 輪、收班 ≥06:00 |
| T45 | 紅隊報告附搜尋空間＋覆蓋率＋所有「沒找到」的理由 |
| T46 | REPORT 每句數字回查產物，0 不符（附逐句表） |
| T47 | 兩次 `run_all` 零漂移＋全檔 sha16 manifest |
| T48 | `open_items.md`＋目視題，`visual_oracle.md` 留空 |

**自我參照禁令**：任何「真值 vs 產品」比對，兩側不得共用同一份資料表或同一支
`covered()`／`emissionRateOf()`；違者該題視為無效、重做（WO35 NOTE-004 Q1、
NOTE-008 的 before/after 假對照都是前車之鑑）。

---

## §B 硬規則（20 條，違反任一條該次 flush 作廢）

1. **不過度依賴量測**：參數一律從原始資料／native／shader blob 推出；影片／截圖只當驗收夾具，禁止反推參數、禁止大量下載影片。
2. **不亂猜**：每個數值主張要能回答「量還是猜」，附 `檔案:行`／RVA／UnityPy 讀點；挖不到的標 UNRESOLVED＋已追到哪一層。
3. **不治標**：禁止逐廳調、禁止硬編 pid 黑名單、禁止「看起來像」的微調；只修全庫統一前提（§0.5）。
4. **不准有任何遺漏**：§0.4 L1–L40 與紅隊 append 每支都要開枝五態；不准「疑似」／「低風險略過」／「時間關係先跳過」／刪除線索。
5. **五態紀律**：`CONFIRMED / EXCLUDED / UNRESOLVED / NEEDS_VISUAL_ORACLE / NEEDS_REAL_DEVICE`，不准混用、不准自創。
6. **不簽「完全符合遊戲」**；E8 由使用者給，班級不得代填 `visual_oracle.md`。
7. **唯讀為主**：只動 §0.5 允許的封閉式根因修；不改班級交付檔以外的既有檔、不改使用者 WIP（`docs/memory/` dirty、`index.html`、`main.js`、`package.json`、`README`、`LICENSE`）。
8. **零 commit／push／tag／`git add -A`**；只 stage 自己改的檔（若使用者要求 stage），絕不 `git add -A`。
9. **不跑 `sync_memory.sh`**；不碰 `docs/memory/` dirty。
10. **16 GiB RAM**：Electron／瀏覽器一次一實例；清實例前先 `pgrep -a electron` 看 `--user-data-dir`，**只殺自己開的探針實例，不准殺使用者的 app**；跑完 `pgrep -a electron` 驗證歸零；重負載 UnityPy／numpy 與長跑測試錯開。
11. **禁止 `/tmp`**：解包／暫存放 workspace 持久目錄（例外 `~/.cache/ba-probe` 探針 userData，跑完清）；UnityPy 用 `ulimit -v 5000000` 且一次一包＋`del env`＋`gc.collect()`。
12. **UnityPy 環境**：`/usr/bin/python3`（1.25.0），**不加 `-I`**（會砍 site-packages）；Node 指令不套 ulimit。
13. **每個修正配一支可重跑迴歸探針**＋三態 sabotage（修好綠／移除防線紅／舊資料紅），親手跑過才算數；沒跑過 sabotage 的閘門視為不存在。
14. **動過 `app.js` 宣告區必跑真實開機** `WAIT_S=35 xvfb-run -a npx electron tests/app_boot_probe_main.js` → `[boot] PASS`；靜態探針不能取代。
15. **資料同步**：改 `assets/data/*.json` 必須同步 `~/BA-MemorialLobby-Assets/data/`（Player `assets/data` 是 gitignored，出貨靠 Assets `merged_data_items` 封 meta 包），四份 sha16 一致。
16. **lobby key 兩套命名**：`lobby_index.json`／`ps_universe_copy.json` 混合大小寫（`Hanako_home`／`Marina_home`），`lobby_particles.json`／`activation_windows.json` 小寫；混用會靜默 fallback 到 `Airi0_home` 拿 0 系統。
17. **缺 spine 包去 Assets Release 抓**：`v2026.1105.0` 的 `assets-lobby_<Hall>-….tar.gz`，tar 根 `assets/`，只解 `assets/spine/<Hall>`；別再判 `NEEDS_REAL_DEVICE`。
18. **對拍相位**：`hanako_ref.mp4` 前 20s 是劇情、大廳進場 ~21–34s；我們端純大廳 intro 0–12.83s；兩端秒數不相等，只做形態對照，不做逐幀像素等價。
19. **flush 紀律**：每題完成即刻寫 `INCREMENTS.md`（時間、產物 sha16、五態）；`shift_clock.json` 收班時間 ≥06:00；`loop_events` 不得空。
20. **句子回查產物**：REPORT 每個數字都要能在 `data/*.json` 找到；`claim_check.md` 逐句對帳，0 不符；兩次 `run_all` 零漂移。

---

## §C 交付物

```
~/BA-Agent-Output36/
  REPORT.md                        # 48 題逐題五態＋一句話證據
  claim_check.md                   # T46 逐句回查
  data/field_reconciliation.json   # T02/T04 89 欄 × 5,335 對帳矩陣
  data/field_coverage.json         # T40 覆蓋率 100%
  data/prefab_ps_census_6236.json  # T03 6,236 逐顆
  data/bundle_census_26565.json    # T06 E1 逐包開啟
  data/module_enabled_census.json  # T07 14 模組 enabled 全庫
  data/root_cause_candidates.json  # T16 所有同形根因候選
  data/full_fx_ledger_v2.json      # E2 全庫呈現項帳本（合併 WO35 7,272 列去重）
  data/topdown_bottomup_v2.json    # T37 diff=[]
  data/gate_blindspots_v2.json     # T39 sabotage_red 全 true
  data/redteam_findings.json       # T42 線索池 100%
  data/lead_pool.json              # §0.4 L1–L40＋N 支全開枝
  data/shift_clock.json            # ≥06:00
  data/coverage_over_time.json     # 單調上升
  data/visual_oracle.md            # E8 留空（使用者給）
  data/open_items.md               # T48
  scripts/run_all.sh
  scripts/field_reconcile.py       # 三層對帳產生器（可重跑）
  scripts/module_enabled_census.py # T07 產生器
  tests/wo36_*.mjs / *.py          # 每個修正一支＋sabotage
  testdata/                        # 新抽出遊戲資料（持久目錄）
  DELIVERY_MANIFEST.json
  INCREMENTS.md
  MAINLINE_NOTES.md                # 主線淺查移交（NOTE-009）
```

---

## §D 開場提示詞（給班級，直接貼）

> 你是工單 **36 v1** 的執行班。先讀 `~/BA-MemorialLobby-Player/docs/wo36_workorder.md` **全文**
> （特別是 §0.1 F 表、§0.2 三層對帳矩陣、§0.3 E1–E8、§0.4 線索池 L1–L40、
> §0.5 允許的封閉式根因修、§B 20 條硬規則），再讀 `~/BA-MemorialLobby-Player/AGENTS.md`、
> `~/AGENTS.md`、`~/BA-Agent-Output35/MAINLINE_NOTES.md`（NOTE-001～008）、
> `~/BA-Agent-Output36/MAINLINE_NOTES.md`（NOTE-009 移交）。
>
> 使用者裁示：「**我看了，但還是與遊戲不同。不同的粒子很多，還是不能一次講完。
> 現在夜幕低垂，可以準備派工單了。派多一點，操死他。以『肯完所有資料，
> 把所有可能性都調查，以達到機制完全正確、肉眼看不出差距的境界』為目標。**」
> 追加（沿用 WO35）：「**紅隊自由探索請他全部做完後，探到清晨 6:00，除非整個遊戲資料
> 都肯完（幾乎不可能 XD）才能提早結束。深度、廣度 Max，不准有任何遺漏，
> 全部蛛絲馬跡都要探清楚！**」
> 前三輪紅線：「**不過度依賴量測、不亂猜、不治標**」；
> 第五次翻案後加：「**我們一個一個調，絕對不是辦法**」。
> ⇒ **48 題全部不可砍、0 可砍單、不設時間上限、一律探到清晨 06:00**。
>
> **起點不是空白**：主線已找到並修好第一個「全庫統一前提錯」—
> `EmissionModule.enabled=False` 的 87 顆／44 停用發射器因 `rc.v` 殘留被誤開
> （修前合計 870 顆/秒、修後 0）。但使用者重看後**還是不同** ⇒ 同形前提
> 很可能還有第二個、第三個。**你的主軸是 §0.2 的三層逐欄對帳：
> 原始 Unity typetree → 產品 89 欄 → 引擎消費，把每一個「序列化殘留被當真值」
> 的地方挖出來。** 不是逐廳調、不是量測、不是削項目、不是 RNG。
>
> 第一個動作是 **T01：把 §0.1 F1–F11 全部拿去證偽**（主線也可能錯，特別是
> F6/F8 的「假陽性」結論與 F3 的 87 顆是否完整）。錯了照實改，不准替主線找理由。
> T07 是本班最高優先：14 個模組 `enabled=False` 全庫普查，找第二個 F3。
> 階段二每個新根因都要走 §0.5 的封閉式落地流程（證據／規模／探針／三態 sabotage）。
>
> §0.3 的 E1–E8 八條同時成立才准提早結束（E8 需使用者目視，你在跑時他不在
> 主機前 ⇒ 實務上不可能）；06:00 前寫「資料已肯完」視為 self-confabulation，
> flush 作廢、繼續跑。題目提前做完不准空轉也不准收班，跑 8 步循環直到 06:00。
> §0.4 有 L1–L40 線索池，每支都要開枝到五態；「什麼都沒找到」要附搜尋空間與覆蓋率。
>
> 唯讀審計班為主：只有 §0.5 允許的封閉式根因修可動產品碼／資料，且每個修正
> 配一支可重跑探針＋sabotage 真紅；不改使用者 WIP、不 commit／push／tag／`git add -A`、
> 不碰 `docs/memory/` dirty、不跑 `sync_memory.sh`。
> 最終目視留使用者（T48／E8），**不准簽「符合遊戲」**。
>
> 產出進 `~/BA-Agent-Output36/`，每完成一題即刻 flush INCREMENTS.md。
> 16 GiB 一次一 Electron；清實例前先 `pgrep -a electron` 看 user-data-dir，別殺到使用者的 app。
> vite（port 5173）是使用者的，不准關、不准 spawn 第二個。
