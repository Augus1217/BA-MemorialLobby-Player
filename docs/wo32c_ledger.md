# WO32c 地毯式完整性帳本

產生：`python3 -I scripts/wo32c_ledger.py`　列數 41　OK  CONFIRMED×36　BAD EXCLUDED×1　DEV NEEDS_REAL_DEVICE×2　??  UNRESOLVED×2

| 狀態 | 系統 | 資料堆出處 | 落地／未落地原因 |
|---|---|---|---|
| BAD | Timeline：Mx.TimelineAnimatorTrack（Yostar 自訂） | 1 軌 / 1 廳（nagisa_home） | 全庫只有 1 條（nagisa_home，PathID 7481889888228003603），且 `m_Clips = []`、`m_Children = []`、**根本不在 PlayableDirector 的 `m_SceneBindings` 裡**——結構性空軌，Timeline 求值時不產生任何 output。它想綁的 Animator 若真有 clip 會是 `Nagisa_BG` 或 `CUT_2`（兩者 `m_Controller` 都是 PathID 0）。正確跳過，不是缺口。 |
| ??  | 額外全螢幕 mesh：仍不渲染的 3 GO | 同上；公式分布 {'lobby_order': 13, 'spine_pma': 13, 'unresolved': 3, 'alpha_blend_distort': 3, 'additive_0': 4} | 剩下 `unresolved` 材質的 GO（材質或 shader 讀不到，多數是 C 類自訂 shader／第二 spine），加上 2 個**沒有 MeshFilter 的 plug**（CH0233_BG / Serika_newyearLobbySpine ⇒ 遊戲裡本來就不畫東西）。後者是正確忽略，前者需逐個抽材質才能定案——搜尋空間已列在 lobby_extra_mesh.json 的 materials |
| ??  | Clip：TimeLineAudioMixerSnapshotsController（音量快照） | 540 個 / 540 廳 | **已挖到底：這不是通用過渡引擎，只有 2 個 snapshot。** 271 個非空 clip 全部指向同一個 snapshot（path_id 834003634083220452 = `LobbySpine`），尾段還有 2 個 `DefaultSnapShot=1` 的 clip 切回 `DefaultMix`。LobbySpine 相對 DefaultMix 的淨差異只有 **Music Bus -3→-10 dB**（+ 幾個 80dB 的 Fx 靜音）。所有 clip 的 `TimeToReach` 全 0 ⇒ **瞬間切換**，沒有曲線過渡。產品只有固定 audio.volume=0.42，沒有 BGM bus 混音 ⇒ **聽感層缺口，且可實作資料極少**：只需進場把 BGM bus 增益設 -10 dB（而非固定 volume 0.42）、尾段還原 -3 dB。搜尋空間：AudioMixerController 的 bus 結構（dump.cs）+ 23 個 effect 浮點（UNREADABLE，但與結論無關——LobbySpine 與 DefaultMix 的差異全在 group volume） |
| DEV | Light（Directional/Point/Spot） | 子代理普查：prefab 內 **0 個**；APK level1 有 2 個 Directional | 大廳 prefab 無 Light ⇒ 光照是烘在貼圖/spine 材質裡的。APK level1 的 2 個 Directional 是否作用於大廳，需要真機或場景 bundle 反編譯才能定案。搜尋空間：APK 的 level0/1 場景 + GameMain 宿主的 Light 清單 |
| DEV | SkeletonUtilityBone mode1（Override，562 個） | 子代理普查 275 廳 / 562 元件 | mode1 主要綁 Touch_Eye(275)/Touch_Point(274)，是**互動 IK 的驅動端**（GO 驅使骨骼）。產品端有 bodytouch 但未走 SkeletonUtilityBone 的 Override 公式。這是否造成可見差異取決於互動時的骨骼反應幅度 ⇒ 需真機或使用者互動目視。搜尋空間：SkeletonUtilityBone.DoUpdate（dump.cs RVA 0x2E7F3EC）反彙編 |
| OK  | Spine 骨骼動畫（角色+背部所有 slot） | lobby_timelines.json 277 廳；*.skel.json 動畫時間軸 | 完整接線：Start_Idle_01 → Idle_01 時間軸由 lobby_timelines.json 驅動 |
| OK  | Spine 材質家族（官方 Spine/Skeleton vs MX Standard） | spine_page_family.json + spine_material_census.json | WO13 已封閉兩家族；98 廳 MX 走直通頂點色，其餘走 GammaToLinear |
| OK  | Spine noise 材質（5 顆 / 4 廳） | spine_noise.json（WO18 MI-3；貼圖是跨包 reference，不在 atlas 內） | WO18 落地；貼圖走 CORE_DIRS + build.files + CI -eq 5 fail-loud 四條出貨路徑 |
| OK  | 粒子系統（DSFX 九家族） | lobby_particles.json 5,335 顆 / 268 廳 | WO22 資料層三紅線（MISSING/WRONG/GHOST=0）已驗；DSFX 管線含 mesh/trail/CD/anchorRoll |
| OK  | 粒子：被 particleGate 主動丟棄的顆數 | lobby_particles.json × activation_windows.json 重放（本檔重算，非引用前班） | 丟 54 顆（1.01%）：{'psr-off': 50, 'inactive-no-window': 4}；前 6 廳 [('zunko_home', 5), ('akari_home', 4), ('ch0099_home', 4), ('hanae_home', 4), ('karin_home', 4), ('ch0201_home', 3)]。psr-off 50 顆經子代理逐顆 join prefab 驗證 m_Enabled 一致（0 mismatch）⇒ 正確丟棄 |
| OK  | 水 mesh（waterMesh 非 null） | lobby_particles.json 僅 ['hanako_home']；water_meshes.json 另有 4 廳原始資料（ch0188/ch0209/ch0356/hanako） | WO32-§A 落地：addSlotObject 把水插在 boundarySlot 之後（queue 分層），雙 M⁻¹ 補償，removeSlotObject teardown。使用者目視「水層已正確落在角色背後」 |
| OK  | 水：每材質 render queue 分層（全 277 廳） | lobby_page_queues.json 277 廳 / 688 值 | 覆蓋 277/277 廳。僅 hanako_home 有 waterMesh ⇒ 其餘 276 廳的水層分層目前無消費對象（不是缺口：那些廳遊戲裡也沒有水面 mesh） |
| OK  | 水：intro 期隨 All_Layer 相機推拉 | hanako_home.skel.json Start_Idle_01 bone==1 timeline（T12 461 幀離線表）＋粒子引擎 tickLobbyParticles 的 M(t)M(ref)⁻¹ 樣板 | **2026-11-08 正確落地（使用者「水層還是維持在原地不動」）**：§A 的 M⁻¹ 把邊界骨骼（01-halo/halo2）完全抵消 ⇒ 淨變換 identity ⇒ 水被釘死在絕對座標。修法＝在 wo31Comp(M⁻¹) 與 mesh 之間再墊一層 waterFollow，套 All_Layer 的 M(t)·M(ref)⁻¹（與粒子引擎同一條公式；delta 形式，因為 mesh 頂點已是靜態絕對 spine-px）。idle 期 b==ref ⇒ 淨變換恆等，與 §A 已目視驗收畫面逐位一致。⚠️ 關鍵區別：跟隨套在**水層子容器**（對），不是 spine.y 容器定位（錯，會把整張畫面甩出去）。探針 wo32c_probe4 11/11（含 intro 3349px/16.6°/1.60× 與 idle 精確 0、S7/S8 sabotage 真紅） |
| OK  | 水：frameScaleToSpinePx 契約（螢幕→spine px 換算） | lobby_transforms.json `home.scale`（hanako_home=100） | 原版註解宣稱「由 lobby_transforms 錨點帶出」但代碼從未實作，實務永遠走 fallback 100。2026-11-07 補上：waterProjection(def, {lobbyKey}) 讀 home.scale。hanako_home 實測 scale=100 ⇒ 值不變（不回歸），但契約不再是靜默 fallback |
| OK  | 額外全螢幕 mesh：lobby_order 公式（已渲染） | lobby_extra_mesh.json 31 GO / 19 廳 | 實際渲染 13/31 GO，涵蓋 6/19 廳（{'akane_home': 4, 'eimi_home': 2, 'karin_home': 2, 'saya_home': 1, 'shiroko_home': 2, 'sumire_home': 2}）。實作＝自寫 GlProgram + MeshGeometry，One/One 相加，All_Layer 骨骼跟隨 |
| OK  | 額外全螢幕 mesh：擴充後可渲染（3 公式＋真 mesh） | lobby_extra_mesh.json × lobby_extra_mesh_geom.json（本輪新抽取） | 28/31 GO，涵蓋 16/19 廳（原 13/31）。新增＝additive_0 4（shun LensDirt）+ alpha_blend_distort 3（maki/utaha）+ 真 mesh 幾何 （8 個背景平面，由 scripts/extract_extra_mesh_geom.py 從 prefab bundle 抽頂點/UV/index）。真 mesh 幾何另存 lobby_extra_mesh_geom.json |
| OK  | Timeline：SpineAnimationStateTrack（骨骼動畫軌） | 314 軌 / 275 廳 | lobby_timelines.json 已抽成 {anim,start,duration} 表並驅動 |
| OK  | Timeline：ActivationTrack（GO 開關軌） | 63 軌 / 38 廳；**只有 1 軌有 clip**（marina_home → Marina_BG/FX，8.37–10.63s） | 62 個空軌無 clip 且無 director binding ⇒ 正確忽略。marina_home 那 1 軌我原本判成缺口，2026-11-08 **親手挖 bundle 後撤回**：目標 FX GO 的 ParticleSystemRenderer 是 `m_Materials = [None, None]` **且 `m_Enabled = False`** ⇒ 遊戲裡它本來就畫不出任何東西（無材質 hook），dump_lobby_particles.py:1354 的「m_PathID==0 ⇒ 不入產品資料」正是對的。不是漏做 |
| OK  | Timeline：AnimationTrack（Unity 內建動畫） | 471 軌 / 275 廳，**m_Clips 全空**（0 個 AnimationPlayableAsset） | 空軌 ⇒ 正確忽略。子代理獨立掃描與 WO17 一致（WO17 數 395 是覆蓋差異） |
| OK  | Timeline：ControlTrack（控制粒子播放） | 253 軌 / 179 廳；510 個 ControlPlayableAsset | control_windows.json（53 廳）已抽出並合進 activation_windows.json 的政策流程；6 廳只在 control 表出現的（ch0092/ch0145/ch0176/ch0178/ch0179/ch0292）控制的是粒子系統，由 particleGate 的 activation 窗處理 |
| OK  | Timeline：PlayableTrack（通用軌） | 1222 軌 / 275 廳 | 內容＝Spine + Audio + MixerSnapshot + UILobbyController 四類 clip，逐類見下方 |
| OK  | Timeline：MarkerTrack（時間標記） | 198 軌 / 198 廳 | 純標記軌，無渲染語意（Unity 官方定義）⇒ 正確不處理 |
| OK  | Timeline：GroupTrack（群組） | 6 軌 / 6 廳 | 子軌容器；子軌已在 A 普查中遞迴計入（Animation×4/Control×10/Playable×2） |
| OK  | Clip：SpineAnimationStateClip | 567 個 / 275 廳 | 已接（見上） |
| OK  | Clip：TimeLineAudioController（大廳音軌） | 2453 個 / 270 廳 | BGM/音效由 voice_schedule.json + lobby_bgm_mapping.csv + WebAudio 鏈播放；timeline 音軌與 voice 排程同一批素材（見 voice_index.json） |
| OK  | Clip：TimeLineUILobbyController（大廳 UI 控制器） | 550 個 / 275 廳 | **已挖到底，不是 UI 出現時機，而是 HUD 整組的 SetActive。** 552 個 clip 只有一個布林欄位 `IsShowLobbyIcons`（0/1 各 276 個；`0` 在 t=0，`1` 的中位數時間 14.47s）。clip 端沒有綁 GameObject（`m_GameObject` 全是 PathID=0），消費端是 `UILobby.SetActiveLobbyIcons`/ `UILobbySpineController.OnSetActiveLobbyIcons`——它切的是**Prefab 之外的 HUD 層**（左/右/ 下選單、公告、商店、6 個 Indicator、時鐘），跟角色卡片/名牌無關：lobby prefab 內 `UILobby`/`UILobbySpineController` 各 0 次。我們端自建大廳 UI，沒有 HUD 層 ⇒ **UI 層缺口， 但現在補它對視覺零 delta**；要精確知道它覆蓋哪些 UI 元件需真機目視（UILobby 的 26 個 SerializeField 無角色卡片/名牌欄位）。**搜尋空間：UILobby.SetActiveLobbyIcons 的 IL 本體（dump.cs RVA 0x2F2F06C，已列出但 IL 不在 dump）、HUD 元件清單** |
| OK  | Clip：ControlPlayableAsset | 510 個 / 165 廳 | 已抽成 control_windows.json |
| OK  | Clip：ActivationPlayableAsset | 1 個 / 1 廳 | 就是上面那 1 個 marina_home FX；目標 GO 無材質且 PSR disabled ⇒ 遊戲本來就不顯示 |
| OK  | Volume：ChromaticAberration | lobby_post_components.json ca≠0 → 268 廳 | baPostFilter 實作 CA（uv 空間已澄清為螢幕相對） |
| OK  | Volume：LiftGammaGain | lobby_post_components.json lg → 252 廳 | baPostFilter 的 LGG 三通道實作 |
| OK  | Volume：Panini projection | lobby_post_components.json panini.active → 198 廳 | uPanini resize 落後已修（Player c751b2b） |
| OK  | Volume：DepthOfField | flash_curves.json params.dof → 254 廳 | dofEffective() 逐參數依 VolumeManager.OverrideData 語意內插；只在 intro flash 期掛 BlurFilter |
| OK  | Volume：ColorAdjustments（postExposure） | flash_curves.json params.color → 272 廳 | whiteFlashExpGain() 走真線性 uIntroExp 路徑 |
| OK  | Volume：其餘元件（Bloom/Tonemapping/Vignette…） | WO12 全庫普查：**零 Bloom 零 Tonemapping** | WO12 已封閉：全庫沒有 Bloom/Tonemapping 元件 ⇒ 不是缺口 |
| OK  | Camera 元件（prefab 內） | 子代理普查 295 prefab bundle + 1454 spinelobbies：**0 個** | 大廳 prefab 沒有 Camera；相機在 APK 的 boot 場景（見下） |
| OK  | Camera：APK boot 場景相機 | APK level0：perspective vfov 10°/near 9/far 100 | WO25 已落地 fitScene 的 D 換算；UIManualScaleByAspect 已實作並預設開 |
| OK  | Camera：intro 期相機線（All_Layer）跟隨 | hanako_home.skel.json bone==1 timeline + app.js 的三段 fallback | **2026-11-08 撤回每幀跟隨（使用者目視「鏡頭整個偏掉」）**。T12 逐幀表證實 t=0 時 All_Layer ty=3436／tx=-2257／scale=2.39（setup 962/1.0）；它是 skeleton 內部骨骼，帶動的是底下 slot，不能直接拿來改 spine 容器定位。恢復 fitScene() 以 boneWorldY(setup pose) 算一次常數 962×charScale＝WO32-§A 交付且使用者已目視接受的狀態。本輪實拍 13s（intro 特寫）／17s（idle 居中）確認畫面在框內 |
| OK  | RenderTexture / Video | 子代理普查：**0 個** | 大廳沒有 RT 也沒有 VideoPlayer ⇒ 不存在「漏播影片」這類缺口 |
| OK  | SpriteRenderer（白閃 overlay） | 295 prefab 內 301 個 SpriteRenderer；flash_curves.json 的 sprite 曲線 | 白閃走 DOM overlay + whiteFlashSpriteAlpha(t)（cubicAt 逐段三次式），不是真的 SpriteRenderer，但視覺語意已複刻 |
| OK  | 大廳 UI（UI Kit v3 NGUI atlas） | Common atlas 488 sprite + MemoryLobbyAni 908 widget | UI Kit v3 已用遊戲貼圖與 NGUI 9-slice |
| OK  | 互動（點擊/觸碰/語音） | lobby_bodytouch.json / clickfx_choreography.json / lobby_dialog_types.json / voice_schedule.json | touch zones + 對話 + 語音 + click FX 全接 |
