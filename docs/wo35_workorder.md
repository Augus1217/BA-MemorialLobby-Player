# 工單 35 v3：全特效完整性與正確性總清點（Max 加重版／探到清晨 6:00）

**狀態**：待派（主線淺查完成 2026-11-10，尚未動產品碼）
**輸出目錄**：`~/BA-Agent-Output35/`
**模型／時間**：由使用者決定。使用者明示「這班可以跑很久、模型速度往往超乎預期，
派越多越好」，**不設可砍單、不設時間上限**。
**終止條件（v3 新裁示，2026-11-10）**：
> 「紅隊自由探索請他全部做完後，探到清晨 6:00，除非整個遊戲資料都肯完
> （幾乎不可能 XD）才能提早結束。深度、廣度 Max，不准有任何遺漏，全部蛛絲馬跡都要探清楚！」

⇒ **一律做到當地時間清晨 06:00 才准收班**。唯一可提早結束的條件是
「整個遊戲資料都肯完」，其封閉式定義見 §0.3——**門檻刻意定到幾乎不可能**，
班級不得以「我查完了／沒東西了／時間很晚了」自行收班。
**性質**：**唯讀審計班**（除 T06 的零污染匯出外，不改產品碼、不改資料檔）。

---

## §0 使用者裁示（逐字，最高優先）

> 「派超難，操死他！因為這班可以跑很久，而且模型完成工單的速度往往超乎你的預期，
> 所以一樣派越多越好。請他兼具深度與廣度，最後若還有時間，也可以安排紅隊自由探索。
> 不只粒子雜亂，其他亮度、透明度等等特效也都請他一個一個清點。」

**v3 追加裁示（2026-11-10，終止條件）**：
> 「紅隊自由探索請他全部做完後，探到清晨 6:00，除非整個遊戲資料都肯完
> （幾乎不可能 XD）才能提早結束。深度、廣度 Max，不准有任何遺漏，
> 全部蛛絲馬跡都要探清楚！」

前一輪裁示：
> 「目視還是有錯。但是粒子效果位置分佈凌亂，種類又多又雜，沒辦法點給你。
> 靠量測也不可能量出來。」
> 「我說的太多太雜，是指粒子的項目太多，不是數量。」（11-09）

### 判準解讀
- 「位置分佈凌亂／種類多又雜」＝**哪些系統在哪裡、多大、多快、誰蓋誰、同時有幾組在場**。
  不是密度、不是亮度值、不是 RNG 序列。
- 使用者**無法指認單一錯誤點** ⇒ 不得要求目視指認；不得用量測／截圖反推參數。
- 「一個一個清點」＝**逐項四欄帳本**（呈現項 × 出處 × 落地狀態 × 未落地具體原因），
  不是抽樣、不是「大致相同」、不是籠統說「已檢查」。
- **兼具深度與廣度 Max**：廣度＝全 277 廳 × 全特效域 × 全 bundle 索引；
  深度＝每域追到 native／shader blob／typetree／GO 樹的原始值，不准停在「產品有接」。
- **不准有任何遺漏、全部蛛絲馬跡都要探清楚** ⇒ 每條線索都要開枝追到五態，
  不准「疑似」、不准「低風險略過」、不准「時間關係先跳過」。
- **紅隊自由探索**：所有必做題交完後才做，且必須附搜尋空間與覆蓋率。
- **探到清晨 06:00**：見 §0.3 的機械化排程；不得以任何主觀理由提早收班。

## §0.3 終止條件的封閉式定義（v3 新增，防止自行宣布「查完了」）

### 收班時鐘
- **一律做到當地時間 06:00**。`data/shift_clock.json` 記錄：開工時間、每題 flush 時間、
  最後一次 `run_all` 時間、收班時間；收班時間 < 06:00 者一律視為未完成（除下節條件）。
- 若開工已過 06:00（例如使用者深夜才派），以「開工後滿 8 小時」為下限，
  並在 REPORT 首行註明實際時段。

### 唯一可提早結束的條件：「整個遊戲資料都肯完」
必須**同時**滿足以下 7 條，且每條都要有機械可驗的產物；任一不成立即不准收班：

| # | 條件 | 機械產物 |
|---|---|---|
| E1 | 26,565 個 bundle **逐包**有「已檢視／不需開」的判定，無一遺漏 | `data/bundle_census_26565.json`，每包一列 + sha256 + 判定理由 |
| E2 | 全庫呈現項帳本無任一 UNRESOLVED／NEEDS_* 格子 | `full_fx_ledger.json` 五態全為 CONFIRMED 或 EXCLUDED（附理由） |
| E3 | top-down 與 bottom-up 雙向對帳差異為 0（T32 獨立腳本） | `topdown_bottomup.json` `diff=[]` |
| E4 | 所有既有閘門盲點皆已補上可重跑探針且 sabotage 真紅 | `gate_blindspots.json` 每支 `sabotage_red=true` |
| E5 | 紅隊自由探索已把 §0.4 線索池**每一支**開枝到五態 | `redteam_findings.json` 線索池覆蓋率 100% |
| E6 | claim_check 逐句回查 0 不符，兩次 `run_all` 零漂移 | `claim_check.md` + `DELIVERY_MANIFEST.json` |
| E7 | 使用者目視已給「正確」一句話 | `data/visual_oracle.md`（**由使用者給，班級不得代填**） |

> E7 在班級跑的期間使用者正在睡覺 ⇒ **實務上必然不成立**。
> 使用者自己也寫「幾乎不可能 XD」⇒ 這張單的設計意圖就是**跑滿到 06:00**。
> 班級若在 06:00 前寫「資料已肯完」，視為 self-confabulation，該次 flush 作廢、繼續跑。

### 06:00 前「題目全做完」時該做什麼（不准空轉、不准收班）
依序循環以下動作，每次循環 flush 一筆 `INCREMENTS.md`，直到 06:00：
1. 從 §0.4 線索池取下一支未追到五態的線索，開枝深挖
2. 對已 CONFIRMED 的格子做**第二次獨立重現**（換資料源／換腳本／換人視角）
3. 對帳本每列補「反例搜尋空間」與「若錯會在哪裡先紅」
4. 加深 native／typetree 抽樣：T31 的 30 格 → 100 格 → 300 格（有界，遵守 §B13）
5. 紅隊出題／解題分離：一批出反例靶、另一批證偽，互不打招呼
6. 重跑全部探針 + `run_all`，比對前次漂移
7. 更新 `data/coverage_over_time.json`（覆蓋率隨時間曲線），證明沒有停在原地

## §0.4 線索池（「全部蛛絲馬跡都要探清楚」的具體清單）

班級須先把這池建成 `data/lead_pool.json`，每支附來源、開枝狀態、五態、已追到哪一層；
**06:00 前每支都要有結論**，不准留「待查」。

| 群 | 線索 | 來源 |
|---|---|---|
| L1 | 26,565 bundle 中未被任何既有工單引用的包 | `~/JP_Bundles_Unzipped/`（唯讀）＋`bundle_index.json` |
| L2 | `effectsfreezed` 114 個 prefab bundle（WO23 從沒掃過） | WO23 §8.5 |
| L3 | 18 個 lobby prefab bundle 未比對 | WO23 派工前調查 |
| L4 | prefab 6,236 顆 PS vs 產品 5,335 顆差 901 的最終歸屬 | WO23；`ps_universe_copy.json` 6,803 筆 |
| L5 | APK `level0/level1` 場景層（Camera fov10／2 Directional Light） | WO18 |
| L6 | `clips_unmatched=99`、`MISSING=358`、`no-product=85`、`always-drawn=56` | `control_windows_classification.json` |
| L7 | `activation_windows` 無窗 1,856 顆／205 廳的「常駐」政策是否逐一成立 | §0.2 F5/F6 |
| L8 | 175 廳同名副本、`go_path` 兩棵子樹的 active 切換鏈 | §0.2 F11/F15 |
| L9 | `intro_fx_*` 家族全庫清單與各自的 `activeSelf` 初值 | `ps_universe_copy.json` |
| L10 | `shape.scale` intro/idle 2–3 倍差的成因（是否為不同 GO 尺度） | §0.2 F17 |
| L11 | `world3d.z=11.429` 類型的來源與 z 軸語意 | §0.2 F14／T12 |
| L12 | `vAxes`／`axLen` z 軸離群安全閥命中系統 | T13 |
| L13 | 5 欄位全庫真未接 + `cullingMode≠0` 54 系統 | WO34 T0-P2 殘餘 |
| L14 | `docs/wo32c_ledger.json` 5 條非 OK（3 GO／MixerSnapshot／Light／Bone mode1） | §0.2 F23 |
| L15 | WO33 6 項待使用者決策、G11 左下波光 | `~/BA-Agent-Output33/` |
| L16 | WO12「全庫零 Bloom 零 Tonemapping」是否仍成立 | T17 |
| L17 | WO13 6 項不一致（不在三廳）是否已隨後續工單漂移 | T16/T21 |
| L18 | WO18 5 張 noise 出貨鏈在目前 working tree 是否仍完整 | T20 |
| L19 | WO31 水層三明治 2980/2900/2990 與粒子層是否互蓋 | T18 |
| L20 | WO32 §B 撤回的每幀相機跟隨，其前提是否仍成立 | T23 |
| L21 | `BA-Agent-Output*/` 與 `BA-Agent-Archive/` 中**從未被任何工單引用**的產出檔 | 全目錄列舉 |
| L22 | `lobby_index.json` 277 廳以外的變體（`*_teen／*_gl／*_multi`） | 變體後綴剝離鏈 |
| L23 | `assets/data/*.json` 中沒有對應消費端的孤兒檔 | T32 bottom-up |
| L24 | `renderer/app.js` 中沒有對應呈現項的孤立渲染分支 | T32 bottom-up |
| L25 | 所有既有探針「驗什麼／沒驗什麼」的維度空缺 | T33 |
| L26 | 使用者三廳（Hanako／Kayoko／Yuuka）逐幀同變體對照是否曾做過 | AGENTS.md 硬規則 |
| L27 | `custom_data_curves.json`／`golden_uv_size.json`／`orbital_offsets.json` 等小檔的落地 | T24 |
| L28 | 非視覺域（音訊／互動／字幕／語音）是否間接影響畫面 | T27 |
| L29 | shader blob 中未被 `patchedFragment` 消費的 `programs[]` 變體 | T29 |
| L30 | `script.json`／`dump.cs` 中與渲染相關但從未被引用的 managed 方法 | T30 |

**線索池可自行擴充**（紅隊找到新支就 append），但**不准刪除任何一支**。

## §0.1 三條紅線（違者該題不算交）

1. **不過度依賴量測**：不准用像素統計、亮度、面積、逐幀對照找答案。資料堆
   （prefab typetree／Timeline／shader blob／native 公式／dump 欄位）才是參數來源；
   影片只是驗收夾具。
2. **不亂猜**：每個數值／結論要能回答「量還是猜」，附出處（檔案:行／bundle path_id／RVA／
   shader variant）。挖不到的標 UNRESOLVED 並附「已追到哪一層」。
3. **不治標**：不准削項目、降發射率、調亮度、加乘數讓畫面「看起來順眼」。
   本單不改產品碼；發現缺陷只寫「該怎麼改」的證據與設計，落地留給下一班。

## §0.2 主線淺查已裁決的事實（親手算過，班級直接用，不必重算）

### A. 粒子／RNG（已閉合，不要再碰）
| 編號 | 事實 | 出處 |
|---|---|---|
| F1 | `sysRng` = Unity xorshift128，Hanako 6,760/6,760、Yuuka 2,080/2,080、Kayoko auto 4×520/520 逐值全綠 | `~/BA-Agent-Output34/SYSRNG_UNITY_DONE.md`、`AUTO_SEED_CLOSURE.md` |
| F2 | `autoRandomSeed` 444 顆已完成「機制 CONFIRMED／跨執行 seed 值 EXCLUDED（非缺陷）」 | `AUTO_SEED_CLOSURE.md` |
| F3 | **RNG 不是「凌亂」的答案**。RNG 只決定同一發射形狀內落在哪個隨機點，不決定在場集合／位置／尺寸 | 主線 11-10 判準更正 |
| F4 | WO34 的 A1「5,335 項零 mismatch」只證明**項目存在**，不能當完整性 | 同上 |

### B. 在場集合／GO 樹（關鍵材料已找到，直接開場用）
| 編號 | 事實 | 出處 |
|---|---|---|
| F5 | 全庫 5,335 系統；有 `actWin` 3,479；**無窗（政策判定＝常駐）1,856**，分布 205 廳 | `assets/data/activation_windows.json` |
| F6 | `activation_windows.json` `_meta` 明寫「**無條目＝常駐**」⇒ 無窗是政策，不是挖出的真值 | 同檔 |
| F7 | control clip 500／pairs 544；`MISSING` 358、`always-drawn` 56、`no-product` 85、`clips_unmatched` 99 | `control_windows_classification.json` |
| F8 | **Hanako／Kayoko／Yuuka 一個 ControlTrack clip 都沒有**（親手算 pairs by lobby） | 同上 |
| F9 | **`lobby_particles.json` 的 88 個欄位沒有 GO 樹**（只有 `path_id`/`goActive`/`rendererPathId`） | 親手列 |
| F10 | **GO 樹材料在 `~/BA-Agent-Archive/BA-Agent-Output17/data/ps_universe_copy.json` 的 `go_path`**，全庫 6,803 筆 | 親手讀 |
| F11 | Hanako 兩組同名 Star 是**兩棵獨立 GO 子樹**：`All_Layer/intro_fx_3/{Star_01,02,03}`（父 GO `active=False`）vs `All_Layer/FX/{Star_01,02,03,04,…}`（常駐）| 親手用 `go_path` 算 |
| F12 | ⇒ **v1 的「結構性重複序列化」分支已證偽，刪除**。T02 改為「兩棵子樹在不同時段的 active 狀態」 | 同上 |
| F13 | Hanako t∈[0,4)：3 intro Star（有窗 `[0,4]`）＋ 10 個無窗常開同時在場 | `activation_windows.json` + `lobby_particles.json` |
| F14 | 兩組同名 Star 的 `world3d` 完全不同：intro 版 z=11.429、y≈19~479；idle 版 z=0、y≈267~1402 | `lobby_particles.json` |
| F15 | 全庫 175 廳有同名副本；605 個「無窗且屬同名副本」的系統 | 親手算 |
| F16 | Kayoko 15 系統＝7 intro（`[0,4]`）＋8 idle（`[4,∞]`）互斥；Yuuka 4 個全常開 | 親手算 |

### C. 尺寸／節奏／層次三軸（v1 漏掉，這輪補上）
| 編號 | 事實 | 出處 |
|---|---|---|
| F17 | Hanako `shape.scale`：intro Star `[3~4, 2~4]`、idle Star `[8~9, 5~8]` ⇒ **idle 發射範圍大 2–3 倍** | `lobby_particles.json` |
| F18 | Hanako `simulationSpeed`：0.8（7）／1.0（4）／0.3（2）三種混在同時 | 同上 |
| F19 | Hanako `renderOrder`：0（7）／1（6）混在同時 | 同上 |
| F20 | Hanako 13 系統全為 `matShader=DSFX/FX_SHADER_Additive_0`、`renderMode=0`；貼圖 5 種 | 同上 |
| F21 | 產品 `particleGate` 放行規則、`tick` 的 `inWin`、`sysAxes` 軸尺度鏈、`goProj` 投影鏈行號 | `renderer/app.js:12395`／`12860`／`13177`／`13233`／`12625` |

### D. 全特效域的真值檔分母（親手算，供「一個一個清點」用）
| 域 | 資料檔 | 規模 |
|---|---|---|
| 後處理元件 | `lobby_post_components.json` | 270 廳 |
| 後處理設定 | `lobby_post_config.json` | 280 廳 |
| 後處理 slot | `lobby_post_slots.json` | halls |
| PPP/Volume | `ppp_extracted.json` | 266 廳 |
| 亮度／色階 | `display_lut.json`、`lobby_light_tier.json` | LUT 4 通道、280 廳 |
| 白閃／曝光 | `flash_curves.json`、`clip_intro_mix.json` | 286 廳、105 clip |
| 材質家族 | `lobby_mat_family.json`、`spine_page_family.json` | 252 廳、全庫 |
| Render queue | `lobby_page_queues.json` | 277 廳 688 值（WO31） |
| 額外 mesh | `lobby_extra_mesh.json`、`lobby_extra_mesh_geom.json` | 31 GO／16 廳（WO32） |
| Spine noise | `spine_noise.json` | 4 廳 5 材質（WO18） |
| Spine mix／頁家族 | `spine_mix.json`、`spine_page_family.json` | 12 廳、全庫 |
| 粒子模組 | `particle_module_audit.json` | 全庫 |
| 相機／變換／aspect | `lobby_camera_config.json`、`lobby_transforms.json`、`lobby_aspect_scale.json` | 275 廳 |
| 開關窗 | `control_windows.json`、`lobby_toggles.json`、`control_playonawake_false.json` | 53 廳、2 廳 |

### E. 既有帳本（不准重做，要接著往下）
| 編號 | 事實 | 出處 |
|---|---|---|
| F22 | `docs/wo32c_ledger.json` 已有 **41 列**四欄帳本：36 CONFIRMED／2 UNRESOLVED／2 NEEDS_REAL_DEVICE／1 EXCLUDED | 親手讀 |
| F23 | 非 OK 5 條：額外全螢幕 mesh 3 GO（UNRESOLVED）、MixerSnapshot clip（UNRESOLVED）、Light（NEEDS_REAL_DEVICE）、SkeletonUtilityBone mode1（NEEDS_REAL_DEVICE）、AnimatorTrack（EXCLUDED） | 同上 |
| F24 | WO33 已收班（`~/BA-Agent-Output33/`），REPORT 有完整五態 | 目錄 |

### ⚠️ 主線已自我證偽的兩條（寫成 T01 證偽靶）
1. v1 推測「Hanako 那 10 個無窗系統是**漏了 activation 窗**」⇒ **F8 推翻**：三廳連一個
   ControlTrack clip 都沒有，沒有「漏窗」來源。
2. v1 推測「同名雙份可能是**同一 GO 的兩份序列化**」⇒ **F11 推翻**：是兩棵獨立 GO 子樹。

**不准沿這兩條推測往下做**，除非 T01 用別的資料源重新證明成立。

---

## §A 題目（共 39 題／6 階段／**全部不可砍**）

### 階段一：靶心校正（先打掉錯前提，避免整班浪費）

**T01｜兩條被證偽推測的封閉式重驗**
窮舉所有啟用窗來源（`activation_windows.json`／`activation_windows_sources.json`／
`control_windows.json`／`control_windows_classification.json`／`lobby_toggles.json`／
`lobby_timelines.json`／prefab `m_IsActive` 鏈／Timeline **ActivationTrack**（非 ControlTrack）／
`clip_intro_mix.json`），對 Hanako／Kayoko／Yuuka 判定「無窗系統是否真的常駐」。
每系統一列 `pid | name | 應在場時段 | 來源檔:鍵 | 五態 | 已追到哪一層`。
若結論「真的常駐」⇒ 明確寫「主線推測 ①② EXCLUDED」。
**反例義務**：另抽 3 個「有 ControlTrack clip」的廳交叉驗證規則一致。

**T02｜GO 樹 × 同名雙份語意裁決**
用 F10 的 `go_path` 對全庫 175 廳同名副本做分類：
- 兩棵獨立子樹（如 Hanako `intro_fx_3` vs `FX`）／同一子樹內重名／其他
- 每類給出：受影響廳數、系統數、父 GO `activeSelf` 初值、Timeline 播種後狀態
- **不准用畫面猜**；判定「idle 版在 t∈[0,4) 到底畫不畫」只能從 `activeSelf` + 播種鏈推導
- 產出 `data/same_name_pairs.json`（逐 pid 分類 + evidence）

**T03｜早點改判（節省整班的關鍵題）**
用 T01/T02 回答：「在場集合到底對不對？」
- 若**錯** ⇒ 繼續階段二 A 分支
- 若**對** ⇒ 明確寫「已排除在場集合」，**直接跳到階段二 B（尺度／框架軸）**，
  並把 A 分支降為「只做全庫普查、不做深挖」
- 這題必須在階段一結束就 flush 進 INCREMENTS，讓主線看得見裁決

### 階段二 A：在場集合（僅 T03 判「錯」才深挖；判「對」只做普查）

**T04｜逐時刻在場表（全 277 廳）**
`data/presence_by_time_277.json`：每系統 `pid/name/goActive/ancInactive/intro/actWin/toggleWin/
toggleSource/psrEnabled/go_path/world3d/world/verdict/evidence`；
時間點至少 0、intro 中點、intro 末−ε、intro 末、intro 末+ε、idle 穩態。
每個 (廳,t,pid) 只能一個明確五態；「不知道」要寫出缺哪個資料。

**T05｜activation 窗來源逐條回查**
全庫 3,479 個有窗系統：每窗標 `kind=pre-existing/control`、clip_pid、bundle、
`postPlayback`、與 `go_path` 的對應。找出 `clips_unmatched=99` 的具體清單與原因。

**T06｜零污染唯讀匯出（唯一允許動產品碼）**
在 `renderer/app.js` 加 `window.__baPresenceAt(t)`，回傳該時刻 `inWin===true` 且
`parts.length>0` 的 pid 集合 + `world3d` + `shape.scale` + `renderOrder`。
只加匯出、不改邏輯；改完跑真實開機（§B12）。

**T07｜逐項對照探針 + sabotage**
`tests/wo35_presence_probe.py`：T04 應在場集合 vs T06 實際集合，逐 (廳,t,pid) 比對。
**sabotage 義務**：故意改掉一個 intro 系統的窗，探針必須真紅；不紅＝假閘門。
（WO34 抓過「只改檔名」的假 sabotage，不得重演。）

**T08｜全庫在場集合 diff 與歸因**
`data/presence_diff.json`：matched / missing / extra，按廳、按域聚合；
每筆 extra/missing 附具體資料原因，不准寫「疑似」。

### 階段二 B：視覺密度與座標框架（v1 漏掉，這輪主補）

**T09｜`shape.scale` 全庫普查與子樹對照**
- 全庫 `shape.scale` 分布；intro vs idle 同名字系統的量級比
- 與 `go_path` 子樹對照：是否所有 `intro_fx_*` 子樹都明顯小於 `FX` 子樹
- **不改公式**，只標「哪些系統的尺寸前提未被證實」

**T10｜`simulationSpeed` 全庫普查**
5,335 系統的值域分布、同廳內混用程度、與 `go_path` 子樹的相關性。
回查 `~/BA-Agent-Output/native/FORMULAS.md` 確認 `simulationSpeed` 的 Unity 語意
（是否影響 emission 與 age 兩條時鐘）。

**T11｜`renderOrder` / `renderMode` / `sortingFudge` 層次全庫普查**
- `renderOrder` 值域與同廳混用；`lobby_page_queues.json` 的 688 值對照
- `renderMode`（0=billboard／4=mesh）分布與 `meshGeometryFor` 落地
- `sortingFudge`（`particle-sort.js`）的 `|fudge|≥1000` 強制前後規則全庫命中數
- 回查 WO31 的 render queue 三明治（2980/2900/2990）是否與粒子層衝突

**T12｜`world3d` vs `world` 框架一致性全庫普查**
- 多少系統有 `world3d`、多少只有 `world`、兩者差異分布；z=11.429 類型的來源
- 確認 z 是深度還是高度（`app.js:12630` vs `docs/particles-audit-2026-10-26.md §3.1`）
- `kz = 8720/(8720−z)` 的適用範圍與例外

**T13｜`goProj`／`vAxes`／`axLen` 軸尺度鏈回查**
`sysAxes`（`app.js:13177`）的 `vAxes` 是 dump 端「node 本地 1 單位 = 幾 px」。
回查 native 公式與 Assets 抽取器，確認 `vAxes` 與 `world3d` 是否同一框架。
`axLen` 的 z 軸離群安全閥（`an[2] > 4×max(...)`）全庫命中數與影響廳。
只做對照表，不改碼。

**T14｜`world3d` 與 prefab GO 樹的座標鏈對帳**
用 `go_path` 的階層（SkeletonUtility root → All_Layer → FX／intro_fx_* → 系統）
對照 dump 端 `world3d` 的累積方式，找出「同一子樹內座標卻差 2–3 倍」的系統清單。
這是「位置分佈凌亂」最可能的資料面來源之一。

### 階段三：全特效域逐項清點（使用者明示「一個一個」，廣度主軸）

**定義**：每一域都要交一張**四欄帳本**
`呈現項 | 出處(檔:鍵/值) | 落地狀態 | 未落地具體原因`，
並與 `docs/wo32c_ledger.json` 的 41 列合併去重（F22，不准重做）。
所有域最後彙總成 `data/full_fx_ledger.json`（目標 ≥ 200 列）。

**T15｜亮度／曝光域**
`lobby_light_tier.json`(280 廳)／`display_lut.json`／`flash_curves.json`(286 廳)／
`clip_intro_mix.json`(105 clip)／`uIntroExp`／HDR 兩段式（`rgba16float` + l2s）。
逐廳對照「遊戲亮度真值 → 產品 shader 鏈」；特別回查 WO33 G20（貼圖 sRGB→線性）
與 `baPostFilter` 的 `uExp×uIntroExp` 順序。
**每廳一列**，至少 277 列的子集 + 例外清單。

**T16｜透明度／混合域**
Spine 兩 shader 家族（`Spine/Skeleton` vs `MX Standard`）的 PMA／straight 語意、
`blendModeMaterials`、`additive` 槽、`_STRAIGHT_ALPHA_INPUT`、
`pageConformanceOverride`（`app.js:489`）的逐頁判定。
逐頁對照 `lobby_mat_family.json`(252 廳)／`spine_page_family.json`；
回查 WO13 conformance table 與 WO12 的 PMA 結論。

**T17｜後處理／Volume 域**
`lobby_post_components.json`(270 廳)／`lobby_post_config.json`(280 廳)／
`lobby_post_slots.json`／`ppp_extracted.json`(266 廳)。
逐廳列出啟用的 component（Bloom／CA／Vignette／Tonemapping／DOF／…）與產品對應開關；
回查 WO12「全庫零 Bloom 零 Tonemapping」是否仍成立。
**每廳一列**。

**T18｜Render queue／層次域**
`lobby_page_queues.json`(277 廳 688 值) 逐廳與產品 `particleLayer`/`particleBehind`／
`spine` sibling 順序對照；水層三明治（WO31）與粒子層是否互蓋。
回查 WO32 §A 已落地的 `mountWaterLayer`／`computeWaterBoundary`。

**T19｜額外 mesh 域（WO32 未結 3 GO）**
`lobby_extra_mesh.json`／`lobby_extra_mesh_geom.json`（31 GO／16 廳）。
逐 GO 對照 WO32 帳本「仍不渲染的 3 GO」UNRESOLVED，追到具體原因
（`texture_name` 是材質名不是貼圖名、8 個 UNRESOLVED shader 其實是 `Spine/Skeleton`…）。
把 F23 的 2 條 UNRESOLVED 收斂到五態。

**T20｜Spine noise 域**
`spine_noise.json`(4 廳 5 材質) 逐材質對照 WO18 的 5 張 noise 貼圖出貨鏈
（Assets `CORE_DIRS`／`build.files`／`main.js`＋ba-web backfill／CI 三平台）。
確認沒有「檔案在但正式版靜默關閉」的重演。

**T21｜Spine mix／頁家族／queue 混用域**
`spine_mix.json`(12 廳)／`spine_page_family.json`／`lobby_mat_family.json` 三者交叉；
找出「同廳混用兩 shader 家族」的廳與產品是否正確分流（WO13 的 98 廳 MX Standard）。

**T22｜白閃／曝光曲線域**
`flash_curves.json` 286 廳逐廳：`tint/tintG/tintB` 曲線、`clip_intro_mix.json` 的 105 clip、
`whiteFlashAlpha`／`drawExportWhiteFlash`、CSS 疊層與 shader `uIntroExp` 的等價性。
回查 WO33 的 intro 曝光鍊。

**T23｜相機／尺度域**
`lobby_camera_config.json`（fov10/near9/far100）／`lobby_transforms.json`(275 廳)／
`lobby_aspect_scale.json`(275 廳 UIManualScaleByAspect)／`cameraTargetY` setup pose。
逐廳對照 `charScale`／`fitScene`；回查 WO32 §B 撤回的「每幀相機跟隨」理由是否仍成立。

**T24｜粒子模組域（70 欄位全表）**
`particle_module_audit.json` + WO34 `data/t0_p2_field_table.json`。
70 欄位 × 5 模組逐欄：`已接／未接／間接消費／平凡常數／UNRESOLVED`，
把 WO34 留下的「5 欄位全庫真未接（cullingMode／rendererPathId／sizeOverLifetimeZ／
sizeWorld／startSizeZ）」與「cullingMode≠0 的 54 系統缺 matParams._Cull_Mode」收斂。

**T25｜Timeline／clip 域**
`lobby_timelines.json`(282 廳)／`timeline_full.json`(276 廳 500 clip)／`clip_graph.json`／
`clip_intro_mix.json`。
逐 clip 型別（spine／control／activation／animation／audio／mixer）對照產品消費情形；
把 F23 的 MixerSnapshot UNRESOLVED 收斂。

**T26｜開關窗域**
`control_windows.json`(53 廳)／`lobby_toggles.json`／`control_playonawake_false.json`／
`activation_windows_sources.json`(39 廳) 逐 pair 對照 `particleGate` 三條放行規則；
找出 `always-drawn=56` 與 `no-product=85` 的具體原因。

**T27｜音訊／互動等非視覺域（廣度補齊）**
`audit_interactions.json`／`clickfx_choreography.json`／`fx_touch_spec.json`／
`lobby_bodytouch.json`／`lobby_ikzones.json`／`lobby_voice_schedule.json`。
逐項標「是否影響畫面」；不影響者標 EXCLUDED 並附理由（避免無限擴張）。

**T28｜四欄帳本合併與去重**
把 T15–T27 的帳本 + `docs/wo32c_ledger.json` 41 列 + WO33 REPORT 合併成
`data/full_fx_ledger.json`；每列要有唯一 id、來源、五態、具體原因。
**驗收硬指標：列數 ≥ 200、CONFIRMED 列必須附出處、非 CONFIRMED 列必須附「已追到哪一層」。**

### 階段四：深度（追到原始值，不准停在「產品有接」）

**T29｜shader blob 逐變體對照**
對 T15/T16 的每個 shader 家族，回查 `assets/spike/dsfx_shaders.json` 的
`programs[]`／`stage`／vertex GLSL，與產品 `patchedFragment`／`vertexShader` 逐行對照。
不准寫「大致相同」；逐變體列差異。

**T30｜native 公式回查**
對 T10/T12/T13/T23 的每個數值前提，回查 `~/BA-Agent-Output/native/FORMULAS.md` 與
libunity/libil2cpp 反組譯（必要時用 capstone，別用 Ghidra——16 GiB 會 timeout）。
每個常數附 RVA 或公式出處。

**T31｜typetree 原始值抽樣複核**
對 T15–T26 抽 30 個「產品聲稱已落地」的格子，回到原始 prefab bundle 讀 typetree 原始值，
與 `assets/data/*.json` 對照，驗證**抽取器沒串位**（WO32 抓過 stride 自己加總算錯的 bug）。
不准全量重掃（16 GiB）；用索引 + `--limit` + 一次一包 + gc。

**T32｜雙向對帳（top-down vs bottom-up，不准共用程式碼）**
- top-down：從 `full_fx_ledger.json` 的呈現項出發，檢查每項有沒有落地
- bottom-up：從 `renderer/app.js` 的所有渲染分支出發，檢查每支有沒有對應呈現項
- 兩份用**獨立腳本**寫，比對差異；無主項／無分支都要列出

**T33｜現有閘門的盲點審計**
把 `tests/` 與 `scripts/harness_*` 現有探針逐支列出「它驗什麼維度／沒驗什麼維度」，
找出「全綠但使用者仍看到錯」的維度空缺（本單的起點就是這個）。
每支探針附 sabotage 是否真紅的複查結果。

### 階段五：紅隊自由探索（**前面 33 題全部交完才准做；做到 06:00 不准停**）

> v3 裁示：紅隊**探到清晨 06:00**，除非 §0.3 的 E1–E7 七條同時成立才准提早收班。
> 前面 33 題即使提前全交完，也**不准收班**，要接著跑 §0.3 的 7 步循環直到 06:00。
> 本階段不設時間上限、不設工時百分比上限（v2 的「2 小時／15%」已廢除）。

**T34｜紅隊：證偽自己的結論**
對 T01–T33 的**每一條** CONFIRMED，設計一個能把它打紅的反例實驗；
全部都要真的跑出反例或明確寫「反例不成立的原因」。
（出題／解題分離準則：不准自己出題自己簽；一批出靶、另一批證偽，互不打招呼。）

**T35｜紅隊：線索池全開枝（搜尋空間 Max）**
- 先把 §0.4 的 L1–L30 建成 `data/lead_pool.json`，**每支都要開枝到五態**，
  不准留「待查」、不准「疑似」、不准「低風險略過」。
- 再不限題目擴充搜尋空間：26,565 bundle 索引／`~/JP_Bundles_Unzipped/`（唯讀）／
  `~/BA-Agent-Output*/`、`~/BA-Agent-Archive/` 未被引用的產出／
  `lobby_index.json` 277 廳以外的變體／`effectsfreezed` 114 prefab／
  APK `level0/level1` 場景層／`script.json`＋`dump.cs` 未引用的 managed 方法／
  shader blob 未消費的 `programs[]` 變體。
- 新找到的支**只能 append 進線索池，不准刪除任何一支**。
- **「什麼都沒找到」也必須附搜尋空間、覆蓋率、已開枝到哪一層**，不准空白交差。
- 每輪循環更新 `data/coverage_over_time.json`（覆蓋率隨時間曲線），證明沒有停在原地。

**T36｜紅隊：完整性的反證義務**
嘗試證明「`full_fx_ledger.json` 仍漏了東西」：
用 T32 的 bottom-up 結果、T35 的新發現、§0.4 全線索池、與 41 列舊帳本交叉。
若找到新缺口 ⇒ 回寫帳本並重跑 T28；若找不到 ⇒ 附「搜尋空間 × 覆蓋率 × 為何視為完備」。
**此題在 06:00 前要反覆重跑**（每次循環後重做一次），不是交一次就算完成。

**T36b｜06:00 前的循環動線（不准空轉、不准收班）**
題目全做完後，依 §0.3「06:00 前該做什麼」的 7 步反覆循環，
每輪 flush 一筆 `INCREMENTS.md`（含時間、本輪新開枝線索、覆蓋率變化、產物 sha16），
直到 `shift_clock.json` 的收班時間 ≥ 06:00。
**若班級在 06:00 前寫「資料已肯完」，視為 self-confabulation，該次 flush 作廢並繼續跑。**

### 階段六：自證與收斂

**T37｜claim_check 逐句回查**
`claim_check.md`：REPORT 每個結論句子 → 產物（檔名＋鍵＋值＋sha256）逐列對帳。
班級兩次被抓「敘述層對不上產物」（WO17 7 個假數字、WO31 記憶未寫），不得重演。
兩次 `run_all` 零漂移 + manifest。

**T38｜最終目視題（留給使用者，班級不准自簽）**
寫成一句话給使用者：開機後看哪個廳／哪個時刻／預期看到什麼／若不對回一句。
**班級不准寫「已符合遊戲」「完全符合」**。
把所有 `NEEDS_VISUAL_ORACLE` 與 `UNRESOLVED` 彙總成 `data/open_items.md`，
每條附「已追到哪一層 + 下一班具體該做什麼」。

---

## §B 硬規則（18 條）

1. 16 GiB RAM：**Electron／UnityPy／Ghidra 一次一實例**；跑完 `pkill -x electron` 後
   `pgrep -a electron` 驗證歸零。重負載與長跑測試錯開。
   ⚠️ 主線 11-10 曾誤關使用者自己開的正式 app（`--user-data-dir=~/.config/ba-memorial-lobby-electron`）——
   **清之前先 `pgrep -a electron` 看 user-data-dir，只殺自己的探針實例**。
2. **禁止把解包／暫存放 `/tmp`**（tmpfs＝RAM）。產物放 `~/BA-Agent-Output35/`；
   例外只限 Electron userData 且跑完要清。
3. 不碰既有 WIP：`index.html`／`package.json`／`README`／`LICENSE`／`renderer/dsfx.js`／
   `docs/memory/` dirty。**只 stage 自己改的檔案**，絕不 `git add -A`、不 commit、不 push、不打 tag。
   本單唯一允許的產品碼改動是 T06 的唯讀匯出（`renderer/app.js`）。
4. 遊戲資產屬私人 repo ⇒ 新抽出的遊戲資料進 `~/BA-Agent-Output35/testdata/`。
5. 五態只准 CONFIRMED / EXCLUDED / UNRESOLVED / NEEDS_VISUAL_ORACLE / NEEDS_REAL_DEVICE。
6. **不簽「完全符合遊戲」**；影片只是驗收夾具、不准截圖反推參數。
   宣稱「遊戲本來就長這樣」之前必須已有**同變體逐幀對照**（AGENTS.md 硬規則）。
7. vite（port 5173）是使用者的，不准關、不准自建第二個（WO34 NOTE-002 N5）。
8. subagent 一次至多兩個；大搜索要有主執行緒兜底。
9. **每個修正配一個可重跑迴歸探針**，探針要有 sabotage 真紅驗證（假 sabotage 不得重演）。
10. lobby key 兩套命名：`lobby_index.json` 是 `Hanako_home`（URL 用），
    `lobby_particles.json` 是 `hanako_home`（資料查詢用）。混用會靜默 fallback 到 `Airi0_home`。
11. `autostart=1` 會設 `BA_DEBUG.auto` ⇒ 強制走 `ORDER[0]`，hash 的 lobby 被忽略
    （`app.js:146`／`10514`）。
12. 動過 `app.js` 宣告區就一定要跑真實開機
    `WAIT_S=35 xvfb-run -a npx electron tests/app_boot_probe_main.js`（靜態探針不能取代）。
13. UnityPy 跨包掃描必須有界（索引／`--limit`／一次一包＋gc／`ulimit -v`）；
    曾有 OOM 把 ZCode 殺掉的事故。
14. **不准重做 F22 的 41 列舊帳本**，要接著往下清點；合併時去重。
15. 每個數值主張要能回答「量還是猜」；開發儀器＝遊戲資料堆＋native 反彙編公式。
16. 每題完成即刻 flush `INCREMENTS.md`（含時間、產物 sha16、五態）；
    中斷時已交的題要能被主線單獨驗收。
17. **收班時鐘機械化（v3）**：`data/shift_clock.json` 記開工／每題 flush／每次循環／
    `run_all`／收班時間；**收班時間 < 06:00 且 §0.3 E1–E7 未全成立 ⇒ 交付視為未完成**。
    班級不得自行宣布「查完了」；`INCREMENTS.md` 最後一筆必須帶 ≥06:00 的時間戳。
18. **不准有任何遺漏（v3）**：§0.4 線索池 L1–L30 與紅隊 append 的新支，
    每支都要開枝到五態並附「已追到哪一層」。不准「疑似」、不准「低風險略過」、
    不准「時間關係先跳過」、不准刪除任何一支線索。

---

## §C 交付物

```
~/BA-Agent-Output35/
  REPORT.md                       # 逐題五態＋一句話證據
  claim_check.md                  # T37 逐句回查
  data/presence_by_time_277.json  # T04
  data/same_name_pairs.json       # T02
  data/presence_diff.json         # T08
  data/density_axes.json          # T09–T11
  data/frame_audit.json           # T12–T14
  data/full_fx_ledger.json        # T28（≥200 列）
  data/shader_variant_diff.json   # T29
  data/native_formula_refs.json   # T30
  data/typetree_spotcheck.json    # T31
  data/topdown_bottomup.json      # T32
  data/gate_blindspots.json       # T33
  data/redteam_findings.json      # T34–T36b
  data/lead_pool.json             # §0.4 L1–L30 全開枝
  data/shift_clock.json           # 收班時鐘（≥06:00）
  data/coverage_over_time.json    # 覆蓋率隨時間曲線
  data/bundle_census_26565.json   # E1 提早收班判定用
  data/open_items.md              # T38
  tests/wo35_presence_probe.py    # T07
  testdata/                       # 新抽出的遊戲資料
  DELIVERY_MANIFEST.json
  INCREMENTS.md
  wo35_v1_backup.md               # 主線留的 v1 備份
```

---

## §D 開場提示詞（給班級，直接貼）

> 你是工單 35 **v3** 的執行班。先讀 `~/BA-MemorialLobby-Player/docs/wo35_workorder.md` **全文**
> （特別是 §0.3 終止條件、§0.4 線索池、§B 16 條硬規則）、
> `~/BA-MemorialLobby-Player/AGENTS.md`、`~/AGENTS.md`，
> 再讀 `~/BA-Agent-Output35/MAINLINE_NOTES.md`（主線淺查筆記）。
>
> 使用者裁示：「**派超難，操死他！這班可以跑很久，模型速度往往超乎預期，派越多越好。
> 兼具深度與廣度，最後若有時間安排紅隊自由探索。不只粒子雜亂，其他亮度、透明度等等
> 特效也都請他一個一個清點。**」
> 追加裁示：「**紅隊自由探索請他全部做完後，探到清晨 6:00，除非整個遊戲資料都肯完
> （幾乎不可能 XD）才能提早結束。深度、廣度 Max，不准有任何遺漏，
> 全部蛛絲馬跡都要探清楚！**」
> ⇒ **39 題全部不可砍、不設時間上限、一律探到清晨 06:00**。
> 「整個遊戲資料都肯完」的門檻是 §0.3 的 E1–E7 七條同時成立（含 E7 使用者目視），
> **不要用主觀判斷代替它**；06:00 前寫「資料已肯完」視為 self-confabulation，flush 作廢、繼續跑。
>
> 起點：使用者目視「粒子位置分佈凌亂、種類多又雜，沒辦法點給你，靠量測也不可能量出來」。
> **這題不是調外觀、不是削項目、不是量測、不是 RNG**（RNG 已在 WO34 閉合，別碰）。
> 你的第一個動作是 T01：把主線兩條推測拿去證偽——
> ①「Hanako 漏了 activation 窗」已被 F8 推翻（三廳零 ControlTrack clip）；
> ②「同名雙份是同一 GO 的兩份序列化」已被 F11 推翻（`go_path` 顯示是
> `All_Layer/intro_fx_3/` 與 `All_Layer/FX/` 兩棵獨立子樹）。
> **GO 樹材料直接在 `~/BA-Agent-Archive/BA-Agent-Output17/data/ps_universe_copy.json`
> 的 `go_path`，全庫 6,803 筆，不必重挖。**
>
> T03 要在階段一結束就裁決「在場集合對不對」：對就跳到尺度／框架軸，別浪費半班。
>
> 階段三 T15–T28 是「一個一個清點」：每域一張四欄帳本，最後合併成 ≥200 列的
> `full_fx_ledger.json`，並與 `docs/wo32c_ledger.json` 的 41 列去重（不准重做）。
> 階段四 T29–T33 追到 shader blob／native／typetree 原始值，不准停在「產品有接」。
> 階段五 T34–T36b 紅隊自由探索，**前面 33 題全交完才准做，且一律探到清晨 06:00 不准提早收班**。
> §0.3 的 E1–E7 七條同時成立才准提早結束（E7 需使用者目視，你在跑時他正在睡覺 ⇒ 實務上不可能）。
> §0.4 有 L1–L30 線索池，每支都要開枝到五態；「什麼都沒找到」要附搜尋空間與覆蓋率。
> 題目提前做完不准空轉也不准收班，跑 §0.3 的 7 步循環直到 06:00，每輪 flush INCREMENTS。
>
> 三紅線：**不過度依賴量測、不亂猜、不治標**。
> 唯讀審計班：除 T06 的零污染匯出外不改產品碼、不改資料檔、不 commit。
> 最終目視留給使用者（T38），**不准簽「符合遊戲」**。
>
> 產出進 `~/BA-Agent-Output35/`，每完成一題即刻 flush INCREMENTS.md。
> 16 GiB 一次一 Electron；清實例前先 `pgrep -a electron` 看 user-data-dir，別殺到使用者的 app。
