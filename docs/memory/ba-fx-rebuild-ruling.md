---
name: ba-fx-rebuild-ruling
description: 用戶裁定移除大廳粒子特效（以前做不像遊戲）——重建完成＋25+ 項修正（骨骼跟隨 de34888／×400 8d5d512／TwoGradients 90fac80／audit 五項／bursts dcb7fc4／goActive afc6bb5／world3d 06e256b／behind 6385b27／工單2 整合 07c29c2／vAxes f06f11f）；**巨圓已三段結案（2026-10-26）**；**Star 解禁＋實驗性分頁上架（e19fcf1，ba_particles 預設關）**；**第二輪逐行審計（2026-10-26 未 commit）：shape 鍵名錯讀（全庫幾何）＋orbital/radial/clamp 漏讀＋12 個程式 bug＋4 項新語意＋軸模型自洽閘門（648 顆待定案）**；**第三輪軸尺度模型定案（2026-10-27）：全庫幾何改 px 幀（1 單位 = 100/A px）、移除 PARTICLE_M2E、560 顆 ×100 誤差歸零，驗證器＋parity＋探針三綠（139/77 px/s 零回歸）**；用戶「勉強核可」；資料真值≠視覺更接近（clickfx authentic 輸給 legacy）
metadata:
  node_type: memory
  type: feedback
  originSessionId: session_cd81ca3d31a676e58be2d851c0b77dd3
---

用戶（2026-10-24）：大廳特殊效果（粒子等）「以前的 Agent 能力不夠，做不好，與遊戲不像，我才移除」；白閃完成後要求調查並重建。**用戶同日更正：clickfx authentic（APK 真值重製）沒有被設為預設——「legacy 仿製版還是比較像」**（ba_clickfx_style 預設 'legacy'，app.js 已驗證）。

**Why（方法論教訓，經用戶更正後反轉）**：**資料真值≠視覺更接近**。legacy 是對著遊戲截圖逐項目視校準的；authentic 忠實還原 Unity 側參數，但我們的呈現環境（post/HDR/bloom/camera）與遊戲不同，元件真值不會自動組成遊戲的樣子（與亮度企劃「v2 語義正確但缺口是 bloom」同構）。粒子層失敗的四個資料面根因：①colorOverLifetime 漸層被舊 dump 丟掉（alpha 恆 1 不會 fade）；②MinMaxCurve two-constants 被壓成 scalar；③Star 有 FX 系（4 顆）＋intro_fx_3 系（3 顆）兩家族，舊分析混用（記憶裡「Star_03@intro (321,1325)」實為 FX 系）；④y 符號（GO↔spine 空間）靜態資料無法定案。+707 之謎已結案：spine-core 實驗證明 All_Layer 骨骼全程不動（骨骼動態假說否證），靜態 dump 足夠。

**How to apply（混合式，取代已被推翻的「clickfx 模式」）**：①資料只負責結構與幾何（系統清單/位置/曲線——客觀可查的錯誤）；②視覺參數以實機序列幀目視校準為準，不追求 Unity 內部參數忠實度；③**過三級證據才准進預設渲染路徑**；④實機錄影（固定 1600×900）是校準來源而非事後驗收——沒有它不要調視覺。**重建現況（2026-10-24 完成＋實機對位定案，Assets dbf7286→758d6a5／Player abd9cf3→d6b52ec）**：`scripts/dump_lobby_particles.py` 批次 dump 275 廳/5327 系統/4676 有貼圖/125 PNG（assets/particles/common/，材質名命名；材質 path_id 直接索引 spinelobbies-_mxcommon-materials bundle，屬性名 `_Texture` 非 _MainTex）；引擎 sys.tex 資料驅動、variant 後綴 fallback、`intro` 旗標系統限定開場期渲染（introFlashTime()<0 清空跳過——實機錄影證實遊戲 idle 無 intro_fx 家層）。**pFrame=legacy 已定案（10-24 實機對位仲裁，不再「待截圖」）**：10-03 Hanako 30s 錄影（`~/Videos/螢幕錄製/螢幕錄製_20261003_221805_30s.webm`，1920×1046@60fps）閃爍聚類比對——B 群 (979,240)×4＝FX Star_03（最近 39px 盒內）、D (1253,274)＝同盒 d=10、C 群 (591,821)×6＝dust_02 盒、A 群 (463,110)×7＝呆毛 spine 高光（非粒子）；flip 全部出界否證。Star 維持移除裁定（`starOk=1` 預覽、`psOnly` 隔離）但位置證據已強——**待用戶目視核可即可解禁設預設**。驗證：Hanako dust live 13/boke live 5（boke w=0px＝微塵語義正確）、CoL alpha 生效、intro 閘門（intro 期 introLive 3→10→結束後恆 0）、nonomi flash 回歸 0 mismatch。實機序列幀校準仍是「像不像」的最終驗收。intro_boke（nonomi）走同一管線＋position 曲線驅動（未做）。

**逐行審計輪（2026-10-24，用戶目視「差了不少」觸發——「每一行 boke 程式碼都要能在遊戲資料堆找到出處，千萬不要盲猜」，Assets ff6c2e9/ed51b01／Player e08008c）**，四個無出處引擎代碼全修：①**材質 _Color HDR 倍率沒套（最大視覺差）**——shader 出土＝`DSFX/FX_SHADER_Additive_0`（clickfx 家族，One/One 加法，引擎 'add' 本來就對；材質內 _SrcBlend=1/_DstBlend=0 是死值被 shader pass 蓋掉，舊記憶「One/Zero＝加法」判讀有誤）；_Color 實值：dust ×4.0、Star_02(intro) ×3.686、boke_04/F ×2.996、boke_01 ×1.0、Star_03/01(FX) ×0.922→dump 帶 `matColor`＋引擎烘貼圖（RGB×倍率 clamp、alpha 不變，加法下與 shader 數學等價；快取 key 含倍率）；②**SoL 全空**：此烘焙的 curve 鍵名＝`time`/`value`（無 m_ 前綴）、SizeModule 欄位名＝`curve` 非 `size`——mmc 雙格式後全恢復（dust 3 keys、boke 2 keys）；③startRotation 沒套（dust＝two-constants 0~2π 隨機旋轉）→spawn 時 sprite.rotation=-rot（Unity CCW→pixi 取負）；④`vy=speed×0.2` 為無出處猜測——box 發射方向＝+Z 朝相機、gravity 全 0→移除（靜態）。~~boke 微塵結論再驗證為正確~~→**已被 10-25 實證推翻**（見下方 boke 尺寸 bug 節：遊戲的 boke 是清晰可見的大軟圓，不是微塵）。驗證：idle 截圖（WAIT_S=38 避開 intro 尾聲）與實機錄影對比吻合（塵埃 ×4 亮斑位置/亮度、構圖、光條）；starOk 星帶/尺寸一致。**用戶核可：「看起來正確多了！」**（_Color/SoL/rotation 修復後）。

**星層跟隨輪（2026-10-24，用戶觀察「星星位置會隨著 Spine 移動而移動，不是整層覆蓋」觸發——「驗證我說的是否屬實」，Player de77922）**：**機制證實**——All_Layer GO 掛 SkeletonUtilityBone（mode=0 Follow，position/rotation/scale 全跟），星系統為其孫；app 探針實測 intro 期該骨骼被動畫（位移＋scale 2.392＝開場特寫→全景縮放的驅動源）→遊戲的星在 intro 縮放時跟著走，我們的靜態容器不跟＝用戶看到的差異屬實。**但 idle 期否證**（三量測：呼吸 ±2px 無相關／18 動畫骨骼靜態／timeline 無星曲線）——詳見 [[ba-flash-dof-stage23-refs]]。

**緊簇誤判回退（同輪後段，用戶「每系統一個固定點重複出現？？？」質疑觸發，Player 84c9bb0）**：我曾把遊戲 flicker 聚類（A×7/B×4/C×6 緊簇）誤判為「每系統一個固定點」而改緊簇發射盒——**判別實驗否證**：我們的 app 以 starOk=0（粒子全關、純 spine）錄 30s 跑同一 flicker scan，23 事件照樣出現緊簇重複（(345,466)×3、(118,226)×5）＝**A/B/C 緊簇是 spine light_effect 槽位脈衝**（固定位置＋動畫驅動 alpha＝天然緊簇），非粒子。遊戲 39 事件＝17 緊簇（spine，兩邊都有）＋22 分散單發（粒子，寬盒）。緊簇盒**回退至 fullNet**。**方法論教訓：flicker 聚類不能直接當粒子證據——必須先跑無粒子對照組**（與亮度企劃「儀器自身污染」教訓同構；且應在結論前跑，不是 commit 後）。

**骨骼跟隨定案＋預設化（2026-10-25，Player de34888，夜車 Agent 報告審核輪）**：⑫-⑭ 的 y 錨點問題**兩層真相全結案**——①**−ref bug**：delta 平移（position=bone−ref）配合容器 rebase（static−ref）殘留 −ref 常數誤差（ref=(0,−962)→全系統下移 962 編輯單位＝螢幕 ~550px）；修正＝position 用骨骼世界**絕對值**（M(t)M(ref)⁻¹ 組合中 ref 自消、任意時刻捕捉皆精確），idle 實測與靜態 **d=0.0 位精確一致**、intro 期正確追蹤→**boneFollow 預設開啟**（`boneFollow=0` 退靜態）。②**「遊戲持續 ✦ (1185,675)」＝幻影**：20 幀遊戲錄影模板匹配重掃該位置無任何簇。遊戲可見 ✦ 分兩種：**恆定小星＝spine 附件**（Start_Idle_01 有 42 條 light_effect 骨骼 translate 曲線移到位後凍結；Idle_01 迴圈對它們零曲線，只有 Lens_flare/L·R_scattering 有 RGBA）——pixi-spine 本來就渲染（d=17~44px 吻合）；**脈衝 ✦（0.8s：點→長射線→消失，60fps 實測）＝Star 粒子系統**（脈衝點落在 Star_02 發射盒內、✦ 貼圖、壽命吻合）＝⑬的「22 分散單發」。用戶原觀察「星隨 Spine 移動」＝附件是 spine 的一部分，兩邊都對。**粒子淡入淡出三層確認（用戶問「除了縮放是否有淡入淡出」）**：資料 colorOverLifetime 同時有 size 0→1→0、alpha 0→0.81→1→0.85→0、RGB 黑→白→黑（additive 下黑=不可見＝第三層）；引擎三層都實作，150ms 取樣實測 alpha 平滑掃過 0.04→0.68→0.71→0；遊戲 60fps 脈衝曲線與資料吻合。**Star_01-04 仍維持用戶移除裁定（starOk=1 預覽）——已向用戶提出目視核可請求，核可即解禁設預設**（用戶回饋「更像了」但尚未點頭解禁）。**Control Track 解密**：Hanako 唯一窗 0-4s 綁 `intro_fx_3`（exposedName 經 director m_ExposedReferences 解析；prefab active=False、窗內 active=1、postPlayback=2 Revert）＝intro 家族開關語意與引擎閘門一致；FX GO（idle 星父層）未閘控＝intro 期即發射，兩邊一致。

**boke/dust 樣貌定案＋boke 尺寸校準（2026-10-25，用戶問「哪個是圓形小白點」觸發，Player 8d5d512）**：貼圖實證——**dust（FX_TEX_Dust_B，×4.0 HDR）＝圓形小白點**（亮核+光暈、7-48 螢幕 px、0.7-1.5s、微漂移）；**boke（Spine_boke_01 白盤 ×1.0／Spine_boke_04 暗軟圓 ×3.0）＝大柔焦圓**（speed=0 不動、alpha 曲線**雙閃爍** 0→1→0→1→0、life 6-10s、位置在畫面四緣）。**boke 尺寸 bug 已修**：psLocal 乘數 knob＋徑向剖面法對拍校準＝**×400**（遊戲 144px vs 我們 450×時 162px → 450×144/162；套用後回測 186px 在遊戲 130-200 帶內）；**套用範圍＝已校準結構家族（scalingMode=1 且 netScale=0.01 且 selfScale=1，44 顆 boke）**——跨廳鏈結構不統一（boke 有 100+ 種 (mode,netScale,selfScale,fullNet) 組合且 startSize 與 fullNet 無反比關係，「×fullNet 全局規則」被資料否證），其他結構等各自遊戲證據再用 psLocal 校準。intro 同結構 intro_boke 一併修活。

**×400 三 subagent 審計（2026-10-25，用戶挑戰「數值是量還是猜？請在遊戲資料堆找證據、善用 subagent」）**——**裁定：×400 是量的（A/B 校準）＋獨立重現＋範圍雙向證據；機制在引擎 native 層（BA 的 Unity 2021.3.56f2 build 的 Local 實作與官方文件不符），封閉源碼不可達**：
- **Agent A（原始 typetree/shader 全審計，tmp-work/sub_a/REPORT.md）**：1952 葉欄位 diff（214 異逐一檢視）——無任何序列化欄位提供 ~400×；四顆系統同一顆 shader（DSFX/FX_SHADER_Additive_0）、Billboard、MaxParticleSize=0.5（clamp≤762 spine px 非乘數）、無 PrefabInstance override、timeline 無 scale 曲線、無 mesh；**否定性證明：f(transform scale) 要 f(100,100)≈100（dust/Star 控制組）就不可能 f(1,1)≈400-600（boke）→ scalingMode 本身惰性，模式判定不是答案**。
- **Agent B（il2cpp 全呼叫圖，tmp-work/sub_b/REPORT.md）**：`Transform.set_localScale` 295 條 BL 逐一核對無大廳粒子路徑；**`ParticleSystem.set_startSize`/`set_startSizeMultiplier` 全 binary 零呼叫者**；SpineDragIK＝摸頭拖拽（僅 localPosition）；RenderConfigLoader＝相機配置零 transform 寫入；UIManualScaleByAspect＝寬窄屏 ≤×1.15 且 16:9 no-op；Q1「無人驅動」由 grep 升級為呼叫圖級證據維持。附 Frida 實機驗證方案（§6）。
- **Agent C（10-24 兩段新錄影交叉驗證，tmp-work/sub_c/REPORT.md）**：兩段都是 Hanako（跨廳推廣無素材，誠實標記）；**×400 在新取樣幾何（1040 vs 1046）獨立重現 M_eff≈400±50**；**關鍵：同廳 Star/dust（Hierarchy 系）實測吻合文件語意 ×fullNet=100**（星 18-85px vs 預測 34-103✓、塵 8-35px vs 7-48✓；誤用 ×400 星應 137-411px 無）→ **×400 專屬 Local 家族**，獨立驗證 app.js `localCal` 條件切法。
- **殘餘開放**：機制兩候選未判別——H1 視口分數解讀（startSize×MaxParticleSize 0.5×視口高 1525 spine px≈×762，同數量級）vs H2 亞像素 HDR 點+Bloom 暈圈；判別實驗＝「直徑是否隨 startSize roll 變化」（H1 3.3× 分散／H2 常量），需更長錄影。方法論：用戶要求數值主張必須能在資料堆找到出處——找到「資料無此值＋程式無此路徑」本身即為有效結論（乘數在引擎層），不要硬編理由。

**錄影對比輪＋TwoGradients 全庫級修復（2026-10-25，用戶「有是有了，但非常奇怪。與遊戲有很大的差異」→「請錄影、看動畫比對」→ AskUserQuestion 三項全選 boke/✦/塵埃 → 共同機制搜索，Player 90fac80＋Assets d624f2a）**：
- **先排除再命中**：並排影片（ffmpeg hstack 左 app 右遊戲）＋量化——**框選縮放比=1.000±1%**（多尺度模板匹配雙特徵：眼睛 corr 0.980@1.000、蝴蝶結 0.979@1.010；目視「遊戲比較 zoom」是字母框 padding 錯覺）、**色調相同**（全圖中位亮度 211 vs 212、天空/陽傘區域差 <2——「偏亮」是 mp4 編碼假象）；Hanako volumes **無 Bloom**（僅 ColorAdjustments/DoF/ChromaticAberration/PaniniProjection/LiftGammaGain）；粒子 sorting fudge boke=0/Star=1/intro_fx_3=-2（vs 角色相對序未考證）。
- **根因＝ColorModule minMaxState=3（TwoGradients）**：每顆粒子以出生時固定隨數 u 在 min/max 兩條梯度間插值（ParticleSystemStructs.cs Evaluate：Lerp(min.Evaluate(t), max.Evaluate(t), rnd)）。舊 dump 坍縮成 mode='gradient'、引擎只讀 max＝**全部粒子同一份明滅節奏＝機械感**。實證：**boke max=雙閃爍（0→1→0→1→0）vs min=單長閃＋回光（0→1→0.624→0.808→0）；dust max=單閃 vs min=三連閃（0.197/0.365/0.55/0.682/0.829）**。**全庫 3951/5327（74%）系統是 TwoGradients＝全庫級保真度 bug**。
- 修：dump `mmg()` state 3 獨立標 `mode='two-gradients'`（275 廳全量重 dump，waterMesh 經查 git HEAD 早已是 false 非本輪遺失）＋引擎 `colAlphaAt/colRgbAt`（min/max×u 插值）＋spawnParticle 存 per-particle `gradU`。修後錄影：boke 明滅花樣多樣化、塵埃 1-3 連閃——質感對上。**Star 仍封鎖（starOk=1），TwoGradients 修後已再請求目視核可**。
- **枚舉陷阱**：MinMaxGradient state 2＝TwoColors（非 TwoGradients！正序 0=Color/1=Gradient/2=TwoColors/3=TwoGradients/4=RandomColor）——startColor state 2 走 two-constants 是正確的（虛驚一次；§4 源碼引用為準）。
- 附帶：用戶自己加了 pixi unsafe-eval polyfill（CSP 無 'unsafe-eval' 時 WebGLRenderer 拒啟動），e4809c3 分開提交。

**simulationSpeed＋prewarm 修復（2026-10-25，用戶問「dust 會一直在各個地方閃爍，真的正常嗎？」——第五連中，Player 604a89f／Assets 6805559）**：不正常——`ParticleSystem.simulationSpeed=0.3`（dust 模擬時鐘 0.3 倍：實效發射 3/s、生命 3.7s、明滅慢 3.3 倍；資料直讀預測 ~40 明滅/s vs 遊戲實測 ~8/s 差 5 倍）。全庫 32 種速度值（0.01~5.0），**超過一半系統非 1.0×**（0.5×2229 顆、0.15×463、0.2×277）＝先前整庫節奏大半是錯的。`prewarm=True`（dust/Star/boke 全是）＝遊戲第一幀滿編，我們從零累積。修：dump 增欄位＋引擎 sdt=dt×speed＋prewarm 穩態預填。修後錄影：塵埃稀疏慵懶、boke 柔和、✦ 含蓄——與遊戲克制感一致。**用戶五連中全記錄（boke 行為→✦ 太搶眼→塵埃亮度→塵埃節奏，加 ⑱ 前的 boke 觀察）全部命中 dump 轉換器/引擎的資料錯誤——用戶的眼睛是整個流程最可靠的驗收儀器，有異議優先深挖。**

**全域審計輪（2026-10-25，用戶：「我們的系統還是有這麼多疏漏。再把所有可能有漏的地方，派 subagent 通通掃過一次」）**：掃出 HIGH 四項（audit_master/REPORT.md，default 記憶 ㉑）。**用戶隨即令「Fix!」→ A-E 全修（Player 508b67b＋e7ef929、Assets ea5e4ad）**：A=UV 幀動畫（dump 鍵名 TextureSheetAnimationModule→UVModule 錯，1618 系統整張 2×2 圖集當單幀+無幀循環；引擎 frameTexture grid 切幀）；B=HDR 疊加繪製（Math.min(255) clip 讓 dust ×4 變硬白點+亮度剩 ×1；均勻色不烘焙改 k=floor+frac 層疊加）；C=VelocityModule 漂移（2141 系統非零）；D=非 Box 形狀（1311 系統：Cone/Circle 取圓、Edge 線段、shape m_Position/m_Rotation）；E=looping=False 一次性＋rotationOL＋prewarm 非循環停用。**修後驗證現形第六 bug：scalingMode=2（Shape 模式）**——airi 花瓣（mode2）被當 Hierarchy 乘 fullNet=217（尺寸×217、雲寬±677px、粒子飛到 7342px 螢幕外）→ 依 §1 語意拆 sizeMul/shapeMul/velMul 三乘數（mode2：size/vel ×1、shape ×selfScale）。修後：airi 花瓣小瓣飄移＋幀動畫、hanako dust 柔和＋boke 緩沉。

**第二輪挖（2026-10-25，用戶：「挖太扯了，越掃越多 bug！不過越來越接近遊戲了。再繼續深挖！翻出更多的錯誤並修掉，直到完美！」——持續挖 bug 的常設指令，Player dcb7fc4／Assets b1c12e3）**：①**Bursts 爆發發射＝最大顆**：3609 系統（58%）有 burst、引擎零實作；**438 顆純爆發系統（rate=0）全靠無限循環 burst 發射（airi 櫻花/SUN_Flare 舊版一顆都不發）**；count 語意同 MinMaxCurve（state 0 真值=scalar=1，minScalar=30 死欄位——boke 每 loop 補 1 非 30）；cycles=0 無限（每 repeat 模擬秒）vs ≥1 每 loop t 時一次。②ForceModule 564 系統常量力（hanako Star fx=−0.5）。③startSpeed Cone 半角徑向投影。④mmcAt two-curves（state 2）。⑤材質解析器加 `_Tex_Main`（自訂 shader——Akari FX_Light/start_* 解出 Spine_J_Zunko_Light，補抽 75 張貼圖）。⑥waterMesh 自 dbf7286 git 版找回（dump 水段一直是 stub；758d6a5 重 dump 未合併丟失——重 dump 覆寫前必須逐鍵保留舊版有而新版缺的資料，本教訓第二次發生）。驗證：airi 櫻花爆發發射＋幀動畫（第一次真正活了）、hanako boke 週期補粒。

**第三輪挖：後製 LGG/Panini 真值層（Player 35f8f5c／Assets 2e94b59）**：新 `lobby_post_components.json`（270 profile：LiftGammaGain 92 廳非 identity gain——kayoko 真實冷色調 (0.926,0.852,1.0)、29 gamma、9 lift；Panini active=0 有 72 廳）＋`extract_post_components.py`。**CA 結案不動**：legacy ch=資料 intensity×0.05（hanako/kayoko/airi 三廳換算逐字吻合＝同源）。**LGG 與 legacy g 零重疊**（145 legacy 廳 ↔ 非 identity LGG 廳互斥）＝並存不雙套。**首修只接 chain 路徑→實測 Δ 方向反了（airi 應 B−3% 卻 +1.5%）抓包→補 legacy 路徑**；修後 Δ% 與線性域×sRGB 編碼預期精確吻合（B −0.92%≈linear −2.9%）；`lgg=0` 診斷開關。同輪：startDelay 閘門（93 系統）、startColor state-4（RandomColor 35 系統）→two-constants 近似、**死系統結案**（14 顆 rate=0 無 burst＝EmissionModule.enabled=False，遊戲本來休眠，行為正確）。

**Airi 巨圓事件三層根因鏈（2026-10-25，用戶截圖「看看。這不對勁吧？」→ 兩次裁定，三個 commit 全結案）**：
- **第一層 goActive（Player afc6bb5／Assets bde1cc0）**：GO `active=False` 引擎零檢查——airi `particle_Idle_00/01/02` 等全庫 **106 顆幽靈系統**被渲染（dump 加 goActive 欄位＋引擎跳過）。
- **第二層 world3d（Player 06e256b／Assets 5e80c4d，本日最深修正）**：**dump 的 2D world=[x,y] 忽略 GO 旋轉**——airi 的粒子鏈掛 `All_Layer` **Z+90°**（spine-core 證實骨骼 runtime 90°＝序列化值即 idle 持值）＋`particle` 父 GO **−90°X＋非均勻縮放 (2.17,0.005,2.17)**（子節點 local Z＝世界高度、local X＝水平）→ 整族粒子位置全錯（boke_R_3(3) 真位置畫面外左上，2D 映射放畫面內）。修：dump `compose_chain` **四元數累積**全祖先 (pos,rot,scale)→`world3d=[x,y,z]`（米制 rel root GO）＋sizeWorld；引擎位置=world3d×100×kz、尺寸×kz（透視 kz=12000/(12000−z×100)，D=120m 來自 fitScene 反解 2800=23.33D）。**全庫旋轉普查：All_Layer 每廳不同（hanako identity／airi Z90／kayoko Z−40°／yuuka identity）＝全庫級修正**；hanako 無旋轉鏈 world3d≡world 逐位相同（迴歸保證）。**教訓：2D 座標映射只在無旋轉鏈成立；掛骨架下的 GO 必須完整 3D 累積**。
- **第三層 透明佇列遮擋（Player f56a667）**：用戶二次裁定「**Airi 大廳根本沒有任何巨圓**」→ 本體實機影片 idle 幀確認零巨圓 → boke 系統在遊戲是活的（play/em/loop/prewarm 全 True），但 **DSFX Forward pass ZTest=0（無逐像素深度）→ 遮擋純靠 Unity 透明佇列 back-to-front 距離排序**：z=−0.9m 的圓先畫、角色 mesh 後畫蓋住；輪廓外＝白桌，加法白圓疊白底不可見 → 遊戲視覺＝零巨圓。修：`particleBehind` 宿主（spine 前一個 sibling、每幀複製**前景層局部變換含 bone-follow**——不是複製 spine，否則 intro 期位移不一致），world3d z<−0.05m 分層到背後；hanako 全系統 z≈0 迴歸安全。修後 airi 零巨圓與實機逐幀一致。
- **教訓（已讓用戶抓包兩次）**：①**仲裁影片必須同變體**（Airi 本體 ≠ Airi (Band)——第一次誤抓 Band 版被用戶罵「幹你是白癡」；Band 版巨圓是真的、本體版是零，同名的變體大廳美術完全不同）；②**加法粒子「有渲染」≠「看得見」**——遮擋排序＋背景亮度都會讓它隱形；「遊戲沒有 X」要先分辨 X 是「沒啟動」還是「啟動但被排序/亮度隱形」，修法完全不同。
- **第四層 behind 層變換組合 bug（Player 6385b27，用戶回報「Start_Idle 期還有巨圓；idle 巨圓剩視窗頂部」）**：f56a667 的 `particleBehind` 只複製前景層**局部**變換，但它是 spine 的 sibling（父=layerRoot）——漏掉 spine 的 0.6857 縮放與 (960,1162.7) 原點 → 背後層系統以全尺寸渲染在原始 spine 座標（boke_R_3(4) 容器世界 (80,−415) 應為 (1014,878)；xform_probe 實證 vs 手算）。修：`behind.worldTransform = spine ∘ layer`（pos=spine.pos+layer.pos×spine.scale、scale 相乘、rotation 相加）；修後容器精確 (1014.6,877.9) 與手算逐位吻合、40s intro+idle 錄影兩階段零巨圓。**教訓：新增「同變換 sibling 層」必須組合父級變換，只 copyFrom 局部值是經典錯誤；驗證法＝getGlobalPosition 對照手算世界值**。當日累計 25 項修復（兩 repo 20+ commits）。

**頂部殘留巨圓（2026-10-25 深夜 PAUSE 段）——已於 2026-10-26 三段結案（見下）**：6385b27 後殘留＝**boke_R_3(3)（z=+1.5 前景層）**——容器 y≈−142、半徑 ≤150px，在 1046 高視窗只露 8px 邊，但用戶較高的視窗會露出半圓。已排除：①壓扁條紋理論**否證**（numpy 四元數鏈算 lossy＝(217,217,0.5)——billboard 是圓 ×217 非條紋；注意自己手推旋轉順序曾算錯，trust numpy）；②遊戲 1080p 影片頂部確認無圓形結構（只有樹葉斑）。

**巨圓三段最終結案（2026-10-26，Player 07c29c2→f06f11f／Assets 837f077→186b51d）**：
- **①位置＝上緣外真值**：scipy 獨立重算 airi 鏈（All_Layer Z+90°∘particle −90°X 非均勻∘boke 自身 120°）三位小數吻合 world3d——**關鍵是 boke 四元數 w=−0.5**（dump vec3 helper 丟 w 時猜錯符號會得完全不同的軸向）。
- **②activation 語意修正**：Recorded 取樣域=[0,dur)，**clip 邊界 key 永不取樣**；**clip 後 GO 回 prefab 預設**（m_IsActive binding）；boke_R_3 prefab active=True → idle 其實活著。窗=[0,6.9)∪clip 後∞。
- **③不可見真正機制＝vAxes**：velocityOL/shape 是 GO 空間向量，經鏈後 **GO y=深度軸（螢幕零投影）**——引擎舊 2D 假設把深度速度畫成向下漂＝巨圓飄進畫面的真凶。dump 端 `vAxes`（GO 軸 quat_rot(R_net, axis×s3) 的 xy 投影；**s3×100≡fullNet** 恆等式）＋引擎 goVec（mode0 原始軸×100×kz、mode1/2 正規化軸×velMul）；velocityOL/forceOL 補 z 分量。修後：樣本 y=±9px（原 ±165 錯散）、intro 上緣 +22.6 亮度差柔光帶（窗內）、idle 消失 ✓。**副產物：全庫方向真值**——hanako dust_02 自身 Z−66°／boke_L_2 23°／dust_00 +38°（夜班 transform_hazards 名單非全量、漏列這些）。
- 教訓收束：三時代矛盾（2022 影片/2025 資料/v1.93 遊戲）的解答是「三者都對但語意層不同」——影片 idle 無圓✓（窗關）、資料 boke 活著✓（窗語意）、視覺不可見✓（深度軸+亮背景加法，夜班公式4 同結論）。

**Star 解禁＋實驗性分頁（2026-10-26，用戶「我勉強核可」＋「設定裡新增實驗性分頁，讓使用者決定是否啟用特殊效果，預設關閉」；Player e19fcf1）**：設定新增「實驗性」分頁（setTabExp、i18n×五語）——「特殊效果（環境粒子）」checkbox，`localStorage ba_particles` 預設關、切換即時 init/teardown 當前大廳（免重啟）；`particlesFxEnabled()` 統一 gate（initLobbyParticles 開頭；URL `fx=1/0` 強制覆寫供 probe）。**刪 PARTICLE_BLOCKED/starOk 個別封鎖——Star 與其他粒子統一由本開關管理**。實測：預設關✓／開啟 hanako=13 系統（Star=7 含 intro 份）✓／UI click 即時 teardown✓／面板開啟 sync checkbox✓。**部署哲學更新：粒子層整體從「預設開」改為「實驗性 opt-in」——用戶「勉強核可」＝可以上架，但預設保持關閉**。

---

## 第二輪逐行審計（2026-10-26，用戶：「把特殊效果系統的每行程式碼都質疑，找出裡面的 bug」）

完整報告＝`BA-MemorialLobby-Player/docs/particles-audit-2026-10-26.md`（本節為記憶摘要）。方法＝資料面（277 廳 raw typetree 6236 顆 vs 產品檔 5335 顆做差集與欄位普查）＋程式面逐行質疑＋新增實跑探針。**本輪所有改動尚未 commit**（Player：`renderer/app.js`、`tests/particles_probe_main.js`、`AGENTS.md`、`docs/memory/`、`docs/particles-audit-2026-10-26.md`；Assets：`scripts/dump_lobby_particles.py`、`data/lobby_particles.json`、`scripts/verify_dump_parity.py`、`scripts/audit_particles_gaps.py`）。

**資料面漏讀／錯讀（最嚴重：幾何全庫失真）**：
- **`shape.radius`/`shape.angle` 讀錯鍵名**：舊碼讀 `m_Radius`/`m_Angle`，此 Unity 版本序列化鍵是 **`radius`（ValueCurve 物件，值在 `.value`）** 與 **`angle`（純 float）**→讀不到吃預設值。證據（修前產品檔）：全 **5335 顆 radius 全 = 1.0、angle 全 = 25.0**（設計者不可能把 288 錐／86 圓／26 球設成同值）。修後：radius≠1 902 顆、angle≠25 1120 顆、arc≠360 534 顆、thickness≠0 3187 顆。→ 影響圓/錐/球雲半徑、錐張角、`startSpeed` 徑向展開。教訓：**「全庫同一常數」是鍵名錯讀的指紋**，先懷疑 dump 再看語意。
- **VelocityModule 只讀 x/y/z**：`orbitalX/Y/Z`（enabled 且非零 **3042 顆**）、`radial`（**1049 顆**）、`speedModifier` 全沒進產品檔。`hanako dust_02/dust_00`（**已驗收廳**）實例：orbital ±2/±4、radial 0.5，而 `startSpeed` 只有 0.01–0.2 → **遊戲裡 dust 的運動幾乎全靠這兩項，我們過去把 dust 畫成近乎靜止**。`speedModifier`：boke 家族＝0（原地明滅），舊版沒讀＝粒子照樣漂。
- **ClampVelocityModule 整組未讀**：**1002 顆 enabled**（limit=1.0 全部、dampen 0.3/0.5/0.9/1.0、drag 多為 0）→ 這是「引擎畫得比遊戲快」的直接來源。
- 本輪補進資料面：`shape.enabled`（模組關＝從原點發射；產品內 **344 顆**）、`arc`/`length`/`donutRadius`/`boxThickness`/`shape.pos.z`、`emissionRateCurve`、`radiusThickness`、`startSizeY/Z`、`rot3D`。舊「901 顆缺口」以 `scripts/audit_particles_gaps.py` 歸因為**無 PSR/材質**（遊戲也不渲染）＝**沒有真正的漏作**。
- **重 dump 對等性證明** `scripts/verify_dump_parity.py`：277 廳/5335 顆集合一致、**既有欄位真實值變更 = 0**（856,765 處相同；106,836 處為新欄位/新值）＝新資料是舊資料的**純超集**。

**程式面 12 個 bug（逐行質疑抓到）**：①`rotOLAt` 把 rotationOverLifetime 當「每生命週期」乘 t 且 state 1/2 回 0——序列化值是 **rad/秒**（0.174533=10°、17.453293=1000°）→ 改 `v(t)×已活秒數`＋curve 走 `mmcAt`；②首幀 `sp.position.set(ox,-oy)` 再翻一次 y（`goVec` 已翻）＝與後續幀差 2·oy；③生命週期 Curve 態一律傳 `t=0`＝永遠取第一鍵→出生時 `Evaluate(random01)`；④貼圖快取 key 不含 matColor/uvTiles＋teardown 沒清 frame 貼圖；⑤`teardownLobbyParticles` 只拆前景層（`particleBehind` 留在 spine.parent 累積）；⑥前後層分層只用 z<−0.05 猜＋空系統時 destroy 後仍被引用→改讀 PSR `m_SortingOrder`；⑦自身 GO inactive 一律跳過（437 顆有 activation 窗的系統＝遊戲 intro 會出現）→自身/祖先 inactive 但有窗以窗為準（`ancInactive` 509 顆幽靈不畫）；⑧`prewarmRefill` 貼圖未就緒時 `sys.parts[len-1]` 抓到**既有粒子**並把它的 age 重抽 n 次→改比較 spawn 前後長度；⑨`emissionRate` 直吃 scalar，two-constants 的 scalar 是**上限值**→永遠以最大速率發射（`emissionRateOf()`）；⑩`sizeOverLifetime` TwoCurves 每幀用 `sys.rng` 重抽＝尺寸抖動→用出生固定隨數；⑪`_Color` 全黑時 `k=1`＝畫成純白（加法下應完全不可見）→`k<=0` 不生成；⑫粒子速度在**螢幕空間**累加 → 改 **GO 空間積分＋每幀投影**（`sysAxes`/`goProj`；線性映射下與舊式等價＝零回歸）。

**新增實作（原本完全沒有）**：orbital（**寫成速度貢獻**才受 LimitVelocity 夾限——寫成位置旋轉會讓 `hanako dust_02` 跑到 3.6 單位/秒，超過遊戲 `limit=1`；改速度後實測 1.0 ✓）、radial、speedModifier、ClampVelocity（dampen>0 以夾限近似；Unity 是「每次超過減少的比例」，60fps 差 <100ms）、**`startSpeed` 沿本地 +Z**（舊版只在 GO z 恰為深度軸時成立）、radiusThickness 殼發射（等面積取樣）、arc 部分弧、`shape.enabled=false`→原點。

**軸模型自洽閘門（重要的自我保護）**：`sysAxes()` 檢查 `|vAxes|max×100 ≈ fullNet`（速度軸與位置軸同尺度）。**hanako/airi 主粒子鏈成立，全庫 648 顆（12%）不成立**（例：`airi Cherryblossom_01` 3203 vs 194 = 16.5×；`akane dust_1` 92.25 vs 1 = 92×；`akari Star_T_004` 293 vs 2.93 = 100×）。不自洽者**一律不套新速度語意**（維持既有行為＝零回歸），init 日誌印「軸模型不自洽=N」（airi=3、hanako=0）。**下一個必須定案的問題**：(a) 某些 prefab 軸尺度真的差 16–100 倍（那位置投影也要改）還是 (b) `dump_lobby_particles.py` 的 `compose_chain` 在這些 prefab 抓錯父層。

**驗證（可重跑，2026-10-26 深夜實測）**：既有單元測試 `DISPLAY=:0 ./node_modules/.bin/electron tests/unit_main.js`＝**pass=15 fail=1**（唯一紅燈 T11-pagebake-uv＝**本輪之前既有**，與粒子層無關）；新增 `tests/particles_probe_main.js`（`LOBBY=… WAIT_S=…`；**給粒子穩定 id** 才能量同一粒子而非質心）＝**PASS**、console 錯誤 0：hanako 13 系統（Star=7 boke=4 dust=2、軸不自洽 0）最大 **139px/s**（dust_02；其餘 boke 123–127px/s）；airi 9 系統（軸不自洽 3）最大 **77px/s**。旋鈕：`velmod=0` 關閉本輪新速度語意（A/B 回舊行為）、`orbMul`/`radMul` 強度仲裁。

**結論**：資料面已對齊（錯讀已修＋有對等性證明）、運動面已補齊（過去「粒子幾乎不動」的主因已解）、**軸尺度模型（648 顆）未定案**→ 全庫視覺一致性還不能宣稱，因此**維持設定→實驗性分頁預設關閉**（`ba_particles`）。**下一輪的第一件事＝軸尺度模型定案**（決定它是資料鏈 bug 還是真尺度差）。

---

## 第三輪：軸尺度模型定案（2026-10-27，用戶：「定案軸尺度模型，然後再驗證其他的地方」）

**裁決：全庫幾何改「px 幀」——1 單位 = 100/A px（A＝錨點→prefab 根的 scale 積；全庫多數 A=100 ⇒ 1 單位 = 1 px）。**

- **根因（第二輪遺留的 648 顆不自洽）**：舊 dump 的鏈組合「**停在 root GO 且必須在原點**」＋14 跳上限，vAxes 只積 node→停點；引擎端再硬乘 100（`PARTICLE_M2E`）。在「鏈停在錨點」的廳兩者恰好互消（所以 hanako/airi 主鏈看起來是對的），但三種情況混進/漏掉 ×100：①**FX 群不掛骨骼根下**（舊鏈漏了 home GO ×100）②root 不在原點（停點判準失效）③鏈 >14 跳。結果全庫 **560 顆系統差 100 倍**（airi `FX_LobbyAiri_Cherryblossom_01` 16.5×、akane `dust_1` 92×、akari `Star_T_004` 100×）。
- **dump 端改寫**（`scripts/dump_lobby_particles.py`）：node 與 anchor **各自走完整鏈到 prefab 根**（四元數 TRS 合成、上限 32 跳、`chainTrunc` 旗標），逐分量 ×100/A → `world3d`/`vAxes`/`axLen` 全部是 **px**；新增 `pxu = 100/A_x`（A≠100 的 8 廳：ch0180/0182/0204/0205/0232/chinatsu/momiji = 0.8696（A=115）、hanae = 1.6129（A=62），其餘 = 1）；並**轉回錨點幀**（ρ⁻¹＝anchor 鏈旋轉共軛）——app 的容器掛在骨骼世界變換下，prefab 幀的東西必須轉回。單位推導：SkeletonUtilityBone 的 localPosition = 骨骼 px × SkeletonData.scale 0.01 ⇒ 錨點空間 1 單位 = 100 px；home GO ×100 ⇒ prefab 根空間 1 單位 = 100/A px。
- **引擎端**（`renderer/app.js`）：**移除 `PARTICLE_M2E`（×100）**；mode0 尺寸/形狀/速度 = `fullNet × pxu × kz`；`vAxes` 直接用（mode1/2 只取方向、大小由 selfScale/PSLOCAL 決定）；**舊「軸不自洽閘門 axOk」退場**——改成 `zSane`（`axLen` 的 z 軸離群安全閥：只擋 `startSpeed` 沿本地 +Z 的單軸離群，airi 櫻花三顆；orbital/radial/ClampVelocity 照套）。

**驗證（可重跑，本輪實測）**：

- `python3 scripts/verify_axis_frame.py data/lobby_particles.json.bak-2026-10-27 data/lobby_particles.json`：277/277 廳、5335/5335 顆、**不變量違反 0、鏈截斷 0**、框架比例偏差 max 5.97% / mean 0.012%、框架關係全落在合法類別（×100 類 4622、×pxu 類 713），**非預期 0**。
- `python3 scripts/verify_dump_parity.py data/lobby_particles.json.bak-2026-10-27 data/lobby_particles.json`：相同值 920,049、預期變更 69,119、**非預期差異 0**（OK）。**注意**：`bak-2026-10-26` 是**不同廳清單**（275 廳——`*_multilobbyspine_home` 4 鍵已不存在、6 個新鍵）⇒ 只能當歷史備份，**不能當 parity 基準**（拿它比會出現 288,033 筆假差異）。
- Player 探針（`LOBBY=Hanako_home,Airi_home DISPLAY=:0 WAIT_S=60 electron tests/particles_probe_main.js`）：**PASS、console 錯誤 0**。hanako 13 系統（Star=7 boke=4 dust=2）live 25/60、同粒子配對最大 **142 px/s**（dust_00；boke 四顆 126）；airi 9 系統 live 6/27、最大 **77 px/s**（Cherryblossom_00）＝與定案前（139/77）**逐位同級＝零視覺回歸**；airi z 軸離群 3（安全閥如預期）。
- 單元測試：`pass=15 fail=1`（唯一紅燈 T11-pagebake-uv＝本輪之前既有，與粒子層無關）。
- 資料面完整性（新 dump 全 5335 顆）：world/world3d/vAxes/axLen **非有限值 0**、`axLen>0 但投影軸全零` **0**、`world ≡ world3d.xy` **0 例外**、`|world3d.xy| > 8000px` 只有 1 顆（ch0287 `Dust_02_F` 8007）⇒ 無 ×100 殘留。

**其他查證（同輪）**：`velocityOL.worldSpace=True` **2112 顆**／`forceOL.worldSpace=True` 555 顆——世界空間語意仍未區分（現行一律當 GO 空間投影，§4 待辦）。產品檔 **83 顆**無 rate/burst 且非 intro，其中 **80 顆連 SubModule/rateOverDistance/Trail 都沒有**——抽樣 airi `particle`/`particle_start` 的 raw typetree：`SubModule/subEmitters` 存在但 **emitter m_PathID=0（null 引用）**、timeline 無粒子軌 ⇒ 判定 **prefab 惰性殘留（遊戲同樣不發）＝不是引擎漏作**；另 3 顆 `playOnAwake=False`。

**待辦（尚未定案）**：`worldSpace` 語意（2112/555）、`startSizeY/Z`・`rot3D`（3D 尺寸/旋轉）、`alignToDirection` 等朝向模組、SubModule 真正有引用者、`autoRandomSeed=False`（決定性 RNG）、水層 `screen_map`。**「離開實驗性」判準**：軸尺度（第二輪 §6 認定的最後硬障礙）已解除，剩餘項都是「顆數少且有對照證據」或「需要實機錄影仲裁」——預設是否解禁**交用戶目視驗收決定**（`ba_particles` 目前仍預設關）。

---

## 第四輪：模組補完（2026-10-27，用戶：「請把剩餘未實作的部分實作完成」）

**結果：第二輪 §4 的「未實作」清單全部收束（實作 16 項、裁定 no-op 5 項、留下需新資料者 5 項）。**

- **資料端（`scripts/dump_lobby_particles.py`）新增 9 家族**：`dirMod`（ShapeModule 的 alignToDirection／randomDirectionAmount／sphericalDirectionAmount／randomPositionAmount——舊版連讀都沒讀，第二輪審計的 39/23/9 顆在這裡不是在 InitialModule）、`trail`（17 顆，全部 ch0172_home `Oil_0x`）、`colorBySpeed`（2 顆 ch0318）、`subEmitters`（35 顆，raw 36 條有效引用**全是 type 0 birth**）、`autoRandomSeed`/`randomSeed`、`useUnscaledTime`、`moveWithTransform`、`customEmitterVelocity`、以及 `velocityOL`/`forceOL` 的 **`wRot`**（世界軸→node 本地轉框）。
- **世界空間語意裁定（關鍵）**：`wRot`＝三個世界軸在 node 本地的分量（`v_local = rot3⁻¹·v_world`），引擎 `worldToLocal()` 逐粒子套用（orbital 同軸轉換）。**只轉軸、不轉量綱**——Local 系量綱已由 hanako/airi 目視驗收（dust 1 單位/秒≈100px/s、boke vy=−0.05≈20px/s）；「世界單位」讀法（1 世界單位 = 400px，FORMULAS §1）會讓 izuna boke 1.5→600px/s、airi particle_Idle 20→8000px/s，與驗收過的 Local 行為及 ClampVelocity 矛盾。方向修正量：1935 顆 xy 非零者 1520 顆 >5°、1178 顆 >30°（中位 43°）＝boke 家族「下沉 vs 上飄」的符號級修正。`forceOL` 555 顆世界空間力 **x=y=z 全零**＝本輪無實際影響。
- **引擎新增語意**：worldSpace 軸轉換（2112）、size3D 逐軸尺寸（174）、rotation3D |cos| 壓扁（203，`rot3d=0` 可關——airi 花瓣是全庫唯一已驗收廳的可見變化）、alignToDirection（39）、randomDirection／sphericalDirection（23/9）、randomPosition（127，語意未證實）、ringBuffer=2 回收最舊（23）、ColorBySpeed（2）、rateOverDistance（12）、birth 子發射器（35，emitProbability＋properties 位元 2/4）、Trail 緞帶（17，逐段旋轉精靈近似）、決定性 RNG（`sysRng()` = mulberry32(fnv1a(path_id)^randomSeed)；4891 顆）、BoxShell/BoxEdge 殼/邊取樣（14）、cone.length 錐體積取樣（1092）、重力曲線（93）、startColor 梯度態（21）、randomizeRotationDirection（1）。
- **no-op 裁定（有依據）**：`CustomDataModule` 244 顆＝無渲染消費者；`useUnscaledTime` 2 顆＝引擎無 timeScale；`cullingMode`（130 顆 mode 3）＝我們永遠模擬＝等價；`emitterVelocityMode=1` 147 顆＝需 Rigidbody（本站無、customEmitterVelocity 全零）；`moveWithTransform` 50 顆＝語意未定（2021 已無此 API、typetree 無 simulationSpace；「False＝世界模擬空間」會與已驗收的容器跟隨矛盾）⇒ 需發射器明顯移動的錄影。
- **驗證（實跑）**：重 dump 277 廳/5335 系統（17.2MB）；parity 相同 989,168／預期 84,491／**非預期 0**；**幾何 11 欄逐值 0 變動**（故軸不變量沿用第三輪證明）；單元測試 15/1（T11 既有）；探針全 PASS、console 0：hanako 128px/s（dust_02）、airi 41–77px/s、CH0334（43 系統/23 錐/4 重力曲線）、Hoshino（16 錐，泡泡源 432–1049px/s）、Koharu（startColor 梯度 2）、Akari、CH0347（82 系統/68 worldSpace）、Ibuki。
- **限制**：trail／ColorBySpeed／SubModule 只在 ch0172／ch0318，**本機 Player 資產只帶 26 廳**（載入後停在上一廳）⇒ 這三項只有資料＋程式面證據，目視驗收要等資產齊備（`trail=0`/`sub=0` 可先關）。
- **仍未實作（需新資料）**：`renderMode`≠0 300 顆（Mesh 268／Stretched 22／None 10；缺 PSR `m_LengthScale`/`m_VelocityScale`/`m_CameraVelocityScale` 與 mesh 資產）、`m_SortingFudge` 841、`SizeModule` separateAxes 81、`frameOverTime` 非曲線 191、`shape.m_Texture`/`placementMode` 4。

---

## 第五輪：夜班 3 驗貨＋PSR 資料面＋Stretched billboard（2026-10-28）

**夜班 3 只交了任務 1＋3**（`~/BA-Agent-Output3/`：PSR_FORMULAS.md、FORMULAS2.md 與兩份 REPORT）；任務 2／4／5／6 目錄全空（沒有 renderer_extra、mesh、lobbypacks、poststack）。

**夜班 1 結論（已抽核）**：Stretch＝`len=size×LengthScale×scale + speed×VelocityScale×scale`（0xabe138 `fadd`，加法）；本庫 22 顆 **VelocityScale/CameraVelocityScale 全 0**＝`len=size×LengthScale`、負值反向、軸＝速度；FreeformStretching 全庫 false＝死碼。Mesh：alignment Local 201／View 67、pivot=bounds×pivot、normalDirection=cos(nd×90°)；2D 建議 bounds quad。夾限：min/maxParticleSize 是 viewport 比例，min 全 0＝無作用、max 預設 0.5（5237 顆）＝半 viewport。排序：per-particle 鍵不含 fudge；**sortMode=4 的 17 顆恰是 ch0172 全部 trail**；fudge 是 runtime 活欄位（node+0x108，0x93e850 複製）但 node 排序鍵消費點未定位（UNRESOLVED#2），方向只能由 fireworks −50000 推定「越大越後」——**不實作猜測符號**。Trail：17 顆全同構（Stretch/ribbon1/dieWith=true/ratio1/widthOverTrail 0.5）；白天近似幾何量正確，缺 V 沿整條 0→1 與 strip 接縫（拋光級）。

**夜班 3 任務 3 結論**：gravity 掛 sizeWorld（G=9.81 來源仍 UNRESOLVED）；`moveWithTransform` **不實作＝正確**（無 managed accessor、native 槽無讀者、跟隨由 L2W 基實現）；ringBuffer **mode1（12 顆）＝凍結直到替換，白天未實作**；rateOverDistance/colorBySpeed 定義吻合。

**重要勘誤（普查 vs 產品）**：夜班 census 的 6,236 顆 PSR 是「**整個 bundle 的 PSR**」計給每個廳（腳本按 root 名彙總，未按 prefab 走訪）——`*_multi_home` 各多 3 顆（5 廳＝15）＝同 bundle 第二個 prefab 變體；`None` 10 顆也不在產品 prefab。**產品真正的非 billboard 是 275 顆（Mesh 253＋Stretch 22）**，不是 300。往後顆數以產品檔為基準。

**本輪落地**：①dump 新增 `renderer` 整包（lengthScale/velocityScale/camVel/min,maxParticleSize/sortMode/alignment/meshDistribution/normalDirection/allowRoll/pivot/flip/mesh PPtr）＋`rendererPathId`，全量重 dump 277 廳/5335 系統，parity 相同 1,073,659／預期 133,375／**非預期 0**；②引擎實作 **Stretched billboard**（22 顆：len=size×lengthScale×sizeOL＋speed×velocityScale；軸＝螢幕速度方向、負值反向；`stretch=0` 可回退）；③驗證：單元 16/16、探針 Hanako PASS（127px/s，與前輪同級）、CH0334 PASS（43 系統、console 0）。`st_particle` 尺寸 5–15px×LengthScale 5＝25–75px 條。

**追加查證（同日下午，用戶要求先做不需夜班的項）**：
- **`ringBufferMode=1` 是 no-op**：12/12 都是 ch0334 `boost*`，burst 只發 **1 顆**、cap=100、looping=false → ring buffer 永不觸發；凍結語意在此庫沒有可觀察行為，不實作（硬寫反而讓單顆粒子卡在生命末端）。
- **Mesh 幾何已抽出**（`scripts/extract_mesh_aabb.py`＋`extract_mesh_geom.py`、`data/mesh_aabb.json`＋`data/mesh_geom.json`）：wide 掃 2,725 個 bundle＝**233/253 顆全解析、306/326 引用**；**50/50 個 mesh 的真頂點／UV／索引**（3,898 頂點、4,058 三角形），全部用頂點自算 AABB 對回 `m_LocalAABB`（誤差 < 5e-7）。**AABB 不能拿來畫 Mesh**：274 個引用只有 **7 個 quad**、66 個三角形、其餘線條／緞帶（42/68/102 頂點）——bounds quad 會把三角形和細線畫成方塊，**夜班報告的建議被推翻**。**渲染實作待量綱仲裁**：mesh 頂點 × 粒子 size 的換算沒有遊戲幀可驗（FX_Star 頂點 157 單位 vs startSize 3 會給出不同數量級的結果）。剩 20 顆／5 個 mesh 未定位（ch9999 circle 等），工單 4 步驟 1 已改成只補這 5 個＋驗證。
- **trail V 連續映射暫緩**：本機沒有 ch0172 的 trail 貼圖（`FX_Dirt_02_F_04` 未抽），無法驗證 V 是沿 trail 還是沿 U；缺貼圖下改朝向只會換一個錯。等 lobbypacks 到位再驗。
- **仍未實作**：Mesh 253（缺真幾何）、fudge 786（符號未定）、SizeModule separateAxes 81、frameOverTime 191、shape.m_Texture 4、trail V 連續/strip、G=9.81、alignToDirection 混合係數、moveWithTransform 讀者證明。**所有改動未 commit**（Player：app.js、assets/data/lobby_particles.json＋bak、docs；Assets：dump、parity、data＋bak）。

**第六輪落地（2026-10-29，未 commit）**：工單 4 的 producer／parity／dump 已安裝進 Assets（`sizeOverLifetimeY/Z`、`uvFrame/uvFps/uvRowMode`、`shape.placementMode`；對 10-28 舊 dump parity 非預期 0），`copy-assets` 同步 Player（5,335 系統）。引擎新增：①`uvFrameIndex()`——scalar 全程固定幀、two-constants 出生抽固定值（p.uvR 與 gradU 獨立）、curve 對 (t×cycles mod 1) 取樣、SingleRow 只跑 tilesX（191 顆常數態不再輪播）；②`sizeOverLifetimeAt()`——separateAxes x→寬、y→高（81 顆，t=0.5 有 66 顆與 x 不同）；③`maxParticleSize` 世界單位×sizeMul（2,690/5,037 撞上限，mesh 不吃）；④Mesh 渲染 H1（253 顆中 233 有幾何，20 顆退回 sprite）。驗證：`tests/uv_size_modules_test.mjs` 24 assertions、`npm run test:unit` exit 0。仍缺：UV index 精確對映／`startFrame`（夜班 6 N1）、`PSR` alignment 313／pivot 98／flip 58／sortMode 49 未實作、71 顆 mesh 常數態在出生選幀（`meshInitialUV()`；curve 態 0 顆）、`m_SortingFudge` 786（符號未定）、shape placementMode 4／moveWithTransform 50（夜班 6 N10 裁定）。

## 夜班 6 落地（2026-10-30，Player 未 commit）

`~/BA-Agent-Output6/`（N1–N14）把第六輪 UNRESOLVED 收斂。**已進引擎**：N1 `floor(A×B)` 指令級定案（引擎原本就是 floor，golden 逐值吻合）；N2 高度＝`(size3D?startSizeY:startSize)×solY`（golden 312 值確認，19 顆清單免修）；N4 `pivot` 98 顆（`offset=pivot⊙size`、y 反號、隨旋轉、z 不投影）與 `flip` 58 顆（逐軸機率鏡射，sprite 負 scale／mesh shader `uFlip`）；N6 mesh UV repeat 8/50（sea2/3 真受益）；N7 subEmitter 35/35 材質→貼圖 fallback（4 個 per-lobby 材質 pathID；3 張貼圖已抽出到 assets/particles/common（build 產物）；54 顆同材質系統一併恢復）；N14 trail `colorOverTrail` 方向修正（17 條 Oil，取 `1−u`）。N13 golden 26 系統×6 取樣進 `tests/golden_uv_vectors_test.mjs`（496 assertions）。新旋鈕 `pivot=0`／`flip=0`。

**修正夜班**：RT-1 把 Unity `ParticleSystemAnimationRowMode` 寫反（正確 `Custom=0, Random=1, MeshIndex=2`；N13 自己的 golden 對 ch0069 期望 frame 0 即反證）。引擎只對 `rowMode=1` 抽列，全庫 SingleRow 皆 0 → 行為不變。

**仍未實作**：10 個非平面 mesh 的 z（需 3D 投影）、`startFrame`、emitter rotation（alignment=2 127 顆）、`sortMode` 49（加法混合順序無關）、RT-2 重力 66 顆（待目視）。`m_SortingFudge`／`moveWithTransform`／`placementMode`／`useUnscaledTime` 已裁定 no-op。驗證：`npm run test:unit` exit 0（uv+size 35、golden 496、psr 23 等）；未做實機目視。
