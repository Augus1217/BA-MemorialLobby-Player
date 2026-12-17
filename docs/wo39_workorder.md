# 工單 39 v3：水膜視覺尺度歸因與封閉式修正（使用者目視確認版）

**狀態**：待派（主線淺查完成 2026-11-14，**尚未動產品碼**）
**輸出目錄**：`~/BA-Agent-Output39/`
**時間**：沿用「一律做到當地時間 06:00；開工已過 06:00 者以開工後滿 10 小時為下限」。
唯一可提早收班條件＝§0.3 的 **E1–E17 同時成立**（E10 需使用者目視 ⇒ 實務上不可能）。
**性質**：**歸因班（read-only 為主）＋封閉式修正**。唯一可動產品碼處為 §0.5，
每修配可重跑探針＋三態 sabotage＋真實開機。

**v2 加重（2026-11-14 主線回答使用者「夠難嗎？」）**：v1 只有 40 題／24 規則／E1–E12，
比 WO38 v3（80 題／42 規則／E1–E20）明顯輕；而前三班實測「題目 1–2.5 小時做完、
其後 80%+ 工時刷 loop」（WO38 更只跑 2h26m 就交）。v1 這種輕工單會重演空轉。
v2 不是灌題數，是補三條**會真正吃掉工時且必須有產物**的實工：
① **原始 shader blob 逐指令解碼**（H4 要答案不是猜）；
② **全庫水 mesh 收錄對帳**（原始 4 廳 16 mesh vs 產品只 1 個，逐廳判「該不該收」）；
③ **同姿勢多時間點 A/B**（水膜是 `_Time` 捲動的動態層，單幀不夠）。
見 §-1、§0.0、§0.6、§0.3 E13–E17、§A 階段四之二／六／七（T31–T58）、§B25–B31、§A.1。

---

## §0.0 速度紀律（主線親手量，非猜）

使用者 2026-11-14 追問「**夠難嗎？**」。主線去量工單與實際收班：

| 班 | 工單規模 | 實際做完／收班 | 自由探索 |
|---|---|---|---|
| WO35 | 562 行／18 規則／E1–E7 | 題目約 1h 交完 | 41 coverage 點中 34 個 loop（83%） |
| WO36 | 450 行／48 題／20 規則 | **13 分鐘報 100%** | 10.72h 大部分 loop |
| WO37 | 504 行／60 題／27 規則 | 1h43m 到 80% | loop_events 34 |
| WO38 v3 | 768 行／**80 題／42 規則／E1–E20** | **2h26m 就交（時鐘未達門檻）** | 27 輪 loop 產物 |
| WO39 **v1（已作廢）** | **323 行／40 題／24 規則／E1–E12** | — | — |
| **WO39 v2（已作廢）** | 468 行／60 題／30 規則／E1–E16 | — | — |
| **WO39 v3（本張）** | **>500 行／60 題／30 規則／E1–E17＋§-1＋延伸實工** | — | — |

v1 是**唯一比前三班都輕**的一張，而且靶心窄（只有 Hanako 一層水膜）⇒ 高機率 1 小時判完
H1–H5、寫個 UNRESOLVED 就進 loop。⇒ **v2 的對策不是把題數加到 60，是把「不可壓縮的工」前移**：

1. **原始 blob 解碼**（§0.6 硬工 D）：H4「mesh 只有 uv0，shader 取 TEXCOORD5」不能靠
   「推論應該是 uv0」結案，要去讀 shader blob 的頂點輸入、逐條對回 DSFX vert。
2. **全庫收錄對帳**（§0.6 硬工 E）：原始 `water_meshes.json` 有 **4 廳 16 個 mesh**
   （hanako 1／ch0188 11／ch0209 3／ch0356 1），產品 `lobby_particles.json` 只收 **1 個**
   （hanako）。另 10 廳有 `water_particles`。要逐廳判「這 15 個是別廳瀑布（不屬 Hanako）、
   還是有同形前提漏收」——這正是 WO32c「31 GO 只畫 13」的老線索，不能跳過。
3. **多時間點 A/B**（§0.6 硬工 F）：`_Dis_Speed_X=-1.5` 代表水膜會隨 `_Time` 捲動，
   單幀 A/B 只代表一個相位。要 ≥6 個時間點、逐點三區域量化，才知道「粗條紋」是
   固定幾何還是捲動相位造成的假象。
4. **loop 不算工**（§B25）：每輪交一個新產物；`run_all 第 N 次漂移=0` 不計。
5. **E13–E17 防空轉閘**：三硬工未完成或延伸實工未交 ⇒ 即使 60 題全勾也不准收班。

> §0.0 的量測數據本身交 T01 證偽（主線量錯照實改）。

---

## §-1 最高優先：本班不簽「完全符合遊戲」，且「修完」不等於「符合」

使用者 2026-11-14 追問：「**這班派出去之後，除了差我目視這個條件以外，就能完全符合遊戲了嗎？**」
**答案是不能，本節優先於全工單一切文字**（含所有 E 閘與 §0.5 修正）。

1. **定義不允許**：依使用者親自更正的 [[ba-definition-full-game-parity]]，
   「完全符合」＝每個該呈現的特效／場景缺一不可＋機制與遊戲一樣。
   本班只處理**一層水膜的視覺尺度**，不是全庫。
2. **並存未解項（本班不管，但不能假裝不存在）**：PC-1（PPP _D DOF idle 消費、
   `Volume.weight` 未釘死）、CA 鑲邊過強、整體銳度／對比差、Kayoko／Yuuka 無遊戲真值、
   既有 2 支 stale test、T19/T20 躺椅背密相、天空光條紋、使用者第五次「還是不同」中
   尚未歸因的部分。任一條都足以讓「完全符合」不成立。
3. **E10 仍屬使用者**：即使 E1–E17 全綠，也只是「判準材料做齊」，不是符合。
4. **違反即整班作廢**：REPORT／claim_check／shift_clock 出現
   「完全符合遊戲／已達目標／看不出差距／修完即符合／只差目視」⇒ 該 flush 作廢並記
   `data/parity_claim_violations.json`。班級只能寫「資料／引擎對帳層狀態」或
   「E10 未成立，待使用者目視」。
5. **歷史鐵證**：WO35 修完 87 顆、WO37 修完 31 顆、WO38 找到 PC-1，
   使用者仍說「還是與遊戲有肉眼可見之差異」⇒ 前幾班的「修完」都沒等於符合。

---

## §0 使用者裁示（逐字，最高優先）

> 使用者看 `USER_ORACLE_PACK_ADDENDUM/main_live.png` 後：「**一樣有錯，但我很難以言語形容。
> 你看得出來嗎？**」→ 主線列出三個候選 → 使用者回：「**1**」
> （＝水膜的條紋又粗又長、成片，不是遊戲那種細短波紋）。

裁示解讀：
1. **這是使用者目視確認的缺陷（不是主線猜的）**：水膜**存在**（主線已用 runtime＋差分證實），
   但**視覺尺度不對**——我們的條紋粗、長、成片；遊戲細、短、稀疏。
2. 「難以言語形容」正是這類缺陷的特徵：不是物件不見，是**紋理的頻率／對比／覆蓋**不對。
   ⇒ 本班不准把「使用者說不出來」當成「沒有缺陷」，也不准用「看起來差不多」結案。
3. **不准從截圖反推參數**（`WATER_STR` 已退場的原因）：不准調亮度乘數、不准調 blur 半徑、
   不准「把條紋調細一點看起來更像」。修法必須來自原始資料（mesh UV／material ST／
   shader blob／blend 語意／GO transform）。
4. E10 仍屬使用者；本班交付**能讓使用者判準的材料**（1:1、同姿勢、當下實機），不是「已符合」。
5. **不簽「完全符合遊戲」**（WO38 §-1 沿用），也不簽「水膜已修好」——只有使用者能給那句。

---

## §0.1 主線淺查已證實的事實（F 表；T01 全部拿去證偽，不准照抄）

| 編號 | 事實 | 出處／可重跑 |
|---|---|---|
| F1 | 水膜只存在於 **hanako_home**（277 廳中唯一有 `waterMesh` 的廳）。資料在 `assets/data/lobby_particles.json → hanako_home.waterMesh` | `json.load` 逐廳掃 `waterMesh` |
| F2 | mesh：`FX_water_wave_1`、**95 頂點**、**UV 範圍 u 0.0062–1.0001／v 0.0001–0.9999**、`vertex_channels` 只有 position/normal/tangent/color/**uv0**（無 UV1+）、u16 index、1 submesh | 同上；Archive `BA-Agent-Output2/water/water_meshes.json` 同值 |
| F3 | GO 鏈：`/LobbyHanako/.../All_Layer/FX_Hanako/water`；`go_local scale=1.79`、`go_world3d.pos=[1.12,8.54,0]`、`rot_quat=[0,-0.7071,-0.7071,0]`；prefab 根 scale=100（WO25 已封閉：**×100 CONFIRMED、×400 EXCLUDED**） | `waterMesh.go_*`；`BA-Agent-Output25/data/t01_frame_transform.json` |
| F4 | 材質 `DSFX/FX_SHADER_AlphaBlend_Add_Distort_0`：`_Tex_Main=FX_TEX_Waterwave_01`（ST `[1,1,0,0.3]`）、`_Tex_Distort=FX_TEX_Waterwave_02`（ST **`[2,15,0,0]`**）、`_Tex_Mask=null`；`_Color=[0.198113,0.198113,0.198113,**0.0**]`、`_BaseColor=[1,1,1,1]`、`_Multiply=1`、`_Main_Distortion_Use=1`、`_Dis_Speed_X=-1.5`、`_Distortion_Power_X=-0.04`、`_RGBRGBA=0` | `waterMesh.material` 逐值 |
| F5 | 貼圖：`waterwave_01.png` 256×256 RGBA **alpha 全 255、RGB 均值 ≈23.5（極暗）**；`waterwave_02.png` 256×256 RGBA **alpha 全 255、RGB 均值 ≈182**。Player 與 Assets 兩份同值（sha 未比，T02 要比） | PIL 逐檔統計 |
| F6 | 引擎 runtime：`lobbyWater → lobbyWaterComp → lobbyWaterFollow → lobbyWaterRebase` 四層全在、`visible=true, alpha=1`、parent=`Spine`（2026-11-14 實機探針） | `tests/wo38_water_state_probe.cjs` |
| F7 | **水膜真實貢獻（同實例、ticker 凍結、只切 `lobbyWater.visible`）**：平均 \|Δ\|=1.44；>5 的像素 **5.48%**；>10 4.35%；>20 3.19%；max 50.33；最強區塊 **左下池面 x≈448-544/y≈928-1024（平均差 47）**、次強右側 x≈1120-1184/y≈288-352 | `tests/wo38_water_snap_frozen.cjs` |
| F8 | **投影尺寸**：以引擎同式（go_world3d × A=100、kz=8720）重算 95 頂點 → 螢幕 bbox **x −2594.8…1039.9、y −1943.8…1360.2（3634.8 × 3304.0 px）**，約 **1.9× 畫面寬**。UV 0–1 攤在這片上 ⇒ 一張 256² 貼圖被拉到 ~3600 px | 主線腳本（工單要求重跑並寫成 `scripts/wo39_water_geom.py`） |
| F9 | **頻率對照（初步，僅供定位，不作修法依據）**：玻璃區 256×256 主波長 game≈51.2 px、ours≈51.2／43.9 px；高頻能量 game 1.03/1.01 vs ours 1.22/1.15 ⇒ **頻率沒有差到一個倍率，差異更可能在「對比／不透明度／覆蓋面」** | 主線 FFT 初步（班級要重做並擴大樣本） |
| F10 | 歷史：WO24 落地／WO26 還原／WO30 還原／WO31 queue 三明治／WO32 §A 落地／WO32c 記錄「躺椅背密度峰值：遊戲密相、我們稀疏」；`WATER_STR` 已退場（禁止截圖反推乘數）；`screen_map` 已 deprecated | `docs/memory/ba-water-*.md`、WO25/30/31/32 交付 |

### 候選根因（H 表，本班要逐條判五態，不准先選一個就開工）

| 編號 | 假說 | 支持 | 證偽方式 |
|---|---|---|---|
| **H1** | **不透明度／混合語意錯**：兩張水貼圖 alpha 全 255，`_Color.a=0`，family `colorAlpha:true` + `blendMode:'normal'` ⇒ 我們端可能把水畫成「近實心膜」，遊戲是淡膜 | F4/F5/F7（貢獻 >20 的像素 3.19% 其實不小） | 回原始 typetree 確認 `_Color` 四分量與 shader 的 alpha 來源；用「只改 alpha 語意」的 A/B（**不是調乘數**，是修正語意）＋對拍 |
| **H2** | **主貼圖極暗（RGB≈23）**：`_Tex_Main` 幾乎黑，可見圖案主要來自 distort 路徑 ⇒ 我們看到的「條紋」其實是扭曲場，不是水波紋 | F5 | 比對 bundle 原始貼圖（是否抽錯/抽到 mask）；分離 main-only／distort-only 渲染，看各自貢獻 |
| **H3** | **幾何覆蓋過大**：水膜一片 3635×3304 px、UV 0–1，條紋被拉成長帶 | F8 | 用原始 GO 鏈與 mesh bounds 重算「遊戲端應有的螢幕範圍」；與遊戲幀中水紋實際出現的區域比對（**只作定位，不作參數**） |
| **H4** | **UV／ST 語意**：mesh 只有 uv0，shader 取樣 `TEXCOORD5`；若原始 shader 的頂點輸入不是 uv0（例如世界座標或 UV1），頻率會整體差一個倍率 | F2/F4/F9 | 讀原始 shader blob 的頂點輸入語意（不是推測）；用 UV 可視化渲染比對 |
| **H5** | **貼圖抽錯／版本不符**：`waterwave_01/02` 可能不是材質指的那兩張（同名不同資產／mip 版本） | F5（01 極暗很可疑） | 從原始 bundle 重新抽這兩張，逐 pixel 比對現有 PNG；不同就照實記 |

> **H1–H5 必須全部判五態**；「都查過沒問題」要有成本（逐條附搜尋軌跡）。
> 不准只挑最像的 H3 就動手——WO25 已經在尺度上封閉過一次（×100 CONFIRMED）。

---

## §0.2 本班的分母（三層，全部可機讀）

| 層 | 分母 | 產物 |
|---|---|---|
| A 資料層 | `waterMesh` 全欄（95 頂點、UV、indices、material 全值、go 鏈）＋兩張貼圖原始 bytes＋bundle 內 shader blob | `water_truth.json`、`water_texture_truth.json` |
| B 引擎層 | `initLobbyWater`→`mountWaterLayer`→`waterProjection`→`createDsfxMesh`→`family.blendMode`→frag 的每一行消費點 | `water_engine_trace.json` |
| C 觀測層 | 同實例、凍結姿勢、只切水膜的 A/B 幀；1:1 裁切；每區貢獻量化 | `water_ab_frames/`、`water_contrib.json` |

**硬連線**：H 表每一條候選都要能指到 A 或 B 的具體行／值；C 只用來**指認差異存在**與
**驗收修正前後**，不得作為參數來源。

---

## §0.3 終止條件（E1–E17，v3 從 16 加到 17）

| 閘 | 封閉式條件 | 產物 |
|---|---|---|
| E1 | F1–F10 逐條證偽，0 硬錯、需限定者附限定語 | `t01_falsification.json` |
| E2 | H1–H5 全部判五態（CONFIRMED/EXCLUDED/UNRESOLVED/NVO/NRD），每條附證據 | `hypothesis_verdicts.json` |
| E3 | 原始貼圖重抽並逐 pixel 比對（H5）＋ shader blob 頂點輸入語意（H4） | `texture_recheck.json`、`shader_input_semantics.md` |
| E4 | 水膜幾何重算：95 頂點 → 螢幕 bbox，附可重跑腳本與兩次跑零漂移 | `water_geom.json`、`scripts/wo39_water_geom.py` |
| E5 | A/B 幀：同實例、同姿勢、只切水膜，至少 3 個區域的貢獻量化（不是只給一張圖） | `water_contrib.json` |
| E6 | 修正（若 H 表指向可修項）：封閉式根因＋可重跑探針＋**三態 sabotage**＋真實開機 `[boot] PASS` | `fix_report.md`、`tests/wo39_*.mjs` |
| E7 | 修正前後 A/B：**同姿勢**、同區域、量化差異（不是「看起來更像」） | `before_after.json` |
| E8 | 1:1 使用者判準包（遊戲 vs 修正後 ours，原尺寸裁切 ≥4 區）＋留空 answer_sheet | `testdata/wo39_visual/USER_ORACLE_PACK/` |
| E9 | 陰性結論成本：每個「不是這個原因」附搜尋軌跡（讀了哪些 typetree/blob/像素） | `negative_trace.json` |
| E10 | **使用者目視「正確」一句話**（班級不得代填；本班跑時使用者不在主機前 ⇒ 必然未成立） | `visual_oracle.md` 留空 |
| E11 | Kayoko／Yuuka 無水膜（`waterMesh` 只 Hanako 有）與無遊戲真值，如實標註；不得為它們改碼 | `scope_notes.md` |
| E12 | 自證：claim_check 0 不符（不硬編 append）、manifest 不自證、`npm run test:unit` **逐支**跑完、兩次 run_all 剝時間戳零漂移 | `claim_check.md`、`manifest`、`test_unit_full_run.json` |
| **E13** | **硬工 D**：原始 shader blob 逐指令解碼，H4 有明確答案（或誠實 UNRESOLVED 附搜尋軌跡） | `shader_input_semantics.md`、`shader_blob_disasm.json` |
| **E14** | **硬工 E**：4 廳 16 mesh ＋10 廳 58 水粒子逐條五態對帳 | `water_mesh_census_full.json` |
| **E15** | **硬工 F**：≥6 時間點 × 3 區域 × ON/OFF 量化 | `water_timeseries_ab.json`、12 幀 |
| **E16** | **loop 不算工**：每輪交一個新產物，≥12 個合格；`run_all 第 N 次漂移=0` 不計 | `loop_artifact_ledger.json` |
| **E17** | **自由探索環節＝T31–T36 延伸實工**（v3）：Kayoko/Yuuka 取得路徑／3 新廳前向相容／PC-1 並列／2 支 stale 定性／15 候選五態／§-1 合規；**不准以「反證／run_all／刷 coverage」充當自由探索** | `new_lobby_readiness.json`、`premise_crosscheck.json`、`parity_claim_violations.json` |

> 提早收班只有 E1–E17 全成立（E10 不可能）；否則一律到 06:00／開工+10h。
> **E13–E17 任一未成立 ⇒ 即使 60 題全勾也不准收班**（§0.6）。

---

## §0.4 線索池（L1–L60，全部開枝五態，只准 append）

L1–L10 **資料**：95 頂點 UV 分佈／只 uv0 的後果／`_Tex_Distort_ST [2,15]` 的 V 拉伸／
`_Tex_Main` offset.y=0.3／`_Color.a=0` 的語意／`_BaseColor` 未被讀？／`_Multiply`／
`_RGBRGBA`／`_Main_Distortion_Use`／`waterwave_01` 極暗的原因。

L11–L20 **引擎**：`waterProjection` 的 A=100 與 kz=8720／`waterFollow/waterRebase` 兩層／
`wo31Compensate`／`mountWaterLayer` 的 queue 邊界／`createDsfxMesh` 的 uvSlot T5／
`uUVBase/uUVOffset`／`blendMode 'normal'`（premult-over）／`colorAlpha:true`／
`_Time` 捲動／`updateDsfxTime`。

L21–L30 **觀測**：A/B 同姿勢／三區域貢獻／左下池面 mean 47／右側 8.30／玻璃 1.47／
白帶 0.00／1:1 裁切／相位差異不是缺陷／HUD 未關（`hud=0` 是死參數）／
縮圖會讓淡膜消失。

L41–L50 **三硬工（v2 軸 D/E/F）**：原始 shader blob 定位／頂點 attribute 來源／
TEXCOORD5 與 uv0 的對應／ST 是否被雙重套用／`water_meshes.json` 4 廳 16 mesh／
ch0188 11 個 waterfall／ch0209 3 個／ch0356 1 個／`water_particles` 10 廳 58 條／
產品只收 1 個 waterMesh 的原因／「第二層漏收」陰性。

L51–L60 **多時間點與制度（v2 軸 F）**：`_Dis_Speed_X=-1.5` 的捲動／單幀不夠／
6 時間點 × 3 區／條紋是否隨時間移動／blob stub 的 UNRESOLVED／16+58 逐條五態／
loop 不算工／coverage 分母／E13–E17 優先／「加章數不算加重」。

L31–L40 **歷史與制度**：WO24 落地／WO25 ×100 封閉／WO26 還原／WO30 還原／
WO31 queue 三明治／WO32 §A／WO32c 密度峰值／`WATER_STR` 退場／
`screen_map` deprecated／使用者目視優先。

---

## §0.5 允許的封閉式修（唯一可動產品碼處）

1. 根因必須由 H 表判為 **CONFIRMED** 且指到 A/B 的具體值／行；**不得**用 C 層（截圖）反推。
2. 修法必須是**語意修正**（alpha 來源、UV/ST 應用、blend、幾何範圍、貼圖選取），
   **不得**是乘數微調（亮度、模糊、對比、透明度旋鈕）。
3. 不得新增任何 URL 旋鈕／per-hall 特例／硬編 pid。
4. 每修配：可重跑探針（幾何量：水膜覆蓋 bbox、三區域貢獻、頻率）＋**三態 sabotage**
   （修好綠／移除防線紅／舊資料紅）＋真實開機 `[boot] PASS` ＋逐支 `test:unit`。
5. 改 `assets/data/*.json` 必同步 Assets 三份。
6. **若 H 表全部 EXCLUDED（找不到可修根因）**：0 產品碼變更是合法交付，
   但必須交出 E2/E3/E9/E13–E17 的完整證據，並在 open_items 寫「還缺哪份資料才能判」。

---

## §0.6 三條長時段硬工（v2：把工時從 loop 搬回實工）

### 硬工 D：原始 shader blob 逐指令解碼（E13／H4 的決定性證據）
- 目標：回答「`AlphaBlend_Add_Distort_0` 的頂點輸入到底是不是 mesh 的 uv0」。
  不准用「should be uv0」推論，不准只比對我們端 `dsfx.js` 的 `VERT_HEAD` 自己證自己。
- 做法：從原始 bundle 取出該 shader 的 compiled blob／GLSL，逐行列出
  `attribute`/`varying` 映射、`TEXCOORD5` 的來源、`_Tex_Main_ST`／`_Tex_Distort_ST`
  在 vert/frag 各被套用幾次（查雙重套用），與 `renderer/dsfx-shader.js:236+` 逐行對帳。
- 產出 `shader_input_semantics.md`（每行有 blob 偏移／opcode 或 GLSL 行號）、
  `shader_blob_disasm.json`；**不准交「找不到 blob」就結案**，要附搜過哪幾個 bundle／
  path_id 與為何排除（E9）。
- 若 blob 是 stub（WO38 曾遇 URP blob 64B stub），照實記 UNRESOLVED 並寫「還缺什麼」，
  但**不得因此把 H4 判 CONFIRMED**。

### 硬工 E：全庫水 mesh 收錄對帳（E14／防「第二層漏收」老線索）
- 原始真值 `BA-Agent-Archive/BA-Agent-Output2/water/water_meshes.json`：
  **4 廳 16 mesh**＝hanako 1 (`water`/95頂點)、ch0188 11 (`waterfall_*`/`sea*`/`Plane001`)、
  ch0209 3 (`FX_Waterfall_*`)、ch0356 1 (`sea2`)；`water_particles` 另 10 廳 58 條。
- 產品 `lobby_particles.json` 的 `waterMesh` **只有 hanako 1 個**，但 ch0188/0209/0356
  的 `systems` 裡有同名 `waterfall_*` 粒子（ch0188 37 顆中 8 個 water-ish 等）。
- 逐廳逐 mesh 判五態：「別廳瀑布、不屬 Hanako 缺陷」／「同形前提漏收」／
  「已被粒子系統覆蓋」／UNRESOLVED 附已追層。附 GO path、material、verts、active。
- 產出 `water_mesh_census_full.json`（16+58 列可機讀）。**禁止**因「使用者只看 Hanako」
  就跳過——這是 WO32c「31 GO 只畫 13」的同一條線索，也是「全庫統一前提」的檢驗。

### 硬工 F：多時間點同姿勢 A/B（E15／水膜是動態層）
- `_Dis_Speed_X=-1.5` ⇒ 水膜隨 `_Time` 捲動；單幀 A/B 只代表一個相位。
- 做法：同一實例、`ticker.stop()` 凍結姿勢，手動推進 `_Time`（或 `updateDsfxTime`）
  取 **≥6 個時間點**，每點做「水膜 ON/OFF」兩幀，逐點量化三區域
  （玻璃／池面／右側）的貢獻與主波長；比對「粗長條紋」是否隨時間移動／變形。
- 產出 `water_timeseries_ab.json`（6 點 × 3 區 × 指標）＋`water_ab_frames/` 12 張。
- 禁止：用不同時間開兩次 Electron 冒充多時間點（姿勢會變，正是 WO38 的污染來源）。

### 三硬工的連線
D 給 H4 的答案 → E 排除/確認「漏收第二層」→ F 確認「條紋是固定幾何還是捲動假象」
→ 三者進 H 表裁決 → 才准 §0.5 修正。**任一未完成 ⇒ E13–E15 未成立 ⇒
不准進階段五紅隊、不准收班**（即使 60 題全勾）。

---

## §A 任務（60 題／8 階段，全部不可砍）

### 階段一：證偽主線＋建分母（T01–T06）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T01 | F1–F10 逐條證偽（含 F8 投影尺寸、F9 頻率初步） | 10 列、0 硬錯、需限定附語 |
| T02 | 貼圖真值：Player vs Assets vs 原始 bundle 三份逐 pixel 比對（H5） | 兩張 256²，三份 sha/pixel 差；不同照實記 |
| T03 | 材質全值表（F4 逐項）＋ shader blob 的頂點輸入語意（H4） | 每個 uniform 的消費行；TEXCOORD5 的來源 |
| T04 | 幾何重算：95 頂點 → 螢幕 bbox（附 `scripts/wo39_water_geom.py`） | bbox 與主線一致（±1px）；兩次零漂移 |
| T05 | 引擎消費鏈逐行（`waterProjection`→`createDsfxMesh`→frag） | 每步的行號＋值 |
| T06 | A/B 觀測基線（同實例、凍結、只切水膜） | 三區域貢獻量化＋幀 sha16 |

### 階段二：H1–H5 判五態（T07–T16）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T07 | H1 alpha/blend：`_Color.a=0` 在 frag 的作用；輸出 alpha 來源 | 逐行；A/B 語意對照 |
| T08 | H2 主貼圖極暗：main-only／distort-only 分離渲染 | 各自貢獻值 |
| T09 | H3 幾何範圍：與遊戲幀水紋出現區域比對（只定位） | 區域清單；超出部分量化 |
| T10 | H4 UV/ST：T5 來源、ST 應用、是否雙重套用 | 逐行；A/B；頻率對照 |
| T11 | H5 貼圖選取：bundle 資產名／path_id 對映 | 三份比對結果 |
| T12 | 逐條判五態 | `hypothesis_verdicts.json` 5 列 |
| T13 | 「不是這個原因」搜尋軌跡 | 每條讀了什麼、為何排除 |
| T14 | 反例搜尋：換時間點／換區域／換解析度 | 0 反例或附反例 |
| T15 | 第二份獨立重現（不重用 T01–T06 腳本） | 同結論 |
| T16 | 裁決：哪一條 CONFIRMED、修法方向 | 1 條主因＋附帶 |

### 階段三：修正（T17–T24，只有 H 表 CONFIRMED 才做）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T17 | 修法設計（語意修正，非乘數） | 對應 H 條目＋行號 |
| T18 | 落地（最小 diff） | 只動必要行；資料同步三份 |
| T19 | 迴歸探針（幾何量：bbox／三區域貢獻／頻率） | 可重跑；固定輸入 |
| T20 | 三態 sabotage（綠／移除防線紅／舊資料紅） | 親手跑，exit code 記錄 |
| T21 | 真實開機 `[boot] PASS` | `WAIT_S=35 xvfb-run …` |
| T22 | `test:unit` 逐支 PASS/FAIL/SKIP | 28 支全列；stale 如實 |
| T23 | 修正前後 A/B（同姿勢、同區域） | `before_after.json` |
| T24 | 若 H 全部 EXCLUDED：0 變更＋證據包 | 照 §0.5#6 |

### 階段四：使用者判準包（T25–T30）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T25 | 1:1 裁切 ≥4 區（玻璃／池面／右側／白帶） | 原尺寸、上下或左右標註 |
| T26 | 主圖（遊戲 vs 修正後 ours） | ≥1920 寬 |
| T27 | 水膜開/關熱圖（修正後） | 對照修正前 |
| T28 | README（使用者語言，含「相位不同不是差異」） | 明確要看什麼 |
| T29 | answer_sheet 留空 | 班級不得代填 |
| T30 | 親眼讀回 ≥4 張 | 逐張描述所見 |

### 階段四之二：延伸實工（T31–T36，v3；**取代原紅隊，杜絕空轉**）
> 題目提前做完時不准進「反證／跑 run_all／刷 coverage」，改做下面三條**有指定產物**的實工。
> 這三條同時是「自由探索環節」的全部內容；每條都要能交給下一班或用來回答使用者。

| 題 | 內容 | 硬指標 |
|---|---|---|
| T31 | **Kayoko／Yuuka 水膜真值取得路徑做實** | 三邊（bundle_index／lobby_index／本機影片）逐邊檔名＋grep 指令＋結果；區分「本機可補」／「必須真機錄」；寫明用本班哪支腳本接上。不索取、不下載 |
| T32 | **新廳前向相容**：任挑 3 個從未被工單修過、不在三廳的廳（含 ≥1 `CH*`、≥1 變體），把本班 D/E/F 方法**原封不動**跑一遍 | `new_lobby_readiness.json` 逐項 `可直接用／需資料／失效`，失效寫明缺資料還是缺方法；可直接用比例可機讀 |
| T33 | **PC-1 並列對帳**：把 WO38 的 DOF 前提與本班水膜前提並列，逐條答「打不打得中三廳」 | `premise_crosscheck.json`；不准二選一、不准把 PC-1 當已證實（idle weight 未釘死） |
| T34 | **既有 2 支 stale test 定性**（spine_spec ENOENT／extra_mesh 舊 frag 斷言） | 逐支附檔名、失敗行、與本班無關的證據；修否歸使用者，不擅自改 |
| T35 | **15 個新候選逐個五態**（水膜以外的殘差：CA／銳度／天空光條／躺椅背密相等） | 0 MISMATCH 或逐條誠實 UNRESOLVED；append 到 L 池，不准刪舊線索 |
| T36 | **§-1 合規自審** | 全工單四檔 grep「完全符合遊戲／已達目標／看不出差距／修完即符合／只差目視」0 claim 級違規；違者記 `parity_claim_violations.json` |

### 階段五：三硬工前置與橋接（T37–T40）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T37 | §0.0 速度數據證偽 | 親手重算 WO35–38 的「題目做完／loop 占比」，主線量錯照實改 |
| T38 | 三硬工的輸入清冊 | D/E/F 各自輸入檔 sha16、存在性、讀取權限 |
| T39 | 三硬工與 H 表的對應矩陣 | D→H4、E→H3/漏收、F→H1/H2 逐格 |
| T40 | 三硬工驗收判準先定義 | 何謂「完成」寫死，不准事後放寬 |

### 階段六：三硬工（T41–T52，v2；§0.6）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T41 | 定位 `AlphaBlend_Add_Distort_0` 原始 shader blob | 附 bundle 名／path_id／bytes／sha16 |
| T42 | 逐指令解碼頂點輸入 | 每個 attribute/varying 的來源與行號 |
| T43 | 對回 `dsfx-shader.js` 與 `dsfx.js VERT_HEAD` | 逐行差表；雙重 ST 套用檢查 |
| T44 | H4 裁決 | CONFIRMED／EXCLUDED／UNRESOLVED 附依據 |
| T45 | 讀 `water_meshes.json` 16 mesh 全欄 | 逐 mesh GO/material/verts/active |
| T46 | 讀 `water_particles` 10 廳 58 條 | 逐條與產品 systems JOIN |
| T47 | 16+58 逐條五態 | 「別廳瀑布／漏收／已覆蓋／UNRESOLVED」 |
| T48 | 產品只有 1 個 waterMesh 的原因 | 逐廳限定語，不准一句帶過 |
| T49 | 多時間點 A/B 產生器 | 單實例、ticker 凍結、手動 `_Time` |
| T50 | ≥6 時間點 × ON/OFF 幀 | 12 幀 sha16 |
| T51 | 6 點 × 3 區量化 | 貢獻／主波長／條紋是否移動 |
| T52 | 三硬工連線裁決 | 對 H 表的影響，附 E13–E15 狀態 |

### 階段七：紅隊（T53–T58，出題／解題分離）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T53 | 出題／解題分離：反證「D 的解碼」 | 換 bundle／換工具重讀 |
| T54 | 反證「E 的收錄對帳」 | 換 JOIN key／換大小寫 |
| T55 | 反證「F 的多時間點」 | 換相位／換區域 |
| T56 | 反證「H 表主因」 | 15 個新候選五態 |
| T57 | 反證「修正有效／沒其他水膜缺陷」 | 1:1 再驗＋換區掃描 |
| T58 | 紅隊報告 | 搜尋空間＋覆蓋率＋「沒找到」理由 |

### 階段八：自證與交付（T59–T60 ＋原 T37–T40 併入）
| 題 | 內容 | 硬指標 |
|---|---|---|
| T59 | claim_check／manifest／run_all | ≥25 條 0 不符；≥60 檔 0 bad；8/8 零漂移 |
| T60 | REPORT／open_items／visual_oracle 留空 | **60 題**五態；不簽「符合遊戲」 |

> 原 v1 的 T31–T40（紅隊／自證）已被 T53–T60 取代；T41–T52 為三硬工。
> T37–T40 的指標併入 T59/T60，不准再單獨勾選舊號。

---

## §A.1 逐題硬指標（60 題）

| 題 | 指標 | 題 | 指標 | 題 | 指標 |
|---|---|---|---|---|---|
| T01 | 10 列 0 硬錯 | T21 | [boot] PASS | T41 | blob 定位 |
| T02 | 三份 pixel 比對 | T22 | 28 支全列 | T42 | 逐指令解碼 |
| T03 | 每 uniform 消費行 | T23 | 前後量化 | T43 | 逐行差表 |
| T04 | bbox ±1px | T24 | 0 變更＋證據 | T44 | H4 裁決 |
| T05 | 逐行行號 | T25 | ≥4 區 1:1 | T45 | 16 mesh 全欄 |
| T06 | 三區域量化 | T26 | ≥1920 寬 | T46 | 58 條 JOIN |
| T07 | alpha 來源 | T27 | 熱圖對照 | T47 | 16+58 五態 |
| T08 | main/distort 分離 | T28 | 使用者語言 | T48 | 只收 1 個的原因 |
| T09 | 區域清單 | T29 | 留空 | T49 | 多時間點產生器 |
| T10 | T5 來源 | T30 | 親眼 ≥4 | T50 | 12 幀 sha16 |
| T11 | 三份比對 | T31 | Kayoko/Yuuka 取得路徑 | T51 | 6×3 量化 |
| T12 | 5 列五態 | T32 | 3 新廳前向相容 | T52 | E13–E15 狀態 |
| T13 | 逐條軌跡 | T33 | PC-1 並列對帳 | T53 | 反證 D |
| T14 | 0 反例或附 | T34 | 2 支 stale 定性 | T54 | 反證 E |
| T15 | 第二重現 | T35 | 15 候選五態 | T55 | 反證 F |
| T16 | 1 主因 | T36 | §-1 合規 grep | T56 | 反證 H |
| T17 | 語意非乘數 | T37 | 速度數據證偽 | T57 | 反證修正 |
| T18 | 最小 diff | T38 | 輸入清冊 | T58 | 紅隊報告 |
| T19 | 幾何探針 | T39 | 對應矩陣 | T59 | ≥25 條／≥60 檔／8/8 |
| T20 | 三態 exit code | T40 | 判準先定義 | T60 | 不簽符合 |

---

## §B 硬規則（31 條，違反該次 flush 作廢）

1. 不過度依賴量測：參數只從 mesh/材質/shader blob/native；截圖只作驗收夾具。
2. 不亂猜：每個數值附檔名:行／RVA；挖不到標 UNRESOLVED＋已追層級。
3. 不治標：禁止調亮度／模糊／透明度／對比乘數；禁止逐廳特例。
4. 不准從截圖反推參數（`WATER_STR` 已退場即為此）。
5. H1–H5 必須全部判五態，不准先選一個就開工。
6. 五態紀律：CONFIRMED／EXCLUDED／UNRESOLVED／NEEDS_VISUAL_ORACLE／NEEDS_REAL_DEVICE。
7. 不簽「完全符合遊戲」；亦不得宣稱「水膜已修好」，只有使用者能給。
8. E10 屬使用者，`visual_oracle.md`／`answer_sheet.md` 留空。
9. 唯讀為主；只動 §0.5 允許的修；不改 Output35–38 交付檔；不碰使用者 WIP。
10. 零 commit／push／tag／`git add -A`；只 stage 自己改的檔。
11. 不跑 `sync_memory.sh`；不碰 `docs/memory/` dirty。
12. 16 GiB 一次一 Electron；清前 `pgrep -a electron` 看 user-data-dir 只殺自己的；跑完歸零。
13. 禁止 `/tmp`；產物放持久目錄；探針 userData 用 `~/.cache/ba-probe`。
14. UnityPy `/usr/bin/python3` 不加 `-I`；逐包 `ulimit -v 5000000`＋一次一包＋gc。
15. 擷取紀律：單幀／單 Electron；**連續 `capturePage()` 會崩 GPU**（WO38 實測），
    要同姿勢 A/B 用「同一實例＋`ticker.stop()`＋`extract.canvas`（真 Rectangle frame）」或兩次獨立實例。
16. 每個修正配可重跑探針＋三態 sabotage，親手跑過才算。
17. 動過 `app.js` 宣告區必跑真實開機 `[boot] PASS`。
18. 資料同步：改 `assets/data/*.json` 必同步 Assets 三份。
19. lobby key 兩套命名（混合大小寫 vs 小寫），混用會 fallback 到 Airi0_home。
20. 陰性結論必須可證偽：附搜尋空間、覆蓋率、第二份獨立重現。
21. claim_check 不硬編 append 支數；manifest 不自證；含時間戳檔標 dynamic。
22. `npm run test:unit` 不准只報 exit code，要逐支列 PASS/FAIL/SKIP。
23. 句子回查產物：REPORT 每個數字能在 `data/*.json` 找到。
24. 沒親眼看到不准描述：對拍圖產出後親眼讀回 ≥4 張。
25. **loop 不算工**（v2／§0.0）：每輪交一個 `data/loop_artifacts/` 新產物並登記「指回 H 表／三硬工哪一層」；`run_all 第 N 次漂移=0`／`coverage 又 +2%`／「已檢查無異常」一律不計（E16 ≥12 個合格）。
26. **coverage 不准自證**（v2）：百分比＝已交付產物數／§0.6 三硬工最小分母（blob 指令數／16+58 條／6×3 量測），不是班級自填；E13–E17 未成立時不得達 100%。
27. **三硬工不可壓縮**（v2／§0.6）：D 逐指令解碼、E 16+58 全量、F ≥6 時間點，**不准用抽樣／摘要／「blob 是 stub」降級**；三條未完成 ⇒ 不准進紅隊、不准收班（即使 60 題全勾）。
28. **E13–E16 優先於題目勾選**（v2）：`shift_clock.json` 逐閘記 E1–E17；E13–E17 任一未成立時 `loop_events` 只准記「補硬工」。
29. **§0.0 速度數據也要被證偽**（v2）：T37 親手重算 WO35–38 收班時間／loop 占比；本班 `loop_artifact_ledger.json` 收班時要能回答「有沒有重演空轉」。
30. **「再加一點」不得用章數交差**（v2/v3）：加重必須體現在 §-1、§0.6、E13–E17、T31–T60、B25–B31 的**可重跑產物**上；只加題數而沒有三硬工／延伸實工產物，`claim_check` 要真紅。
31. **自由探索＝延伸實工，不准空轉**（v3）：T31–T36 是自由探索環節的**全部內容**（Kayoko/Yuuka 取得路徑／3 新廳前向相容／PC-1 並列／2 支 stale 定性／15 候選五態／§-1 合規）。「反證跑一遍」「run_all 第 N 次漂移=0」「coverage 又 +2%」「已檢查無異常」一律不計入 E16 loop 產物，也不得當作自由探索成果（E17）。

---

## §C 交付物

```
~/BA-Agent-Output39/
  REPORT.md
  claim_check.md
  INCREMENTS.md
  DELIVERY_MANIFEST.json
  MAINLINE_NOTES.md
  data/
    t01_falsification.json
    water_truth.json
    water_texture_truth.json
    water_engine_trace.json
    water_geom.json
    water_contrib.json
    shader_input_semantics.md    # E13 硬工 D
    shader_blob_disasm.json
    water_mesh_census_full.json  # E14 硬工 E：16+58 條
    water_timeseries_ab.json     # E15 硬工 F：6×3
    loop_artifact_ledger.json    # E16
    new_lobby_readiness.json     # E17 延伸實工
    premise_crosscheck.json      # E17 PC-1 並列
    parity_claim_violations.json # §-1
    loop_artifacts/
    hypothesis_verdicts.json
    negative_trace.json
    before_after.json
    fix_report.md        # 若有修
    scope_notes.md
    visual_oracle.md     # 留空
    open_items.md
    test_unit_full_run.json
    shift_clock.json      # dynamic
    coverage_over_time.json
    lead_pool.json        # L1–L60＋append
    redteam_findings.json
  scripts/
    wo39_water_geom.py
    wo39_texture_recheck.py
    wo39_ab_capture.cjs
    run_all.sh
    claim_check.py
    build_manifest.py
  tests/
    wo39_*.mjs
  testdata/wo39_visual/
    USER_ORACLE_PACK/
    water_ab_frames/
```

---

## §D 開場提示詞（給班級，直接貼）

> 你是工單 **39 v3** 的執行班。先讀 `~/BA-MemorialLobby-Player/docs/wo39_workorder.md` **全文**
> （§0 裁示、**§-1**、**§0.0 速度紀律**、§0.1 F1–F10／H1–H5、§0.3 **E1–E17**、§0.4 L1–L60、
> §0.5、**§0.6 三硬工**、**§B 31 條**），
> 再讀 `~/BA-MemorialLobby-Player/AGENTS.md`、`~/AGENTS.md`、
> `~/BA-Agent-Output38/MAINLINE_NOTES.md`（NOTE-019～021，水膜 runtime／A/B 量測／判準包更正）、
> `~/BA-Agent-Output39/MAINLINE_NOTES.md`（NOTE-022～024：v1/v2/v3 演進、vite 授權、§-1 由來）、
> `~/BA-Agent-Output38/testdata/wo38_visual/USER_ORACLE_PACK_ADDENDUM/README.md`。
>
> 使用者裁示：看 `main_live.png` 後「**一樣有錯，但我很難以言語形容。你看得出來嗎？**」→
> 主線列三個候選 → 使用者回「**1**」＝**水膜條紋又粗又長、成片，不是遊戲那種細短波紋**。
> 主線淺查的硬事實：水膜**存在**（4 層節點 visible/alpha=1；同姿勢 A/B 貢獻 5.48% 像素）；
> mesh 95 頂點、UV 0–1、只有 uv0；材質 `_Tex_Distort_ST=[2,15]`、`_Color.a=0`；
> 兩張 256² 貼圖 **alpha 全 255**、`waterwave_01` RGB 均值僅 23.5；
> 投影 bbox **3635×3304 px（≈1.9 畫面寬）**。
>
> **你的任務不是「把條紋調細」**（那是使用者明令禁止的治標），是判 H1–H5 哪一條是根因：
> H1 alpha/blend 語意、H2 主貼圖極暗、H3 幾何覆蓋、H4 UV/ST、H5 貼圖抽錯。
> 五條全部判五態，每條附原始資料證據；找到 CONFIRMED 才動 §0.5 的**語意修正**。
> 找不到是合法交付（0 產品碼變更），但要把「還缺哪份資料」寫清楚。
>
> E10 屬使用者；最終只交「能讓他判準的材料」＋留空 answer_sheet。**不簽「符合遊戲」**。
> **60 題全部不可砍、0 可砍單、跑到 06:00（或開工+10h）**。
> **§0.0 先讀**：WO38 v3 跑 2h26m 就交、WO36 13 分鐘報 100% ⇒ v2 用三硬工
> （D 原始 blob 逐指令／E 全庫 16+58 對帳／F ≥6 時間點 A/B）把工時搬回實工；
> **E13–E17 任一未成立，60 題全勾也不准收班**（§B27/28/31）。
> **自由探索不是空的**：題目做完請直接做 T31–T36 六條延伸實工，
> 不准用「反證／重跑／刷覆蓋率」偷懶；這是使用者 11-14 明確要求。
> 16 GiB 一次一 Electron；連續 `capturePage` 會崩 GPU，同姿勢 A/B 用單實例＋ticker 凍結。
> vite 5173 **已由主線依使用者 11-14 授權啟動（現況 200）**，直接用它擷取；
> 仍不准關、不准起第二個；若開工時它沒在跑，不要自行啟動，先記進 `open_items.md`。
> UnityPy 不加 `-I`，逐包 `ulimit -v 5000000`。
> 零 commit／push／tag／`git add -A`，不碰 `docs/memory/` dirty，不跑 `sync_memory.sh`。
