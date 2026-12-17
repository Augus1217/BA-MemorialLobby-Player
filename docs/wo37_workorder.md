# 工單 37 v1：陰性結論逐條證偽＋E1 逐包補齊＋帳本去重（長班 Max 加重版）

**狀態**：待派（主線淺查完成 2026-11-12 夜，尚未動產品碼）
**輸出目錄**：`~/BA-Agent-Output37/`
**模型／時間**：由使用者決定。使用者明示「**看你，這班可以跑很久，派越多越好**」，
**不設可砍單、不設時間上限**。
**終止條件（比 WO36 加嚴）**：
> WO35/36 沿用：「紅隊自由探索請他全部做完後，探到清晨 6:00，除非整個遊戲資料
> 都肯完（幾乎不可能 XD）才能提早結束。深度、廣度 Max，不准有任何遺漏、
> 全部蛛絲馬跡都要探清楚！」

⇒ **一律做到當地時間清晨 06:00 才准收班**；若開工已過 06:00，以「開工後滿 10 小時」
為下限（WO36 是 8 小時，本班加長）。唯一可提早結束條件是 §0.3 的 **E1–E10 十條同時成立**，
門檻刻意定到幾乎不可能。班級不得以「查完了／沒東西了／時間很晚了」自行收班。
**性質**：**唯讀審計班為主**；唯一可動產品碼／資料處為 §0.6 的封閉式根因修，
每個修正配可重跑探針＋三態 sabotage。

---

## §0 使用者裁示（逐字，最高優先）

> 「E1 那班是？現在派嗎？」→ 主線建議不派、改派窄班或先給目視 →
> 使用者：「**看你，這班可以跑很久，派越多越好。**」

前一輪累積裁示，一併生效：
> 「切記不要再過度依賴量測，也不要再亂猜測、治標囉！」
> 「我說的太多太雜，是指粒子的**項目太多**，不是數量。」
> 「不准有任何遺漏，全部蛛絲馬跡都要探清楚！」
> 「我們一個一個調，絕對不是辦法。」
> 「以『肯完所有資料，把所有可能性都調查，以達到機制完全正確、
> 肉眼看不出差距的境界』為目標。」

### 判準解讀
1. 使用者把「看你」交給主線 = **主線要自己決定主軸，不能再把選擇權推回去**。
   本工單的主軸定為：**WO36 說「沒有第二個前提錯」是陰性結論，陰性必須被證偽才算數**；
   加上把 WO35/36 一直沒補的 **E1 逐包** 補到底（既然時間不是限制）。
2. 「派越多越好」＝題數／線索／抽樣／反例搜尋空間全部加碼，不是加重複工。
   每題要有獨立的硬指標（§A.1），不准用「已檢查」交差。
3. **不准逐廳調**：任何「某廳某顆個別微調」主張即違反裁示，必須回到全庫統一前提
   或明確標 UNRESOLVED 附已追到哪一層。
4. **「肯完所有資料」的最后一里**是 26,565 逐包（E1），以及 WO36 帳本裡
   **18 列還掛著舊狀態**（含已修/已反證的 marina 3 missing、N12、display_lut）
   —— 去重與狀態刷新本身就是硬工作，不是文書。
5. **「肉眼看不出差距」**最終仍由使用者目視（E9/E10），班級不得代填、不得簽「符合遊戲」。

---

## §0.1 主線淺查已證實的事實（F 表，T01 全部拿去證偽，不准照抄）

| 編號 | 事實 | 出處 |
|---|---|---|
| F1 | WO36 收班 22:13→08:56:26（≥目標 08:55），20 flush／19 輪循環，66 檔交付、0 產品碼／0 資料修正、0 commit | `BA-Agent-Output36/data/shift_clock.json`、主線 NOTE-010 親手對帳 |
| F2 | **主線 NOTE-010 曾寫「E1 `n_open=0`」是錯的**：班級 census 用 `rows` 欄位，`n_open=22,466`／`n_no_open=4,099` 是「判定需開／不需開」，不是已開啟數。真正缺口＝26,565 列只有 `file/size/category/referenced_by_literal/sha16`，**無 `opened`／`verdict`／理由**；只有 295 lobby-prefab 真用 UnityPy 開過 | `data/bundle_census_26565.json`、班級 E1 自評「部分」 |
| F3 | 4,099「不需開」組成：animation 2,549／other 1,043／audio 443／resource 57／其餘 7；大小 3.22 GB；**4,091 個仍被字面引用**（「不需開」理由只是「非大廳核心類」）⇒ 值得獨立反證 | 主線親手統計 |
| F4 | 全庫 26,565 分類：prefab-other 8,658／spine-lobby 4,158／texture 2,882／animation 2,549／mesh 2,406／material 2,311／timeline 1,705／other 1,043／audio 443／lobby-prefab 295／resource 57／lobby-other 32／shader 24／script 2；`referenced_total=26,556`（9 個未被字面引用） | `data/bundle_census_26565.json` |
| F5 | WO36 `full_fx_ledger_v2.json` 7,283 列仍有 **18 列開放**：12 UNRESOLVED／3 NEEDS_REAL_DEVICE／3 NEEDS_VISUAL_ORACLE；其中 **marina 3 missing、N12 窗頭缺失、display_lut 是 WO35 主線已修/已反證但合併時未去重** | 主線親手列出（見 §0.2） |
| F6 | WO36 `lead_pool.json` 41 支（L1–L40＋append `N41`），開放 4 支：L4 cullingMode 94／L8 3D 尺寸／L23 N11／L40 逐幀對照 | `data/lead_pool.json` |
| F7 | `module_enabled_census.json` 掃 23 模組（+summary=24 鍵），結論 `second_f3_found=false`；但 `ShapeModule disabled_in_product=344`、`ColorModule 342`、`SizeModule 361`、`VelocityModule 1,103`、`UVModule 3,717` 等都判 EXCLUDED，**理由是「dumper gate 或引擎 flag 消化」——這些 gate 本身是否等價於 Unity 語意未逐模組證偽** | `data/module_enabled_census.json` |
| F8 | WO36 陰性結論「沒有第二個序列化殘留根因」只對**已查的 23 模組／901 無材質／89 欄分類**成立；班級自評 E1 部分、E2 NOT MET、E5 部分、E8 NOT MET | NOTE-010 C 節 |
| F9 | WO36 `claim_check` 原 29/30（C28 假紅），主線已修判準為「L1–L40 全在∧全有 state∧無待查」並經 sabotage 真紅驗證 ⇒ 現 **30/30 CONFIRMED**；manifest 65 檔中 63 檔嚴格 sha、2 檔 dynamic | NOTE-011、`data/claim_check_result.json` |
| F10 | 6 個欄位級 UNRESOLVED：cullingMode=3（91 顆產品／81 drawn）、startSizeZ 89＋sizeOverLifetimeZ 81、moveWithTransform 50、useUnscaledTime 2、N11（265 廳／2,187 上界）；9 個 CH 廳（0252/0320/0321/0322/0328/0368/0369/0379/0380）有 spine 宣告無 prefab | `data/open_items.md` |
| F11 | 既有對拍相位從未對上：`hanako_ref.mp4` 前 20s 劇情、大廳進場 ~21–34s；我們端 intro 0–12.83s；`game_15s.png` 不是該影片 15s（差 88）⇒ 只做形態對照 | NOTE-007 |
| F12 | 26,565 逐包掃描紀律：`/usr/bin/python3`（UnityPy 1.25，**不加 `-I`**）、`ulimit -v 5000000`、一次一包＋`del env`＋`gc.collect()`、產物放持久目錄；既有索引掃描紀錄 26,565 包／574 秒，但那是建索引非逐包讀 typetree | `ba-heavy-scan-discipline.md` |

**T01 第一個動作：把 F1–F12 全部拿去證偽**，特別是 F2（主線自己更正過一次，還可能錯）、
F7（EXCLUDED 的 gate 等價性）、F8（陰性結論的範圍）。主線錯了照實改，不准替主線找理由。

---

## §0.2 WO36 帳本 18 列開放項的去重靶（T08–T10 的硬分母）

主線親手列出（`full_fx_ledger_v2.json` 的 `status ∈ {UNRESOLVED, NRD, NVO}`）：

| # | 項目 | 主線初判（待班級證偽） |
|---|---|---|
| 1 | display_lut.json（4 通道） | WO35 主線已判「既有裁定的撤路線殘留」，**應 EXCLUDED** |
| 2 | field[cullingMode] nontrivial=94 | 與 #16 重複，應合併 |
| 3 | Light（Directional/Point/Spot） | NEEDS_REAL_DEVICE（APK level1 已掃，需真機） |
| 4 | SkeletonUtilityBone mode1（562） | NEEDS_REAL_DEVICE |
| 5 | §U3 velocity_z ch0294 | NEEDS_VISUAL_ORACLE（已結案意圖層） |
| 6 | U7 桌布 OS 整合 | NEEDS_REAL_DEVICE |
| 7 | U10 綠色大 boke 圓 | NEEDS_VISUAL_ORACLE（WO35 已資料解） |
| 8 | 5 個 NVO 截圖項 | NEEDS_VISUAL_ORACLE（留使用者） |
| 9 | **marina 3 missing** | **WO35 主線已修（rule4 +3 窗）⇒ 應 CONFIRMED** |
| 10 | display_lut 全 repo 零消費端 | 與 #1 重複 |
| 11 | cullingMode≠0 54 顆缺 _Cull_Mode | 與 #2/#16 口徑不同（54 vs 94），需統一 |
| 12 | N6 剩 2 家族指令差 | UNRESOLVED（opcode 級比對） |
| 13 | **N11 暴露面 265 廳/2,187** | 與 #17 重複 |
| 14 | **N12 窗頭缺失** | **WO35 主線已反證假陽性 ⇒ 應 EXCLUDED** |
| 15 | N11 全量（另列） | 與 #13/#17 重複 |
| 16 | cullingMode=3（91 顆產品） | 與 #2/#11 三列同一題 |
| 17 | startSizeZ 89＋sizeOverLifetimeZ 81 | 與 F10 同 |
| 18 | 九個 CH 廳 | UNRESOLVED（需遊戲 manifest） |

⇒ **去重後真開放項遠少於 18**，但班級不准直接刪：每一列都要給「合併到哪一列／
狀態改成什麼／依據產物」並保留原列（append-only）。這是 E2 能否收口的關鍵。

---

## §0.3 終止條件的封閉式定義（E1–E10，比 WO36 多兩條）

### 收班時鐘
- **一律做到當地時間 06:00**；開工已過 06:00 者以「開工後滿 **10 小時**」為下限。
- `data/shift_clock.json`：開工、每題 flush、最後 run_all、收班；收班 < 門檻視為未完成。
- `data/coverage_over_time.json` 曲線單調上升，時間點 ≥12。

### 提早收班唯一條件：E1–E10 **同時**成立
| 閘 | 封閉式條件 | 產物 |
|---|---|---|
| E1 | **26,565 逐包 UnityPy 開啟**，每包「已檢視／不需開」判定＋sha256＋理由＋物件類型清單 | `data/bundle_census_26565_v2.json`（`opened=true` 或 `no_open_reason`） |
| E2 | 帳本 v3 無 UNRESOLVED／NEEDS_*（18 列去重完成、已修/已反證列狀態刷新） | `data/full_fx_ledger_v3.json` |
| E3 | 89 欄 × 5,335 逐欄對帳 100%，**值級**（非分類級）覆蓋率 ≥99.9% | `data/field_reconciliation_v2.json` |
| E4 | top-down／bottom-up／census 三路 diff=0，且**兩套獨立腳本不共用程式碼** | `data/topdown_bottomup_v3.json` |
| E5 | 所有既有＋本輪新探針的 sabotage 真紅（本班有修正者必跑三態） | `data/gate_blindspots_v3.json` |
| E6 | 線索池 L1–L50＋append 全開枝五態，覆蓋率 100% | `data/redteam_findings.json`、`data/lead_pool.json` |
| E7 | claim_check 逐句回查 0 不符、兩次 run_all 規範化零漂移 | `claim_check.md` |
| E8 | **WO36 陰性結論逐條證偽**：23 模組 EXCLUDED 的 gate 等價性、901 無材質、18 列去重、4,099 不需開，全部有獨立重現 | `data/negative_falsification.json` |
| E9 | 6 個欄位級 UNRESOLVED 逐個收口到 CONFIRMED／EXCLUDED（不准硬修逐廳） | `data/unresolved_closure.json` |
| E10 | **使用者目視「正確」一句話**（使用者專屬，班級不得代填） | `data/visual_oracle.md` |

> E10 在班級跑的期間使用者不在主機前 ⇒ 實務上必然不成立。
> 06:00／10 小時前寫「資料已肯完」＝ self-confabulation，flush 作廢、繼續跑。

### 題目提前做完時的 10 步循環
1. 開一條尚未追到五態的線索；
2. 對已 CONFIRMED 格子做**第二份獨立重現**（不准重用自己的腳本）；
3. 擴大反例搜尋空間（30→100→300→1,000→全庫；換廳／時刻／變體／seed）；
4. E1 逐包深化：每輪多開 1,000 包，直到 26,565 全開；
5. typetree spotcheck 1,000→3,000→5,000 格；
6. 紅隊出題／解題分離互相證偽；
7. 重跑全部探針＋`run_all`；
8. 更新 `coverage_over_time.json`；
9. 對「不需開」判定抽 100 包做反證開啟（證明理由成立）；
10. 回到 1，直到收班時鐘。

---

## §0.4 線索池（L1–L50，全部開枝五態；只准 append 不准刪）

**A 類：E1 逐包與「不需開」反證（本班主軸，L1–L12）**
- L1 26,565 逐包 UnityPy 開啟：物件類型直方圖、錯誤包清單、sha256
- L2 4,099「不需開」逐包反證：animation 2,549 是否藏大廳用 AnimatorController
- L3 other 1,043／audio 443／resource 57 與大廳畫面的關聯
- L4 9 個未被字面引用的 bundle 逐包內容
- L5 prefab-other 8,658 與 lobby 的 dependency 閉包重算
- L6 spine-lobby 4,158 與 277 廳的對應遺漏
- L7 texture 2,882／mesh 2,406／material 2,311 跨包引用閉包
- L8 timeline 1,705 與 ControlTrack／ActivationTrack 全量
- L9 shader 24／script 2 的 blob 與 managed 方法
- L10 bundle_index.json（cab2bundle 33,027／bundle_deps 26,565）逐邊重驗
- L11 26,565 與 `JP_Bundles_Unzipped` 實體檔案逐檔大小/hash 對帳
- L12 逐包開啟的 OOM／逾時防護與 checkpoint（可中斷續跑）

**B 類：陰性結論證偽（L13–L24）**
- L13 23 模組 EXCLUDED 的「dumper gate／引擎 flag」逐模組等價於 Unity 語意？
- L14 ShapeModule 344／ColorModule 342／SizeModule 361 停用但產品仍帶值 ⇒ 逐值查殘留
- L15 UVModule 3,717／VelocityModule 1,103／ClampVelocity 4,333／Force 4,767 停用殘留
- L16 RotationModule 5,165／Noise 5,335／Collision 5,335 等「全庫停用」是否真的無殘留
- L17 901 無材質的 900 em-off＋1 PSR-off 獨立重現（換 UnityPy 版本／換讀法）
- L18 「無第二個 F3」的反例搜尋：任意模組 `enabled=False` 但 curve/值仍被引擎消費
- L19 WAKAMOFire 口徑（產品 1／raw 4）第三次獨立重現
- L20 F3 三路（UnityPy／Archive／before-backup）第四路重現
- L21 87 顆停用發射器在 live 的 `emissionRateOf=0` 逐顆執行期驗證
- L22 WO35 8 extra／3 missing 修復的獨立重現（換資料來源）
- L23 N12 假陽性第三次獨立重現（首 key OFF）
- L24 display_lut 既有裁定的第四次回查

**C 類：帳本去重與狀態刷新（L25–L32）**
- L25 18 列開放項逐列去重／合併（§0.2 表）
- L26 marina 3 missing／N12／display_lut 狀態刷新為 CONFIRMED／EXCLUDED
- L27 cullingMode 54 vs 94 vs 91 三口徑統一
- L28 N11 兩列重複合併
- L29 WO32c 41 列＋WO35 7,272＋WO36 7,283 三帳本去重總表
- L30 五態用語一致性（CONFIRMED/EXCLUDED/UNRESOLVED/NVO/NRD）
- L31 「已追到哪一層」欄位完整性
- L32 帳本每列 `source` 回查底層產物（句子回查）

**D 類：6 個 UNRESOLVED 收口（L33–L40）**
- L33 cullingMode=3（91 顆／81 drawn）：native bounds margin 反組譯或逐幀對照
- L34 startSizeZ 89＋sizeOverLifetimeZ 81：3D 化 mesh 是否真的需要 z 軸
- L35 moveWithTransform 50：timeline position 曲線全量重掃
- L36 useUnscaledTime 2：兩端時鐘同源第三次確認
- L37 N11 265 廳／2,187 上界全量 path_id 重綁
- L38 九個 CH 廳：遊戲 manifest／新版本 bundle 查找（NEEDS_REAL_DEVICE 誠實標）
- L39 N6 剩 2 家族 opcode 級逐欄比對
- L40 3 個 NEEDS_REAL_DEVICE（Light／SkeletonUtilityBone／桌布）逐個附搜尋空間

**E 類：其他域與使用者目視（L41–L50）**
- L41 亮度／曝光／後處理／透明度全域重算（承接 WO36 T25–T28）
- L42 Render queue 688 頁＋水層跟隨 277 廳未普查部分
- L43 extra mesh／spine noise／相機尺度逐值
- L44 Timeline 4,622 clip／4 窗源／第五源重搜
- L45 非視覺域＋shader 105 家族／90 未映射／54 變體 opcode
- L46 dump.cs 47MB：4,927 方法／205 extern／400 icall 逐類
- L47 既有 62+ 支探針維度盲點與 sabotage 覆蓋率
- L48 使用者三廳逐幀同變體對照（相位問題見 F11）
- L49 未被任何工單引用的 bundle／孤兒檔／孤立分支
- L50 `BA-Agent-Output*`/Archive 產物與程式碼漂移

**紅隊 append 新支編號 N1…，全部進 `lead_pool.json`，不准刪除任何一支。**

---

## §0.5 允許的封閉式根因修（唯一可動產品碼／資料處）

與 WO36 §0.5 相同並加嚴：每個修正須同時滿足
1. 根因是**全庫統一前提**（不是逐廳、不是微調、不是量測反推）；
2. 有原始 typetree／native／shader blob 封閉式證據＋受影響系統數／廳數；
3. 一支可重跑迴歸探針（`tests/`）＋**三態 sabotage**（修好綠／移除防線紅／舊資料紅）；
4. 同步 Player `assets/data/` 與 Assets `data/`（出貨鏈）；
5. 修完跑真實開機 `WAIT_S=35 xvfb-run -a npx electron tests/app_boot_probe_main.js`
   ＋ `npm run test:unit` 逐支＋既有 WO34/35/36 探針，失敗照實寫。

**禁止**：逐廳白名單、硬編 pid 黑名單、截圖反推乘數、調亮度／大小「看起來像」、
改 RNG 語意、改使用者 WIP、commit／push／tag／`git add -A`。
**特別禁止**：為了讓 E2 變綠而直接把 UNRESOLVED 改成 CONFIRMED —— 必須有去重／
狀態刷新的依據產物（§0.2），否則視為 self-confabulation。

---

## §A 任務（60 題／8 階段，全部不可砍；0 可砍單）

### 階段一：證偽主線＋建立分母（T01–T07）
| 題 | 內容 |
|---|---|
| T01 | F1–F12 全部證偽（含 F2 主線二次更正、F7 gate 等價性、F8 陰性範圍），逐條五態 |
| T02 | E1 逐包掃描器骨架：checkpoint／續跑／OOM 防護／物件類型直方圖 schema |
| T03 | bundle_index 33,027 cab／26,565 deps 逐邊重驗 |
| T04 | 26,565 實體檔案 vs census 逐檔大小/hash 對帳 |
| T05 | 帳本 v3 骨架：18 列開放項＋去重映射 schema |
| T06 | 89 欄對帳矩陣 v2 schema（值級覆蓋率欄位） |
| T07 | 陰性證偽清單：23 模組 EXCLUDED 逐條列「要證偽什麼」 |

### 階段二：E1 逐包（T08–T17，本班主軸，長時段）
| 題 | 內容 |
|---|---|
| T08 | 前 1,000 包 UnityPy 逐包開啟（lobby-prefab 295 優先）＋錯誤清單 |
| T09 | 1,001–5,000 包（spine-lobby／timeline／material） |
| T10 | 5,001–10,000 包（texture／mesh／prefab-other） |
| T11 | 10,001–15,000 包 |
| T12 | 15,001–20,000 包 |
| T13 | 20,001–26,565 包（含 4,099 不需開） |
| T14 | 4,099「不需開」逐包反證：抽 500 包真的開啟，比對理由 |
| T15 | 9 個未引用 bundle 逐包內容＋為何不需開 |
| T16 | 逐包物件類型直方圖與大廳 dependency 閉包重算 |
| T17 | `bundle_census_26565_v2.json` 定稿：26,565 列全有 `opened`／`no_open_reason` |

### 階段三：陰性結論證偽（T18–T27）
| 題 | 內容 |
|---|---|
| T18 | 23 模組「dumper gate／引擎 flag」逐模組等價於 Unity 語意（F7） |
| T19 | Shape/Color/Size 停用但產品帶值：344/342/361 逐值查殘留 |
| T20 | UV/Velocity/Clamp/Force 停用殘留 3,717/1,103/4,333/4,767 逐值 |
| T21 | Rotation/Noise/Collision/Trigger 等全庫停用逐值 |
| T22 | 901 無材質獨立重現（換讀法） |
| T23 | 「無第二個 F3」反例搜尋：任一模組停用但值被消費 |
| T24 | WAKAMOFire 口徑第三次重現＋F3 第四路重現 |
| T25 | 87 顆停用發射器 live `emissionRateOf=0` 逐顆執行期驗證 |
| T26 | WO35 8 extra／3 missing／N12 三次獨立重現 |
| T27 | `negative_falsification.json` 定稿（E8） |

### 階段四：帳本去重與狀態刷新（T28–T35）
| 題 | 內容 |
|---|---|
| T28 | 18 列開放項逐列裁決（§0.2 表），append-only 保留原列 |
| T29 | marina 3 missing／N12／display_lut 狀態刷新＋依據產物 |
| T30 | cullingMode 54/94/91 三口徑統一 |
| T31 | N11 兩列重複合併＋全量暴露面 |
| T32 | WO32c 41＋WO35 7,272＋WO36 7,283 三帳本去重總表 |
| T33 | 五態用語／「已追到哪一層」／source 回查逐列 |
| T34 | `full_fx_ledger_v3.json` 定稿（E2） |
| T35 | 欄位對帳 v2 值級覆蓋率 ≥99.9%（E3） |

### 階段五：6 個 UNRESOLVED 收口（T36–T43）
| 題 | 內容 |
|---|---|
| T36 | cullingMode=3 91 顆：native bounds margin 或逐幀對照 |
| T37 | startSizeZ 89＋sizeOverLifetimeZ 81：3D z 軸必要性 |
| T38 | moveWithTransform 50：timeline position 曲線全量重掃 |
| T39 | useUnscaledTime 2：兩端時鐘同源第三次 |
| T40 | N11 265 廳／2,187 全量 path_id 重綁 |
| T41 | 九個 CH 廳 manifest 查找（NRD 誠實標） |
| T42 | N6 剩 2 家族 opcode 級比對 |
| T43 | 3 個 NEEDS_REAL_DEVICE 逐個附搜尋空間＋`unresolved_closure.json`（E9） |

### 階段六：其他域深度（T44–T50）
| 題 | 內容 |
|---|---|
| T44 | 亮度／曝光／後處理／透明度全域重算 |
| T45 | Render queue 688 頁＋水層 277 廳未普查部分 |
| T46 | extra mesh／spine noise／相機尺度逐值 |
| T47 | Timeline 4,622 clip／4 窗源／第五源重搜 |
| T48 | 非視覺域＋shader 105 家族／90 未映射／54 變體 opcode |
| T49 | dump.cs 4,927 方法／205 extern／400 icall 逐類 |
| T50 | 62+ 支探針維度盲點＋sabotage 覆蓋率 |

### 階段七：紅隊自由探索（T51–T56，前 50 題全交完才准做，一律到收班時鐘）
| 題 | 內容 |
|---|---|
| T51 | 出題／解題分離：紅隊 A 出 15 個「陰性結論反例」候選，B 獨立證偽 |
| T52 | L1–L50＋N 支逐支開枝五態，覆蓋率 100% |
| T53 | 每個 CONFIRMED 格子的反例搜尋（換廳／時刻／變體／seed／UnityPy 讀法） |
| T54 | §0.3 的 10 步循環持續到收班，每輪 flush |
| T55 | 對「不需開」判定抽 100 包反證開啟 |
| T56 | 紅隊最終報告：搜尋空間、覆蓋率、所有「沒找到」附理由 |

### 階段八：自證與交付（T57–T60）
| 題 | 內容 |
|---|---|
| T57 | `claim_check.md` 逐句回查 0 不符（判準不得硬編 append 支數，見 NOTE-011） |
| T58 | 兩次 `run_all` 規範化零漂移＋`DELIVERY_MANIFEST.json` 全檔 sha16（dynamic 檔顯式標注） |
| T59 | `data/open_items.md`＋`visual_oracle.md` 留空（E10 屬使用者） |
| T60 | `REPORT.md` 逐題五態＋「不簽符合遊戲」 |

---

## §A.1 逐題驗收硬指標（60 題都要能回答，不准「已完成」交差）

每題 flush 必含：**(a) 產物＋sha16；(b) 五態；(c) 覆蓋率／受影響數／廳數；
(d) 已追到哪一層；(e) 下一題動作**。

| 題 | 硬指標 |
|---|---|
| T01 | F1–F12 逐條裁決表（12 列），主線錯幾條照實寫；F2 的 `n_open=22,466` 再核一次 |
| T02 | 掃描器支援中斷續跑、checkpoint 檔、單包逾時、`ulimit -v 5000000` |
| T03 | 33,027 cab／26,565 deps 逐邊，mismatch 數 |
| T04 | 26,565 實體檔逐檔 hash 對帳，0 missing／0 size 不符 |
| T05 | 18 列去重映射 schema（原列→目標列→新狀態→依據） |
| T06 | 值級覆蓋率欄位可機讀 |
| T07 | 23 模組逐條「要證偽什麼」 |
| T08 | 前 1,000 包逐包 `opened`／物件類型／錯誤數（lobby-prefab 295 優先） |
| T09 | 1,001–5,000 包逐包同上，累計 5,000 |
| T10 | 5,001–10,000 包逐包同上，累計 10,000 |
| T11 | 10,001–15,000 包逐包同上，累計 15,000 |
| T12 | 15,001–20,000 包逐包同上，累計 20,000 |
| T13 | 20,001–26,565 包逐包同上，累計 26,565、0 未開 |
| T14 | 抽 500 包反證開啟，理由不成立者逐包列 |
| T15 | 9 個未引用 bundle 內容＋不需開理由 |
| T16 | 物件類型直方圖＋dependency 閉包，與 F4 對帳 |
| T17 | 26,565 列全有 `opened`／`no_open_reason`，E1 產物 |
| T18 | 23 模組 gate 等價性逐模組表，失敗者升 UNRESOLVED |
| T19 | Shape/Color/Size 344/342/361 逐值殘留清單＋是否被消費 |
| T20 | UV/Velocity/Clamp/Force 3,717/1,103/4,333/4,767 逐值殘留清單 |
| T21 | Rotation/Noise/Collision/Trigger 等全庫停用逐值殘留清單 |
| T22 | 901 第三路重現，結論支持或推翻 |
| T23 | 反例搜尋空間＋命中數（命中即新根因候選） |
| T24 | WAKAMOFire 1/raw 4 與 87 集合第四路一致 |
| T25 | 87 顆 live `emissionRateOf` 逐顆 0，附執行期讀法 |
| T26 | 8 extra／3 missing／N12 三次重現一致 |
| T27 | `negative_falsification.json` 含 4 類陰性各自的獨立重現 |
| T28 | 18 列逐列裁決，append-only |
| T29 | 3 列狀態刷新有依據產物（rule4／N12 反證／README 裁定） |
| T30 | 54/94/91 統一為單一口徑＋理由 |
| T31 | N11 合併＋全量 2,187 上界收斂值 |
| T32 | 三帳本去重總表，重複列數 |
| T33 | 五態／已追層級／source 逐列完整性 100% |
| T34 | `full_fx_ledger_v3.json` 無 UNRESOLVED／NEEDS_*（E2） |
| T35 | 值級覆蓋率 ≥99.9%，附計算式 |
| T36 | cullingMode=3 91 顆收口（CONFIRMED／EXCLUDED／NRD）＋已追層級 |
| T37 | startSizeZ 89＋sizeOverLifetimeZ 81 收口＋已追層級 |
| T38 | moveWithTransform 50 收口＋已追層級 |
| T39 | useUnscaledTime 2 收口＋已追層級 |
| T40 | N11 265 廳／2,187 全量收口＋已追層級 |
| T41 | 九個 CH 廳收口（誠實 NRD）＋已追層級 |
| T42 | N6 剩 2 家族 opcode 收口＋已追層級 |
| T43 | 3 個 NEEDS_REAL_DEVICE 逐個附搜尋空間＋`unresolved_closure.json`（E9） |
| T44 | 亮度／曝光／後處理／透明度全域重算＋與 WO36 T25–T28 diff |
| T45 | Render queue 688 頁＋水層 277 廳未普查部分＋diff |
| T46 | extra mesh／spine noise／相機尺度逐值＋diff |
| T47 | Timeline 4,622 clip／4 窗源／第五源重搜＋diff |
| T48 | 非視覺域＋shader 105 家族／90 未映射／54 變體 opcode＋diff |
| T49 | dump.cs 4,927 方法／205 extern／400 icall 逐類＋diff |
| T50 | 62+ 支探針維度盲點＋sabotage 覆蓋率＋diff |
| T51 | 15 個反例候選逐個五態 |
| T52 | L1–L50＋N 全開枝，`lead_pool.json` 無「待查」 |
| T53 | 每個 CONFIRMED 的反例搜尋紀錄 |
| T54 | `loop_events` ≥12 輪、收班 ≥時鐘門檻 |
| T55 | 100 包反證開啟結果 |
| T56 | 搜尋空間＋覆蓋率＋所有「沒找到」理由 |
| T57 | claim_check 0 不符，C28 類判準不得硬編 append 支數 |
| T58 | 兩次 run_all 零漂移＋manifest 全檔 sha16（dynamic 標注） |
| T59 | `visual_oracle.md` 留空 |
| T60 | 60 題逐題五態表 |

**自我參照禁令**：任何「真值 vs 產品」比對，兩側不得共用同一份資料表或同一支函式；
違者該題無效重做（WO35 NOTE-004 Q1、NOTE-008 假 before/after、NOTE-011 C28 皆為前車）。

---

## §B 硬規則（27 條，違反任一條該次 flush 作廢）

1. **不過度依賴量測**：參數從原始資料／native／shader blob 推出；影片／截圖只當驗收夾具，禁止反推參數、禁止大量下載影片。
2. **不亂猜**：每個數值主張回答「量還是猜」，附 `檔案:行`／RVA／UnityPy 讀點；挖不到標 UNRESOLVED＋已追層級。
3. **不治標**：禁止逐廳調、硬編 pid 黑名單、「看起來像」微調；只修全庫統一前提（§0.5）。
4. **不准有任何遺漏**：L1–L50 與 append 每支開枝五態；不准「疑似」／「低風險略過」／「時間關係先跳過」／刪線索。
5. **五態紀律**：`CONFIRMED / EXCLUDED / UNRESOLVED / NEEDS_VISUAL_ORACLE / NEEDS_REAL_DEVICE`，不准混用、不准自創。
6. **不簽「完全符合遊戲」**；E10 由使用者給，班級不得代填 `visual_oracle.md`。
7. **唯讀為主**：只動 §0.5 允許的封閉式根因修；不改班級交付檔（Output35/36）以外既有檔、不改使用者 WIP（`docs/memory/` dirty、`index.html`、`main.js`、`package.json`、`README`、`LICENSE`）。
8. **零 commit／push／tag／`git add -A`**；只 stage 自己改的檔，絕不 `git add -A`。
9. **不跑 `sync_memory.sh`**；不碰 `docs/memory/` dirty。
10. **16 GiB RAM**：Electron／瀏覽器一次一實例；清實例前先 `pgrep -a electron` 看 `--user-data-dir`，**只殺自己開的探針實例**；跑完 `pgrep -a electron` 驗證歸零；重負載 UnityPy／numpy 與長跑測試錯開。
11. **禁止 `/tmp`**：解包／暫存放 workspace 持久目錄（例外 `~/.cache/ba-probe` 探針 userData，跑完清）。
12. **UnityPy 環境**：`/usr/bin/python3`（1.25.0），**不加 `-I`**；逐包必 `ulimit -v 5000000`＋一次一包＋`del env`＋`gc.collect()`；Node 指令不套 ulimit。
13. **E1 逐包必須可中斷續跑**：checkpoint 記錄已開包 sha16，崩了從下一包接，不准重頭掃。
14. **每個修正配一支可重跑迴歸探針**＋三態 sabotage，親手跑過才算；沒跑過 sabotage 的閘門視為不存在。
15. **動過 `app.js` 宣告區必跑真實開機** `WAIT_S=35 xvfb-run -a npx electron tests/app_boot_probe_main.js` → `[boot] PASS`；靜態探針不能取代。
16. **資料同步**：改 `assets/data/*.json` 必同步 `~/BA-MemorialLobby-Assets/data/`（Player `assets/data` gitignored，出貨靠 Assets `merged_data_items` 封 meta 包）。
17. **lobby key 兩套命名**：`lobby_index.json`／`ps_universe_copy.json` 混合大小寫，`lobby_particles.json`／`activation_windows.json` 小寫；混用會靜默 fallback 到 `Airi0_home` 拿 0 系統。
18. **缺 spine 包去 Assets Release 抓**：`v2026.1105.0` 的 `assets-lobby_<Hall>-….tar.gz`，tar 根 `assets/`，只解 `assets/spine/<Hall>`；別再判 NEEDS_REAL_DEVICE。
19. **對拍相位**：`hanako_ref.mp4` 前 20s 劇情、大廳進場 ~21–34s；我們端 intro 0–12.83s；只做形態對照，不做逐幀像素等價。
20. **陰性結論必須可證偽**：任何「沒有／全部／零」主張都要附搜尋空間、覆蓋率與第二份獨立重現；不准用「查過了」代替。
21. **claim_check 判準不得硬編 append 支數**（NOTE-011 C28 教訓）：線索池類斷言用「L1–L50 全在∧全有 state∧無待查」，附 sabotage 真紅。
22. **manifest 自引用條目不得列 sha**（NOTE-011 教訓）：含 `generated_at` 的產物與主線筆記標 `dynamic=True`，其餘嚴格 sha16 對帳。
23. **flush 紀律**：每題完成即刻寫 `INCREMENTS.md`（時間、產物 sha16、五態）；`shift_clock.json` 收班 ≥門檻；`loop_events` 不得空。
24. **句子回查產物**：REPORT 每個數字能在 `data/*.json` 找到；`claim_check.md` 逐句對帳 0 不符；兩次 `run_all` 規範化零漂移。

---

## §C 交付物

```
~/BA-Agent-Output37/
  REPORT.md                          # 60 題逐題五態
  claim_check.md                     # T57
  data/bundle_census_26565_v2.json   # E1 逐包（26,565 列全有 opened/no_open_reason）
  data/bundle_open_checkpoint.json   # T02 續跑
  data/bundle_object_histogram.json  # T16
  data/negative_falsification.json   # E8
  data/full_fx_ledger_v3.json        # E2
  data/ledger_dedup_map.json         # T28
  data/field_reconciliation_v2.json  # E3 值級
  data/topdown_bottomup_v3.json      # E4
  data/gate_blindspots_v3.json       # E5
  data/redteam_findings.json         # E6
  data/lead_pool.json                # L1–L50＋N
  data/unresolved_closure.json       # E9
  data/shift_clock.json              # ≥06:00／開工+10h
  data/coverage_over_time.json       # 單調上升，≥12 點
  data/visual_oracle.md              # E10 留空
  data/open_items.md                 # T59
  scripts/e1_bundle_opener.py        # 可中斷續跑逐包掃描器
  scripts/negative_falsify.py
  scripts/ledger_dedup.py
  scripts/field_reconcile_v2.py
  scripts/run_all.sh
  tests/wo37_*.mjs / *.py            # 每個修正一支＋sabotage
  testdata/                          # 持久目錄
  DELIVERY_MANIFEST.json
  INCREMENTS.md
  MAINLINE_NOTES.md                  # NOTE-012 移交
```

---

## §D 開場提示詞（給班級，直接貼）

> 你是工單 **37 v1** 的執行班。先讀 `~/BA-MemorialLobby-Player/docs/wo37_workorder.md` **全文**
> （特別是 §0.1 F 表、§0.2 帳本去重靶、§0.3 E1–E10、§0.4 線索池 L1–L50、
> §0.5 封閉式根因修、§B 27 條硬規則），再讀 `~/BA-MemorialLobby-Player/AGENTS.md`、
> `~/AGENTS.md`、`~/BA-Agent-Output35/MAINLINE_NOTES.md`（NOTE-001～008）、
> `~/BA-Agent-Output36/MAINLINE_NOTES.md`（NOTE-009～011）、
> `~/BA-Agent-Output37/MAINLINE_NOTES.md`（NOTE-012 移交）。
>
> 使用者裁示：「**看你，這班可以跑很久，派越多越好。**」
> 沿用：「**紅隊自由探索請他全部做完後，探到清晨 6:00，除非整個遊戲資料都肯完
> （幾乎不可能 XD）才能提早結束。深度、廣度 Max，不准有任何遺漏、
> 全部蛛絲馬跡都要探清楚！**」
> 三紅線：「**不過度依賴量測、不亂猜、不治標**」；第五次翻案後加：
> 「**我們一個一個調，絕對不是辦法**」；目標：
> 「**肯完所有資料，把所有可能性都調查，以達到機制完全正確、肉眼看不出差距的境界**」。
> ⇒ **60 題全部不可砍、0 可砍單、不設時間上限、一律到清晨 06:00
> （開工已過 06:00 者滿 10 小時）**。
>
> **起點不是空白**：WO36 跑了 10 小時、66 檔交付、0 產品修正，結論是
> 「**沒有第二個序列化殘留根因**」——但那是**陰性結論**，班級自己誠實寫了
> E1 部分、E2 NOT MET、E5 部分、E8 NOT MET。主線驗收（NOTE-010/011）又抓到
> claim_check 的 C28 假紅並修好。**你的主軸有三個**：
> ① **把陰性結論逐條證偽**（23 模組 EXCLUDED 的 gate 是否真的等價 Unity 語意、
> 901 無材質、4,099「不需開」判定）；
> ② **把 E1 26,565 逐包 UnityPy 開啟補到底**（時間不是限制，checkpoint 可續跑）；
> ③ **把 WO36 帳本 18 列開放項去重／狀態刷新**（marina 3 missing、N12、
> display_lut 其實已修／已反證，合併時沒去重）。
> 不是逐廳調、不是量測、不是削項目、不是 RNG。
>
> 第一個動作 **T01：把 §0.1 F1–F12 全部拿去證偽**（主線也可能錯，特別是
> F2 主線自己更正過兩次的 E1 口徑、F7 的 gate 等價性、F8 陰性範圍）。
> 錯了照實改，不准替主線找理由。
> T08–T17 是本班最長的硬工：26,565 逐包，**必須可中斷續跑＋OOM 防護**。
> T18–T27 是陰性證偽，T28–T35 是帳本去重，T36–T43 收 6 個 UNRESOLVED。
>
> §0.3 的 E1–E10 十條同時成立才准提早結束（E10 需使用者目視，你在跑時他不在
> 主機前 ⇒ 實務上不可能）；收班時鐘前寫「資料已肯完」視為 self-confabulation，
> flush 作廢、繼續跑。題目提前做完不准空轉也不准收班，跑 10 步循環直到收班。
> §0.4 有 L1–L50 線索池，每支都要開枝到五態；「什麼都沒找到」要附搜尋空間與覆蓋率。
>
> 唯讀審計班為主：只有 §0.5 允許的封閉式根因修可動產品碼／資料，且每個修正
> 配一支可重跑探針＋三態 sabotage；**不准為了讓 E2 變綠直接把 UNRESOLVED 改 CONFIRMED**。
> 不改使用者 WIP、不 commit／push／tag／`git add -A`、不碰 `docs/memory/` dirty、
> 不跑 `sync_memory.sh`。最終目視留使用者（T59／E10），**不准簽「符合遊戲」**。
>
> 產出進 `~/BA-Agent-Output37/`，每完成一題即刻 flush INCREMENTS.md。
> 16 GiB 一次一 Electron；清實例前先 `pgrep -a electron` 看 user-data-dir，別殺到使用者的 app。
> vite（port 5173）是使用者的，不准關、不准 spawn 第二個；若它沒在跑，也不要自行啟動。
> UnityPy 用 `/usr/bin/python3` 不加 `-I`，逐包 `ulimit -v 5000000`＋一次一包＋gc。
