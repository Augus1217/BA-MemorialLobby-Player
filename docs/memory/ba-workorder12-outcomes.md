---
name: ba-workorder12-outcomes
description: 工單 12（2026-11-01，約 2 小時）——**白天的「多 17% 暗像素」是相位假象**；
  貼圖/mipmap/PMA/邊緣/post 全部逐值 parity；全庫**零 Bloom／零 Tonemapping**； 唯一硬殘差＝樹叢最暗
  texel（80–95 bin，遊戲恆 0.0% vs 我們 1.7–5.9%，根因 UNRESOLVED）； **water mesh 已結案（alpha
  0＝畫不出來，不是缺口）**；22 廳 extra mesh 是真缺口但無真值可驗； **zTest 重校後 252 顆跨越角色平面但使用者三廳只有 5
  顆**
metadata:
  node_type: memory
  type: project
  originSessionId: sess_e85e5c0f-5d9d-4b06-a6b1-113677a61869
---

## 一句話

**顏色其實幾乎全對。** 白天量到的「我們比遊戲飽和 / 多 17% 暗像素」是**相位錯位**造成的
假象；扣掉之後只剩樹叢最暗一層 texel 的 10–15 luma 殘差，根因未解。

**完整性方面（白天傍晚更新）**：Hanako 的水面**不是缺口**（見下方「白天續做 §1」）；
真正沒畫的是 **19 廳的 extra mesh**（Quad/LensDirt 光暈），但那 19 廳沒有真值可驗。

## 已排除（每一項都有實驗，別再查）

| 假設 | 結果 |
|---|---|
| VP9 壓縮 | 同參數重編碼 +59.1%→+59.0% |
| Panini 幾何 | 公式＋C# 參數逐行全等；亞像素實測 0.05–0.20px 符合預測 |
| 全域色彩分級 | 平塗色塊 Δ≤8.7 |
| Glow 沒畫 | intro 閃白 quad |
| **mipmap／取樣鏈** | 遊戲 `m_MipCount=1`（無 mip）、bilinear、aniso1、straight alpha；ETC2 解碼與我們 PNG **逐 texel 全等** |
| sRGB vs 線性過濾 | 80–95 差 ≤0.1pt |
| **CA uv 空間 bug** | **夜班自己撤回**（見 [[ba-ca-uv-space-bug]]） |
| 粒子造成暗像素 | 隱藏後逐值吻合 33.4% vs 33.4% |
| post 鏈 | Hanako 無 c/s/g/l/gm/cf ⇒ 恆等 |

## 全庫後處理普查（277 廳，重要）

- **Bloom 元件：0 廳。Tonemapping：0 廳。** ⇒ `lobby_post_config.json` 的 bloom int 0.5
  **不來自任何 lobby Volume**，app 預設關 bloom 的影響是 0。
- 會改像素的 override 只有 **15 條，全部在 `_C`（intro）profile**（ako/koharu CF×2.0、
  ch0317 contrast 68、ch0325 hueShift−86、ch0347 sat 10、其餘 10 廳 CF 色偏）。
- **idle 基礎 profile：除 postExposure（= cfg.e，2^5.5=45.25）外全庫零色彩操作。**
  ⇒ Hanako 的 idle 結論可外推全庫。
- 三廳：hanako/kayoko ＝ CA＋LGG(gain 恆等)＋Panini＋DoF(inactive)，`_D`＝DoF active；
  **yuuka 只有 CA**。

## 未爆彈（只列不修，`data/bombs.json`）

| 炸彈 | 顆 | 最壞誤差 |
|---|---|---|
| zTest 逐深度 vs 二元前後 | 379 | proxy 粗估 **200 顆 >10%** ⇒ 建議實作逐粒子深度 |
| sortingFudge 當 0 | 841（114 廳） | 同廳重疊系統疊序錯；**風險對 1,360 對**（proxy 偏寬） |
| anchorRoll 符號 | 95 | 非對稱貼圖自轉反向 |
| sortMode 非 None | 49 | 加法混合下無感 |
| Matcap／Distort／Step／Mask | 50／112／75／72 | 中 |
| trail | 17 | ch0172 |
| 無貼圖丟棄 | 13 | 若貼圖存在＝整顆沒畫（**UNRESOLVED**） |

**多畫普查（T11）：0 嫌疑**——我們畫的每顆都有 emission 證據。

## 完整性缺口（最有價值的發現）

- **`hanako_home` 的 `water` mesh 是「非問題」**（2026-11-01 白天把它結案）：
  mesh `FX_water_wave_1`（95 頂點／273 index，bounds 20×18）在
  `spinelobbies-_mxcommon-_mxdependency-meshes`、材質 `FX_TEX_Waterwave_01` 在
  同家族 materials（夜班找 monoscripts/audio 找錯 bundle）。
  **材質 `_Color` = (0.198,0.198,0.198, alpha 0.0)**，且
  `waterMesh` 在**五個備份＋現行全部是 0 廳** ⇒ 那段渲染從沒跑過。
  程式註解早就寫了：「mesh 的視覺貢獻未證實（材質 _Color alpha=0＋頂點色負值，
  實際渲染可能極淡/不可見）」。⇒ **不是缺口，不用補。**
- **22 廳的 Quad/LensDirt 是真缺口**：那些材質 `_Color.a = 1.0`、blend One/Zero
  （不透明），是 `FX_TEX_*_light` / `FX_TEX_Lobby_Lensdirt_1` 這類**螢幕光暈貼圖**。
  我們的渲染器沒有一般的大廳 mesh 路徑 ⇒ 那 22 廳少一層光暈。
- **22 廳有活躍 extra mesh**（35 個 GO）：Quad_1/2（akane/eimi/karin/sumire/shiroko）、
  LensDirt_01/02（shun×4/shiroko/sumire/akane）、Cloud/WindowFX/Yuzu_bg/Wakamo_Scene…。
  我們的渲染器**沒有一般的大廳 mesh 路徑**（只有除錯用 `__dbgMesh`）。
- 其餘 SpriteRenderer 283 個＝Glow(intro)268＋15 個 **GO active=False**（遊戲 idle 也不畫）＝無漏。

## T12 golden test（已交付，`tests/color_golden_test.mjs`）

7 個平塗色塊 ±12 ＋ 樹叢 dark<40%。**三種情況都驗過**：
現行 PASS／`--demo-fail` FAIL 8 項／CA×3 真截圖 FAIL 2 項。

## 相關

[[ba-ca-uv-space-bug]]、[[ba-dynamic-scene-phase-matching]]、[[ba-workorder11-outcomes]]

## 白天補做的落地（Player `c751b2b`）

- **no-texture 13 顆拆成兩類**：2 顆是 HDR 白閃（`FX_MAT_Camera_Flash_3500`，
  `_MainTex` path=0、`_Color`=2.008、Additive_0、One/Zero）→ Unity 語意是
  「取樣預設白貼圖」不是不畫，已修（`'__white'` → `Texture.WHITE`）；
  11 顆是 **`MXDefaultMaterial`**（URP 預設材質，texs 全空）＝佔位用，丟棄正確。
  放行條件＝「認得出 DSFX 家族」，A/B 閘 `?notex=off`。census 13 → 11。
- **uPanini resize 落後一拍**已修（resize handler 補 `applyPostGrade`）。
- `tests/color_golden_test.mjs` 已併進 repo（`npm run color:golden`）。

## 白天續做（2026-11-01 傍晚）——三件事的收尾

### 1. Water：**結案，不是缺口**（四條獨立證據）

| 證據 | 內容 |
|---|---|
| mesh | `FX_water_wave_1`：95 頂點／273 index、y=0 平面、20×18 單位 |
| transform 鏈 | `Hanako_home`(scale 100) → All_Layer → FX_Hanako → water(scale 1.79, pos (1.12,-1.08)) → 換算後在 skeleton 空間是 **3580×3222**，位置 (112, 854) |
| 材質 | `FX_TEX_Waterwave_01`：`_Color = (0.198,0.198,0.198, **alpha 0.0**)` |
| shader | `DSFX/FX_Shader_AlphaBlend_Add_Distort_0`，我們的實作標 `colorAlpha: true`（`dsfx-shader.js:1138`）＋註解「輸出 rgb 已乘 alpha」＝premultiplied-over |

⇒ alpha 0 ⇒ rgb 也 0 ⇒ **完全畫不出東西**。加上那道 3580×3222 的平面若可見絕不可能看不出來。
**實作它等於畫空氣。** `waterMesh` 五個備份＋現行全空是正確狀態。

（夜班卡在 cab→bundle 找不到 mesh：他們查 monoscripts/audio，其實在
`spinelobbies-_mxcommon-_mxdependency-meshes` 與 `-materials`。）

### 2. zTest 重校（把夜班的「200 顆 >10%」收斂）

夜班的判準用 `axLen[2]` 但沒扣 `shape.enabled`。重算：

**z 跨度 = 發射器形狀 z 直徑（2×axLen[2]，僅 shape 啟用）＋ |z 速度|×壽命**

- near-plane 379 顆 → **252 顆跨越角色平面**（61 廳）
- **使用者三廳只有 5 顆**：hanako 3／kayoko 0／yuuka 2
- 前幾名廳都是別人的：ch0217(18)、kirara(13)、izumi(11)、ch0304(10)、airi(9)

⇒ **逐粒子深度是「61 廳的問題，但你手上三廳只有 5 顆」。** 優先度應據此重排，
不要為了 5 顆去改最熱的 spawn/tick 路徑（每顆粒子的 sprite 掛在 `sys.container`，
要拆成前/後兩個容器得動 spawnParticle／tick／bone-follow）。
資料：`~/BA-Agent-Output12/data/ztest_risk_recalibrated.json`

### 3. 22 廳 extra mesh：範圍確定，但**不可驗證**，沒有硬做

抽出 19 廳／31 個 GO。兩種：共用 quad mesh `10210`（Quad_1 scale 1827×3160 蓋滿畫面、
LensDirt 8×8）＋各廳自訂 mesh。材質 `_Color.a = 1.0`、貼圖是 `FX_TEX_*_light`／
`FX_TEX_Lobby_Lensdirt_1` 這類光暈。

**沒實作的理由**：那 19 廳沒有任何真值（使用者只有 Hanako 的影片），做出來無法驗證，
違反本專案的證據紀律。要做就得先取得其中一廳的遊戲畫面。

## 80–95 殘差：找到來源了（白天追加，2026-11-01 傍晚）

**不是編碼／解析度／濾波／色域**——是 **`hdr=1`（預設）的線性 RT ＋ 自研光線公式整體偏暗**。

### 排掉的四個（都可重跑）

| 候選 | 實驗 | 結果 |
|---|---|---|
| VP9 編碼 | 位元率掃描 2000k→120k（遊戲實際 1645kbps／27.4kbit/幀） | 6.19% → 6.67%，**紋風不動** |
| 內部渲染解析度 | `force-device-scale-factor=2`；**同一張 2× 圖** BOX vs NEAREST 降採樣（相位相同） | 2.08% → **1.97%** ⇒ 可忽略 |
| 額外平滑 | GaussianBlur 0→2px | 3.29% → 2.87% |
| 影片色域 | default / in_range=pc / tv→pc 三種解碼 | 全部 0.00% |
| 暗像素形態 | 連通塊分析 | **10 塊、最大佔 52%** ⇒ 大面積平坦區，不是邊緣 ⇒ 排除 AA/CA/濾波 |

### 決定性 A/B（6 幀序列 vs 遊戲 60 幀）

| 序列 | 80–95 中位 | luma 中位 |
|---|---|---|
| `hdr=1`（預設） | **2.48%** | 185.3 |
| `hdr=0` | **0.00%** | **192.3** |
| 遊戲 | 0.00% | 191.4 |

### 但 `hdr=0` 不是全域更好

| 色塊 | hdr=1 Δ | hdr=0 Δ |
|---|---|---|
| 天空 | **(0.4,1.3,5.2)** ✓ | (−9.9,−10.6,−3.6) ✗ |
| 臉頰 | (2.2,2.4,6.0) ✓ | (0.2,**−7.7**,−2.8) ✗ |

⇒ **hdr=1 亮部對、暗部偏暗；hdr=0 反過來。** 兩者各對一半，**不要翻預設**。

判讀：hdr=1 讓中位亮度低 6.1 luma 且**暗部跌幅大於亮部** ⇒ gamma/對比方向的誤差。
下一址＝用**純色測試圖**跑完整轉換鏈，驗 sRGB→linear 是否少套/多套一次
（比整張畫面容易定位）。報告：`Output12/data/followup_hdr_light_path.md`。

### 追加：轉移函數實測（真機制）

以 hdr=0 的亮度分箱看 hdr=1：

| hdr=0 區間 | 比值 |
|---|---|
| 40–80 | **0.212** |
| 80–96 | 0.621 |
| 96–128 | 0.809 |
| 128–160 | 0.901 |
| 160–192 | **0.998** |
| 224–256 | 1.004 |

**160 以上逐值相同，160 以下 `hdr=1` 選擇性壓暗部。** 不是常數乘法、不是固定 gamma
（擬合 1.27 在暗端嚴重低估）——是一個「只在暗部生效、亮部完全恆等」的壓縮。

頭號候選：**`prepareHdrLights` 的光線公式**（只在 HDR 路徑跑，亮部本來就飽和所以恆等）。
隔離方法：對「無光槽的廳」跑 A/B（關光線、只留線性 RT），把「光線公式」與「線性 RT 架構」分開。

### 隔離實驗：**是光效槽，不是線性 RT**（決定性）

藏 53 個光效槽（`HIDE_REGEX='light|flare|toplight'`）跑四組：

| 設定 | 樹叢 80–95 | 樹叢 luma |
|---|---|---|
| lights 隱藏 + hdr=1 | 4.72% | 186.0 |
| lights 隱藏 + hdr=0 | 6.04% | 170.7 |
| lights 顯示 + hdr=1 | 1.40% | 186.5 |
| lights 顯示 + hdr=0 | 0.00% | 195.5 |
| 遊戲 | 0.00% | 201.4 |

1. **線性 RT 架構沒問題**：藏掉光效時 hdr=1 反而比 hdr=0 好 ⇒ 早上「線性 RT 讓暗部偏暗」被否證。
2. **`prepareHdrLights` 幾乎沒畫出光效**：hdr=1 的光效只貢獻 **+0.5 luma**，
   hdr=0（kivo Screen）貢獻 **+24.8**。差 50 倍，且集中在樹叢。

修正目標：`renderer/app.js` L594 `prepareHdrLights`。先 dump 單一 slot（toplight=246）
烘焙後的 RGBA，判斷是「烘焙值太小」還是「合成時被吃掉」。
**不要**改成 hdr=0 預設（它的天空 Δ(−9.9,−10.6,−3.6) 較差，且用的是要淘汰的 kivo 近似）。

### 烘焙變體 A/B（收束，不再往下改）

| 設定 | 80–95 | 樹叢 | 全圖 |
|---|---|---|---|
| **base（現行，預乘）** | 3.65% | **190.6** | **207.72** |
| pmaBake=1（不預乘） | 0.00% | 194.5 | 224.74 |
| pmaBake=2（不預乘＋straight） | 0.00% | 233.2 | 237.52 |
| 遊戲 | 0.00% | 191.4 | 209.76 |

**現行 base 在總量上最接近遊戲（差 0.8／2.0）**⇒「預乘」決策是對的；
兩個不預乘變體把圖爆亮 +15~30，不能用。殘差只剩「半透明 texel 被預乘壓暗」這一小群。

**不再往下改的理由**：`prepareHdrLights` 對整頁套同一政策，但同一頁同時裝
背景槽（不透明、需預乘）與光效槽（半透明、預乘會壓暗）。要同時滿足得拆成兩張
2048² rgba16float 貼圖（≈32MB/頁），是記憶體 Trade-off，而目前總量只差 2/255。
下一址＝先量「半透明 texel 佔該頁比例」，<2% 就不值得做。

> ⚠️ 更正上一節的「差 50 倍」：那是**兩個路徑對半透明 texel 處理不同**造成的局部差距，
> **不是「光效沒渲染」**。用小時段單一數字下的結論太急——真正的判準是上表的總量欄，
> 而 base 在總量上最接近遊戲。`pmaBake=2`（不預乘＋straight）保留為 A/B 旗標（`d7b98ff`）。

## 交付與提交（Player）

- `c751b2b` no-texture 白貼圖 fallback ＋ uPanini resize 修正 ＋ golden test 併入 repo
- `d7b98ff` pmaBake=2 對照旗標（證實現行預乘才是對的）
- 測試總數 **18 份**（新增 `particle_notex_test.mjs` 11 斷言，含端到端用真 gate 跑）
- `npm run color:golden` 可跑 golden test
