# 特殊效果（粒子／水面）審計 — 2026-10-26 第二輪

對象：`renderer/app.js` 的粒子層（`initLobbyParticles`／`spawnParticle`／`tickLobbyParticles`，
約 L10840–11700）與水面層（`initLobbyWater`／`tickLobbyWater`），以及資料源
`BA-MemorialLobby-Assets/scripts/dump_lobby_particles.py` → `data/lobby_particles.json`。

方法：把每個數值主張分成「量（資料/實測）」與「猜」。資料面用 277 廳原始 typetree
（`~/BA-Agent-Output/lobbies/*/particles.json`，6236 顆系統）對產品檔（5335 顆）做差集與
欄位普查；程式面逐行質疑，並用 `tests/particles_probe_main.js` 實跑取樣。

**本輪結論**：修掉 1 個資料鍵名錯讀（影響全庫幾何）、1 個漏讀模組群（影響 49% 系統的運動）、
1 個錯誤量綱（rotationOL 慢了 life 倍）、以及 8 個程式面 bug；**新增 4 項原本完全沒實作的
粒子運動語意**。仍未實作的都列在 §4 並附顆數——這是「離開實驗性標籤」剩下的清單。

---

## 1. 資料面：漏讀／錯讀（已修，需重 dump）

### 1.1 `shape.radius` / `shape.angle` 讀錯鍵名（**影響全庫幾何**）

* 舊碼讀 `sm["m_Radius"]` / `sm["m_Angle"]`；此 Unity 版本序列化鍵是 **`radius`（ValueCurve
  物件，值在 `.value`）** 與 **`angle`（純 float）** → 讀不到就吃預設值。
* 證據（修前產品檔）：全 5335 顆的 `shape.radius` **全部 = 1.0**、`shape.angle` **全部 = 25.0**。
  設計者不可能把 288 顆錐／86 顆圓／26 顆球全部設成同一個值。
* 修後：`radius≠1` 902 顆、`angle≠25` 1120 顆、`arc≠360` 534 顆（其中徑向系 16 顆）、
  `thickness≠0` 3187 顆。實例：`airi FX_LobbyAiri_Cherryblossom_01` radius 0.08（舊：1.0）、
  `ako Bokeh_00` radius 7.53 / angle 0。
* 影響：圓/錐/球的雲半徑、錐的張角、`startSpeed` 的徑向展開量全部失真。

### 1.2 VelocityModule 只讀了 x/y/z（**漏讀 orbital／radial／speedModifier**）

* 舊 dump 只帶 `x/y/z/worldSpace`，`orbitalX/Y/Z`（**enabled 且非零 3042 顆**）、`radial`
  （**enabled 且非零 1049 顆**）、`speedModifier` 完全沒進產品檔。
* `hanako dust_02/dust_00`（已驗收廳！）實例：`orbital=(-2,2)/(-4,4)/(-2,2)`、`radial=0.5`，
  而 `startSpeed` 只有 0.01–0.2 → **dust 在遊戲裡的運動幾乎全靠這兩項**；我們過去把 dust 畫成
  近乎靜止。
* `speedModifier`：boke 家族實測 = 0（粒子原地明滅），舊版沒讀＝粒子照樣漂。

### 1.3 ClampVelocityModule（LimitVelocityOverLifetime）整組未讀

* **1002 顆 enabled**：`limit=1.0`（全部）、`dampen` 0.3/0.5/0.9/1.0、`drag` 0（7 顆非零）。
* 這是「引擎畫得比遊戲快」的直接來源：超速粒子（例：airi `particle_Idle_00`
  `startSpeed 1–2`＋`velocityOL.x=20`）在遊戲會被夾到 1 單位/秒。

### 1.4 shape 其他欄位（本輪補進資料面）

`shape.enabled`（模組關閉＝從原點發射；產品內 **344 顆**關閉）、`arc`、`length`、`donutRadius`、
`boxThickness`、`shape.pos.z`。舊 §1.5 的 901 顆缺口＝**無 PSR/材質**（遊戲也不渲染），已用
`scripts/audit_particles_gaps.py` 歸因，**沒有真正的漏作**。

### 1.5 重 dump 的對等性證明

`scripts/verify_dump_parity.py`（新增）：277 廳／5335 顆系統集合一致、逐值比對
**「既有欄位真實值變更 = 0」**（856,765 處相同；106,836 處為 shape/velocityOL/clampVelocity
家族的新增欄位或新值）。也就是說新資料是舊資料的**純超集**，沒有回歸。

---

## 2. 程式面：逐行審計抓到的 bug

| # | 位置 | 症狀 | 修法 |
|---|---|---|---|
| 1 | `rotOLAt` + tick | rotationOverLifetime 當「每生命週期」乘 `t`，且 state 1/2 直接回 0 | 序列化值是 **rad/秒**（實測 0.174533=10°、17.453293=1000°）；改 `v(t)×已活秒數`，curve/two-curves 走 `mmcAt` |
| 2 | `spawnParticle` | 第一幀 `sp.position.set(ox, -oy)` 又翻一次 y（`goVec` 已翻）＝與後續幀差 2·oy | 只翻一次 |
| 3 | `spawnParticle` | 生命週期參數的 Curve 態一律傳 `t=0`＝永遠取第一鍵 | 出生時 `Evaluate(random01)` |
| 4 | `particleTex`/`frameTexture` | 幀貼圖快取 key 不含 matColor/uvTiles；teardown 沒清 frame 貼圖 | key 補齊；teardown 清非當前廳 |
| 5 | `teardownLobbyParticles` | 只拆前景層，`particleBehind` 留在 `spine.parent` 累積 | 兩層都拆 |
| 6 | `initLobbyParticles` | 只用 z<−0.05 猜前後；空系統時 `particleLayer` 已 destroy 仍被引用 | 改讀 PSR `m_SortingOrder`（order<0 後、>0 前、=0 比距離）＋`zIndex`；兩層都清空才 return |
| 7 | `initLobbyParticles` | 自身 GO inactive 一律跳過（437 顆有 activation 窗的系統＝遊戲 intro 會出現） | 自身/祖先 inactive 但有窗 → 以窗為準；`ancInactive` 509 顆幽靈不畫 |
| 8 | `prewarmRefill` | 貼圖未就緒時 `sys.parts[len-1]` 抓到**既有粒子**，把它的 age 重抽 n 次 | 比較 spawn 前後長度，沒新增就 break |
| 9 | tick 發射 | `emissionRate` 直接吃 scalar；two-constants 的 scalar 是**上限值**（9 顆）→ 永遠以最大速率發射 | `emissionRateOf()`：curve/two-constants 走 `emissionRateCurve` |
| 10 | tick `sizeOverLifetime` | TwoCurves 態每幀用 `sys.rng` 重抽＝尺寸抖動 | 用出生固定隨數 |
| 11 | `spawnParticle` | `_Color` 全黑時 `k=1`＝畫成純白（加法下應完全不可見） | `k<=0` 不生成 |
| 12 | tick / `spawnParticle` | 粒子速度在螢幕空間累加 → orbital（繞發射器公轉）與 radial（徑向擴散）無法表達 | 改 **GO 空間積分＋每幀投影**（`sysAxes`/`goProj`；線性映射下與舊式等價＝零回歸） |

---

## 3. 新增實作（原本完全沒有）

1. **orbital velocity**（`ω×q` 速度貢獻，3042 顆 enabled）——寫成速度而非直接旋轉位置，
   這樣才受 LimitVelocity 夾限（實測：若寫成位置旋轉，`hanako dust_02` 會跑到 3.6 單位/秒，
   超過遊戲的 `limit=1`；改速度貢獻後量測 1.0 單位/秒 ✓）。
2. **radial velocity**（1049 顆）——沿 q 方向的擴散速度。
3. **speedModifier**——粒子沿行進方向的速率乘數（boke=0＝原地明滅）。
4. **ClampVelocity**（limit/dampen/drag）——1002 顆；`dampen>0` 以夾限近似（Unity 是「每次超過
   減少的比例」，60fps 下與夾限差 <100ms）。
5. **`startSpeed` 沿本地 +Z**（Box/矩形/圓/邊等非錐球系）——舊版「+Z 正視無投影」只在
   GO z 恰為深度軸時成立（airi particle 鏈）；其餘鏈（hanako dust 66°、boke_L_2 23°）
   這一段速度整段丟失。
6. **radiusThickness 殼發射**（等面積取樣）與 **arc 部分弧**（以局部 +X 為中心展開；未證實，
   但受影響的徑向系只有 16 顆）。
7. **`shape.enabled=false` → 從原點發射**（344 顆）、`shape.pos.z`。

### 3.1 「軸模型自洽」閘門（重要的自我保護）

`sysAxes()` 會檢查 mode0 的速度投影慣例是否自洽：`|vAxes|max×100 ≈ fullNet`（即速度軸與
位置軸同尺度）。**hanako/airi 主粒子鏈成立，全庫 648 顆（12%）不成立**：

| 例 | `|vAxes|max` | `fullNet` | 偏差 |
|---|---|---|---|
| `airi FX_LobbyAiri_Cherryblossom_01` | 3203 | 19408（→194） | 16.5× |
| `akane dust_1` | 92.25 | 100（→1） | 92× |
| `akari Star_T_004` | 293 | 293（→2.93） | 100× |

不自洽的系統**一律不套用**上述新速度語意（維持既有行為＝零回歸），並在 init 日誌印出
「軸模型不自洽=N」（airi = 3、hanako = 0）。這是**下一個必須定案的問題**：到底是
（a）某些 prefab 的軸尺度真的差 16–100 倍（那位置投影也要改），還是
（b）`dump_lobby_particles.py` 的鏈組合（`compose_chain`）在這些 prefab 上抓錯父層。

> **本節的閘門已於第三輪退場**（見 §3.2）：axOk 閘門隨軸尺度定案移除，改成只擋
> `startSpeed` 沿本地 +Z 的單軸離群安全閥（`zSane`）。

### 3.2 軸尺度模型定案（2026-10-27）

**裁定＝(b) 的一半＋新的尺度定義：舊鏈組合在 FX 群／root 帶偏移／長鏈三種情況抓錯父層，
且「米制 → px」的換算必須逐分量除錨點尺度。全庫幾何自此一律表達在「prefab 根空間、
1 單位 = 100/A px」（A＝錨點→prefab 根的 scale 積；A=100 ⇒ 1 單位 = 1 px）。**

* **根因**：舊碼的鏈「停在 root GO 且必須在原點」且上限 14 跳，`vAxes` 只積 node→停點，
  再由引擎硬乘 100（`PARTICLE_M2E`）。在「鏈停在錨點」的廳兩者恰好互消（hanako/airi
  主鏈因此看起來正確），但 ①FX 群不掛骨骼根下（舊鏈漏了 home GO ×100）②root 不在原點
  ③鏈 >14 跳 —— 三種情況混進/漏掉 ×100，全庫 **560 顆系統差 100 倍**。
* **資料端**：node 與 anchor **各自走完整鏈到 prefab 根**（四元數 TRS 合成、上限 32 跳、
  新增 `chainTrunc` 旗標），逐分量 ×100/A ⇒ `world3d`／`vAxes`／`axLen` 全部 px；
  新增 `pxu = 100/A_x`（A≠100 的 8 廳：ch0180/0182/0204/0205/0232/chinatsu/momiji
  = 0.8696（A=115）、hanae = 1.6129（A=62））；並以 ρ⁻¹（anchor 鏈旋轉共軛）**轉回錨點幀**
  ——app 的容器掛在骨骼世界變換下。單位推導：`SkeletonUtilityBone.localPosition`
  = 骨骼 px × `SkeletonData.scale` 0.01 ⇒ 錨點空間 1 單位 = 100 px；home GO ×100
  ⇒ prefab 根空間 1 單位 = 100/A px。
* **引擎端**：移除 `PARTICLE_M2E`；mode0 三乘數 = `fullNet × pxu × kz`；`vAxes` 直接用
  （mode1/2 只取方向）；`axOk` 閘門退場 → `zSane`（`axLen` 單軸離群只影響 startSpeed+Z）。
* **驗證**（三支可重跑）：
  `verify_axis_frame.py bak-2026-10-27 current` ＝ 277/277 廳、5335/5335 顆、
  **不變量違反 0、鏈截斷 0**、比例偏差 max 5.97% / mean 0.012%、框架關係全落
  {×100 類 4622、×pxu 類 713} 合法類、非預期 0；
  `verify_dump_parity.py bak-2026-10-27 current` ＝ 相同值 920,049、預期變更 69,119、
  **非預期差異 0**；探針 hanako 142px/s／airi 77px/s（與定案前 139/77 同級＝**零回歸**）。
  **注意**：`bak-2026-10-26` 是不同廳清單（275 廳、`*_multilobbyspine_home` 舊鍵），
  只能當歷史備份，**不能當 parity 基準**（拿它比會得到 288,033 筆假差異）。

---

### 3.3 模組補完（2026-10-27 第四輪）

本輪把 §4 清單一次收完：資料端補 9 個欄位家族（`dirMod`／`trail`／`colorBySpeed`／
`subEmitters`／`autoRandomSeed`·`randomSeed`／`useUnscaledTime`／`moveWithTransform`／
`customEmitterVelocity`／`velocityOL`·`forceOL` 的 `wRot`），引擎端新增十餘項語意。
重 dump 後 **幾何欄位 0 變動**（5335 顆 × 11 欄逐值比對：world/world3d/vAxes/axLen/
pxu/fullNet/scalingMode/selfScale/sizeWorld/shape/chainTrunc）、`verify_dump_parity`
**0 非預期差異**（相同值 989,168、預期變更 84,491）、`verify_axis_frame` 的不變量
逐條沿用 §3.2 的證明（幾何未動）。

**裁定（有爭議者）**

① `worldSpace` **只轉軸、不轉量綱**。資料端以 `wRot`（三個世界軸在 node 本地的分量，
列）把 velocity/force 分量轉回本地軸，引擎 `worldToLocal()` 逐粒子套用（orbital 同
軸轉換）。理由：Local 系向量的量綱已由 hanako/airi 目視驗收（dust 1 單位/秒≈100px/s、
boke vy=−0.05≈20px/s）；「世界單位」讀法（1 世界單位 = 400px，FORMULAS §1）會把
izuna boke 的 1.5 變成 600px/s、airi particle_Idle 的 20 變成 8000px/s，與已驗收的
Local 行為及 ClampVelocity 觀測矛盾。**方向修正是實質修正**：1935 顆 xy 非零的
worldSpace 系統中 1520 顆鏈旋轉 >5°、1178 顆 >30°（中位 43°）——boke 家族是「下沉
vs 上飄」的符號級差異。`wsp=0` 可回舊行為。`forceOL` 的 555 顆世界空間力
**x=y=z 全零**＝本輪無實際影響（資料已帶 wRot，未來有值即生效）。

② `moveWithTransform` **未實作（語意未定）**：Unity 2021 已無此 API（`simulationSpace`
的前身；此版 typetree 沒有 `simulationSpace`）。50 顆 True／其餘 False，但
「False＝世界模擬空間」的讀法會與已驗收的容器跟隨行為矛盾 ⇒ 需要「發射器明顯移動」
的遊戲錄影才能定案（idle 擺幅小＝影響可忽略）。

③ `randomPositionAmount`（127 顆）**語意未證實**：以「形狀自身尺度 × 比例 × ½」的
抖動近似（欄位名＋預設 0.1；無官方文件）。

**第四輪實作清單**：worldSpace 軸轉換（2112）、size3D 逐軸尺寸（174）、rotation3D
|cos| 壓扁（203；`rot3d=0` 可關——airi 花瓣 rot3D=±45° 是已驗收廳的可見變化）、
alignToDirection（39）、randomDirection／sphericalDirection（23／9）、
randomPosition（127）、ringBuffer=2 回收最舊（23）、ColorBySpeed（2）、
rateOverDistance（12）、birth 子發射器（35；raw 36 條有效引用全是 type 0）、
Trail 緞帶（17，逐段精靈近似）、決定性 RNG（4891 顆 autoRandomSeed=False）、
BoxShell／BoxEdge 殼與邊取樣（14）、鍰長 cone.length（1092）、重力曲線（93）、
startColor 梯度態（21）、randomizeRotationDirection（1）。

**本輪後仍未實作（需下一輪資料／證據）**

| 項目 | 顆數 | 缺什麼 |
|---|---|---|
| `renderMode`＝1（Stretched） | 22 | **已實作（2026-10-28 第五輪）**：dump 補 `renderer`（lengthScale/velocityScale/camVel），引擎 `len=size×LengthScale`、軸＝速度方向、寬＝size、負值反向；`stretch=0` 可回舊行為。本庫 VelocityScale 全 0。 |
| `renderMode`＝4（Mesh） | 253／28 廳 | PSR 參數與 mesh 引用已進產品資料。`data/mesh_aabb.json`（wide）＝**233/253 顆全解析**（306/326 引用）；`data/mesh_geom.json`＝**50/50 個 mesh 的真頂點／UV／索引**（3,898 頂點、4,058 三角形，AABB 誤差 < 5e-7）。**bounds quad 已否決**：274 個引用只有 7 個 quad、66 三角形、其餘線條／緞帶——AABB 方形會把三角形與細線畫成方塊。**渲染實作待單位仲裁**（mesh 頂點 × 粒子 size 的量綱需遊戲幀驗證） |
| `ringBufferMode`＝1（PauseUntilReplaced） | 12 | **no-op 裁定（2026-10-28）**：12/12 都是 ch0334 `boost*`，burst 只發 **1 顆**、cap=100、looping=false → ring buffer 永遠不觸發，凍結語意在這個庫沒有可觀察行為；不實作（實作反而會讓單顆粒子卡在生命末端） |
| `m_SortingFudge`≠0 | 841（產品 786） | 夜班 3 任務 1 證實是 runtime 活欄位（node+0x108），但不影響系統內粒子順序、只偏移系統深度；**符號與 node 排序鍵公式未閉合**（UNRESOLVED#2）——不實作猜測值 |
| Trail 的 V 連續映射 | 17（ch0172） | **暫緩（非漏作）**：夜班指出「逐段都顯示整張 0→1」是會露餡的點，但本機沒有 ch0172 的 trail 貼圖（`FX_Dirt_02_F_04` 未抽），無法驗證 V 是沿 trail 還是 U；在缺貼圖下改朝向只會把錯的東西換成另一個錯 |
| `SizeModule` separateAxes y/z | 81（y/z≠x 共 4974） | **已實作（2026-10-29 第六輪）**：dump 已帶 y/z 曲線；引擎 `sizeOverLifetimeAt()` 讓 x→寬、y→高（z 對 billboard 面積無影響，見 §6）。 |
| `UVModule.frameOverTime` 非曲線態 | 191 | **已實作（2026-10-29 第六輪）**：dump 帶完整 `uvFrame`（scalar 68／two-constants 123／curve 1427）；`uvFrameIndex()` 常數態固定幀、two-constants 出生抽固定值、curve 對 `(t×cycles mod 1)` 取樣；SingleRow 只跑 `tilesX`（見 §6）。 |
| `shape.m_Texture`／`placementMode`≠0 | — / 4 | 貼圖驅動發射位置 |
| `moveWithTransform` | 50 | 見② |
| 水層 `screen_map`／`dofDepth` | — | 同前（水面預設關 `waterStr=0`） |

---

## 4. 逐項狀態（第二輪盤點 → 第四輪收束）

> 第二輪的「未實作」判定已在第四輪全部收束：實作清單與剩餘項見 §3.3。下表保留原盤點
> 與最終處置，作為追溯記錄。

| 項目 | 顆數 | 說明 |
|---|---|---|
| ~~軸尺度模型~~ | ~~648~~ | **已定案（§3.2，2026-10-27）**：px 幀＋移除 M2E；560 顆 ×100 誤差歸零 |
| `startSizeY/Z`、`rot3D`、`startRotationX/Y`（3D 尺寸/旋轉） | 203 / 174 | **已實作（第四輪）**：sizeY 逐軸尺寸（z 不影響 billboard 面積）；rot3D 以 \|cos\| 壓扁近似，`rot3d=0` 可回舊行為 |
| `boxThickness` 語意（BoxShell 15／BoxEdge 16） | 14（產品內） | **已實作（第四輪）**：BoxShell 依面積選面＋thickness 內縮、BoxEdge 依長度選 12 邊；Box(5) 維持體積＝正確 |
| `NoiseModule` | 0（enabled） | 全庫沒有啟用 → 不需實作 |
| `CollisionModule` / `TriggerModule` | 0 / 0 | 同上 |
| `TrailModule` | 17（raw） | **已實作（第四輪）**：逐段精靈近似緞帶（取樣間距／widthOverTrail／colorOverTrail×colorOverLifetime×粒子色／sizeAffectsWidth）。未實作：ribbonCount>1、非 stretch、dieWithParticles=false（全庫皆非該值） |
| `ColorBySpeedModule` | 2（raw） | **已實作（第四輪）**：速度（本地單位/秒）→ range 正規化 → max 側梯度顏色/透明度 |
| `CustomDataModule` / `SubModule` | 244 / 35（raw） | CustomData **不實作（無消費者）**：只有腳本能讀，本站渲染管線無讀取端。SubModule birth **已實作（第四輪）**：emitProbability 抽樣、properties 位元 2/4 繼承 |
| `rateOverDistance` | 12 | **已實作（第四輪）**：容器螢幕位移 ÷ `ax.pu` 還原距離 × 率；發射器只隨骨架 idle 擺動→實測量級 0–1px/s |
| `velocityOL.worldSpace` | 2112（產品內） | **已實作（第四輪）**：`wRot` 軸轉換＋`worldToLocal()`；量綱維持本地（見 §3.3①），`wsp=0` 可回舊行為 |
| `forceOL.worldSpace` | 555 True | **已實作（第四輪）**，但這 555 顆的 x=y=z **全零** ⇒ 無實際影響 |
| `playOnAwake=false` | 11（產品內；4 有窗） | 其餘 7 顆可能是觸控 FX（`clickfx_choreography`），不強制關；維持現行為 |
| `ringBufferMode` / `cullingMode` | 35 / 94 | ringBuffer=2 **已實作（第四輪，23 顆回收最舊）**；cullingMode 不實作：我們永遠模擬＝與 mode 3（130 顆）等價、mode 0 差異只在畫面外 |
| `alignToDirection` / `randomDirectionAmount` / `sphericalDirectionAmount` | 39 / 23 / 9（raw） | **已實作（第四輪）**（另含 `randomPositionAmount` 127 顆，語意見 §3.3③） |
| `emitterVelocityMode` / `moveWithTransform` / `useUnscaledTime` | 147 / 50 / 2（raw） | emitterVelocityMode=1 需 Rigidbody（本站無、customEmitterVelocity 全零）＝零影響；useUnscaledTime＝引擎無 timescale＝等價；moveWithTransform 見 §3.3② |
| 水層 `screen_map` 重校、`dofDepth` 遊戲截圖校準 | — | 水面仍預設關（`waterStr=0`） |
| `autoRandomSeed=False` | 4891（產品內） | **已實作（第四輪）**：`sysRng()`＝mulberry32(fnv1a(path_id)^randomSeed)，`rng=time` 可回 `Math.random`。非 Unity 演算法——同 seed 可重現，不保證逐顆與遊戲相同（逐幀比對的前提已具備） |

---

## 5. 旋鈕與驗證（可重跑）

| 旋鈕 | 作用 |
|---|---|
| `velmod=0` | 關閉本輪新增速度語意（orbital/radial/speedModifier/ClampVelocity/startSpeed+Z）＝回到 2026-10-26 前的行為，供 A/B |
| `orbMul=<f>` / `radMul=<f>` | orbital／radial 強度（量綱仲裁用） |
| `psOnly=<regex>` / `boneFollow=0` / `pFrame=flip` | 既有診斷 |
| `gravMul=<f>` | 重力殘項 A/B（世界加速度誤乘 velMul 的量綱殘項仍在） |
| `wsp=0` | 關閉世界空間轉框（velocityOL 線性＋orbital）＝回第四輪前的本地解讀 |
| `rot3d=0` | 關閉 rotation3D 傾斜壓扁（airi 櫻花花瓣等 203 顆的尺寸近似） |
| `rng=time` | 關閉決定性 RNG（回 `Math.random`） |
| `sub=0`／`trail=0` | 關閉子發射器／緞帶層 |
| `stretch=0` | 關閉 Stretched billboard（22 顆）＝回 2026-10-28 前的貼圖方形 |

```bash
# 資料面
python3 scripts/audit_particles_gaps.py            # 漏作/漏讀/缺口歸因（Assets repo）
python3 scripts/verify_dump_parity.py OLD NEW      # 重 dump 對等性（Assets repo）
# 程式面
DISPLAY=:0 ./node_modules/.bin/electron tests/unit_main.js          # 15/16（T11 既有）
LOBBY=Hanako_home,Airi_home DISPLAY=:0 WAIT_S=60 \
  ./node_modules/.bin/electron tests/particles_probe_main.js         # 粒子層實跑探針
```

探針判準：無 console 錯誤、系統數>0、活粒子>0、位置有限、同一粒子（穩定 id）速度 <4000px/s。

2026-10-26 深夜（本輪最後一次修改後）實測：**PASS**，console 錯誤 0。

* hanako：13 系統（Star=7 boke=4 dust=2，**軸不自洽 0**），活粒子 t1=25／t2=60，
  同粒子配對 7 顆，**最大 139px/s**（dust_02；逐系統 boke_M_3=127、boke_L_2=126、
  boke_F_1=126、boke_R_2=126、dust_00=123 px/s）。
* airi：9 系統（boke=2，**軸不自洽 3**），活粒子 t1=8／t2=30，同粒子配對 8 顆，
  **最大 77px/s**（FX_LobbyAiri_Cherryblossom_00／_02；boke_R_3 兩顆 41／39 px/s）。
* 全部 5335 顆的 `_Color` 全黑與貼圖缺失都不再產生 NaN／爆速（位置有限、速度在夾限內）。
* 單元測試 `DISPLAY=:0 ./node_modules/.bin/electron tests/unit_main.js`＝**pass=15 fail=1**
  （唯一紅燈 T11-pagebake-uv＝**本輪之前既有**，與粒子層無關）。

2026-10-28 第五輪（PSR 資料面＋Stretched billboard）實測：

* 資料面：重 dump 277 廳／5335 系統，`renderer` 覆蓋 5335/5335；parity 相同值 1,073,659、
  預期變更 133,375（純新增 renderer 家族）、**非預期 0**。22 顆 Stretch 的 lengthScale＝
  2.0×10、−5.0×4、−1.5×3、60×2、1.5×2、1.0×1（與夜班報告一致），velocityScale 全 0。
* 程式面：單元測試 16/16 PASS；粒子探針 Hanako_home PASS（13 系統、127px/s，與前輪同級）、
  CH0334_home PASS（43 系統、console 錯誤 0）。`st=0` 系統的尺寸以資料換算驗證
  （`st_particle` 5–15px × LengthScale 5 ＝ 25–75px 條）。

2026-10-27 第四輪（模組補完）實測：

* 資料面：重 dump 277 廳／5335 系統（17.2MB）；`verify_dump_parity` 相同值 989,168、
  預期變更 84,491、**非預期 0**；幾何十一欄逐值比對 **0 變動**；軸不變量沿用 §3.2。
* 引擎面：單元測試 **15 pass / 1 fail**（唯一紅燈仍是 T11-pagebake-uv，本輪前既有）。
* 探針（全部 PASS、console 錯誤 0）：
  * hanako：13 系統、活粒子 18／56、最大 **128px/s**（dust_02）、boke 系 124–126px/s
    （worldSpace 方向修正後仍同量級）。
  * airi：9 系統、活粒子 4／27、最大 41px/s（boke_R_3），櫻花系取樣到時 75–77px/s。
  * 新語意覆蓋廳：CH0334（43 系統，23 鍰＋4 重力曲線）、Hoshino（7 系統，16 鍰，泡泡源
    432–1049px/s）、Koharu（startColor 梯度 2）、Akari（4 鍰）、CH0347（82 系統，
    68 worldSpace）、Ibuki（31，22 worldSpace）。
  * **限制**：trail／ColorBySpeed／SubModule 所在的 ch### 廳（ch0172／ch0318）**本機
    資產不完整**（Player 只帶 26 廳，這些廳載入後停在上一廳）⇒ 三者只有資料面與程式面
    證據，逐幀目視驗收須等資產齊備；`trail=0`／`sub=0` 可先關著等驗。

> 注意：探針量到的是**螢幕空間**位移，含容器（骨骼跟隨層）位移；要純粒子速度請用
> `fx=1&boneFollow=0`。

## 6. 這個系統現在算不算「離開實驗性」？

可以說是「**資料面已對齊、運動面已補齊、仍有明確待辦**」。判準：

* 資料面：dump 的錯讀已修、重 dump 有對等性證明（§1.5）→ 可以信任。
* 運動面：過去「粒子幾乎不動」的主因（漏讀 orbital/radial/clamp）已補；量測值落在
  遊戲資料允許的範圍（≤ 夾限）。
* **軸尺度模型已定案（§3.2）**——第二輪認定的最後硬障礙（648 顆不自洽）解除：
  幾何全庫統一在 px 幀、560 顆 ×100 誤差歸零，且驗證器／parity／探針三綠（零回歸）。
* **第四輪模組補完（§3.3）**：第二輪 §4 的「未實作」清單已全部收束（實作 16 項：
  worldSpace 軸轉換 2112、size3D 174、rotation3D 203、alignToDirection 家族 195、
  ringBuffer=2 23、ColorBySpeed 2、rateOverDistance 12、birth 子發射器 35、Trail 17、
  決定性 RNG 4891、BoxShell/Edge 14、cone.length 1092、重力曲線 93、startColor 梯度 21、
  randomizeRotationDirection 1；no-op 裁定 5 項附依據）。
* **第五輪（2026-10-28）**：夜班 3 任務 1／3 交回 PSR 五節公式與模擬四問（見
  `~/BA-Agent-Output3/`）。本輪落地：①dump 新增 `renderer` 整包（lengthScale／
  velocityScale／camVel／min,maxParticleSize／sortMode／alignment／pivot／flip／
  normalDirection／mesh 引用）＋`rendererPathId`，全量重 dump parity 非預期 0；
  ②引擎實作 Stretched billboard（22 顆，`stretch=0` 可回退）。
* **重要勘誤（普查 vs 產品）**：夜班普查的 6,236 顆 PSR 是「**整個 bundle 的 PSR**」
  計給每個廳——`*_multi_home` 各多 3 顆（5 廳＝15）就是同 bundle 第二個 prefab 變體，
  不是產品漏抽；`None` 10 顆同樣不在產品 prefab 內。產品真正的非 billboard 是
  **275 顆（Mesh 253＋Stretch 22）**，不是 300。往後以產品檔為顆數基準。
* **第五輪追加查證（2026-10-28 下午）**：①`ringBufferMode=1` 的 12 顆經資料核對是
  no-op（ch0334 `boost*`，burst 1 顆、cap 100）——不實作；②Mesh 的 AABB 索引已建
  （wide 233/253），拓撲顯示 7 quad／66 三角形／其餘線條緞帶 → **bounds quad 不是正確
  做法**，已改抽真幾何（50/50 個 mesh、3,898 頂點，AABB 驗證通過）；渲染實作待 mesh
  頂點與粒子 size 的量綱仲裁（需遊戲幀）；③trail 的 V 連續映射暫緩，缺 ch0172 trail
  貼圖無法驗證軸向。
* **仍未實作只剩三項**（§3.3 表）：`m_SortingFudge` 786（符號未定，夜班 6 N4/N11 追）、
  `shape.placementMode` 4（`m_Texture` 全 0，raw 已證；夜班 6 N10 裁定）、`moveWithTransform` 50
  （語意未定，夜班 6 N10 裁定）。Mesh 253（§5）、`SizeModule` 81 與 `frameOverTime` 191（§6）
  **已於 2026-10-29 落地**。
* **唯一目視待驗**：trail／ColorBySpeed／SubModule 所在的 ch0172／ch0318
  （本機 Player 資產只帶 26 廳，這些廳載入後停在上一廳）。經查證的偽問題：產品檔 83 顆
  無 rate/burst 的系統中 80 顆連 SubModule/rateOverDistance 都沒有，抽樣 raw typetree 顯示
  `subEmitters` 的 emitter 是 **null 引用（m_PathID=0）**、timeline 無粒子軌 ⇒ **prefab 惰性
  殘留，遊戲同樣不發（不是引擎漏作）**。
* 結論：**資料面、運動面、模組面已無已知的系統性錯誤**（第二輪 §4 清單歸零，只剩
  需要下一輪資料的渲染模式細項），可以脫離「實驗性」的理由已成立；但預設解禁仍
  **交用戶目視驗收決定**（`ba_particles` 目前維持預設關，由使用者自行開）。
  建議的驗收次序：(1) hanako／airi 舊廳確認無回歸（含 `rot3d=0` A/B 看花瓣尺寸），
  (2) 8 個新語意覆蓋廳（CH0334／Hoshino／Koharu／Akari／CH0347／Ibuki 已探針 PASS），
  (3) 資產齊備後看 ch0172 Oil 緞帶與 ch0318 Dust 色隨速。

## 4. maxParticleSize 量綱定案＋實作（2026-10-29）

4c 的 ENGINE_GAP 把它列為影響最大的未實作欄位（3,104 顆預測超標、958 顆非預設），
但「0.5 世界單位≈50px」與「S\* 的 400px/單位」互相矛盾，先仲裁再實作。

**定案：與 `startSize` 同為世界單位，夾的是每幀最終尺寸，mesh renderer 不吃。**

| 證據 | 內容 |
|---|---|
| 官方 API | `maxParticleSize`＝「Clamp the maximum particle size」（fillrate 保護） |
| Unity 討論串 | 「max particle size 對 mesh renderer 無效；startSize 單位＝3D 世界單位」 |
| 資料分布 | 0.5（4,261）／10（426）／5（187）／1（69）／3（33）／99（18）／100（16）／50（11）／1000／10000。**99／100／1000／10000 只可能是「不夾」的世界單位上限**；當 px 解釋會讓全部粒子變 sub-pixel（中位數 0.5px） |
| 行為反證 | akane `dust_1`：startSize 1.0–1.5 × fullNet100＝150px，但實機 dust 一直是 7–48px；夾到 0.5×100＝**50px** 才吻合 |
| 校準自洽 | boke（Local，×400）：0.5×400＝**200px**，正好是 2026-10-25 徑向剖面校準出的 130–200px 上緣 |

**實作**：`particleSizeCap(d, sizeMul)` 回傳 `[floorPx, capPx]`（世界單位×sizeMul，
不另造常數），夾在 draw 的 `bx/by`（含 sizeOL 生長）；stretch 的寬度同吃，長度不吃；
`renderMode===4` 直接回 null。

**重算**：5,037 顆有 startSize＋cap 的系統中，**2,690 顆會撞上限**（非預設 cap 776）。
與 ENGINE_GAP 的 3,104 差額主要是它把 253 顆 mesh 也算進去（Unity 語意上不夾）＋當時
把 cap 當 px 的換算方式不同；以本節重算為準。
迴歸探針：`tests/particle_size_cap_test.mjs`（7 assertions，含全庫統計）。

## 5. Mesh 粒子實作（2026-10-29，renderMode=4）

**資料**：`assets/data/mesh_geom.json`（224 KB，50 個 mesh／3,898 頂點／真 UV／索引；
座標已是 2D）。來源是 assets repo 的 `extract_mesh_geom.py`（AABB 驗證 <1e-3）。

**尺寸語意**：H1＝`px = mesh 頂點 × startSize × sizeMul`（不除 bounds、不乘 0.05）。
工單 5 的 N1 native 仲裁：CPU 路徑無 bounds 除法、`0.05f` 在粒子代碼區 0 命中；
殘餘風險是 Burst job Execute 未追（架構級、非指令級全鏈）。

**實作**
- `meshGeometryFor(sys)`：用該系統 `renderer.meshes` 的第一個有效引用建 Pixi
  `MeshGeometry`（per-system 快取）；Unity y-up／UV v-up → Pixi y-down／v-down
  各翻一次。
- `spawnParticle()`：`renderMode===4` 且有幾何時，每層建一個 `Mesh`（自訂 shader：
  `uTex/uTint/uAlpha`，加法預乘），位置/旋轉與 sprite 相同；粒子死亡走同一條
  `destroy()`。
- draw：Mesh 的 `scale` 直接吃 `bx/by`（px），不像 sprite 要除以貼圖寬；tint/alpha
  走 uniform。`maxParticleSize` 夾限（§4）對 mesh 不生效（Unity 語意）。

**覆蓋**：253 顆 mesh 系統中 **233 顆有幾何**；缺 20 顆（引用到未抽出的 mesh）
自動退回原 sprite 路徑，不會崩。

**已知限制**
1. 沒有實機幀可驗證像素級結果——尺寸用 H1，若整體差一個常數倍，只需調
   `meshGeometryFor` 的縮放或 spawn 的 `sizeMul`。
2. mesh 不吃 `uvTiles` 逐幀換圖（貼圖綁在 shader resources）；**常數態已修**：
   `meshInitialUV()` 在出生時選對固定幀（71 顆）；curve 態目前 0 顆，未來若出現
   仍只顯示第 0 幀。
3. subEmitters 仍 0/35 可接線：目標雖是 mesh，但 `tex=None`，材質解析才是前置。
4. `size3D`（startSizeY）對 mesh 無意義（幾何自帶寬高）。
迴歸探針：`tests/mesh_particles_test.mjs`（9 assertions，含全庫解析率）。

## 6. UV 幀與逐軸尺寸（2026-10-29，第六輪）

**資料安裝**：工單 4 的 producer／parity／dump 已覆蓋進 Assets repo
（`data/lobby_particles.json` 20,031,257 B；backup `*.bak-2026-10-29-pre-uvsize`）。
parity 對 10-28 舊 dump：**非預期差異 0**（新增 `sizeOverLifetimeY/Z`、`uvFrame`、
`uvFps`、`uvRowMode`、`shape.texture/placementMode`）。`npm run copy-assets` 已同步
到 Player（5,335 系統不變）。

**實作**
- `uvFrameIndex(d,t,p)`：`scalar`→全程同一幀；`two-constants`→出生抽一個固定值
  （`p.uvR`，與顏色梯度用的 `gradU` 獨立，避免兩個模組相關）；`curve`→對
  `(t×cycles mod 1)` 取樣後 `clamp(floor(v×N),0,N−1)`。`animationType=1`（SingleRow）
  只跑第 0 列的 `tilesX` 幀（舊版 8×8 被當 64 幀全跑）。無 `uvFrame` 的舊資料
  仍走原線性公式（回退）。
- `sizeOverLifetimeAt(d,t,p)`：`separateAxes` 的 x 曲線乘寬、y 曲線乘高；
  z 不進 billboard 面積（正交投影下深度不投影），只回傳 x/y。
  無 `sizeOverLifetimeY` 時 y 跟隨 x（舊行為不變）。

**影響顆數**：UV 1,618 顆全部走新路徑（其中 191 顆常數態從「輪播整張 sheet」
變成「固定幀」）；SizeModule 81 顆的高度改吃 y 曲線（t=0.5 時 66/81 與 x 不同）。

**驗證**
- `tests/uv_size_modules_test.mjs`：32 assertions（scalar／two-constants／curve、
  cycles=2、SingleRow、uvN=1、舊資料回退、全庫 1,618 幀合法性、81 顆逐軸取樣、
  mesh 固定幀 71 顆）。
- `npm run test:unit` 全套 exit 0（tar 35／net 5／bgm 16／post 27／cap 7／mesh 9／
  **uv+size 32**）。

**已知限制**
1. 精確 index 對映（0.25×4＝第 0 或第 1 格）仍待 native 仲裁（夜班 6 N1）；現行
   採 `floor(v×N)`＋clamp，與 curve 線性態的舊行為一致。
2. `startFrame` 未進 dump；`rowMode`／`timeMode` 語意未證實——夜班 6 N1 一併處理。
3. **71 顆 mesh 系統帶 `uvTiles`**（全部是常數 `uvFrame`）**已修**：`meshInitialUV()`
   在建立圖層前算出固定幀（two-constants 先抽 `uvR` 沿用），出生即顯示正確格；
   curve 態 mesh 目前 0 顆，若未來出現仍只會顯示第 0 幀（無逐幀換圖）。
   退回 sprite 的 20 顆不受影響。
4. `SizeModule.z` 未用於 billboard（正確）；若 Mesh 模式 z 影響頂點，需另案。

## 7. 夜班 6 裁定落地（2026-10-30）

夜班 6（`~/BA-Agent-Output6/`，N1–N14）把上一輪的 UNRESOLVED 大幅收斂。本節記錄
**已進引擎的實作**、**對夜班結論的修正**、以及**仍被資料卡住**的項目。

### 7.1 已實作

| 項 | 實作 | 影響 | 驗證 |
|---|---|---|---|
| N1 UV 幀 | `frame=floor(v×N)`＋保險 clamp（原已如此）；SingleRow 支援 `rowMode=1` 隨機列（`p.uvRow`） | floor 為 native 指令級定案；全庫 SingleRow 皆 `rowMode=0`，行為不變 | `golden_uv_vectors_test.mjs` 156 幀 |
| N2 逐軸尺寸 | `h=(size3D?startSizeY:startSize)×solY`（原已如此，golden 逐值確認） | 19 顆「size3D=false 但 startSizeY≠x」由既有條件自然豁免 | golden 312 尺寸 |
| N4 pivot | `particlePivotOffset()`：`offset=(pivot.x·W, −pivot.y·H)`（y 反號、隨粒子旋轉；z 在正交 2D 不投影） | 98 顆非零（37 顆 y=0.06、22 顆 y=−0.5） | `psr_render_test.mjs` |
| N4 flip | `particleFlipSigns()`：出生逐軸抽 `rng()<flip ⇒ 鏡射`；sprite 用負 scale、mesh 用 shader `uFlip` | 58 顆（33 顆 U=0.5、13 顆 UV 各半、9 顆 U=1.0） | 同上 |
| N6 mesh wrap | `meshGeometryFor()` 標記 `uvWrap`；`makeLayerMesh()` 對該些貼圖設 `repeat` | 8/50 mesh（sea2 U −0.0146..1.1714、sea3 −0.0531..0.668 等） | 同上（8 個） |
| N7 subEmitter tex | `PARTICLE_TEX_BY_MAT` 補 4 個 per-lobby 材質 pathID → Splash／Water 貼圖 | 35/35 目標不再 `tex=None` 早退；同材質的 19 顆旁系系統也一併恢復（共 54 顆） | 同上（35 條＋貼圖檔存在） |
| N14/EB-1 trail | `trailPaletteAt()` 的 colorOverTrail 改取 `1−u`（粒子端梯度 t=0） | 17 條 Oil trail 的漸層不再反轉 | 同上（Oil_01） |
| N13 golden | `assets/data/golden_uv_size.json`＋`tests/golden_uv_vectors_test.mjs` | 26 系統 ×6 取樣＝496 斷言 | `test:unit` |

新增 A/B 旋鈕：`pivot=0`、`flip=0`（關閉 N4 的兩項）。

### 7.2 對夜班結論的修正

- **RT-1（SingleRow 隨機列）的列舉寫反了**：Unity `ParticleSystemAnimationRowMode` 是
  `Custom=0, Random=1, MeshIndex=2`（官方 API 文件；UnityCsReference）。夜班寫成
  「0=隨機／1=自訂」，若照抄會把全庫 2 顆 SingleRow（`rowMode=0`）從固定列改成隨機列。
  N13 自己的 golden 對 `ch0069_home/particle` 六個取樣都期望 frame 0，正好反證。
  引擎只對 `rowMode=1` 抽列；`rowMode=0` 需 `startFrame`（dump 仍缺）→ 目前第 0 列。
- **N6「UV 越界 8/50」與引擎標記一致**；其中 6 個只是半 texel 內縮（±0.06），設 repeat
  對它們無害（UV 仍在取樣範圍內），真受益者是 sea2/sea3。
- **N7 貼圖已補**：`FX_TEX_Splash_01`（256²，common）／`FX_TEX_Water_2`（128²，ch0095）／
  `FX_TEX_Water_Trail_1`（128²，misaki）＋`FX_TEX_Noise_06` 已用 UnityPy 從 bundle 抽出到
  `assets/particles/common/`（build 產物，gitignore；`copy-assets` 不碰 particles）。
  新環境若沒有這些檔，`particleTex()` 會退回 `makePlaceholderTex()`（軟邊圓光）——
  仍可執行，只是子粒子是佔位外觀。
- **N4 pivot 的尺寸來源**：native 讀的是 `sizeMax−sizeMin`（可能為 build 常量，見
  PSR_RENDER §7.4 UNRESOLVED）；引擎用「該幀最終尺寸」近似。對常數 startSize 的 98 顆
  等價，對有 sizeOverLifetime 的少數會有比例差。

### 7.3 仍未實作（資料或渲染能力缺口，非漏讀）

1. **10 個非平面 mesh 的 z**（FX_Fire zExtent 14.1）：`mesh_geom.json` 只有 xy；要畫真
   3D 體積需同時補 z 與相機投影，超出目前 2D mesh shader 能力。
2. **`startFrame`**（SingleRow Custom 列）與 **emitter rotation**（alignment=2 的 127 顆
   billboard）：dump 無此欄位。
3. **`sortMode` 49 顆**：native 已解為透明排序鍵；本站按出生序繪製（≈YoungestInFront），
   且 49 顆中大量為加法混合（順序無關）——裁定低優先，不做逐幀重排。
4. **RT-2 重力量綱**（66 顆）：`grav` 仍在螢幕 y 累加、用 `velMul` 換算；要收斂需把重力
   併入 GO 空間加速度，會動到已驗收的 dust 家族，留待目視仲裁。
5. **N8 的 118 顆 alpha 全程 0**：資料為真（模組關閉/透明），引擎畫了也不可見；不影響正確性。
6. **N5 的 trail U 沿尾**：native 已定案 U=沿尾；本引擎的緞帶是「逐段精靈」近似，每段
   用整張貼圖（沒有把 U 參數化到段內）。全庫 17 條 trail 的貼圖是徑向對稱光斑
   （N5 §3 剖面 ρ<0.02），所以目前沒有可觀察差異；若未來出現有方向梯度的 trail 貼圖，
   需改成自訂 ribbon mesh 才能正確沿尾取樣。

### 7.4 驗證

- `npm run test:unit` exit 0：tar 35／net 5／bgm 16／post 27／cap 7／mesh 9／uv+size 35／
  **golden 496**／**psr 23**。
- `node --check renderer/app.js` 通過。
- 未做實機目視：pivot/flip 會改 98／58 顆的畫面位置與鏡射，需 `pivot=0`／`flip=0`
  對照驗收；subEmitter 貼圖目前是佔位圖。
