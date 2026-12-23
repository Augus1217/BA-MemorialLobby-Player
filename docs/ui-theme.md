# UI 主題層：貼近蔚藍檔案的官方 UI（2026-10-30）

規則：**畫面上每個顏色與形狀都要能追到遊戲 bundle 裡的一張貼圖**。
沒有出處的一律不用；取不到的就明說取不到（見 §6）。

## 1. 資料來源

| 項目 | 值 |
|---|---|
| bundle 家族 | `uis-00_images-*textures*.bundle`（JP 客戶端烘焙） |
| 取用貼圖 | `Popup_Image_Bg`、`Image_AngleBtn_Deco`、`Common_plus_Selectable_Btn_stroke`、`Common_Bg_Texture_Type01`、`Common_Gradient`、`Img_Frame_Story` |
| 量測腳本 | `scripts/extract_ui_theme.py`（可重跑，輸出 `docs/ui_theme_tokens.json`） |
| 量測方法 | 取色＝alpha>200 像素 4-bit 量化取眾數；斜角＝逐列量 alpha 邊界取 dx/dy；圓角＝首列不透明像素內縮量 / 高度 |
| 套用位置 | `index.html` 的「BA 官方 UI 主題層」註解區塊（檔案末尾 `<style>` 內） |

## 2. 色票（`docs/ui_theme_tokens.json` 為機器可讀版）

| token | 值 | 佔比 | 出處 |
|---|---|---|---|
| `--ba-ink` | `#3c4466` | 96.8% | `Popup_Image_Bg` 的暗部內填 |
| `--ba-surface` | `#d0daf6` | 81.4% | `Popup_Image_Bg` 的亮部外框 |
| `--ba-surface-2` | `#e4ecf8` | 70.4% | `Image_AngleBtn_Deco` 主色 |
| `--ba-surface-3` | `#c4dcf4` | 20.2% | `Image_AngleBtn_Deco` 次色 |
| `--ba-pale` | `#cedae4` | 30.7% | `Common_Bg_Texture_Type01` |
| `--ba-white` | `#fcfcfc` | 100% / 97.1% | `Common_Gradient` / `Img_Frame_Story` |
| `--ba-accent` | `#088ce4` | 48.1% | `Common_plus_Selectable_Btn_stroke` 的飽和藍 |
| `--ba-accent-2` | `#a0d4f4` | 6.3% | 同上，亮階 |
| `--ba-ink-2` | `color-mix(ink 86%, #000)` | — | **衍生值**（非量測）：面板單向漸層的終點 |

## 3. 形狀

| token | 值 | 量測 |
|---|---|---|
| `--ba-slant` | 28° | `Image_AngleBtn_Deco` 左右邊界 dx/dy = −0.532 / −0.565 → 28.0° / 29.4° |
| `--ba-cut` | 18px | 0.53 × 34px（文字鈕高度）＝斜切在水平方向的投影量 |
| `--ba-radius` | 13px | `Img_Frame_Story` 圓角比 0.337 × 40px（圖示鈕邊長） |

套用規則：
- **圖示鈕**（`ⓘ ▶ ☰ ×`）＝圓角方板（半徑 13px），不用圓形——依據 `Common_plus_Selectable_Btn_stroke` 本身是圓角方板。
- **文字鈕／控制列**＝平行四邊形，`clip-path` 左右各斜切 `--ba-cut`——依據 `Image_AngleBtn_Deco` 的平行四邊形。
- **面板**＝深藍 + 淺藍細框 + 左上青色頂條（`Common_plus_Selectable_Btn_stroke` 的顏色）。

## 4. 字體

`--uiFont: 'BA MalgunGothic', 'Malgun Gothic', 'Noto Sans TC', 'Microsoft JhengHei', 'PingFang TC', sans-serif`

- 依據：遊戲 ja/kr/en 客戶端的 UI 字體是 Malgun Gothic（il2cpp `UseLocalizeFont` 的解析結果；
  `assets/fonts/BA-MalgunGothic.ttf` 直接從遊戲 fonts bundle 抽出）。
- 覆蓋率：27,133 glyphs；本 App 的 UI 字串只缺「桌」一字 → 由系統字（Noto Sans TC / 微軟正黑）補。
- 原本 `body` 用 `Segoe UI`（Windows 系統字，與遊戲無關）——本輪換掉。

## 5. 套用範圍

`html, body` 字體、`.btn`、`.ctl-btn`、`.sbtn`、`.btnTxt`、`.segs button`、`.set-tabs button`、
`#exportPanel`、`#settingsPanel`、`.panel-title`、`#sidePanel`、`#infoPanel`、`#loading`、
`.sb-*` 的次要文字色、`.ck input` 的 accent-color。

**沒動**：`#chatDialog`（對話框是從遊戲 NGUI balloon 1:1 重建的，已有自己的字體規則與
`--bs` 縮放，不要用主題層蓋掉）、`#whiteflash`／`#fade`／`body` 背景色（屬渲染校準，
與亮度企劃的 `0x1f1825` 有耦合）。

## 6. 取不到的部分（誠實清單）

1. **UI 的實際排版尺寸**：遊戲的 UI prefab（`ui-_mxload-prefabs`）裡，Image/Text 這些
   uGUI 元件是 managed MonoBehaviour，bundle 內**沒有可讀的 typetree**（`read_typetree()`
   回空 dict，643/643）——所以 `RectTransform.sizeDelta`、`Text.fontSize`、padding
   都拿不到。目前版面沿用 App 既有值，只改色/形/字。
2. **9-slice 邊框寬度**：需要 Sprite 的 `m_Border`，但 UI prefab bundle 內沒有 Sprite 物件
   （貼圖是外部 atlas），拿不到 border 定義 → 沒有做 border-image，改用純 CSS 幾何。
3. **深藍的「更暗階」**：`Popup_Image_Bg` 只給一個 #3c4466，沒有更暗的官方值；
   面板漸層終點是衍生色（已標註）。
4. **遊戲 Option/設定畫面的實際版面**：本機 26,565 個 bundle 內沒有可用的 Option 視窗 prefab
   索引（`BA-Agent-Output/index/bundle_contents.json` 只涵蓋 1,412 個 bundle，且不含 UI prefab）。

要補 1／2／4 需要：帶 typetree 的 UI bundle（例如 PC/Steam 版資產），或使用者提供
遊戲內設定畫面截圖（可量比例，但仍非資料真值）。

## 7. 重跑與驗收

```bash
# 重新量測（新烘焙進來時偵測漂移）
python3 scripts/extract_ui_theme.py --out docs/ui_theme_tokens.json

# 目視驗收（HUD／設定／匯出／側欄各拍一張 → /tmp/bq/ui_theme/）
DISPLAY=:0 LOBBY=Hanako_home WAIT_S=40 ./node_modules/.bin/electron tests/ui_theme_probe_main.js
```

2026-10-30 實測：面板像素取樣 `#3d4564`（＝token `#3c4466` ＋漸層誤差）、
`npm run lint` 全綠、探針 0 console 錯誤。

---

## UI Kit v2（2026-10-31）：直接用遊戲貼圖當材質

v1 只把顏色/角度換成量測值，形狀仍是 CSS 模擬的圓角深色卡片——**看起來還是網頁**。
v2 改成「用遊戲自己的 UI 貼圖當材質」，並把版面語彙換成 BA 的選單樣式（淺底＋三角紋＋青色強調）。

### 材質來源（全部可回指 bundle 與資產名）

| CSS 變數 | 檔案 | 遊戲資產 | 用途 |
|---|---|---|---|
| `--ba-tex-dots` | `assets/ui/tex_dots.png` | `Common_Bg_Texture_Type01`（482×251） | 面板／側欄底紋（三角形圖樣） |
| `--ba-tex-angle` | `assets/ui/angle_deco.png` | `Image_AngleBtn_Deco`（480×126） | 面板右上角斜帶裝飾 |
| `--ba-tex-grad` | `assets/ui/grad.png` | `Common_Gradient`（300×16） | 面板頂部打光 |
| `--ba-tex-frame` | `assets/ui/frame_story.png` | `Img_Frame_Story`（73×89） | 圓角框（HUD 圖示鈕形狀依據） |

來源 bundle：`uis-00_images-*-textures*.bundle`（JP 2025-07-02 烘焙；索引 966 張 UI 貼圖
見 `~/.cache/ba-probe/ui_tex_index.json`）。

### 為什麼貼圖要由 JS 設變數、不寫死在 CSS

CSS 的相對路徑在**打包版（file://）**會指到 app 目錄，但 UI 貼圖是執行期從 core 包下載到
`userData/assets/`，只有 `app://` 協議找得到。所以 `renderer/app.js` 的
`applyUiThemeTextures()` 用 `assetUrl()` 產生 URL 再設 `--ba-tex-*`：
dev（vite）＝相對路徑、打包＝`app://assets/ui/…`、網頁＝相對路徑。

### 版面語彙（v1 → v2）

| 元素 | v1 | v2 |
|---|---|---|
| 面板 | 深藍漸層圓角卡片 | 白底＋三角紋＋**左側青色豎條**＋右上斜切 |
| 標題 | 淺色小字＋漸層線 | 深藍粗體＋青色短豎條（`border-left: 3px`） |
| 主鈕 | 藍色半透明 | 青色漸層＋白字＋陰影（`#3fb0f2→#088ce4`） |
| 次鈕 | 半透明白框 | 白底＋鈷藍字＋1px 藍框 |
| 分段鈕 | 圓角方塊 | **平行四邊形**（`clip-path`，斜切 7px） |
| 分頁 | 圓角膠囊 | 斜切 tab，選取＝青色底白字 |
| 側欄 | 半透明深色 | 淺色清單，選取列＝青色漸層＋斜切右緣 |

### 已知限制（與 v1 相同，未變）

UI prefab 的排版尺寸與 `m_Border` 取不到（managed MonoBehaviour 無 typetree、bundle 內無
Sprite 物件），所以**版面間距仍是 App 既有值**，貼圖以 CSS 背景呈現而非 9-slice。
要更進一步需要帶 typetree 的 UI bundle（PC/Steam 版）。

### 驗證

`tests/ui_theme_probe_main.js`（6 張截圖：HUD／設定／兩個分頁／匯出／側欄），
console 0 錯。截圖在 `~/.cache/ba-probe/ui_theme/`。

---

## UI 2.0（2026-12-17）：實際玩 BA 之後的整套重寫

前四層（v1 色票 → v2 貼圖 → v3 遊戲 sprite → v4 補抽）是「把遊戲顏色搬過來」；
2.0 的來源不同：**在 Waydroid 上真的打開日服 BA 玩一輪**（登入→簽到簿→主大廳→選單→
選項→學生清單→編輯→角色頁），把看到的版面／色票／元件語彙量下來，重寫 App 的
UI/UX 骨架（不是再加一層 override，而是換版面）。

### 量測來源（`~/BA-Agent-Output39/data/prep/ui20/shot_*.png`，1920×1040）

| 觀察點 | 量到的值 | 截圖 |
|---|---|---|
| 選項面板底 | `#ffffff`；標題帶 `#f0f3f4` | shot_018／022／023 |
| 左側豎排分頁底 | `#c6e9ff`；選取＝白底＋藍字＋左側藍條 | shot_018 |
| 標題墨／內文／選取藍字 | `#2d4663`／`#506d8d`／`#005e86` | shot_018 |
| accent（radio／選取） | `#6dd0fd` | shot_023 |
| 主按鈕填色／字色 | `#77ddff`／`#2d4663` | shot_014／022 |
| 標題黃底線 | `#fcef62` | shot_018 |
| 主大廳頂列 | 左上深藍斜切名牌（Lv.＋名＋經驗條）＋右側資源膠囊＋圓形圖示鈕 | shot_016 crop_lobby_top |
| 主大廳底列 | 白霧條＋8 個「圖示在上、文字在下」導覽項 | shot_016 crop_lobby_bottom |
| 學生清單 | 標題帶＋搜尋＋排序；白卡列（頭像＋名） | shot_024／030 |
| 對話框／通知彈窗 | 白底圓角、標題居中＋黃底線、右下主鈕 | shot_014／017 |

### 改了什麼（`index.html` 尾端 `UI 2.0` CSS 層＋HTML 骨架）

1. **HUD 重排**：左上深藍斜切名牌（`#titleCap` 紀念大廳 caption＋`#charName`）；
   右上 `#hudTopBtns` 兩顆白圓鈕（遊戲 `icon_info`／`icon_skip` sprite mask）。
   HUD 改為**常駐**（BA 大廳 UI 一直看得到；要乾淨畫面用「專注模式」）。
2. **底部導覽列 `#hudBottom`**：原 `#sbCtrl` 的 7 顆控制鈕＋「學生」＋語音切換整組搬進
   BA 式底列（`#hudNav`，白霧條、圖示在上文字在下、`.on` 藍底）。id 全部不變。
3. **設定面板＝BA「選項」版面**：`#settingsPanel.open` 改 CSS grid
   （`64px 1fr auto` × `196px 1fr`）：`.u20-head` 標題帶（黃底線＋`#setCloseX`）→
   左側豎排 `.set-tabs`（`#c6e9ff` 底、選取白底＋左藍條）→ 右側各 `setTab*` 各自捲動。
4. **側欄＝BA「學生清單」**：`.sb-titlebar`（`學生列表`＋藍豎條標題）＋`.sb-searchrow`；
   白卡列 `.sb-item`（圓角 13、頭像 38px 圓角框、選取藍底＋左 accent 條）。
5. **匯出面板／角色介紹面板／確認框**：白底＋標題帶黃底線＋藍主鈕；角色介紹改白底
   （原本 `.info-lines .line` 是深色主題的近白字 → 2.0 一併改墨色，台詞可讀）。
6. **確認框 z-index 60 → 80**：舊值與 `#settingsPanel` 同層且 DOM 在後 → 從設定頁開的
   確認框（管理空間→刪全部大廳包）整個被設定面板蓋住（2.0 前就存在的 bug）。
7. **控制項統一**：`.segs`／`.sbtn`／`.btnTxt`／input／select／range（BA 音量條）全部
   換成 2.0 語彙；`#settingsPanel .lbl[data-i18n]` 的 v3 白→灰漸層字（在白底上幾乎
   看不見）改回墨色。
8. **i18n**：`ui_i18n.json` 加 `hud.caption`、`nav.students`（5 語齊全，check_i18n 通過）。
9. **小螢幕**：≤760px 底列縮圖示、設定面板單欄（分頁橫排）。

### 驗證

- `tests/ui20_probe_main.js`（新）：結構斷言（`#hudNav` 8 項、`#titleCap`、`.u20-head`、
  `#setCloseX`、`.sb-title`）＋ 11 張截圖（HUD／設定 5 分頁／匯出／側欄／介紹／確認框）
  → `~/.cache/ba-probe/ui20/`，console 0 錯。
- `tests/gcl_row_probes_test.mjs`：8 條 app.js 行號因 12-16/17 夜班改碼漂移 >±64 →
  已重新錨定（99/99 PASS）。
- `npm run test:unit`：除 `spine_noise_l3_test`（22:32 core pack 換 CI 解碼版 PNG，
  與本輪無關）外全過；`npm run lint` 通過。

---

## UI 2.0 追加（2026-12-18）：字體對齊遊戲＋UI 音效＋用語對齊

### 1. 介面字體按語言（原本 zh-TW 被 Malgun Gothic 渲染）

- 問題：`:root --uiFont` 寫死 `'BA MalgunGothic'` 領頭 → zh-TW 介面被 Malgun（韓文字型）渲染。
  用 Waydroid 的 TW 遊戲截圖（`prep/ui20/shot_018.png`「選項」）逐字比對字型：
  **Noto Sans TC 最接近**（ink ratio 0.495 vs NotoTC-Medium 0.446／Malgun-Bold 0.500；
  字形平均差 NotoTC 43.8 < NotoSansJP 51.5 < Malgun-Bold 65.6）→ 遊戲 TW 用 Noto Sans TC。
- 修：`uiFontFor(uiLang)`＋`applyDocLang()` 設 `--uiFont`（與 `#chatDialog` 的 `--chatFont`／
  `balloonFont` 同一套語言規則）：tw/cn → `'BA NotoSansTC'`；ja/kr/en → `'BA MalgunGothic'`
  （kr 後備 `BA NotoSansKR`）。ui20_probe 加字體斷言。

### 2. UI 音效（2026-12-18 晚：照遊戲真值對齊）

- 深挖遊戲資料（`~/BA-Agent-Output39/data/prep/UI_SFX_DESIGN_REPORT.md`）：
  - `SoundUIExcel` 表 18 列；16,399 個 UI 音效元件中 **15,856（96.7%）** 是
    `BUTTON_CLICK` → `Audio/SFX_UI/UI_Button_Touch`（0.0442s）；返回是
    `BACK_BUTTON_CLICK` → `UI_Button_Back`（0.0707s）。
  - 遊戲在 `MXButton.OnPress(true)` **按下瞬間**播（不是放開的 click）；`MXToggle` 預設同
    `BUTTON_CLICK`；`UGUIManager.OnBack` 播 `BACK_BUTTON_CLICK`。
  - 播放音量：`source.volume = 1.0`、pitch 1.0、mixer `Fx UI`（0 dB）疊在 `Fx Bus`（-2 dB）下
    → 相對 Master -2 dB ≈ 0.794。
  - 沒有「開面板／確認／錯誤」的點擊音；`UI_Notice` 只綁 `TITLE_BUTTON_NOTICE`（0 使用）；
    `UI_Complete_Check`／`UI_Error_Neg` 不在點擊表。遊戲 `SkipButton` 是顯式無聲
    （`SoundUniqueId=""`、`PlaySound=0`）。
- Player 落地（`renderer/app.js` 尾端）：
  - `UI_SFX_FILES = { click: 'ui_button_touch', back: 'ui_button_back' }`（只留 2 檔；
    `open/confirm/error` 三顆已從 `manual/ui`、manifest、core pack 移除）。
  - 全域 `pointerdown` 委派（capture，`button===0`）→ `playUiSfx('click'|'back')`；
    `#btnSkip` 列入 `UI_SFX_SILENT_IDS`（無聲）；`showErr` 不再播音。
  - `UI_SFX_GAIN = 10^(-2/20)`（≈0.794）；無去抖、無 per-button 音量。
  - 設定→視覺效果「UI 音效」可關（`localStorage ba_uisound`，預設開）。
  - 來源：`Assets/scripts/extract_ui_sfx.py` → `manual/ui/*.ogg` → core pack `assets/ui/`；
    provenance：`Assets/data/ui_sfx_manifest.json`。ui20_probe 加 `ui-sfx-behavior` 斷言
    （pointerdown 播／click 不播／btnSkip 無聲／back 0.0707s／gain 0.794／只剩 2 檔）。

### 3. 用語對齊（Waydroid TW 實測）

- 確認鈕 `確定` → **`確認`**（遊戲 通知／歡迎獎勵 彈窗的按鈕）；語音 `日文／韓文` → **`日語／韓語`**
  （遊戲 選項→語言→變更語音：韓語／日語）；`學生列表` → **`學生清單`**（遊戲學生畫面標題）。


## UI 2.1 精緻化（2026-12-18 晚）

使用者回饋：「有些圖示（SVG、Emoji）不太好看，畫好看一點，並全部換成 SVG」、
「很多字都太小了，你早上玩 BA 的時候，應該沒看到有這麼多小字吧？」

### 1. 全部圖示改 inline SVG（同一套 24×24 線性圖示）
- HUD 頂部 `#icoInfo` / `#icoSkip`：原本是遊戲 PNG sprite 的 CSS mask（`--ico`），
  改 inline SVG（info 圓圈 i、skip 雙箭頭）；`applyUiThemeTextures` 不再載入
  `icon_info.png` / `icon_skip.png` / `icon_menu.png`。
- 底列 8 項：學生（2×2 圓角格；開側欄時 JS 切 `#btnStudents.is-open` → 換成 X）、
  音樂、全螢幕（fs-in/fs-out）、專注模式、匯出影片（攝影機＋播放三角）、設定（齒輪）、
  人氣排行（獎盃）、濾鏡效果（對比半圓）。
- 關閉／排序／停止：`#infoClose`、`#sbClose`、`#setCloseX` 的文字 `×`、`#sbSort` 的 `A↓`、
  `#recStop` 的 `■` 全部換 SVG；`#sbSort` 改 `ICO.sortName`／人氣排序 `ICO.flame`。
- 側欄搜尋框加放大鏡 SVG（`.sb-searchbox`）。
- 管理空間：`spaceDel` `✕`→`ICO.close`、`spaceDl` `⤓`→`ICO.download`、`sg-arrow` `▾`→
  `ICO.chevron`、`setAssetsStatus` 的 `✓/⏸/⤓`→`ICO.check/pause/download`；`verifyOk`
  i18n 去掉 `✓`；排序選項文字「大小↓」→「檔案大小」等（5 語）。
- `tray.js` tooltip 的 `⏸`／`🖼` 改純文字「（已暫停）／（桌布模式）」。
- `ICO` 新增 `check / pause / download / close / chevron / sortName / search`，筆觸統一
  `stroke-width 1.9`、`round` cap/join；`SVG_PLAY` 改正圓 ring。

### 2. 字級整體放大（遊戲 BA 的閱讀感；正文 16–17、標題 22–30）
| 區域 | 之前 | 現在 |
|---|---|---|
| HUD 名牌 caption／名字 | 11／21 | 13／25 |
| 底列標籤／圖示 | 12／22 | 15／26（min-width 94px） |
| 側欄標題／搜尋／列 | 19／14／15 | 23／16／18（頭像 44px） |
| 設定面板本體／分頁／區段標題 | 15／17／19(21) | 17／19／22 |
| 設定標籤／輸入／勾選 | 14 | 17／16／17（checkbox 26px） |
| 設定說明（inline） | 14／13 | 16／15 |
| 管理空間 summary／列／鍵 | 14／14／13 | 17／16／16 |
| 匯出面板標題／標籤 | 23／14 | 27／16（標題黃底線 opacity 1） |
| 角色介紹 名字／meta／intro／台詞 | 18／14／14／14 | 23／16／16／16（play 30px） |
| 確認框 標題／訊息 | 20／15 | 24／17 |
| toast／rotate／REC／err | 14 | 16 |
- 設定面板放大至 `min(1180px,95vw) × min(800px,92dvh)`、左欄 216px、標題帶 76px。
- 排行榜列 `align-content: start`（之前 flex:1 把 grid 列拉成超高空白）；列高緊湊＋底線。
- 側欄／角色介紹開啟時，寬螢幕（≥1440／≥1500px）底列讓位（`~ #hudBottom` 的 left/right），
  不再被面板遮住一半。
- 小螢幕（≤760px）維持單欄、字級略降（底列 11px、圖示 22px、設定 16px）。

### 3. 驗證
- `tests/ui20_probe_main.js` 新增 `ui21-polish` 斷言：15 個圖示容器都有 `<svg>`、
  5 個純圖示按鈕 `textContent` 為空、navFont≥14／titleCap≥12／sbItem≥17／setLbl≥16／
  setTab≥18／setHead≥21／infoLine≥15.5／expLbl≥15.5／dlgTitle≥22 → PASS。
- 截圖：1600×900（預設）、1920×1080（`_fhd`）、1366×768（`_laptop`）、720×900（`_m`）。
- `gcl_row_probes_test.mjs` 99/99 PASS（app.js 維持行數中性 27/27）、`npm run lint` OK。


### UI 2.1b 追加（同日，對照遊戲「選項」畫面再放大一輪＋細節質感）

對照 Waydroid 遊戲截圖（`prep/ui20/shot_018.png` 選項、`shot_016.png` 大廳）發現
上一輪還偏小，再放大一輪：

| 區域 | UI 2.1 | UI 2.1b |
|---|---|---|
| 名牌 caption／名字 | 13／25 | 14／27（面板 min 224） |
| 底列標籤／圖示 | 15／26 | **17／29**（min-width 104；HUD 鈕 50px） |
| 側欄標題／列／頭像 | 23／18／44 | **25／19／46**（寬 440） |
| 設定本體／標題／分頁／區段 | 17／30／19／22 | **18／34／22（居中）／25** |
| 設定標籤／輸入／勾選 | 17／16／17 | **19／17／18（checkbox 30px）** |
| 管理空間 summary／群組／列 | 17／16／16 | **18／18／17** |
| 匯出標題／標籤 | 27／16 | **30／17（寬 560）** |
| 資訊 名字／meta·intro·台詞／sec | 23／16／18 | **25／17／20（寬 480）** |
| 確認框 標題／訊息 | 24／17 | **26／18** |
| toast／REC／err | 16 | **17** |

- 細節：
  - 下拉選單 `appearance:none`＋**自繪 SVG 箭頭**（取代 OS 原生箭頭；`background-image !important`
    蓋掉舊 `#settingsPanel select { background: #fff !important }`）。
  - 設定分頁切換淡入（`u20TabIn .18s`）＋ `prefers-reduced-motion` 關閉動效。
  - `:focus-visible` 統一天藍 focus ring（鍵盤操作）。
  - `#err` 改 BA 白底紅邊卡片（`#err.ok` 綠色版）。
  - 實驗性分頁內容改淺藍卡片；關於頁「下載桌面版」改按鈕＋下載 SVG（i18n 移進 span 保留 SVG）。
  - 白底對比修正：BGM 列改深琥珀 `#8a6d1f`／成功訊息 `#1f7a45`／警告 `#a46a00`；
    空間列次要字改 `--u20-ink2`／`--u20-muted`；排行榜列 hover 底色。
  - 小螢幕底列縮到 min-width 58／圖示 22／字 12，720×900 不再切掉「韓語」。
  - 側欄／資訊面板底列讓位門檻改 ≥1520／≥1580px（配合放大後的 nav 寬度）。
- 探針：`ui21-polish` 門檻更新（桌面 navFont≥16／setTab≥20／setHead≥23；行動裝置 ≥11／16／19）、
  新增 `selBg` 必須是 `url(...)` SVG；`UI_LANG` env 可跑英文版（英文 1600 實測 nav 不裁字）；
  白閃等待改「連續 2.5 秒 opacity<0.02」避免 FHD 拍到 intro 全白。

## UI 2.2（2026-12-18 晚）：底列改遊戲式整條白霧條＋彩色插畫 SVG

使用者裁決：「更貼遊戲，底列改成整條白霧條。指定用 SVG 純粹是覺得 Emoji 很醜，SVG 也加畫彩色插畫。」

- **底列（量自 `prep/ui20/shot_016.png`，1920×1040）**：
  - 遊戲條：x 32..1888（左右 1.67vw）、y 957..1016（高 59px＝5.7vh）、圓角 10px、底距 24px（2.2vh）、
    白霧漸層 `#f3f4f4` 系半透明白。圖示約 100px（5.2vw）浮在條頂上、標籤約 24px（1.25vw）深藍墨。
  - 落地：`#hudBottom` 定義 `--navBarH: clamp(48px,5.7vh,62px)`、`--navIco: clamp(52px,5.2vw,96px)`、
    `--navFont: clamp(14px,1.2vw,22px)`；`#hudNav` 全寬（左右 1.7vw 留白）＋白霧漸層＋backdrop blur＋
    圓角 `clamp(8px,.55vw,12px)`；`.ctl-btn` 改 `flex:1 1 0` 等分（英文標籤 ellipsis 防裁）。
  - 圖示改絕對定位浮在條頂：`.ctl-btn .ico { position:absolute; left:50%; bottom:calc(100% - 9px); transform:translateX(-50%) }`
    （8 顆皆 `floating=true`，1600 實測浮出 73px）。
  - 選取態（`.ctl-btn.on`、`#btnStudents.is-open`）改深藍斜邊頁籤感（`#3a608c→#1f3d5f` 漸層＋白字＋內高光）。
  - 側欄／資訊面板開啟時 `--navIco` 縮為 `clamp(48px,4.2vw,72px)` 防擠。
- **彩色插畫 SVG（全部 10 顆：底列 8＋HUD info/skip）**：
  - 統一語彙：`viewBox 0 0 64 64`、白底＋天藍→深藍漸層（`#6fd0ff→#1e82e8`）、深藍描邊 `#15508f`、
    白高光＋金/橙/粉點綴（`#ffd75e`/`#ffa64d`/`#ff9ec4`）。
  - 內容：學生＝傾斜 ID 卡（藍底＋人像照＋三條線）；音樂＝雙音符＋金色星；全螢幕＝顯示器＋四角
    括號＋橙播放三角（fs-in/fs-out 各一）；專注＝相機光圈鏡＋金色星；匯出＝攝影機＋橙播放三角；
    設定＝藍齒輪（8 齒、白圈藍心）＋高光弧；排行＝獎盃＋金星＋底座；濾鏡＝魔法棒＋金/粉/青三顆星。
    HUD info＝藍圓 i 徽章；skip＝藍底橙心雙快轉三角。
  - `.btn-ico` 尺寸：HUD 鈕 36px（原 25）；底列 `.ico` 100% 填滿。
- **踩到的坑（修好）**：v1 的 `.ctl-btn` 還留著 `clip-path: polygon(...)` 平行四邊形斜切，
  會把浮在條上的圖示裁成 0（只剩條內 8px 一條縫）→ 新規則加 `clip-path: none !important`；
  `#btnStudents` 舊 `position:static` 蓋掉新的 `relative`（圖示全飄到 nav 正中央）→ 改 `position:relative`。
- **探針**：`ui20_probe_main.js` 新增 `ui22-fogbar` 斷言——寬度 ≥93%（行動 ≥90%）、圓角 ≤14、
  漸層背景、≥7 顆圖示浮在條頂上且浮出 ≥30px、SVG 多色（≥9 顆 SVG 各有 ≥3 色、總色 ≥20）→ PASS。
- **驗證**：1600×900（中文／英文）、1920×1080、720×900 probe 全 PASS；gcl 99/99 PASS；lint OK。

## UI 2.3（2026-12-18 晚）：移除左上學生卡＋底列更貼遊戲（半透明＋小圖示＋白底插畫）

使用者回饋：「HUD 好多了，但與遊戲還是有差。遊戲沒那麼大，而且畫的更精緻，我們的太過突兀。
而且仔細看遊戲的那一層白底色，其實是半透明的。1. 把左上角的學生標示卡移除 2. 把排版做得更像」

- **移除左上角學生標示卡**：`#titleBlock { display:none !important }`（保留 DOM：`charNameEl` 仍被
  app.js 更新、匯出用）；`#hudTop` 改 `justify-content:flex-end`，右上兩顆圓鈕靠右。
- **底列半透明**（量自 `shot_016`：over 粉紅 255,195,190 → 244,240,239；over 深紫 74,74,145 → 243,244,244
  ⇒ 遊戲條是偏藍白 `~rgb(243,248,251)`、alpha ≈ 0.85，不是純白不透明）：
  `#hudNav` 改 `rgba(248,251,253,.86)→rgba(243,248,252,.82)→rgba(240,246,251,.84)`＋`blur(12px)`；
  邊框 `rgba(255,255,255,.86)`。
- **圖示更小、不突兀**：`--navIco` 5.2vw → **4.0vw**（1600 為 64px，1920 為 76px；遊戲量測約 64px@1600 等價）；
  重疊條頂 9px → **4px**；`.ctl-btn` 下緣 padding 5 → **9px**（標籤垂直居中於條內，貼近遊戲 58% 位置）；
  側欄/資訊開啟時 `--navIco: clamp(44px,3.6vw,60px)`；手機 `34px`。
- **圖示重畫（更精緻、白底插畫語彙）**：改「白底＋藍描邊＋淺藍漸層＋少量金/橙/粉點綴」——
  描邊 `#2f7cc0` 細線（1.5–2px，取代深藍粗線）、主體白→淺藍漸層 `#ffffff→#bfe3fb`、
  強調藍 `#43a7ee`、柔和橘 `#ffc078`／金 `#ffe08a`／粉 `#ffb8d2`；加白色外緣貼紙感
  （`drop-shadow(0 0 1.1px #fff)×2 + 柔和投影`）；10 顆（底列 8＋HUD info/skip）全部重畫。
- **探針**：`ui21-polish` 加 `titleHidden`（`#titleBlock` display none，取代 titleCap 字級門檻）；
  `ui22-fogbar` 加 `maxAlpha`（由 background-image 解析 rgba alpha，門檻 ≤0.88）＋`floatAbove ≥24`。
- **驗證**：1600 tw/en、1920×1080、720×900 全 PASS；gcl 99/99；lint OK。

## UI 2.4（2026-12-18 晚）：語音切換收進設定，底列只留 8 顆

- 使用者同意（「HUD 好還是側欄好」→ 維持 HUD；「語音那組收進設定」→「好」）。
- 把 `#hudVoice`（語音 日語／韓語）從 `#hudNav` 移到 `#settingsPanel` → `#setTabMain` 的「語言」section，
  成為 `.panel-row#setVoiceLangRow`（沿用 `#ctlVoiceSegs`／`#ctlVoiceLbl`，app.js 的
  `ctlVoiceSegs` 點擊監聽與 `ctlText('voiceLang')` 更新不用改）；`#hudNav` 只剩 8 顆 `.ctl-btn`，
  `flex:1` 等分整條，不再有右端語音區（更像遊戲大廳底列）。
- 清掉死掉的 `#hudVoice` CSS（base／2.1b／兩個 mobile 區塊）與 idle 的 `.segs` pointer-events 規則。
- 探針：`ui22-fogbar` 加 `voiceInSettings`（`#settingsPanel #ctlVoiceSegs` 存在且 `#hudNav` 內沒有）。
- 驗證：1600 tw/en、1920×1080、720×900 全 PASS；gcl 99/99；lint OK。

## UI 2.5（2026-12-19）：學生選擇改成遊戲「選擇值日生」彈窗

- 起因：使用者貼遊戲「選擇值日生 3/10」截圖打回——「遊戲選角色是跳出視窗，不是側欄；要學就學整套」。
  先派 8 班實玩（hy4flash-free，累計 261 分鐘、542 張截圖，每班過證據閘）量出規格
  `~/BA-Agent-Output39/data/prep/ui25/GAME_UI_SPEC.md`，再用 UnityPy 讀 `UICharacterSelectPopup` prefab
  （`ui-_mxload-prefabs-2025-11-28_assets_all_3738462295`）交叉比對；主線親眼看原圖才動手。
- **單位**：遊戲 UI 畫布 2960×1665 NGUI 單位＝1920×1080（可視 1040）⇒ `--gu: min(100vw/2960, 100vh/1600)`
  （prefab 座標 ×0.6486＝截圖像素，入口按鈕算出 1618 vs 實測 1615）。窄視窗（長寬比 ≤ 6:5，遊戲沒有這種比例）
  主彈窗改吃滿 94% 寬、說明彈窗 93%，不然名字會小到被截斷。
- **形式（全部是量到的）**：面板 1657×1356（實測 px (424,80,1072,866)）置中、`Common_Popup_Bg` 原生比例 9 宮格
  （下緣 947–960 的深色帶是它自己的陰影）；標題帶 133 單位 `#f3f7fa`＋左上幾何裝飾；標題 `#2c4563` 字級 74、
  下方黃點線 `#fdee60`；「?」緊接標題右側 (1058,100,52,50)、✕ 中心 (1449,126)；工具列 129 單位：
  「選擇中 N/10」`#456589`／`#153757`、全部隨機 OFF（灰膠囊 a9a9a9；ON 藍 0780ff、文字改「隨機選擇中」）、
  放大鏡 120×90（按下去藍底 188cff＋白圖示）、藍漏斗＋排序名稱 439×90（頂部藍線＋右上藍三角）、排序方向 191×90，
  全部 skewX(-9deg) 平行四邊形＋底部硬陰影；灰內容區 1614×770 `#d3d4d1`（捲軸 b9b9b7／989898）；卡片欄距 262、
  列距 350、卡 244×337，選取框 `#c9fd14` 四角加粗、號碼角標中心 (240,51)、姓名底板 `#435266`；
  底部取消 `#d3e8f0`／確認 `#77ddff`＋`Common_Btn_Normal_B_S_Pt`、可見寬 512×176、間距 74、skewX(-10deg)，
  沒選人也沒開隨機時「確認」停用（prefab `Btn_Disable` d6d6d6／828282）；遮罩黑 alpha .55；
  開啟 0.5 秒（遮罩先壓暗→面板 .947→1 縮放淡入→卡片補上），關閉一幀內消失。
- **附屬彈窗**：「?」→ 說明輪播（1900×1184、深色圖區、框外左右箭頭、頁點；第 1 頁是遊戲原文
  「可點選學生使其成為出現在大廳的值日生／最多可選擇10名值日生」，其餘頁是 Player 自己的操作說明）；
  排序盒 → 「顯示設定」（2797×1375、左分頁欄 416／分頁高 123、右清單頭 `#cfe9f8`＋「全部重置」、
  勾選 `#54ecff`、單選藍點 `#6fd1fb`）。
- **語意**：點卡片＝勾選（號碼依選取順序重編，滿 10 名提示），「確認」才寫回 `ba_duty`／`ba_dutyRandom`；
  取消／✕／Esc／點遮罩／開設定面板＝丟棄草稿。值日生集合（≥2 位）或全部隨機時，畫面左右緣出現遊戲的白色箭頭
  （(30,520)／(1880,520)），在集合裡輪播；全部隨機每次抽一位。排序方向鈕即時反向（遊戲 S02 024/025）。
- **Player 才有的東西怎麼放**：釘選放遊戲職位圖示的位置（頭像右下）；遊戲「LV.1」標籤的位置放變體標籤
  （泳裝／新年…），光桿列撞名時放 key 前綴（`Asuna` vs `CH0281`）；人氣前 10 名小火焰接在標籤後面；
  目前大廳的姓名底板加一圈 `#6dd0fd` 內框（遊戲沒有「目前」這件事）。顯示設定只有 1 個篩選（日服限定）＋2 個排序鍵。
- **如實記錄**：①「?」鈕 prefab 算出 x=1199、繁中版實測 1058（日版配置不同）→ 以實測為準；
  ② 未選取卡片「頭像去飽和」來自遊戲說明示意圖（正式畫面量不到，帳號只有 3 張已選卡）；
  ③ 遊戲「確認」鈕按下去的行為依帳號安全規定未驗證，Player 的確認語意是照說明文字推的；
  ④ 標題 ja/ko/en 是 best effort（en 用 prefab 預設字串 `Character Selection`）；⑤ 說明彈窗只有文字、沒有遊戲的示意圖。
- 清掉舊側欄死 CSS 20 個區塊 58 行（`.sb-head/.sb-title*/.sb-search*/.sb-group-head/.sb-pin`）與
  「側欄開啟時底列讓位」規則；`.sb-item/.sb-ico/.sb-keyhint/.sb-empty` 仍給桌布分頁用。
- 探針：`ui25-picker-geom`（外框與分帶換成單位比對，扣掉斜切的外框矩形）、`ui25-picker-interact`
  （勾選重編／隨機／搜尋／顯示設定／排序方向／說明翻頁／Esc 先關附屬彈窗／取消丟棄）、`ui25-picker-confirm`（寫回、關閉、箭頭出現、不亂切大廳）。
- `tests/gcl_row_probes_test.mjs` 的帳本把 `impl_token` 綁在 `app.js` 行號：這次在中段加了約 300 行，
  依 HEAD→現在的差異映射把 33 組參照重錨（98 條回到 ±3，原本 55 條）。
- 驗證：1920×1040、1600×900、720×900 全 PASS、console 零錯誤；與遊戲截圖像素對照——選取框單卡 166×218 vs 166×220、
  欄距 170 vs 170、確認鈕左緣 985 vs 984；gcl 99/99；lint OK。

- ⚠️ **本節部分數值已被下一節（UI 2.5b）的像素層校正推翻**：面板本體高度、斜切角、工具列四盒、大按鈕尺寸、標題帶底色、
  幾何裝飾方向以 2.5b 為準；「720×900 全 PASS」也不成立（見 2.5b 如實記錄）。

## UI 2.5b（2026-12-19 下午）：確認框＝遊戲「通知」框＋值日生彈窗的像素層校正

- **方法換了**：UI 2.5 的探針量的是 DOM 外框矩形，期望值又是我自己換算的，所以「全綠」只證明「照我的換算做對了」。
  這一輪改成**同一套偵測規則量遊戲截圖與 Player 截圖**（同為 1920×1040），墨框、黃線、色帶、著色程度逐項相減；
  遊戲截圖不進 repo，量到的數字寫成常數放進 `tests/ui25_pixel_check.py`。
- **確認框（刪除資源／跳過開場）＝遊戲「通知」框**（S07 021 實測 (540,184,838,666)＝1292×1027 單位＋陰影 23）：
  外框同 `Common_Popup_Bg`、標題帶 `#f0f3f4`（133 單位）＋左上幾何裝飾、標題一律「通知」字級 70、黃底線 100×7px、
  ✕ 墨框 38px（中心距右緣 77 單位）、本文置中字級 62 `#3c4450`、本體 `#f0f0ef`、底部取消／確認 527×160 間距 55
  （外框 364×104 扣 12° 斜切外擴）、右下幾何裝飾 709×370。開啟＝遮罩＋面板同步淡入、無縮放；關閉一幀。
  呼叫端給的標題併進本文第一行（`showConfirm({title,msg})`），✕＝取消。破壞性確認的確認鍵借遊戲黃色行動鈕 `#f5e94b`。
- **值日生彈窗校正**（都是像素比對量出來的，UI 2.5 的數值以這裡為準）：
  ① 面板本體是 1653×**1335** 單位（866px），1356 是**含底部陰影**的高度——原本多加了一次陰影，整個面板高 13.6px、上移 7px；
  ② ✕ 的 svg 盒換算錯（path 只佔 viewBox 的 14/24）：墨框 27px → 38px，盒 92 單位、描邊 1.9；
  ③ 工具列與大按鈕的斜切角實測 **12°**（上下緣位移 12px／57px），不是 9°／10°；
  ④ 工具列四盒照中線實測重排：全部隨機 290、搜尋 100、下拉 415、排序 172，間距 27／21／13，右距 35；
     漏斗塊 73、漏斗 36；排序圖示重畫（三橫條 24px＋右側箭頭）；盒底 `#f4f4f3`、OFF 膠囊 `#bdbfc1`；
  ⑤ 面板底部陰影帶被 `.sp-bg` 的白底墊成淺灰 → `background-clip: padding-box`；
  ⑥ 左上與右下幾何裝飾在遊戲是**水平鏡像**畫的（貼圖原樣左透明／左實）；右下的大小用遊戲截圖的著色程度（b−r）
     對 4 種方向 × 尺寸擬合：鏡像 833×433 單位、誤差只有其他方向的一半（通知框 709×370）；
  ⑦ 大按鈕本體 512×**160**、字級 68、細描邊＋柔陰影（原本 176 高、深色框、硬底陰影）；「選擇中」中心 y 197；
  ⑧ 標題帶底色 `#f7fafb`（規格寫的 `#f3f7fa` 是裝飾淡出段）、黃底線改以標題盒中心定位（值日生 120 單位、通知 119.5）。
- **窄視窗 P0（d14cbaf 已上線的回歸）**：`--gu: min(0.00057vw, …)` 少乘 100，長寬比 ≤ 6:5 的視窗面板只剩 6.8px 寬。
  更正為 `min(0.0569vw, 0.0625vh)`（說明彈窗 `0.0489vw`），探針公式同步。一般 16:9／16:10 視窗不走這條規則、不受影響。
- **如實記錄**：① 先前「720×900 全 PASS」不成立——那張截圖面板只有 403px（56%），放大規則當時沒生效；
  ② 通知框在遊戲截圖裡比「含陰影置中」低 3.5px，單憑一張圖無法定案 Canvas 的可視位移，照置中做；
  ③ 破壞性確認（刪除）在遊戲裡依帳號安全規定沒按過，黃色鈕是借「領取／使用」那一型，不是量到的；
  ④ 本文與標題的筆畫比遊戲略粗（字型不同，Noto Sans TC 的 90%/70% 對遊戲的字），大小與位置已對齊。
- **清理**：4 層舊確認框 CSS 與只剩它們在用的 `.sbtn` 全刪；P03／P08 之後沒人引用的 i18n key 5 個移除。
- **探針**：`ui25-picker-geom`／`ui25b-dialog` 加入以遊戲實測換算的位置真值（✕、「?」鈕、「選擇中」、四盒中線、外框在
  1920×1040 落在 (424,80)～(1496,946)）；新增 `tests/ui25_pixel_check.py`（29 項像素層：墨框、黃線、陰影帶、裝飾方向、
  底色），Electron 探針在 1920×1040 時自動呼叫。靈敏度：修正前同一套檢查 FAIL 4 項（裝飾方向、遮罩寫反、帶色），修正後 29/29。
- 驗證：1920×1040 與 720×900 全 PASS（含像素層）、console 零錯誤；gcl 99/99；lint OK；vite build OK。

## UI 2.5c（2026-12-19 傍晚）：匯出面板＝遊戲「選項」視窗文法（P07）

- **採用哪一套**：遊戲的「選項」視窗（S07 006/024/025，實測外框 1356×706px＝2090×1088 單位）是設定列的原型——
  白卡列、左藍條標籤、單選鈕、滑桿、方形勾選框；底部「取消／確認」雙鈕則取自「顯示設定」視窗（S02 021，同一套卡片＋
  底部斜切大鈕）。兩者都是遊戲自己的視窗，拼起來是遊戲沒有的「可確認的選項視窗」（遊戲的選項視窗沒有底部鈕、靠 ✕ 關）。
- **版面（單位；1 單位＝0.64865px@1920）**：外框 2090×1447（＋底部陰影 23）＝1470；標題帶 130（`#f0f3f4`＋底線 5u `#dcdddd`）、
  標題「匯出動畫」字級 70（墨心距頂 64.8 ⇒ 盒中心 63）、黃底線 `--line` 56／`--line-x` 6.5、✕ 中心距右 79.5／距頂 61；
  內容＝白色面板（邊 2u `#c2ced9`、圓角 10u、內距 12u）內一層 `#eeeeed` 捲動區（內距 14u、列距 12u）＋白卡 156u（＝音量列
  101px、邊 2u `#cdd0d4`、圓角 6u）；每卡＝左標籤欄 359u（藍條 6×43 `#5cd3ff` 在 41.6u、字 46u 700 `#4e6a8a` 在 60u）＋右控制項；
  底部雙鈕 `.sp-bigbtn` 527×160、間距 55、上緣距外框頂 1255。
- **控制項全部用遊戲貼圖／實測值**：單選鈕＝`radio_bg.png` 60u（選中疊 `radio_on.png` 40u；選中字 `#2c4563`、未選 `#babdc1`，
  與選項視窗實測一致）；勾選框＝音量列方形框 100u（邊 3u `#abacac`）＋選中 `icon_check.png` 74u（篩選畫面的勾）；
  滑桿＝軌 12u `#ccd3d6`＋兩端圓 49u＋藍拇指 40u（`radio_on`）；輸入框／下拉＝白底圓角 90u 高、字 44u。
- **「匯出 BGM」移到設定→音訊**：原本三顆鈕破壞文法；新 i18n key `set.audio`／`exp.bgmDesc`／`exp.voiceCard`。
  `#expBgm` id 與 `exportBgm()` 不變，只搬位置。
- **角色名**（`#expChar`）放標題帶右側（✕ 左邊），字 40u `#456589`——這是 Player 獨有資訊（遊戲的選項視窗沒有），其餘照遊戲。
- **行為**：✕／點遮罩／Esc／取消 都關（皆不啟動匯出）；開始匯出沿用原流程；Talk clip 卡只在「動畫＝Talk」出現，
  多一張卡時內容區可捲（同遊戲選項視窗的捲動區），底部雙鈕固定。
- **如實記錄**：① 遊戲選項視窗沒有底部大鈕，底部雙鈕是借顯示設定視窗的（同為遊戲樣式，但遊戲沒有「選項＋確認」這組合）；
  ② 比例列 6 個選項用 280u 欄距（遊戲 4 欄是 378u，6 欄照 378 會超寬）；③ 右下幾何裝飾沿用值日生彈窗擬合的 833×433
  （選項視窗的裝飾大半被內容面板遮住，只在 23px 邊條露出，擬合不可靠）；④ Talk clip 下拉是 Player 既有控制項，遊戲無對應；
  ⑤ 選項視窗的「基本值」鈕／左分頁欄沒有採用（匯出面板沒有分頁）。
- **探針**：`ui20_probe_main.js` 新增 `ui25c-export`（外框、標題帶、✕、6 張卡 156/12、標籤 46、雙鈕 527×160/55/1255、
  單選 60、勾選框 100、匯出 BGM 在設定）與 `ui25c-export-ix`（✕／遮罩／Esc／取消都關且不匯出；Talk 卡出現→可捲→消失），
  加拍 `04b_export_talk`；`tests/ui25_pixel_check.py` 新增 `--export` 10 項（帶色、本體、白卡、卡間 `#eeeeed`、陰影、
  標題墨框、黃線、✕、右下裝飾、兩鈕間無裝飾）→ 共 39 項。修正前後靈敏度：z-index 讓裝飾蓋住白卡時，幾何斷言全綠
  而目視看得見（這一輪是目視先抓到，才補的 `z-index: 1`）。
- 驗證：1920×1040 與 720×900 全 PASS（含像素層 39/39）、console 零錯誤、Electron 歸零；gcl 99/99；lint OK；vite build OK。

## UI 2.5d（2026-12-19 傍晚）：角色資訊面板＝遊戲「學生介紹」彈窗（P06）

- **原型**：遊戲的「學生介紹」彈窗（S05 053 實測外框 1348×764px＝2078×1178 單位：標題帶 `#f7fafb` 130u、標題「學生介紹」70u、
  黃底線 190px、✕ 中心距右 39.3u／距頂 64.8u、本體 `#f7f7f6`、右白卡 `#f8fcff` 795u、基本情報藍帶 `#2d4c72` 71u、資料列高 91u）；
  台詞列照「語音一覽」彈窗（S05 055：白列、左藍條 `#5cd3ff`、號碼、播放鈕）。原右側抽屜（480px）改成置中彈窗
  （2078×1450u，內容可捲），套與值日生／通知框／匯出面板同一副 `.sp-frame`／`.sp-bg`／`.sp-inner` 骨架。
- **版面**：左欄＝頭像 262×293u＋名字 86u `#2c4563`＋狀態 44u `#456589`＋「基本情報」藍帶（71u、白字）＋簡介 44u `#2d4663`；
  右欄＝白卡（795u、`#f8fcff`、邊 `#ccd5da`）六列（生日／年齡／身高／學年／興趣／CV，列高 91u、分隔線 `#d3d8dc`）；
  下方「紀念大廳台詞」藍帶＋白列（min-height 100u、左藍條 8u `#5cd3ff`、號碼 40u、文字 44u、播放鈕 90u 白底圓角框）。
- **保留的 id／行為**：`#infoName`／`#infoStatus`／`#infoMeta`／`#infoIntro`／`#infoLines`／`#infoClose`／`#infoBody` 不變；
  播放鍵 `.line .play` 的 JS 與 `.playing` 樣式沿用；✕／點遮罩（新增 listener）／Esc 關；`#infoPanel.open ~ #hudBottom` 的讓位規則歸零
  （已不是抽屜）；`toggleInfoPanel` 與 `renderInfoPanel` 未改。
- **i18n**：新增 `info.title`（學生介紹／学生介绍／生徒紹介／Student profile／학생 소개）；`info.introTitle` 文字改遊戲的「基本情報」。
- **如實記錄**：① 遊戲的「學生介紹」只有資料、沒有台詞列——台詞列是借「語音一覽」那一型的列（兩個遊戲視窗文法拼在同一彈窗）；
  ② 右卡資料列是照遊戲量到的 91u 列高，但欄寬 200u 是 Player 自己的（遊戲的 key 欄較窄）；③ 簡介區的「基本情報」藍帶在遊戲是
  位於頭像下方、我們也照放；④ 頭像在遊戲是 170×190px 的立繪縮圖，我們用 262×293u 的同比例框（既有 icon 圖）。
- **探針**：`ui20_probe_main.js` 新增 `ui25d-info`（外框 2078×1450、標題 70／63、✕ 39.5／64.8、頭像 262×293、名字 86、
  兩個藍帶 71u `#2d4c72`、右卡 795u `#f8fcff`、6 列 91u、台詞列 ≥100u 且播放鈕 90u、可捲、底列不讓位）與 `ui25d-info-ix`
  （✕／遮罩／Esc 都關）；`tests/ui25_pixel_check.py` 新增 `--info` 11 項（帶色、本體、白卡、藍帶、白列、藍條、標題墨框、
  黃線、✕、右下裝飾、乾淨區）→ 共 50 項。polish 的 `infoLine` 門檻改為跟單位縮放（1920 寬 29px、窄窗下限 12px）。
- 驗證：1920×1040 與 720×900 全 PASS（含像素層 50/50）、console 零錯誤、Electron 歸零；gcl 99/99；lint OK；vite build OK。

## UI 2.5e（2026-12-19 傍晚）：HUD 兩態隱藏＝遊戲手動 ⤡＋閒置自動淡出（P15）

- **遊戲兩態（GAME_UI_SPEC §2.7／§2.8／§10.5）**：① 閒置自動淡出——單點畫面即叫回（實測 >70s 無淡出，session 開頭已呈全淡出）；
  ② 手動 ⤡——點 ⤡ 後全 HUD 淡出約 0.5s、右上出現還原小鈕；還原要**連點兩下**（實測 150ms 間隔成功），單點只亮、點畫面不還原。
  原本 `#hud.idle #hudTop { opacity: 1 }` 的「HUD 常駐」覆寫移除（那條讓 idle 完全沒效果）。
- **⤡ 鈕**（新增 `#btnHudHide`，`#hud` 內）：遊戲 (1796,114,94,58)、底 `#e6e8e7`、墨 `#466398`。因 `skewX(-8deg)` 繞中心會把 bbox
  撐寬 `h·tan8°`、右緣外推 `h/2·tan8°`，元素盒取 4.47vw×5.58vh、右 1.78vw、上 10.96vh（可見外框＝遊戲 94×58）。
- **還原鈕**（新增 `#hudRestore`，`#hud` 內）：遊戲 (1790,26,100,56)、底 `#f3f4f4`、墨 `#466398`；元素盒 4.80vw×5.4vh、右 1.77vw、上 2.5vh；
  預設 `display:none`，手動隱藏態才出現（單點加 `.flash` 180ms）。連點判定窗 400ms（遊戲只量到 150ms 間隔成功，上限未量）。
- **兩態分開**：`#hud.idle`（閒置）與 `#hud.hud-manual-hidden`（手動）；`#hudBottom` 不在 `#hud` 內（body 的直接子元素）→ 用
  `#hud.idle ~ #hudBottom`／`#hud.hud-manual-hidden ~ #hudBottom` 選它。手動隱藏態 `markUserActive()` 不重新起閒置計時、點畫面不還原；
  還原時才 `markUserActive()` 重新計時。
- **閒置秒數**：`HUD_IDLE_MS = 75000`（遊戲實測 >70s 的**下界**，精確值未量到，待量）；`ba_debug.hudHide()` 可查 `ms/idle/manual`。
- **如實記錄**：① 遊戲的閒置秒數只知 >70s，取 75s；② 遊戲「單點畫面叫回」是 tap（pointerdown）——Player 的
  pointerdown／pointermove／mousemove 都走 `markUserActive`，所以移動滑鼠也會叫回（比遊戲寬鬆）；③ 還原鈕雙擊窗 400ms 是推定值；
  ④ ⤡ 鈕的圖示是自己畫的（外擴雙箭頭）／還原鈕（內收雙箭頭），形狀對照 S03 截圖，不是遊戲貼圖。
- **探針**：`ui20_probe_main.js` 新增 `ui25e-hudhide`（`ms≥70000`；加 `idle` → 上／下 HUD opacity 0；mousemove 叫回 → opacity 1；
  ⤡／還原鈕位置尺寸＝4.47vw×5.58vh 右 1.78vw 上 10.96vh／4.80vw×5.4vh 右 1.77vw 上 2.5vh；手動隱藏後上／下 opacity 0；
  pointerdown 不還原；單點不還原；兩下（120ms 間隔）還原）＋拍 `01b_hud_manual`；`tests/ui25_pixel_check.py` 新增
  `--hud`／`--hud-hidden` 4 項（⤡ bbox (1796,114,94,58)±6、底 `#e6e8e7`；還原鈕 bbox (1790,26,100,56)±6、底 `#f3f4f4`）→ 共 54 項。
- 驗證：1920×1040 與 720×900 全 PASS（含像素層 54/54）、console 零錯誤、Electron 歸零；gcl 99/99；lint OK；vite build OK。

## UI 2.5f（2026-12-19 傍晚）：HUD 頂部按鈕與底列對齊（P01／P02）

- **P01（`#hudTopBtns` 兩顆圓鈕）**：直徑 `clamp(42px, 2.6vw, 56px)`（原固定 50px；1920→49.9、1600→42）、
  間距 `clamp(8px, 0.6vw, 14px)`（原 12px；1920→11.5）、位置 `#hudTop` padding 右上 `1.7vw`／`0.4vh`
  （原 20px／16px；照遊戲右上管理膠囊 (1564,0,204,82) 貼頂、右 1.7vw）。圓形 `border-radius: 50%` 不變。
  ≤760px 的既有媒體查詢（42px 鈕）與 clamp 下限重合，不用改。
- **P02（`#hudBottom` 底列）**：已是遊戲值——`--navBarH: clamp(48px, 5.7vh, 62px)`、padding `1.7vw`／`2.2vh`、
  8 顆 `flex:1 1 0` 等分、圖示浮出 4px、白霧條 97% 寬／圓角 10.56px（探針 `ui22-fogbar` 既有斷言）。
  本次只加斷言（`ui25f-hudtop` 的 `barH ≈ 5.7vh`，≤760px 除外），沒有改 CSS。
- **如實記錄**：① 遊戲右上是一條 3 圖示的管理膠囊＋選單格鈕，Player 只有 ⓘ／跳過兩顆圓鈕——只對齊「貼頂、右 1.7vw、
  直徑 42–56、間距 0.6vw」，不搬膠囊；② 0.4vh 貼頂是照膠囊 y=0 的比照，不是量兩顆圓鈕（遊戲沒有這兩顆）。
- **探針**：`ui20_probe_main.js` 新增 `ui25f-hudtop`（直徑 = clamp(42, 2.6vw, 56)±1、間距 = clamp(8, 0.6vw, 14)±0.6、
  右 1.7±0.35%、上 0.4±0.25%、`border-radius: 50%`、底列 `5.7vh`±0.6）。
- 驗證：1920×1040 與 720×900 全 PASS（含像素層 54/54）、console 零錯誤、Electron 歸零；gcl 99/99；lint OK；vite build OK。

## UI 2.5g（2026-12-19 晚）：設定面板＝遊戲「選項」視窗（P05）

- **原型**：遊戲「選項」視窗（S07 006/024/025 實測：外框 1356×705px＝2090×1087 單位、標題帶 `#f0f3f4` 130u、標題 70u、
  黃底線 56u/6.5u、✕ 中心距右 79.4u／距頂 61u、左分頁欄 x 309..575＝410u `#c6e9ff`、分頁高 133u、分隔線 `#b6d5e3`、
  未選字 `#005e86`／選中白底 `#2c4563`（左縮 9u，**遊戲沒有左藍條**——實測選中分頁就是白底，從 x=315 起）、
  內容 #eeeeed 面板（邊 2u `#c2ced9`、內距 14u）內白卡列）。外框換成 `.sp-frame`/`.sp-bg`/`.sp-inner` 骨架，`#settingsPanel` 改成置中彈窗
  （2090×1108u 含陰影 23），遮罩 `#settingsBackdrop` 改 `rgba(0,0,0,.55)`（同其他彈窗）。
- **版面**：grid `448.6u 1fr`（欄 1 含分頁欄左距 38.5u → 分頁欄 410u；gap 27.8u；內容右距 36.4u）；分頁欄 6 顆（Player 自己的分頁名：
  設定／桌布／管理空間／人氣排行／實驗性／關於），高度 133u、字 46u、選中白底；內容 pane 為 `#eeeeed` 捲動面板，
  內 `.set-section` 改成白卡（圓角 6u、邊 `#cdd0d4`、內距 18u/26u），`.set-head` 藍條 6×43u `#5cd3ff`＋字 46u `#4e6a8a`；
  標籤 44u、segs 鈕 38u、輸入／下拉 38u、核選框 60u、inline 15–17px 的說明文字一律 36u（`!important`）。
  **底部「關閉」鈕移除**（`.panel-btns` 留 DOM 但 `display:none`，`#setClose` id 仍在）——改 ✕ 關。
- **i18n／JS**：沒有新增 key；`toggleSettingsPanel`／`switchSettingsTab` 未改（`#setCloseX` 改掛 `.sp-xbtn`，id 不變）。
- **如實記錄**：① 方案原寫「選中白底＋inset 5px 0 0 #6dd0fd」，遊戲截圖實測**沒有**左藍條（白底從 x=315 起、左邊留 6px 分頁欄藍），
  以實測為準；② 開啟動畫用 `spFrameIn .5s`（規格 §3.1 量到彈窗約 0.5s，方案寫 0.25s）、關閉一幀（§3.3）——與其他遊戲式彈窗一致；
  ③ 內容區內部的複雜分頁（管理空間／人氣排行／實驗性／關於）只換外框與字級，內部列樣式沿用原樣；④ 內容 pane 底色是 `#eeeeed`
  ＋白卡（遊戲是白面板內再一層 #eee，省略最外白邊，用 pane 的 `#c2ced9` 邊框代替）。
- **探針**：`ui20_probe_main.js` 新增 `ui25g-settings`（外框 2090×1108、標題 70/63、✕ 79.5/61、分頁欄 410×881 `#c6e9ff`、
  分頁高 133 字 46、選中白底 `rgb(255,255,255)`／字 `rgb(44,69,99)`／未選字 `rgb(0,94,134)`、pane 1577×881 `#eeeeed`、
  底部關閉鈕隱藏、5 分頁）與 `ui25g-settings-tabs`（每顆分頁點下去對應 pane 顯示、文字不裁）；`結構斷言` 的 `settingsHead` 改指 `.sp-title`；
  `tests/ui25_pixel_check.py` 新增 `--settings` 10 項（帶色、分頁欄、選中白底、pane、白卡、標題墨框、黃線、✕、右下裝飾、乾淨區）→ 共 64 項。
  polish 門檻：`setLbl`／`setTab`／`setHead` 改跟單位縮放（desk 22／窄窗 12）。
- 驗證：1920×1040 與 720×900 全 PASS（含像素層 64/64）、console 零錯誤、Electron 歸零；gcl 99/99；lint OK；vite build OK。

## UI 2.5h（2026-12-19 晚）：排行榜＝獨立彈窗（P09）

- **原型**：遊戲「顯示設定」視窗（S02 021 實測：外框 1790×893px＝2760×1377 單位、標題帶 `#f0f3f4` 130u、標題 70u、
  黃底線 190px（`--line-x` 9u）、✕ 中心距右 37.8u／距頂 60.9u——比選項視窗的 ✕ 更靠右）。`#rankPanel` 用同一副
  `.sp-frame`/`.sp-bg`/`.sp-inner` 骨架（2760×1400u 含陰影 23），內容 `#eeeeed` 面板（邊 `#c2ced9`）內放原 `#setTabRank`。
- **做法**：新增 `#rankPanel`（`#rankPanelBody`＋底部單顆「關閉」`.sp-bigbtn cancel`）；JS 在 init 時把原 `#setTabRank` 節點
  **搬進** `#rankPanelBody`（`#setRankSegs`／`#setRankRefresh`／`#setRankSummary`／`#setRankList`／`#setRankJoin` 全不變），
  並移除設定分頁鈕 `#setTabBtnRank`（不再重複）。`#btnCtlRank` 改呼叫 `toggleRankPanel()`（不再開設定）；
  ✕／關閉鈕／點遮罩／Esc 關；「去開啟」= 關排行＋開設定主頁。`switchSettingsTab` 的迴圈仍有 `setTabRank`（節點還在）不會炸。
- **補回的字色**：`#setTabRank` 搬出 `#settingsPanel` 後，原本 scoped 在 `#settingsPanel` 下的 `.spaceName`／`.spaceKey`／`.sg-num`／
  `.rankNo`／`#setRankSummary` 字色字級失效（列名變淡）→ 在 `#rankPanel` 下補回（名字 34u `--u20-ink`、其他 30u `--u20-ink2`）。
- **如實記錄**：① 遊戲顯示設定底部是「取消／確認」雙鈕，排行榜沒有可確認的動作 → 只放一顆置中「關閉」（`.sp-bigbtn cancel`）；
  ② 顯示設定左邊有「篩選／排序」分頁欄與藍色「清單」標頭帶，排行榜沒有分頁 → 不搬分頁欄與標頭帶；
  ③ 排行榜列（`#setRankList`）沿用既有緊湊列樣式，只換外框與字級。
- **探針**：`ui20_probe_main.js` 新增 `ui25h-rank`（外框 2760×1400、標題 人氣排行 70／62、✕ 37.8／61、body 寬 2688、
  `#setTabRank` 在 `#rankPanel` 內且不在 `#settingsPanel`、`#setTabBtnRank` 不存在、segs/list/refresh/close 都在）與
  `ui25h-rank-ix`（✕／Esc／關閉鈕都關、可重開），拍 `03b_rank`；`tests/ui25_pixel_check.py` 新增 `--rank` 5 項 → 共 69 項；
  設定分頁數門檻 `nTabs >= 5` → `>= 4`（拿掉 Rank 分頁）。窄視窗 `--gu: min(0.03406vw, 0.0625vh)`（2760 寬 94%）。
- 驗證：1920×1040 與 720×900 全 PASS（含像素層 69/69）、console 零錯誤、Electron 歸零；gcl 99/99；lint OK；vite build OK。

## UI 2.5i（2026-12-19 晚）：按壓回饋（P14）

- 遊戲按壓期間按鈕本體不變色、不縮、不位移（`GAME_UI_SPEC §11.4`：差異門檻 >20 下 0/4225 像素），放開才生效。
  移除 4 條 `:active` 的視覺變形：`.btn:active{scale(.93)}`、`.ctl-btn:active{scale(.97)}`、`.btnTxt:active{translateY(1px)}`（兩處）
  → 全部改成 `transform: none`（規則保留，日後要加回有單一落點）。hover 與 pointerdown 音效不變（既有探針）。
- **探針**：`ui20_probe_main.js` 新增 `ui25i-press`：掃 `document.styleSheets` 所有 `:active` 規則，`transform` 必須是 `none`（0 條違規）。
- 驗證：1920×1040 PASS、console 零錯誤。

## UI 2.5j（2026-12-19 晚）：旋轉提示＝遊戲「通知」框縮小版（P16）

- 原 `#rotateHint` 是底部深色 17px 條；改成遊戲通知框（S07 032）的縮小版：`.sp-frame` 1066×520u＋陰影 23（＝通知框 1292×1027u
  的 0.82 倍寬）、標題帶 `#f0f3f4` 130u、標題「通知」70u＋黃底線、✕ 距右 24.5+55u、本文置中 50u `#3c4450`、底部**單顆**「確認」
  `.sp-bigbtn ok`（527×160）——遊戲通知框只有一顆確認。`--gu: min(0.088vw, 0.0625vh)`（只在直向窄視窗 ≤640px 出現，取 94% 寬）。
- 行為不變：`syncRotateHint()` 條件（portrait && max-width ≤640 && 未關過）與 `_rotateDismissed` 旗標不動；點確認／✕／遮罩都走
  同一個 handler（容器 click）→ 關掉且當次不再顯示。`rotateX`／`rotateOk` 進 `UI_SFX_BACK_IDS`。
- **如實記錄**：① 方案寫外框 36vw×20vh——20vh 放不下 130u 標題帶＋160u 按鈕，改用 1066×520u（寬度＝36vw@1920 等值 1066u）；
  ② 縮小版不是遊戲量測（遊戲沒有這個視窗），是通知框比例的等比縮放；③ 只在直向窄視窗出現，一般視窗不會看到。
- **探針**：`ui20_probe_main.js` 新增 `ui25j-rotate`（手動加 `.open`：外框 1066×543、置中、標題「通知」、確認鈕、✕、遮罩；
  點確認後關閉）＋拍 `08_rotate`。
- 驗證：1920×1040 PASS、console 零錯誤、Electron 歸零；gcl 99/99；lint OK；vite build OK。

## UI 2.5k（2026-12-19 晚）：提示氣泡與錯誤框（P12）

- **#toast → 遊戲通知氣泡**（`GAME_UI_SPEC §2.3` 通知氣泡 (1691,195,209,60) `#426382` 白字；§2.6 氣泡 t=0..5s 穩定、5.33 起 0.5s 淡出）：
  `position: fixed; top: 18.8vh; right: 1.6vw; min-width: 10.9vw; min-height: 5.8vh`、`#426382` 白字、`::before` 左尖尾（10px 三角、
  同色）、`transition: opacity .5s`；`showToast` 的計時 2800ms → **5000ms**。
- **#err 不再是底部紅卡**：`showErr(msg)` 改開遊戲「通知」框（`showConfirm({ msg, ok: 確認, single: true })`，新增 `single`
  參數＝隱藏取消鈕、`#appConfirmBtns.single`）＋ `console.error`；`hideErr()` 若開著的就是這張錯誤通知框就關掉。
  `errEl` 只當沒有 `#appConfirm` 時的 fallback，樣式也改成同氣泡色（不再是 `#8f2f2f` 紅底）。
- **如實記錄**：① 氣泡是固定 px（17px 字、8×22 padding、9/10px 尖尾），不跟 `--gu` 縮——用 `--gu` 在窄視窗尖尾只剩 2px；
  ② 氣泡沒有「指向事件源的尖尾」座標追蹤（固定右側、尖尾朝左）；遊戲氣泡在 (1691,195) 是右上常駐位置，照該位置放；
  ③ 錯誤改彈窗後，原本會顯示在底部的錯誤列文字改由通知框本文承載（`showConfirm` 的本文 `white-space: pre-line`）。
- **探針**：`ui20_probe_main.js` 新增 `ui25k-p12`（透過 `ba_debug.ui` 觸發：toast 底色 `rgb(66,99,130)`／白字／top 18.8±1／right 1.6±0.5／
  min-height 5.8vh／min-width 10.9vw／尖尾同色且 ≥5px／transition 0.5s；`ui.err` → `#appConfirm.show`、本文＝測試錯誤、
  `#appConfirmNo` 隱藏、確認鈕「確認」、點確認關閉）。`ba_debug.ui = { toast, err }` 是為探針加的 debug 入口。
- 驗證：1920×1040 與 720×900 全 PASS（含像素層 69/69）、console 零錯誤、Electron 歸零；gcl 99/99；lint OK；vite build OK。
  （一次 1920 執行因 Electron GPU 程序異常 `就緒=false` 導致全盤位移，重跑即恢復正常——非程式缺陷。）

## UI 2.5l（2026-12-19 晚）：音樂（音量）彈窗＝遊戲「選項→音量」分頁（P11）

- **原型**：遊戲「選項」視窗的「音量」分頁（S07 025 實測：四條滑桿列 156u、每列左藍條標籤、右端「靜音」方形核選框、
  右下「基本值」鈕 (1333,742,260,78) `#8ce3fd`）；外框沿用選項視窗 2090×1088u（標題「音訊」、✕ 79.5／61），
  **無底部鈕**（遊戲選項視窗靠 ✕ 關）。
- **版面**：4 張白卡（主音量／BGM／音效／語音）＋`.exp-slider` 滑桿（軌 12u `#ccd3d6`＋兩端圓 49u＋藍拇指 40u，沿用 2.5c 樣式，
  選擇器已加 `#volPanel`）＋數值 44u；BGM 列多一顆「靜音」方形核選框（100u、`icon_check`）；基本值鈕 400×120u `#8ce3fd`。
- **接線**：`AUDIO_VOL = {master,bgm,sfx,voice}`（0..1，`localStorage ba_vol`）；`volGain(kind)=master×kind` 乘進：
  BGM（`bgmActiveGain()` 的 snapshot 增益後）、SFX（`playSfxClip` 的 vol、`playUiSfx` 的 UI_SFX_GAIN）、語音（新增共用
  `_voiceGainNode` → `lipAnalyser`）；滑桿 input 即時套用＋持久化；**靜音核選 ↔ `bgmOn`**（`toggleBgm` 不變）；
  「基本值」還原 `{1,1,1,1}` 並取消靜音。`#btnCtlBgm` 改開彈窗（不再直接靜音）；`.on/.off` 仍由 `syncVolUI()` 反映 `bgmOn`。
- **如實記錄**：① 遊戲四條滑桿各自有獨立的「靜音」框（4 顆），Player 只有一個 `bgmOn` 開關 → 只在 BGM 列放一顆靜音框
  （其他三列沒有獨立靜音）；② 遊戲滑桿兩端有喇叭圖示，Player 沒有（沿用匯出面板的端圓＋拇指）；③ 基本值預設值＝1.0（無遊戲資料，非量測）。
- **探針**：`ui20_probe_main.js` 新增 `ui25l-vol`（點 `btnCtlBgm` 開窗且不切 `off`；外框 2090×1088、標題「音訊」70／130、
  ✕ 79.5／61；4 滑桿 100；拉 BGM→40 → 標籤 40＋`ba_vol.bgm=0.4`；靜音核選↔`btnCtlBgm.off`；基本值還原 100 與 `ba_vol.bgm=1`；
  ✕／Esc 關）＋拍 `09_vol`。
- 驗證：1920×1040 與 720×900 全 PASS（含像素層 69/69）、console 零錯誤、Electron 歸零；gcl 99/99（重錨後）；lint OK；vite build OK。

## UI 2.5m（2026-12-19 晚）：濾鏡彈窗（P10）

- **原型**：遊戲沒有濾鏡設定視窗 → 借用「選項」視窗文法（卡片列 156u＋滑桿沿用 2.5c 的 `.exp-*` 樣式、選擇器已加 `#postPanel`）；
  ON/OFF 開關照遊戲「全部隨機」開關（S01 017 實測 72×36px＝111×55u，ON `#0780fd`／OFF `#f3f4f4`，白色圓滑塊）。
  外框 2090×1289u（標題「濾鏡效果」、✕ 79.5／61）、5 張白卡（啟用濾鏡＋強度／色散／LGG／Panini）、底部「取消／套用」527×160。
- **行為**：`#btnCtlPost` 改開彈窗（不再直接切換）；彈窗內滑桿 0–200%（100%＝遊戲原值）、開關＝`baPostOn`。
  滑桿只改 **draft**，按「套用」才寫 `localStorage ba_post_user`（4 個倍率）＋`ba_post`（'1'/'0'）並 `applyPostGrade`／`syncFlashFilters`；
  「取消」／✕／Esc／遮罩丟棄 draft（值不變）。倍率在 `effectivePostCfg()` 最後乘上：強度→`e/c/s/cf/hue`、LGG→`g/gm/l`、色散→`ch`、Panini→`p[0]`。
- **如實記錄**：① 方案寫「左分頁 強度/色散/LGG/Panini＋右側 4 格預覽」，改採單欄 4 卡＋開關（與 P11 音量彈窗同一套選項視窗文法，沒有預覽格——
  預覽格要另開 4 個小 renderer，成本與風險高）；② 倍率是乘在遊戲原值上（100% 還原），不是遊戲資料欄位；③ 開啟時只影響 `baPostOn` 為 true 的後製路徑。
- **探針**：`ui20_probe_main.js` 新增 `ui25m-post`（點 `btnCtlPost` 開窗不切換；外框 2090×1289、標題「濾鏡效果」70／130、✕ 79.5／61；
  開關 ON `rgb(7,128,253)`／OFF `rgb(243,244,244)`；4 滑桿 100；強度→50 套用 → `ba_post_user.strength=0.5`、`ba_post='1'`；
  重開顯示 50、改 80 取消 → 仍 0.5；關開關套用 → `ba_post='0'`、底列鈕 off；還原 100/ON）＋拍 `10_post`。
- 驗證：1920×1040 與 720×900 全 PASS（含像素層 69/69）、console 零錯誤、Electron 歸零；gcl 99/99（重錨後）；lint OK；vite build OK。

## UI 2.5n（2026-12-19 深夜）：換頁黑場＝遊戲 Now Loading（P13）

- **原型**：遊戲進出頁面的 Now Loading（`GAME_UI_SPEC.md` §7.3；S06 `011_013_back_to_lobby.png`，1920×1040 像素重測）。
  全黑 `#000000`、中上方淺藍 Tip 卡＋左上「Tip!」字樣、右下「Now Loading...」白字藍描邊＋圖示。
- **版面（實測）**：Tip 卡**亮框外緣** (374,219)-(1545,814)＝1172×596 ⇒ `left 19.48vw／top 21.06vh／61.04vw×57.31vh`；
  框 3px `#b2ddec`、框內 2px `#a7bbca` 深帶（inset shadow）、框外深藍柔光、圓角 12px；
  卡底漸層 `#bfe5f4 → #c9e5f8(20%) → #d0e7f4(33%) → #d9e6f1(50%) → #dfe8f3(65%) → #e4e8f1(80%) → #eceaef(93%) → #eae7ed`（不是純白）。
  「Tip!」在卡上緣**上方**（非黑墨框 (341,165)-(497,212) 157×47；相對卡框 dx −33／dy −54；`p` 尾垂進卡內）：奶白 `#fbfced` 填色＋天藍 `#3ca9f6` 描邊（`-webkit-text-stroke`＋`paint-order: stroke fill`）＋深藏青 `#0b2a40` 陰影。
  「Now Loading...」：白 `#fcfcfb` 填色＋3px `#06539b` 描邊、粗斜體（白框 (1390,936)-(1741,979)＝352×44、N 字高 34）；右側圖示（遊戲白兔 66×89，Player 用 `spinner.png`）。
  時序：淡出 0.05s／淡入 0.4s（§9 學生頁⇄大廳黑場）；內容延遲 0.15s 淡入。
- **接線**：`fadeIn()` → `showNowLoading()`（輪替 `about.h1/h2/h3` Tip 文字、加 `#fade.on` 與 `body.fade-on`）＋ 70ms 後 resolve；
  `loadLobby()` 入口若尚未黑場（開機首載／桌布重試／webglcontext 重載）也呼叫 `showNowLoading()`；
  `body.fade-on` 期間 CSS 隱藏舊 `#loading` 半透明層（否則會疊在 Tip 卡上）；`loadLobby` catch 分支補 `fadeOut()`
  （修舊 bug：載入失敗時黑場永遠留在畫面上；`#err` z-index 50 > `#fade` 30，錯誤列仍看得到）。`ba_debug.ui` 加 `fadeOut`。
  `#whiteflash` 不動——那是 intro 動畫本身的資料驅動白閃，不是換頁轉場。
- **如實記錄**：① `GAME_UI_SPEC §7.3` 寫 Tip 卡 `(380,224,1160,476)`——像素重測發現**高度錯了 122px**（規格只量到卡的藍色上半；真正亮框到 y=814）；
  先前探針「PASS」只是對上了錯的期望值，本輪以重測值更正（DOM 探針改視口比例、像素探針新增 `--nl` 11 項）。
  ② 遊戲 Tip 卡內還有插圖＋白色標題條＋藍字黃強調的說明行；Player 只放置中的藍字 Tip（`#1b5eae`＋白描邊），沒有插圖與關鍵字標記。
  ③ 白兔 sprite 不在已出貨的 `manual/ui`（core pack）裡 → 沿用既有 `spinner.png` 轉圈（規格也允許用 `#loadingSpinner`）。
  ④ 遊戲「Tip!」是 logo 字（p 尾拖到基準線下）；Player 用 `--uiFont` 900 斜體＋描邊近似（Noto Sans KR 無斜體，瀏覽器合成 oblique）。
  ⑤ 「Now Loading...」用同字體近似，白填色量到 355×53（遊戲 352×44，高 +9 來自字體 descender）。
  ⑥ 咖啡廳的中央 Q 版角色載入畫面與白字變體不做（無對應素材）；Player 全部用回大廳的藍字版。
  ⑦ 開機首載的 `#loadingScreen`（z 200 標題畫面）淡出 0.8s 期間 `loadLobby` 已在後面掛好 Now Loading。
- **探針**：`ui20_probe_main.js` 新增 `ui25n-nowloading`（卡幾何＝視口比例 19.48vw/21.06vh/61.04vw×57.31vh（1920×1040 與 720×900 皆驗）、
  border 3px `rgb(178,221,236)`、radius 12px、漸層端點、Tip!/Now Loading 的色／描邊／斜體、`fade-on` 時 `#loading` 隱藏、`fadeOut` 後 `fade-on` 移除、transition 0.05s/0.4s）＋拍 `11_nowloading`；
  `tests/ui25_pixel_check.py` 新增 `--nl` 11 項（card_edges／card_border／card_top/mid/bot_rgb／tip_label／tip_fill／tip_stroke／now_white／now_stroke／icon_ink）。
- 驗證：1920×1040 exit=0（105 條 PASS、0 FAIL；像素層 80/80＝69＋11）、720×900 exit=0（24 條 PASS、0 FAIL；像素 SKIP）、
  console 零錯誤、Electron 歸零；gcl 99/99（重錨後 ±3 直接命中）；i18n／parity／lint／vite build OK；已親眼看 1920 與 720 的 `11_nowloading` 截圖。

## UI 2.5o（2026-12-20）：滑桿藍點置中與尺寸修正（`.exp-slider` 共用：匯出幀率／音量／濾鏡）

- **使用者回報**：「FPS 的藍點怪怪的，偏上面。遊戲真的這樣設計嗎？」→ 否。對遊戲音量分頁 `025_017_tab_volume_png.png` 像素重測：
  thumb 藍點直徑 26px＝40u、**中心與軌道中心一致**（BGM 列 y 454.5 vs 454.5）、100% 時藍點中心對齊右端蓋中心（x 1254.5 vs 1253）；
  端蓋直徑 35px＝54u。Player 舊版（1920×1040 實測）：thumb 中心 y 539.5 vs 軌道 544 → **高 4.5px＝7u**；藍點只有 18px；端蓋 31px（49u）。
- **根因**：① Blink 把 `-webkit-slider-thumb` 貼齊 runnable-track 頂端（track 54u、thumb 40u → 高 (54−40)/2＝7u）；
  ② thumb 盒誤設 40u（`radio_on.png` 的藍圓只佔 sprite 41/60 → 藍點 27u＝18px；遊戲是整個 60u sprite → 藍點 41u＝26px）；
  ③ 端蓋半徑 24.5u（49u）比遊戲小 5u。
- **修**：`::-webkit-slider-thumb` 改 60u＋`margin-top: calc(-3 * var(--gu))`（(54−60)/2 置中）；`::after` 兩端圓半徑 24.5u→27u。
  三處彈窗（`#exportPanel`／`#volPanel`／`#postPanel`）共用同一組 `:is(...)` 選擇器，一次修全套。
- **探針**：`tests/ui25_pixel_check.py` 的 `EXPORT` 新增 3 項（`fps_thumb_dy` 期望 0±1.5、`fps_thumb_wh` (26,26)±4、`fps_cap_h` 35±3；新增 kind `slider_dy`／`blue_wh`／`cap_h`），像素層 80→83 項。
  修正前實測值：dy −4.5、wh 18×18、cap 31 → 三項皆會 FAIL。
- 驗證：1920×1040 exit=0（108 條 PASS、0 FAIL；像素層 83/83）、720×900 exit=0（24 條 PASS、0 FAIL；像素 SKIP）、console 零錯誤、Electron 歸零；
  gcl 99/99 ±3；lint／vite build OK；已親眼看 `04_export` 的 FPS 列與 `09_vol` 的滑桿（藍點置中、100% 時疊在右端蓋上）。

## UI 2.5p（2026-12-20）：Now Loading 動畫＝遊戲 `UIAni_Repeat 1`（資料抽取）

- **資料出處**（`~/BA-Agent-Archive/BA-Agent-Output39/data/prep/ui26/`：`loading_text_tree.txt`、`clip_UIAni_Repeat_1.json`、`NOWLOADING_ANIM.md`）：
  1. prefab：`ui-_mxload-prefabs-2025-07-02_assets_all_3948419356.bundle`（內層名 `…_assets_ui/uirepeater.bundle`）＝根 `UIRepeater`
     （`UIPanel`＋`UIAudioPlay`＋`UIRepeater` script）→ `Widget`（legacy `Animation` 元件、autoplay）→
     `Loading`（10 個字母 sprite：`Loading_n1/o/w/l/o/a/d/i/n/g`）、`dot`/`dot (1)`/`dot (2)`（`Loading_dot`）、
     `Arona`（`Loading_Halo`、`Loading_Halo_2`、`Loading_Arona`）；sprite 在 `prologdepengroup-assets-_mx-uis-atlas-_mxprolog-2025-07-02_assets_all_3367660361.bundle` 的 Common atlas。
  2. clip：`UIAni_Repeat 1`（`assets-_mx-uis-_mxcommon-_mxdependency-animationclips-2025-07-02_assets_all_687535533.bundle`，path id −7277044100640128338）：
     legacy、`m_SampleRate` 60、`m_WrapMode` 2（Loop）、最長 key 2.416667s（145 幀）；所有 keyframe 切線 0、權重 1/3（＝smoothstep，CSS 對應 `cubic-bezier(.33,0,.67,1)`）。
- **曲線（原值）**：
  - `Loading` `mColor.a`：1.0 @0 → 0.8 @0.4167 → 1.0 @0.8333 → 0.8 @1.25 → 1.0 @1.6667 → 0.8 @2.0 → 1.0 @2.4167（字串 alpha 1↔0.8 脈動、週期 0.8333s）。
  - `dot` / `dot (1)` / `dot (2)` Position y：84→104→84（+20u＝`calc(20 * var(--gu))`）；兩波：0.0833–0.3667 / 1.25–1.5333（dot）、0.0833–0.4833 / 1.25–1.65（dot (1)）、0.0833–0.65 / 1.25–1.8167（dot (2)）；
    峰時 0.2167 / 0.3667 / 0.4833 與 1.3833 / 1.5333 / 1.65（三點依序彈起）。
  - `Arona/Arona`、`Arona/Halo`、`Arona/Halo_2` Scale x：1→0→1 兩次（0.4667→0.65→0.8333、1.6333→1.8167→2.0）；
    同時 `Arona/Halo` alpha 1→0.01961 @0.6167–0.65、`Arona/Halo_2` alpha 0.01961→1 @0.6167–0.65（1.7833–1.8167 換回）＝Arona 翻面時換光環。
- **Player 實作**（`index.html` `#nlNow` 拆成 `#nlWord`＋`#nlDots`（3 個 `.nl-dot`）＋`#nlIcon`；`#nlNow` textContent 仍為 `Now Loading...`）：
  `@keyframes nlWordPulse / nlDot1 / nlDot2 / nlDot3 / nlIconFlip`，百分比＝clip 時間 / 2.4167s；只在 `#fade.on` 時啟動（每次換頁從 t=0 起播）；
  圖示（`spinner.png`）保留原本 3s 旋轉，另加 scaleX 翻轉。
- **如實記錄**：① Player 沒有 Arona／Halo sprite（在遊戲 atlas，未進 core pack）→ 用現有 spinner 代替，只重現翻面（scaleX 0）與字串／點的動畫；
  ② 字串用字型排版（非遊戲 10 個字母 sprite），點的間距隨字型而非 prefab 的座標；
  ③ Tip 卡（`#nlCard`）本身在錄影 `001_004_f1_cafe_rec.mp4` 是 1 幀內瞬間出現（t=4.17 前後 mean 0→210）、之後靜止（卡片區域差分僅壓縮雜訊）；
  本地 bundle 集找不到 Tip 卡 prefab（掃過 662+ 個 ui prefab 的內層名／GO 名／LocalizeKey／mText／欄位名，只有 `uirepeater` 這個 Now Loading widget）→ Tip 卡動畫 UNRESOLVED，待新資料。
  ④ `UIRepeater` 元件本身無序列化欄位（dump：只有 `ClearAddressables()`）；clip 自帶 Loop。
- **探針**：`ui20_probe_main.js` 新增 `ui25p-nlanim`（`#nlWord`／`.nl-dot:nth-child(1..3)`／`#nlIcon` 的 animationName、duration 2.4167s、timing cubic-bezier(0.33,0,0.67,1)、iteration infinite、`#nlSpin` 仍為 spin、`document.getAnimations()` 中 nl* 共 5 個）；
  截圖前把 nl* 動畫凍結在 currentTime=0（讓 `11_nowloading` 與像素層 83 項常數一致）。另以 scratch `nl_anim_shots.js` 在 8 個相位截圖目視（`ui26/nl_anim_sheet.png`）。
- 驗證：1920×1040 exit=0（109 條 PASS、0 FAIL；像素層 83/83）、720×900 exit=0（25 條 PASS、0 FAIL）、console 零錯誤、Electron 歸零；gcl 99/99 ±3；lint／vite build OK。

## UI 2.5q（2026-12-20）：Now Loading 改遊戲真 sprite＋prefab 座標（資料層完成）

- **資料**（`ui26/`）：`ui-_mxload-prefabs-2025-07-02_…_3948419356.bundle` 的 `Widget`（2960×1440、pivot BottomRight、原點＝畫面右下角）下：
  字母 `N/o/w/L/o/a/d/i/n/g`（sprite `Loading_n1/o/w/l/a/d/i/n/g`，`mPivot=7`＝**Bottom**：x 置中、底對齊）、`dot`×3（`Loading_dot`）、
  `Arona`（`Loading_Arona` 116×136、`Loading_Halo` 48×26、`Loading_Halo_2` 44×42，pivot Center）；sprite 抽自 Common atlas（`extract_ui_sprites.py`）。
  座標全部照 prefab：`left = 中心x − w/2`、`bottom = y`（widget 座標）；Arona 群組 `left = cx − w/2、bottom = cy − h/2`。
  `UISprite.inclineAngle=10`（字母＋dot）→ NGUI 以 pivot（底）為原點斜切、頂端右移 → CSS `transform-origin: 50% 100%; transform: skewX(-10deg)`（遊戲截圖 L 直幹 33px 斜 6px＝10.3°）。
  錨點：`#nlNow { right: calc(3 * var(--gu)); bottom: 0; }`（widget 原點；白框量測 1393,935,351,45 vs 遊戲 1390,936,352,44）。
- **出貨**：13 張 `loading_*.png` → Assets repo `manual/ui/`（＋`ui_sprites_meta.json` 13 筆）→ core pack `assets/ui/`；Player `assets/ui/` gitignored（本機 dev 同步放置），Player 端 `assets/ui/ui_sprites_meta.json`（tracked，文件用）同步補 13 筆。
  舊 core pack 沒有這些檔時：`app.js` 以 `new Image()` 探測 `assets/ui/loading_arona.png` 失敗 → `#nlNow.nl-fallback` 顯示文字版（`#nlText`），避免線上在 core pack 更新前破圖。
- **DOM**：`#nlNow`（0×0、role=img aria-label="Now Loading..."）→ `#nlWord`（10 張字母 img）＋`#nlDot1..3`＋`#nlHalo/#nlHalo2/#nlAronaImg`；`#nlText` 為後備文字。
- **動畫**（同 2.5p 的 `UIAni_Repeat 1`）：`#nlWord` alpha 脈動；三 dot 彈跳（keyframes 內含 `skewX(-10deg)`）；`#nlAronaImg/#nlHalo/#nlHalo2` 的 `nlIconFlip`（scaleX 1→0→1）；新增 `nlHaloA`／`nlHalo2A`（Halo alpha 1→0.0196、Halo_2 0.0196→1 於 0.6167–0.65，1.7833–1.8167 換回）；全部只在 `#fade.on` 啟動。
- **探針**：`ui25n-nowloading` 改驗 `#nlNow img`＝16、aria-label、`fallback=false`；`ui25p-nlanim` 改驗 9 個 nl* 動畫（`nlWordPulse`、`nlDot1..3`、`nlIconFlip`×3 元素、`nlHaloA`、`nlHalo2A`）、`2.4167s`、`cubic-bezier(0.33,0,0.67,1)`、infinite、sprites=16；像素層 83/83 不變（`now_white` 1393,935,351,45）。
- **如實記錄**：① 遊戲的 `inclineAngle` 初版誤判為「無效果」（只看白 run 寬度），目視對照後量 L 直幹斜率才確認是 10° skew 並修正；
  ② 本次只改 Now Loading；Tip 卡內容（插圖／標題條／說明行／文案）與 Tip 卡動畫仍 UNRESOLVED（本地資料沒有 Tip 卡 prefab）；
  ③ core pack 需跑 Assets repo 的 Build & Release workflow（`manual/ui` 已提交）才會進線上／安裝版；在那之前 Player 走文字後備。
- 驗證：1920×1040 exit=0（109 PASS、0 FAIL；像素層 83/83）、720×900 exit=0（25 PASS、0 FAIL）、console 零錯誤、Electron 歸零；gcl 99/99 ±3；lint／vite build OK。

## UI 2.5r（2026-12-20）：Now Loading Tip 卡＝遊戲真圖（LoadingImage）＋Now Loading 事件音（UIAudioPlay）

- **資料（Tip 卡）**：遊戲的 Tip 卡其實是**一張完整貼圖**（`LoadingImage_XX_<lang>`）：`Tip!` logo＋卡框＋白色標題條＋插圖＋底部說明行（含黃底關鍵字）全部烘在圖裡。先前 Player 只畫 CSS 卡框＋一句 `about.h1` 文字，卡內全空。
  - 來源：JP bundle `prologgroup-assets-_mx-addressableasset-uis-01_common-12_loading-_mxprolog-2025-07-02_…_493531236.bundle`（jp 57 張、kr 57 張）＋ Global bundle（baad 下載 `…2024-11-18…`：tw/en/th/kr 各 57 張）。
  - 只收「Tip 卡型」：alpha>16 bbox x0<40、y0<40、寬>900 ⇒ **51 張**（tw 13／en 14／jp 12／kr 12；ID 11..21＋57，tw 另 48、en 另 26/48）。腳本 `Assets/scripts/extract_loading_tips.py` → `manual/ui/loading_tip_<lang>_<id>.webp`＋`data/loading_tips_manifest.json`。
  - **無損 WebP**：lossy q90 的 4:2:0 色度抽樣會把 `Tip!` 的細藍描邊糊成灰藍（同一個色 histogram 偵測：遊戲描邊 (60,169,246)、無損 (54,156,227)、lossy (82,147,191)）→ 51 張共 12 MB。
- **幾何**：貼圖固定畫在置中的 5:3 矩形；1920×1040 的 (311,130)-(1608,910) ⇒ `left 16.198vw／top 12.5vh／67.552vw×75.0vh`（`object-fit: fill`）。
  1024×512 的貼圖在遊戲裡也被縱向拉伸 1.2× 填滿（1024×614 的原生即 5:3；兩者 alpha bbox 同為 22..997 × 13..465）。同一套 `card_edges` 偵測器對遊戲截圖與 Player 渲染都量到 (374,219,1172,596)。
  `image-rendering: pixelated`（nearest）：遊戲這張 UITexture 是點取樣（同偵測器：遊戲描邊 (60,169,246) ＝ nearest 模擬 (60,170,247)，bilinear 會糊成 (132,201,244)）。
- **Player**：`#nlCard` 內新增 `#nlTipImg`；圖片載入成功才加 `.nl-tipimg`（卡片框／Tip! 文字／說明行隱藏、卡框改為貼圖矩形）；失敗或舊 core pack 缺檔 → 沿用 2.5n 的 CSS 卡框＋`#nlTipLabel`＋`#nlTipText`（幾何 19.48vw／21.06vh／61.04vw×57.31vh 不變）。`NL_TIP_IMGS` 按 `uiLang` 抽圖（避免連兩次同張）；`applyDocLang()` 預載目前語言整組；`ba_debug.ui.nlTipFixed(id)`／`nlTipInfo()` 供探針固定 #12（＝遊戲截圖 011_013_back_to_lobby 的 LoadingImage_12_tw）。
- **打包版資產路徑修正**：`<img src="assets/ui/…">` 相對路徑在 file:// 打包版指到 asar；`#nlNow img`、`#nlTipImg` 與 `loading_arona` 探測改走 `assetUrl()`（prod＝`app://`，dev 不變）。
- **事件音（UIAudioPlay）**：prefab `UIRepeater` 根掛 `UIAudioPlay`：GUID `6ad35e83…` → Addressables catalog（global `catalog_Android.bytes`）→ address `audio/sfx_ui/ui_loading` → AudioClip **`UI_Loading`**（0.2029s；JP `prologgroup-…-audio-sfx_ui-…-2025-07-02_…_111225486.bundle`）。原值 volume 0.3、pitch 0.7、mixer Fx UI、delay 0、randomPitch 0。`extract_ui_sfx.py` 增抽 `manual/ui/ui_loading.ogg`（manifest 附 `uiaudioplay` 原值）。Player：`showNowLoading()` 在黑場由關→開時 `playUiSfx('loading', { vol: 0.3, rate: 0.7 })`（gain＝0.3×0.794×音效滑桿、playbackRate 0.7）。
- **探針**：`ui25n-nowloading` 改驗 `.nl-tipimg` 幾何（311,130,1297×780）／`#nlTipImg` naturalWidth 1024×512＋src `loading_tip_tw_12.webp`／無 CSS 框／fallback 卡框仍在；新增 `ui25r-nlsfx`（rec dur≈0.2029、rate 0.7、gain 0.2382）；`ui25-pixel`：`card_border` 期望值重測更正為 (180,234,250)（舊 (175,215,231) 對同一張 S06 截圖本身差 19，連遊戲原圖都會 FAIL；已用 `--nl 遊戲截圖` 驗證 11/11），其餘 NL 11 項全過。
- **如實記錄**：① `LoadingImageExcel`（每張圖的 DisplayWeight）在加密的 `Excel.zip`（global `Preload/TableBundles/Excel.zip`，需要密碼）→ 抽不到權重；Player 對 51 張等機率抽（權重 UNRESOLVED）。
  ② 非 Tip 卡型的漫畫式 LoadingImage（35/語言）不出貨：它們沒有卡框、透明背景，遊戲內顯示框／是否納入輪替沒有 prefab/表可證（只出貨有截圖證據的 Tip 卡型）。
  ③ zh-CN 沒有對應貼圖（國服另包）→ 保持 CSS 文字卡 fallback。④ 探針 1920 一次出現 `hud hide_btn` 高度 70（tol 6）的偶發失敗，重跑 61、58 皆 PASS（與本輪改動無關，未修）。
- 驗證：1920×1040 exit=0（111 條 PASS、0 FAIL；像素層 83/83）、720×900 exit=0（27 條 PASS、0 FAIL）、console 零錯誤、Electron 歸零；已親眼看 `11_nowloading`（遊戲 tip 卡＋Tip! logo＋Now Loading 完整）；gcl 99/99；lint／vite build OK。

## UI 2.5s（2026-12-20）：彈窗開啟動畫＝遊戲 UIAni_Popup_System＋彈窗控件按壓縮放＝UIAni_Button_Scale

- **普查**：掃 1,050 個 2025-07-02 `ui-*` prefab bundle（＋ 2025-11-28 的 `UICharacterSelectPopup`）的 legacy `Animation` 元件 →
  外部 clip 來自兩個 bundle：`assets-_mx-uis-_mxcommon-_mxdependency-animationclips-2025-07-02_…_687535533`（756 clips）與
  `prologdepengroup-assets-_mx-uis-_mxcommon-_mxprolog-2025-07-02_…_4051877747`（102 clips）；共 704 個 clip 被參照。產物 `ui26/ui_anim_all_named.json`。
- **UIAni_Popup_System**（`prolog…4051877747`，legacy 60fps、Once、0.3333s；所有 key 切線 0／權重 1/3 ⇒ `cubic-bezier(.33,0,.67,1)`）：
  - 路徑 `Center/Popup` 位置 y：−1552u @0 → −13.706u @0.1833 → 0 @0.3333；scale：(1, .5, 1) @0 → (1, 1, 1) @0.1833；mColor.a：.02 @0 → 1 @0.2167。
  - 路徑 `Center/BlackBg/BlackBgClickArea` mColor.a：.03 @0 → .9176 @0.1333。
  - 掛在 **219 個** `UIPopup_*` 根上（含 Player 對應的：值日生彈窗 `UICharacterSelectPopup`（2025-11-28 bundle，Animation autoplay=True）、`uipopup_option`、`uipopup_filtersort`／`uipopup_sort`、`uiinformationpopup`、`uipopup_*` 通知／下載／版本／封鎖／選單…）。
  - 影片佐證：對 `001_open_popup.mp4`（TW 2026-12，1920×1040）逐幀看 t≈1.45–1.55s：彈窗**由下方滑上來＋淡入＋縱向展開**（水平寬度不變），與 clip 一致；2.5b 由影片粗量的 `spFrameIn`（scale .947→1、0.5s）是誤讀，本輪以資料為準取代。
- **Player**：`@keyframes baPopupMove`／`baPopupAlpha`／`baPopupBg`（遮罩 ::before opacity .033→1＠40%）／`baPopupBgDim`（容器背景 rgba .018→.55＠40%）；
  套在 `#sidePanel/#spHelpPop/#spFilterPop .sp-frame`、`#skipConfirmBox/#appConfirmBox`、`#exportPanel/#infoPanel/#settingsPanel/#rankPanel/#rotateHint/#volPanel/#postPanel .sp-frame` 與其遮罩（0.3333s、每段 smoothstep、`transform-origin: 50% 50%`）。`prefers-reduced-motion` 停用。
- **UIAni_Button_Scale**：legacy 60fps、Once、0.1667s；Scale 1 → .955 @0.0833 → .95 @0.1667（同為 smoothstep）。il2cpp 反彙編（`MXButton.PlayDownAnimation` 0x4577E9C：`Utility.Play(anim, clip.name, false, onComplete)`；`PlayUpAnimation` 0x4577FE4：`Utility.ReverseNonTimeScale(anim, clip, onComplete)`）＝按下正向縮到 .95、放開反向回 1。
  參照它的控件（prefab 掃描）：選項視窗分頁／選項鈕（`Game/Graphic/Sound/Notice/Title`、`Default/Short/Long/Instant/Fast/Slow/VeryShort`、`AutoOn/AutoOff`…）、篩選排序（`Filter/Sort/Icon_*/SwitchObject_Columns_*`）、值日生彈窗 `SearchBtn`、欄位背包按鈕；**大型取消／確認鈕與 ✕ 沒有**（底列／頂部鈕也沒有——P14）。Player 以 Web Animations API（不寫 CSS `:active` transform，避免破壞 P14 探針）套在對應控件：`#settingsPanel .set-tabs button`／`.segs button`、`#exportPanel .exp-opts button`、`#sidePanel #spSearchBtn`、`#spFilterPop .sp-ftab`（166.7ms、easing、fill forwards；放開反向並在結束 cancel）。
- **查過但不搬（資料說不該搬）**：`UIAni_Memorrylobby`（只動 `GrowthLabel/BG` 滑入 0.1667s，不是 HUD 進場）；`UIAni_Char_Detail`（背包角色詳細面板的欄位滑動，不是 Player 的資訊面板）；`UIAni_Button_Scale_Half/Out`（任務列表按鈕／`uinotice` 分頁）；`UIAni_Trans_LobbyBottom_Open/Close`（主大廳底列收合；P15 紀念大廳 HUD 是淡出，實測不同）；`UIAni_CharacterCardTween`（卡片翻面，Player 無對應動畫）。
- **探針**：`ui20_probe_main.js` 新增 `ui25s-popupanim`（.sp-frame／通知框／遮罩 ::before／overlay 的 animationName＋0.3333s＋cubic-bezier(.33,0,.67,1)；`#setTabBtnMain` pointerdown→WAAPI 1→.955→.95 @166.7ms、pointerup→反向）。另以 scratch `ui26/popup_anim_shots.js` 擷 6 相位（t=17/60/120/180/250/333ms）目視：由下浮上來、淡入、就位。
- **如實記錄**：① `UICharacterSelectPopup` 本地最新只到 2025-11-28（2026 的 ui prefab 集沒有更新版）；2026 的 `mxprolog` clip bundle 沒有 `UIAni_Popup_System`（未變動）。② 按壓縮放是「控件類型對應」不是逐 prefab 對等：Player 的分頁／選項鈕／搜尋鈕／篩選分頁對到遊戲有接 clip 的控件型，未逐顆驗證。
- 驗證：1920×1040 exit=0（111 條 PASS、0 FAIL；像素層 83/83）、720×900 exit=0（27 條 PASS、0 FAIL）、console 零錯誤、Electron 歸零；gcl 99/99；lint／vite build OK。

## UI 2.5t（2026-12-20）：學生介紹「基本情報」長值換行壓列修正

- **使用者回報**：「旁邊的字換行排版炸掉了」（截圖：阿慈谷日步美（泳裝）的「興趣：收集佩洛洛商品、購物、與人談心」換成兩行 → 「人談心」壓在 CV 列上）。
- **根因**：`#infoPanel .info-meta .row` 寫死 `height: calc(91 * var(--gu))`；值太長換行時文字垂直置中溢出列高、壓到下一列。
- **修**：改 `min-height: calc(91 * var(--gu)); height: auto; padding: calc(10 * var(--gu)) 0; line-height: 1.45; overflow-wrap: anywhere`——單行列仍 91u（44u×1.45＋20u ≤ 91），長值列自動長高、不重疊；右側卡隨內容變高，`#infoBody` 可捲動。
- **探針**：`ui20_probe_main.js` 新增 `ui25d-info-wrap`（把第 2 列文字暫時換成長字串：列高 59.0→138.1px、與下一列 gap=0、還原後回到 59.0px）。1920×1040：112 PASS、0 FAIL、像素層 83/83。已親眼看 `ui26/info_wrap_shot.png`（興趣兩行、CV 正常在下一列）。

## UI 2.6（2026-12-20）：實玩抓蟲班 33 條修正＋語音試播舞台（peek mode）

- **來源**：8 班 dynamic workflow 實玩（產物 `~/BA-Agent-Archive/BA-Agent-Output39/data/prep/wf_play_20261220/`：417 張截圖、35 findings，獨立複核 33 reproduced／2 overturned）→ 本輪依報告修 bug 與 UX。
- **語音試播舞台（使用者：「面板會擋住角色，怎麼解？」→ 採「按播放收起面板、只留輕量播放條」）**：
  - 目的：紀念大廳台詞列按 ▶ → 一發入魂看到該組 Talk clip＋語音＋字幕氣泡，不被「學生介紹」彈窗（2078×1450u 置中＋黑遮罩）遮住。
  - 做法：`playPreviewLine()` 建立 `preview` 後 `enterPreviewStage()`（`body.preview-stage`）：`#infoPanel` 與黑遮罩淡出（opacity 0、`inert`）、`#hud` 隱形＋`inert`；底部 `#previewBar`（「試播中」＋句號 `01 / 02`＋台詞＋進度條＋「重播這組」＋「回台詞清單」）。
  - 多句組照 `scheduleGroupVoices()` 事件時間逐句出聲；`markPreviewLineEl()` 同步清單列與播放條（`#pbIdx`／`#pbText`／`#pbProgI`）；`previewFireLine()` 的 `timeupdate` 同步兩邊進度。
  - 播完／「回台詞清單」／Esc → `stopPreview()` → `exitPreviewStage()`：移除 stage、清單 `scrollIntoView` 回剛播那組、焦點回播放鈕、`aria-hidden=false`；**Esc 分層**：試播中先停試播回清單，再按一次才關面板。
  - `toggleInfoPanel(false)` 一定先 `stopPreview()`（修 **S04-F3**：原關面板後語音／氣泡／`busy='preview'`／`blockList` 變孤兒、重開接播下一句）；`refreshPreviewButtons()` 依 `state.introBlock || exporting` 禁用播放鈕＋title `info.playWait`（**S04-F5**），intro 結束的 3 處 `state.introBlock=false` 後刷新。
  - i18n 新 keys：`info.previewBar/previewLine/replayLine/backToList/playWait`。
  - 探針：`tests/ui26_probe_main.js` `ui26-info-voice-preview`（aria／焦點／播放條／回清單／焦點歸還／Esc 分層／✕ 關必停）；另 `squads/S26test/preview_full.mjs` 實播 Hanako 兩句（8.1s 自動回清單、`busy=null`）；目視 `squads/S26test/shots/02_preview.png`、`03_preview_2.png`。
- **模態可及性一整套（共用 helper）**：
  - 新增 `modalOpened/modalClosed/modalTop/modalFocusables`＋`_lastClickTarget`（click 捕捉，程式化 `.click()` 也能記住開啟按鈕）：開 `aria-hidden=false`＋30ms 後焦點移入首個可聚焦元素（`appConfirm`/`skipConfirm` 指定確認鈕）；關 `aria-hidden=true`＋焦點歸還開啟鈕；Tab/Shift+Tab 只在最上層模態循環（`preview-stage` 時視為無模態）。
  - 接線：`#sidePanel/#infoPanel/#settingsPanel/#rankPanel/#exportPanel/#volPanel/#postPanel/#appConfirm/#skipConfirm/#rotateHint/#spHelpPop/#spFilterPop`；移除舊「關閉 blur」焦點衛生。
  - 修 **S02-F1/S04-F1/S05-F3/S08-F2**（`aria-hidden` 寫死 true 永不更新）；**S03-F1/S04-F2/S07-F2**（無 focus trap／不歸還）。
  - 修 **S07-F3**：12 個 `role=dialog` 補 `aria-labelledby`（`infoTitle/expTitle/setDialogTitle/rankDialogTitle/volDialogTitle/postDialogTitle/appConfirmTitle/rotateTitle/skipConfirmTitle…`）；`#skipConfirm` 補 `role=dialog aria-modal aria-hidden`。
  - 修 **S07-F4**：`<h1 class="sr-only" data-i18n="hud.caption">`、`<main id="app">`、`<nav id="hudNav" role="toolbar" data-i18n-aria-label="a11y.hudNav">`；`.sp-title` 12 顆 span→`<h2>`（補 `margin:0`），篩選 `h4`→`h3` ×2。
- **其餘 bug**：
  - **S03-F2/S07-F1** 多語「全部隨機」裁切：`#spRandom{width:auto;min-width:290u}`、`.sp-in{width:auto;padding:0 6u}`、`#spSw{flex:none}`——tw 仍 290u（picker 幾何必測不變），jp/en/kr 隨文字展開（jp innerScroll=228=clientW、開關不切）。
  - **S05-F1** HUD 全螢幕鈕 i18n：`applyCtlI18n()` 補 `full/fullExit`（EN=Fullscreen、JP=フルスクリーン）。
  - **S06-F1** FPS 數字框：`expFpsSet()` 兩欄一律回寫；`openExportPanel()` 開面板時正規化（999→60/60、5→10/10、重開不殘留）。
  - **S08-F1** autostart 雙 BGM：`unlockIntroAudioOnGesture()` 保存 handler、`setBgm()` 接手時 `disarmIntroAudioOnGesture()`；`tryStartIntroAudio()` 加 `bgmAudio` 播放中守衛。`ui26-no-double-bgm`：第一個 `pointerdown` 不再 `new pv-a.ogg`。
  - **S01-F1/S02-F2/S06-F5/S07-F6** 開機 warning：`postWrap.name='postWrap'`→`postWrap.label='postWrap'`（Pixi v8 `Container.name` deprecation，原本只有堆疊無本文）；`ui26-no-postwrap-warning`（ensurePostWrap warn=0、error=0）。
  - **S03-F4** 長名字：卡片名 `nameLen>=11 → s4`（字級 max(9px,18u)、字距 -2u）；284 張卡 `nameClipped=[]`、`CH0098_home` class=s4。
  - **S04-F4** 狀態引言：`formatProfileStatus(status, lang)`——已整句「」原樣、en 用 “”、其餘內層「」→『』再包「」；tw `「喜歡形形『色色』的類型♪」`。
  - **S05-F2** `fx=1` 覆寫：`particlesFxEnabled()` 加 `_fxUrlIgnored`；使用者手動切換後本 session 以切換為準、checkbox 與 `ba_particles` 一致。
- **UX 修正**：
  - **S06-F2** 濾鏡即時預覽：`_postDraftPreview` 覆蓋 `effectivePostCfg()`／`applyPostGrade()`；滑桿/開關 `input` 即時套用；取消／✕／Esc／遮罩清 preview 並 `applyPostGrade` 還原 `POST_USER`；未按套用不寫 localStorage。`ui26-post-live-preview`（`ba_debug.post.test()`：cfg.ch 0.006→0.012→0.006、storedMid=null）。
  - **S06-F3** Idle 語音：`updateClipUI()` 在 Idle 禁用並取消 `expVoice`（`autoOff` 記住，切 Talk 還原）；ui20 `ui25c-export` 期望同步更新為 `!ckChecked && ckDisabledIdle`。
  - **S06-F4** Talk 對話框捲出：切 Talk 後 rAF `expDialogCk.scrollIntoView({block:'nearest'})`（probe `dialogVisible=true`、scrollTop=67）。
  - **S06-F6** REC 徽章：移除匯出迴圈把 `recDur` 覆寫成幀計數（`i+1/total`）的那行，右側保持總時長（`ui26-rec-duration-static`）。
  - **S02-F3** `hudRestore`：title/aria 改「顯示介面（連點兩下）」；首擊 `.flash` 加 `::after` 提示（`data-hint`＝`hud.restoreHint`）；`ui26-hud-restore-hint`。
  - **S03-F3** 滑鼠點卡後 `e.detail>0` blur `.sp-card`（鍵盤 Enter detail=0 維持可操作）；`ui26-picker-a11y-longname`。
  - **S01-F3** 首次統計同意框移出 `loadLobby` 的 `await`（原本疊在 Now Loading 黑場上）→ `fadeOut()`＋`applyPostGrade()` 後 280ms 才 `showConfirm`；`squads/S26test/stats_timing.mjs` 驗 `fadeOn=false / loadingHidden=true / hudOpacity=1`、取消後才出提示 toast。
  - **S01-F2/S08-F3**：新 profile 無值日生 → 統計框之後 toast `hud.switchHint`；hash `lobby=` 蓋過 `ba_lastLobby` → toast `hud.sharedLobby`（排隊避免疊 modal）。
  - **S07-F5** zh-CN 學生介紹回退繁中：**UNRESOLVED（資料缺口）**——`assets/data/char_profiles.json` 291 檔 0 筆 `cn`（只有 tw/jp/en/kr）；需 Assets 端 CN 語料，Player 不硬做繁簡轉換。
- **探針／驗證**：新 `tests/ui26_probe_main.js` 13 項全 PASS（1920×1040；Electron 啟動 `webContents.setAudioMuted(true)`）；`tests/ui20_probe_main.js`（已加 `setAudioMuted(true)`）1920×1040 **112 條 PASS、0 FAIL、像素層 83/83**、console 零錯誤；`tests/gcl_row_probes_test.mjs` 重錨後 99/99 ±3；`check_i18n.py`／`check_asset_core_parity.py` PASS；`post_weights_test`／`post_gaps_probe` 補注入預設 `POST_USER` 後 28／274 斷言 PASS；Electron 收尾 `pgrep` 歸零。
- **如實記錄**：① 試播舞台只改呈現層，Talk clip 對應／逐句語音排程沿用原 `preview` 狀態機（未改資料面）。② 音效聽覺仍受 Xvfb 無音訊限制（狀態驗證）；本輪所有 Electron 啟動皆靜音。③ zh-CN 介紹語料缺（見上）。④ 對 `tests/ui20_probe_main.js` 的期望更新僅 `ui25c-export` 的 `expVoice`（Idle 改為不預勾＋禁用，係 S06-F3 的刻意行為變更）。

## UI 2.7（2026-12-22）：六項使用者回報修正（詳見 `docs/parity-20261221.md` §5）

- **專注模式按鈕**：`toggleFocusMode` 關閉時移除 `.off`（原本 `.ctl-btn.off{opacity:.42}` 殘留 → 開關後永久半透明）；`btnCtlPost` 同型。
- **設定視窗黑底**：`#settingsPanel.open` 移出 `baPopupBgDim`（那是全螢幕遮罩容器的動畫；置中盒子＋`#settingsBackdrop` 不該吃）；遮罩淡入改掛 `#settingsBackdrop.open`。
- **首次統計詢問**：`showConfirm`（`#appConfirm` 模態「第二個視窗」）→ 頁面內非模態 `#statsPrompt`（右上深藍通知卡；「不要／參加」；五語 `set.statsJoin`／`set.statsSkip`）。
- **濾鏡**：移除 `#postPanel` 彈窗與 `POST_USER` 倍率（`ba_post_user`）；`#btnCtlPost` 直接切換 `baPostOn`（持久化 `ba_post`），全部套遊戲原值。
- **HUD 分散化（UI 2.7）**：移除 `#hudNav` 整條白霧底列 → 右上 `#hudCapsule`（音樂／全螢幕／設定）、右上第二列 `#hudTopBtns`（資訊／跳過／專注）、左側 `#hudLeft`（學生／人氣排行／濾鏡）、右下 `#hudBottom`（匯出影片深藍斜切大鈕＝遊戲「任務」鈕文法）。
- **開場畫面＝遊戲標題畫面**：左上 `title_logo_{tw,jp,kr}.png`（game `Title_Logo` 抽出）＋右上 `Ver／Region`（vite `__APP_VERSION__`）＋左下「公告／MENU」＋下中半透明白帶藍字 `TAP TO START`（量測：寬 42.7vw、高 4.23vh、bottom 11.54vh、文字 `#5c83bb` 37.44px）（分級標／版權列依使用者 2026-12-23 指示移除）；載入中為原本的藍色旋轉圈＋「檢查更新中……」。
- **探針**：`focus_mode_css_test` 20、`ui_polish_static_test` 66、`focus_mode_probe_main` 17/17、`ui_polish_probe_main` 17/17、`ui26_probe_main` 13/13、`ui20_probe_main`（1920×1040）exit 0／像素 83/83、`prod_package_smoke` 62/62。
