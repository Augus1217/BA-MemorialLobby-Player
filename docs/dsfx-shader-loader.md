# DSFX shader loader（ch0172 Oil_01 探針）

## 事實檢查（先講結論）

- `ch0172_home` 共 69 顆粒子系統、7 個材質：**6 個 `DSFX/FX_SHADER_Additive_0`、1 個 `DSFX/FX_SHADER_Step_0`**。
- **沒有任何 Flipbook_0 材質**。掃描 `assets-_mx-spinelobbies-*materials-*.bundle` 的全部材質，引用 `DSFX/FX_SHADER_Flipbook_0` 的數量是 **0**。
- 所以「ch0172 的 Flipbook 粒子」在資料上不存在；`Oil_01` 的 flipbook 是 **ParticleSystem UV module 的 2×2 texture sheet**，shader 本體是 `Additive_0`。
- 本整合照實際資料接 `Additive_0`，沒有把 `Flipbook_0` 硬套到不相容的參數上。

`Oil_01` 的實際值（`Assets/data/lobby_particles.json`）：

| 欄位 | 值 |
|---|---|
| material | `FX_Dirt_02_F_04` → `DSFX/FX_SHADER_Additive_0` |
| texture | `FX_Dirt_02_F_04.png`（512×512，2×2 灰階遮罩 atlas） |
| uvTiles | `[2, 2]` |
| uvFrame | curve 常數 `1.0 × 0.9999` → frame **3** |
| startColor | `[1.0, 0.891715, 0.533019, 1]` |
| startSize | `[0.2, 0.25]`（two-constants） |
| startLifetime | `[0.7, 1.0]` |

材質參數（typetree）：`_Texture_ST = (1,1,0,0)`、`_Color = 11.9843`（HDR）、
`_Custom_Data_Offset_Use = 0`、`_ZTest_Mode = 4`、`_ZWrite_Mode = 0`。

## 檔案

| 檔案 | 作用 |
|---|---|
| `renderer/dsfx-shader.js` | `Additive_0` fragment 原碼、`patchFragment()`、材質/系統資料、`DSFX_ADDITIVE_BINDINGS`、`dsfxBindingFor()`、`uvOffsetForFrame()` |
| `renderer/dsfx.js` | Pixi v8 `Mesh`＋`Shader` 包裝；`createDsfxQuad()` / `mesh.setFrame()`；直通 alpha `ImageSource` |
| `tests/dsfx_additive_probe.html` | 單顆粒子探針頁（Pixi WebGL2） |
| `tests/dsfx_loader_test.mjs` | 純函式測試（40 assertions，已加入 `npm run test:unit`） |
| `renderer/app.js` | **正常粒子路徑第三分支（`p.dsfx`）**＋`?dsfx=1` 診斷探針 |

## 轉換方式

Unity 的 GLES3 blob 是完整的 GLSL ES 3.00，但直接丟給 Pixi 會失敗：

1. **UBO block → plain uniform**：`UnityPerMaterial { ... }` 的成員展開成
   `uniform vec4 _Texture_ST;` 等；Pixi 用 `UniformGroup` 傳值，不需要 UBO。
2. **`UNITY_LOCATION(x)` sampler → plain `sampler2D`**：GLSL ES 3.00 不支援 sampler 的
   `layout(location)`。
3. **`SV_Target0` → `finalColor`**：Pixi 的 fragment 輸出慣例。
4. **vertex 不由原碼重用**：DSFX vertex 做 `ObjectToWorld × MatrixVP`；Pixi 已有
   `uProjectionMatrix × uWorldTransformMatrix × uTransformMatrix`，所以只保留
   fragment，vertex 用 wrapper 把 UV/顏色傳成 `vs_TEXCOORD3/4`、`vs_COLOR0`。
5. **`#version` / HLSLCC `#if` 包裝移除**：Pixi 會自己補 `#version` 與 precision。

## 一個實測抓到的語意差異

`Additive_0` 的 fragment：

```glsl
u_xlatb0 = vec4(0.0) != vec4(_Custom_Data_Offset_Use);
...
u_xlat0.xy = (bool(u_xlatb0)) ? (uv + vs_TEXCOORD4.xy) : uv;
```

`FX_Dirt_02_F_04` 的 `_Custom_Data_Offset_Use = 0`，所以 **`vs_TEXCOORD4` 被忽略**。
UV frame 必須改在 **base UV（`vs_TEXCOORD3`）** 上：vertex wrapper 加 `uUVBase`，
`vs_TEXCOORD3 = aUV + uUVBase`，每幀更新 frame 的 cell 原點。第一次只改
`vs_TEXCOORD4` 時，HUD frame 會變但像素完全不變——這是靠 `readPixels` 對拍抓到的。

## 執行

```bash
cd BA-MemorialLobby-Player
npx vite --host 127.0.0.1 --port 5181
# 開 http://127.0.0.1:5181/tests/dsfx_additive_probe.html
```

Player 內：`npm run dev` 後在 URL 加 `?dsfx=1`（或 `#dsfx=1`）。

## 驗證

- `node tests/dsfx_loader_test.mjs` → **24 assertions passed**。
- Pixi 探針：`Additive_0` compile/link 無 console error；512×512 texture；
  frame 0→3 切換時 `readPixels` 的取樣值不同（UV 真的在動）。
- 畫面：[`dsfx-ch0172-oil01.png`](dsfx-ch0172-oil01.png)。

### Player 實機（Vite 瀏覽器模式）

- `http://127.0.0.1:5181/?dsfx=1` 啟動後 console 出現
  `[dsfx] ch0172 Oil_01 Additive_0 probe mounted`；
  進入 Airi 大廳後，畫面中央可見一顆 additive 光斑。
- 圖：[`dsfx-ch0172-inapp.png`](dsfx-ch0172-inapp.png)。
- `_Color = 11.98`（HDR）在 additive 下中心會過曝；遊戲端靠 bloom/tonemap 收斂，
  因此實機截圖是白亮光斑，不是材質本身錯誤。
- **2026-10-30 起：正常粒子路徑已接上（見下節），探針保留供隔離診斷。**

## 正常粒子路徑整合（2026-10-30）

`spawnParticle` 現在有三條繪製分支：`p.mesh`（mesh 幾何）→ `p.dsfx`（DSFX shader）
→ Sprite（fallback）。DSFX 分支只由**材質 path_id** 觸發（`dsfxBindingFor()`），
目前綁 **4 個 Additive_0 材質**（FX_Dirt_01/02 的 oil／dust 家族），全庫
**390 顆 billboard 系統、116 廳**：

| material path_id | 名稱 | `_Color` |
|---|---|---|
| `-3621002762312381852` | FX_Dirt_02_F_04 | 11.9843 |
| `-1780908080068266133` | FX_Dirt_01_B_01 | 4.0 |
| `-4219075132758752392` | FX_Dirt_02_B_04 | 11.9843 |
| `-7055999315496382590` | FX_Dirt_01_F_02 | 11.9843 |

四者 `_Custom_Data_Offset_Use=0`、`_Texture_ST=(1,1,0,0)`、Z/cull 同值（證據：
`BA-Agent-Output/lobbies/ch0172_home/materials.json`）；貼圖由系統的 `d.tex` 決定。
**mesh 粒子（renderMode=4）不接**：`dsfxBindingFor()` 直接回 null，否則 DSFX
billboard 會把 mesh 幾何換成 quad（Step_0 的 30 顆系統就是 mesh）。
不要從 shader 名稱猜測，必須以材質 path_id 精確命中。

與 Sprite 路徑的差異：

1. **HDR `_Color` 不拆圖層**：Sprite 路徑對均勻 HDR `_Color`（如 11.98）拆
   floor/frac 圖層加法累積；DSFX 的 fragment 已經乘 `_Color`，再拆會乘 12 次。
   單一 mesh 直接輸出 >1 的值，交給 HDR 兩段式（float RT）保留；plain 模式
   （8-bit 直渲）會 clip 在 1.0——遊戲端同位置有 bloom，可接受。
2. **UV frame 走 shader**：`frameTexture()` 不用；出生時 `meshInitialUV()` 先算
   固定幀（Oil_01 = frame 3），逐幀變化時 `mesh.setFrame(fi)` 改 vertex 的
   `uUVBase`。
3. **尺寸直接用 px**：quad 幾何是 1×1 單位方形，`sp.scale.set(bx, by)`，不除貼圖寬；
   PSR pivot/flip 與 Sprite 同步（flip 用負 scale）。
4. **tint/alpha**：`vs_COLOR0` ＝ 粒子 startColor（含 colorOverLifetime），材質
   `_Color` 在 fragment 內乘——與 Unity 的乘法順序一致。
5. **`_Custom_Data_Offset_Use=1` 的材質暫不綁**（如 `Spine_boke_00`）：fragment 會加
   `vs_TEXCOORD4`（Unity 自訂資料）當 UV 偏移，本引擎還沒有 custom data stream，
   綁了會把偏移當 0、與遊戲不符。
6. **直通 alpha 貼圖**：Pixi 預設「預乘上傳」，但 fragment 最後乘一次 `texture.a`
   是 Unity 語意；共用 source 會讓邊緣 α²。`createDsfxQuad` 內部為 DSFX 建一份
   `alphaMode: 'no-premultiply-alpha'` 的 **ImageSource**（同一 resource，WeakMap
   快取）。**必須是 `ImageSource` 而非裸 `TextureSource`**：Pixi v8 的 GPU 上傳
   按 source 類別分派，裸 TextureSource 沒有上傳器、永不會被上傳（採樣全透明、
   additive 下完全隱形——本次實機除錯抓到的真 bug）。

### 驗證狀態

- `npm run test:unit` → exit 0（含 dsfx 40 assertions、既有 496 golden 等）。
- `npx vite build` → exit 0。
- 探針頁實機（WebGL2，Intel Arc/Mesa）：shader 編譯、frame 1→3 亮點質心位移
  （UV 真的在動）、HDR 中心飽和；像素級讀回非空。
  `?mat=dust_b` 另驗第二材質（FX_Dirt_01_B_01、`_Color` 4.0）→ 89 色、正常光斑。
- **已驗證（2026-10-30 晚，ch0172_home 素材安裝後實機）**：
  `#lobby=CH0172_home&autostart=1&fx=1&psOnly=Oil` →
  `[particles] CH0172_home: 21 系統 … DSFX=21`（21/21 命中綁定，全為 `renderMode≠4`）；
  `Oil_01/Oil_02/03/04/05` 逐顆 `live=1 w=6–9px tex=true a=1.00`；
  `__particleDebug().others` 中所有 live 系統 `dsfx:true`、`kinds:["Mesh"]`。
- **粒子層單獨 extract（`renderer.extract.pixels(particleLayer)`）**：12 次取樣
  不間斷有亮像素（`bright` 84→205、`max` 255、`w×h` 約 450×470）＝DSFX mesh
  真的輸出到畫面，不是舊 `TextureSource` 那種靜默全透明；零 live 的瞬間會回
  `w=h=1`（空 bounds），這是正常空窗不是錯誤。
- **對拍遊戲錄影：受限**。本機（`~/Videos/螢幕錄製` 4 支、`BA-Agent-Output4`
  參考幀）沒有任何 `ch0172_home` 的錄影，只有另一廳屋頂的鏡頭；`psOnly=Oil`
  的螢幕位置與尺寸因此只與 **dump 參數**（`startSize 0.2–0.25`、scale 0.514、
  `uvFrame=3`）自洽，尚未與遊戲畫面做像素對位。取得 ch0172 錄影後重跑同一 URL 即可補上。
- 既有 `ch0346 dust` 無 activation window＝本來就該被濾，不能當 DSFX 樣本。

## 資料驅動綁定（2026-10-30 第二輪）

原本只綁 4 個硬編材質（390 顆／116 廳）。全庫普查後改成**資料驅動**：
系統資料多了 `matShader`（材質的 shader 名）與 `matTexST`（`_Texture` 的
tiling/offset），`dsfxBindingFor()` 只要看到 `DSFX/FX_SHADER_Additive_0`
就綁，`_Color` 取系統的 `matColor`。

### 普查（`~/BA-Agent-Output/lobbies/*/materials.json` × `lobby_particles.json`）

| shader | 材質 | billboard 系統 | mesh 系統 | 廳 |
|---|---|---|---|---|
| `DSFX/FX_SHADER_Additive_0` | 123 | **4,784** | 6 | 258 |
| `DSFX/FX_SHADER_AlphaBlend_Add` | 17 | 61 | 8 | 18 |
| `DSFX/FX_SHADER_AlphaBlend_0` | 16 | 50 | 2 | 14 |
| `DSFX/FX_SHADER_AlphaBlend_Add_Distort_0` | 28 | 41 | 21 | 16 |
| `DSFX/FX_SHADER_AlphaBlend_Add_Double_Distort_1a` | 3 | 16 | 12 | 4 |
| `DSFX/FX_SHADER_AlphaBlend_Add_Distort_1a` | 4 | 13 | 9 | 3 |
| `DSFX/FX_SHADER_Step_Distort_0` | 7 | 5 | 37 | 7 |
| 其餘 6 個家族 | — | 15 | 84 | — |

dump 實際回填 4,643 顆 Additive_0 系統（258 廳）＝本輪覆蓋；其餘 shader 家族
各自有 fragment／blend state，尚未接。

### `_Custom_Data_Offset_Use=1` 不是障礙

`Additive_0` 的 fragment 在 `_Custom_Data_Offset_Use=1` 時會把
`vs_TEXCOORD4.xy`（Unity 的 custom data，vertex 端 `in_TEXCOORD1`）加到 UV 上。
5,335 顆系統普查：**所有 Additive_0 billboard 的 `CustomDataModule` 都是
false**（只有 Step_0／Mask 那些 mesh 系統是 true）→ `TEXCOORD4` 恆為 0，
use=0 與 use=1 在這個庫裡等價。因此綁定條件是「shader 是 Additive_0 ＋
非 mesh ＋ `CustomDataModule` false」，遇到 true 保守退回 Sprite。

### `_Texture_ST=(0,0)` 陷阱（重要）

1,166 筆 Additive_0 材質中，**726 筆的 `_Texture` tiling 是 (0,0)**（boke／Star
家族；材質是從 Standard shader 換過來的，`m_InvalidKeywords` 還留著
`_ALPHAPREMULTIPLY_ON` 等）。照字面套進 fragment：

```glsl
uv = vs_TEXCOORD3.xy * 0 + 0  // 塌成單一 texel
```

`Spine_boke_03` 的 (0,0) texel 是黑色 → 整顆粒子加法下完全隱形。
**實機錄影裁決**（Hanako 30s，`~/Videos/螢幕錄製/螢幕錄製_20261003_221805_30s.webm`）：
t=10s／t=26s 在畫面右緣出現柔和圓形、直徑約 130px、亮葉上消失／暗處浮現
（＝加法）→ 遊戲取樣的是**完整貼圖**。故 `normalizeTexST()` 把 (0,0)
一律視為 identity，非零值照原樣傳。**不要**把 (0,0) 當真值傳給 shader。

### 驗證（2026-10-30）

- `node tests/dsfx_loader_test.mjs` → **56 assertions**；`npm run test:unit` exit 0。
- `LOBBY=Hanako_home` 探針：`DSFX=13`（13/13 全走 shader），console 0 錯誤，
  粒子速度 126px/s（與改動前同級）。
- A/B 截圖（`tests/dsfx_ab_main.js`，`dsfx=off` vs 預設）：idle 畫面幾乎一致，
  左下 boke 光斑徑向剖面 mean 205.2 vs 205.7、峰值 246/241 → **沒有變黑或消失**。
- FPS：off 60.4／auto 60.4（1920×1046，Hanako idle）——每顆 DSFX 粒子是獨立
  Mesh（不 batch），但目前每廳活粒子數在數十顆量級，未見掉幀。
- `CH0172_home&psOnly=Oil` 回歸：21/21 仍為 DSFX。
- Airi／Yuuka／Kayoko 探針全 PASS、0 console 錯誤。
- **副作用（正向）**：`moe_home/dust_2` 的 `_Color=512` 以前在 Sprite 路徑會拆
  512 層（每顆粒子 512 個 Sprite），改走 DSFX 後只剩 1 個 mesh。

### A/B 逃生閘

| 旋鈕 | 行為 |
|---|---|
| （預設） | 資料驅動：Additive_0 全綁（4,643 系統／258 廳） |
| `dsfx=legacy` | 只認 2026-10-30 前的 4 個硬編 path_id（390 顆） |
| `dsfx=off` | 全部退回 Sprite 路徑 |
| `dsfx=1` | 單顆探針（`tests/dsfx_additive_probe.html` 用） |

## 第三輪：AlphaBlend 家族（2026-10-31，工單 7 規格落地）

夜班（`~/BA-Agent-Output7/`）把 13 個家族的 fragment／blend／參數全解出來，白天接了
前兩個（規格見 `native/ALPHABLEND.md`）：

| shader | 語意 | Pixi blend | 系統數 |
|---|---|---|---|
| `DSFX/FX_SHADER_Additive_0` | 加法（rgb 未預乘） | `add`（ONE/ONE） | 4,796 |
| `DSFX/FX_SHADER_AlphaBlend_Add` | **premultiplied-over**（rgb 已乘 alpha） | `normal`（ONE/ONE_MINUS_SRC_ALPHA） | 75 |
| `DSFX/FX_SHADER_AlphaBlend_0` | **straight-over**（alpha 不乘 `_Color.a`） | `normal-npm`（SRC_ALPHA/ONE_MINUS_SRC_ALPHA） | 118 |

`DSFX_FAMILIES`（`renderer/dsfx-shader.js`）是家族表：fragment／blendMode／
需要哪些材質 float。`dsfxBindingFor()` 依 `matShader` 查表；未收錄的家族
（Distort／Step／Matcap／Mask）回 null 走 Sprite。

### 資料面（Assets dump 同步擴充）

- 逐系統新增 `matFloats`（`_Multiply`／`_RGBRGBA`／`_Main_Texture_No`／
  `_Custom_Data_Offset_Use`）與 `matColorA`（`_Color.a`，AlphaBlend_Add 的 alpha 會乘它）。
- **材質 bundle 掃描範圍**從「spinelobbies common」擴到
  `spinelobbies／characters／npcs／effectsfreezed／URP package`：材質解析 154 → 225 筆，
  `matShader` 未解析系統 526 → **1**（AlphaBlend_0 118／Add 75 與夜班數字一致）。
- **貼圖 bundle 掃描範圍**同步擴到 `spinelobbies／characters／npcs／effectsfreezed／
  unitybuiltinshaders`：有貼圖系統 4,759 → **5,206**（AlphaBlend 191/193）。
  ParticlesUnlit 的預設貼圖住在 `MX_unitybuiltinshaders_*.bundle`。

### 一課：`_Custom_Data_Offset_Use` 不是綁定條件

第一版把「材質 use flag = 1」當成不可綁的條件，結果 Hanako 的 11 顆 boke/Star
（`matFloats` 首次帶進來、值全是 1）從 DSFX 掉回 Sprite（13 → 2）。
**唯一的資料來源是 `CustomDataModule`**：模組沒開 → `TEXCOORD` 恆 0 → use flag 無害
（Additive_0 4,796 顆＋AlphaBlend 5 顆 CDUse=1 的系統，CDM 全是 false）。
閘門已改成只看 `modules.CustomDataModule`。

### 驗證（2026-10-31）

- `tests/dsfx_loader_test.mjs` → **74 assertions**；`npm run test:unit` 全綠。
- Hanako `DSFX=13`（回到 13/13）、Nonomi `DSFX=21`（含 6 顆 AlphaBlend_0 boke）、
  console 0 錯誤、FPS 60.4。
- **未完成**：AlphaBlend 的實機目視對拍——Nonomi 的 intro 很長，兩次都拍到特寫；
  要驗「over 混合不是加法」得等 idle 或換廳。

## 限制


- 正常路徑只接 `Additive_0`（資料驅動，4,643 系統）；其餘 DSFX shader
  （`AlphaBlend_Add`／`AlphaBlend_0`／各種 `Distort`／`Step_*`／`Matcap_0`）
  需要各自的 fragment / 參數表 / blend state，尚未接。
- **`Step_0`（ch0172 的 17 顆 `Particle` 子發射器）暫緩**：那批是 `renderMode: 4`
  mesh 粒子 + `CustomDataModule: true`；fragment 的 step 門檻用 `vs_TEXCOORD4.x`
  （Unity 自訂資料）。要做得先有「mesh 粒子的 DSFX 材質」＋ custom data stream，
  不能當 billboard 接。
- 只重用 fragment；Unity vertex 的 ObjectToWorld/MatrixVP 沒有移植（Pixi 接管）。
- UBO 改成 plain uniform；若要用原始 UBO 版面，需另外接 `uniformBlockBinding`。
- 材質 `_Color` 是 HDR 11.98，additive 下中心會過曝；遊戲端靠 bloom/tonemap 收斂。
  plain 模式（8-bit 直渲）會 clip 在 1.0（HDR 兩段式才有 float RT）。
- `uUVOffset`（`vs_TEXCOORD4`）固定 0：那是 Unity 的 custom data offset，不是
  UV module frame；兩處都塞 frame offset 會讓 `_Custom_Data_Offset_Use=1` 的
  材質偏移兩次。目前綁定的材質 use=0，值不影響。

## 第四輪：多貼圖家族＋mesh 粒子（2026-10-31）

把 DSFX 從「單貼圖 billboard」擴到「多貼圖＋mesh 幾何」：

| shader | 貼圖 slot | varying 對映 | blend | 系統數（可綁） |
|---|---|---|---|---|
| `AlphaBlend_Add_Mask_0` | `_Tex_Main`＋`_Tex_Mask` | UV=T4、CD1=T3 | `normal` | 72（**3**） |
| `AlphaBlend_Add_Distort_0` | ＋`_Tex_Distort` | UV=T5、CD1=T3、CD2=T4 | `normal` | 62（**32**） |

「可綁」＝`CustomDataModule=false`；其餘被 CD 閘擋下（見下節）。兩個家族都用
`_Time.yy` 做捲動，引擎每幀 `updateDsfxTime()` 寫共享 uniform。

### 引擎改動

- `renderer/dsfx.js`：`createDsfxMesh()`（mesh 幾何）＋多 sampler／動態 uniform；
  每家族自己的 vertex shader（varying 編號逐家族不同，夜班 7 A4 的坑）。
- `renderer/app.js`：`renderMode=4` 不再排除 DSFX；有 `MESH_GEOM` 就走 mesh 版。
- `patchFragment()`：新增剝除 `layout(location = N) out ... finalColor;`
  （工單 7 的 frag 原文帶這個，Pixi 編譯會 `ERROR: 'layout' : syntax error`）。

### 資料面（Assets dump）

- `matSlots`：材質全部貼圖 slot（名＋ST）。全庫 5,318 系統有值；
  `_Tex_Mask` 236/241、`_Tex_Main` 209/221、`_Tex_Distort` 107/120 解析成功。
- `matParams`：未實作家族的完整 floats＋colors（324 系統；1a 家族的通道選擇器
  在 colors）。
- **踩到的坑**：Unity 材質有 2 個 `Infinity`，Python `json.dump` 默認會寫成
  `Infinity`（非法 JSON）→ JS `JSON.parse` 失敗 → **整個粒子層靜默消失**
  （Hoshino／CH0113 探針 0 系統、console 全乾淨）。已加遞迴清洗＋`allow_nan=False`。

### 關鍵發現：CD 閘是剩下視覺缺口的主因

`CustomDataModule=true` 的 244 顆系統一律退回 Sprite（引擎沒有 custom data stream）：

| 家族 | 總數 | CDM=true（被擋） |
|---|---|---|
| `AlphaBlend_Add_Mask_0` | 72 | **69** |
| `AlphaBlend_Add_Distort_0` | 62 | 30 |
| `Step_0` / `Step_Distort_0` | 75 | 幾乎全部 |

所以「再實作更多家族」的邊際效益低——**先做 custom data stream** 才能解鎖。

### 驗證（2026-10-31）

- `dsfx_loader_test` 89 assertions、`particle_sort_test` 21、`test:unit` 全綠、`vite build` exit 0。
- Hoshino_home 實機：8 系統、`DSFX=8`（Distort_0 全綁）、console 0 錯、PASS。
- CH0113_home：13 系統、`DSFX=7`（4 顆 Mask_0 全是 CDM=true，正確地留在 Sprite）。

## 第五輪：custom data stream（2026-10-31）

把 CD 閘打開——`CustomDataModule=true` 的系統不再一律退回 Sprite。

### 語意（工單 8 N3 定案）

- **t ＝ `age / startLifetime`（正規化歲數 0→1），每顆粒子各自 Evaluate**
  （82 條曲線 key 全落 0..1、末端恰=1.0 → 秒制出局）。
- 每通道是 Unity MinMaxCurve：mode 0=Scalar、1=Curve（用 maxCurve）、
  2=TwoCurves（min/max 之間用每顆粒子的隨機值插值）。
- 取樣器：`renderer/custom-data.js`（`cdCurveAt`／`cdChannelAt`／`cdVecInto`，
  純函式、19 assertions）。

### 接線

- 資料：`assets/data/custom_data_curves.json`（**138 顆 enabled CDM 系統**，
  由 `BA-Agent-Output7/data/custom_data_curves.json` 轉出，鍵＝`system_pid`）。
- `dsfxBindingFor()` 不再對 CDM 回 null，改標 `needsCD: true`；
  `spawnParticle` 若查不到曲線就退回 Sprite（不拿全 0 的 CD 去畫）。
- 逐顆每幀把 `cd1/cd2` 寫進 `uCD`／`uCD2`，vertex 依家族把值塞進對應 varying
  （Additive_0→T4、Mask_0→T3、Distort_0→T3+T4）。

### 覆蓋

138 顆 enabled CDM 的家族分布：Mask_0 43、Step_Distort 28、Double_Distort_1a 17、
Distort_0 15、Step_0 13、AlphaBlend_0 8、Distort_1a 7、Step_0_MXChar 3、其餘 4。
**已實作家族可吃到 68 顆**；剩下 70 顆要等 Step_0／Step_Distort／1a 家族實作。

### 驗證

- `custom_data_test` 19 assertions（含實資料端點驗算）、dsfx 90、`test:unit` 全綠、build exit 0。
- CH0113_home：DSFX 7 → **9**（Mask_0 的 CD 系統開始走 shader）、console 0 錯、PASS。
- CH0302_home：DSFX 21 → **23**、排序強制=3（煙火 z=1000）、console 0 錯、PASS。

## 第六輪：Step_0 家族（2026-10-31）

`DSFX/FX_SHADER_Step_0` 接入（夜班 7 A5 規格）。這是「漸進揭示」——遮罩貼圖亮度
超過門檻才顯示主貼圖（ch0172 的油漬擴散就是它）。

- **varying 對映**（與前三族都不同）：UV 在 **T3**、CD1 全四分量在 **T4**
  （x=門檻、zw=主圖偏移）、CD2.xy 在 **T5**（遮罩偏移）。家族表直接寫死
  `varyings` 表達式，不靠推導（推導容易寫錯）。
- **threshold 三來源**（原文優先序）：`_Step_Scroll_Use` → CD1.x、
  else `_Step_Custom_DataVertex_color_Use` → `1 − vColor.a`、else `_Step_Power`。
- **`_Tex_Main` 常為 null**（Unity 端 `def_texture="white"`）→ 引擎對缺 slot 綁
  1×1 白圖（`Texture.WHITE`），不再讓 sampler 缺資源。
- **init 放行**：主貼圖 null 但材質 slot 有貼圖的 DSFX 系統不再被「無貼圖映射」濾掉。

### 效果

`CH0172_home`：**21 系統 → 69 系統全綁 DSFX**（原本 48 顆因主貼圖 null 整顆不畫，
現在走白圖規則；含 17 顆 Step_0 油漬）。console 0 錯、PASS。

### 測試

`dsfx_loader_test` 98 assertions（新增 Step_0 6 條：綁定／blend／null 主貼圖／
`_Step_Power`／needsCD／T4=varyings）。

## 第七輪：Step_Distort_0＋Matcap_0（2026-10-31）

### Step_Distort_0（42 系統，28 有 CD）✅

Step_0 的門檻邏輯＋扭曲層。varying：UV 在 **T3**、CD1 全四分量在 **T4**
（x=門檻、zw=主圖偏移）、CD2 全四分量在 **T5**（xy=扭曲強度、zw=遮罩偏移）。
blend＝One/OneMinusSrcAlpha（premult-over）。

實機 CH0113_home：13 → **17 系統**（4 顆 Step_Distort 從「無主貼圖被濾掉」變成
正常渲染）、DSFX=17、console 0 錯。

### Matcap_0（50 系統）⚠️ 已接但未實機驗證

matcapUV ＝ `(View×worldNormal).xy*0.5+0.5`。本引擎是 2D 正交相機
→ `MatrixV＝identity`；50 顆都是平面三角形（夜班 A6：面法線 `(0,0,+1)`）
→ 三行 MatrixV 乘法化簡成 `u_xlat1.xy = vs_TEXCOORD4.xy`，`vs_TEXCOORD4`
固定 `(0,0,1,0)` ⇒ matcapUV=(0.5,0.5) ＝**中心色常數**（A6 預期的退化）。
blend＝SrcAlpha/OneMinusSrcAlpha（`normal-npm`）。

**未驗證（2026-10-31）**：Matcap 只出現在 5 個 `*_multi_home` 廳
（ayane／hoshino／nonomi／serika／shiroko），而 JP 包裡**沒有**
`assets-_mx-spinelobbies-<x>_multi-*` bundle，`lobby_index` 也沒有這些廳
→ 本機無法用一般流程載入驗證。
**補驗方式**（任一種）：
1. 找到 multi 廳的 spine 來源（可能是共用 base 廳的 skeleton）後補 `lobby_index`；
2. 寫單顆探針頁：用 `MESH_GEOM` 的 `FX_Mesh_Triangle_01`＋真實 Matcap 材質參數
   掛一顆 mesh，`readPixels` 驗非空與中心色。
資料層已驗：綁定／blend／MatrixV 化簡／frag 片段（`dsfx_loader_test` 111 條）。

### 1a 兩族

**vertex 原文在 `Assets/spike/dsfx_shaders.json`**（不必反組譯）：`in_TEXCOORD1`＝CD1、
`in_TEXCOORD2`＝CD2、`in_TEXCOORD0`＝UV。選擇器是材質 m_Colors 的 vec4。

`AlphaBlend_Add_Distort_1a` ✅ 已接（`cdKind: 'distort1a'`，JS 端逐顆算好）：

```
T3.xy = uv
T3.zw = CD2.xy*(DistortTiling2.xy+DistortOffset2.xy)
      + CD2.zw*(DistortTiling2.zw+DistortOffset2.zw) + CD1.xy*DistortOffset1.xy
T4    = CD2 原值（fragment 再乘 _CustomData_DistortPower_CD2XYXY）
T5.xy = CD1.xy*(MainTiling1.xy+MainOffset1.xy) + CD1.zw*(MainTiling1.zw+MainOffset1.zw)
      + CD2.xy*MainOffset2.xy + CD2.zw*MainOffset2.zw
T5.zw = 同上換 Mask*
```

`Double_Distort_1a` ✅ 已接（`cdKind: 'doubleDistort1a'`，需要第 4 個 varying T6＋`uCD4`）：

```
T3.zw = CD2·DistortTilingR/OffsetR + CD1·DistortOffsetR   （同 1a 形式）
T4    = CD2
T5.xy = CD1.zw*DistortOffsetG1.zw + CD2.zw*DistortOffsetG2.zw
      + CD1.xy*DistortOffsetG1.xy + CD2.xy*DistortOffsetG2.xy   （G 沒有 tiling 項）
T5.zw = Main*（同 1a）
T6.xy = Mask*（同 1a）；T6.zw = 0
```

實機 CH0188_home：22 系統、DSFX=22、console 0 錯、PASS（該廳 19 顆 Double）。

## 第八輪：三面向稽核＋修復（2026-10-31）

用三個子代理並行稽核（家族綁定／shader 原文保真／數值一致性），找到 4 個真 bug：

| # | 問題 | 影響 | 修法 |
|---|---|---|---|
| **P0** | `VERT_HEAD` 沒宣告 `uCD3`/`uCD4`，但 1a 家族的 `varyings` 用到 → **vertex 編譯失敗** | 24 顆（有 CD 的 1a） | 補兩行宣告 |
| **P1** | `AlphaBlend_Add` 家族表沒寫 `cd1`，走預設 T4；原文 CD 在 **T3.zw** | 1 顆活系統 | 加 `uvSlot:'T3', cd1:'T3'` |
| **P1** | **Matcap 50 顆全部沒被畫**：貼圖 fallback 硬編四選一，不含 `_Main_Tex` | 5 個 multi 廳 | fallback 改成 `Object.values(t).find(Boolean)` |
| **P1** | **1a 公式漏項**：第一版漏了 ST 乘數與 CD1/CD2 的 tiling 項（用 grep 讀 vertex 時漏掉不含關鍵字的乘法行） | 6 顆數值錯（ch0188 waterfall T5.w 差 3.68 UV） | 重寫成 `pair()` 通式，補齊 ST |

另外修了 **`LobbyAyane_multi` 對不到 dump 鍵 `ayane_multi_home`** 的映射（資源包廳名帶 `Lobby` 前綴）。

### 驗證

- `custom data` 41 assertions（新增 ST 乘數、`.zw` tiling、TilR1 三條回歸）
- `dsfx loader` 111、`test:unit` 全綠、build exit 0
- **CH0188_home**：22 系統 DSFX=22、console 0 錯
- **LobbyAyane_multi（Matcap）**：6 系統 DSFX=6、console 0 錯 —— **Matcap 第一次實機渲染**

### 稽核還發現（未修，下一輪）

1. **106 顆 CDM 系統沒有曲線資料**（我們的 dump 只有 138/244 對得上 pid；其餘是
   Output7 的掃描沒涵蓋到的 prefab）。其中 61 顆 active 目前退回 Sprite。
   → 解法：在 `dump_lobby_particles.py` 直接輸出 CD 曲線（我們本來就在讀 PS typetree）。
2. **23 顆缺 `_Tex_Mask`／`_Tex_Distort`／`_Tex_DistortRG` 貼圖**：mask 綁白圖會讓
   alpha 全開（泡泡／煙變方形亮塊）。
3. `patchFragment` 把 sampler 的 `mediump` 吃掉（Additive_0 專屬，實務影響小）。
4. trail 的 `lifeV` 只在粒子迴圈外算一次（17 顆皆常數，休眠）。

### 稽核後續：CD 曲線覆蓋 138 → 244（同日修完）

稽核發現 106 顆 CDM 系統在 `custom_data_curves.json` 裡找不到（Output7 的掃描
只涵蓋 `ui-uilobbyelement-*prefabs*` 295 個 bundle，而我們的 dump 讀的是大廳 prefab）。

修法＝**在 `dump_lobby_particles.py` 直接輸出 CD 曲線**（我們本來就在讀
ParticleSystem typetree）：新增 `_cdm_out()`（mode/scalar/minCurve/maxCurve，
與 Output7 同格式）＋逐系統 `cd` 欄位。重 dump 後 **244/244 enabled 全覆蓋**
（新增 106 筆），parity 乾淨（160,905 處全是新增的 `.cd.`）。

實機：CH0172_home 69 系統、DSFX=69、console 0 錯（15 顆 Step_0 從 Sprite 改走真 shader）。

## 第九輪：發佈鏈與渲染稽核（2026-10-31）

兩個子代理並行稽核（打包覆蓋、渲染效能），抓到 3 個 P0：

### P0-1：`uTint`/`uAlpha` 從未上傳 → DSFX 粒子全隱形

`materialUniforms()` 在 UniformGroup **建構後**才掛 `uTint`/`uAlpha`，而 Pixi 的
`uniformStructures` 在建構時固定 → 這兩個 uniform 永遠不在 sync 清單裡 →
vertex 的 `vs_COLOR0` 恆為 0 → 加法混合輸出 0。

修法：把 `uTint`/`uAlpha` 放進 `materialUniforms()` 的 defs（建構時宣告）。

**為什麼之前沒抓到**：`particles_probe` 只看 `live` 顆數（JS 狀態），
看不到「活著但隱形」。新增 `tests/particle_pixels_probe_main.js`：
`renderer.extract.pixels(particleLayer)` 後統計亮像素比例與最大值。
Hanako（bright 10.6 萬／max 255）與 CH0172（7.1 萬／255）皆 PASS。

### P0-2：`build_assets.py` 用了未定義的 `ROOT`

新增的 `step_build_bundle_index`／`step_dump_particles`／`step_build_custom_data_curves`
都寫成 `ROOT / ...`，但檔案裡只有 `PROJECT_ROOT` → 每週 CI 會在 Step 3c 直接
NameError 掛掉（而且擋掉整輪建置）。已全數修正（19 處）。

### P0-3：桌面 CI 的 asar 與驗證互相矛盾

`build_desktop.yml` 用 `--exclude='assets/loading/title*'` 排除標題影片，
但驗證步驟卻 `ls assets/loading/title_h264.mp4`（三個平台都是）→ 下次 tag
必定在 Verify 失敗。已移除該檔的驗證（它由 core 包在執行期提供）。

### 資料檔納入版控（否則是「本機有、出貨沒有」）

`alignment_roll.json`、`custom_data_curves.json`、`lobby_post_slots.json`、
`lobby_render_mode_override.json`、`mesh_geom.json` 五個檔案在 Assets repo
**未被 git 追蹤** → CI checkout 拿不到 → 不會進 meta 包。
已 `git add`（未 commit，交給你）。

### 效能稽核的待辦（未修）

| 問題 | 量級 | 建議 |
|---|---|---|
| 每顆粒子一個 `UniformGroup`，在 Pixi 的 `uniformDirtyGroups` 留永久 key | ~95 B/筆；高生成率廳 1.3 GB/小時 | 以系統為單位做 group 池（重用），或 instancing |
| 每顆一個 `MeshGeometry`（quad 只差 UV） | 489 次 VAO 切換/幀 | 依 `(tx,ty)` 快取 geometry |
| `GlProgram` 已快取（每個 family 一次） | — | 不需修 |
| 單廳穩態粒子 median 95 / max 489 | draw call 489/幀 | 可接受；instancing 是長期解 |

### 修復：每顆粒子的 UniformGroup 洩漏（2026-10-31）

**機制**：Pixi 的 `GlUniformGroupSystem.updateUniformGroup()` 會寫
`programData.uniformDirtyGroups[group.uid] = dirtyId`，這個物件**只增不刪**
（`GlProgramData` 建、永不清理）。每顆 DSFX 粒子都有自己的 `UniformGroup`
→ 高生成率的廳以 ~95 B/spawn 線性成長（實測 4,040 spawn/s ≈ 1.3 GB/小時）。

**修法**：新增 `releaseDsfxMesh(mesh, renderer)`（`renderer/dsfx.js`）——
銷毀前先 `delete programData.uniformDirtyGroups[ug.uid]`，再 `mesh.destroy()`。
`app.js` 的粒子死亡路徑（`for (const L of p.layers) ...`）改走這個函式。

**驗證**：
- 實機 CH0172_home：`__dsfxStats = { created: 571, released: 547 }`
  （差 24 = 當前存活粒子）；修正前 released 恆為 0。
- `tests/dsfx_release_test.mjs` 7 assertions（條目刪除、重複釋放、無 renderer、
  非 DSFX mesh 四種情境），已進 `test:unit`。
- `tests/particle_pixels_probe_main.js` 會印出 created/released，並在
  `created>50 && released===0` 時判 FAIL。

**未修**：每顆粒子仍新建 `MeshGeometry`（quad 幾何只差 UV），造成每幀
489 次 VAO 切換；建議依 `(tx,ty)` 快取 geometry。

### 修復：quad 幾何共用（2026-10-31）

每顆 billboard 粒子原本各建一份 `MeshGeometry`（只有 UV 依 `uvTiles` 不同）
→ 每幀 489 次 `bindVertexArray` 全部 cache miss。

修法：`_quadGeomCache` 以 `${tx}x${ty}` 為 key 共用；`Mesh.destroy()` 不會銷毀
geometry（只把參考設 null），所以共用安全。

實測（`__dsfxStats.geometries`）：

| 廳 | 建立粒子 | 幾何數（修前 → 修後） |
|---|---|---|
| Hanako_home | 132 | 132 → **1** |
| CH0172_home | 574 | 574 → **2** |

像素探針仍 PASS（bright 10.1 萬／7.2 萬、max 255），console 0 錯。

---

## 第十輪（2026-10-31）：剩下的小家族＋兩個讓 87 顆不發射的 bug

### 抽 shader 的範圍要開到 `--all`

`extract_dsfx_glsl.py` 預設只抽 `DSFX/` 前綴，但 WAKAMOFire 是 `FX/FX_SHADER_WAKAMOFire_Ptcle`。
`--all` 從 25 個 `*shader*` bundle 抽出 **234 個 shader／12,958 個 program／59 MB GLSL**
（只掃 `*shader*` 檔名，有界；不碰 26k 個 bundle）。

### 新接四族

| shader | 顆數 | blend（pass rtBlend0） | varying | 備註 |
|---|---|---|---|---|
| `FX/FX_SHADER_WAKAMOFire_Ptcle` | 7 | SrcAlpha/OneMinusSrcAlpha → `normal-npm` | UV T3 | 三張同源貼圖（Dirt_03）差分＋`_Time` 上捲；`_Color0` 是材質的橘紅 |
| `DSFX/FX_SHADER_AlwaysView_Add` | 2 | SrcAlpha/One → **`add-npm`** | UV T3 | 只用 `_TextureSample0.w` 當遮罩；`add` 是 ONE/ONE 會過亮 |
| `DSFX/FX_SHADER_AlphaBlend_2_Roz` | 5 | SrcAlpha/OneMinusSrcAlpha → `normal-npm` | UV T3 | texture × vColor × `_Color0`，RGB 再乘 `_Float0` |
| `DSFX/FX_SHADER_AlphaBlend_Add_Mask_Channel_0` | 3 | One/OneMinusSrcAlpha → `normal` | UV T4／CD1 T3 | 遮罩取 `.x`（Mask_0 取 alpha） |

**blend 要看 pass 的 `rtBlend0`，不是材質的 `_SrcBlend/_DstBlend`**——後者只有在 pass 的
state 用 `name` 綁定時才生效（Step_0_MXChar 是綁定的、上面四族不是）。

### bug 1：`emissionRateOf` 對 scalar 模式用了錯的欄位（87 顆 / 44 廳）

```js
// 舊：scalar/constant 一律回 d.emissionRate
if (rc && rc.mode !== 'scalar' && rc.mode !== 'constant') return mmcAt(rc, 0, rng);
return d.emissionRate || 0;
```

dump 的 `emissionRate` 是去正規化副本，**87 顆是 0 而 `emissionRateCurve.v` 才是真值**
（WAKAMOFire 火焰：0 vs 10；airi/chise/serina/ch9999/mutsuki 的火、nonomi ×6、
ch0188 ×3、ch0058 水花…）。修法：scalar/constant 取 `rc.v`，沒有才退回 `emissionRate`。
回歸：`tests/emission_rate_test.mjs`（含全庫掃描，會印受影響顆數）。

### bug 2：prewarm 在貼圖未就緒時仍推進 burst 排程

`prewarmRefill` 的 burst 段：貼圖沒載入時 `spawnParticle()` 不新增粒子（`emitT` 重排），
舊版仍把 `burstState.next` 推到 loop 末端（airi 櫻花 0→2.05）→ 載入後整族空白兩個
模擬秒。修法：`if (sys.parts.length === partsBefore) continue;`（沒生粒子就不推進）。

### 貼圖名：Unity 的重名後綴不是檔名

dump 記的是資產名，重名會變 `FX_TEX_Cherryblossom 1`；實際 PNG 是去後綴那份。
`texNameVariants()` 會再試一次去 ` \d+`／`(\d+)` 的名字。
另外**多貼圖家族不再等主貼圖**：WAKAMOFire 的 `tex` 是材質名 `FX_MAT_Wakamofire…`，
根本沒有 PNG，舊版會永遠卡在「貼圖載入中」→ 一顆都不生。

### activation 窗的缺口（37 顆）

`activation_windows.json` 只涵蓋 175/277 廳。原本「祖先 inactive 且無窗」一律丟掉，
但沒有窗資料的 102 廳裡有 37 顆是 intro 期才會被 timeline 打開的（ch0092 的
particle1/particle2）。改成 `!actWin && !sys.intro → continue`：intro 旗標是錄影聚類
證據，tick 端 intro＋無窗＝intro 期發射、之後停發自然死亡。

### 現況（2026-10-31 收尾）

**5,320 / 5,335 = 99.72%** 走真 shader。未綁定的 15 顆全是「本來就不會發射」的
空容器：14 顆 `FX/General Unlit VertexColor`（`emissionRate=0`、沒有 renderer）＋
1 顆無材質 → **所有會發射的系統都走真 shader**。

最後兩族（同日補完）：

| shader | 顆數 | varying | 備註 |
|---|---|---|---|
| `Step_0_MXChar` | 3（ch0069/ch0294 星） | **T4=uv／T5=CD1／T6=CD2** | blend 由材質 `_SrcBlend/_DstBlend` 決定（pass 用 name 綁定）；`_EnableDither/_EnableGrayscale=0` → 非 dither 變體 |
| `Explosion_Smoke_Blur_0` | 2（ch0355 煙） | T3=uv／T4=CD1／T5=CD2 | 原文尾端有抽取雜訊（孤立 `y`）→ patch 要截到最後一個 `}` |

### bug 3：tick 的 burst 被「貼圖載入」吞掉

`spawnParticle()` 在貼圖未就緒時不新增粒子，但 tick 的兩個 burst 分支照樣
`firedCount++` / `next` 前進 → `cycles=1` 的系統（ch0355 smoke、ch0092 particle1）
**永遠 0 顆**。修法：兩個分支都加「沒生粒子就不消耗這次發射」的守衛
（`sys.parts.length === before && before < cap`）。

### 驗證工具

- `tests/dsfx_family_probe_main.js`：逐系統**峰值**存活探針（`FILTER=` 子字串、
  `DUMP_SYS=1` 看 clock/burst 排程、`SPAWN_TEST=` 手動生一顆）。一次性特效
  （`looping=false`）只看最後一幀會誤判 0，必須取樣峰值。
- `tests/particle_pixels_probe_main.js` 的判準改成「亮像素比例 >0.1% **或** 絕對 >500」，
  否則粒子稀疏的廳（CH0188 實測 812 亮像素＝0.03%）會被誤判成隱形。
