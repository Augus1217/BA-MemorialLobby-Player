# tools/unityref — Unity 粒子語意的獨立參考實作

這個目錄是「Unity 直譯器」：用純 JS 重寫 ParticleSystem 的模擬語意（**不 import
`renderer/app.js`**），作為題庫的期望值來源、逐機制差分的 oracle、以及 mutation
testing 的基準。

## 模組

| 檔案 | 負責 | 證據等級 |
|---|---|---|
| `rng.mjs` | Unity xorshift128（InitState 0xf4c68 / get_value 0xf4d68） | PROVEN（6760/6760 逐值） |
| `curves.mjs` | MinMaxCurve 四態＋Hermite、MinMaxGradient、Gradient 鍵表 | PROVEN（C# 原文＋native 0x80cf2c） |
| `shape.mjs` | ShapeModule 型別取樣（Box/Sphere/Cone/Circle/Edge/Rectangle…） | PROVEN；ConeVolumeShell/Donut 無資料→UNPROVEN |
| `emission.mjs` | rateOverTime/rateOverDistance/bursts/startDelay/looping | PROVEN；burst t==duration 邊界已於 2026-11-23 修復（native 0x969d7c） |
| `motion.mjs` | force→radial→gravity→orbital→speedModifier→clamp→drag→積分 | clamp/drag native PROVEN；drag 寫回已於 2026-11-23 落地（native 0x97822c） |
| `lifetime.mjs` | size/rotation/color/colorBySpeed/sizeBySpeed/UV | PROVEN（M-series 修正後的語意） |
| `projection.mjs` | scalingMode 三路、vAxes 投影、pivot/flip | PROVEN（FORMULAS.md 公式 1） |
| `system.mjs` | 全系統狀態機（出生取樣順序＝引擎 RNG 契約、prewarm、環形缓冲、子發射器 type 0 birth） | 出生順序＝引擎契約；prewarm 為固定步模擬 |
| `questions.mjs` | 題庫生成器（每題含 expected/choices/trap/evidence/verdict/run） | — |
| `engine_extract.mjs` | 從 `app.js` 抽純函式與 inline 區塊（mutation 用） | — |
| `mutations.mjs` | 37 個已知 bug 的文字注入表 | — |

## 五層驗證

1. **機制級差分**（`tests/interp_diff_test.mjs`）：全 5,849 系統 × 曲線/尺寸/旋轉/
   顏色/UV/clamp/drag/emission/projection。目前 **3,389,426 checks、0 mismatch**。
2. **運動管線差分**（`tests/interp_motion_block_test.mjs`）：直接抽 `app.js` tick 的
   真實區塊，跑一步比 q/speedNow。目前 **175,470 checks、0 mismatch**。
3. **形狀差分**（`tests/interp_shape_block_test.mjs`）：抽 spawnParticle 的 shape
   區塊，同一 seed 比 g/ox/oy。目前 **87,735 checks、0 mismatch**。
4. **逐粒子 trace**（`tests/particle_trace_probe_main.js` → `tests/interp_trace_compare.mjs`）：
   Electron 內用同一組出生參數重播，逐幀比 q/v/尺寸/alpha/frame。**FPS=60 一次
   取樣＝一個 tick**；四廳 18,924 樣本、0 超容差（CH0184 7,174、Hanako 2,770、
   Kayoko 7,015、Yuuka 1,965）。20fps trace 只用於大樣本普查，不判 bug。
5. **Mutation testing**（`tests/mutation_harness.mjs`）：37 個已知 bug 注入後重跑
   題庫；目前 **37/37 全數檢出（100%）**。
6. **子發射器**（`tests/interp_subemitter_test.mjs`）：全庫 35 顆 subEmitters
   （type 0 birth）用同廳 registry 模擬 2 秒；目前 **35/35、0 fail**（含機率、
   properties 繼承、目標系統粒子推進）。
7. **已修項的回歸**：
   - `tests/drag_writeback_test.mjs`：7 顆 drag>0；固定版逐值一致、舊版最大
     Δq=1.425（Sweat）。
   - `tests/burst_edge_test.mjs`：80 顆 burst t==duration；引擎 80/80 在邊界補發、
     首發在 startDelay+t ±0.002。
   - `tests/uv_frame_wrap_test.mjs`：1,786 顆帶 uvTiles；引擎/參考逐值一致，
     wrap 與舊 clamp 在 1,971 個取樣點不同（`?uvwrap=0` 可回舊行為）。
   - `tests/particle_sort_mode_test.mjs`：sortMode=2 共 23 顆（18 alpha）；
     逐粒子 zIndex 單調性＋app.js 閘門。

題庫自測：`node tests/questions_selftest.mjs --lobbies=all` →
**143,870 題、0 fail、412 UNPROVEN**（UNPROVEN 不計分，但會列出 mismatch）。

## 跑法

```bash
cd ~/BA-MemorialLobby-Player
node tests/interp_diff_test.mjs
node tests/interp_motion_block_test.mjs
node tests/interp_shape_block_test.mjs
node tests/interp_sim_smoke_test.mjs
node tests/questions_selftest.mjs --lobbies=all
node tests/mutation_harness.mjs
```

trace（一次一廳，跑完 `pkill -x electron`；**FPS=60**）：

```bash
DISPLAY=:0 LOBBY=CH0184_home OUT=/path/trace.json WAIT_S=35 SETTLE_S=6 DURATION_S=3 FPS=60 \
  npx electron tests/particle_trace_probe_main.js
node tests/interp_trace_compare.mjs --trace=/path/trace.json --lobby=CH0184_home
```

lobby key 用 `assets/data/lobby_index.json` 的精確大小寫（`CH0184_home`、
`Hanako_home`、`Kayoko_home`、`Yuuka_home`）；用錯會 fallback 到 ORDER[0]。

Trail 的量化 A/B（凍結畫面，唯一差別是拖尾層）：

```bash
DISPLAY=:0 LOBBY=CH0172_home OUT_DIR=/path/ab SETTLE_S=8 \
  npx electron tests/trail_ab_probe_main.js      # 產 *_ab_on.png / *_ab_off.png
python3 ~/BA-Agent-Output39/data/prep/t3_work/trail_ab_compare.py /path/ab CH0172_home
```

探針用 `window.__baSetTrail(on)` 切換拖尾精靈、`__baApp.ticker.stop()` 凍結場景，
所以兩張圖可以直接逐像素相減（8× 差異圖會把拖尾層的形狀畫出來）。

## 已知未證（UNPROVEN，題庫不計分）

- **randomPositionAmount（2026-12-16 R2/R3 PROVEN，已落地）**：抖動 = `rpa × 單位球面均勻向量`
  （z=2u2−1、φ=2πu1、r=√(1−z²)）× `m_Scale`（逐軸），於 local shape 空間（旋轉前）加入；
  無 0.5 係數、基準不是 radius（`r2_randompos_native.md`）。`shape.mjs` 預設
  `randomPosMode: 'native'`；`'product'`/`'unity'` 僅保留作舊語意對照。
- **shape m_Scale（非盒系，2026-12-17 R3 PROVEN，已落地）**：native M1 = R(m_Rotation)·diag(m_Scale)
  對 sphere/cone/circle/edge 等非盒取樣也套（盒系 scale 已是全尺寸）；`m_Position` 平移在
  R·diag(scale) 之後才加、不經 m_Rotation（`r3_shape_scale.md`）。
- **Force/Radial/Gravity/Orbital 互序**：native 只釘死 velocity→clamp 與 gravity
  不乘 scale；四者互換在 dt→0 等價（二階差異）。
- **ConeVolumeShell / Donut**：本庫 0 顆，實作標 UNPROVEN。
- **渲染層**（soft particles、trail、bloom）：不在模擬器範圍。soft particles 已結案＝
  INERT（材質屬性存在但 shader 沒有實作）；Trail 是 T2 的「逐段精靈近似」結構缺口
  （休眠，A/B 截圖未見接縫）。sortMode 0/1/2/3/4 都已處理（2→按年齡反轉、1/4→按 z）。
- **moveWithTransform / emitterVelocityMode / cullingMode / useUnscaledTime /
  Z 尺寸**：emitterVelocityMode／cullingMode／useUnscaledTime／Z 尺寸 T2 判 idle 下
  INERT；**moveWithTransform = `MainModule.simulationSpace`（2026-12-16 R1 PROVEN）**：
  runtime MainModule+0x48 的 32-bit enum（clamp[0,2]；getter/setter 0x9571ac/0x9571b8），
  **0=Local、1=World、2=Custom**；`moveWithCustomTransform` 是 +0x50 的 `PPtr<Transform>`
  （`r1_movewithtransform_native.md`）。全庫 `lobby_particles.json` 5,799=0(Local)／
  50=1(World)、無 2；引擎一律當 Local → 只有這 50 顆 World（13 廳）在發射器相對場景
  移動時可能不同（idle 0–12px/3s，intro 骨骼 1,357px），**未改產品**。

## 已修（2026-11-23）

- **burst t==duration**（80 顆）：native 0x969d7c..0x969e08（wrapped end +1e-4）
  證明邊界要發；引擎改成跨 loop 補發一次（`tests/burst_edge_test.mjs` 80/80）。
- **drag 寫回**（7 顆）：native 0x97822c/0x978244/0x978260 把 drag 結果寫回速度流；
  引擎在 drag>0 時寫回（orbital/spd 先拆掉），`tests/drag_writeback_test.mjs`
  固定版逐值一致、舊版最大 Δq=1.425。
- **UV 貼圖集幀索引 wrap**（1,567 顆／177 廳）：舊版 `floor((curve+startFrame)*n)`
  夾到 n-1，讓「frameOverTime 平 1.0＋隨機 startFrame」全部停在最後一格。
  Unity 手冊：Cycles＝序列在生命期內重複、Start Frame＝逐粒子相位 → 幀索引要對 n
  取模。改成 wrap（`?uvwrap=0` 可回舊行為）。**證據等級＝官方文件＋資料面作者意圖，
  指令級 native 尚未取證**（T3 班原生取證失敗，見 `t3_uvframe_verdict.md` 的缺口說明）。
- **sortMode=2（OldestInFront）**（23 顆，18 顆 alpha）：引擎系統內順序是「最新在
  最前」，與 OldestInFront 相反。改成對這 23 顆開 `container.sortableChildren` 並
  每幀寫 `zIndex = -(life-age)`（`?sortmode=0` 可回舊行為）。

## 加一個 mutation

在 `mutations.mjs` 加 `{id, mech, find, replace, note}`；`find` 必須在 `app.js`
恰好出現一次（harness 會驗）。跑 `node tests/mutation_harness.mjs` 看是否被題庫
檢出；若 MISSED，先補一題（資料面或 `__unit__` 合成題），再重跑。

## 加一題

在 `questions.mjs` 的系統迴圈或 `__unit__` 段加 `add({...})`。`expected` 用
參考實作算；`run(engine)` 用 `engine_extract` 抽出的真實函式算。`verdict` 標
PROVEN/UNPROVEN；UNPROVEN 不列入必須全過。
