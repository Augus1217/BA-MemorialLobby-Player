---
name: ba-emission-and-activation-gaps
description: 2026-10-31 第十輪粒子——**87 顆（44 廳）從來沒發射過**（emissionRateOf 對 scalar
  模式讀錯欄位）＋prewarm 在貼圖未就緒時推進 burst 排程；貼圖重名後綴與多貼圖主貼圖；
  **activation 窗只涵蓋 175/277 廳**，無資料的廳漏 37 顆 intro 特效
metadata:
  node_type: memory
  type: project
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

接最後幾族 shader 時挖到的四個「靜默」問題，全部會讓畫面少東西但**不報錯**。

## 1. emissionRateOf 對 scalar 模式讀錯欄位（87 顆 / 44 廳）

`lobby_particles.json` 的 `emissionRate` 是去正規化副本，少數系統是 0，真值在
`emissionRateCurve.v`。舊碼：

```js
if (rc && rc.mode !== 'scalar' && rc.mode !== 'constant') return mmcAt(rc, 0, rng);
return d.emissionRate || 0;          // ← 87 顆這裡是 0
```

受災：WAKAMOFire 的 5 廳火（0 vs 10）、nonomi ×6、ch0188 ×3、ch0058 水花、
ayane boke…共 **44 廳 87 顆從頭到尾沒發射過**。
修：scalar/constant 取 `rc.v`，沒有才退回 `emissionRate`。
探針：`tests/emission_rate_test.mjs`（全庫掃描＋原始碼守衛）。

## 2. prewarm 在貼圖未就緒時仍推進 burst 排程（整族空白）

`spawnParticle()` 在貼圖未載入時不新增粒子（設 `emitT=0.25` 重排），但
`prewarmRefill` 的 burst 段照樣把 `burstState.next` 推到 loop 末端
（airi 櫻花 0 → 2.05）→ 載入完成後要再等兩個**模擬秒**才發。
修：`if (sys.parts.length === partsBefore) continue;`。

## 3. 貼圖名：Unity 重名後綴不是檔名；多貼圖家族不等主貼圖

- `FX_TEX_Cherryblossom 1`（重名後綴）→ 實際檔案是 `FX_TEX_Cherryblossom.png`。
  `texNameVariants()` 會再試去 ` \d+`／`(\d+)` 的名字。
- WAKAMOFire 系統的 `tex` 是**材質名**（`FX_MAT_WakamoLobbyFirePtcl`），根本沒有 PNG；
  舊版 `spawnParticle` 一律先等主貼圖 → 永遠卡住。修：`family.textures` 存在時
  不等主貼圖（shader 只採樣 slot）。

## 4. activation 窗只涵蓋 175/277 廳 → 無資料的廳漏 37 顆 intro 特效

`activation_windows.json` 缺 102 廳。舊規則「祖先 inactive 且無窗 → 丟掉」在這些廳
連 intro 專屬系統都丟（ch0092 的 particle1/particle2）。修：`!actWin && !sys.intro`
才丟；intro 旗標是錄影聚類證據，tick 端 intro＋無窗＝intro 期發、之後停發自然死亡。
全庫靠這條救回 **37 顆**。

## 5. tick 的 burst 被「貼圖載入」吞掉（同類第三個）

`spawnParticle()` 在貼圖未就緒時不新增粒子，但 tick 的兩個 burst 分支照樣
`firedCount++` / `next` 前進 → `cycles=1` 的系統（ch0355 smoke、ch0092 particle1）
**永遠 0 顆**。修：兩分支都加「沒生粒子就不消耗」守衛。

## 覆蓋率（同日收尾）

**5,320 / 5,335 = 99.72%**。未綁的 15 顆全是本來就不會發射的空容器
（14 顆 `FX/General Unlit VertexColor` emissionRate=0／無 renderer ＋1 顆無材質）
→ **所有會發射的系統都走真 shader**。

最後兩族：`Step_0_MXChar` 3（varying **T4=uv／T5=CD1／T6=CD2**，blend 由材質
`_SrcBlend/_DstBlend` 決定，取非 dither 變體）與 `Explosion_Smoke_Blur_0` 2
（T3/T4/T5；**原文尾端有抽取雜訊「孤立 y」，patch 要截到最後一個 `}`**，否則 shader
編不過）。

## 探針紀律

- 一次性特效（`looping=false`）**只看最後一幀會誤判 0**——要取樣峰值
  （`tests/dsfx_family_probe_main.js`，`DUMP_SYS=1` 可看 clock/burst 排程）。
- 亮像素判準改「比例 >0.1% **或** 絕對 >500」：CH0188 實測 812 亮像素＝0.03%，
  原本的比例門檻會把稀疏但正常的廳判成隱形。

## 相關

- [[ba-dsfx-multitex-mesh]]（九族與 uTint 隱形事故）、[[ba-verify-output-not-state]]、
  [[ba-user-lobbies-scope]]

## 6. 「有沒有東西被靜默漏畫」（2026-10-31 使用者追問）

兩個新儀器，把這個問題變成可量的：

- **`particleGate()`**（app.js）：三個丟棄判準抽成單一函式，init 與普查共用。
  普查若自己重寫規則就等於自我安慰——這是刻意的結構。
- **`tests/particle_census_main.js`**：載入任一廳後掃全庫 277 廳／5,335 系統。
  實測 **4,820 建立 + 502 inactive-no-window + 13 no-texture**，帳平；
  「建立但資料上永遠不生粒子」**0**。
- **`Assets/scripts/audit_no_silent_drops.py`**：對 502 顆逐一回原始 prefab＋timeline
  查證（用系統 gameobject 的**完整節點路徑**比對 m_IsActive 曲線路徑，不能只比
  GO 名字——同名節點散在變體組）。結果 **有開啟證據卻被丟棄 0**、
  稽核器與 dump 的 inactive 判定 **mismatch 0**、無法定位 0。3.3 秒，已進 CI lint。

## 殘餘風險（唯一還可能「遊戲有、我們沒有」的地方）

502 顆全部是「prefab inactive ＋ timeline 沒有任何 m_IsActive ＋ 非 intro」。但：

- **171+ 顆集中在 `FX_Intro*` 群組**、`ch0138_home` 更是**整廳 13 顆全被丟**（該廳
  兩個 FX 群組 `FX_01 _m`／`FX_0_00` 都 prefab-inactive、timeline 只有 Glow 一條）。
- 這些群組可能是**變體組**（_1/_2/_3、_m…），遊戲用 Animator／腳本／時段挑一組。
  timeline 沒有線索，畫全部會重複、畫零個可能漏——**只能靠遊戲畫面裁決**。
- 13 顆 no-texture 是 `FX/General Unlit VertexColor` 的空容器（無貼圖、無 renderer）。
