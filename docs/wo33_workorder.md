# 工單 33（WO33）：全庫呈現終驗矩陣 ＋ 水層收尾裁決班（v4 追到底版）

- 日期：2026-11-08（v7：**完成制＋G 增補包 25 條全上**；v1–v6 作廢。v6 新增：§T0-P10+、§A10–A12、§N4 全量、§N11–N13、§B9、§X7、§U10–U12。v7 新增：**§G 增補包 G1–G25**（native 地基／waydroid 實機橋／三件套／解析度／intro 時長／slot 序／音訊／長跑／週期表／CI gap／kenned 全勘／桌布／docs 漂移／殘留／autonomy／混音／animation 清單／色彩空間／addressMode／emitterVelocity／死代碼／effectsfreezed 存量／dump.cs 狩獵）。班級現況：§A/§N/§B/§U 已完成、§T 常駐探索中——G 包全部吃進 §T 的產能。
- 工時證據（產物 mtime 跨度）：WO22＝589 檔/450 題/469,480 值 → **253 分鐘**；
  WO23 → 1006 分；WO20 → 911 分；WO17 → 830 分；WO19 → 1706 分；WO30/31/32 各
  ≈44–55 分。**夜班速度是紙面估計的 4–10 倍 ⇒ 本班採完成制（§W），不是按題數、不按時長。**
- 定位：收尾班的定義＝**所有遊戲資料驗證過、每一條路追究到底**。
  主軸＝「277 廳 × 六域呈現終驗矩陣」＋水層裁決題＋REA 驗證線＋**開枝規則（§X）**
  ＋**增量報告協定（§I）**。
- 產出目錄：`~/BA-Agent-Output33/`
- 規模：20 編號起跳、**題面只是起點——開枝後預期 40+ 子題、1,662 格矩陣、
  ≈7,000 列分域明細**；6 階段；18 條硬規則；不設可砍單（§T 除外）。
- 紅線：**MISSING 不得增加且必須歸零或逐格給原因；每個 UNRESOLVED 都要有
  「追到哪一層」的證據鏈，不准以時間不足擱置**；probe3/probe4/sweep 既有 PASS
  不得倒退。

---

## §0 現況（已裁決事實，下一班**不得重審**）

1. **水層偏移已修**（2026-11-08 第三版，renderer/app.js sha 4b3536ea…）：
   真因＝`waterFollowRef` 在 `doAttach`（等 `PAGE_QUEUE_LOAD` fetch）才捕捉 ⇒ 首次冷啟
   intro 已推進 ⇒ ref 抓到 mid-intro 值 ⇒ idle 永久偏移；切廳回來又正常（競態指紋）。
   修法＝`initLobbyWater` 同步捕捉（setup pose 保證）；doAttach 只沿用；plainChild 清
   ref；匯出 loop 補 `tickLobbyWater`。驗收：probe4 17/17（S7–S10）、boot PASS、
   修前/後截圖。**最終使用者目視未拿**（NEEDS_VISUAL_ORACLE）。
2. **資料端自洽**（唯讀子代理裁決）：水 mesh 絕對 spine-px bbox
   `x[−2594.84,+1039.94] / y[−1943.75,+1360.23]`（×100、y-down）；All_Layer setup
   `(0,−962, a=1, d=−1)`；idle 淨變換＝spine.worldTransform；slot[66] `01-halo`；
   queue 2980 夾 2900/2990。資料檔凍結。
3. **REA 粒子四輪**（四支探針全綠）：custom data `t = age / startLifetime` =
   CONFIRMED（native fdiv 三處互證）；Evaluate 全鏈無 fdiv；1148 keyframe 全 0..1。
4. probe3 10/10；sweep 17 列；ledger 41 列。已結案領域**不得重開**：粒子 88 欄位逐值
   （WO22）、PS 對帳 MISSING=0（WO23/16）、MX gamma（夜班 13）、UI（WO29）、
   水膜機制 queue 三明治（WO31）。
5. **派工者可信度警示**：本輪派工者已被 subagent 翻案兩次。§T0 第一題＝證偽派工者
   的修復。

## §0.1 基線（開工前存檔，結束時比對；只准新增 PASS）

```bash
python3 -I scripts/wo32c_probe3.py   # 10/10
python3 -I scripts/wo32c_probe4.py   # 17/17
python3 -I scripts/wo32_sweep.py     # rows=17 issues=4
python3 -I scripts/wo32c_ledger.py   # 41 列
WAIT_S=35 xvfb-run -a npx electron tests/app_boot_probe_main.js   # [boot] PASS
```

## §T0 第一題（強制）：證偽派工者的水層修復

列舉全部 re-mount 路徑逐條驗證 ref 恆為 setup pose：冷啟首廳／換 plainChild 廳再換回
slotObject 廳／同廳重入／SW 強制 reload（app.js:8201-8205 一帶）中途／`LAYOUT` 變更／
桌布模式進出／匯出後返回／`loadLobby` `waterGen` 競態雙呼叫。任一條 ref ≠ setup ⇒
修復不完整 ⇒ 記 FAIL 在派工者頭上並修到全路徑成立。交付路徑×方法×結果表＋探針
P33-0＋sabotage S33-0。

## §A 水層收尾（裁決＋實作；每項配探針＋sabotage）

- **A1【三案全測】補償晚一幀**：官方 updateSlotObject 掛 `Ticker.shared`
  （Spine.js:207-236）；render＋`particleTickerFn`（app.js:12449）掛 app ticker、皆
  LOW、render 先加入 ⇒ M⁻¹ 永遠晚一幀。(a) `spine.ticker=app.ticker`（先查 setter 存在）
  (b) `autoUpdate=false`＋render 前手動 update→tick (c) 量化後接受。**三案都做出可跑
  prototype**；量測：`~/BA-Agent-Output32b/data/t12_alllayer_frames.json` 461 幀算相鄰
  幀差（max/p95/p50）＋halo2 idle 位移取樣＋換算螢幕 px。擇一落地：三路徑（換廳/桌布/
  匯出）不回歸＋boot＋S11。⚠️ 禁區：`sceneBiasY`/`spine.y`/`fitScene`（撤回案）。
- **A2【裁決＋全普查】extraMesh 層次**：`extraMeshLayer` 掛 `app.stage`（app.js:12025
  一帶）不在 spine 之下卻用 spine-px 絕對座標。T2＝**31 GO × 19 廳逐 GO 從資料堆判
  遊戲端父鏈**（優先現成 json；UnityPy 一次一 bundle＋gc）；T3＝依裁決修掛點＋「跟不
  跟相機線」二階裁決；T4＝3 廳實拍對帳＋probe3 延伸列＋S33-1。答錯＝16/19 廳錯。
- **A3**：`app.ticker.add(fn, PRIORITY)` 少 context 參數（app.js:12022 一帶）→ 一行修
  ＋全檔普查同型錯誤＋S33-2。
- **A4**：`PAGE_QUEUE_LOAD.then(doAttach, doAttach)` 第二 callback 死碼 → 如實化。
- **A5**：`waterProjection` 的 `frameScaleToSpinePx` 註解與代碼不符 → 真讀
  `LOBBY_TRANSFORMS[dataKey].home.scale` 或註解如實。
- **A6**：probeWater 探針 `spine.update(0)` 群（14152…14281 一帶）的 comp/follow 補齊。
- **A7【公式級】×100 vs ×400 統一式**：FORMULAS 的粒子 kLocal S\*=0.0025 與
  WATER_FRAME_SPEC 的位置 ×100 從沒被同一條式子釘死。從 prefab 父鏈
  （`LobbyHanako→…→All_Layer→(水 GO/粒子 GO)`）封閉式推導一條式子同時解釋兩者，
  且對 Hanako boke ×400／dust/Star ×100／airi 花瓣 kShape 三實測不矛盾。
  答對＝粒子「軸尺度模型未定案」變定案；答不出＝記 UNRESOLVED，**不准硬湊**。
- **A8【普查】邊界 slot alpha**：277 廳 `skeleton.color.a × slot.color.a ≠ 1` 有幾廳？
  （census json 優先）`1/sA` 反除在那些廳是否正確；錯則修＋探針。
- **A9【防連鎖】粒子層同症檢查**：A1 的 ticker 分裂同樣打到粒子 All_Layer 跟隨
  （tickLobbyParticles）⇒ 普查症狀、裁決 A1 落地方案是否統一覆蓋粒子（先證後動）。

## §N 全庫呈現終驗矩陣（本班主軸）

**定義**：對 277 廳 × 六域，每格回答「**遊戲資料說要有 → 我們代碼真的會畫 → 畫在
正確的層/位置/時序**」三段；三段全過＝`OK`，缺任何一段＝`MISSING/WRONG/UNRESOLVED`
並給原因。**MISSING 總數必須為 0（每格有落點或原因），WRONG 逐格判定。**
產出：`data/lobby_completeness_matrix.json`（277 廳 × 6 域，每格五態＋出處指針）＋
`data/n_domain_ledgers/*.json` 分域明細。

- **N1 矩陣骨架**：鍵＝小寫 lobby key（對齊 `lobby_page_queues.json` 慣例）；六域：
  `water / extra_mesh / particles / timeline / audio / spine_material`。
  每域的「資料側清單」必須來自**已存在的普查 json**（列在每節），缺的才開新掃。
- **N2 水域**：帶 MeshFilter 水面 GO 全庫唯一（hanako_home）＋水粒子 58 系統×10 廳
  （夜班 water_meshes.json `water_particles`）＋水 spine 骨骼 1,046 GO×45 廳
  （Watertap/B_Waterdrops 等）→ 逐廳：我們畫了嗎？畫在哪層？`renderMode=4` mesh
  水粒子 vs billboard 分類對不對？
- **N3 extra_mesh 域**：31 GO×19 廳逐 GO：幾何/貼圖/公式/掛點/時窗五檢（接 A2 表）。
- **N4 粒子域（v6 升全量，不准抽樣）**：不重驗 88 欄位值（WO22）。驗**呈現三段**
  **5,335 顆逐顆**：發射窗覆蓋（175/277、87 顆從未發射已修——複驗修復後逐顆落在窗內）
  ／公式家族接線（9 家族，逐顆比對 `blendModeMaterials`/`DSFX_FAMILIES`）／排序與
  renderOrder（per-material queue 對 `lobby_page_queues` 688 值）／mesh 粒子管線
  （253 顆 mesh＋296 幾何）。**純 JSON 對照腳本化（lobby_particles.json 在磁碟，
  不開 UnityPy）**，產出 `n_domain_ledgers/particles_full.json`（5,335 列）＋統計
  面板。任何一段 FAIL ⇒ 開枝。
- **N5 timeline 域**：277 廳七軌全 clip 對帳（playable 277／mixer 542／ui 552／
  activation 1／animator 0／animation 452 空）：每個 clip「遊戲有效應 → 我們有無」。
  UILobby=HUD SetActive（已裁決免修）與 MxAnimator 空軌（EXCLUDED）沿用不重審。
- **N6 audio 域**：MixerSnapshot 542 clip 的參數載入對照（−3→−10dB Music Bus 等）
  ＋ **AudioSource/SE 播放普查**（查夜班帳本，缺就補普查：哪些廳有 SE/語音資源、
  我們接了沒）。
- **N7 spine_material 域**：2 家族（`Spine/Skeleton` 418 頁 vs `MX Standard` 258 頁、
  98 廳 gamma）修復落地复核＋`lobby_page_queues` 688 值全對照 render_order。
- **N8 互動域（負向確認）**：control_windows 53 廳（已裁決 no-op）、摸頭/tap、
  下窗——維持 EXCLUDED 列表，抽查 5 廳確認沒有新的未接軌跡。
- **N9 矩陣聚合**：每域 MISSING=0 驗證腳本＋總表；任何一格無法判定＝UNRESOLVED
  ＋具體原因（不准空格）。
- **N10 REA 抽樣**：每域抽 10 格，用 REA（JS 靜態圖／資料 json 對照）溯源驗證
  「格子寫的與產物一致」（句子回查產物閘）。§B9 落地後升級為全量溯源。
- **N11 spine 週邊域（v6 新增）**：5 顆 spine noise 材質（4 廳，WO18 出貨鏈）落地
  複驗＋atlas 換版殘留（prolog Common_Btn_BG 污染案之後還有沒有同型）＋`drawOrder`
  全庫無 DrawOrderTimeline 的再確認（probe3 已證，跨 277 廳抽查 20 廳复核）。
- **N12 互動域（v6 升格）**：從 N8 的「負向確認」升格為逐廳普查——control_windows
  53 廳（no-op 維持）＋摸頭/tap 事件（`MemoryLobby` 互動軌）＋下窗：逐廳列出
  「遊戲有互動軌 → 我們有無 handler」。有軌沒 handler ⇒ 開枝。
- **N13 對話氣泡/語音域（v6 新增）**：`exportBalloon`/voice timeline 對 277 廳的
  適用範圍普查——哪些廳有語音資源/氣泡軌、我們接了沒、idle/talk clip 對應表
  對 `CLIP_CONFIGS` 逐廳核對。

## §X 開枝規則（「每一條路追究到底」的執行形式，本班的主用於此）

1. **枝觸發**：§N 任何一格的三段驗證出現非 `OK`、§A 任何裁決出現數據矛盾、
   §T0 任何路徑 ref ≠ setup ⇒ **必須開枝**（子題，編號如 `X-N2-hanako_home-01`），
   不准跳過、不准以「題面沒問」為由不追。
2. **枝的深度**：每個枝追到**五態落地**為止——
   `資料堆溯源（typetree/census json）→ native 公式（FORMULAS/icall_table/libunity
   反組譯配方見 §R16）→ 產品碼落點（file:line）→ 可重跑探針＋sabotage`。
   允許的終點只有兩種：`CONFIRMED/EXCLUDED`（有出處）或 `UNRESOLVED`（**必須附
   「已追到哪一層＋下一層需要什麼」**，例如「typetree 到了、native 公式需要
   Ghidra 開 libunity 0x……，因為 30s deadline 改走 CLI 未跑」）。
   `NEEDS_VISUAL_ORACLE` / `NEEDS_REAL_DEVICE` 只准在「已到可視/真機那層」時標。
3. **枝的寬度**：一個枝挖出新未知 ⇒ 繼續開枝，直到該路徑上所有葉子都是五態之一。
   預期枝總數 40+；**枝數是本班的產出指標**（REPORT 開頭列枝樹總表）。
4. **枝的秩序**：深度優先（一條路追到底再回頭），避免半途全面鋪開；每完成**一個**
   葉子就寫一條增量（§I）。
5. **枝的資格**：已結案領域（§0.4）內的枝只准「抽查複審」——抽 WO22/23 結論的
   5%（≈25 顆粒子系統/12 clip），檢查本輪新證據（t=age/startLifetime、ref setup
   競態）是否動搖舊結論；動搖才升格為全枝，否則記 `RECHECKED-OK`。
6.5 **反證義務（X7，v6 新增）**：每個 `CONFIRMED` 枝必須配一項反證——
   sabotage 真紅、或反例搜尋（「假如我錯了，哪份資料/哪段碼會打臉我」並真的去查）。
   沒有反證的 CONFIRMED 在 REPORT 標 `CONFIRMED(無反證)` 降半級，收班前補齊。
6. **資料全勘（使用者令，X6）**：開工時先產出 `data/kenned_sources.json`——**每一份
   遊戲資料來源**都列入並勘過一遍：Assets/Player `assets/data/*.json` 全部、
   `~/BA-Agent-Output*/`（1–32c 各班的 census/普查/帳本 json）、`docs/*.md` 夜班筆記、
   `~/JP_Bundles_Unzipped/` 只在需要時按 §R3 有界抽樣。每份記錄：
   `{path, 結論欄位數, 抽查欄位, 可疑點, 處置}`。**「勘過」的標準＝不是開著檔案
   算看過，而是抽 ≥3 個代表性值對照其他來源交叉確認**；發現任何可疑內容
   （數字對不上、兩份檔案矛盾、命名可疑、疑似殘留值）⇒ 立即開枝（X6-*），
   一律適用 X2 追到底。`kenned_sources.json` 也是 §N 各域「資料側清單」的白名單：
   清單來源沒勘過 ⇒ 該域不得宣告 COMPLETE。

## §U 既有 UNRESOLVED 追到底靶單（使用者令：追到「真正障礙」才准停）

開工時先把下列初始表掃全（ledger 41 列／sweep 17 列／記憶索引全部），補成
`data/unresolved_targets.json` 完整靶單；**每一條都當成一個枝（X-U-*）追到底**。

| # | 來源 | 項目 | 已知層 |
|---|---|---|---|
| U1 | ledger | MixerSnapshot 聽感（Music Bus −3→−10dB 瞬切） | 資料+UI 全有，缺聽感驗證儀器 |
| U2 | sweep D1 | extraMeshes 每廳資料欄 UNRESOLVED | A2/§N3 接手 |
| U3 | task7_notes | ch0294 starline z 11~46 疑似殘留值 | 需 bundle 重抽對照 |
| U4 | custom_data_notes | 8 顆 unknown 材質（ch0069 star、ch0294 star_1/2、ch0355 smoke3/4、neru Fireworks×3） | 材質未解析 |
| U5 | 記憶 ba-ca-uv-space-bug | 樹叢最暗 texel（80–95 bin）根因 | 量測層到了，根因未挖 |
| U6 | A7 | ×100 vs ×400 尺度統一式 | 兩套結論未合流 |
| U7 | ledger | NEEDS_REAL_DEVICE ×2 | 真機障礙 |
| U8 | 記憶索引掃描 | （班級補全：`ba-water-mesh-scope-mechanism` §D、`ba-dynamic-scene-phase-matching` 殘差等） | — |
| U10 | 2026-11-08 影片對拍 | **綠色大 boke 圓**：遊戲 6 段中 4 段出現、我們 12s 全無 ⇒ boke 家族逐顆檔案普查（顏色/尺寸/發射窗/哪個 GO），找到後裁決「我們有資料沒畫」還是「遊戲端另有來源」 | 最高信心真 gap |
| U11 | 同上 | **左牆/下牆波紋 streaks**：遊戲全段有、我們無 ⇒ UV scroll 材質歸屬普查（哪個材質的 `_Time` 捲動、`_Main_Speed` 族） | 中信心 |
| U12 | 同上 | **星尺寸類分布**：遊戲 medium 常態＋large peaks、我們全小 ⇒ `startSize` 分佈逐廳普查（`lobby_particles.json` startSizeMinMaxCurve）＋A7 統一式的 ×400 對照 | 中高信心 |
| | | **紅線：U10–U12 只准從資料堆/native 挖出參數，影片只是發現夾具（§R8）**；挖到落地＋實拍對照 | |

**「真正障礙」的白名單（只有這四種准停；v7.1 起 (a) 門檻提高）**：
(a) `NEEDS_REAL_DEVICE`——**必須先窮盡 (c) 的證明**（資料堆＋native 兩層查完仍無
    來源、搜尋空間完整列出），才准標 (a)；waydroid/實機是 (a) 成立後的「驗證手段」，
    不是跳過資料解的捷徑；
(b) `NEEDS_VISUAL_ORACLE`——已到「只差使用者目視/裁決」那層；
(c) 材料不存在——資料堆+native 兩層都查完仍無來源（附完整搜尋空間）；
(d) 與 §C 衝突——該題屬已裁決結案/使用者明令不做（此時改記 `EXCLUDED-別班`）。
**時間不是障礙**（§R18）；「不知道怎麼挖」不是障礙（§R16 有 native 配方，
挖不動就換工具再挖一輪）。

## §I 增量報告協定（讓主線第一時間驗證、套用）

1. `~/BA-Agent-Output33/INCREMENTS.md`：**append-only**，每完成一個葉子/小項就加一條：
   ```
   ## INC-<序號> <題號/枝號> <HH:MM>
   - 結論（五態）：…
   - 產物：<相對路徑>（sha256 前 8 碼）
   - 可重跑：<一行命令>
   - 探針：PASS/FAIL（含 sabotage 編號）
   - 需要主線動作：無 / 看 <檔> / 套用 <修正>
   ```
2. REPORT.md 同步改寫（活文件）；代碼修正**直接改 working tree**（app.js 等）＋
   探針更新——主線會隨時來抽驗，不等班級「全部完成」。
3. **視覺增量**：每修一域/一裁決，拍冷啟 idle＋intro 截圖存 `logs/vis_<id>_{idle,intro}.png`
   （`tests/wo32c_capture_race.cjs` 現成）；主線即時目視。
4. **節奏**：≥每 45 分鐘一次增量 flush（即使只是「枝還在挖」也要報進度＋目前層）；
   中斷安全：任何時刻被打斷，INCREMENTS.md 必須反映最新狀態。
5. 主線驗證閘：收到增量後主線跑「可重跑命令」比對 sha／跑對應探針；班級不用等
   主線回覆，繼續深追（§I 不阻塞 §X）。

## §W 階段完成制（使用者令：不設每項限時）

- **每個階段的唯一推進條件＝該階段完成判準全數達成**；完成就接下一階段，
  **不設項目時長**。順序：§0.1 → §T0 → §A1 → §A2 → §A3–A6 → §A7 → §A8/A9 →
  §N（主軸）→ §B → §T（常駐，見下）→ 收班自證。
- 各階段完成判準：
  - §T0：八路徑表全出＋ref 全部恆等 setup（或已修＋探針）。
  - §A1：三案 prototype 都有實測數據＋落地一案＋S11。
  - §A2：31GO×19廳父鏈表全填＋掛點修完＋S33-1。
  - §A7：統一式吃滿 8 錨點或記 UNRESOLVED（附已追到哪層）。
  - §N：矩陣 1,662 格無空格、MISSING=0、每格三段有出處。
  - §B：REA 對帳＋ledger 更新完。
  - §U：靶單每條到「真正障礙」（§U 白名單四種）。
- **總截止＝2026-11-09（次日）清晨 06:30（牆鐘）**。到點前 30 分鐘進收班自證
  （REPORT 五態收攏＋ZERO_INTERFERENCE＋基線六探針重跑）。
- **提早收班條件＝整包遊戲資料勘完**：`kenned_sources.json` 全部來源狀態
  `KENNED`、§X6 可疑點全數落枝、§N 矩陣無空格、§U 靶單每條到真正障礙——
  四個條件同時成立才准提前收班，少任何一個就繼續（回到 §T 常駐探索）。
- **不准砍枝**：時間壓力下先砍 §T 的「新主題探索」、再砍 buffer，§X/§U 枝與
  §N 格子一律不准砍。

## §A7 補充錨點（統一式必須全吃，缺一即 UNRESOLVED 不准硬湊）

Hanako boke kLocal self=1 實測 ×400；dust/Star kHierarchy fullNet=100 ×100；
airi 花瓣 kShape fullNet=217 尺寸未放大；velocity_z_census：ch0071 櫻花 z
0.0/0.2、ch0113 ring/glow −4~+3.18、ch0247 F_boke 0~5、ch0294 starline 11~46
（疑殘留）、ch0175 fire 1.0。資料：`BA-Agent-Output2/native/velocity_z_census.json`、
`task7_notes.md`、`FORMULAS.md` §數值閉環。

## §B REA 線（工具紀律 §R13）

- B1：修後 `renderer/` 跑 `analyze_javascript_application`（summary），對比基線
  **14 檔 / 938,824 B / 120,371 AST nodes / 500 findings / 0 parse failures**；
  findings 增量逐條回查。
- B2：靜態圖追接線：`lobbyWaterFollow/Rebase/Comp`、`initLobbyWater→mountWaterLayer→
  doAttach`、匯出 loop `tickLobbyWater` 邊、A3 ticker 註冊形式、A2 extraMesh 掛點。
- B3：ledger 41 列重跑＋本班全部新事實併列（ref 競態已修／匯出凍結已修／ticker 分裂
  ＝A1／extraMesh 層次＝A2／×100×400 統一式＝A7／A8/A9／§N 總帳）。

## §G 增補包（v7，使用者令「一次派完、操死他」：25 條全上，全部定位為 §N/§B/§U 的枝——**不進砍單**）

**執行方式**：§T 常駐探索的主內容改為消化本包；深度優先、每條追到五態落地、
照 §I 增量；G 條挖出的新未知照 §X 開枝。**16 GiB 排程鐵律**：G1 的 Ghidra JVM、
G24 的 UnityPy、runtime 探針的 Electron **三者同時只能有一個**，批次錯開。

### 第一批（前報 16 條）

- **G1【native 地基，最高價值】148 icall 全量反編譯分類**：以
  `~/BA-Agent-Archive/BA-Agent-Output2/native/icall_table.json` 為清單，用 REA CLI
  `rea function <libunity.so> 0x… --provider ghidra` 逐個反編譯（配方 §R16：先
  `REA_GHIDRA_DISABLED_ANALYZERS` 全庫 import 一次 ~4.5min，之後每函式秒級；**Ghidra
  開著時不跑 UnityPy/Electron**）。每函式分類 `wrapper/getter/setter/job/unknown`
  ＋關鍵偏移與公式摘要 → `data/native_census_148.json`。特別釘死：
  `0x5c29d8/0x5c2c90/0x5c3050` 三個 over-lifetime helper 的**模組歸屬**
  （[module+0x1ec] 對應 Unity 源碼哪個欄位——startLifetime scalar？）⇒ U6 收尾。
  148 個全部要偽碼，只列分類+摘要的不算完成。
- **G2【waydroid 實機橋——**v7.1 降為**最後手段**】**：本機
  `~/.local/share/waydroid/…/com.nexon.bluearchive/` 已裝 BA。**前置條件（使用者令
  「嘗試資料解」）**：起動 waydroid 之前，必須先證明該問題「資料解不存在」——
  ①遊戲畫面/行為的每個輸入都來自資料（AssetBundles typetree／`dump.cs`/
  `global-metadata`／shader blob／libunity 反組譯），逐項列出「要驗的答案應該藏在
  哪份資料」並實際去查；②相關 kenned 來源全部 KENNED＋§X6 可疑點全落枝；
  ③附完整搜尋空間（查了哪些 bundle/typetree/dump 區段/native 位址、方法、為何不夠）。
  三項齊備且仍無解 ⇒ 才准起 waydroid（`list_adb_devices` → 127.0.0.1:5555，
  `waydroid session start` 前徵得主線同意）：`inspect_adb_device`/`read_adb_logcat`/
  `capture_adb_screen` 對執行中遊戲取證——U7 在「本機 waydroid 算不算實機」上裁決；
  能連 ⇒ 錄遊戲 idle 段與我們對照（§R8：只驗收）。**白名單 (a) 的門檻自本令起
  提高：必須先窮盡 (c)「材料不存在」的證明，才准標 (a)——waydroid 是 (a) 成立後
  的驗證手段，不是跳過資料解的捷徑。**每條想停損的題目在增量附「資料解嘗試清單」，
  主線逐條抽驗。
- **G3【已實作沒驗過三件套】**：①trail 17 顆（ch0172）逐幀驗證儀器（ribbon 幾何
  2D 等價度）；②anchorRoll 94 顆非恆等的**符號裁決**（A/B 閘 `anchorRoll=off` 全跑，
  逐顆出數據）；③fudge `|fudge|≥1000` 21 顆全清單＋渲染順序驗證（ch0302 之外 20 顆）。
- **G4【解析度域】**：`UIManualScaleByAspect`（275 廳、4:3 ×1.15）——我們只驗過
  16:9/1920×1046。逐比例實拍：4:3、19.5:9、16:9、16:10（Electron 一次一實例，
  `wo32c_capture_race.cjs` 帶 W/H 環境）⇒ 水/extraMesh/粒子在各比例的位置與
  charScale 公式對照；崩壞比例開枝。**使用者日常視窗比例未知 ⇒ 這是真實使用風險。**
- **G5【intro 時長域】**：277 廳 `Start_Idle_01` duration 逐廳表（`lobby_timelines.json`
  已有）vs 我們寫死的 15.33s 餘量／`introClock`／autostart——超長 intro 廳（>15.33s）
  會不會提早放人進 idle？資料對照＋抽 3 個極值廳實測。
- **G6【slot 級渲染序】**：`lobby_page_queues` 688 值是材質頁層級——**實際 spine
  slot 順序 vs queue 值**的 slot 級對照，277 廳全量腳本化（N7 升級），邊界 slot
  66 假設逐廳驗證（`computeWaterBoundary` 只在 hanako 跑過）。
- **G7【SE/BGM 接線】**：N6 普查了「有哪些」，本條驗「接了沒」——277 廳 SE/語音
  資源清單 vs 我們播放表（`CLIP_CONFIGS`/audio 模組），有資源沒 handler ⇒ 列帳。
- **G8【mixer 聽感儀器實作】**：U1 從「儀器設計」升「實作＋跑通 Hanako 一例」：
  匯出音軌（ffmpeg）提取 RMS/頻譜在 −3→−10dB 瞬切前後的差異曲線，儀器可重跑。
- **G9【kenned 全勘升級】**：PENDING 1,751 份全勘（值級 ≥3 升 ≥5＋跨檔矛盾
  自動腳本）；目標：收班時 PENDING ≤ 20%（真跑不完的列明原因）。
- **G10【4h 長跑洩漏儀器】**：fx=1 全開 4h（或折半 2h＋換廳 50 迴圈），
  `uniformDirtyGroups` created/released 計數＋heap 曲線＋fps 曲線；水層/extraMesh/
  新 ticker 接線後的重新量測。**與 UnityPy/Ghidra 錯開**；放夜段跑。
- **G11【行為週期驗收表】**：現成遊戲 30s 錄影（`/home/augus/Videos/螢幕錄製/
  螢幕錄製_20261003_221805_30s.webm`）＋我們錄影 ⇒ 水紋流動週期/星閃爍週期
  ok/not 對照表。**紅線：只產二元判定＋頻率數據，不准反推參數（§R8）**。
- **G12【CI/出貨鏈 gap 報告】**：`lobby_extra_mesh_geom.json` 與本班之後的新資料檔
  進 `build.files`/`CORE_DIRS` 的覆蓋檢查——**只報不改**（`main.js`/`package.json`
  是使用者 WIP），gap 清單交主線裁決。
- **G13【verify:spine L3】**：`npm run verify:spine` 全綠確認＋extra mesh 幾何
  該不該納入 L3 的 gap 報告（同 G12 模式）。
- **G14【桌布模式抽驗】**：wallpaper=1 跳 intro 直接 idle，抽 5 廳實拍（水/粒子/
  extraMesh 在桌布路徑的行為）。
- **G15【docs 漂移清單】**：`~/BA-MemorialLobby-Player/docs/*.md` 與現行代碼的
  過時記載（WATER_SCREENMAP deprecated、ledger 狀態過時等），只報不改。
- **G16【殘留清點】**：`~/.cache/ba-probe` 各班 userdata、`/tmp/bq`、offscreen
  殘留的磁碟清點（主線磁碟 86% 滿）——清點表＋可安全刪除建議（**不准自己刪**）。

### 第二批（後報 9 條）

- **G17【autonomy 對齊】**：`scheduleAutonomy` 自製隨機 vs 遊戲隨機語音觸發條件
  （時長/互動/機率）——資料堆找觸發表（`dump.cs` 的 LobbyController/speech 相關
  類型）；有表 ⇒ 對照；沒表 ⇒ 白名單 (c)。
- **G18【語音混音語意】**：`mixVoicePcm` 匯出混音是否套 Music Bus −3→−10dB
  語意（與 U1 同源不同層）。
- **G19【skel animation 全清單】**：`bone_atlas.json` 有 287 skel 骨架普查，
  補 **animation 維度**：每 skel 的 animation 清單（Idle/Talk/Touch/Start_Idle/…）
  逐廳對帳「遊戲有 → 我們消費哪些 → 沒消費的列帳」——漏效果的動畫維度。
- **G20【粒子貼圖色彩空間】**：水層做了 `waterLinearTexture`（sRGB→線性，遊戲
  `m_ColorSpace=1` 硬體解碼等價）——**9 家族 4,295 顆其他粒子貼圖**的上傳路徑
  是什麼？同樣需要線性解碼嗎？逐家族普查＋結論（這可能是全系統級隱色差）。
- **G21【usesTime 家族 addressMode】**：水層修過「clamp-to-edge ⇒ 扭曲卡邊緣
  ⇒ 水面靜止」——**Distort 154 顆**和其他 `_Time` 捲動材質的 `addressMode`
  逐家族普查（重複率、症狀、修法草案）。
- **G22【emitterVelocity】**：2021.3 新功能（icall 表有 get/set）——277 廳
  prefab 使用普查（UnityPy 有界）；有使用 ⇒ 我們沒實作＝新漏項。
- **G23【REA 死代碼清單】**：用 `analyze_javascript_application` 的 call-flow
  圖找 app.js **零入邊函式**（永不被呼叫）——只報不改；與探針孤兒（有探針沒
  接線）一起列。
- **G24【effectsfreezed 存量】**：WO23 派工調查寫明「**effectsfreezed 114 個
  prefab bundle 從沒掃過**」「**18 個 lobby prefab bundle 未比對**」——補掃
  （有界 UnityPy、一次一 bundle）＋對帳粒子/材質；**若發現 WO23 的 MISSING=0
  有洞 ⇒ 單獨裁決書＋立刻通知主線**（翻已驗收結論是大事件）。
- **G25【dump.cs 狩獵】**：`script.json` 40,847 TypeInfo 中**非 UnityEngine
  namespace** 的 BA 自家類型（`Mx.*`/lobby 相關）清單，對照我們消費的機制 ⇒
  「遊戲有腳本機制、我們不知道」的狩獵。**紅線：只准列帳＋五態，不准就地
  實作**（實作屬下一班）；預期量：數百類型，摘要分層（已消費/已知未消費/
  未知）。

### G 包總量與排程

展開 ≈ **+60~80 枝、+5,000 列明細、Electron +50 次**。建議批次：先 G9（kenned，
純 Python）→ G1（Ghidra 批次）→ G3/G4/G5/G14（Electron 批次）→ G24（UnityPy
批次）→ 其餘交錯；G10 長跑放最後夜段。

## §T 常駐探索（使用者令：不設時長）

- **進入條件**：§0.1→§T0→§A→§N→§B 全部完成判準達成（§W）。
- **退出條件（二選一）**：牆鐘到 2026-11-09 06:30；或 §W 的「提早收班四條件」
  同時成立（整包遊戲資料勘完＋可疑全落枝＋矩陣無空格＋§U 全到真正障礙）。
- 進入後**持續開枝**：以 §X6 的 `kenned_sources.json` 為地圖，對「還沒有第二來源
  交叉確認」的檔案繼續勘、對矩陣裡所有 `UNRESOLVED` 繼續深挖（§X2 追到底）、
  對搜尋空間裡沒走過的路繼續走；每個葉子照 §I 寫增量。
- 「沒找到」必附搜尋空間；禁止把「探索中」寫成結論。

## §C 明確不做

不重挖粒子 t（§0.3）；不動水材質/shader/DSFX 家族定義；不改 `assets/data/*.json`
數值；不重審 §0.4 已結案領域；不摘「實驗性」標籤；不簽「完全符合遊戲」。

## §D 既有 EXCLUDED/UNRESOLVED（不得降級）

| 列 | 狀態 | 本班處置 |
|---|---|---|
| D1 extraMeshes 每廳資料欄 | UNRESOLVED | A2/§N3 重標 |
| D3 waterProjection frameScaleToSpinePx | EXCLUDED | A5 |
| D5 PAGE_QUEUE_LOAD 死碼 | EXCLUDED | A4 |
| D5 waterLinearTexture 成本 | EXCLUDED | 不動 |
| MixerSnapshot 聽感 | UNRESOLVED | §N6 儀器設計，不強封 |
| NEEDS_REAL_DEVICE ×2 | 不變 | 評估書 |

## §R 硬規則（18 條，違反任一＝班級失敗）

1. 不 push Player、不 commit、不 tag、不 `git add -A`。
2. 不碰使用者 WIP：`main.js`/`package.json`/`README`/`LICENSE`/`index.html`/
   `renderer/dsfx.js`（modified，不是你的）／`docs/memory/`；不跑 `sync_memory.sh`。
3. **16 GiB**：Electron 一次一實例＋跑完 `pkill -x electron`＋`pgrep -x electron` 歸零；
   UnityPy 普查**必須**：一次一 bundle、`gc.collect()`、`ulimit -v` 有界、
   per-lobby 分片輸出、可斷點續跑、與 Electron 錯開；禁止全庫同批載入。
4. 禁 `/tmp`：產物進 `~/.cache/ba-probe/wo33/` 與 `~/BA-Agent-Output33/`；例外 `/tmp/bq` 清。
5. Assets repo 私人（DMCA）：遊戲資產只進 `testdata/`；數值表進兩端 `data/`。
6. 五態結論逐格標註。
7. 不簽「完全符合遊戲」；最終目視屬使用者。
8. 影片只是驗收夾具；禁止截圖/影片反推參數。
9. subagent 一次 ≤2；句子回查產物。
10. 每修正配探針＋sabotage 真紅；動 app.js 宣告區必跑 boot probe。
11. vite（port 5173）不准關。
12. 資料檔凍結：`assets/data/*.json` 只讀；發現錯誤記帳回報。
13. A1 禁區：`sceneBiasY`/`spine.y`/`fitScene`。
14. 改 ticker 接線前先引原始碼行號證明現行順序。
15. §N 的「資料側清單」優先用現成普查 json；開新掃前先列「為什麼現成的覆蓋不到」。
16. REA：MCP 30s deadline 重活走 CLI；Ghidra 20MB ARM64 需
    `REA_GHIDRA_DISABLED_ANALYZERS`（4.5min）；`--snapshot` 每次重新 import；
    IL2CPP `--binary` 撞 64MB 上限；CLI 輸出不准接 `head`；結束收 JVM/Electron。
    配方：記憶 `ba-rea-particle-experimental-20261108`。
17. **§I 增量協定是強制的**：INCREMENTS.md append-only、≥45 分鐘 flush 一次、
    每條附可重跑命令＋sha；中斷安全（任何時刻被打斷，增量檔必須反映最新狀態）。
18. **§X 追到底**：非 OK 的格子必須開枝到五態落地；`UNRESOLVED` 必須附「已追到哪
    一層＋下一層需要什麼」；**不准以時間不足擱置**；時間壓力下按 §W 順序砍
    §T 新主題→buffer，**不准砍枝**。
19. **§X6 資料全勘＋§U 靶單是使用者明令**：每份遊戲資料來源都要在
    `kenned_sources.json` 勘過（抽值交叉確認，不是開檔算看過）；可疑必開枝；
    既有 UNRESOLVED 全部入 `unresolved_targets.json` 追到 §U 白名單四種「真正
    障礙」之一才准停——時間與「不知道怎麼挖」都不是停的理由。
20. **完成制＋總截止**：不設每項限時（§W）；總截止 2026-11-09 06:30，
    提早收班需 §W 四條件同時成立；**§I 增量 flush 與收班自證不因完成制豁免**。

## §H 難度維度表

| 維度 | 內容 | 量 |
|---|---|---|
| 廣度 | 277 廳 × 6 域矩陣 | 1,662 格 |
| 逐項 | 水域 1+58+1,046、extraMesh 31×19、粒子 5,335 顆三段、timeline 277 廳七軌、audio 542 clip+SE 普查 | ≈7,000 列明細 |
| 深度 | A1 三案實測、A7 尺度統一式、A2 父鏈逐 GO | 公式級 |
| 可證偽 | §T0 八路徑、B6 sabotage 全開、N9 MISSING=0 | 自我攻擊 |
| 競態 | re-mount 全路徑、ticker 相位（水+粒子雙層） | 易「修 A 壞 B」 |
| 風險 | A1(b) 動 spine.autoUpdate 全廳共用；UnityPy 普查 OOM 風險 | 回歸全紅 |
| 對標 | WO22＝450 題/253 分鐘；WO23＝30 題/1006 分 | 本班 ≈ 其和的 0.5–1.0× |

## §E 交付

```
~/BA-Agent-Output33/
├── REPORT.md                        # 逐題五態＋句子回查產物
├── ZERO_INTERFERENCE.md             # §R 1–16 逐條自證（含 pgrep/ulimit 證據）
├── DELIVERY_MANIFEST.json
├── data/
│   ├── lobby_completeness_matrix.json   # 277×6 矩陣（§N 主產物）
│   ├── n_domain_ledgers/*.json          # 六域分域明細
│   ├── rulings/{A1,A2,A7,A9}.md         # 裁決書
│   └── ledger_updates.json
└── logs/                            # baseline/after、三案量測、探針、截圖 sha
```

## §F 派工提示詞（開場直接貼）

> 你是 WO33 班級，**完成制：不設每項限時，總截止 2026-11-09 清晨 06:30**。先讀
> `/home/augus/BA-MemorialLobby-Player/docs/wo33_workorder.md` 全文與 `~/AGENTS.md`、
> `~/BA-MemorialLobby-Player/AGENTS.md`，再讀記憶索引
> `ba-rea-particle-experimental-20261108`、`ba-water-follow-correct-layer-20261108`、
> `ba-camera-follow-withdrawn-20261108`（**已裁決事實不得翻案**；但 §T0 要求你
> **證偽派工者的修復**——事實不得翻、實作要攻擊）。
> 1) §0.1 先跑基線存檔；2) §T0 八路徑證偽強制；3) §A 裁決題（A1/A2/A7）先寫裁決書
> 再動碼，A1 三案全實測、A7 吃滿全部錨點；4) §N 是主軸：277 廳×六域每格三段驗證，
> MISSING=0、無空格；5) **§X 開枝規則是你的主工作方式：任何非 OK 格、任何矛盾、
> 任何 ref ≠ setup 都開枝，深度優先追到五態落地，枝數是本班產出指標**；
> 6) **§X6 資料全勘：每一份遊戲資料來源都勘過一遍（kenned_sources.json，抽值交叉
> 確認），發現可疑內容一律開枝追到底**；7) **§U 既有 UNRESOLVED 靶單：ledger/
> sweep/記憶裡的每條 UNRESOLVED 都追到「真正障礙」（§U 白名單四種）才准停，
> 時間與「不知道怎麼挖」不是停的理由**；8) **§I 增量協定：每完成一個葉子就寫
> INCREMENTS.md（append-only、附可重跑命令＋sha），≥45 分鐘 flush 一次，代碼修正
> 直接改 working tree——主線會隨時來抽驗，不用等全部完成**；9) UnityPy 遵守
> §R3 有界掃描；10) §B REA CLI 驗證（§R16）；11) §C 不做清單；§D 帳不得降級；
> §T 常駐探索到 06:30 或整包資料勘完；12) 時間壓力按 §W 砍 §T 新主題→buffer，**不准砍枝、不准擱置
> UNRESOLVED**。產出進 `~/BA-Agent-Output33/`。REPORT 逐題五態；最終目視留給
> 使用者。
