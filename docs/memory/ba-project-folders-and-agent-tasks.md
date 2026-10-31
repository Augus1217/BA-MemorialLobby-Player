---
name: ba-project-folders-and-agent-tasks
description: BA 資料夾地圖＋夜車 Agent 委託（工單 1／2 已結案併入；**工單 3 已寫＝粒子渲染面收尾＋未驗證效果廳包**：PSR 公式/mesh 資產/模擬側四問/後製堆疊→~/BA-Agent-Output3/）——程式碼翻譯禁止、恢復點與殘項清單
metadata:
  node_type: memory
  type: reference
  originSessionId: session_cd81ca3d31a676e58be2d851c0b77dd3
---

**資料夾地圖（2026-10-24 用戶問「完整實作需要哪些資料夾」的整理）**：
- **核心**：`~/BA-MemorialLobby-Player`（renderer/app.js ~11000 行主戰場、assets/data 遊戲 JSON、assets/particles、assets/spine、tests）＋`~/BA-MemorialLobby-Assets`（scripts/*.py 抽取管線、data/*.json 資料源頭）。
- **唯讀遊戲真值**：`~/JP_Bundles_Unzipped/`（26565 bundle，實際只用子集：ui-uilobbyelement-* prefab、assets-_mx-spinelobbies-* timelines/assets/materials/textures、assets-_mx-shaders-*、effectsfreezed-texture）。
- **參照**：`~/MEMORIAL_LOBBY_SPEC.md`＋Player `docs/`（urp_2021_3_ref、game_shader_ref）。
- **驗證儀器**：`~/Videos/螢幕錄製/`（實機錄影）。
- `~/ba-assets-worker`：僅下載/打包工作需要，渲染/特效工作用不到。

**用戶 2026-10-24 提議「請 Agent 把程式碼全部換成白話文＋查好各種語意」的裁定**：
- **程式碼改寫＝絕對禁止**（像素校準基線，改寫＝歸零重驗）；另建白話文件＝**必然過時的副本**，未來 session 可能信任過時文件勝過程式碼——校準型專案的毒藥。且 app.js 已有密集中文註解（那就是白話文）。
- 本專案卡點從來不是「讀不懂程式碼」，四類真瓶頸：①**遊戲/引擎側語意**（Unity source 的 scalingMode 對 size/velocity/shape/gravity 各乘什麼、SkeletonUtilityBone Follow 變換組合、DSFX shader 全 pass、MinMaxCurve 序列化——在 Unity/spine-unity/遊戲本體，不在我們 repo，白話文找不到答案）；②符號/框架歧異（需遊戲側實證＝用戶截圖/錄影，Agent 查不到）；③儀器污染（需對照實驗）；④app.js 導航（解法是地圖不是翻譯）。
- **高價值 Agent 委託清單**：①app.js 地圖（行號段落索引＋函式名＋一句話用途，~200 行，非翻譯）；②**Unity 語意考據文件**（最高價值：上述①的每一項從 Unity 原始碼/spine-unity runtime/遊戲 shader 反編譯查證、附出處引文→`docs/game_semantics.md`）；③資料字典（flash_curves/lobby_particles/lobby_post_config/lobby_timelines 逐欄位語意＋來源 bundle/typetree 路徑）；④驗證儀器清單（每個探針跑法＋已知陷阱：show:false rAF 停擺、殘留 vite 服務舊 code、截圖避開 intro 尾聲、flicker 聚類需無粒子對照組、/tmp/bq userData 灌爆 RAM）。
- 一句話：**請 Agent 查「遊戲與引擎的語意」有價值，請它翻「我們的程式碼」沒有；遊戲截圖/錄影仍是 Agent 與我都生產不出來的真值。**

**用戶 2026-10-24 追加釐清＋最終方案**：用戶實際提案是「讓 Agent 開夜車把 `~/JP_Bundles_Unzipped/` 全部翻白話文＋查語意」——裁定**全文翻譯不划算**：26565 包大部分是貼圖/音效/模型，無語意可翻；瓶頸從來不是「資料沒 dump」（UnityPy 定向查詢佔 session <10%），是「引擎拿到欄位後做了什麼」——答案在 Unity 原始碼與遊戲程式碼。實務風險：無索引全文 dump＝幾十 GB 草垛；dump 是快照會漂移（tsurugi sprite、boke SoL 重烘變值）。**最終四個排序委託（取代上面初版清單）**：
1. **BA 的 il2cpp dump**（最高價值，若可行）：dump.cs 含大廳控制器、ParticleSystem 播放邏輯、SkeletonUtility 用法、CameraFovScaler、開場 timeline 播放器——終極語意源（clickfx 用過 APK 內建資料堆，若 dump 已存在則第一優先）。
2. **Unity 引擎語意考據** `docs/game_semantics.md`（附出處引文）：scalingMode 各乘項、ShapeModule Box、SkeletonUtilityBone.Follow 組合、MinMaxCurve 四 state、Gradient ctime/atime、DSFX/FX_SHADER_* 全家族 pass 反編譯。
3. **275 廳結構化 dump＋索引**（非全文）：索引（lobby→bundle 映射含烘焙日期）＋每廳 GO 樹（SkeletonUtilityBone 的 boneName/mode）＋PS 全模組（TextureSheetAnimation/Trail/子發射器）＋**timeline 全部 genericBindings 曲線**（flash 抽取只留 4 條、transform 曲線全漏——星移動線索就漏在這）＋材質（shader 名+_Color+blend）。陷阱：int64 path_id 存字串、標烘焙日期、**已驗證實測值優先於 dump 值**。
4. **全庫 intro timeline transform 曲線清單**：哪些廳的星/eyeframe/boke 有 transform 動畫——下輪骨骼跟隨實作一次對齐全庫。

**分工表**：用戶的 Agent（夜車）＝①②③④語意考據與結構化 dump，**唯讀**、不碰兩個 repo 的程式碼；ZCode（下輪）＝拿①的答案實作骨骼跟隨、y 錨點校準、intro 期驗證；用戶＝遊戲截圖/錄影（星與場景特徵同框）——真值無人可替代。

**夜車已完成＋整合已執行（2026-10-25）**：Agent 產出 `~/BA-Agent-Output/`（REPORT.md 自驗 8/8、lobbies/ 277 廳五份、docs/{il2cpp_findings,game_semantics,dsfx_family_states,timeline_survey}、dicts/、appjs_map.md、refs/ spine-unity 4.2+Unity 2022.3 源碼、il2cpp/ dump 原檔）。ZCode 審核通過（四問抽核全對）並完成整合：**il2cpp 答案校準骨骼跟隨→−ref bug 修正→跟隨設為預設（Player de34888）**；原定「對上 ✦ (1185,675) 才設預設」的目標結案＝**幻影**（恆定小星＝spine 附件、脈衝 ✦＝Star 粒子，見 [[ba-fx-rebuild-ruling]]）。**下輪候選已被 10-25 全域審計吸納並全數修完**（audit A-E＋mode-2 三乘數：Player 508b67b/e7ef929、Assets ea5e4ad；第二輪挖 bursts/force/Cone 初速/two-curves/_Tex_Main/waterMesh 找回：Player dcb7fc4、Assets b1c12e3；Akari 4 無貼圖映射已解＝_Tex_Main 屬性）。**現行殘餘尾項**：CA 0.12/LiftGammaGain gain/PaniniProjection 後製（270 profile 未實作，拋光級）、mmg state-4 RandomColor（35 系統）、水層 screen_map 重校（95 頂點資料已自 dbf7286 找回但校準過期）、14 顆 rate=0 無 burst 疑似死系統、shiroko startColor 曲線 typeID 198、tsurugi sprite 漂移、dofDepth 截圖校準、**Star 解禁待用戶目視核可（starOk=1 預覽）**。**待辦**：`scripts/harness_starfollow.js` 已 commit 進 Player repo；其餘 /tmp harness（flashdump_main.js、verify_flash.py、burst_main.js、alpha_probe.js、video_main.js、vel_probe.js、smoke3.js 等）仍只在 /tmp/opencode，可照 [[ba-flash-dof-stage23-refs]] 記錄重建。**用戶平行動 repo 中**（LICENSE/README/main.js/package.json uncommitted＝版本準備）——只 stage 自己的檔案。

**夜車工單 2 已寫（2026-10-25 深夜，`~/BA-Agent-WorkOrder2.md`→產出 `~/BA-Agent-Output2/`）——用戶三點指正後全面修訂**：初版以「全庫 YouTube 影片真值庫」為任務 1，用戶推翻：①磁碟有限禁止大量影片下載②**要與遊戲資料正面對決**（量測有誤差）③**找到公式→未來新角色自動正確（向前相容）**、影片只是驗收夾具不是開發儀器（且今天影片戰績=抓錯變體一次+抓到四年前版本一次）。**修訂版核心＝把每個「量出來的常數」（×400 等）替換成「推導出來的公式」**，七任務：①libunity.so 反彙編五條公式；②公式閉環 predict/validate.py→FORMULA.md；③bone_atlas+transform_hazards；④shader 普查+CustomData；⑤activation_map；⑥水面頂點；⑦零碎。鐵律：禁網路影片下載。

**工單 2 已結案＋整合完成（2026-10-26 晨）**：夜班交付 289MB、五公式四條 RVA 級（icall 註冊表掃描恢復 148 個粒子 native 符號）、閉環 0.2px/6.6%/亮度比 1.96。ZCode 審計＋整合（Player 07c29c2＋Assets 837f077）：
- **×400 結案**：kLocal=×|自身 localScale|、kHierarchy=×|lossy|、kShape=(1,1,1)（libunity 0x94ceac 三路分支）；×400＝場景父層縮放 S\*=0.0025 的倒數（三約束唯一自洽解）。**PSLOCAL 啟發式→全量 kLocal 規則**（現庫 323 顆等價）。
- **kz 12000→8720**（fov10°＋1 spine px=0.0025 推導，D=21.8 單位；hanako z≈0 無感）。
- **activation 窗整合（本輪最大意外收穫）**：`derive_activation_windows.py`（Assets）從 Recorded m_IsActive 曲線＋control track 窗推導 175 廳/3635 系統窗表→引擎 gating（t=flash 時鐘，skip/結束=∞）。**交叉判讀陷阱**：夜班 activation_map 的 evidence 只列值>0.5 的 key——kayoko boke_start 實為 (0,1)(4,0)＝**t=4 關閉**、boke_ing (0,0)(4,1)＝交叉切換（白天兩組常駐渲染=idle 雙份 boke 的真凶）。**airi 巨圓真相反轉**：boke_R_3(3)(4) 窗=[0,6.9)∪[16.07,∞)——idle 其實活著，遊戲不可見＝正確變換下被角色蓋住；巨圓是引擎變換問題（非 culling/activation），未結案。多段窗＋duration 截斷必須（超過 clip 長度的 key 不會播、曲線停在 clip 末值）。
- **airi 巨圓三段結案（2026-10-26 下午，Player f06f11f＋Assets 186b51d）**：①位置＝畫面上緣外真值（world3d 經 scipy 獨立矩陣重算三位小數吻合；boke 四元數 w=-0.5 是關鍵）；②activation＝開場窗 [0,6.9)＋clip 末 16.07s key 無效（取樣域 [0,dur) 邊界不含）＋**clip 後 GO 回 prefab 預設**（active=True→idle 活著）；③不可見機制＝**GO y 軸經 particle 鏈（−90°X）是深度軸（螢幕零投影）**，引擎舊 2D 假設把深度速度畫成向下漂＝巨圓飄進畫面的真凶；修復＝`vAxes`（dump 端 GO 三軸 quat_rot(R_net, axis×s3) 的 xy 投影；s3×100≡fullNet 恆等式），引擎 shape/velocity/force/startSpeed 全走 goVec（mode0 原始軸×100×kz、mode1/2 正規化軸×velMul）。修後樣本 y=±9px 貼上緣水平漂、intro 上緣 +22.6 亮度差（窗內柔光帶）、idle 消失；hanako dust_02 自身 Z−66°/boke_L_2 23°/dust_00 +38° 同步修正（**夜班 transform_hazards 名單非全量**——dust_02 自身 66° 漏列，vAxes 逐層累積才可信）。
- **prewarm burst 殘留**（native 公式5）：t=0 cycles=0 批補最後 ceil(life/repeat) 批＋burst clock 推進防重發；prewarmRefill 升模組級（窗開瞬間重填）。已知緩起：貼圖非同步載入期間 spawn 失敗但 burst next 已推進＝開場數秒人口偏少（穩態自然到達）。
- **副產品**：assets/spine/Kayoko_home 補齊（UnityPy TextAsset 抽取陷阱：m_Script 是 str，須 `encode('utf-8','surrogateescape')` 回轉——latin-1/ignore 都會損壞 binary skel）；probe 掛 preload 才會走 electron 路徑（否則 WEB_MODE pack 下載卡死）。
- 殘項：Player 用戶 WIP（導覽硬化/發佈準備）未動；S\* 掛載點 UNRESOLVED（frida hook 可釘死，對 2D 無影響）；亮度 1/1.96 未套（用戶已驗收現行 k 拆層）；EV fallback 7 廳真值未整合（用戶無這些廳且無白閃＝零影響）；airi 櫻花×2+particle_start 非 Additive_0 blend（444 例外全庫、三廳零命中）；gravity 量綱（世界加速度誤乘 velMul）與 rotOL GO 空間角列殘項；shader_extra/CustomData/Trails(ch0172)/SubEmitters 未實作。

**夜車工單 3 已寫（2026-10-27 深夜，`~/BA-Agent-WorkOrder3.md`→產出 `~/BA-Agent-Output3/`）——粒子層「實驗性」標籤收尾單**：白天四輪已把資料面/運動面/模組面收完（軸尺度 px 幀定案、第四輪 16 項模組補完、parity 0 非預期），本單收剩下三類：①**渲染面**（renderMode≠0 300 顆 Mesh/Stretched、`m_SortingFudge` 841 顆值域 −50000~+560 的語意、`m_MinParticleSize`/`m_Flip`/`m_Alignment`/`m_Pivot`、trail 的 textureMode）→ native 公式＋全量 dump＋mesh 資產抽取（任務 1/2）；②**模擬側四問**（gravity 量綱殘項、`moveWithTransform` 50 顆 2021.3 是否仍消費、rotationOL 三軸合成與 size3D z、ringBuffer/rateOverDistance/colorBySpeed 的速度定義）→ FORMULAS2.md（任務 3）；③**三項未目視驗證的效果**（trail 17／ch0172、colorBySpeed 2／ch0318、subEmitters 35／5 廳）本機只帶 21 廳 spine 資產→任務 4 抽 8 廳完整資產包（`lobbypacks/`＋MANIFEST＋INSTALL.md，含 pxu 極端廳 hanae 1.6129／chinatsu 0.8696）解鎖白天錄影驗收（任務 4）；另加**後製堆疊全庫結構化**（Bloom/DoF/Panini/hueShift/14 廳缺抽取，任務 5）與零碎（S\* 掛載點、水層 screen_map 重校、playOnAwake 7 顆、tsurugi，任務 6）。**設計為 5 個 Agent 平行**（A=任務1+3、B=任務2、C=任務4、D=任務5、E=任務6）；取捨順序 1→2→4→3→5→6。關鍵設計：任務 2.4 **紅隊複核**（隨機 12 顆從 raw typetree 手工重推新家族逐值比對——第四輪 9 個新家族只過 parity＝舊vs新，沒比過「新vs真值」）；鐵律沿用（三 repo 唯讀、不下載影片、產物只寫 Output3、UNRESOLVED 禁腦補、工單數字只是線索）。

**用戶規則（2026-10-28，永久有效）**：夜班**不要再派多個平行 Agent**——一次只派**一個**，工單內給出**明確執行順序**（步驟 1→2→3…，每步有驗收與停止條件），單一 Agent 依序做完。平行會造成任務 2／4／5／6 整批沒交、產物目錄全空（工單 3 的教訓）。**工單 4 已寫**（`~/BA-Agent-WorkOrder4.md`→`~/BA-Agent-Output4/`）：單 Agent 七步＝①Mesh AABB 253 顆（外部 PPtr）②12 顆紅隊真值比對③fudge node 排序鍵④SizeModule/UV/shape 資料缺口＋重 dump parity⑤8 廳 lobbypacks（ch0172/0318/0095/0113/0302/misaki/hanae/chinatsu）⑥poststack⑦零碎（S*、水層 screen_map、playOnAwake 11、tsurugi）。前三步是白天實作的阻擋項，順序不可換。

**工單 3 交付狀態（2026-10-28 驗貨）**：**只交了任務 1＋3**（PSR 五節公式、模擬四問；品質高，已抽核）；**任務 2（schema 枚舉/mesh/紅隊）、4（lobbypacks）、5（poststack）、6（零碎）目錄全空**——任務 2 的 renderer 款被 A 班順手覆蓋（`data/psr_census.json` 6236 顆），但 mesh 資產、12 顆紅隊、8 廳資產包、後製堆疊都沒有。**勘誤**：census 按 bundle 全量計 PSR，`*_multi_home` 各多 3 顆＝變體 prefab，不是產品漏抽；產品非 billboard 是 275（253 Mesh＋22 Stretch），不是 300。白天已自行補：dump 新增 renderer 整包＋全量重 dump＋Stretched billboard 實作（詳見 [[ba-fx-rebuild-ruling]] 第五輪）。**下一輪仍需**：mesh bounds/頂點抽取、lobbypacks（trail/色隨速/子發射器目視）、poststack、fudge 排序鍵。

關聯：[[ba-flash-dof-stage23-refs]]、[[ba-fx-rebuild-ruling]]、[[ba-user-lobby-ownership]]。
