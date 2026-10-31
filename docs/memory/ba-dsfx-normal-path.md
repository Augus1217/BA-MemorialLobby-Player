---
name: ba-dsfx-normal-path
description: BA Player DSFX shader 接進正常粒子路徑（2026-10-30）——第一輪 4 材質硬編；**第二輪改資料驅動：Additive_0 全綁 4,643 顆／258 廳，靠 dump 新增的 matShader／matTexST**；_Texture_ST=(0,0) 是序列化殘留（照傳會塌成單一 texel），實機錄影裁決要用 identity；直通 alpha 必須用 ImageSource（裸 TextureSource 永不上傳＝additive 全隱形）
metadata:
  node_type: memory
  type: project
---

**狀態（2026-10-30）：DSFX loader 已接進 `spawnParticle` 正常路徑**（第三條繪製分支
`p.dsfx`），不再是只有 `?dsfx=1` 的診斷探針。詳見 Player repo
`docs/dsfx-shader-loader.md` §正常粒子路徑整合。

## 事實與裁定

- **前提修正**：全庫沒有任何材質引用 `FX_SHADER_Flipbook_0`；ch0172 Oil_01 的
  「flipbook」是 UV module 2×2 sheet，shader 本體是 `Additive_0`（材質
  `FX_Dirt_02_F_04`，`_Color`=11.9843 HDR、`_Custom_Data_Offset_Use`=0）。
- **綁定用材質 path_id**（`dsfxBindingFor()`，`renderer/dsfx-shader.js`
  `DSFX_ADDITIVE_BINDINGS`），目前綁 4 個 Additive_0 材質（FX_Dirt_01/02 家族）：
  `-3621002762312381852`（FX_Dirt_02_F_04, `_Color` 11.98）、
  `-1780908080068266133`（FX_Dirt_01_B_01, 4.0）、`-4219075132758752392`
  （FX_Dirt_02_B_04, 11.98）、`-7055999315496382590`（FX_Dirt_01_F_02, 11.98）
  → 全庫 **390 顆 billboard 系統、116 廳**。四者 `_Custom_Data_Offset_Use=0`、
  `_Texture_ST=(1,1,0,0)`；證據＝`BA-Agent-Output/lobbies/ch0172_home/materials.json`。
  不可從 shader 名稱猜。JSON 的 `m_PathID` 是字串；誤傳 number 會因 64-bit 精度
  失真 → 寧可 null 也不亂套。
- **renderMode=4（mesh）不接 DSFX**：`dsfxBindingFor()` 直接回 null。mesh 粒子有
  自己的幾何與 MESH_PARTICLE shader，billboard DSFX 會把 mesh 換成 quad。
- **HDR `_Color` 不拆 floor/frac 圖層**（Sprite 路徑會拆 12 層加法累積）：DSFX
  fragment 已乘 `_Color`，再拆＝11.98×12 次。單一 mesh 輸出 >1 交 HDR 兩段式
  float RT；plain 模式 clip 1.0（遊戲端同位有 bloom，接受）。
- **UV frame 在 base UV（`vs_TEXCOORD3`）**：`_Custom_Data_Offset_Use=0` 時
  fragment 忽略 `vs_TEXCOORD4`（實測：只改 offset、像素不動）。`uUVOffset` 固定 0
  （那是 Unity custom data，塞 frame 會讓 use=1 的材質偏移兩次）。
- **尺寸**：quad 幾何 1×1 單位方形 → `scale.set(bx,by)` 直接 px，不除貼圖寬；
  flip 用負 scale（shader 沒有 uFlip）。

## 本次最貴的一課（Pixi v8）

**直通 alpha 貼圖 clone 必須建 `ImageSource`，不能建裸 `TextureSource`。**
Pixi v8 的 GPU 上傳按 **source 類別**分派（ImageSource/CanvasSource/…）；
`new TextureSource({resource})` 沒有上傳器 → **永不會被上傳** → 採樣全透明 →
additive 混合下**完全隱形**（不報錯、不黑屏、console 乾淨）。
除錯時曾連環誤判：以為是「環境/瀏覽器 profile 壞掉」「ImageBitmap 上傳黑掉」——
raw WebGL 上傳三路全正常、Pixi 的 WHITE/canvas/Text 也正常，最後用
「Sprite(原 source) 畫出黑底矩形 vs Sprite(clone) 全透明」的對照組才定位。
方法論（pixel-perfect-render-debugging-method）：每個假設配一個**能證偽它的控制組**。

背景知識：Pixi 預設 `premultiply-alpha-on-upload`，而 Additive_0 fragment 最後乘
`texture.a`（Unity 直通語意）→ 共用 source 會 α²。但**實際的
FX_Dirt_02_F_04.png 是黑底灰滴、alpha 全 255**，α² 對它無差別；直通 alpha 是為
未來有真 alpha 梯度的 DSFX 材質準備的。

## Step_0 為什麼暫緩（2026-10-30 追加）

ch0172 有 17 顆（全庫 30 顆）`Particle` 子發射器用 `FX_MAT_Step_01_3000/3100`
（`DSFX/FX_SHADER_Step_0`，`_Color` 5.99、`_Tex_Main`=null→white、
`_Tex_Mask`=FX_TEX_Splash_01，pass0 = One/OneMinusSrcAlpha）。**不能照 Additive_0
接**：那批系統是 `renderMode: 4`（mesh）+ `CustomDataModule: true`，fragment 的
step 門檻用 `vs_TEXCOORD4.x`（Unity 自訂資料＝in_TEXCOORD1），且 `_Tex_Main` 是白圖
——要做得先有 mesh 粒子的 DSFX 材質支援＋custom data stream。同理
`_Custom_Data_Offset_Use=1` 的 boke 材質（Spine_boke_00 等）也暫不綁。

## 驗證狀態（勿過度宣稱）

- `npm run test:unit` exit 0（dsfx 40 assertions＋496 golden 等）；`vite build` exit 0。
- 探針頁實機（Vite+WebGL2）：shader 編譯、frame 1→3 亮點質心位移（UV 在動）、
  HDR 中心飽和、像素讀回非空；`?mat=dust_b`（FX_Dirt_01_B_01, `_Color` 4.0）
  亦正常渲染（89 色、亮斑）。
- **已實機驗證（2026-10-30 晚）**：`ch0172_home` 素材已下載（`assets/spine/CH0172_home/`
  skel+2 png+atlas，8.6MB）。`#lobby=CH0172_home&autostart=1&fx=1&psOnly=Oil`：
  `[particles] CH0172_home: 21 系統 DSFX=21`、逐顆 `live=1 w=6–9px tex=true`、
  `__particleDebug` 全部 `dsfx:true / kinds:["Mesh"]`；粒子層
  `renderer.extract.pixels(particleLayer)` 連續 12 次取樣都有亮像素（bright 84–205、
  max 255）→ DSFX mesh 確實在畫（不是舊 TextureSource 的靜默隱形）。
  零 live 的瞬間 extract 回 1×1＝空 bounds（正常空窗，不是錯誤）。
- **對拍遊戲錄影＝受限（未完成）**：本機無任何 `ch0172_home` 錄影（`~/Videos/螢幕錄製`
  4 支全是另一廳屋頂鏡頭）。要補：錄一段 ch0172 idle，用同一 URL 的 `psOnly=Oil`
  對螢幕座標／尺寸／殘影形狀。

## 第二輪：資料驅動綁定（2026-10-30 晚，Player 未 commit）

**全庫普查**（`lobbies/*/materials.json` × `lobby_particles.json`）：DSFX 材質 219 個、
13 個 shader 家族。`Additive_0` 一個家族就吃下 **4,784 billboard 系統／258 廳**
（原本硬編只綁 4 材質＝390 顆）。dump 實際回填 4,643 顆（258 廳）。

**做法**：Assets `dump_lobby_particles.py` 的 `resolve_materials()` 新增
`shader`（掃 `*shaders*.bundle`、讀 `m_ParsedForm.m_Name`——`m_Name` 多為空字串）
與 `texST`（`_Texture` 的 m_Scale/m_Offset），逐系統輸出 `matShader`／`matTexST`；
引擎 `dsfxBindingFor(def, mode)` 改成看 `matShader === 'DSFX/FX_SHADER_Additive_0'`
＋非 mesh ＋`CustomDataModule` false 就綁，`_Color` 取系統的 `matColor`
（全庫 0 缺值）。舊資料沒有 `matShader` 時退回舊白名單。
A/B 逃生閘：`dsfx=legacy`（舊 4 材質）／`dsfx=off`（全退回 Sprite）。

**`_Custom_Data_Offset_Use=1` 不是障礙**：fragment 在 use=1 時把
`vs_TEXCOORD4.xy`（Unity custom data，vertex 端 `in_TEXCOORD1`）加到 UV；但 5,335 顆
普查裡**所有 Additive_0 billboard 的 `CustomDataModule` 都是 false** → TEXCOORD4=0
→ use=0/use=1 等價。只有 Step_0／Mask 那些 mesh 系統是 true（仍不接）。

**最貴的第二課：`_Texture_ST=(0,0)`**。1,166 筆 Additive_0 材質有 **726 筆 tiling
是 (0,0)**（boke／Star 家族，材質從 Standard shader 換過來、`_Texture` tiling 從未
初始化）。照字面傳給 fragment 會 `uv*0+0` 塌成單一 texel（boke 貼圖角落是黑 →
加法下完全隱形）。**裁決靠實機錄影**（Hanako 30s，t=10s/t=26s 右緣出現柔和圓、
直徑約 130px、亮葉消失暗處浮現＝加法）→ 遊戲取樣完整貼圖 → `normalizeTexST()`
把 (0,0) 視為 identity。**不要把序列化值當真值傳給 shader。**

**驗證**：`tests/dsfx_loader_test.mjs` 56 assertions、`npm run test:unit` exit 0；
Hanako 探針 `DSFX=13`（13/13）、速度 126px/s（同改動前）、console 0 錯；
A/B 截圖（新探針 `tests/dsfx_ab_main.js`，`dsfx=off` vs 預設）idle 幾乎一致、
左下 boke 徑向剖面 mean 205.2 vs 205.7；FPS 60.4 vs 60.4；ch0172 `psOnly=Oil`
21/21 回歸；Airi/Yuuka/Kayoko 全 PASS。**副作用（正向）**：`moe_home/dust_2`
`_Color=512` 以前 Sprite 路徑會拆 512 層，改 DSFX 後只剩 1 個 mesh。

**仍未接**：`AlphaBlend_Add`（61 billboard）／`AlphaBlend_0`（50）／四種 Distort
（~75）／`Step_*`（mesh＋custom data）／`Matcap_0`（mesh）——各自需要
fragment＋blend state＋（Distort 需要 mask/distort 貼圖 slot）。

## 第三輪：AlphaBlend 家族＋夜班 7 落地（2026-10-31）

**夜班（工單 7，`~/BA-Agent-Output7/`）交付**：A1–A7（13 家族全規格＋fragment 原文＋
blend enum＋default 變體判定）、B1（mesh 尺寸，**推翻工單 5 的 0x95d424＝`__stack_chk_fail`
死路徑**）、B5、C1（**翻案：CA/LGG/Panini 其實已實作**）、C2、D1、D3。
**沒交**：B2（sortingFudge/sortMode）、B3（alignment/alignToDirection）、B4（trail 幾何）、
D2（tsurugi）——REPORT 也沒提，屬跳號未做。
兩個關鍵結論：①**needs_backbuffer 13/13＝NO**（引擎不需要 RT 管線）；②
**AlphaBlend_Add 是 premultiplied-over（One/OneMinusSrcAlpha），不是加法**（推翻我的工單猜測）。

**白天已落地**（Player `renderer/dsfx-shader.js` 的 `DSFX_FAMILIES`）：
- `Additive_0`＝`add`（4,796 顆）、`AlphaBlend_Add`＝`normal`（75 顆）、
  `AlphaBlend_0`＝`normal-npm`（118 顆）；後兩者 fragment 直接取自夜班產物。
- 資料面：dump 新增 `matFloats`（_Multiply/_RGBRGBA/_Main_Texture_No/_Custom_Data_Offset_Use）
  與 `matColorA`；**材質 bundle 掃描擴到 characters/npcs/effectsfreezed/URP package**
  （材質解析 154→225，matShader 未解析 526→1）；**貼圖掃描擴到
  spinelobbies/characters/npcs/unitybuiltinshaders**（有貼圖 4,759→5,206）。
  ParticlesUnlit 的預設貼圖在 `MX_unitybuiltinshaders_*.bundle`。

**踩到的坑（重要）**：第一版把「材質 `_Custom_Data_Offset_Use=1`」當成不可綁條件，
結果 Hanako 的 11 顆 boke/Star 從 DSFX 掉回 Sprite（13→2）。**唯一閘門是
`CustomDataModule`**——模組沒開時 TEXCOORD 恆 0，use flag 無害（Additive_0 4,796 顆＋
AlphaBlend 5 顆 CDUse=1 的 CDM 全 false）。

**驗證**：74 assertions、Hanako DSFX=13、Nonomi DSFX=21、console 0 錯、FPS 60.4。
**未做**：AlphaBlend 的 idle 目視對拍（Nonomi intro 太長，兩次都拍到特寫）。

## 下一步候選

- 裝 ch0172_home 素材後實機 A/B：`?fx=1&psOnly=Oil` 對拍遊戲錄影。
- 其餘 70 顆 DSFX 材質逐顆解 fragment/參數（Step_0 已有材質名，可先做 1 顆試水溫）。
- `_Color` 過曝收斂：接 bloom/tonemap 鏈或 plain 模式改分層。
