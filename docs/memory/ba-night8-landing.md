---
name: ba-night8-landing
description: 工單 8 落地（2026-10-31）——**alignment=2 不是 no-op：127 顆中 94 顆錨點 roll
  非恆等**（已接 anchorRoll）；trail 兩個休眠 bug 修正；mesh 幾何 55/55 補齊；CD
  時間輸入定案＝age/startLifetime（每顆）
metadata:
  node_type: memory
  type: project
  originSessionId: sess_06df2086-6ace-4efd-8be0-489266a598c6
---

夜班 8（`~/BA-Agent-Output8/`，N1–N7 全交無跳號）的白天落地。文件
`Player/docs/particle-fidelity-round8.md`。

## 三個已落地

1. **錨點 roll（推翻我原本的 no-op 裁定）**：夜班掃 127 顆 alignment=2 非 mesh 系統的
   發射器 Transform 全鏈 → **94 顆 roll 非恆等**（22 廳，waterfall 157°/178° 最極端）、
   33 顆安全；出平面傾角 ≤0.02（純 roll）。資料 `assets/data/alignment_roll.json`
   （`{ps_pid: deg}` 95 筆），引擎 `p.anchorRoll` 進 `rotOut = -(rot0+rotOL+anchorRoll)`；
   A/B 閘 `?anchorRoll=off`。**符號未用遊戲畫面裁決**（夜班指定 ch0188/ch0293 waterfall）。
2. **Trail 兩個休眠 bug**：sizeAffectsLifetime 應乘粒子 SIZE（舊碼乘 p.life 秒數）、
   widthOverTrail 參數化方向反（應 `1−u`）。17 顆皆休眠 → 畫面不變，屬正確性修正。
3. **mesh 幾何 55/55**：5 個缺口（neru Sphere_Distort×2、ch9999 Circle_01、ch0113
   Flare_1/Flare_Circle）在 `prologdepengroup-assets-_mx-effectsfreezed-mesh-*`；
   補進 Assets `mesh_aabb.json` 後重跑 `extract_mesh_geom.py`，Player 50→55。
   UV 越界集合 8→10，測試改成「成員必須在」不寫死總數。

## 夜班的其他定案（不改碼）

- **fudge 判別式＝超遊戲近似**（非機制還原）：`depth+k×fudge` 累計 12 條路徑排除、
  PSR+0x1e0 全 .text 零讀者、sortMode=4 no-op；`renderOrder==m_SortingOrder` 5,220/5,220。
- **CD 時間輸入＝`age/startLifetime`，每顆粒子各自 Evaluate**——當時只有 data＋結構
  證據，**工單 9 已 native 閉合**（且發現 Evaluate 輸出要再乘 `m_Scalar`，見
  [[ba-cd-trail-native-closed]]）。
- maxParticleSize 永不咬（門檻 ≥1101px vs 實際 540px）→ 引擎 no-op。
- tsurugi 漂移：粒子側四嫌疑全排除，在 sprite 通道消費端。

## Step_0 家族（同日接上）

- `DSFX/FX_SHADER_Step_0`：漸進揭示（遮罩亮度 ≥ 門檻才顯示主圖）＝ch0172 油漬。
- **varying 對映最特別**：UV 在 T3、CD1 全四分量在 T4（x=門檻、zw=主圖偏移）、
  CD2.xy 在 T5（遮罩偏移）→ 家族表直接寫 `varyings` 表達式，不靠推導。
- **`_Tex_Main` 常為 null**（Unity `def_texture="white"`）→ 缺 slot 綁 `Texture.WHITE`；
  init 也不再因「主貼圖 null」濾掉有 slot 貼圖的 DSFX 系統。
- **CH0172_home：21 → 69 系統全綁 DSFX**（原本 48 顆整顆不畫），console 0 錯。
- 測試 98 assertions。

## Step_Distort_0／Matcap_0（同日）

- **Step_Distort_0（42）✅**：varying＝UV 在 T3、CD1 在 T4、CD2 全四分量在 T5；
  CH0113 13→17 系統、DSFX=17、console 0 錯。
- **Matcap_0（50）⚠️ 已接未驗**：2D 正交 → MatrixV＝identity、面法線 (0,0,+1)
  → 化簡成 matcapUV=(0.5,0.5)＝中心色常數（A6 退化）。本機無 Matcap 廳素材。
- **1a 兩族（50）❌ 未接**：卡在頂點端 varying 組裝（T3.zw／T5 是 vertex 用
  `_CustomData_*XYXY` 選擇器乘出來的，夜班只交 fragment）。照名字猜會做出
  「位置錯」的粒子，比退回 Sprite 更糟——**要解 1a 的 vertex blob 再動**。

## 剩餘（已收束）

**9 個家族全接，5,298/5,335（99.3%）走真 shader**：Additive_0／AlphaBlend_Add／
AlphaBlend_0／Mask_0／Distort_0／Step_0／Step_Distort_0／Distort_1a／
Double_Distort_1a。剩下 19 顆小家族（Mask_Channel 3、Explosion_Smoke 2、
AlwaysView 2、2_Roz 5、WAKAMOFire 7）多為單廳點綴，低優先。
測試：`dsfx_loader_test` 111、`custom_data_test` 34、`test:unit` 全綠、`vite build` exit 0。
實機 PASS 五廳：CH0113／CH0172／CH0188／CH0334／CH0302（console 全 0 錯）。

**anchorRoll 的符號不是 50/50（更正）**：Unity 左手座標繞 Z 正角＝螢幕逆時針，
Pixi y 向下正角＝順時針，所以 Unity 角 → Pixi 要取負；引擎既有
`rotOut = -(rot0 + rotOL)` 已是這個慣例，anchorRoll 加在同一個括號內即自洽。
夜班寫「符號待目視」是保守，數學上已閉合。

**Matcap 無法在本機驗證**：它只出現在 5 個 `*_multi_home` 廳，而 JP 包裡**沒有**
`assets-_mx-spinelobbies-<x>_multi-*` bundle、`lobby_index` 也沒有這些廳。
`MatrixV＝identity` 不是對遊戲的假設，而是我們自己渲染器的性質（Pixi 2D、相機軸對齊），
面法線 (0,0,+1) 是從幾何算的 → matcapUV=(0.5,0.5) 是推導結果。



## custom data stream（同日接上）

- **t ＝ `age/startLifetime`（正規化歲數），每顆粒子各自 Evaluate**（N3 定案）。
- 取樣器 `renderer/custom-data.js`（MinMaxCurve 三模式；19 assertions）。
- 資料 `assets/data/custom_data_curves.json`（138 顆 enabled CDM，鍵＝system_pid）。
- `dsfxBindingFor()` 對 CDM 改標 `needsCD`；查不到曲線才退回 Sprite。
- 逐顆每幀寫 `uCD`/`uCD2`，vertex 依家族塞進對應 varying。
- 實機：CH0113 DSFX 7→9、CH0302 21→23、console 0 錯。
- 覆蓋：已實作家族吃到 68/138；其餘 70 顆等 Step_0／Step_Distort／1a 家族。


## 範圍修正（2026-10-31 晚，重要）

使用者只有 Hanako／Kayoko／Yuuka 三廳，而這三廳**全是 Additive_0**（13/15/4＝32 顆）、
沒有 CD／fudge／trail／anchorRoll。⇒ 本檔列的 6 個新家族（317 顆）對他的體驗是
**零收益**；驗收應以這三廳的像素級對拍為準，不是全庫覆蓋率。詳見
[[ba-user-lobbies-scope]]。

## trail lifetime 的可判定性（同日）

17 條 trail 的 `lifetime` **全部是 scalar 1.0** → 「秒」與「粒子生命倍數」兩讀法
在資料上不可區分（Oil 粒子壽命 0.7–1.0s，差 0–30%）。

**已裁決（工單 9，native）**：是**粒子生命倍數**（`0x99251c` `fdiv s0,s0,C[i]`），
引擎已改成 `trailLife = lifeV × p.life`。詳見 [[ba-cd-trail-native-closed]]。

## 相關

- [[ba-user-lobbies-scope]]、[[ba-dsfx-multitex-mesh]]、[[ba-particle-sorting]]、
  [[ba-particle-unimplemented-inventory]]

## 1a vertex 已解（同日）

**不必反組譯**：vertex 原文在 `Assets/spike/dsfx_shaders.json`（`in_TEXCOORD1`=CD1、
`in_TEXCOORD2`=CD2、`in_TEXCOORD0`=UV；選擇器是材質 m_Colors 的 vec4）。
- `Distort_1a` ✅ 已接（`cdKind:'distort1a'`，`custom-data.js` 的 `distort1aVecs`）。
- `Double_Distort_1a` ✅ 已接（`cdKind:'doubleDistort1a'`，T5.xy=G distort（無 tiling）、
  T5.zw=main、T6.xy=mask、T3.zw=R distort；需要 T6 varying＋uCD4）。
  CH0188_home 22 系統全綁、console 0 錯。

## UI 稽核（285 廳側欄）

效能問題不在排序/CSS（實測 <0.4ms、無合成層），在「每鍵重建 ~2,000 DOM 節點」。
已修：搜尋 150ms debounce＋IME 守衛、KR 語音預建 Set、`lobbyGroupInfo` 的
`Object.keys(LOBBY_INDEX)` 快取。實機驗證：284 列、搜尋 hanako→2 列。
未修：14 個 `CH####` 廳沒有名稱來源（students_data 無 `ch0*` 列），不造名。

## 粒子語意稽核（2026-10-31，6 項已修）

1. **actWin 的 1e9 哨兵**：idle 時 t=Infinity → `Infinity < 1e9` false → 1010 顆
   （986 顆靜態 active）被誤關。修：`b>=1e9` 視為 Infinity。
2. Cone(4) 不套 length（只有 ConeVolume 8/9 用）——288 顆、47 顆 >500px。
3. Rectangle(18) 忽略 scale.z——17 顆。
4. prewarm rate 用 `min(life,duration)`——811 顆過填。
5. prewarm 推進位置（`prewarmAdvance`）——3693 顆不再堆在發射器。
6. burst `cycles>=1` 按 repeat 連發＋prewarm 補殘粒——65 條／1313 顆。

已補：burst `probability`（dump 新增欄位＋引擎三處擲骰；全庫 6 條 <1）。
已補完：
- **intro 無窗系統**改「停發＋自然死亡」（`sys.noEmit`），不再硬清——50 顆。
- **Sphere(0)/Hemisphere(2)** 改 3D 體積取樣（`r=radius×cbrt(th³+u(1−th³))`，
  半球取 +Z）——27 顆不再被壓平。

**粒子語意稽核的 8 項全部收完。**
