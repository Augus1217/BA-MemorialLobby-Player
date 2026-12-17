# 工單 34（WO34 v2）：粒子確定性狀態機對照班

- 日期：2026-11-09
- 定位：**不是逐點修圖班、不是量測班、不是目視班**。使用者原話：「有變好，但是
  粒子效果太多太雜，還是有很多可圈可點的地方，我們如果慢慢一個一個修，不知道會
  搞到什麼時候。」追問「挖遊戲資料，沒辦法做對嗎？」＋「一定要靠量測嗎？」，
  澄清「太多太雜，是指**粒子的項目太多，不是數量**」；11-09 深夜裁定：
  「你現在的想法與我一致……**切記不要再過度依賴量測，也不要再亂猜測、治標**」，
  並全權交付。⇒ 本班終點升級為：**把粒子系統做成「同一輸入得同一狀態」的
  確定性狀態機，並用狀態比對（不是畫面比對）驗證與遊戲等價**。
- **v2 升級理由（主線淺查，純資料／原始碼）**：`renderer/app.js:11895-11906`
  早有 `mulberry32(fnv1a(path_id) ^ randomSeed)` 決定性 RNG，但註解自承
  「**非 Unity 的隨數演算法，故不保證逐顆與遊戲相同，但保證可重現**」；且
  `autoRandomSeed !== false` 即退回 `Math.random`——全庫 **444 顆／49 廳**
  （`randomSeed` 全 0），**Kayoko 15 顆整廳在內**。⇒ 我們目前只做到「自己可
  重現」，沒做到「跟遊戲同一序列」。資料足以決定系統（seed 序列化、
  `t=age/startLifetime` 已由 REA 第四輪釘死、`simulationSpeed` 有分佈），
  缺的是「把資料翻成可重放的狀態機、再比狀態」那一層工程。
- **兩半判準（本班只做第一半，第二半交還使用者）**：
  資料能決定「該長什麼」；不能由資料單獨閉合「我們長對了沒」（需驗收儀器）。
  本班把驗證目標從「逐幀像」換成「**同一 seed＋t → 同一狀態**」，讓代理可閉合；
  最終目視退化為抽查。不簽「完全符合遊戲」。
- 產出目錄：`~/BA-Agent-Output34/`（新開，不動 Output33）
- 班型：完成制、深度優先、開枝後追到五態落地；不設每題限時，總截止由使用者另定。
- 五態：CONFIRMED / EXCLUDED / UNRESOLVED / NEEDS_VISUAL_ORACLE / NEEDS_REAL_DEVICE。

---

## §0 已裁決事實（下一班不得重審）

1. WO33 已收班（11-09 01:09，59 增量）＋主線驗收全綠：矩陣 277×9＝2,493 格
   逐格重算 MISSING=0（OK 2469／EXCLUDED 5／THIN 19）、kenned PENDING 321/1,781
   ＝18.0%、G24 證 WO23 維持、G1 三 helper 與 REA 第四輪獨立收斂關閉 U6、
   **5 個產品碼修復在 working tree 未 commit**。詳 `~/BA-Agent-Output33/REPORT.md`。
2. 11-09 使用者裁「OK，修」⇒ 主線落地 **G20/G21**：`particleLinearTexture()`
   （sRGB→線性解碼）＋`TEX_GAME_TRUTH`（157 名逐貼圖 wrap 表）＋`applyDsfxWrap()`
   打在 shader 取樣副本；A/B 旋鈕 `?g20=off`／`?g21=off`；探針
   `scripts/wo33_g20g21_tex_truth.py` **25/25**、boot PASS、基線探針零退化。
   app.js sha16 `655b5fe9861662ff`。詳 `~/BA-Agent-Output33/` 增量與記憶
   `ba-workorder33-g20g21-fix.md`。
3. **G11 左下波光未修好**：班級 30s 錄影測「動態面積 1.54%→7.24% 偏大」，
   主線 60 幀 @0.5s 重測「game 11.95%／fix 5.03%／off 4.40%」＝**方向相反**。
   ⇒ 該指標已被隨機粒子相位污染，**不具可重跑判準**；本班不准拿它當修復靶，
   不准用截圖/錄影反推參數（§R）。維持 NEEDS_VISUAL_ORACLE。
4. **使用者目視一句（11-09）＋澄清**：「有變好，但是粒子效果太多太雜，還是有很多
   『可圈可點』的地方」；**「太多太雜，是指粒子的項目太多，不是數量」**。
   這是本班唯一的需求來源；**它是感受描述，不是缺陷清單**——本班任務是把這句
   翻成「資料端授權哪些項目在場 vs 產品碼放行哪些項目」的可驗證命題，不是照
   字面逐點修，也不是去數每種有幾顆。
6. **確定性現況（v2 新增，純原始碼事實）**：`sysRng()`（app.js:11903）對
   `autoRandomSeed === false` 用 `mulberry32(fnv1a(path_id) ^ randomSeed)`，
   對其餘用 `Math.random`（`RNG_TIME` 旗標可強制全開）。`randomSeed` 全庫
   序列化（465 顆=0、131 顆=596、82 顆=1131382102…），`useUnscaledTime` 僅
   2 顆、`simulationSpeed` 有明確分佈（0.5× 2229／0.15× 463…）。
   **Unity 的 ParticleSystem RNG 演算法尚未從 native 釘死**——`script.json`
   有 1,753 處 `Random` 相關符號可查；`autoRandomSeed=true` 的 444 顆 seed
   是否藏在別的序列化欄位亦未查。二者是本班 §A 的核心題，不准猜。

5. **主線淺查（11-09，開單前）已得的事實，供 §T0 重現／翻案用**：
   - 三廳 `path_id` **全部唯一**（Hanako 13／Kayoko 15／Yuuka 4，無重複 GO）
     ⇒ 不是 dump 重複造成的假性「項目多」。
   - 三廳 **100% 同一家族** `FX_SHADER_Additive_0`（13／15／4）⇒ 「雜」不是
     shader 家族混雜，是**同家族不同 GO／貼圖／時窗**。
   - Hanako 13 個項目中 **3 個 `intro=true`＋`ancInactive=true`**（Star_01/02/03
     各一份），Kayoko 有 5 組同名雙份（一份 `ancInactive=true`、一份 false）
     ⇒ 資料本身就寫了「哪些項目專屬 intro／祖先停用時在場」。
   - 全庫 5,335 系統／5,335 unique path_id／876 unique name。
   - gate 放行規則與 tick 窗判定靜態對照未見「多放行」破口（待 §T0-P1 重現）。
5. 遊戲真值唯讀路徑：`~/JP_Bundles_Unzipped/`（26,565 bundle）、
   `~/BA-MemorialLobby-Player/assets/data/lobby_particles.json`（5,335 系統／277 廳）、
   `~/BA-MemorialLobby-Assets/data/`、`~/BA-Agent-Archive/BA-Agent-Output/lobbies/`。
   數值表只讀、不改（§R12）。

## §0.1 基線（開工先跑，收班重跑只准新增 PASS）

- `python3 -I scripts/wo33_g20g21_tex_truth.py` → 25/25
- `python3 -I scripts/wo32c_probe3.py` → 10/10；`wo32c_probe4.py` → 17/17
- `python3 -I scripts/wo33_t0_ref_paths.py` → 22/22；`wo33_a1_ticker_wiring.py` → 10/10
- `python3 -I scripts/wo33_dialog_type_fix.py` → 4/4；`wo32_sweep.py` → rows=17 issues=4
- `node --check renderer/app.js`；`WAIT_S=20 xvfb-run -a npx electron tests/app_boot_probe_main.js` → `[boot] PASS`
- app.js sha16 `655b5fe9861662ff`；零 commit（目前 HEAD `3b06498`）。

---

## §T0 證偽派工者（強制第一題，沿用 WO33 有效設計）

本工單的派工者（主線）在寫單前做了一輪**淺查**，以下三條是它的結論，下一班
**必須先重現再決定採信或翻案**；翻案要附資料/原始碼證據，不准用「看起來」：

- **P1**「gate 放行規則 faithful」：`particleGate()`（app.js:12358）與 tick 的
  `inWin` 判定（app.js:12828）逐條對照 `psrEnabled`／`goActive`／`ancInactive`／
  `activation_windows`／`toggle_windows`／`intro`／`playOnAwake`／`1e9` 哨兵／
  窗外硬清／intro 停發（`noEmit`）。淺查結論＝**無「多放行」破口**。重現方式：
  純靜態對照＋現有 `scripts/wo33_n_ledgers.py` 口徑，不開 Electron。
- **P2**「12 個資料欄位在 app.js 完全沒提及」：全庫 70 個非預設欄位中
  `cullingMode`／`customEmitterVelocity`／`matColorA`／`matFloats`／`matParams`／
  `matTexST`／`modules`／`rendererPathId`／`sizeOverLifetimeZ`／`sizeWorld`／
  `startSizeZ`／`uvFps` 連字串都沒出現在 app.js。**已知陷阱**：其中 `matParams`／
  `matFloats`／`matTexST`／`matColorA` 其實在 `renderer/dsfx-shader.js:1340-1375`
  間接消費（`materialFromSystem()`），`modules` 可能在 `custom-data.js`。
  ⇒ **P2 的淺查結論是「低估」，必須逐欄位跨 5 個 renderer 模組重查真消費點**，
  產出 70×5 對照表；真正零消費且非 no-op 的欄位才准開枝。
- **P3**「同名雙份是 authored 的 intro/idle 兩份 GO，不是重複」：Hanako
  `Star_01/02/03` 各 2 份（一份 `intro=true`＋`ancInactive=true`、一份 idle）、
  Kayoko 5 組（`boke_M_1`／`Star_00/01/02`／`boke_L_1`，一份 `ancInactive=true`）、
  Yuuka 0 組；三廳 `path_id` 全唯一（13／15／4）。淺查判讀＝遊戲自己就兩份
  **不同 GO**，各授權不同時窗。重現：以 `path_id` 去重數、`intro`／`actWin`／
  `goActive`／`ancInactive`／`activation_windows` 交叉表，逐對比對兩個 GO 的
  `go_world3d`／貼圖／時窗；**若發現「idle 期兩份都在場」是資料端就如此，
  則「項目太多」是遊戲 authored 事實（EXCLUDED，不是缺陷）**；若某份在資料端
  明確只該 intro 在場而產品碼 idle 仍放行 ⇒ CONFIRMED 缺陷（直接資料級根因）。

- **P4（v2 新增，最誘人的猜測）**「既有 `mulberry32` 決定性 RNG 已經夠了，
  不必挖 Unity 演算法」：這句**必須證偽或證成**，不准默認。重現方式：
  讀 `sysRng()` 註解原文（app.js:11886-11888 自承「非 Unity 的隨數演算法，
  故不保證逐顆與遊戲相同」），再從 §A2 的 native 規格判定「同 seed 是否得
  同序列」。若證成（Unity 恰好同演算法或語意等價）⇒ 大喜，直接進 A4；
  若證偽 ⇒ 換成 Unity 序列，這就是本班最有價值的一次修正。**不准用「反正
  可重現」帶過**——可重現 ≠ 與遊戲同狀態。

**P0 紅線**：以上四題**不准用量測回答**。量測（幀數、亮度、動態面積、RMS、
heap）在本班只能作為「已由資料命題導出可證偽預測」之後的驗證手段，且必須先寫
預測值再跑（§R8）。**P1–P4 任何一條翻案都要附資料/原始碼證據，不准「看起來」。**

---

## §A 主軸：確定性狀態機對照器（五態落地）

每題格式＝**命題 → 遊戲資料出處（bundle 名＋path_id／typetree 欄位／native 位址）
→ 產品碼 file:line → 是否 faithful → 五態 → 可重跑探針（含 sabotage）**。
**貫穿判準：比「狀態」，不比「畫面」**。狀態＝一個 `(項目 path_id, 粒子序號,
t)` 上的 `{在場, age, lifetime, pos, vel, size, color, rotation, uvFrame,
seed序列}`；所有比對都是兩個**確定性實作**的逐值對照，不是亮度／面積／RMS。
**禁止以量測定位、禁止猜測、禁止治標（§R0）。**

- **A1（項目在場帳，第一層狀態）**：逐廳逐 path_id 建立
  `資料授權時窗 × 產品放行時窗` 對照表（`data/item_presence_ledger.json`）：
  資料側取 `intro`／`goActive`／`ancInactive`／`playOnAwake`／`psrEnabled`／
  `activation_windows`／`toggle_windows`／Timeline Control 軌（bundle typetree）；
  產品側取 `particleGate()` 與 tick `inWin`／`noEmit`。**每格標「該項目在 idle
  應不應該在場」＋產品碼實際放行與否**；「資料說不在場、產品放行」＝直接對應
  使用者「項目太多」的資料級根因，開枝追到最小修＋探針。三廳先全量，
  再 30 廳，最後 277 廳。
- **A2（Unity RNG 演算法，狀態機的地基）**：從 `libunity.so`／`libil2cpp.so`
  反組譯＋`script.json`／`dump.cs` 的 1,753 處 Random 相關符號，釘死
  Unity ParticleSystem 在 `autoRandomSeed=False` 時的**隨數演算法與取用順序**
  （哪個欄位先抽、一次粒子消耗幾個 rand、`randomSeed` 如何進狀態）。
  產出 `data/unity_rng_spec.md`＋可執行參考實作 `scripts/unity_rng_ref.py`。
  **對照組**：我們現在的 `mulberry32` 只保證「自己可重現」，必須明確判定
  「是否能換成 Unity 同序列」；若 native 查不到 ⇒ 白名單 (c) 材料不存在，
  附完整搜尋空間（不准拿「大概一樣」帶過）。REA 走 CLI 重活（§R）。
- **A3（autoRandomSeed=True 的 444 顆）**：`randomSeed` 全 0、分布 49 廳、
  **Kayoko 整廳 15 顆**。查 Unity 在 `useAutoRandomSeed=true` 時是否於
  Awake/初始化把生成值寫回序列化、或藏於 `m_UsesAutoRandomSeed` 以外的欄位／
  prefab／場景 bundle。三種結論：①找到定值 ⇒ 補進資料表（只改 Players 端
  對照表，不動 `assets/data/`）；②證明是 runtime-only ⇒ 標 NEEDS_REAL_DEVICE
  前先窮盡 (c) 材料不存在的證明；③兩者之間 ⇒ 老實標「超遊戲近似」並列
  受影響廳清單。**不准改用 Math.random 就當解決**（那是猜測＋治標）。
- **A4（獨立參考實作 → 逐值狀態比對）**：寫一支**不吃 app.js** 的獨立狀態機
  `scripts/particle_state_ref.py`：直接讀 `lobby_particles.json`＋A2 的 RNG
  規格，重放 `seed → t → 狀態`。再從產品端匯出同格式狀態
  （`window.__baParticleState()` 或既有 `__layout()` 擴欄，純資料匯出、
  不開新量測儀器）。兩者逐值比對，產出 `data/state_diff_hanako.json`。
  Hanako 13 個項目先全綠 → Kayoko（A3 斷口）→ Yuuka → 30 廳 → 277 廳。
  **這是本班的終點產物**：比對全綠＝「同一輸入得同一狀態」在我們端成立，
  代理可閉合；不需使用者目視即可判定等價。
- **A5（欄位消費全表＋項目種類維度）**：70 個非預設欄位 × 5 個 renderer
  模組逐格對照（直接／間接／明確 no-op 附 Unity 語意／未接），只保留
  「影響項目種類或狀態」的欄位進 A4 的狀態定義；`cullingMode`／`uvFps`／
  `sizeOverLifetimeZ` 等逐欄位證偽 no-op。時間壓力先砍 A5 延伸枝。

## §A.1 三條紅線的具體落法（使用者 11-09 明令）

| 紅線 | 本班怎麼防 |
|---|---|
| 不過度依賴量測 | 狀態比對是**兩個確定性實作的逐值對照**，不是輸出取樣；任何亮度／面積／RMS／幀數一律不准進判準。量測僅允許作「A4 已先導出可證偽預測」之後的旁證，且先寫預測值再跑。 |
| 不亂猜測 | 每個數值／公式／演算法都要有出處（bundle typetree／native 位址／dump.cs 行號）。`mulberry32` 與 Unity RNG 的差異不准用「差不多」帶過；查不到就標白名單 (c)。 |
| 不治標 | 不准新增全域強度／密度乘數、不准合併或削減項目、不准靠截圖微調、不准把「畫面變好」當收斂。修正必須落在「資料授權 vs 狀態機」的對應關係上。 |

## §B 反證義務（沿用 WO33 §X7）

每個 CONFIRMED 命題配一條 sabotage 或反例搜尋；沒反證的標
`CONFIRMED(無反證)` 降半級。每個「 faithful 」判定必須附**一個能證偽它的資料
反例搜尋空間**（例如「全庫 cullingMode 非 0 的 N 顆在哪幾廳、產品碼是否一視同仁」）。

## §U 靶單與白名單

沿用 WO33 `data/unresolved_targets.json` 的 24 條現況（19 已結案／5 白名單 b／
1 白名單 a／2 EXCLUDED）。**本班不准重開已結案項**；只准新增 A1–A5 開出的枝。
「真正障礙」白名單同 WO33 四種：NEEDS_REAL_DEVICE（資料解窮盡後）／
NEEDS_VISUAL_ORACLE（只差使用者目視）／材料不存在（附搜尋空間）／屬 §0 已裁決。
**時間不足、「不知道怎麼挖」、量測對不上都不准當停損理由。**

## §I 增量協定（沿用 WO33 有效設計）

`~/BA-Agent-Output34/INCREMENTS.md` append-only，每葉一條：五態＋產物 sha16＋
一行可重跑命令＋探針 PASS/FAIL＋需主線動作。≥45 分鐘 flush 一次；
**主線留言板** `~/BA-Agent-Output34/MAINLINE_NOTES.md`（班級 flush 時先讀）。
每條完成即更新報告，主線即時抽驗、套用。

## §W 完成制

不設每項限時，達成判準即接下一階段；順序 §0.1 → §T0 → §A1（項目在場帳）→ §A2（Unity RNG）→ §A3（444 顆）
→ §A4（狀態機對照器）→ §A5 → §B → §U 清帳 → 收班自證。**提早收班四條件**：
A1 項目在場帳三廳＋30 廳全量且無空格、A2 RNG 規格五態落地、A4 Hanako 13 項目狀態逐值比對全綠、
可疑全落枝、無新 MISSING、§U 每條到真正障礙。時間壓力砍 §A5 的延伸枝，
**§T0／§A1–A4／§B 一律不准砍**（A4 是終點，砍了本班就沒有終點）。

## §C 不做（紅線）

- 不逐點修「可圈可點」的畫面項目；不靠截圖/錄影反推參數、不微調乘數
- 不以量測定位（§R8）、**不新增全域強度/密度乘數、不合併或削減項目**
- **不猜測、不治標**：不准默認 mulberry32 等價 Unity、不准靠截圖微調、不准把「畫面變好」當收斂（§A.1）
  （除非資料證明遊戲本身有該維度／該項目只該在特定時窗在場）
- 不重開 WO33 已結案項、不重審 G11 左下波光（§0.3）
- 不簽「完全符合遊戲」；最終目視屬使用者
- 不改使用者 WIP（`main.js`／`package.json`／`README`／`LICENSE`／`index.html`／
  `renderer/dsfx.js`／`docs/memory/`）；不改 `assets/data/*.json`（只讀）
- 不 push／不 commit／不 tag／不 `git add -A`；不跑 `sync_memory.sh`

## §R 硬規則（沿用 WO33 §R 20 條，重點重列）

1. 16 GiB：Electron／UnityPy／Ghidra JVM 同時只能一個；跑完
   `pkill -x electron` → `pgrep -c -x electron` 驗證歸零；UnityPy 一次一 bundle＋
   `gc.collect()`＋`ulimit -v`＋分片輸出。
2. 禁止 `/tmp` 放產物（tmpfs＝RAM）；產物進 `~/.cache/ba-probe/wo34/` 與 Output34。
3. 每修正配**可重跑**探針＋sabotage 真紅；動 app.js 宣告區必跑 boot probe。
4. vite（port 5173）是使用者的 dev 環境，不准關。
5. 影片／截圖只是驗收夾具，不是參數來源；**本班原則上零截圖**。
6. subagent 一次 ≤2；主執行緒兜底。
7. 數值主張要能回答「量還是猜」；資料主張要附出處（bundle 名＋path_id／欄位）。
8. 五態只准 CONFIRMED/EXCLUDED/UNRESOLVED/NEEDS_VISUAL_ORACLE/NEEDS_REAL_DEVICE。
9. ZERO_INTERFERENCE 逐條自證（R1–R20）＋收班活證據（electron ZERO／vite 活著／
   零 commit／JVM 收尾／基線重跑比對）。
10. 句子回查產物：報告每句「已做／全綠」都要能指到檔案＋行號＋sha（防自證句）。

## §E 交付

- `REPORT.md`（活文件，逐題五態）／`INCREMENTS.md`／`ZERO_INTERFERENCE.md`／
  `DELIVERY_MANIFEST.json`／`data/item_presence_ledger.json`／`data/unity_rng_spec.md`＋`scripts/unity_rng_ref.py`／`scripts/particle_state_ref.py`／`data/state_diff_hanako.json`／
  `data/unresolved_targets.json`／各枝裁決書
- **給主線的一頁裁決建議**：「太多太雜」在資料層有／沒有對應缺陷；若有，
  是幾條系統級規律（不是幾個點）；若沒有，明確說「剩餘屬呈現取捨，交使用者目視」，
  附完整搜尋空間證明。
- 收班自證：基線六探針＋25/25 重跑、boot PASS、electron 歸零、零 commit。

## §F 開場提示詞（給使用者轉貼班級）

```
你是 WO34 v2 班。先讀 ~/BA-MemorialLobby-Player/docs/wo34_workorder.md 全文，
再讀 ~/BA-Agent-Output34/MAINLINE_NOTES.md（若存在）。

背景：WO33 已收班並由主線驗收；11-09 主線落地 G20/G21（粒子貼圖 sRGB→線性
＋逐貼圖 wrap 真值表，探針 25/25＋boot PASS）。使用者目視後說「有變好，但是
粒子效果太多太雜」，澄清「是指粒子的項目太多，不是數量」；追問後裁定＝挖遊戲
資料，不靠量測；最後全權交付並明令三條紅線：
「切記不要再過度依賴量測，也不要再亂猜測、治標囉！」

本班終點：把粒子系統做成「同一輸入得同一狀態」的確定性狀態機，並用狀態比對
（不是畫面比對）驗證與遊戲等價。資料能決定「該長什麼」；不能由資料單獨閉合
「我們長對了沒」——所以驗證目標是「同一 seed＋t → 同一狀態」，讓代理可閉合，
最終目視退化為抽查。

主線淺查已得（§0.6，純資料／原始碼）：app.js:11895 早有 mulberry32 決定性
RNG，但註解自承「非 Unity 的隨數演算法，不保證逐顆與遊戲相同」；且
autoRandomSeed=true 的 444 顆／49 廳（randomSeed 全 0）仍退回 Math.random，
Kayoko 整廳 15 顆在內。script.json 有 1,753 處 Random 相關符號可挖。

§T0 是證偽派工者：P1–P4 四條淺查結論先重現再決定採信或翻案，特別是 P4
「既有 mulberry32 已夠」這個最誘人的猜測必須證成或證偽，不准默認。

路線：A1 項目在場帳（資料授權哪些 GO 在場 vs 產品放行）→ A2 從 native 釘死
Unity RNG 演算法 → A3 處理 444 顆 autoRandomSeed → A4 獨立參考狀態機與產品端
逐值比對（Hanako 13 項目先全綠，再往外擴）→ A5 欄位消費全表。

三條紅線（§A.1）：不過度依賴量測（比狀態不比畫面，亮度/面積/RMS 一律不准進
判準）；不亂猜測（每個數值附 bundle/native/dump.cs 出處，查不到標白名單 c）；
不治標（不准全域強度乘數、不准合併削減項目、不准截圖微調、不准把畫面變好當
收斂）。G11 左下波光已在 §0.3 判定指標被隨機相位污染，不准重審、不准當靶。

完成制：每題五態落地＋反證義務＋可重跑探針（含 sabotage）＋≥45 分鐘增量 flush；
主線會即時抽驗、套用。不簽「完全符合遊戲」、零 commit、16 GiB 一次一重工具、
vite 不准關。

先跑 §0.1 基線，再開 §T0。有任何「資料解找不到」的結論，附完整搜尋空間。
```
