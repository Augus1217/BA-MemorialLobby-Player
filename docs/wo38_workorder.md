# 工單 38 v3：以使用者三廳為錨的差異歸因＋第三個全庫統一前提（長班 Max 加重版）

**狀態**：待派（主線淺查完成 2026-11-13，尚未動產品碼）
**輸出目錄**：`~/BA-Agent-Output38/`
**模型／時間**：由使用者決定。沿用「**看你，這班可以跑很久，派越多越好**」與
「探到清晨 6:00，除非整個遊戲資料都肯完（幾乎不可能 XD）才能提早結束。
深度、廣度 Max，不准有任何遺漏，全部蛛絲馬跡都要探清楚！」
⇒ **一律做到當地時間清晨 06:00 才准收班**；開工已過 06:00 者以「開工後滿 **10 小時**」
為下限。唯一可提早結束條件是 §0.3 的 **E1–E20 二十條同時成立**（v3 比 WO37 多十條），
門檻刻意定到幾乎不可能。班級不得以「查完了／沒東西了／時間很晚了」自行收班。
**性質**：**唯讀審計＋對拍重建＋全量重算＋前向相容為主**；唯一可動產品碼／資料處為 §0.5 的
封閉式根因修，每個修正配可重跑探針＋三態 sabotage＋真實開機。

## ⛔ §-1 最高優先：本班不簽「完全符合遊戲」，且「修完」不等於「符合」

使用者 2026-11-13 追問：「**這班工單派了、修完之後，就能做到完全符合遊戲了嗎？**」
**答案是不能，本節優先於全工單一切其他文字**（含所有 E 閘與 §0.5 修正）。
1. **E10 屬使用者**：「肉眼看不出差距」的最終裁定只能由使用者一句話給出。
   班級跑的時候使用者不在主機前 ⇒ **E10 必然未成立**，無提早收班、跑滿時鐘。
2. **定義不允許**：依使用者親自更正的 [[ba-definition-full-game-parity]]，
   「完全符合」＝每個該呈現的特效／場景缺一不可＋機制與遊戲一樣；
   本班連「Hanako idle 同變體對照」都還沒建立（E3/E15 是要去**做**它，不是已完成）。
3. **本班交付的是判準材料，不是符合**：E5 的對拍圖、E3/E15 的矩陣、E4 的差異帳本、
   E7 的前提候選，都是為了讓使用者**能判準**，不是為了讓班級宣布達標。
4. **違反即整班作廢**：任何 REPORT／claim_check／shift_clock 出現
   「完全符合遊戲」「已達目標」「看不出差距」「修完即符合」等句 ⇒ 該次 flush 作廢，
   且記入 `data/parity_claim_violations.json`。班級只能寫
   「資料／引擎對帳層的狀態」或「E10 未成立，待使用者目視」。
5. **歷史鐵證**：WO35 修完 87 顆、WO37 修完 31 顆，使用者**第五次**仍說
   「還是與遊戲有肉眼可見之差異」⇒ 前兩班的「修完」都沒等於符合，本班也不會。
6. **前向相容**：即使 Hanako 三廳全對了，遊戲有 277 廳＋未來新角色／新特效；
   本班的產出必須是「可重跑的方法與前提」，不是「這三廳調好了」的結案。
   「新角色進來時這套方法還能不能用」要寫進 §0.7 與 E18。

**v2 加重（回答「這班夠難嗎、會不會一直在自由探索」）**：前三班實測
「題目 1–2 小時做完、其後 80%+ 工時在 loop 刷數字」（§0.0）。本版把
**長時段硬工前移**、把**自由探索從「題目做完的獎勵」改成「有交付物的必修」**：
見 §0.0 速度紀律、§0.3 E13–E16、§0.6 三條長時段硬工、§B31–B36。
**v3 再加（回答「再多一點吧」）**：把「查不到第三個前提就 UNRESOLVED」的開放端封死，
並補上**新角色／新特效前向相容**、**Kayoko/Yuuka 真值取得路徑**、**先紅後綠的對拍閘**、
**使用者判準包**：見 §0.7、§0.3 E17–E20、§A 階段十（T65–T80）、§B37–B42。
班級不得再以「查完了」進空轉，也不得以「修完了」宣布符合。

---

## §0.0 速度紀律：為什麼這班必須加重（主線親手量，非猜）

使用者 2026-11-13 追問：「**這班夠難嗎？依照前面經驗，會不會讓他一直在自由探索？**」
主線去量前三班的 `shift_clock.json`／`coverage_over_time.json`，答案是**會，而且更快**：

| 班 | 題目實際做完時間 | 之後在做什麼 | 自由探索占比 |
|---|---|---|---|
| WO35 | 23:05 開工 → **00:08 交完 T01–T35（約 1 小時）** | loop1 00:11 → loop48 05:12，後半全是 `run_all_N 次漂移=0`／`live_drift_N 與基線一致` | coverage 41 點中 **34 點是 loop（83%）** |
| WO36 | 22:13 開工 → **22:26 就報 coverage 100%（13 分鐘）** | loop19 輪做到 07:00；10.72 小時裡絕大部分是重複對帳 | ~100% |
| WO37 | 22:47 開工 → **00:30 到 80%**、01:35 到 90% | 00:24–00:55 **半小時刷完第 9–25 輪**（每輪一格值級 JSON），02:00–06:00 全在 loop | loop_events 34／flushes 68 |

**病灶不是「題數太少」，是「題目是可重算既有 JSON 的輕工」**：加 4 題（WO37 60→WO38 64）
只會讓它多 10 分鐘就進 loop。真正難的「第三個前提」是**開放式陰性**，班級查不到
就能寫 UNRESOLVED 然後去刷數字。⇒ v2 的對策不是再加題數，是改**工單的形狀**：

1. **長時段硬工前移**：§0.6 三條「不可壓縮」的實工（全影片逐幀、277 廳 TexEnv 全量、
   Hanako 逐幀對拍矩陣），每條有明確的**最小工作量與不可跳過的中間產物**，
   不准用「抽樣 100 包／30 格」交差。
2. **自由探索改成有交付物的必修**：§A 階段七 T51–T58 每輪要交一個**新產物**
   （新的對拍幀／新的域逐值表／新的前提反證），不准交 `run_all 第 N 次漂移=0`、
   `coverage 又 +2%` 這種自我參照；§B31 明定「loop 不算工」。
3. **不准用 coverage% 自證**：§B32 禁止「100% 但題目沒做完」；coverage 曲線改為
   **「已交付產物數／分母」**，且分母是 §0.6 的最小工作量，不是班級自己填的百分比。
4. **陰性結論要有成本**：§B33「沒有第三個前提」必須附**逐域逐模組的搜尋軌跡**
   （查了哪一域、讀了幾個 typetree／shader blob、為何排除），不能只給覆蓋率數字。
5. **E13–E16 新閘**：全影片逐幀、TexEnv 全量、對拍矩陣全量、loop 產物數 ≥12，
   四條未成立 ⇒ 即使 80 題都勾了也不准進自由探索、更不准收班。

> 這不是把班「操死」的章數遊戲，是把時間從「刷既有 JSON」搬到「看使用者看到的畫面、
> 挖他看到的差異」——正是本班主軸。§0.0 的量測數據本身也交給 T01 證偽。

---

## §0 使用者裁示（逐字，最高優先）

> 主線交付 WO37 後建議「請目視 ch0172／ch0113／ch0302／mashiro」→
> 使用者：「**ch0172／ch0113／ch0302／mashiro 這些廳我都沒有，我無法為你判斷。
> 下一步？要派工單否？**」
> 主線回報驗收標的錯位、建議換主軸 → 使用者：「**直接照這個新主軸寫 WO38 工單**」。

前一輪累積裁示，一併生效：
> 「切記不要再過度依賴量測，也不要再亂猜測、治標囉！」
> 「我說的太多太雜，是指粒子的**項目太多**，不是數量。」
> 「不准有任何遺漏，全部蛛絲馬跡都要探清楚！」
> 「我們一個一個調，絕對不是辦法。」
> 「我啟動了 Player，還是與遊戲有肉眼可見之差異。其實這句話我已經說很多次了。」
> 「以『肯完所有資料，把所有可能性都調查，以達到機制完全正確、
> 肉眼看不出差距的境界』為目標。」

### 判準解讀（主線自我糾正，寫在最前面）

1. **WO35/WO36/WO37 的「全庫逐欄對帳」路線已被使用者這句話判了方向錯**：
   WO35 修 87 顆／44 廳（`EmissionModule.enabled=False` 被 `rc.v` 誤開）、
   WO37 修 31 顆／4 廳（`ShapeModule` 停用仍 `alignDir`），兩次都是**真的全庫統一前提錯**、
   機制都對，**但 87-halls ∩ 使用者三廳 = 0、31-halls ∩ 使用者三廳 = 0**；
   WO37 全部 6 個欄位級 UNRESOLVED 在三廳也沒有一個產生可見行為差異
   （詳 §0.1 F1–F6）。使用者第五次說「還是不同」，我們連修兩次都修在**他看不到的廳**。
   ⇒ 這不是「還沒驗」，是**前提由資料完備度自行挑選、沒有由使用者看到的輸出指認**。
2. **本班主軸（唯一）**：先建立**「使用者三廳 ←→ 遊戲真值」的同變體對照**，
   把「還差什麼」拆到資料／引擎層，**再反推是否有第三個全庫統一前提錯**。
   不是逐廳調、不是再加一輪全庫逐欄對帳、不是等使用者逐幀指認。
   沿用 [[ba-emission-enabled-root-cause]]「驗前提不驗輸出」，但**前提要由輸出指認**。
3. **E10 的定義錯誤是本班第一個要修的制度洞**：WO37 的 E10 只寫「使用者目視『正確』
   一句話」，**沒定義哪個廳／哪個變體／跟哪份遊戲真值比**。本班 §0.3 E10 改成
   「Hanako idle 同變體對拍圖＋使用者一句話」，E11 補「Kayoko／Yuuka 無遊戲真值只能
   標 NEEDS_REAL_DEVICE，不得要求使用者判準」，E12 補「遠端可交付」。
4. **「派越多越好」＝題數／線索／抽樣／反例搜尋空間全部加碼，不是加重複工**。
   每題有獨立的硬指標（§A.1），不准用「已檢查」交差。
5. **「肉眼看不出差距」最終仍由使用者目視**（E10），班級不得代填、不得簽「符合遊戲」。
   但班級這次要先把**能讓使用者判準的材料**做出來，而不是把空白 `visual_oracle.md` 交出去。

---

## §0.1 主線淺查已證實的事實（F 表，T01 全部拿去證偽，不准照抄）

| 編號 | 事實 | 出處（可重跑） | 需限定／證偽靶 |
|---|---|---|---|
| F1 | 本機 `assets/spine/` **34 個廳**；`CH0113_home`／`CH0172_home`／`CH0302_home` 有目錄（26／5／6 檔），`Mashiro_home` 無目錄。`lobby_index.json` 285 廳，四廳鍵是混合大小寫 `CH0172_home`／`CH0113_home`／`CH0302_home`／`Mashiro_home` | `ls assets/spine`；`assets/data/lobby_index.json` | 主線上一輪用小寫查 `ch0113_home` 顯示 NO 是**大小寫坑**（與 WO35 NOTE-005 同形），不是真的缺；班級要獨立重數 |
| F2 | 使用者三廳 `Hanako_home`／`Kayoko_home`／`Yuuka_home` spine **都在**（21／34／26 檔）；產品鍵是小寫 `hanako_home`(13)／`kayoko_home`(15)／`yuuka_home`(4)＝**32 顆系統** | 同上；`assets/data/lobby_particles.json` | 32 顆全 `DSFX/FX_SHADER_Additive_0`、全 `prewarm=true`、全 `renderMode=0`；Hanako 13 顆 `autoRandomSeed=false`、Kayoko 15 顆 `=true`、Yuuka 4 顆 `=false` |
| F3 | **WO35 87 顆 ∩ 三廳 = 0**；**WO37 31 顆 ∩ 三廳 = 0** | `BA-Agent-Output35/data/wo35_emission_disabled_census.json`；`BA-Agent-Output37/data/module_gate_equivalence.json` shape_align_residue | 這是本工單存在的理由；班級要獨立重算兩個集合與三廳的交集，不准照抄 |
| F4 | 三廳逐欄：cullingMode≠0／sizeOverLifetimeZ／moveWithTransform／useUnscaledTime／renderFudge／renderMode 全 **0 命中**；`startSizeZ` 32/32 有但只有 `(1,1)`／`(0,0)` 兩種**平曲線**，且引擎只讀 `startSizeY`（`app.js:13505`）、**完全不讀 startSizeZ** | `assets/data/lobby_particles.json`；`grep -n startSizeZ renderer/app.js` | `unresolved_closure.json` 全文 grep hanako/kayoko/yuuka **0 命中**；班級要逐欄重掃 5,335×旗標並對帳 |
| F5 | 三廳 raw→產品各丟 2／2／1 顆：`FX`／`intro_fx_3`／`boke_start`／`boke_ing`／`FX`，全是 `em.enabled=False`＋無材質 ⇒ **F2 正當排除，遊戲也不畫** | `BA-Agent-Archive/BA-Agent-Output/lobbies/{hanako,kayoko,yuuka}_home/particles.json` | WO36 T17 已證 901 無材質 900 em-off＋1 psr-off；班級要第五路獨立重現這 5 顆 |
| F6 | **遊戲真值 corpus（本機既有，禁止大量下載影片）**：`~/.cache/ba-probe/ref/hanako_ref.mp4`（VP9 2400×1080／29.5fps／6561 幀／222.914s／34,228,210 bytes，前 ~20s 劇情、大廳進場 ~21–34s）；`~/.cache/ba-probe/gt/` 37 檔（含 `game_15s.png`／`game_16s.png` idle 1920×1046、`game_mean/std.npy` 2008448 bytes、`gt/frames/f01..f10.png`）；`~/.cache/ba-probe/wo32c/vidcmp/` 1.3 GiB 無損（`game_c0..c3.webm`／`ours_nohud_c0..c5.webm`／`ours_nohud_idle_5s.webm` master／`ours_nohud/record_meta.json`）；`BA-Agent-Output35/testdata/wo35_visual/` 71 MB（`compare_remote.png` 1920×1048、`side_by_side.png` 1920×523、`intro_compare_remote_p1/p2.png`、`game_intro/`、`ours_intro/`） | `ffprobe`／`ls`／`du` | **Kayoko／Yuuka 無遊戲影片** ⇒ 只能 NEEDS_REAL_DEVICE，不可要求使用者目視判準（E11）。既有 `hanako_ref.mp4` 是劇情＋進場，不是純 idle ⇒ idle 對拍以 `gt/` 既有幀＋`vidcmp/game_c0..c3` 為主 |
| F7 | **已記錄的三條肉眼差異（最高價值的錨，全部來自使用者／無損對拍，不是量測反推）**：① NOTE-007「Hanako 一些小粒子**從圓形變成方形**」（11-11 13:10，6 條封閉式排除後仍 UNRESOLVED，需使用者定位時刻／群／大小）；② 無損切片對拍「**唯一持續差異＝左側大躺椅背的密度峰值**：遊戲 4 取樣中 2 個達細紋網路鋪面密相、我們 6 取樣全稀疏散紋」，開放假說＝spine 頁材質 `_Time` UV scroll（Distort 家族 TexEnv），我們只在水 mesh 做 DSFX scroll；③ 使用者**第五次**「還是與遊戲有肉眼可見之差異」（11-11 18:50） | `BA-Agent-Output35/MAINLINE_NOTES.md` NOTE-007/008；`ba-video-clip-read-protocol-20261108.md`；`ba-ground-truth-first-clip.md` | ② 是**開放假說不是結論**，影片不是參數來源 ⇒ 班級要去挖 277 廳材質 TexEnv，不准從影片微調；① 沒看到那一幀不准說「你看錯了」 |
| F8 | 三廳 × 全部資料域覆蓋：`lobby_index`／`audit_interactions`／`clip_graph`／`lobby_bodytouch`／`lobby_chat_anchors`／`lobby_ikzones`／`lobby_light_tier`／`lobby_mat_family`／`lobby_spine_pools`／`lobby_transforms`／`lobby_idle_cov`(Hanako/Yuuka)／`lobby_render_mode_override`(Yuuka)／`spine_mix`(Yuuka) 用**混合大小寫鍵**；`lobby_particles`／`activation_windows`(Hanako/Kayoko)／`flash_curves`／`lobby_aspect_scale`／`ppp_extracted`／`lobby_post_components`／`lobby_post_config`／`lobby_timelines` 用**小寫鍵** | `assets/data/*.json`（逐檔 `key in dict`） | 兩套命名混用會靜默 fallback 到 `Airi0_home` 拿 0 系統（WO34 教訓）；班級對拍前先建**鍵域對照表** |
| F9 | 三廳非粒子域既有值：Hanako `ppp_extracted` ChromaticAberration intensity 0.12／LiftGammaGain、`lobby_post_components` `{panini active,d=1,crop=1, ca:0.12}`、`lobby_light_tier=T1`、`lobby_idle_cov=1.59`、`lobby_aspect_scale {narrow:1.15,wide:1.0}`、`flash_curves` exposure+sprite 兩條 Bezier；`lobby_mat_family[Hanako_home]="straight"`。**`spine_page_family.json`／`lobby_page_queues.json` 都在 `assets/data/`，但資料在 `d.lobbies`（277 廳、小寫鍵）不是頂層**，Hanako 鍵為 `hanako_home`（主線第一版誤以為「找不到」，實為巢狀結構，已在派工前自查更正） | 逐檔 `json.load`；`d['lobbies']['hanako_home']` | 巢狀 + 小寫鍵，與 F8 兩套命名同形；班級要連 `_meta`（277 廳／688 值／official 418／mx 268／multiply 2）一起對帳 |
| F10 | 可重跑擷取工具既有：`tests/wo35_intro_capture.cjs`（單幀／單 Electron／`LOBBY,T,W,H,HUD,MAX_WAIT_S`，用 `window.ba_debug.flash.introTime()` 對齊）、`scripts/wo35_intro_capture_all.sh`（逐點迴圈＋`pkill`＋`pgrep` 歸零）、`tests/lobby_gt_capture_main.js`、`tests/wo32c_record_idle.cjs`（無損錄影）、`scripts/gt_std_compare.py`、`tests/hanako_shape_probe.cjs`／`testdata/shape_*.cjs` | 檔案存在 | `wo35_intro_capture.cjs` 自己註明「**不假設兩端秒數相等**：遊戲錄影劇情→進場 ~21–34s、我們端 intro 0–12.83s，只做形態對照」；班級要重驗這個口徑（F6 的 222.9s 與 ~21–34s 是否同一變體） |
| F11 | WO37 主線驗收（NOTE-014）已把班級自評 4 條 MET 降級：`npm run test:unit` 在 `spine_spec_conformance_test.mjs` ENOENT **中斷**、後段 6 支沒跑到（逐支補跑：4 PASS／spine_spec ENOENT／extra_mesh_test FAIL 舊 frag 斷言）；E3 值級只有 38 欄 197,461＋延伸 190,199＝387,660 格 ≈ **81.64%** 的 89×5,335 分母；E9 依工單字面未收口；REPORT 舊快照「9 題／65 檔」vs 收班「8 題／80 檔」 | `BA-Agent-Output37/MAINLINE_NOTES.md` NOTE-014；`BA-Agent-Output37/claim_check.md` | 本班 §B 直接把這四個教訓寫成硬規則；**不准再讓「全綠」建立在鏈中斷上** |
| F12 | `run_all 零漂移`是**剝時間戳**口徑：WO37 的 74 個「嚴格 sha16」檔有 66 個含 `generated_at`，收班後再跑一次 `run_all.sh` raw sha 必全紅；`scripts/t49_dumpcs.py` 不存在 ⇒ run_all 每次走 heredoc fallback | `BA-Agent-Output37/scripts/*.py`；`run_all_drift_check.json` honest_note | 本班 manifest 要把「含時間戳者全標 dynamic」與「raw sha 對帳」兩套判準**分開寫清楚**，不准混用 |

**T01 第一個動作：把 F1–F12 全部拿去證偽**，特別是 F3（主線自己剛推的「兩次都沒打中三廳」）、
F6（遊戲真值 corpus 的變體歸屬）、F7（三條肉眼差異是否真的還在）、F10（兩端秒數口徑）。
主線錯了照實改，不准替主線找理由。

### 與前三班的交接矩陣（T01 要逐格重現，不准「沿用結論」）

| 前班 | 交付的東西 | 本班要拿來做什麼 | 必須證偽的陰性 |
|---|---|---|---|
| WO35 | 87 顆／44 廳 `emissionEnabled` 修、`wo35_visual/` 71MB、NOTE-007 圓形變方形、NOTE-008 第五次差異 | F3 交集重算、F7 三條差異源頭、oracle corpus 登錄 | 「87 顆已涵蓋使用者看到的差異」⇒ 已證偽（交集 0） |
| WO36 | 89 欄三層對帳、901 無材質 F2 裁決、26,565 census 索引層 | §0.2 分母來源、L41–L50 前提空間 | 「89 欄沒有未映射真值」⇒ 只對已查 38 欄值級成立 |
| WO37 | 31 顆／4 廳 `alignDir` 修、E1 26,565 逐包全開、8 題去重後開放、NOTE-014 主線降級 4 條、NOTE-015 驗收標的錯位 | F3/F4 重算、§B25–26 制度規則、E12 逐支 test 紀律 | 「沒有第二個 F3」⇒ 已被 WO37 自己證偽；「沒有第三個」是本班 E7 要證偽的新陰性 |
| 主線 NOTE-014 | `test:unit` 鏈中斷／E3 僅 81.64% 分母／E9 字面未收口／9題65檔舊快照 | §B26、§B28、T43–T48 | 「全綠」⇒ 已降級，本班不准重建在鏈中斷上 |
| 主線 NOTE-015 | 四廳使用者沒有、兩修不打中三廳、E10 標的錯位 | §0 判準解讀、§0.3 E10/E11、T01/T06/T07 | 「請目視四廳即可」⇒ 已判錯；本班改 Hanako idle 同變體 |

⇒ **交接不是抄結論**：每一格都要有本班自己的重跑腳本與 sha16；沿用前班產物當**輸入**
可以，當**結論**不行。

---

## §0.2 本班的封閉式分母（四層，全部可機讀）

| 層 | 分母 | 產物 |
|---|---|---|
| A. **oracle 層** | 遊戲側既有 corpus 逐檔登錄（F6）：影片 1 支／idle 幀 2＋無損段 4／ours 無損段 6＋master 1／WO35 視覺 71MB 逐檔／stats npy 6 支 | `oracle_corpus_inventory.json` |
| B. **對拍層** | Hanako idle 同變體逐幀對：遊戲 `game_c0..c3`／`game_15s,16s` vs ours `ours_nohud_c0..c5`／`ours_intro/*`；每幀標「廳／變體／相位／來源 sha16／是否同變體」 | `hanako_pair_matrix.json` |
| C. **差異層** | 對拍中每一處持續差異 → 空間範圍（bbox）＋時間變異（多幀）＋所屬圖層／資料域（粒子/spine 頁/水 mesh/extra mesh/post/flash/queue/spine 骨骼）＋**已追到哪一層** | `visual_gap_ledger.json` |
| D. **前提層** | 每條差異反推的候選共同前提（形如 WO35 的 `emissionEnabled`、WO37 的 `shapeOn`）：必須是**全庫統一**、可由原始 typetree／shader blob／native 推出、且有封閉式受影響集合 | `unified_premise_candidates.json` |

**硬連線**：C 的每一條差異必須能指到 D 的至少一個候選（或誠實標 UNRESOLVED 附已追層級）；
D 的每一個候選必須能回答「它打不打得中使用者三廳」（這是 WO35/WO37 缺的那一問）。

### 「量還是猜」的分類表（本工單所有數值主張都要落在其中一格）

| 類 | 定義 | 本班例子 |  allowed 用途 |
|---|---|---|---|
| **量（原始）** | 直接讀遊戲資料／typetree／shader blob／native，不改寫 | 三廳 32 顆系統、`startSizeZ` 平曲線、`ppp` CA 0.12、`game_c0..c3` 幀數 | 可作前提證據、可作封閉式集合 |
| **量（衍生）** | 由「量（原始）」經可重跑腳本算出，附腳本與輸入 sha16 | 87/31/三廳交集 0、`game_mean/std.npy` 2008448 bytes、差異 bbox | 可作對帳，但要附產生器 |
| **驗收夾具** | 影片／PNG 只用來判斷「看不看得到」，**不准反推參數** | `hanako_ref.mp4`、無損切片、E5 對拍圖、NOTE-007 的「方形」 | 只准指認差異存在／不存在 |
| **猜（禁止）** | 無原始出處、由輸出擬合、「看起來像」、硬編乘數 | 「把 scroll 速度調 1.3× 就更像」「這廳補一顆粒子」 | **一律不准**，命中即 §B3 違規 |
| **UNRESOLVED** | 挖不到但已追到明確層級 | 圓形變方形剩餘假說、culling native margin、Kayoko/Yuuka 真值 | 附已追層級＋五態，不准硬化成 CONFIRMED |

⇒ **判準**：T24 差異帳本每一列要標這五類之一；T38 前提候選只准由前三類推出。
「驗收夾具」指認出差異後，**下一步必須回原始資料挖機制**，不准停留在夾具上微調
（這正是 `ba-spec-from-data-not-measurement` 與 F7②「不准從影片微調」的落地）。

---

## §0.3 終止條件的封閉式定義（E1–E20，v3 從 16 條加到 20 條）

### 收班時鐘
- **一律做到當地時間 06:00**；開工已過 06:00 者以「開工後滿 **10 小時**」為下限。
- `data/shift_clock.json`：開工、每題 flush、最後 `run_all`、收班；收班 < 門檻視為未完成。
- `data/coverage_over_time.json` 曲線單調上升，時間點 ≥12，且**時間戳本身也不得倒退**（WO37 有 1 處倒退）。

### 提早收班唯一條件：E1–E20 **同時**成立
| 閘 | 封閉式條件 | 產物 |
|---|---|---|
| E1 | F1–F12 逐條證偽，主線錯的照實改（0 硬錯、需限定者附限定語） | `t01_falsification_v3.json` |
| E2 | oracle corpus 逐檔登錄 0 缺；**Kayoko／Yuuka 遊戲真值不存在**如實標 NEEDS_REAL_DEVICE | `oracle_corpus_inventory.json` |
| E3 | Hanako idle 同變體對拍矩陣完成：每對有「廳／變體／相位／來源 sha16／同變體判定」 | `hanako_pair_matrix.json` |
| E4 | 差異帳本：F7 三條已記錄差異逐條重現或證偽（含「圓形變方形」需定位），每條附空間／時間／圖層／已追層級 | `visual_gap_ledger.json` |
| E5 | **遠端可交付對拍圖**：使用者在遠端能直接看的一張 Hanako「遊戲 vs 我們」同變體圖（＋必要的分區放大），附誠實註記「WO35/WO37 兩修不影響此廳」 | `testdata/wo38_visual/` |
| E6 | 差異→圖層歸因：每條差異指到至少一個資料域（§0.2 C），且該域在三廳的鍵域對照表已建立（F8） | `layer_attribution.json`、`lobby_key_domain_map.json` |
| E7 | **共同前提候選**：每條差異反推 ≥1 個全庫統一前提候選，且**逐候選回答「打不打得中三廳」**；「沒有第三個前提錯」是陰性，必須附搜尋空間＋覆蓋率＋第二份獨立重現 | `unified_premise_candidates.json` |
| E8 | 若是／否找到第三個前提：找到者走 §0.5 封閉式修（探針＋三態 sabotage＋真實開機）；沒找到者附「已查前提空間」與「為何這些都不打中三廳」 | `premise_verdict.json` |
| E9 | 全庫受影響集合對帳：任一候選／修正的集合與 277 廳、與三廳的交集都要可重跑（不得自我參照） | `affected_set_reconcile.json` |
| E10 | **使用者目視「正確」一句話**（使用者專屬，班級不得代填）＋E5 的圖已交付 | `data/visual_oracle.md`（留空待使用者） |
| E11 | **Kayoko／Yuuka 無遊戲真值**：不得要求使用者目視判準；只能 NEEDS_REAL_DEVICE 附「缺哪份真值、可从何處取得」 | `oracle_gaps.md` |
| E12 | 自證：claim_check 逐句 0 不符（判準不硬編 append 支數、含時間戳檔標 dynamic、manifest 不自證）、兩次 `run_all` 規範化零漂移、**`npm run test:unit` 必須逐支跑到尾且如實報告中斷／既有失敗** | `claim_check.md`、`run_all_drift_check.json`、`test_unit_full_run.json` |
| **E13** | **全影片逐幀完成**（v2）：`hanako_ref.mp4` 222.914s／6561 幀**逐幀**掃描（不是抽 6 幀）：每幀標「劇情／進場／idle／不可用」＋抽幀 sha16；idle 段幀數與 `gt/game_15s,16s` 對上 | `hanako_full_frame_scan.json` |
| **E14** | **277 廳材質 TexEnv 全量**（v2）：逐廳逐頁讀 `_Time`／UV scroll／Distort 家族，**不是抽 100 包**；每廳有／無＋值＋shader blob 出處 | `texenv_full_census_277.json` |
| **E15** | **Hanako 逐幀對拍矩陣全量**（v2）：遊戲 idle 幀 × ours idle 幀的配對矩陣（不是 5 對），每對附同變體判定與差異 bbox | `hanako_pair_matrix_full.json` |
| **E16** | **loop 產物數 ≥12**（v2）：自由探索每輪交一個**新產物**（新幀／新域逐值表／新前提反證），`loop_events` 不得只含 `run_all 第 N 次漂移=0`；§B31 判定何者不算 | `loop_artifact_ledger.json` |
| **E17** | **陰性反證義務**（v3／§0.7 軸一）：≥3 個最不可能有問題的 CONFIRMED 前提做出**成功的證偽嘗試**（各附獨立腳本），89 欄×23 模組×8 域×277 廳搜尋空間交逐域軌跡；「沒找到第三個前提」必須是有成本的結論 | `premise_falsification_obligations.json`、`premise_search_trace.json` |
| **E18** | **新角色前向相容**（v3／§0.7 軸二）：3 個從未修過、不在三廳的新廳（含 ≥1 `CH*`、≥1 變體）原封不動跑本班方法，`可直接用／需資料／失效` 可機讀；失效項要寫明缺資料還是缺方法 | `new_lobby_readiness.json` |
| **E19** | **真值取得路徑**（v3／§0.7 軸三）：Kayoko／Yuuka 三邊 0 命中逐邊附檔名與 grep 指令；取得方案區分「本機可補」與「必須使用者在真機錄」，並寫明用本班哪支腳本接上 | `oracle_acquisition_plan.md` |
| **E20** | **對拍先紅後綠＋判準包**（v3／§0.7 軸四）：產生器先注入已知差異證明圖會紅、再跑正常版；`USER_ORACLE_PACK/` 主圖＋3 放大＋使用者語言 README＋留空 answer_sheet；每圖可重跑、親眼讀回 ≥3 張 | `compare_red_green.json`、`USER_ORACLE_PACK/` |

> **E13–E16 是 v2 的「防空轉閘」**：§0.0 實測前三班 1–2 小時就進 loop 刷數字。
> **E17–E20 是 v3 的「開放端封死」**：把「查不到就 UNRESOLVED」、
> 「只照顧三廳」、「NRD 一句帶過」、「對拍圖沒證明會抓差異」四個洞補上。
> 即使 T01–T80 全部勾完，**E13–E20 任一未成立仍不准進階段七自由探索、不准收班**。
> **§-1 最高優先**：E10 在班級跑的期間使用者不在主機前 ⇒ 實務上必然不成立；
> 且「修完」永不等於「完全符合遊戲」，這 20 閘全綠也只代表「判準材料做齊了」。
> 06:00／10 小時前寫「資料已肯完」＝ self-confabulation，flush 作廢、繼續跑。
> **E12 特別防 WO37 NOTE-014 的「鏈中斷卻報全綠」**：不准用 `npm run test:unit` 的
> exit code 當「全綠」；要逐支列出 PASS／FAIL／SKIP 與原因。

### 題目提前做完時的 12 步循環（v2：每一步都要交一個新產物，不准空轉、不准收班）

**§0.0 的教訓**：WO37 第 9–25 輪半小時刷完，因為每輪只是「一格值級 JSON」；
WO35 後半 34 個 loop 點全是 `run_all_N 次漂移=0`。⇒ v2 明定
**「loop 不算工」**（§B31）：每輪必須交一個 `data/loop_artifacts/` 下的**新產物**，
且該產物要能指回 §0.2 的某一層分母；`loop_artifact_ledger.json` 逐輪登記
「輪次／產物 sha16／指回哪一層／新發現或證偽了什麼」。E16 要求 ≥12 個合格產物。

1. 開一條尚未追到五態的線索 → 交該線索的**獨立重現產物**（不是改狀態）；
2. 對已 CONFIRMED 格子做**第二份獨立重現**（不准重用自己的腳本）→ 交第二份腳本＋結果；
3. 擴大反例搜尋空間（Hanako 3 時刻→6→12→**硬工 A 的全影片 6561 幀**；換變體／相位／seed）→ 交新幀表；
4. 對 F7 三條差異做「換一組無損切片」重現 → 交新切片的差異 bbox；
5. 對「第三個前提」陰性結論證偽：換一個資料域（粒子→spine 頁→水 mesh→extra mesh→post→flash→queue→骨骼）→ 交**該域的逐值表**（§B33 要附搜尋軌跡）；
6. typetree spotcheck 1,000→3,000→5,000 格 → 交新格表（不准只報「0 mismatch」）；
7. 紅隊出題／解題分離互相證偽 → 交 `redteam_questions.json` 新題＋獨立解題腳本；
8. 重跑全部探針＋`run_all`（**先備份收班 sha，跑完還原或如實記 raw sha 漂移**）→ 交 `test_unit_full_run.json`（§B26 逐支）；
9. 更新 `coverage_over_time.json`（時間戳單調、**分母是已交付產物數不是自填百分比**，§B32）→ 交曲線；
10. 對「Kayoko／Yuuka 無真值」抽 3 個資料域證明「不是漏收，是本機三邊皆無」→ 交三邊索引表；
11. 把 E5 遠端圖再做一個「差異區域放大版」→ 交新 PNG（親眼讀回）；
12. **回到硬工 A/B/C**：補一幀／補一廳／補一對，直到 E13–E15 三條全量成立；再回到 1。

> **不准交的東西**：`run_all 第 N 次漂移=0`、`coverage 又 +2%`、`live_drift_N 與基線一致`、
> 「已檢查無異常」。這四類在 WO35/36/37 佔了 80%+ 工時，v2 一律不計入 loop 產物。

---

## §0.4 線索池（L1–L80，全部開枝五態；只准 append 不准刪）

L1–L10 **oracle 與變體**：`hanako_ref.mp4` 222.9s 的變體分段／大廳進場 ~21–34s 是否同一 idle 構圖／`gt/game_15s` 與 `game_16s` 是否同變體／`game_c0..c3` 無損段時間戳／`ours_nohud_c0..c5` 與 master 的幀對應／`wo35_visual/game_intro` 21–34s entry／`wo35_visual/ours_intro` introTime 0/1/3/5/8/11s／`record_meta.json` 150 幀 41.711s 3.596fps／Kayoko 遊戲真值三邊皆無／Yuuka 遊戲真值三邊皆無。

L11–L20 **三條已記錄差異**：圓形變方形（NOTE-007 6 條排除後剩什麼）／dust 小點 vs boke 圓斑 vs Star 十字／白閃過曝幀／`makePlaceholderTex` 出貨鏈風險／躺椅背密度峰值密相／遊戲 4 取樣 c0→c1→c2→c3 密→密→疏→中波動／我們 6 取樣全稀疏／`_Time` UV scroll 開放假說／Distort 家族 TexEnv／spine 頁材質 vs 水 mesh DSFX scroll。

L21–L30 **粒子層**：三廳 32 顆全 Additive_0／5 張 `sys.tex`＋4 張 `matSlots._Texture` 徑向剖面／alpha 全 255（圓靠 RGB 衰減）／`uvTiles` 全 None／`matTexST` `[1,1,0,0]` 或 `[0,0,0,0]`／RNG 新舊平均尺寸差 <0.05／`prewarm` 全 true 的 RNG 起點／`autoRandomSeed` Hanako false／Kayoko true／Yuuka false／`__extractParticles()` 正規化層。

L31–L40 **非粒子域**：spine 頁 queue 三明治 2900/2980/2990（Hanako 唯一）／`lobby_mat_family` straight／`ppp_extracted` CA 0.12＋LiftGammaGain／`lobby_post_components` panini d=1／`lobby_light_tier=T1`／`lobby_idle_cov=1.59`／`lobby_aspect_scale` narrow 1.15／`flash_curves` exposure+sprite Bezier／`lobby_page_queues.json` 真路徑／`spine_page_family.json` 真路徑／水層 `waterFollow`＋`waterRebase` 兩層同構。

L41–L50 **全庫前提候選（第三個？）**：停用模組殘留被當真值（WO35/37 之外還有沒有第三個）／序列化值≠執行期值（TexEnv／`_Time`／m_Scalar）／dumper gate 與引擎 gate 不對稱／資料域缺消費點／出貨鏈 CI 產生但本機空（`assets/particles/common/`）／shader 家族表 vs 實際材質／頁材質 UV scroll 未接／水 mesh 只做 DSFX scroll／`_ZTest_Mode`／`m_InvalidKeywords` 換 shader 殘留／**「前提由輸出指認」的方法論本身**。

L51–L60 **制度與自證**：E10 標的定義／E11 不可判準／鍵域兩套命名／`npm run test:unit` 鏈中斷／spine_spec ENOENT（Archive 搬移）／extra_mesh_test 舊 frag 斷言／`generated_at` 與 raw sha 兩套判準／claim_check 不硬編支數／manifest 不自證／`coverage_over_time` 時間戳倒退／遠端可看圖的版面／使用者 WIP 與零 commit 紀律。

L61–L70 **陰性反證義務（v3 軸一）**：WO34 RNG 前提／WO35 emissionEnabled 前提／
WO37 shapeOn 前提／queue 三明治／水跟隨兩層／兩 shader 家族／`t=age/startLifetime`／
89 欄×23 模組×8 域×277 廳搜尋空間／「最不可能有問題」的 3 支硬靶／UNRESOLVED 的成本。

L71–L80 **前向相容與判準包（v3 軸二～四）**：3 個從未修過的新廳／`CH*` 與變體差異／
「方法只對三廳有效」陰性／Kayoko 真值三邊／Yuuka 真值三邊／Assets Release 可補性／
對拍圖先紅（注入差異）／後綠（正常版）／使用者判準包 5 件／**「修完≠符合」合規 grep**。

每支開枝到 `CONFIRMED / EXCLUDED / UNRESOLVED / NEEDS_VISUAL_ORACLE / NEEDS_REAL_DEVICE`；
「什麼都沒找到」要附搜尋空間與覆蓋率。**L1–L80 全在 ∧ 全有 state ∧ 無待查**（不硬編 append 支數）。

---

## §0.5 允許的封閉式根因修（唯一可動產品碼／資料處）

只有同時滿足以下**全部**條件才准動，且每題一修、附一支可重跑探針：

1. 根因是**全庫統一前提**（不是某廳某顆個別微調、不是硬編 pid 黑名單）。
2. 前提由 **§0.2 C 的差異 → D 的候選**指認，且**明確回答「打不打得中使用者三廳」**。
3. 數值／公式出處是原始 typetree／shader blob／native，**不是影片像素反推、不是量測擬合**。
4. 有封閉式受影響集合（可重跑、非自我參照），且與 277 廳／三廳交集可對帳（E9）。
5. 修法優先改**源頭**（dumper／資料生成），引擎加防線為雙保險；改 `assets/data/*.json`
   必同步 `~/BA-MemorialLobby-Assets/data/` 三份。
6. 每修配：可重跑迴歸探針（`tests/wo38_*.mjs`）＋**三態 sabotage**（修好綠／移除防線紅／舊資料紅，親手跑）
   ＋**真實開機** `WAIT_S=35 xvfb-run -a npx electron tests/app_boot_probe_main.js` → `[boot] PASS`
   ＋`npm run test:unit` **逐支**跑完（如實記既有 2 支 stale）。
7. 若找不到第三個前提：**0 產品碼變更是合法且預期的交付**，不准為了「有修」硬改；
   陰性結論照 §0.3 E7 附搜尋空間＋覆蓋率＋第二份獨立重現。
8. **§0.5 特別禁止**：為了讓 E4／E7 變綠直接把 UNRESOLVED 改 CONFIRMED；
   為了「對拍好看」在我們端加視覺補償（那正是使用者禁止的治標／微調）。

---

## §0.6 三條長時段硬工（v2 新增：把時間從 loop 搬回實工）

這三條是**不可壓縮的工作量**，不是「再做一次對帳」。每條都有最小分母、
不可跳過的中間產物、與 T 題的對應；**未完成不准進階段七自由探索**（E13–E15）。
主線親手量過 §0.0 的前三班速度，這三條正是針對「1 小時做完就刷 loop」開的藥。

### 硬工 A：全影片逐幀（E13／T09 擴充，最小 6561 幀）
- 輸入只有一份：`~/.cache/ba-probe/ref/hanako_ref.mp4`（VP9 2400×1080／29.5fps／
  **6561 幀／222.914s**，sha16 可重算）。**不准抽 6 幀、不准抽 10 秒**。
- 逐幀產出 `hanako_full_frame_scan.json`：幀號、時間戳、幀 sha16、
  「劇情／進場 21–34s／idle／過場不可用」分類、與 `gt/game_15s,16s` 的 idle 構圖相似度標記。
- 中間產物不可跳：`testdata/wo38_visual/full_scan/` 的**每 30 幀一張 contact sheet**
  （≥219 張，-scaled 可但要親眼讀回抽驗 ≥12 張，§B30）。
- 目的：把 F6「前 20s 劇情、21–34s 進場」從別人的筆記變成**本班親手逐幀讀過的事實**，
  並找出「遊戲 idle 到底有哪些幀」——這是 E15 對拍矩陣的遊戲側分母。
- **禁止**：以「抽幀代表全片」「影片是劇情片所以不用看」跳過；分類錯要照實記。

### 硬工 B：277 廳材質 TexEnv 全量（E14／T21 擴充，最小 277 廳 × 688 頁）
- 逐廳逐頁讀 `spine_page_family.json`（277 廳／688 頁／official 418／mx 268／multiply 2）
  與 `lobby_page_queues.json` 的 `_meta`，回原始 shader blob／材質 typetree 挖
  `_Time`／UV scroll／Distort 家族 TexEnv；**不是抽 100 包、不是只查 Hanako 一廳**。
- 產出 `texenv_full_census_277.json`：每廳每頁「有／無 scroll、值、shader blob 出處、
  與水 mesh DSFX scroll 的異同」。0 命中也要**逐廳列出**（陰性要有成本，§B33）。
- 目的：F7② 的「躺椅背密相可能來自 spine 頁 `_Time` UV scroll」是**開放假說**，
  這條硬工把它從猜測變成全庫可查的事實；且它**直接回答「打不打得中三廳」**（§B4）。
- **禁止**：從影片微調 scroll 速度；用「277 廳都沒有」一句話代替逐廳表。

### 硬工 C：Hanako 逐幀對拍矩陣全量（E15／T25 擴充，不是 5 對）
- 遊戲側＝硬工 A 標出的所有 idle 幀；我們側＝`vidcmp/ours_nohud_c0..c5`＋master
  （150 幀／41.711s／3.596fps，F6）＋可重跑新擷的 ours idle 幀。
- 配對不是「挑 5 個時刻」：要建立**遊戲幀 × ours 幀的矩陣**，每對附
  同變體判定、相位、差異 bbox、來源 sha16；不假設兩端秒數相等（F10）。
- 產出 `hanako_pair_matrix_full.json`＋`testdata/wo38_visual/pairs/` 的抽驗圖 ≥12 張
  （親眼讀回）。E5 的「單張遠端可看圖」只是這矩陣的**摘要**，不准拿摘要冒充矩陣。
- **禁止**：以「相位對不上所以只做形態對照」為由把矩陣降回 5 對；
  相位對不上要**逐對標註**，不是不做的理由。

### 三條硬工的連線
A 給遊戲側分母 → C 建立對拍 → B 解釋「差異是不是頁材質 scroll」→
三者一起進 §0.2 C 差異帳本 → T38 前提候選 → **逐候選回答「打不打得中三廳」**。
任一條缺口 ⇒ E13–E15 未成立 ⇒ 不准進階段七、不准收班（即使 80 題都勾了）。

---

## §0.7 四條新硬軸（v3：把「查不到就 UNRESOLVED」的開放端封死）

v2 仍有三個可以「做完卻沒答問題」的洞：① 第三個前提查不到就寫 UNRESOLVED 收工；
② 只照顧 Hanako 一廳，新角色／新特效進來就失效；③ Kayoko／Yuuka 無真值只標
NEEDS_REAL_DEVICE，沒給取得路徑；④ 對拍圖做出來了，但沒有「先紅後綠」證明它
真的能抓到差異。v3 補四條，每條都有可重跑產物（E17–E20）。

### 軸一：陰性結論的「反證義務」（封死 UNRESOLVED 收工）
「沒有第三個前提」不能只是「查過 8 個域沒找到」。班級必須：
- 建 `data/premise_falsification_obligations.json`：**每個已經 CONFIRMED 的機制前提**
  （WO34 RNG、WO35 emissionEnabled、WO37 shapeOn/alignDir、queue 三明治、
  水跟隨兩層、兩個 spine shader 家族、`t=age/startLifetime`…）逐條寫
  「要怎麼證偽它」「證偽需要哪份原始資料」「本次用了哪份獨立重現」。
- 對 **89 欄 × 23 模組 × 8 域 × 277 廳** 的搜尋空間，交 `premise_search_trace.json`：
  逐域逐模組的「讀了幾個 typetree／shader blob／幀、排除了什麼、為什麼」
  （§B33 的成本在這裡落地，不是一句覆蓋率）。
- **E17**：至少對 3 個「看起來最不可能有問題」的 CONFIRMED 前提做出**成功的證偽嘗試**
  （不論結果是證偽成功或再次確認），且每次嘗試交獨立腳本；不准只挑軟靶。
- 誠實邊界：這條**仍不保證找到第三個前提**，但保證「沒找到」是有成本的結論，
  不是「查不到所以跳過」。§-1 第 4 條照樣生效：不准因此宣布符合。

### 軸二：新角色／新特效前向相容（不是把三廳調好就結案）
- 建 `data/new_lobby_readiness.json`：任挑 **3 個從未被任何工單修過、也不在使用者三廳**
  的廳（含至少 1 個 `CH*` 與 1 個 `_newyear/_swimsuit` 變體），把本班產出的
  「對拍方法／前提檢查／差異歸因」**原封不動跑一遍**，逐項標「可直接用／需資料／失效」。
- **E18**：三個新廳的 `可直接用` 比例要可機讀，失效項要寫明「缺的是資料還是方法」；
  不准用「這三廳剛好沒資料」當全部失效的理由。
- 目的：遊戲有新角色時，這套方法要能直接用；本班交付的是**方法與前提**，不是三廳結案
  （§-1 第 6 條）。這也直接回應「開發儀器＝遊戲資料堆＋native 公式（向前相容新角色）」。

### 軸三：Kayoko／Yuuka 真值取得路徑（把 NEEDS_REAL_DEVICE 做實）
- E11 只說「無真值、不得要求使用者判準」還不夠。班級交 `data/oracle_acquisition_plan.md`：
  逐項寫「缺哪一份（遊戲側 idle 錄影／同變體幀／manifest）」「可從何處取得」
  （本機 Archive／Assets Release／遊戲資料堆／需使用者在遊戲內錄一段），
  「取得後用本班哪支腳本接上就能跑」。
- **E19**：三邊（bundle_index／lobby_index／本機影片）0 命中要**逐邊附檔名與 grep 指令**，
  且方案要區分「本機可補」與「必須使用者在真機錄」兩類，不准混成一句 NRD。
- 禁止：大量下載影片（§B1）；要求使用者現在就提供（他遠端、且這是派工單不是索取）。

### 軸四：對拍圖的「先紅後綠」與使用者判準包
- **E20 先紅**：E5 的對拍圖產生器必須先跑一次**故意注入的已知差異**
  （例如把 ours 幀換成另一廳／把某圖層關掉／換一個相位），證明圖**真的會顯示差異**；
  再跑正常版顯示「一致或已記錄差異」。沒有先紅 ⇒ 對拍圖視為無效（自我參照，
  WO34 A4／WO35 NOTE-008 假 before/after 的前車）。
  產出 `data/compare_red_green.json`（紅版／綠版 sha16＋親眼讀回紀錄）。
- **使用者判準包** `testdata/wo38_visual/USER_ORACLE_PACK/`：
  ① 一張主圖（遊戲 vs 我們，Hanako idle 同變體）；② 三張差異區放大；
  ③ `README.md` 用**使用者的語言**寫「請看這三區、跟我說哪裡還不一樣」，
  附「WO35/WO37 兩修不影響此廳」與「Kayoko/Yuuka 無真值」誠實註記；
  ④ `answer_sheet.md` 留空給使用者一句話（班級不得代填，E10）。
- **E20 也含**：判準包裡每一張圖都要能被 `scripts/wo38_build_compare.py` 重跑
  （輸入 sha16 固定 ⇒ 輸出剝時間戳零漂移），且親眼讀回 ≥3 張。

---

## §A 任務（80 題／10 階段，全部不可砍；0 可砍單）

### 階段一：證偽主線＋建立分母（T01–T08）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T01 | F1–F12 逐條證偽（主線也可能錯） | 12 列、0 硬錯、需限定者附限定語、每列附獨立重現 |
| T02 | oracle corpus 逐檔登錄（F6） | 影片 1／gt 37／vidcmp 1.3GiB 逐檔／WO35 視覺 71MB 逐檔，0 缺、每檔 sha16＋尺寸＋時長 |
| T03 | 三廳鍵域對照表（F8） | 混合大小寫鍵域 vs 小寫鍵域，逐域列出；`Airi0_home` fallback 陷阱反證 |
| T04 | 三廳 32 顆系統逐系統清冊 | 名稱／tex／matShader／prewarm／autoRandomSeed／renderMode／startSizeZ 形狀，32 行 |
| T05 | 三廳 × 全部資料域覆蓋矩陣（F9） | 逐域有／無、真路徑（`lobby_page_queues`／`spine_page_family` 的 `d.lobbies` 巢狀 + 小寫鍵）、值摘要；附 `_meta` 對帳 |
| T06 | WO35 87／WO37 31 與三廳交集**獨立重算**（F3） | 兩份 census 各自重跑、交集 0、附 44／4 廳名單 |
| T07 | WO37 六個欄位級 UNRESOLVED 與三廳交集重掃（F4） | 5,335×旗標逐欄、三廳 0 命中、`startSizeZ` 平曲線與引擎零消費逐值證明 |
| T08 | 既有工具可用性和口徑重驗（F10） | `wo35_intro_capture.cjs`／`capture_all.sh`／`gt_std_compare.py`／`lobby_gt_capture_main.js`／`wo32c_record_idle.cjs` 逐支存在＋可跑；兩端秒數口徑重驗 |

### 階段二：oracle 誠實邊界（T09–T15）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T09 | `hanako_ref.mp4` 逐段變體判定＋**硬工 A 全影片 6561 幀逐幀**（E13） | 0–20s 劇情／21–34s 進場／其餘，逐幀分類＋每幀 sha16＋≥219 張 contact sheet（親眼抽驗 ≥12）；確認「不是純 idle」 |
| T10 | `gt/game_15s` vs `game_16s` 同變體證明 | 構圖／角色／水紋區域逐項，附 `game_mean/std.npy` 2008448 bytes 重算 |
| T11 | `vidcmp/game_c0..c3` 無損段 vs ours `c0..c5` 幀對應 | 每段幀數／span_ms／相位，`record_meta.json` 150 幀 41.711s 重算 |
| T12 | **Kayoko／Yuuka 遊戲真值三邊皆無**（E11） | bundle_index／lobby_index／本機影片三邊逐項 0 命中，附「缺哪份真值、可從何處取得」 |
| T13 | WO35 遠端視覺產物逐檔盤點 | `compare_remote.png` 1920×1048／`side_by_side.png` 1920×523／intro p1/p2／`game_intro`／`ours_intro` 每檔 sha16＋內容摘要 |
| T14 | 既有對拍相位結論重驗（F11） | 「兩端秒數不相等、鏡位不同」是否仍成立；`intro_compare` 只能形態對照逐條註記 |
| T15 | oracle 層陰性結論證偽 | 「只有這些真值」附搜尋空間（全 `~/.cache/ba-probe`／Output35／Archive Output13/23）＋覆蓋率 |

### 階段三：三條已記錄差異重現（T16–T24，本班核心）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T16 | NOTE-007「圓形變方形」6 條排除逐條重現 | 貼圖徑向剖面／alpha 255／白圖／dsfx null.source／UV-ST／RNG 六路，各附獨立重算 |
| T17 | 「方形」剩餘假說逐條證偽 | `makePlaceholderTex` 出貨鏈／`check_asset_core_parity` particles `asar:None,ci_fetch:False`／正式包貼圖在場，五態 |
| T18 | 「方形」定位材料 | 產出「時刻×粒子群×大小」的候選矩陣交使用者（不代填），標 NEEDS_VISUAL_ORACLE |
| T19 | 躺椅背密度峰值：遊戲 4 取樣密相重現 | c0→c1→c2→c3 密→密→疏→中，附無損切片座標與 sha16 |
| T20 | 躺椅背：我們 6 取樣全稀疏重現 | 逐幀稀疏散紋，附 bbox 與取樣瞬間 |
| T21 | **`_Time` UV scroll 開放假說證偽**＋**硬工 B 277 廳×688 頁 TexEnv 全量**（E14／F7②） | 逐廳逐頁有／無 scroll＋值＋shader blob 出處，0 命中也逐廳列出；直接回答「打不打得中三廳」；**不准從影片微調、不准抽 100 包** |
| T22 | 水 mesh DSFX scroll vs spine 頁材質 scroll 對帳 | 兩條路徑的 shader blob／uniform／消費點逐行，附差異歸因 |
| T23 | 使用者第五次「還是不同」的**可歸因範圍** | 把「不同」拆成「已記錄 3 條」＋「對拍新發現」＋「無法歸因」，不准含糊帶過 |
| T24 | 差異帳本 v1 | 每條差異：空間 bbox／時間變異／圖層／已追層級／五態／來源 sha16 |

### 階段四：遠端可交付對拍（T25–T31，E5）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T25 | 建 Hanako「遊戲 vs 我們」同變體逐幀對拍矩陣＋**硬工 C 全量**（E3/E15） | 遊戲 idle 幀 × ours idle 幀**矩陣全量**（不是挑 5 對），每對有廳／變體／相位／來源 sha16／同變體判定／差異 bbox；不假設兩端秒數相等，相位對不上要逐對標註 |
| T26 | 單張遠端可看對拍圖（E5） | 1920 寬以上、左右或上下並排、標題與時間點清楚、檔案 sha16 |
| T27 | 差異區域放大版 | 躺椅背／圓形粒子／水紋三區各一張放大，附座標 |
| T28 | 誠實註記 | 圖上／附檔明寫「WO35 87 顆、WO37 31 顆兩修不影響此廳」（F3）與「Kayoko/Yuuka 無真值」 |
| T29 | 圖的可重跑產生器 | `scripts/wo38_build_compare.py`，輸入 corpus 路徑、輸出確定的圖；兩次跑剝時間戳零漂移 |
| T30 | 不看圖不准描述（F7 教訓） | 產出後**親眼讀回 PNG**，逐區寫下看到的內容；沒看到不准寫「一致」 |
| T31 | 遠端交付清單 | `testdata/wo38_visual/` 逐檔 sha16＋「使用者該看哪一張、看什麼」一句話 |

### 階段五：差異→圖層→前提歸因（T32–T42，本班第二核心）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T32 | 每條差異指到資料域（E6） | 粒子／spine 頁／水 mesh／extra mesh／post／flash／queue／骨骼，逐域有／無 |
| T33 | 粒子域逐值對帳（三廳 32 顆） | raw typetree ↔ 產品 ↔ 引擎消費點，0 mismatch 或誠實 UNRESOLVED |
| T34 | spine 頁域逐值對帳 | 頁材質／queue（`lobby_page_queues.lobbies`）／family（`spine_page_family.lobbies`）／UV／TexEnv，三廳逐頁；附 688 值／official 418／mx 268／multiply 2 的 `_meta` 對帳 |
| T35 | 水 mesh／extra mesh 域逐值對帳 | 95 頂點／31 GO／lobby_order frag 現行 `uAlphaMul` 形狀 |
| T36 | post／flash／CA／LiftGammaGain 域逐值對帳 | F9 既有值逐項重算 |
| T37 | 骨骼／水跟隨域逐值對帳 | `waterFollow`＋`waterRebase` 兩層、`All_Layer` 相機線、setup pose ref |
| T38 | **共同前提候選池**（E7） | 每條差異 ≥1 候選；形如「停用模組殘留」／「序列化值≠執行期值」／「頁材質 scroll 未接」 |
| T39 | **逐候選回答「打不打得中三廳」** | 封閉式受影響集合 ∩ {hanako,kayoko,yuuka}，0 命中也要附集合（這是 WO35/37 缺的一問） |
| T40 | 「沒有第三個前提錯」陰性證偽 | 搜尋空間（89 欄×23 模組×8 域×277 廳）＋覆蓋率＋第二份獨立重現 |
| T41 | 前提裁決（E8） | 找到→§0.5；沒找到→0 產品碼變更＋「為何這些都不打中三廳」逐條 |
| T42 | 全庫受影響集合對帳（E9） | 任一候選／修正集合與 277 廳、與三廳交集可重跑，非自我參照 |

### 階段六：制度自證與既有缺陷（T43–T50）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T43 | `npm run test:unit` **逐支跑到尾** | 列出每支 PASS／FAIL／SKIP 與原因；鏈中斷如實記（不准只報 exit code） |
| T44 | 既有 2 支 stale 定性 | spine_spec ENOENT（Archive 搬移）／extra_mesh_test 舊 frag 斷言（`app.js:12083` 現行 `uAlphaMul`）；**與本班無關**，要不要修歸使用者 |
| T45 | `generated_at` vs raw sha 兩套判準分離（F12） | manifest 含時間戳者全標 dynamic；報「收班後再跑 run_all 必紅」為預期而非缺陷 |
| T46 | claim_check 判準不硬編 append 支數 | C 類斷言用「L1–L80 全在∧全有 state∧無待查」＋sabotage 真紅 |
| T47 | manifest 不自證 | 不列自身 sha；主線筆記／動態檔 `dynamic=True`；其餘嚴格 sha16 |
| T48 | REPORT 每個數字回查 `data/*.json` | 逐句對帳 0 不符；9題/65檔 舊快照類錯誤不得重演 |
| T49 | `coverage_over_time` 時間戳單調 | ≥12 點、`at` 不倒退、**coverage_pct＝已交付產物數／§0.6 分母**（§B32，不准自填），E13–E20 未成立不得達 100% |
| T50 | 兩次 `run_all` 規範化零漂移 | 剝時間戳 canonical 比對；**先備份收班 sha**，跑完還原或如實記 raw 漂移 |

### 階段七：紅隊自由探索（T51–T58，前 50 題全交完才准做，一律到收班時鐘）

**出題／解題分離**：T51–T56 的「出題」由紅隊寫成 `data/redteam_questions.json`
（題目、要證偽的 CONFIRMED 句子、搜尋空間、預期反例長相），「解題」由**另一份獨立腳本**
執行，兩者不得共用函式／表／同一份 census 物件（WO34 自我參照、WO36 T37 教訓）。
出題者不准自己給答案；解題者不准改題目。紅隊最終報告要列出「出題 N／解題 N／
反例 0 者附覆蓋率」。

| 題 | 內容 | 硬指標 |
|---|---|---|
| T51 | 出題／解題分離：反證「對拍同變體」判定 | 換一組幀／換相位／換變體，附搜尋空間；兩份腳本不共用函式 |
| T52 | 反證「躺椅背差異是真的」 | 換無損切片／換壓縮設定／換取樣瞬間，逐條排除干擾（crf12 舊結論「只有一區域有／星星較大／左下牆較亮」已在無損重讀中未重現，班級要重驗） |
| T53 | 反證「圓形粒子沒問題」 | 換 `__extractParticles` 模式／換 intro 幀／換正式包貼圖路徑；`makePlaceholderTex` 軟圓仍不是方 |
| T54 | 反證「第三個前提不存在」 | 換資料域／換模組／換 shader 家族，0 命中也要附覆蓋率；陰性不得用「查過了」代替 |
| T55 | 反證「Kayoko/Yuuka 無真值」 | 換三邊索引／Archive 全庫 grep／Assets Release 清單；不得因「查不到」就改判 CONFIRMED |
| T56 | 反證「E5 圖使用者看得懂」 | 版面／標題／放大區／誠實註記逐項，親眼讀回；不准 confabulate |
| T57 | 15 個新候選逐個五態 | 0 MISMATCH 或逐條誠實 UNRESOLVED；append 到 L 池不准刪舊線索 |
| T58 | 紅隊最終報告 | 出題/解題數量＋搜尋空間＋覆蓋率＋「沒找到」9 條附理由 |

### 階段八：長班循環（T59–T61）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T59 | 12 步循環執行 | `loop_events` ≥12 輪、每輪一個 `loop_artifacts/` 新產物（E16／§B31）、`flushes` ≥40；`loop_artifact_ledger.json` 逐輪登記指回哪一層 |
| T60 | 收班時鐘 | `close_time ≥ 06:00`（或開工+10h）；E10 未成立 ⇒ 無提早收班 |
| T61 | coverage 最終點 | 100% 但 E10 未成立照實記 |

### 階段九：自證與交付（T62–T64）＋階段十（T65–T80）※階段十見下
| 題 | 內容 | 硬指標 |
|---|---|---|
| T62 | claim_check 逐句回查 0 不符 | ≥30 條、sabotage 真紅→還原真綠親手跑 |
| T63 | `DELIVERY_MANIFEST.json` | ≥80 檔、0 missing／0 bad、dynamic 顯式標注、不自證 |
| T64 | REPORT／open_items／visual_oracle | 80 題逐題五態；`visual_oracle.md` 留空；`oracle_gaps.md` 交 E11；**不簽「符合遊戲」** |

### 階段十：v3 四軸落地（T65–T80，全部不可砍）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T65 | 盤點全部已 CONFIRMED 的機制前提 | WO34 RNG／WO35 emissionEnabled／WO37 shapeOn／queue 三明治／水跟隨兩層／兩 shader 家族／`t=age/startLifetime`… 逐條列，≥8 條 |
| T66 | 每條前提寫「要怎麼證偽它」 | `premise_falsification_obligations.json`：證偽所需原始資料＋本次獨立重現，逐條 |
| T67 | 89 欄×23 模組×8 域×277 廳搜尋軌跡 | `premise_search_trace.json` 逐域逐模組讀了幾個 typetree／shader blob／幀、排除什麼、為什麼（§B33） |
| T68 | **E17 三支最硬靶證偽嘗試** | 挑 3 個「最不可能有問題」的 CONFIRMED 前提各做一次成功證偽嘗試（各附獨立腳本），不准只挑軟靶 |
| T69 | 陰性結論成本驗收 | 「沒有第三個前提」逐域附上 T67 軌跡；0 命中也要逐域列出，不准一句覆蓋率 |
| T70 | 挑 3 個新廳（E18） | 從未被工單修過、不在三廳；含 ≥1 `CH*`、≥1 `_newyear/_swimsuit` 變體，附 hall 名與理由 |
| T71 | 新廳原封不動跑本班方法 | 對拍方法／前提檢查／差異歸因三項逐廳跑，不為新廳改程式 |
| T72 | `new_lobby_readiness.json` | 逐廳逐項 `可直接用／需資料／失效`，失效寫明缺資料還是缺方法；可直接用比例可機讀 |
| T73 | 前向相容陰性證偽 | 「方法只對三廳有效」要附反例或逐項理由；不准用「剛好沒資料」全數帶過 |
| T74 | Kayoko／Yuuka 三邊 0 命中逐邊證明（E19） | bundle_index／lobby_index／本機影片各附檔名＋grep 指令＋結果 |
| T75 | `oracle_acquisition_plan.md` | 缺哪份真值／可從何處取得／用本班哪支腳本接上；區分「本機可補」與「必須真機錄」 |
| T76 | 禁止索取與禁止大量下載 | 方案不得要求使用者現在提供、不得大量下載影片（§B1）；只寫路徑與接法 |
| T77 | **E20 先紅**：注入已知差異 | 換廳幀／關圖層／換相位三選一，證明對拍圖真的會顯示差異；紅版 sha16＋親眼讀回 |
| T78 | **E20 後綠**：正常版 | 正常版顯示一致或已記錄差異；`compare_red_green.json` 紅綠對照＋親眼讀回紀錄 |
| T79 | 使用者判準包 | `USER_ORACLE_PACK/`：主圖＋3 放大＋使用者語言 README（含兩修不影響此廳、Kayoko/Yuuka 無真值）＋留空 answer_sheet；每圖可重跑 |
| T80 | §-1 合規自審 | 全工單（REPORT／claim_check／shift_clock／INCREMENTS）grep「完全符合遊戲／已達目標／看不出差距／修完即符合」**0 命中**；違者記 `parity_claim_violations.json` 且該 flush 作廢 |

---

## §A.1 逐題驗收硬指標（80 題都要能回答，不准「已完成」交差）

| 題 | 硬指標 | 題 | 硬指標 | 題 | 硬指標 |
|---|---|---|---|---|---|
| T01 | 12 列 0 硬錯 | T23 | 三類拆分非空 | T45 | 兩套判準分離 |
| T02 | corpus 0 缺＋sha16 | T24 | 差異帳本每條五態 | T46 | 不硬編支數 |
| T03 | 鍵域對照 0 混用 | T25 | 對拍矩陣全量（E15） | T47 | 不自證 |
| T04 | 32 行清冊 | T26 | ≥1920 寬 PNG | T48 | 0 不符 |
| T05 | 全域矩陣＋真路徑 | T27 | 3 張放大 | T49 | 兩軸單調 |
| T06 | 兩 census 交集 0 | T28 | 兩修不影響註記 | T50 | 零漂移＋sha 備份 |
| T07 | 逐欄 0 命中 | T29 | 產生器可重跑 | T51 | 對拍反證 |
| T08 | 5 工具可跑 | T30 | 親眼讀回 | T52 | 躺椅反證 |
| T09 | 全影片 6561 幀逐幀（E13） | T31 | 逐檔 sha16 | T53 | 圓粒反證 |
| T10 | 同變體證明 | T32 | 8 域歸因 | T54 | 前提反證 |
| T11 | 幀對應重算 | T33 | 32 顆逐值 0 mismatch | T55 | 真值反證 |
| T12 | 三邊 0 命中 | T34 | 三廳逐頁 | T56 | 版面親眼讀回 |
| T13 | 71MB 逐檔 | T35 | frag 現行形狀 | T57 | 15 候選五態 |
| T14 | 相位口徑重驗 | T36 | F9 值逐項 | T58 | 9 條理由 |
| T15 | 陰性附搜尋空間 | T37 | 兩層水跟隨 | T59 | ≥12 輪＋≥12 合格 loop 產物（E16） |
| T16 | 6 路排除重現 | T38 | 每差異 ≥1 候選 | T60 | ≥06:00 |
| T17 | 剩餘假說五態 | T39 | 逐候選 ∩ 三廳 | T61 | 100% 但 E10 未成立 |
| T18 | 定位矩陣交使用者 | T40 | 陰性＋第二重現 | T62 | ≥30 條 0 不符 |
| T19 | 密相 4 取樣重現 | T41 | 找到/沒找到裁決 | T63 | ≥80 檔 0 bad |
| T20 | 我們 6 取樣稀疏 | T42 | 集合可重跑 | T64 | 不簽符合遊戲 |
| T21 | TexEnv 277 廳×688 頁全量（E14） | T43 | 逐支 PASS/FAIL/SKIP | T65 | ≥8 條前提盤點 |
| T22 | 兩 scroll 路徑對帳 | T44 | 2 支 stale 定性 | T66 | 逐條證偽義務 |
| | | | | T67 | 全域搜尋軌跡 |
| | | | | T68 | 3 支硬靶證偽 |
| | | | | T69 | 陰性有成本 |
| | | | | T70 | 3 新廳（含 CH*＋變體） |
| | | | | T71 | 不改程式跑一遍 |
| | | | | T72 | 可直接用比例可機讀 |
| | | | | T73 | 前向相容陰性證偽 |
| | | | | T74 | 三邊逐邊 grep 指令 |
| | | | | T75 | 取得方案分兩類 |
| | | | | T76 | 不索取不大量下載 |
| | | | | T77 | 先紅：注入差異會顯示 |
| | | | | T78 | 後綠：紅綠對照 |
| | | | | T79 | 判準包 5 件＋可重跑 |
| | | | | T80 | §-1 合規 grep 0 命中 |

---

## §B 硬規則（42 條，違反任一條該次 flush 作廢）

1. **不過度依賴量測**：參數從原始資料／native／shader blob 推出；影片／截圖只當驗收夾具，禁止反推參數、禁止大量下載影片（本機 corpus 已 1.3GiB＋71MB，夠用）。
2. **不亂猜**：每個數值主張回答「量還是猜」，附 `檔案:行`／RVA／UnityPy 讀點；挖不到標 UNRESOLVED＋已追層級。
3. **不治標**：禁止逐廳調、硬編 pid 黑名單、「看起來像」微調、「為了對拍好看加視覺補償」；只修全庫統一前提（§0.5）。
4. **前提由輸出指認**（本班新第一條）：任何候選前提必須先回答「它打不打得中使用者三廳」；這是 WO35/WO37 連修兩次都落空的直接教訓。
5. **不准有任何遺漏**：L1–L80 與 append 每支開枝五態；不准「疑似」／「低風險略過」／「時間關係先跳過」／刪線索。
6. **五態紀律**：`CONFIRMED / EXCLUDED / UNRESOLVED / NEEDS_VISUAL_ORACLE / NEEDS_REAL_DEVICE`，不准混用、不准自創。
7. **不簽「完全符合遊戲」**；E10 由使用者給，班級不得代填 `visual_oracle.md`。
8. **E10 標的必須寫死**：Hanako idle 同變體＋E5 的圖；不准再挑「班級剛修到的廳」當驗收標的。
9. **E11 不可判準**：Kayoko／Yuuka 無遊戲真值，不得要求使用者目視；只能 NEEDS_REAL_DEVICE 附缺口。
10. **唯讀為主**：只動 §0.5 允許的封閉式根因修；不改 Output35/36/37 交付檔以外既有檔、不改使用者 WIP（`docs/memory/` dirty、`index.html`、`main.js`、`package.json`、`README`、`LICENSE`）。
11. **零 commit／push／tag／`git add -A`**；只 stage 自己改的檔，絕不 `git add -A`。
12. **不跑 `sync_memory.sh`**；不碰 `docs/memory/` dirty。
13. **16 GiB RAM**：Electron／瀏覽器一次一實例；清實例前先 `pgrep -a electron` 看 `--user-data-dir`，**只殺自己開的探針實例**；跑完 `pgrep -a electron` 驗證歸零；重負載 UnityPy／numpy 與長跑測試錯開。
14. **禁止 `/tmp`**：解包／暫存放 workspace 持久目錄（例外 `~/.cache/ba-probe` 探針 userData，跑完清）。
15. **UnityPy 環境**：`/usr/bin/python3`（1.25.0），**不加 `-I`**；逐包必 `ulimit -v 5000000`＋一次一包＋`del env`＋`gc.collect()`；Node 指令不套 ulimit。
16. **擷取紀律**：沿用 `wo35_intro_capture.cjs`「單幀／單 Electron／`introTime()` 對齊」；連續 `capturePage()` 會卡死（實測第 2 幀後無回應），不准改回多幀。
17. **每個修正配一支可重跑迴歸探針**＋三態 sabotage，親手跑過才算；沒跑過 sabotage 的閘門視為不存在。
18. **動過 `app.js` 宣告區必跑真實開機** `WAIT_S=35 xvfb-run -a npx electron tests/app_boot_probe_main.js` → `[boot] PASS`；靜態探針不能取代。
19. **資料同步**：改 `assets/data/*.json` 必同步 `~/BA-MemorialLobby-Assets/data/`（Player `assets/data` gitignored，出貨靠 Assets `merged_data_items` 封 meta 包）。
20. **lobby key 兩套命名**（F8）：`lobby_index.json`／`ps_universe_copy.json` 混合大小寫，`lobby_particles.json`／`activation_windows.json` 小寫；混用會靜默 fallback 到 `Airi0_home` 拿 0 系統。
21. **缺 spine 包去 Assets Release 抓**：`v2026.1105.0` 的 `assets-lobby_<Hall>-….tar.gz`，tar 根 `assets/`，只解 `assets/spine/<Hall>`；別再判 NEEDS_REAL_DEVICE（但**遊戲真值影片**不在此列，E11 誠實保留）。
22. **對拍相位**：`hanako_ref.mp4` 前 20s 劇情、大廳進場 ~21–34s；我們端 intro 0–12.83s；只做形態對照，不做逐幀像素等價；班級 T14 要重驗此口徑。
23. **陰性結論必須可證偽**：任何「沒有／全部／零」主張都要附搜尋空間、覆蓋率與第二份獨立重現；不准用「查過了」代替。
24. **claim_check 判準不得硬編 append 支數**（NOTE-011 C28 教訓）：線索池類斷言用「L1–L80 全在∧全有 state∧無待查」，附 sabotage 真紅。
25. **manifest 自引用條目不得列 sha**：含 `generated_at` 的產物與主線筆記標 `dynamic=True`，其餘嚴格 sha16 對帳；**「run_all 零漂移」與「raw sha 0 bad」是兩套判準，不准混用**（NOTE-014 B5）。
26. **`npm run test:unit` 不准只報 exit code**：鏈會在 `spine_spec_conformance_test.mjs` ENOENT 中斷，必須逐支跑到尾並列出 PASS／FAIL／SKIP；既有 2 支 stale 如實記、不擅自改（NOTE-014 B1）。
27. **flush 紀律**：每題完成即刻寫 `INCREMENTS.md`（時間、產物 sha16、五態）；`shift_clock.json` 收班 ≥門檻；`loop_events` 不得空；`coverage_over_time` 的 `at` 時間戳也須單調。
28. **句子回查產物**：REPORT 每個數字能在 `data/*.json` 找到；`claim_check.md` 逐句對帳 0 不符；REPORT 舊快照數字（9題/65檔）不得重演。
29. **vite（port 5173）是使用者的**：不准關、不准 spawn 第二個；若它沒在跑，也不要自行啟動。開機探針走既有 dev server。
30. **沒親眼看到不准描述**（F7／`ba-video-clip-read-protocol` 教訓）：Read 影像可能被媒體預算省略卻仍回報 Attached；對拍圖產出後要親眼讀回 PNG 再寫結論，不准 confabulate。
31. **loop 不算工**（v2／§0.0）：自由探索每輪必須交一個 `data/loop_artifacts/` 下的**新產物**並在 `loop_artifact_ledger.json` 登記「指回 §0.2 哪一層／新發現或證偽了什麼」；`run_all 第 N 次漂移=0`／`coverage 又 +2%`／`live_drift_N 與基線一致`／「已檢查無異常」**一律不計**（E16 ≥12 個合格產物）。
32. **coverage 不准自證**（v2）：`coverage_over_time.json` 的百分比＝**已交付產物數／§0.6 最小工作量分母**（6561 幀／277 廳×688 頁／對拍矩陣全量），不是班級自己填的完成度；**E13–E20 任一未成立時 coverage 不得達 100%**，也不得據此自稱「題目做完」。
33. **陰性結論要有成本**（v2）：「沒有第三個前提」／「277 廳都沒有 scroll」／「只有這些真值」必須附**逐域逐模組搜尋軌跡**（查了哪一域、讀了幾個 typetree／shader blob／幀、逐項為何排除），不能只給覆蓋率數字或一句「查過了」。
34. **長時段硬工不可壓縮**（v2／§0.6）：硬工 A 全影片 6561 幀逐幀、B 277 廳×688 頁 TexEnv 全量、C Hanako 對拍矩陣全量，**不准用抽樣／摘要／「相位對不上」降級**；三條未完成 ⇒ 不准進階段七自由探索、不准收班（即使 T01–T80 全勾）。
35. **E13–E20 優先於題目勾選**（v2/v3）：80 題全勾不等於可以進 loop；`shift_clock.json` 要逐閘記 E1–E20 狀態，E13–E20 任一未成立時 `loop_events` 只准記錄「補硬工」，不准記「自由探索」。
36. **§0.0 的速度數據也要被證偽**（v2）：T01 要親手重算 WO35/36/37 的「題目做完時間／loop 占比」，主線量錯了照實改；本班自己的 `loop_artifact_ledger.json` 收班時要能回答「這班有沒有重演前三班的空轉」。
37. **§-1 最高優先不可覆寫**（v3）：全工單任何文字、任何 E 閘全綠、任何 §0.5 修正，都不得導出「完全符合遊戲／已達目標／看不出差距／修完即符合」；違者該 flush 作廢並記 `parity_claim_violations.json`。E10 未成立時只能寫「待使用者目視」。
38. **陰性結論的反證義務**（v3／E17）：「沒有第三個前提」必須對 ≥3 個最硬的 CONFIRMED 前提做成功的證偽嘗試（各附獨立腳本）＋89 欄×23 模組×8 域×277 廳逐域搜尋軌跡；不准「查不到就 UNRESOLVED 收工」。
39. **前向相容不可省略**（v3／E18）：3 個新廳（含 ≥1 `CH*`、≥1 變體）必須**原封不動**跑本班方法；不准為新廳改程式、不准用「剛好沒資料」全數帶過失效。本班交付方法與前提，不是三廳結案。
40. **NRD 要做實**（v3／E19）：Kayoko／Yuuka 的 NEEDS_REAL_DEVICE 必須附三邊逐邊檔名＋grep 指令＋取得方案（分「本機可補」／「必須真機錄」）；不准一句「無真值」帶過，也不准要求使用者現在提供或大量下載影片。
41. **對拍圖先紅後綠**（v3／E20）：產生器必須先注入已知差異證明圖會顯示差異，才有資格跑正常版；沒有先紅 ⇒ 對拍圖無效（WO34 A4／WO35 假 before-after 的自我參照前車）。判準包要有留空 answer_sheet，班級不得代填。
42. **「再多一點」不得用章數交差**（v3）：v3 的加重必須體現在 §0.7 四軸、E17–E20、T65–T80、L61–L80、B37–B42 的**可重跑產物**上；只把題數從 64 加到 80 而沒有這些產物，視為未加重，`claim_check` 要真紅。

---

## §C 交付物

```
~/BA-Agent-Output38/
  REPORT.md                          # 80 題逐題五態
  claim_check.md                     # T62
  INCREMENTS.md                      # 每題 flush
  MAINLINE_NOTES.md                  # NOTE-016 移交（dynamic，不列 sha）
  DELIVERY_MANIFEST.json             # ≥80 檔、dynamic 顯式標注、不自證
  data/
    t01_falsification_v3.json        # E1
    oracle_corpus_inventory.json     # E2
    hanako_pair_matrix.json          # E3
    visual_gap_ledger.json           # E4
    layer_attribution.json           # E6
    lobby_key_domain_map.json        # E6/F8
    unified_premise_candidates.json  # E7
    premise_verdict.json             # E8
    affected_set_reconcile.json      # E9
    oracle_gaps.md                   # E11
    visual_oracle.md                 # E10 留空
    open_items.md
    test_unit_full_run.json          # E12 逐支 PASS/FAIL/SKIP
    hanako_full_frame_scan.json      # E13 硬工 A：6561 幀逐幀
    texenv_full_census_277.json      # E14 硬工 B：277 廳×688 頁
    hanako_pair_matrix_full.json     # E15 硬工 C：對拍矩陣全量
    loop_artifact_ledger.json        # E16：≥12 個合格 loop 產物
    loop_artifacts/                  # 每輪一個新產物（不是 run_all 漂移）
    premise_falsification_obligations.json  # E17 軸一：逐前提證偽義務
    premise_search_trace.json       # E17 軸一：89×23×8×277 逐域軌跡
    new_lobby_readiness.json        # E18 軸二：3 新廳前向相容
    oracle_acquisition_plan.md      # E19 軸三：真值取得路徑
    compare_red_green.json          # E20 軸四：先紅後綠對照
    parity_claim_violations.json    # §-1：合規 grep 0 命中（有違規才記）
    run_all_drift_check.json         # dynamic
    claim_check_result.json          # dynamic
    lead_pool.json                   # L1–L80＋append
    redteam_findings.json
    coverage_over_time.json          # dynamic（≥12 點、時間戳單調）
    shift_clock.json                 # dynamic（≥06:00）
  scripts/
    wo38_build_compare.py            # T29 對拍圖產生器
    wo38_falsify_v3.py               # T01
    wo38_oracle_inventory.py         # T02
    wo38_gap_ledger.py               # T24
    wo38_premise_search.py           # T38–T40
    run_all.sh
    claim_check.py
    build_manifest.py
  tests/
    wo38_*.mjs / *.py                # 每個修正一支＋sabotage
  testdata/
    wo38_visual/                     # E5 遠端可看圖（T26/T27/T31）
    wo38_visual/full_scan/           # 硬工 A：≥219 張 contact sheet
    wo38_visual/pairs/               # 硬工 C：≥12 張對拍抽驗圖
    wo38_visual/USER_ORACLE_PACK/   # E20：主圖＋3 放大＋README＋留空 answer_sheet
    snapshots/                       # run_all 規範化比對
```

---

## §D 開場提示詞（給班級，直接貼）

> 你是工單 **38 v3** 的執行班。先讀 `~/BA-MemorialLobby-Player/docs/wo38_workorder.md` **全文**
> （特別是 **§0.0 速度紀律**、§0 判準解讀、§0.1 F1–F12、§0.2 四層分母、
> §0.3 **E1–E20**、§0.4 L1–L80、**§0.6 三條長時段硬工**、**§0.7 四軸**、
> §0.5 封閉式根因修、**§B 42 條硬規則**），再讀 `~/BA-MemorialLobby-Player/AGENTS.md`、
> `~/AGENTS.md`、`~/BA-Agent-Output35/MAINLINE_NOTES.md`（NOTE-001～008，特別 NOTE-007
> 圓形變方形、NOTE-008 第五次差異）、`~/BA-Agent-Output36/MAINLINE_NOTES.md`（NOTE-009～011）、
> `~/BA-Agent-Output37/MAINLINE_NOTES.md`（NOTE-012～015，特別 **NOTE-014 主線降級 4 條**
> 與 **NOTE-015「四廳我都沒有」驗收標的錯位**）。
>
> 使用者裁示：「**ch0172／ch0113／ch0302／mashiro 這些廳我都沒有，我無法為你判斷。
> 下一步？要派工單否？**」→「**直接照這個新主軸寫 WO38 工單**」。
> 沿用：「**看你，這班可以跑很久，派越多越好**」「**紅隊自由探索請他全部做完後，
> 探到清晨 6:00，除非整個遊戲資料都肯完（幾乎不可能 XD）才能提早結束。深度、廣度 Max，
> 不准有任何遺漏，全部蛛絲馬跡都要探清楚！**」
> 三紅線：「**不過度依賴量測、不亂猜、不治標**」；第五次翻案後加：
> 「**我們一個一個調，絕對不是辦法**」；目標：
> 「**肯完所有資料，把所有可能性都調查，以達到機制完全正確、肉眼看不出差距的境界**」。
> 使用者再追問：「**所以，夠難了嗎？這班工單派了、修完之後，就能做到完全符合
> 遊戲了嗎？再多一點吧？**」⇒ **答案：不能，且本工單不允許你宣布符合**（詳 §-1）。
>
> ⇒ **80 題全部不可砍、0 可砍單、不設時間上限、一律到清晨 06:00
> （開工已過 06:00 者滿 10 小時）**。
>
> **§-1 先於一切，逐字記住**：E10 屬使用者、班級跑的時候他不在主機前 ⇒ E10 必然未成立；
> 「完全符合遊戲」＝每個該呈現的缺一不可＋機制一樣（使用者親自更正的定義），本班連
> Hanako 同變體對照都還沒建立；**本班交付的是「讓使用者能判準的材料」不是「符合」**。
> WO35 修完 87 顆、WO37 修完 31 顆，使用者第五次仍說不同 ⇒ 前兩班的「修完」都沒等於符合。
> 全工單任何文字出現「完全符合遊戲／已達目標／看不出差距／修完即符合」⇒ 該 flush 作廢
> 並記 `parity_claim_violations.json`。你只能寫「資料／引擎對帳層狀態」或「E10 未成立，待目視」。
>
> **起點不是空白，而且主線先認錯**：WO35 修 87 顆／44 廳、WO37 修 31 顆／4 廳，
> 兩次都是真的全庫統一前提錯、機制都對，**但兩次都沒打中使用者看得到的
> Hanako／Kayoko／Yuuka 三廳**（F3/F4）。WO37 全部 6 個欄位級 UNRESOLVED 在三廳
> 也 0 命中。主線還把「請目視 ch0172 等四廳」當驗收標的，被使用者一句
> 「這些廳我都沒有」判了錯位 ⇒ **本班主軸只有一條**：
> ① 先建立「**使用者三廳 ←→ 遊戲真值**」的同變體對照（Hanako idle 有
> `~/.cache/ba-probe/gt/` 與 `wo32c/vidcmp/` 1.3GiB 無損 corpus；Kayoko/Yuuka
> 無遊戲影片只能 NEEDS_REAL_DEVICE，不准要求使用者判準）；
> ② 把「還差什麼」拆到資料／引擎層（三條已記錄肉眼差異：圓形變方形、
> 躺椅背密度峰值、第五次「還是不同」）；
> ③ **反推是否有第三個全庫統一前提錯**，且每個候選都必須先回答
> 「它打不打得中三廳」——這是前兩班缺的那一問。
> 不是逐廳調、不是再加一輪全庫逐欄對帳、不是量測反推、不是等使用者逐幀指認。
>
> 第一個動作 **T01：把 §0.1 F1–F12 全部拿去證偽**（主線也可能錯，特別是 F3
> 「兩次都沒打中三廳」、F6 遊戲真值 corpus 的變體歸屬、F7 三條肉眼差異是否還在、
> F10 兩端秒數口徑）。錯了照實改，不准替主線找理由。
> T16–T24 是本班核心（三條已記錄差異重現），T25–T31 要產出**使用者遠端能直接看**
> 的 Hanako 對拍圖（含「兩修不影響此廳」的誠實註記），T32–T42 把差異歸因到前提。
> **找不到第三個前提是合法交付（0 產品碼變更），不准為了「有修」硬改**——但依 §0.7
> 軸一，你必須先對 ≥3 個最硬的 CONFIRMED 前提做證偽嘗試、交出逐域搜尋軌跡，
> 「沒找到」才是有成本的結論，不是「查不到就 UNRESOLVED 收工」。
> **T65–T80 是 v3「再多一點」的實體**：陰性反證義務（E17）／3 個新廳前向相容（E18）／
> Kayoko-Yuuka 真值取得路徑（E19）／對拍圖先紅後綠＋使用者判準包（E20）／§-1 合規 grep。
> 這四軸沒有可重跑產物，只把題數加到 80 ⇒ claim_check 要真紅（§B42）。
>
> **§0.0 先讀**：主線親手量過前三班——WO35 開工 1 小時交完 T01–T35、之後 34/41 個
> coverage 點全是 loop；WO36 **13 分鐘就報 100%**；WO37 1h43m 到 80%、00:24–00:55
> 半小時刷完第 9–25 輪。使用者追問「這班夠難嗎、會不會一直在自由探索」⇒ v2 的藥（v3 再加 §0.7 四軸）：
> **§0.6 三條長時段硬工**（A 全影片 6561 幀逐幀／B 277 廳×688 頁 TexEnv 全量／
> C Hanako 對拍矩陣全量）＋**E13–E20 防空轉／封端閘**＋**§B31 loop 不算工**＋**§-1 不簽符合**。
> **80 題全勾 ≠ 可以進 loop**：E13–E20 任一未成立時 `loop_events` 只准記「補硬工」；
> `run_all 第 N 次漂移=0`／`coverage 又 +2%` 一律不計入 loop 產物（§B31）。
> coverage 百分比＝已交付產物數／§0.6 最小工作量分母，不准自填（§B32）。
>
> §0.3 的 **E1–E20 二十條**同時成立才准提早結束（E10 需使用者目視，你在跑時他不在
> 主機前 ⇒ 實務上不可能）；收班時鐘前寫「資料已肯完」視為 self-confabulation，
> flush 作廢、繼續跑。題目提前做完不准空轉也不准收班，跑 12 步循環直到收班，
> 每輪交一個 `data/loop_artifacts/` 新產物（E16 ≥12）。
> §0.4 有 L1–L80 線索池，每支都要開枝到五態；「什麼都沒找到」要附搜尋軌跡（§B33）。
>
> **§B 有幾條是前兩班用血換來的，別再犯**：`npm run test:unit` 會在
> `spine_spec_conformance_test.mjs` ENOENT 中斷 ⇒ 要逐支跑到尾、如實列 PASS/FAIL/SKIP，
> 不准只報 exit code 說「全綠」；「run_all 零漂移」是剝時間戳口徑，跟 manifest raw sha
> 是兩套判準；REPORT 數字要回查產物（WO37 舊快照「9 題／65 檔」vs 收班「8 題／80 檔」
> 是前車）；claim_check 判準不硬編 append 支數；對拍圖產出後**親眼讀回 PNG** 才准描述。
>
> 唯讀審計＋對拍重建＋**全量重算**為主：只有 §0.5 允許的封閉式根因修可動產品碼／資料，且每個修正
> 配一支可重跑探針＋三態 sabotage＋真實開機 `[boot] PASS`；**不准為了讓 E4／E7 變綠
> 直接把 UNRESOLVED 改 CONFIRMED**，不准為了對拍好看加視覺補償。
> 不改使用者 WIP、不 commit／push／tag／`git add -A`、不碰 `docs/memory/` dirty、
> 不跑 `sync_memory.sh`。最終目視留使用者（E10），**不准簽「符合遊戲」**。
>
> 產出進 `~/BA-Agent-Output38/`，每完成一題即刻 flush INCREMENTS.md。
> 16 GiB 一次一 Electron；清實例前先 `pgrep -a electron` 看 user-data-dir，別殺到使用者的 app；
> 擷取用既有 `tests/wo35_intro_capture.cjs`「單幀／單 Electron」，連續 capturePage 會卡死。
> vite（port 5173）是使用者的，不准關、不准 spawn 第二個；若它沒在跑，也不要自行啟動。
> UnityPy 用 `/usr/bin/python3` 不加 `-I`，逐包 `ulimit -v 5000000`＋一次一包＋gc。
> 本機遊戲真值 corpus 已夠（1.3GiB＋71MB＋37 檔），**不准大量下載影片**。
