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

## UI 2.8（2026-12-23）：大廳 HUD 對齊遊戲原圖（S03 `002_tap.png` 實測，1920×1040）

- **修兩個實質 bug**：
  - `#hudBottom` 補 `z-index: 10`（原本在 `#hud` 外無 `z-index` → 進場白閃 `z:6` 會把匯出鈕洗白、氣泡 `z:9` 會壓住它）。
  - `#hudLeft` 改 2 欄格（`grid-template-columns: repeat(2, ...)`，`left: 1.0vw`、`top: 16.5vh` → 3 顆收在 `y 172..412`），徹底避開左緣 `<` 值日生切換箭頭（`y 471..569`；舊版單欄拉到 `y=560` 實質重疊 27×89px）。
- **統一右上幾何與畫風**：
  - `#hudCapsule`：懸浮 `top: 2.5vh`／`right: 1.93vw`、`clamp(232px,16.35vw,360px)×clamp(42px,5.38vh,64px)`、`skewX(-10deg)` 白灰半透明膠囊（`rgba(232,242,246,.86)`）＋中間斜分隔線（`rgba(70,99,152,.28)`）＋3 顆單色 `#466398` 圖示（反向 `skewX(10deg)` 保持正立）。並移除 `#hudCapsule .cap-btn .ico svg` 的 `display: block` 覆寫（修正該覆寫曾蓋過 `.fs-out { display: none }` 導致全螢幕兩顆 SVG 同時顯現）。
  - `#hudTopBtns`（`btnInfo`／`btnSkip`／`btnCtlFocus`）：掛 `.hud-btn`，與手動隱藏鈕 `.hud-hidebtn`（⤡）完全同款（`skewX(-8deg)`、`#e6e8e7`、墨 `#466398`、圓角 `9px`、`4.47vw×5.58vh`、`right` 對齊遊戲 `1/2` ↔ `⤡` 間距 `28px`）；`btnSkip.off { display: none; }`（開場結束後隱藏，不留半透明死鈕）。
- **左側 2 欄格細節**：拿掉 `.side-btn.on` / `.is-open` 背後整塊白霧底方框，標籤維持 `#1c3550`，開啟態改為貼齊圖示右上角的遊戲式小藍點徽章（`#0080ff`＋`2px` 白框）。
- **右下「匯出影片」大鈕**：改用遊戲「任務」鈕幾何（`right: 0`、`bottom: 2.9vh`、`clamp(160px,11.2vw,240px)×clamp(50px,5.77vh,70px)`、`::before` `skewX(-11.5deg)`＋左側亮藍斜楔 `linear-gradient(50.6deg, #2b5a87 0..21.3%, #2a486d)`、`overflow: hidden` 貼齊螢幕右緣、白色單色攝影機圖示＋粗字）。
- **像素檢核掃描框修正**（`tests/ui25_pixel_check.py`）：
  - `hide_btn` 左界 `1760→1780`（`1760` 連遊戲原圖 `S03/002_tap.png` 都會掃到左邊同色的 `1/2` 鈕 `(1766..1885)`；期望值 `(1796,114,94,58)` 不變）。
  - `info close_ink` 縮回 `#infoPanel` 標題帶白底 `(1575,70,1632,116)`（原 `(1560,55,1640,125)` 超出面板邊緣，掃到半透明黑遮罩下新移位的 HUD 膠囊與第二列按鈕；期望值 `(1588,92.5,39,39)` 不變）。
- **探針**：`ui_polish_static_test` 85/85、`focus_mode_css_test` 20/20、`gcl_row_probes_test` 99/99 ±3、`ui20_probe_main` 1920×1040（`ui28-hud`／`ui28-hudtop`／像素層 83/83）exit 0、720×900 exit 0、`ui_polish_probe_main` 17/17、`focus_mode_probe_main` 17/17、`ui26_probe_main` 13/13。


## UI 2.9（2026-12-23）：刪除專注模式（使用者：「隱藏介面 = 專注模式。把專注模式刪掉」）

- 原因：`#btnCtlFocus`（專注模式）與 `#btnHudHide`（⤡ 隱藏介面）做的都是「把播放器外殼收起來、只留角色／場景／粒子／氣泡」→ 依使用者指示刪除專注模式，只留 ⤡ 手動隱藏（連點兩下還原小鈕）。
- 移除：
  - `index.html`：`#btnCtlFocus` 按鈕、整段 `body.focusMode ... { display: none !important; }`、`#hudTopBtns .hud-btn.on` 樣式、相關註解。
  - `renderer/app.js`：`btnCtlFocus` 常數、`setLabel('focus', ...)`、`CTL_I18N.focus`、`showToast` 的 `focusMode` 早退、`closeFocusLeaks`／`toggleFocusMode`／點擊接線／Esc 退出監聽、debug `ctlLabels` 的 `'focus'`。
  - `tests/focus_mode_probe_main.js`、`tests/focus_mode_css_test.mjs` 刪除；`package.json` `test:unit` 移除 `focus_mode_css_test.mjs`。
- 保留：`#btnHudHide`（⤡）＋`#hudRestore`；`recording`／`wallpaperMode` 的隱藏清單（含 `#hudBottom`）與「專注模式不得復活」守衛搬進 `tests/ui_polish_static_test.mjs`（含突變）。
- 結果：`#hudTopBtns > *` 2 顆（`btnInfo`／`btnSkip`）；開場結束後 `btnSkip` 隱藏，右上第二列只剩 ⓘ ＋ ⤡ 兩顆（與遊戲「1/2」＋「⤡」的兩鈕列同構）。

## UI 2.10（2026-12-23 使用者三項裁決）

1. **濾鏡效果移入設定**
   - 移除左側 HUD 的 `#btnCtlPost`（`#hudLeft` 只剩 2 顆：`btnStudents`／`btnCtlRank`，2 欄格第一列剛好填滿）。
   - 設定→「視覺效果」新增勾選項 `<input type="checkbox" id="setPostCk">`（`data-i18n="set.postfx"`；五語新增 `set.postfx`：濾鏡效果／滤镜效果／フィルター効果／Filter effect／필터 효과）。
   - `renderer/app.js`：`btnCtlPost`／`togglePostFilter`／`CTL_I18N.post` 移除；改 `syncPostUI()` 同步 `setPostCk.checked = baPostOn`、`applyPostToggle(on)` 套用＋寫 `ba_post`；`setPostCk` change 直接切換；`syncSettingsEffectCks()` 開面板時同步勾選；`ba_debug.post.on/off` 也同步 checkbox。
2. **隱藏介面還原改單擊**
   - `#hudRestore` click 直接還原（移除 400ms `hudRestoreLast` 連點判定、`.flash` 首擊提示、`hud.restoreHint`）。
   - `ui_i18n.json` 五語 `hud.restore` 拿掉「（連點兩下）／(double-click)」等字樣（TW=顯示介面、CN=显示界面、JA=表示に戻す、EN=Show interface、KO=인터페이스 표시）；移除 `hud.restoreHint` key。
3. **全螢幕圖示換掉（不與 ⤡ 重複）**
   - `#btnCtlFull` 的 `fs-in`／`fs-out` 由斜向雙箭頭改為四角框：`fs-in` 外展四角（`M12 25V12h13M39 12h13v13M52 39v13H39M25 52H12V39`）、`fs-out` 內縮四角（`M25 12v13H12M52 25H39V12M39 52V39h13M12 39h13v13`），`currentColor` 沿用 `#466398`。
- **探針更新**：`ui_polish_static_test` 102/102；`ui20_probe_main`（`ui27-post-toggle` → `ui210-post-setting`、`ui25e-hudhide` 改驗 `singleClickRestored`、`fog.sideBtns === 2`、`navItems === 6`）1920×1040 exit 0／像素 83/83、720×900 exit 0；`ui_polish_probe_main` 17/17（`filter-setting-toggle`、`sideBtns === 2`）；`ui26_probe_main` 13/13（`ui26-post-toggle-game-values`、`ui26-hud-restore-single-click`）；`gcl_row_probes_test` 重錨回 99/99 ±3。

## UI 2.11（2026-12-23）：開場「公告」視窗＝比照設定視窗的彈窗動畫

- 使用者回報：「開場的 MENU 視窗動畫不見了，請讓他像設定視窗一樣有動畫」。
- 查：`MENU` → 設定面板在 dev Electron 實測本來就播 `baPopupMove`＋`baPopupAlpha`（333ms cubic-bezier(.33,0,.67,1)）＋遮罩 `spFadeIn`（已加探針 `title-menu-settings-animates` 鎖住）；**缺動畫的是開場「公告」視窗 `#titleNotice`**（原本只切 `hidden`，沒有動畫也沒有暗遮罩）。
- 修：`#titleNotice` 改為全螢幕暗遮罩（`rgba(0,0,0,.55)`、`animation: spFadeIn .3333s cubic-bezier(.33,0,.67,1) both`）＋內層 `.tn-box` 吃與 `#settingsPanel .sp-frame` 同款 `baPopupMove`（translateY 1552u→0、scaleY .5→1）＋`baPopupAlpha`（.02→1）；HTML 包一層 `<div class="tn-box">`；點遮罩空白處可關閉（`notice click → target===notice`）；`prefers-reduced-motion` 停用兩者動畫。
- 探針：`ui_polish_probe_main` 19/19（新增 `title-notice-animates-like-settings`、`title-menu-settings-animates`）、`ui_polish_static_test` 107/107（新增 `#titleNotice`／`.tn-box` 動畫、`.tn-box` 結構、reduced-motion、突變）、`ui20_probe_main` 1920×1040 exit 0／像素 83/83、`gcl_row_probes_test` 99/99 ±3。

## UI 2.12（2026-12-23）：左欄「學生」「人氣排行」換遊戲原版 sprite＋Touch-Effect runtime 研究

- **需求**（使用者）：「旁邊的兩顆『學生』、『人氣排行』很突兀，試著讓他們更像遊戲。然後，如果可以，以遊戲的原圖替換掉你的網頁仿製。」
- **原圖出處**（prolog NGUI Common atlas：`prologdepengroup-assets-_mx-uis-atlas-_mxprolog-2025-07-02_assets_all_3367660361.bundle`，UnityPy 按 `mSprites` rect 裁切）：
  - 學生：`Common_Icon_Student`（107×130）→ `icon_student.png`（與遊戲底列「學生」同一張圖；白/藍多色）。
  - 人氣排行：`PermanentRaid_Icon_PersonalRank`（52×54，白色長條圖）→ `icon_rank.png`；CSS mask 後填遊戲藍漸層（`#8ad4ff→#3a8ee0→#2467b4`）＋白描邊。
  - 列表開啟態：`Common_Icon_Close`（沿用既有 `icon_close.png`）→ mask 深藍墨 `#0f2140`。
  - Assets repo `manual/ui/`（＋`ui_sprites_meta.json` 2 筆：`icon_student`/`icon_rank`）與 Player `assets/ui/ui_sprites_meta.json` 同步；`assets/ui/*.png` 仍由 core pack／本機 dev 同步供給（gitignored）。⚠️ 正式/CI 包需下一次 Assets core 重建才會帶上這兩張新 PNG（本機 dev 已放 `assets/ui/`；未重建前正式包會 404 這兩顆圖）。
- **實作**：
  - `#hudLeft` 兩顆移除全部 inline SVG，改 `<span class="side-ico side-student|side-rank">`；`app.js applyUiThemeTextures()` 新增 `iconstudent/iconrank/iconclose` → `--ba-tex-iconstudent/iconrank/iconclose`（dev 相對路徑、打包 `app://`）。
  - 圖示盒放大到 `clamp(54px,4.25vw,84px)×clamp(60px,4.7vw,92px)`、標籤 `clamp(15px,1.3vw,26px)`（遊戲左欄圖示約 70×80、標籤 ~26–28px）；hover 不再墊白霧方框、不加 :active transform（`ui25i-press` 規則：按壓本體不縮放），只微亮。
  - 開啟態 X 由 `#btnStudents.is-open .side-close` 顯示（移除舊 `#icoStudents` SVG 切換規則）。
- **探針**：`ui_polish_static_test` 115/115（meta src、左欄無 SVG、CSS 變數、app.js 對應、突變 ×2）；`ui20_probe_main.js` 1920×1040 exit 0（`ui21-polish.sideSprites`、`ui28-hud.sideSprites2 && leftSvgCount===0`、像素 83/83）。
- **Touch-Effect 研究**（`https://github.com/ZM-Kimu/Blue-Archive-Touch-Effect`，MIT，v2.0.0）：
  - 內容＝用自己的 `ogl` WebGL2 context 重實作 Unity Rebuilt 的 FX_Touch（5 個 ParticleSystem＋TrailRenderer＋UNITY 自訂 shader＋MX Final Bloom 五段管線；多指標手勢、目錄 4 張 FX 貼圖、286 行等）。
  - **不整包替換**：它的座標以畫面高＝1 世界單位（重建 camera orthographicSize 0.5）→ 絕對尺寸是遊戲 level1 `UICamera.orthographicSize=1.0`（本專案 `FA=540px/單位`）的 2 倍；且會多開一個 WebGL context 與自己的 bloom，和本專案 Pixi HDR／URP bloom 管線重複（另有 `n8_bloom_ab_main.js` 依賴 `__baClickFxPixi.rt()`）。
  - **套用的部分**：以本機 APK 1.93.454564 的 FX_Touch CAB（`23c05e7f…`）逐欄核對後，修掉本專案 `clickfx-data.js` 三個誤讀：
    1. SizeModule 曲線改 cubic Hermite（CAB `inSlope/outSlope`；DISK/RINGS 2.40047→0.91157、SHARDS 末鍵 -2.16215），`evalKeys()` 支援 `[t,v,inSlope,outSlope]`（舊 2 元素格式仍線性）；
    2. RINGS（MeshTri）RotationOverLifetime 由「0–1 rad/s 常數」改 CAB TwoCurves × 11.17011 度/秒（`ringOmegaDeg()`；兩後端每幀積分，實測最大 ~11.17°/s）；
    3. DISK/RINGS 的 ColorModule maxGradient 修回 CAB 的兩色鍵（移除舊版末端黑／深藍鍵；RINGS alpha 常亮，末端由 CustomData dissolve 驅動——尚未實作 dissolve shader，未宣稱完全符合）。
    另把 Pixi Trail 的顏色/UV 改為沿路徑長度取樣（Unity TrailRenderer 語意；`cum[i]/total`），對照 repo `trail-geometry.ts`。
  - 探針：`tests/clickfx_curves_test.mjs` 19/19（Hermite 行為＋突變、CAB 常數、兩後端用 `ringOmegaDeg`、Trail 距離取樣、色鍵長度）；Electron runtime 實測 authentic 樣式 `__baClickFxPixi` 就緒、`trailOK=true`、點擊 spawn 7 parts（1 盤＋2 環＋4 碎片）、1.2s 後清空。

## UI 2.13（2026-12-24）：「把更多仿製換回遊戲原圖，越多越好」

把其餘可對應的 HTML inline SVG／app.js 手繪小圖示，全部換成同一顆 prolog NGUI Common atlas 的遊戲原版 sprite（Assets `manual/ui/`＋兩份 `ui_sprites_meta.json` 同步；`applyUiThemeTextures()` 補 `--ba-tex-*`）：

| UI 位置 | 原仿製 | 換成遊戲原版 sprite | 實作 |
|---|---|---|---|
| 右上膠囊 音樂 | 手繪音符 SVG | `Common_Option_Sound_Full`／`_Mute`（`icon_full`/`icon_mute`） | 原圖彩色，`.off` 切換 Mute |
| 右上膠囊 設定 | 手繪齒輪 SVG | `Common_Icon_Option`（`icon_option`） | mask 上 `#466398` |
| 右上第二列 資訊／跳過 | 手繪 SVG | `Common_Icon_Info`／`Common_Skip_Icon`（`icon_info`/`icon_skip`） | `.ico-mask` mask `#466398`；「全螢幕」無遊戲原版對應維持 SVG |
| 隱藏／還原 ⤡ | 手繪四箭頭 SVG | `Common_UIHide_Icon`／`Common_UIHide_Icon2`（`icon_hide`/`icon_restore`） | mask `#466398` |
| 11 顆彈窗 ✕ | 手繪 X SVG | `Common_Icon_Close`（`icon_close`） | `.sp-xbtn .sp-xico` mask currentColor，60u≈38px |
| 左右緣輪播箭頭／說明翻頁 | 手繪 chevron SVG | `Common_Btn_Arrow`（`icon_chevron`） | mask；右／下一頁 `scaleX(-1)` |
| 搜尋鈕／搜尋列 | 手繪放大鏡 SVG | `Common_Icon_Search`（`icon_search`） | mask currentColor |
| 顯示設定漏斗 | 手繪 funnel SVG | `Common_Icon_Filter_01`（`icon_filter`） | 白底藍塊內 mask 白 |
| 排序方向鈕 | 手繪三線＋箭 SVG | `Common_Icon_Order`（`icon_order`） | 原圖雙色（深線＋藍箭）；`.desc` `scaleY(-1)` |
| 全部重置 | 手繪圓箭 SVG | `Common_Icon_Change`（`icon_change`） | mask currentColor |
| 篩選勾選框 | 手繪白勾 SVG | `Common_Icon_Check_B`（`icon_check`） | `.sp-ckcheck` mask 白 |
| 下載桌面版 | 手繪下載 SVG | `Common_Icon_All_Download`（`icon_download`） | 原圖彩色 background |
| 匯出影片鈕圖示 | 手繪攝影機 SVG | `Cafe_Icon_Video`（`icon_video`） | mask 白 |
| 選學生卡片釘選鈕（`.sp-pin`） | 手繪 map-pin SVG（`PIN_SVG_*`，每卡一顆） | `Common_Btn_Pin_02`（未釘灰圓）／`Common_Btn_Pin_01`（已釘黃圓） | 原圖圓形按鈕背景（尺寸 64u；移除 `PIN_SVG`） |
| 管理空間小圖示（app.js `ICO`） | 手繪 check／timer／download／close／lock／chevron／search SVG | `Common_Icon_Check_B`／`Common_Icon_Time`／`Common_Icon_All_Download`／`Common_Icon_Close`／`Common_Icon_Lock`／`Common_Icon_Top`（群組展開箭頭）／`Common_Icon_Search` | `.ico-mask` 系列 mask；下載用 `.ico-dl-sprite` 原圖 |
| 角色介紹台詞播放鈕 | 手繪圓框 play/stop SVG（`SVG_PLAY`） | `Common_Icon_Play`（`icon_play`） | `.play-ico` mask currentColor（playing 仍以列底色／progress 提示） |

- 仍保留手繪 SVG 的（無遊戲原版對應／非遊戲既有功能）：`#btnCtlFull` 全螢幕四角框、`#recStop` 錄影停止；app.js 動態 `ICO` 的 flame（熱門）、eye（觀看數）、users（安裝數）、pause（下載暫停）、warn（警告三角）、medal（名次獎牌）。
- **探針**：`ui_polish_static_test` 151/151（逐項 CSS／meta src／app.js map／不再 inline SVG／突變）；`ui20_probe_main.js` 1920×1040 exit 0（`ui21-polish.gameIconsOk`、`ui28-hud.sideSprites2 && leftSvgCount===0`、像素 83/83；DOM `svg` 由 611→22）。
- ⚠️ 新增的 16 張 `icon_*.png` 已同步到兩 repo；正式／CI 包仍待下一次 Assets core 重建才帶上（本機 dev 已於 `assets/ui/` 具備）。

## UI 2.14（2026-12-24～25）：點擊特效「整包換」Touch-Effect，且影片匯出不缺特效

### 需求與決議
- 使用者：「我其實比較想要整包換掉」「整包換，不能接受錄影缺特效。請開始實作，想辦法讓我們的專案更符合遊戲。」
- 引擎改採 `ZM-Kimu/Blue-Archive-Touch-Effect` v2.0.0（MIT，commit `17c6b56b`）的**核心模擬＋材質渲染**整包取代自寫的「原版重製」。
- 設定「點擊特效 → 樣式」預設改為 `authentic`（上游 Touch-Effect）；「舊版仿製」（`legacy`）保留可手動切換。原先自寫的 `clickfx-data.js`／`clickfx-authentic.js`／`clickfx-authentic-pixi.js` 已退役刪除（unstaged `D`）。

### 為什麼不直接 `npm i blue-archive-touch-effect` 用它的 `createTouchEffect`
上游公開入口會自己建立 `<canvas>`、用 CSS `mix-blend-mode: screen` 疊在 DOM 上、以內部 `requestAnimationFrame`＋牆上時鐘自由跑。這在「錄影不得缺特效」硬條件下不可行：
1. 影片匯出是逐幀 `app.render()` 後直接對 Pixi 畫布 `gl.readPixels`（`app.js` 匯出迴圈），**DOM overlay canvas 完全抓不到**；
2. 匯出以 `dt = 1/fps` 離線步進，上游自由跑的牆鐘會錯相位／跳幀；
3. DOM `screen` 在大廳白裙／亮背景上會泛白、失去藍色飽和度。

### 採用的整合方式（整包引擎 + 本專案線性合成鏈）
- **Vendor 程式、不進貼圖**：`scripts/vendor_touch_effect.mjs` 從上游 `packages/touch-effect/src/unity-runtime/` 抽取模擬與材質渲染閉包（9 個 `.ts` 轉 ESM `.js`、6 個 shader 轉字串 `.js`、`unity-scene.json`、MIT `LICENSE`），放進 `vendor/blue-archive-touch-effect/`（**不含 PNG**，避免遊戲素材進公開 repo；貼圖沿用 gitignored 的 `assets/clickfx/FX_TEX_*.png`，由私人 Assets `manual/clickfx` 隨 core 出貨）。
  - `ogl` 以精確版本 `1.0.11` 加入 `package.json` `dependencies`（vendor 用其 `Geometry`／`Program`／`Mesh`／`Texture` 類別）。
- **直接使用上游引擎（非重寫）**：`createFxStore`／`beginFxGesture`／`appendFxGesture`／`updateFxStore`（上游模擬：cubic Hermite 曲線、burst、rateOverDistance、CustomData、RotationOverLifetime 弧度積分）＋ `createParticleRenderer`／`createTrailRenderer`（上游 shader：`AlphaBlendAdd`（`One/OneMinusSrcAlpha`）、`TriangleDissolve`（`SrcAlpha/One` + `if (alpha < uDissolve) discard` 侵蝕）、`Additive`（`One/One`）、原 `Cylinder002` 網格 UV 與 `Trail_03` 拖尾）。
- **相機尺度用遊戲真值 `UICamera.orthographicSize = 1.0`**：上游展示場景相機是 `0.5`（畫面相對尺寸大 2 倍）。在 `world.vert`／`trail-unity.vert` 加 `uOrthoSize` uniform、在 `localToWorld`／`clientToWorld` 加 `orthoSize` 參數（預設 `0.5` 與上游完全等價），我們傳 `1.0` → 盤直徑 0.24 單位 = 1080p 的 129.6px、速度／`rateOverDistance`／trail 寬 `0.005`（2.7px 全寬）全部同步對齊遊戲。
- **渲染進我們的線性 `rgba16float` RT 並掛進 `app.stage`**：橋接器 `renderer/clickfx-touch-effect.js` 不開第二個 WebGL context（共用 Pixi WebGL2 context，以 `createOglOnPixiProxy` 提供 ogl 所需的 `gl.renderer` 介面，繪製前後呼叫 `pixiRenderer.resetState()`），用 `Sprite`（`blendMode: 'add'`）把 `fxRT` 掛進 `app.stage` 頂層。
  - 因此 `app.render()` 本身就含特效：`gl.readPixels` 匯出、`capturePage` 截圖、`postWrap` 濾鏡全部抓得到。
  - 光暈交給 app 既有線性 URP bloom（`fx.rt()` 當 prefilter 來源，`Threshold 1.0 / Intensity 1.7`，與上游 `MXFinalBloomRebuilt` 同參數），上游 bloom 關閉不疊兩次。
- **模擬時鐘由 `dt` 明確驅動**：`hdrTwoPass(fxDt)` 計算每幀 `dt` 秒傳給 `fx.step(dt)`；影片匯出逐幀改呼叫 `app.render(dt)`（preview present 用 `app.render(0)`），保證錄影特效相位與影片時間一致。

### 過程中抓到並修正的關鍵問題（皆有探針守衛）
1. **`RotationOverLifetime` 單位是弧度、不是度/秒**：回查 APK 1.93 CAB（UnityPy）同模組 `startRotation` scalar = `6.283185`（= 2π），證明序列化為弧度；上游 `integrateMinMaxCurve` 以弧度積分是正確的。前一日自寫版把 `11.17011` 當 °/s（差 ~57 倍）屬誤改，隨整包替換一併移除。
2. **盤貼圖 `FX_TEX_Circle_01` 尺寸修正**：Assets `manual/clickfx/` 原本那張 128×128 來自另一個 CAB 的同名圖（圓徑比 0.844），而 `FX_MAT_Touch_Cross2` 真正引用的是 256×256（圓徑比 0.906，與 `Assets/assets/spine/_MXCommon/Texture/FX_TEX_Circle_01.png` 及上游貼圖 maxdiff≤1）。已換回 256×256 原版並更新 `manual/clickfx/textures_index.json`（同步到本機 `assets/clickfx/`；正式／CI 包需下一次 Assets core 重建）。
3. **ogl 代理 `setBlendEquation(undefined)` 噴 `GL_INVALID_ENUM (0x500)`**：ogl `Program.blendEquation` 預設 `{}`，必須如 ogl 原生 `Renderer.setBlendEquation` 回退 `gl.FUNC_ADD`。
4. **`trailRenderer.sweep()`／`dispose()` 必須在 `gl.renderer = oglProxy` 內**：`Geometry.remove()` 會讀 `gl.renderer.deleteVertexArray`，在 render 外呼叫若已把 `gl.renderer` 還原會丟例外；統一包進 `withOgl(fn)`。
5. **程式描繪順序與不可巢狀 render**：不可在 ticker render 途中呼叫 `pixiRenderer.render({ target: rt })` 清空 `rt`（會打亂 Pixi RT 狀態）；改為隱藏 `fxRoot` 並用原生 `gl.clear` 清 `fxRT` 像素（`clearRtPixels`），避免殘影疊加。
6. **UV／鏡像方向**：ogl 畫進 `fxRT` 是 GL bottom-up；疊進 `app.stage` 的 `Sprite` 用 `position.set(0, H)`＋`scale.y = -Math.abs(scale.y)`（注意 `width/height` setter 會重算 scale，所以必須最後設）。bloom 疊加幾何則須分模式：v2 線性 `hdrRT` 用 `fsGeo`、plain 直渲用 `fsGeoFlip`（若照舊後端用 `fsGeoFlip`／`fsGeo`，光暈會上下鏡像到 `H - y` 另一側——經 A/B 差異圖實測抓到並修正）。
7. **GL 錯誤清零**：每個粒子系統／trail 繪製後重置 `oglProxy.state.currentProgram = null` 並還原先前 program，杜絕 `uniform location is not from the associated program`；`maxAnisotropy` 維持 0 不做多餘 `getParameter`。`ui26` 探針驗證 console 已無任何 WebGL 錯誤。

### 探針與驗收
- 單元探針 `tests/clickfx_curves_test.mjs`（已改寫為直接驗 vendor 模擬＋橋接＋接線）：**52 pass / 0 fail**（含 orthoSize 尺度對照、CustomData 1→0→1 曲線、弧度積分、錄影 `app.render(dt)` 接線與 3 項突變、3 個 GL/bloom bug 守衛）。
- Electron 實機探針 `tests/touch_effect_runtime_main.js`（自起 vite port 5199、獨立 userData `~/.cache/ba-probe/ud-touchfx`）：**14/14 PASS**：
  - 偏心雙點位置誤差 ≤ 數 px（Y 軸正立）、盤寬符合 1080p 真值（非 2 倍大）；
  - **匯出路徑實測**：`app.ticker.stop()` 後連續 10 幀照匯出寫法呼叫 `app.render(1/30)` + `gl.readPixels`，10/10 幀都量到特效且亮度面積隨時間演化（盤峰值→環淡出）；
  - CDP 真實滑鼠拖曳產生 Trail（路徑點 > 0）；1.5s 後全清；`GL error = 0`；切 `legacy` 重載後正確走舊引擎。
- 既有回歸：`ui26_probe_main.js` **13/13 PASS**（零 WebGL 錯誤）、`package_files_test` 50/50、`npm run lint` PASS、`gcl_row_probes_test` 99/99 直接命中（12 條行號漂移已重錨）。
- **2026-12-25 補充（使用者回報「沒看到」的根因修復）**：
  - 根因＝只改了 `settingsStr('ba_clickfx_style', 'authentic')` 的「預設值」，但既有使用者的 `localStorage` 早已存了舊版預設 `'legacy'`（`~/.config/ba-memorial-lobby-electron` leveldb 實測含 `ba_clickfx_style: legacy`），開機仍讀到 `legacy` 跑舊版仿製；加上 `index.html` 的 `<option selected>` 寫在 `legacy`，下拉選單也顯示「舊版仿製」。
  - 修復：新增 `resolveClickFxStyle()` 統一決定樣式（開機 Stage 5 與 `syncSettingsEffectCks()` 共用）：首次遷移（無 `ba_clickfx_te_v1` 標記）若值為 `null` 或 `'legacy'` → 改寫為 `'authentic'` 並打標記；遷移後若使用者主動在下拉選單選「舊版仿製」（change handler 打標記）則永久尊重保持 `'legacy'`。`index.html` 的 `selected` 移到 `authentic`。
  - 探針：`clickfx_curves_test.mjs` 57/57（含 `resolveClickFxStyle` 四種 localStorage 狀態行為）；`touch_effect_runtime_main.js` 15/15（實機注入舊 `legacy` 偏好驗遷移後 `kind='touch-effect'`、選單值 `authentic`，以及手動切回 `legacy` 重載後確實保持 `legacy`）。另提醒：若使用者開的是 `release/linux-unpacked` 打包版，其 `app.asar` 是 12/23 舊建置，需重跑 dev 或授權重新打包才看得到。
- 誠實標註：`ui_polish_static_test.mjs` 現為 135 pass / 16 fail——16 條全是 UI 2.12/2.13 的 `ui_sprites_meta.json` 鍵不存在（`git diff` 顯示該檔自先前變更後本工作樹即如此），與本次點擊特效整包替換無關，未擅改 UI meta。

### 2026-12-25 追加修 2（使用者 log：GL_INVALID_OPERATION glDrawElements: Must have element array buffer bound 0x502）
- 根因＝ogl `Geometry.draw()` 的 VAO 快取讀的是 **`gl.renderer.currentGeometry`（掛在 renderer 根物件）**，先前橋接器清除的是錯欄位 `oglProxy.state.currentGeometry`。Pixi 主迴圈與 ogl 交錯繪製後，VAO 已被 Pixi 換掉，ogl 卻因快取命中跳過 `bindVertexArray`，拿無 index buffer 的 VAO 去 `gl.drawElements` → `0x502`。
- 修：橋接器統一 `resetOglCaches()`（清 `oglProxy.currentGeometry`、`state.currentProgram`、`state.uniformLocations`，重置 DEPTH_TEST／BLEND／CULL_FACE／STENCIL_TEST 的 enable 快取），每次 `withOgl` 前後與每個粒子系統繪製後執行；FBO／viewport 改用 ogl 代理自身的 `bindFramebuffer`／`setViewport` 同步狀態；不在 `renderToRt` 內以 `while(gl.getError())` 吞掉外部錯誤（改為回報外部殘留錯誤數量供審計）。
- 探針靈敏度自證：實機探針新增「包裝 `gl.drawElements` 在每次 draw 當下檢查 `ELEMENT_ARRAY_BUFFER_BINDING`，並每幀注入無 IBO 空 VAO」項目——**突變掉 `oglProxy.currentGeometry` 清除後立刻重現（4767 次 draw 中 12 次缺 IBO、`lastGlError=1282`、探針 FAIL）**；修復版 4226 次 draw 0 次缺 IBO、`lastGlError=0`、實機 **17/17 PASS**（含自然 ticker 播放連點拖曳 2 秒 0 GL 錯誤）。單元探針 `clickfx_curves_test.mjs` **59/59**。


## UI 2.15（2026-12-25）：點擊特效圖層改「UI 之上獨立覆蓋層」，錄影疊加進影片最上層

### 變更起因
- 使用者先回報「圖層不對，除了在 Spine 上以外都被蓋掉了」「某些地方看不到」，並最終裁示：**「我希望點擊特效的圖層要在 UI 之上」**，且錄影仍不得缺特效。
- 先前 UI 2.14 把 Touch-Effect 橋接進 Pixi `app.stage`（`postWrap` 內），導致：特效在 `app.canvas` 裡、被所有 DOM UI（膠囊、側欄、彈窗、開場白閃、黑邊）蓋在底下；且與 Pixi 共用同一個 WebGL2 context 自寫 `ogl` 代理，要承擔 VAO/program/blend 快取與 UV 翻轉同步的複雜度。

### 新架構（直接呼叫上游原裝 runtime）
- `renderer/clickfx-touch-effect.js` 改為直接呼叫上游 **`createRebuiltTouchFx`**（vendor `renderer.js`）：
  - **自己的原生 `ogl.Renderer` 與 WebGL2 context**：由 ogl 原生維護所有 VAO／program／blend／FBO 狀態，與 Pixi `app` 完全隔離，不再有共用 context 的 `0x502`／`0x500`／uniform location 問題；光暈直接用上游原生 `MXFinalBloomRebuilt` 後處理（`post-process.js`）。
  - **圖層在 UI 之上**：覆蓋層 `<canvas>` 掛在 `<body>` 最頂層容器（`position:fixed; inset:0; z-index:2147483600; pointer-events:none; mix-blend-mode:normal; will-change:transform`），任何位置點擊都疊在 UI 上方且不會被 UI 蓋掉、也不擋滑鼠事件。（最初用 `mix-blend-mode:screen` 是錯的，見下方「追加修 3」。）
  - **大廳 Pixi 管線回復純淨**：`app.js` 的 `hdrTwoPass` 不再含 FX 步進／Pixi bloom 耦合（移除 Pixi 側 FX 疊加），覆蓋層自己跑上游 `DemandRenderLoop`（無特效時自動休眠不耗 GPU）。
- **錄影匯出含特效（同樣在最上層）**：
  - 匯出開始（第 0 幀）呼叫 `fxTouch.setExporting(true)`（停用上游 rAF、切到手動時鐘 `manualClockSec`），逐幀呼叫 `fxTouch.advanceForExport(dt)` 以影片 `dt` 推進；
  - 在匯出 `c2`（2D scratch canvas）疊完白閃、對話框後，最後一步 `c2.drawImage(fxTouchCap.canvas, 0, 0, vw, vh)` 疊上覆蓋層（與螢幕上「在 UI 之上」的層級一致）；
  - `cleanupAnimExport()` 呼叫 `setExporting(false)` 恢復自動播放。
- **手動時鐘與落點坐標的 vendor 修正（皆有單元守衛）**：
  1. `localToWorld`／`clientToWorld` 在 vendor `renderer.ts` 內的 **5 處呼叫全部補上第 4／5 參數 `config.scene.camera.orthographicSize`**（先前預設 `0.5` 導致落點往畫面中心壓一半——實機看過盤出現在 `(1229,291)` 而非點擊的 `(1498,42)`，修正後實測偏心 `(1536,162)` 的盤心質心 `(1536,162)`，`dx=0, dy=0`）；
  2. 手動模式下 `now()` 統一回傳 `manualClockSec`（否則手勢的 `startTime` 用真實 `performance.now()` 會領先手動模擬時鐘，使 `age` 恆為 0 而不畫）；
  3. 移除過時的 `tests/touch_effect_runtime_main.js`（針對已退役的 Pixi RT 橋接架構），改由 **`tests/touch_effect_overlay_probe_main.js`** 驗證新架構。
- **探針結果**：`tests/touch_effect_overlay_probe_main.js` **6/6 PASS**（覆蓋層 z-index 與 pointer-events 不擋點擊、偏心 `(80%,15%)` 落點誤差 0px、錄影 2D canvas 疊加在 UI 區域有 26,315 個藍色特效像素、capturePage 在 HUD UI 上有藍色特效、全程無 GL error、切 `legacy` 後覆蓋層移除）；`tests/clickfx_curves_test.mjs` **49/49**；`ui26` **13/13**；`gcl_row_probes` **99/99 直接命中**。

### 2026-12-25 追加修 3（接手審查：screen 在實機合成整個消失＋匯出後自動播放永久停擺）

使用者切回其他模型接手後實機複查，抓到兩個讓「UI 之上覆蓋層」在真機上根本看不到的硬 bug，以及若干殘留：

1. **`mix-blend-mode: screen` 在 Chromium/Electron 合成器上讓整個覆蓋層消失**（實測：黑底 + `triggerClickAtLocal` → `capturePage` 全黑、max=0；把 host 的 `mixBlendMode` 改成 `normal` 後同一次觸發立刻出現藍盤＋白環＋光暈，中心亮像素 40k）。
   - 原探針「capturePage 在 HUD 區域有藍色像素」是**假陽性**：HUD 自己的藍色喇叭圖示就有上千顆 `B>235 & B-R>15` 像素，與特效無關（所以 6/6 全綠卻沒抓到）。
   - 修：host/canvas 一律 `mix-blend-mode: normal`、`createRebuiltTouchFx` 傳 `manageTargetStyle:false`（不讓 vendor 的 `acquireTargetStyle` 把 host 強制設回 screen）。上游 `copy.frag` 已把 `alpha = max(r,g,b)`，normal 合成（premultiplied canvas）等效遊戲 `AlphaBlendAdd`（`src + dst*(1-a)`），黑底上顏色與上游展示一致、亮色 UI 上也可見。
2. **初始就是 `normal` 的 fixed 高 z-index 覆蓋層仍不會被合成**（實測逐 CSS 變體：`base` 0 亮像素；加 `will-change:transform`／`transform:translateZ(0)`／`isolation:isolate`／`opacity:0.999`／改 `position:absolute` 皆 14k–16k 亮像素）。
   - 修：host 加 `willChange:'transform'` 強制建立 composited layer。
3. **`setManualMode(false)` 用 `wake()` 而不是 `renderLoop.resume()`**：`renderLoop.suspend()` 設 `suspended=true`，而 `wake()` 內 `if (disposed || suspended || running) return;` 直接返回 → 匯出（`setExporting(true)`）結束後 `setExporting(false)` 無法復活 rAF，自動播放永久停擺、之後點擊都沒特效（重新整理頁面才恢復）。
   - 修：vendor `renderer.ts`（與 `scripts/vendor_touch_effect.mjs`）改 `else renderLoop.resume()`；單元探針加守衛、實機探針加「手動時鐘切回自動後再點擊」黑底 capturePage 驗證。
4. **殘留清理**：Stage 5 仍呼叫 `window.__setBloom('thr',1.0)`／`('int',1.7)`（舊 Pixi HDR bloom 架構殘留，會讓 `BLOOM.int=1.7` 開啟並白建 13 張 bloom RT）→ 移除；`window.__bloomGate()` 的 `__baClickFxPixi` 死引用改指 `__baClickFxTouch`；`config.performance.pixelRatioCap = 1` 移除（回上游預設 2，高 DPI 螢幕不再半解析度）；`destroy()` 補移除 resize listener；過時註解（app.js Stage 5、vendor 腳本、測試檔頭）全部更正。
5. **上游 pointer capture 吃掉所有 UI 按鈕 click**（使用者回報「按鈕都按不下去」）：`config.input.pointerCapture` 預設 `true` → `pointerDown` 時 `target.setPointerCapture(pointerId)`，target 是 `pointer-events:none` 的覆蓋層 host；pointerup 被重定向到 host，click 的目標變成 pointerdown/pointerup 的共同祖先（body）→ 所有按鈕收不到 click。
   - 實機重現：CDP 真實點擊 `#btnStudents` → 側欄 `open=false`；修 `config.input.pointerCapture = false` 後 `opened=true`（pointer 事件本來就綁在 window，視窗內拖曳不需 capture）。
   - 探針：overlay probe 新增「真實 CDP 點擊 `#btnStudents` 能開／關側欄」一項（修前 FAIL、修後 PASS），`clickfx_curves_test` 加 `pointerCapture=false` 守衛（**53/53**）。
6. **探針強化**：`tests/touch_effect_overlay_probe_main.js` 改成 **9 項**——新增「host/canvas 非 screen」「黑底 capturePage 中心有特效（正常模式）」「手動時鐘切回自動後仍有特效（post）」「CDP 真點擊按鈕」四項真判定，取代原本的 HUD 藍像素假陽性；`tests/clickfx_curves_test.mjs` **53/53**（加 `renderLoop.resume`、`willChange`、`manageTargetStyle:false`、`pointerCapture=false`、`__setBloom` 移除守衛、修弱斷言）。
7. **驗證**：overlay probe **9/9 PASS**（pre 24,373 / post 23,675 中心亮像素、落點誤差 0–1px、錄影疊加 26,188、按鈕可點、0 GL error）、`ui26` 13/13、`gcl_row_probes` 99/99、`npm run lint` PASS、`vite build` 成功（`?url` 的 4 張 FX_TEX 正確 emit／inline、`unity-scene.json` 進 bundle；驗完已還原 `dist`／`index.prod.html` 不改變使用者產物）。

### 2026-12-25 追加修 4：匯出影片期間鎖定互動

- 需求（使用者）：「匯出影片時鎖定互動」。
- 實作（`renderer/app.js`，`exporting` 宣告旁）：匯出期間在 window **capture** 階段攔截 `pointerdown/move/up/cancel、mousedown/up、click/dblclick/auxclick、contextmenu、wheel、touchstart/move/end、dragstart/dragover/drop、keydown/keypress/keyup` → `stopImmediatePropagation()`＋`preventDefault()`；事件不會到 document／目標元素，window 上的 bubble listener（大廳 `onGesture`、Touch-Effect input-controller）也收不到。唯一放行：`#recBadge` 內的停止鈕（`e.target.closest('#recBadge')`）。`exporting=false` 時 listener 直接 return，零常駐成本。
- `index.html`：`body.recording` 隱藏清單補 `#rankPanel、#volPanel、#skipConfirm、#appConfirm、#toast、#rotateHint、#titleNotice`（原本只隱藏 HUD／側欄／面板／對話框）。
- 探針：`tests/export_lock_probe_main.js`（真 `require('../main.js')`＋真 preload／IPC／ffmpeg，`EXPORT_DIR` 自動存檔）**7/7 PASS**：匯出中 dispatch keydown → window bubble listener 收不到；匯出中 CDP 點 `#btnStudents` 原座標 → document pointerdown 收不到、側欄不開；CDP 點 `#recStop` 放行並中止匯出；中止後解鎖（keydown 恢復、側欄可開）；完整 Idle 匯出跑完寫出 `Hanako_home_idle_3s_1600x900.mp4`（1.9MB）；匯出後解鎖。**突變**：把鎖攔截改成直接 return → 「匯出中鍵盤被鎖」「匯出中點擊被鎖」兩項立刻 FAIL（其餘 5 項 PASS），還原後 7/7。

### 2026-12-25 追加修 5：人氣排行頭貼／UI 不露資源 key／懸停維持 BA 游標

- 需求（使用者）：①「人氣排行要顯示頭貼」②「應用程式盡量別出現 CH0070、Yuuka_home 等等的編號，一般使用者不需要知道。但是有些角色會有重複的大廳，要如何區隔？」③「懸停時不要有小手圖標，維持 BA 游標」。
- **人氣排行頭貼**：`renderRankList` 每列加 `.rank-face`（`lobbyIconFile(r.lobby)` → `assets/students/<icon>`，32px 圓角方框；無頭貼者（C04 九廳等）灰底 `.rank-face-ph` 佔位）；`.sg-rank` grid 加 40px 頭貼欄（`32px 40px minmax(100px,1.5fr) auto auto auto`），移除原本的 raw key 欄。
- **不露資源 key（統一 helper）**：
  - `lobbyDisplayLabel(key)`：學生名（`students_data`，多語言）→ 官方廳名短名（`lobby_display_names` 剝「的紀念大廳」）→ 通用名「紀念大廳 N」（C04 九廳 CH0252 等全表無名者，N 取 key 內數字；不再顯示 `CH0252`）。
  - `lobbyVariantTag(key, display)`：撞名區隔標籤＝variant（多人／泳裝／新年…）→ 官方廳名短名（與顯示名不同時，例「白子＊TERROR」「明日奈(制服)」「澪紗(魔法少女)」）→ 呼叫端 fallback「原版」。
  - `lobbyIconFile(key)`：頭貼查找鏈（costumeIconKey → core → 剝後綴），側欄／資訊面板／排行共用。
  - `lobbyFileBase(key)`：匯出檔名用顯示名（sanitize），`浦和花子_idle_3s_1600x900.mp4`。
  - 套用位置：側欄撞名 tag（原 `c.key.replace(...)` 改 `lobbyVariantTag || 原版`；只對「無 variant 標籤的光桿組」撞名才加 tag，`_bareDup`）、排行（去 raw key）、儲存空間（待下載列不再顯示 key、已安裝 row title 改顯示名、pack 名稱 fallback）、角色名 `#charName`、角色介紹 `infoName`、載入文字、匯出面板 `#expChar`、分享 toast、桌布大廳列表 keyhint、匯出檔名。
  - i18n：`lobby.unnamed`（紀念大廳／纪念大厅／メモリアルロビー／Memorial Lobby／메모리얼 로비）、`variant.original`（原版／原版／オリジナル／Original／오리지널）5 語言。
  - 撞名實例（資料實測）：白子 → `Shiroko_home`「原版」vs `CH0263_home`「白子＊TERROR」vs `LobbyShiroko_multi`「多人」；澪紗 → `CH0326_home`「澪紗(魔法少女)」vs `CH0167_home`「澪紗」；明日奈 → `Asuna_home`「原版」vs `CH0281_home`「明日奈(制服)」；`Hoshino_home` 無 tag（`LobbyHoshino_multi` 已有「多人」）。
- **懸停維持 BA 游標**：`index.html` 30 處 `cursor: pointer` 全部改成 `cursor: var(--cur-img) var(--cur-hx) var(--cur-hy), pointer`（BA 游標啟用時吃 `--cur-img`；`html.ba-cursor-off * { cursor: auto !important }` 仍覆蓋）。現有 `cursor: default/wait`（disabled）不動。
- **探針**：`tests/lobby_labels_probe_main.js`（Electron，自起 vite 5198）**11/11 PASS**——`#charName`＝浦和花子；側欄 284 卡 0 個含 `CH####／*_home／*_multi`、275 張頭貼、撞名 tag 如上；computed cursor 4 個取樣皆含 `url(--cur-img)`；排行（注入假 stats cache）8 列全有頭貼（7 img＋1 placeholder）、0 個 raw key、CH0070→百合園聖亞／Yuuka→早瀬優香／CH0252→紀念大廳 252、撞名 tag 正確；角色介紹顯示學生名＋頭貼；靜態守衛（index.html 無 `cursor: pointer`、app.js 不再輸出 raw key）。截圖：`~/.cache/ba-probe/lobby-labels/{sidebar,rank}.png`。
- 既有回歸：`ui26` 13/13、`export_lock_probe` 7/7（檔名改為 `浦和花子_idle_3s_1600x900.mp4`）、`clickfx_curves_test` 53/53、`gcl_row_probes` 99/99（app.js 行號漂移已重錨，三條手動修正 uLens2→9060／flip→7214／psrEnabled→14694）、`tween_blur_post_test` PASS、`npm run lint` PASS、`ui_polish_static_test` 135/16（16 條既有 meta fail 不變）。

### 2026-12-25 追加修 6：Now Loading Tip 改「載入／下載」文字提示（不再顯示遊戲原圖）

- 需求（使用者）：「Tip 提示的內容我想要改成載入、下載，而不是遊戲原圖，雖然這會比較不像遊戲。」
- `renderer/app.js`：`NL_TIPS` 改用 7 條 `nlTip.*` 輪替；`showNowLoading()` 不再呼叫 `setNlTipImage()`（並移除 `.nl-tipimg`）；`applyDocLang()` 不再 `preloadNlTips()`；刪除 `NL_TIP_IMGS`／`nlTipLangKey`／`nlTipPickId`／`setNlTipImage`／`preloadNlTips`／`_nlTipImgKey` 等原圖路徑；`ba_debug.ui.nlTipFixed/nlTipInfo` 改 no-op／`{ key: null }`。
- Tip 卡改走原本 CSS 卡框（19.48vw／21.06vh／61.04vw×57.31vh）＋`Tip!` 標籤＋置中藍字（1.7vw）：`#nlTipImg` 永不設 src／不顯示；`loading_tip_*.webp` 不再被引用（core pack 仍含舊圖，未下載）。
- i18n `nlTip.*`（5 語言）：
  - 載入：`load1` 第一次進大廳自動下載所需資源、之後可離線；`load2` 切換大廳只載入該廳骨架與場景、已下載從本機讀取；`load3` 網路較慢時載入變長；`load4` 畫面長時間沒反應可重整或重啟。
  - 下載：`dl1` 在「設定 → 管理空間」一次預先下載所有大廳；`dl2` 下載中可在「設定 → 管理空間」看進度、停止或刪除；`dl3` 只下載常用大廳可省空間。
- 探針：新 `tests/loading_tip_text_probe_main.js`（Electron，自起 vite 5199）**7/7 PASS**——無 `.nl-tipimg`、`#nlTipImg` 無 src/`display:none`、`Tip!` 與文字可見、文字為 nlTip 且非 about 操作提示、卡片幾何 `[374,227,1172,619]`（19.48vw／21.06vh／61.04vw×57.31vh）、頁面內連續 14 次 `fadeIn` 同步與 30ms 後皆非空且覆蓋 7 條、靜態無 `setNlTipImage`/`preloadNlTips`/`NL_TIP_IMGS`、5 語言各 7 條。截圖 `~/.cache/ba-probe/loading-tip/tip.png`。
- 同步更新既有探針：`tests/ui20_probe_main.js` 的 `ui25n-nowloading` 改文字版斷言（CSS 卡框幾何＋Tip!＋nlTip 文字；移除 2.5r 真圖斷言與測試時重新加回 `.nl-tipimg`）→ PASS（ui20 整體 0 FAIL，`ui25-pixel` SKIP 因 1920×1080 非 1040）；`tests/prod_package_smoke.mjs` 的 B2/F3 改看 `#nlTipText`（不再等 `#nlTipImg` 載入）。
- 回歸：`gcl_row_probes` 重錨 99/99 直接命中、`clickfx_curves_test` 53/53、`ui_polish_static_test` 135/16（16 條既有）、`tween_blur_post_test` PASS、`npm run lint` PASS。

### 2026-12-25 追加修 7：Now Loading Tip 卡顯示「正在忙的項目＋進度」

- 需求（使用者）：「Tip 頁面除顯示遊玩教學以外，也顯示正在忙的項目（如下載大廳、載入大廳）以及進度。」
- UI（`index.html`）：`#nlCard` 底部加 `#nlBusy`（`#nlBusyTitle`／`#nlBusyPct`／`#nlBusyBar[role=progressbar]`＋`#nlBusyFill`／`#nlBusyDetail`），絕對定位 `left/right 5vw`、`bottom 3.4vh`，不擠動置中的 Tip 文字；無進行中工作時 `hidden`（`display:none`）；`#nlBusy.indet` 支援不確定進度滑動動畫（`prefers-reduced-motion` 停用）；`.nl-tipimg` 模式隱藏。
- 狀態機（`renderer/app.js`）：`nlBusySet(title, pct, detail)`／`nlBusyClear()`／`nlBusyDlProgress(displayName, p)`；`_nlBusyLog`（上限 200 筆，`window.__nlBusyLog`）供探針讀精確序列。`showNowLoading()` 先清忙碌列；`fadeOut()` 450ms 後清（期間若再次 `#fade.on` 則不清）。
- 載入大廳各階段（`loadLobby`）：0 檢查大廳資源 → 5 → 10 讀取角色資料（ensureLobbyAssets 後）→ 25（`Assets.load`＋`ensureLiveAtlas` 後）→ 40 準備光影（`Spine.from`＋`fixAdditiveSlots` 後）→ 55 建立大廳（`prepareHdrLights` 後）→ 70 載入場景（`loadScene` 前）→ 85（`loadScene` 後）→ 95 完成載入（`setAnimationWithClipMix` 後）→ 100（`fadeOut` 前）；early return／catch 清忙碌列。
- 下載大廳（`ensureLobbyAssets` 的 `onDownloadProgress`；`quiet` 管理空間路徑不動）：標題「下載大廳：{name}」，細節用既有 `dl.downloading`／`dl.extracting`／`dl.packDone`（`packLabel`），跨包總進度 `((index + 包內百分比)/total)*100`；`extracting` 事件 percent 固定 0 → 以 1 計不倒退；下載完切回「載入大廳」繼續。
- i18n：`nlBusy.loadLobby`／`nlBusy.dlLobby`（含 `{name}`）＋`nlBusy.check`／`spine`／`hdr`／`build`／`scene`／`finish`，5 語言各 8 條。
- 探針：新 `tests/loading_busy_probe_main.js`（Electron，自起 vite 5199，`mute-audio`＋`setAudioMuted(true)`；session 擋掉 assets worker 避免開機真下載，頁內 override `checkAssets`/`ensureLobby` 走確定性 cached／download-progress 腳本）**15/15 PASS**——無工作時 `#nlBusy` hidden；切廳載入序列 `[0,5,10,25,40,55,70,85,95,100]` 單調、六階段細節齊、完成後 `#fade` 收；下載序列 `[0,20,50,50,80]` 單調（40% of 1/2→20%、extracting/done→50%、60% of 2/2→80%）、細節含下載／解壓縮、下載後切回載入；`fill`/`aria-valuenow` 與 20% 同步、忙碌列在卡框內（`[473,720,1447,807]` ⊂ `[374,227,1546,846]`）；`showNowLoading` 清忙碌列；靜態守衛＋i18n 5×8。截圖 `~/.cache/ba-probe/loading-tip/busy.png`。**突變**：拿掉 `nlBusyDlProgress` 接線 → 6 項 FAIL，還原 15/15。
- 回歸：`loading_tip_text_probe_main.js` 7/7、`gcl_row_probes` 99/99（app.js 行號 +87 重錨）、`ui_polish_static_test` 135/16（16 條既有）、`npm run lint` PASS。

### 2026-12-25 追加修 8：值日生選擇彈窗「已選擇優先」核取方塊

- 需求（使用者）：「選擇值日生的排序功能要多一個選項：已選擇的值日生排在前面。」後續更正：「已選擇優先應該是核取方塊才對。」
- UI（`index.html`）：`#spFilterPop` 排序分頁維持兩個排序單選（`#spSortName` 名字／`#spSortTop` 人氣排行），另加一個獨立核取方塊 `#spSelFirst`（`type="checkbox"`、`data-i18n="picker.sortSelected"`＝已選擇優先／已选择优先／選択済み優先／Selected first／선택 우선）——可與任一種排序並用。
- 狀態（`renderer/app.js`）：`_sbSort` 維持 `'name' | 'top'`；新增 `_sbSelFirst`（localStorage `ba_sbSelFirst='1'`）；`syncSpFilterUI`／`spFilterConfirm`／`openSpFilter`／全部重置（reset 回 `selFirst:false`）／事件接線同步；排序鈕標籤 `#spSortLabel` 只顯示名字／人氣排行。
- 排序語意（`renderSidebar`）：
  - 先照 `_sbSort`（名字／人氣排行）＋`_sbDir`（asc/desc）排好群組；`_sbSelFirst` 開啟時再把「有已勾選值日生」的群組（同組取最小角標號碼）依號碼 1,2,… 移到前面，其餘維持上面的排序；釘選／其他兩段各自套用。
  - 同組多變體：組內已選取的變體排到最前（依號碼），其餘維持主變體在前。
  - 方向鈕（遞減）只作用在未選取部分（已選取永遠在前、維持號碼序）。
  - `spToggleCard`：`_sbSelFirst` 時勾選／取消後呼叫 `renderSidebar()`（保留捲動位置）即時重排＋重編號；其他情況仍只 `syncCardSelection()`。
- 探針：`tests/picker_sort_selected_probe_main.js`（Electron，自起 vite 5197，`mute-audio`＋`setAudioMuted(true)`、獨立 userData、session 擋 assets worker）**18/18 PASS**——checkbox 型別與標籤、確認後標籤不變＋localStorage、無選取＝名字序、勾第一張置頂號碼 1、勾第二張 1,2 且其餘名字序、同組變體（LobbyHoshino_multi 排到 Hoshino_home 前）、取消回原位＋重編號、遞減只反轉未選取、與人氣排行並用（兩者同時勾選、取消勾選回純排序）、重新載入後持續生效、靜態守衛＋i18n 5 語言。**突變**：`spToggleCard` 不重排 → 5 項 FAIL，還原 18/18。
- 回歸：`lobby_labels_probe_main.js` 11/11、`gcl_row_probes` 99/99（app.js 行號重錨）、`npm run lint` PASS。

### 2026-12-26 追加修 9：彩奈的大廳（Arona workpage）＋啟動預設大廳

- 需求（使用者）：「我希望能多一個彩奈的大廳。但不要旁邊的按鈕，放 Spine 就好。啟動時預設都選它。」
- 素材：遊戲「任務」畫面的 Arona workpage spine（`assets-_mx-spinebackground-arona_workpage_daytime_02-*` 2026-03-24 版；骨架＝教室背景＋彩奈，本身不含任務按鈕 UI）。`scripts/install_arona_lobby.py` 從 `~/JP_Bundles_Unzipped` 抽 `arona_workpage_daytime_2.skel/.atlas`＋2 張 2048×2048 圖集頁 → `assets/spine/Arona_home/`，並把 `Arona_home` 條目寫進兩份 `lobby_index.json`（285→286 廳）。重跑可重現、`--dry-run` 只檢查。
- 顯示名／頭貼：`lobby_display_names.json` 加 `Arona_home`（tw 彩奈／jp アロナ／en Arona／kr 아로나；src 標記為 manual，非 LocalizeEtc）；頭貼 `assets/students/Arona.webp`（120×120，由 `uis-00_images-_mxload-textures-2025-07-02_assets_all_56311866.bundle` 的 `Image_Char_Arona2`（304×321，就是 `Icon_Arona` prefab 用的那張）中心裁切）＋`icon_index.json` 加 `arona → Arona.webp`。
- 渲染（`renderer/app.js`，`WORKPAGE_LOBBIES` 表）：
  - 遊戲 prefab（`ui-uiwork-_mxload-prefabs-2026-03-24_assets_all_1378109466.bundle`）Actor 狀態：背景 `Idle_background_00`（TrackIndex 0）；彩奈 `Idle_02` Sit 6.667~13.333s、`Idle_00` Sleep 10~20s、`Idle_01` Watch 10~20s、`Idle_03` Pot 6.667~13.333s。
  - `loadIdleClip(entry, name)`／`resolveIdleClip()`：workpage 廳預設姿勢＝`Idle_02`；`startWorkpageCycle()`：track 0 依 min~max 秒輪換姿勢（`after()` 進 `state.timers`，換廳／clearTimers／匯出會自動取消），track 4 常駐 `Idle_background_00`（不動 1/2/5 互動軌與 track 0 主 idle）；`playStart()`（含桌布分支／timeline 分支／無開場分支）與 `memoryLobbySkip()` 都接上。
  - 取景：workpage 骨架的 `All_Layer` 在 y=-500（不是大廳相機線 962；內容仍以 y≈962 為螢幕中線）→ `fitScene()` 對 workpage 廳用 `cameraY: 962`；其餘維持原 `Camera_Pos/Camera_Root/All_Layer` → 962 fallback。`charScale = vw/3000 × aspectScale`（1920×1040 → 0.6769）與遊戲截圖（S06/081_067_stage_back.png 等）窗框／海平線位置對齊（背景區 mean abs diff 約 10–30，主要來自背景動畫相位）。
- 啟動預設：`DEFAULT_START_LOBBY = 'Arona_home'`；開機順序＝URL `#lobby=`（明確 deep-link 仍優先）→ `Arona_home`（若在 LOBBY_INDEX）→ 舊的 `ba_lastLobby`／`ORDER[0]` fallback。`ba_lastLobby` 仍照常寫入（桌布「跟隨播放器記憶」沿用）。
- 探針：新 `tests/arona_lobby_probe_main.js`（Electron，自起 vite 5195，`mute-audio`＋`setAudioMuted(true)`，獨立 userData，block worker）**16/16 PASS**——啟動預設 Arona_home（無 hash、經標題畫面 TAP；ba_lastLobby=Hanako_home 時仍 Arona_home）、明確 `#lobby=Hanako_home` 優先、charName 彩奈、cameraTargetY=962＋charScale 0.6769、初始軌 track0 Idle_02／track4 Idle_background_00、截圖非空白（mean 198.2、非暗 99.8%）、≤16s 姿勢輪換到 Idle_00/01/03（track4 時間前進）、點畫面中央不報錯、值日生彈窗卡片＝彩奈＋Arona.webp＋可勾選、切 Hanako 無殘留 track4、切回 Arona 恢復、靜態守衛。**突變**：拿掉 workpage cameraY → 2 項 FAIL（cameraTargetY＋截圖全黑），還原 16/16。截圖：`~/.cache/ba-probe/arona-lobby/arona_idle02.png`、`arona_pose_next.png`。
- 既有測試更新：`lobby_index_integrity_test` 285→286（另把 msg.noSpine 守衛字串同步成含 `nlBusyClear();` 的現行碼）；`lobby_display_names_test` 176/169→177/170，三處呼叫點斷言改認 `lobbyDisplayLabel`（2026-12-25 改接後就過時）；`gcl_row_probes` 重錨 99/99。
- 回歸：`lobby_labels_probe_main.js` 11/11、`picker_sort_selected_probe_main.js` 18/18、`layer_bone_name_test` 16、`spine_page_family_test` 17、`page_material_blend_test` 13、`hdr_colorspace_test` 8、`spine_spec_conformance_test` 19、`npm run lint` PASS、`ui_polish_static_test` 135/16（既有 16 條）。
- 未做（如實）：Assets repo（core pack 來源）尚未加入 `Arona_home`／`Arona.webp`／`lobby_index` → 打包版／正式版要等下次 Assets core 重建才會有大廳（dev／source 已生效）；大廳無 BGM 對應（靜音）、無語音／角色介紹語料（資訊面板顯示彩奈＋頭貼＋無台詞）；`lobby_aspect_scale` 無資料 → 用預設 1.15/1.0（已與遊戲截圖對過）。

### 2026-12-26 追加修 10：彩奈的大廳（workpage）互動／語音／BGM —— 從遊戲資料堆挖出

- 需求（使用者）：「她比較不一樣，不是角色，所以那也不是大廳。請把他在這場合的互動、語音、BGM 從遊戲資料堆挖出來。」
- 資料來源（全部唯讀、可重跑 `scripts/install_arona_workpage.py`）：
  - **互動／狀態機**：`ui-uiwork-_mxload-prefabs-2026-03-24_assets_all_1378109466.bundle` 的 `UIWorkAronaScene_02_Day` prefab（7 個 `SpineSceneActor`：Stand/Sleep/Watch/Sit/AronaSleepSit/AronaSleepPeek/Watering（PotActor 的 stateName 也叫 Sit，以 go 區分））＋ il2cpp 反組譯（`SpineSceneActor` / `SpineScenePlayer` / `UIWorkAronaScene` / `ChatDialog`）。
    - `OnEnable`：全部 actor 關 → 隨機挑一個 `isIdle` 的 actor `SetAnimation`（等機率）。
    - `SetAnimation(actor)`：舊 actor 軌 `SetEmptyAnimation(track,0)` → 套 `idleTracks`（mix＝`MixDuration` 0 → `SkeletonData.defaultMix` 0.2）→ `PlayDialog(Enter=1)`。
    - `PlayDialog(cond)`：`ChatDialog.Init(category, characterId, costumeId, cond)` → `StartDialog(true)`；`cond==Enter` 另起 `CoPlayIdleDialog`：每 `random(min,max)` 秒 `StartDialog(false)`（Idle 群組；對話中＝跳過，等下一輪）。
    - 點擊（BoxCollider；Stand 的 collider 停用）→ `SpineScenePlayer.Interact(actor)`：套 `interactionTracks`（每軌一次、非 loop）→ `actor.Interact(duration)`（`PlayDialog(Exit=2)`）→ 等 `duration=max(MixDuration+clip.duration)` → `SetAnimation(stateAfterInteraction='Stand')`。
    - Stand 的 idleTracks 是 `Dummy` → idle 計時 min=max=0 → 連續播類別 12（UIWork）Idle 群組。
  - **對話／語音**：`~/c04_dl/decrypted/ExcelDB.sqlite.db` 的 `CharacterDialogDBSchema`（DialogCategory 12/18/19/20/51/54/78 ＋夜間 48/49/50/52/53/79；DialogType 0=Talk 1=Think 2=UITalk；DialogCondition 0=Idle 1=Enter 2=Exit；GroupId/DisplayOrder；ApplyPosition＋PosX/PosY；LocalizeKR/JP；VoiceId[]）＋ `VoiceDBSchema`（Id hash → `Audio/VOC_JP/<folder>/<clip>`）。
    - 語音檔（media）＝`~/BA-MemorialLobby-Assets/assets/voice/{JP,KR}_{Arona,NP0035}/`；腳本只複製本表引用到的 clip（84 個 clip）。
      2026-12-27 更新（Landing-SPEC §2）：watchpot 4 檔已由國際服 KR 語音包（`KR_Arona.zip`／`KR_NP0035.zip`）補齊，KR 缺檔只剩 watering 4 檔 → 播放時退回 JP；類別 79（PlanaPotActor）的語音走 `wpPlayClip` 的 KR 換軌，不再必經 JP fallback。
    - 說話者＝VoiceDB 路徑資料夾（`JP_Arona`→彩奈、`JP_NP0035`→普拉娜；共存場景每句各自有位置）。
    - 時長：有語音＝等音檔長度（每句最後一個 clip +0.5s，`ChatDialog.<CoDialog>` 語意）；無語音＝表上 `Duration`（ms）或預設 2.2s。
  - **BGM**：`BGMUIDBSchema` 的 `UIPrefab`＝`xxhash32("UIWork")`＝2883408052 → `BGMId 22` → `BGMDBSchema` `Audio/BGM/Theme_22`（volume 1.0、transition 0.2s、loopStart/End 0＝整首 loop）；音檔 `~/BA-MemorialLobby-Assets/assets/bgm/Theme_22.ogg(.m4a)` → `assets/bgm/`。
- 產物：
  - `assets/data/arona_workpage.json`（states[]：idleTracks/interactionTracks/min~max/after/actor pos/BoxCollider/ChatDialog 三框 sprite+pos+offset+字級錨點；dialogs{}：idle 群組／enter／exit，每句 speaker/type/jp/kr/duration/applyPosition/pos/voices；bgm；speakers）。
  - `assets/voice/{JP,KR}_Arona`、`assets/voice/{JP,KR}_NP0035`（84 clip × ogg/m4a，只複製引用到的）、`assets/bgm/Theme_22.ogg+.m4a`。
- 程式（`renderer/app.js`）：
  - `WP_DATA`（`loadBootData` 載入 `arona_workpage.json`）；`WORKPAGE_LOBBIES.Arona_home`＝`bgAnim Idle_background_00`／`bgm Theme_22.ogg`／`cameraY 962`；`bgmForLobby` workpage 回 `WP_DATA.bgm.file`；`loadIdleClip`/`resolveIdleClip` workpage 回 `bgAnim`（track 0）。
  - `startWorkpageScene()`（取代舊 `startWorkpageCycle` 姿勢輪換；舊版是猜的、非遊戲行為）：track 0 常駐背景；非匯出時隨機 isIdle state → `wpSetState`（清 track1..6、套 idleTracks、`wpPlayDialog(1)`＋`wpArmIdle`）。
  - `wpPlayDialog(cond)`：Idle 隨機一組（群組內照 DisplayOrder）；Enter/Exit 隨機一句；`wpDialogSeq` 打斷舊對話（`wpStopAudio`＋`wpWakeAll`）；`wpRunLine` 播泡泡＋語音；`wpArmIdle` 依 state min~max（Stand 16ms 輪詢）。
  - `wpShowBubble(line)`：泡泡框位置＝actor pos×100＋（ApplyPosition ? 表上 pos : 框 pos）＋ sprite 左上角 offset（UI px，相對 spine 骨架原點）；`positionWorkpageChat()` 以 `ax=vw/2, ay=vh/2+sceneBiasY`、`x=ax+X*cs, y=ay−Y*cs` 換算（與遊戲截圖 Sit Enter 泡泡中心對齊 ±~20px）；`positionChat()` workpage 分支。
  - `wpInteract()`：互動軌各一次（mix 0.2）→ `wpPlayDialog(2)` → `duration` 後 `wpSetState(Stand)`；`wpTapAt(px,py)` 用目前 state 的 BoxCollider（actor 本地 ×100＝UI px）hit-test；`onPointerDown` workpage 直接 return（不跑 EyeIK／按住手勢）；`onPointerUp` quick tap 走 `wpTapAt`；`restTracks()` workpage 不碰（track1..6 由狀態機擁有）；`loadLobby` 開頭 `wpReset()`。
  - `index.html`：新增 `#chatDialog[data-dtype="UITalk"]` 樣式（`Common_Balloon_Type2.png` 9-slice 48/60/60/60、padding 65/132/13/125、字級 62、行高 84、色 #294157——prefab ChatDialog Type 2）；`applyUiThemeTextures` 加 `uitalk`。
  - `ba_debug.wpProbe()`／`wpInteract()`／`wpTapAt(x,y)`；`window.__wpLog` 記錄 state/dialog/bubble/voice/interact。
- 探針：`tests/arona_lobby_probe_main.js` 改寫成 **27 項**（Electron，自起 vite 5195，`mute-audio`＋`setAudioMuted(true)`，獨立 userData，block worker）**27/27 PASS**——預設啟動／deep-link、取景、初始 track0 背景＋隨機 isIdle state idleTracks、初始 Enter 對話（cond=1）＋語音＋泡泡文字 ∈ 表、Idle 計時（≤max+3s 出現 cond=0 群組 ∈ 表）、BoxCollider 點擊→interactionTracks 全數＋Exit 對話（cond=2）、互動期間 track 播放非 loop、約 1.37s 後轉 Stand（類別 12、track1/2＝Dummy）、Stand 後類別 12 Idle 連續播、Stand 再點不觸發、BGM＝Theme_22.ogg 播放中、切 Hanako 無殘留＋BGM 換掉、切回 Arona 恢復、值日生卡片、靜態守衛（json 7 states/7 白天類別、語音 JP 全在/KR 只缺 watering+watchpot、BGM 檔、scripts）。截圖 `~/.cache/ba-probe/arona-lobby/{arona_state_initial,arona_interact}.png`。**突變**：拿掉 `wpPlayDialog(2, tok)` → 1 項 FAIL（Exit 對話），還原 27/27。
- 回歸：`gcl_row_probes` 重錨 99/99（app.js +~335 行漂移）、`lobby_index_integrity_test` 38/0、`lobby_display_names_test` 20、`lobby_audio_probe` 25、`clickfx_curves_test` 53/0、`spine_value_golden_test` 10/0、`post_gaps_probe` 274、`npm run lint` PASS；`ui_polish_static_test` 135/16（既有 16 條）、`spine_noise_l3_test` CH0326_home 1e-6 差（既有、非本輪）。
- 如實限制：TW/EN 台詞文字不在本機 ExcelDB（1.74 JP 表只有 KR/JP 欄）→ 非 KR 語音語言時泡泡顯示 JP；夜間（Plana）場景 spine 尚未安裝，但 48/49/50/52/53/79 對話資料已一併收進 JSON；對話泡泡沒有做 prefab 的 TweenAlpha 曲線（沿用既有氣泡淡入淡出）；表情 FX／退場 FX（EmoticonParent/FxExit）未做；`duration` 只在無語音句使用。

### 2026-12-27 追加修 11：挖掘成果落地班（Landing-SPEC §1–§6）＋首頁導覽列

依 `arona-invest/ux/LANDING-SPEC.md` §9 更新本文件。機制級的「已驗／未驗／不符／不適用」逐項帳本
（含 probe 與反組譯證據編號）在 `arona-invest/ux/mechanism-ledger.md`（工作頁機制帳本），本節只記
使用者看得到的 UI／文件面變更。行號以本輪結束時的 `renderer/app.js`（19,678 行）為準；後續改碼漂移
以 `tests/gcl_row_probes_test.mjs` 的重錨機制追蹤。

#### 1. 首頁底部導覽列（`#navBar`）＋面板靠右＋互斥＋值日生面板不模糊

- **首頁導覽列**：`index.html` 新增 `#navBar`（值日生／人氣排行／桌布／匯出影片四項；值日生與
  人氣排行沿既有按鈕 id），`app.js` 走 `navAction`（app.js:13887-13893）——工作頁（首頁）觸發
  `wpNavSay(key)`：切 Stand → 站姿 UITalk 泡泡顯示導覽台詞（`assets/data/arona_nav_lines.json`，
  5 語自寫文案，無語音）→ 約 350ms 後開目標面板；一般廳照既有入口（`wpActive()` 為 false 直接
  toggle）。`exporting`／`animActive`／載入畫面期間不反應。
- **面板互斥**（app.js:4736-4776）：`wpNavOpenKey()` 辨識目前開著的面板（duty↔`#sidePanel`、
  rank↔`#rankPanel`、export↔`#exportPanel`、settings／wallpaper↔`#settingsPanel` 依桌布分頁）；
  `wpNavCloseAll()` 先全部關掉。點的正是開著的那一項 → 直接關閉、不重播台詞（toggle 直覺）；
  點別項 → 先全關再開目標。導覽列上永遠只有一個面板開著。
- **面板靠右**（index.html:3939-3949）：`body.home` 下 `#sidePanel/#rankPanel/#exportPanel.open` 改
  `flex-direction: row; justify-content: flex-end`＋`--home-panel-right` 內距——容器維持 `inset:0`，
  面板貼右、不壓立繪（舊 column 方向會讓 `flex-end` 變貼底、`center` 變置中，實測面板落在視窗外）。
- **值日生面板不模糊**（index.html:3928-3932）：`#sidePanel` 原帶 `backdrop-filter: blur(10px)`＋
  全螢幕容器，在首頁把整個畫面糊掉、且 `inset:0` 容器會攔截面板以外的點擊。修法＝`body.home
  #sidePanel.open` 設 `backdrop-filter: none`＋`pointer-events: none`、只有 `.sp-frame` 收事件
  （`pointer-events: auto`）——不是治標隱藏，一般廳的值日生面板維持原樣（blur＋全螢幕遮罩）。
- **介紹文字不動**：`index.html` 只換鈕圖示（`btnInfo` SVG→sprite），「學生介紹」面板標題
  （index.html:4097）與既有 about 文字未動。

#### 2. 日夜三段開關（白天｜夜晚｜自動）

- `index.html:4052-4060`：`#wpTimeToggle` 三段〔白天｜夜晚｜自動〕；「自動」＝本機時鐘
  07:00–19:00 白天。**「套用到工作頁屬推論」**：遊戲量到的只有大廳常數
  `LobbyDayTimeFrom=7`／`LobbyNightTimeFrom=19`（主線親手解 FlatBuffer＋反組譯兩個 getter），
  工作頁的上層橋接 `set_TargetSpineId` 無呼叫端、靜態分析定不了——這條推論標註同時寫在
  程式註解（app.js:3837-3840）、開關 title（app.js:762）與 index.html 註解，三處齊備。
- 實作（app.js:3841-3863）：`WP_DAY_HOUR_FROM=7`／`WP_NIGHT_HOUR_FROM=19`、
  `wpAutoVariant()`＝`7 ≤ h < 19 → day 否則 night`（本機時鐘近似伺服器時間）、
  `#wpTime=day|night|auto` 深鏈、`localStorage.ba_wpTime` 持久化（存的是**模式**不是解析結果）、
  無值預設手動 `day`（不改變既有行為）。邊界 06:59→night／07:00→day／18:59→day／19:00→night
  由 `tests/arona_landing_probe_main.js` 6a-6d 斷言鎖住。

#### 3. 繁中台詞（Landing-SPEC §1）與國際服解密 DB 路徑

- **來源**：國際服 `ExcelDB` 的 `CharacterDialogExcel`（表 `CharacterDialogDBSchema`）欄位
  `LocalizeTW`（vtable+40；國際服 slot 18）。工作頁 13 個 category、characterId
  9009000（彩奈）／9009005（普拉娜）共 102 列，與日服 102 列全數 join 成功。
- **解密 DB 路徑**：`~/gl_dl/decrypted/ExcelDB.sqlite.db`（360 MB，2026-12-27 09:39 自工作區搬入；
  工作區的原始加密副本已刪）。`scripts/install_arona_workpage.py` 的 `--gl-db` 參數
  （script:594-601）預設就用這條路徑（存在即用）；`read_tw()` 在 script:318-346。
- **runtime**：`wpLineLang()`（app.js:3948-3953）——UI 語言 tw／cn 且該列有 `tw` 欄 → 顯示繁中；
  語音仍走既有 `voiceLang`（jp／kr），文字語言與語音語言是兩個獨立開關。`[USERNAME]` 佔位符在
  `wpLineText()`（app.js:3959）置換／移除。**實測**：`python3` 直讀 `assets/data/arona_workpage.json`
  dialogs＋dialogsNight 全表＝total 102、withTw 102、missing 0。
- **驗收**：`tests/arona_landing_probe_main.js` 1a（102 列都有 tw）與 1b（UI 切繁中後泡泡文字＝tw，
  截圖 `arona-invest/verify/landing/02_day_stand_tw.png`「今天想讓哪些孩子值班呢？彩奈來幫老師安排！」
  BA NotoSansTC 渲染）。

#### 4. KR watchpot 語音（Landing-SPEC §2）

- 來源：國際服 `KR_Arona.zip`／`KR_NP0035.zip` 內 watchpot 4 個 `.ogg`（無 m4a），走既有語音安裝
  流程進 `assets/voice/KR_{Arona,NP0035}/`。**實測**（python 全表掃 dialogs＋dialogsNight 的
  voices[].folder/name 對檔案系統）：KR 缺檔只剩 `KR_Arona` 的 watering 4 檔，watchpot 0 缺。
- runtime：`wpPlayClip()`（app.js:3995-3998）在 `voiceLang==='kr'` 時把 `JP_` 前綴資料夾換成 `KR_`；
  缺檔才退回 JP（audio onerror 的 jpFallback 分支）。探針 `tests/arona_lobby_probe_main.js`
  :744-747 斷言「KR 缺的只剩 watering、不含 watchpot」。

#### 5. 說話口型（Landing-SPEC §3）——四題答案（反組譯為準）

① **何時開始**＝語音開播的同一刻：`wpPlayClip` 在 audio `'playing'` 事件掛 `wpLipStart`
（app.js:4017-4020；另有 canplay+60ms 保險，muted/headless 管線 playing 不觸發時用）。
② **時間來源**＝音訊時鐘 `audio.currentTime`（app.js:4125-4134），`AnimJson` 的 begin/end 以
0.01s 除（:4133，對應反組譯 `0x3115D54 fmul 0.01`）。
③ **`AnimJsonKr` 全 null → 一律用 `AnimJson`**：`install_arona_lipsync.py:23-25` 寫明 blob 實測
vtable vsize 全部＝8（AnimJsonKr 欄位整張表不存在）；runtime 無 Kr 分支。
④ **attachment 實名**（`arona_lipsync.json` mouthAttachments 實錄）：彩奈 `arona_spr`＝
`Mouse_01..Mouse_13`（美術拼字 Mouse）、普拉娜 `np0035_spr`＝`Mouth_01..Mouth_12`；
`wpLipStart` 以 `characterId===9009000` 分流（app.js:4108-4110）、`wpLipFindSlot` 優先
「目前 attachment 名」再退 slot 名（app.js:4087-4098）。無資料句不動嘴（`wpPlayClip` 只在
`WP_LIPSYNC.voices[name]` 存在才掛、`wpLipStart` 對空 items return）；結束／被打斷由
`fin()→wpLipStop`（app.js:4012、4154-4170）還原待機 attachment，`wpReset` 也叫它（app.js:5056）。
**驗收**：landing probe 3a（彩奈 Mouse_01／arona_default_tts）與 3c（普拉娜 Mouth_01／
np0035_work_in_4→np0035_work_in_1_1）量到進行中 attachment；截圖 03／05 的 mouth 欄位
（`verify/landing/measurements.json`）。

#### 6. 工作頁 6 張貼圖補齊（Landing-SPEC §4）＋ BGFX ancInactive 過濾修正

- **補齊**：`assets/particles/common/` 新增 6 張（ls 驗證在檔）——`FX_TEX_Flare_01b`、
  `FX_TEX_Gra_W_Line_03`、`FX_TEX_Noise_33`、`FX_TEX_SCN_Ball_3`（SPEC §4 點名的 4 張）＋
  `FX_TEX_Flare_10`（夜間 `SUN_Flare_00` 的主貼圖，缺它退回 Texture.WHITE 畫出 6899×86 白橫條）＋
  `FX_TEX_Triangle_02_1`（Ring (3)）。權威值登錄在 `TEX_GAME_TRUTH`（app.js:15554-15579，
  2026-12-27 落地班 6 筆＝sRGB＋wrap 由真實依賴 bundle typetree 逐張讀出）：
  `Flare_01b=[h(1),h(1),h(1)]`、`Gra_W_Line_03=[h(1),h(0),h(0)]`、`Noise_33=[h(1),h(0),h(0)]`、
  `SCN_Ball_3=[h(1),h(0),h(0)]`、`Flare_10`／`Triangle_02_1` 同 Flare_01b。與 HEAD 的 157 筆
  比對＝只新增 6 筆、0 改 0 刪。
- **BGFX ancInactive 過濾**（app.js:16873-16879 `bgfxAllowed`）：舊版不查 `goActive`/`ancInactive`，
  把停用的 `FX_UIWorkAronaScene_01_Day_BGFX_1` 子樹（8 顆全 ancInactive=True，含日間 Floor
  Shadow／Floor 01）也放進場＝白天炸出 2 層 5200×5200 白十字光＋左側 Floor Shadow 大矩形；
  夜間也多放 6 顆 ancInactive 舊副本。修正後只對 `group==='BGFX'` 套用（FxEnter／FxExit／表情
  群組是 runtime 動態開關，不吃這條過濾，app.js:16880-16882）。**資料規則重算實測**
  （python 複算 `bgfxAllowed` 五條件）：日 4／進場 68、夜 8／進場 64（`tests/arona_night_probe_main.js`
  check 0 同數）；夜 8 顆＝Floor 01／Floor 01_2／Floor 01_3／SUN_Flare_00..02／Floor Shadow_1／
  Floor Shadow（`verify/landing/measurements.json` dataExpectation）。
- **Floor Shadow 調查與處置**（夜間唯一 ancInactive=False 的 Floor Shadow，path_id
  3584264356325461738）：vAxes=[[536.69,−38.16],[449.77,78.57],[21.38,−695.09]]，XY 兩軸非正交
  （|sin|≈0.242）且 z 軸有實長（zLen≈695 > 0.1×scaleDiv）→ 判「本地 XY 平面傾進 3D」＝地面投影，
  **不是 bug**。處置＝容器套無因次投影矩陣 `vAxes/(fullNet×pxu×kz)`（app.js:16955-16985），
  驗算：5 單位 quad 頂點 × 536.69px/單位的一半＝±1342px 與註解一致；探針實測 bounds
  2612×343＝4932×583（dump px）× 站台縮放，與矩陣模型自洽。停用的另一顆同名 Floor Shadow
  （ancInactive=True）不畫——不是治標隱藏。

#### 7. FX_MAT_Blk_Arona_08 假衝突結案（Landing-SPEC §4 材質色）

- `arona-invest/SPEC.md:140` 寫 `(0.193,0.615,1.0)` 與特效班量到的 `matColor=[5.992157×3]` 「不符」
  ——**實為抄錯欄位**：資料裡 `matColor=[5.992157,5.992157,5.992157]`（tex=FX_MAT_Blk_Arona_08
  的 18 顆系統全同，python 逐顆驗證）；`(0.193,0.615,1.0)` 是**同一顆系統的 `startColor`**
  （`arona_workpage.json` 該系統 `startColor.rgba=[0.193,0.614,1.0,1.0]`）。材質色定案＝
  matColor 5.992157（HDR 白）正確、SPEC §3.1 的數字是 startColor 誤植。
- **已補（2026-12-28 追加修 12）**：SPEC §4 要求的「runtime 實際著色值＝定案值」探針已進
  `tests/arona_landing_probe_main.js`（4a-2 資料面 18 顆全一致＋4c-3 runtime 夜間 6 顆
  經 `__particleSystemsRef()` 讀 `matColor`／`startColor` 比對定案值；`app.js:16593` 的
  系統地圖新增 `matColor`／`startColor` 兩欄）。

#### 8. 內建 Quad 10210 已入 mesh_geom.json（Landing-SPEC §5）

- `dig/quad_mesh.json` 的 `10210`（4 頂點 ±0.5、uv、indices `[0,3,1,3,0,2]`、bounds）已寫進
  `assets/data/mesh_geom.json`（python 比對＝逐值相同、總鍵數 65；`scripts/install_builtin_quad_geom.py
  --check` 實跑 exit 0「已存在且逐值相同」）。與 `BA-MemorialLobby-Assets/data/mesh_geom.json`
  （64 鍵）比對＝0 缺、0 值差、只多 `10210` 一鍵——原本 64 筆未被破壞。
- 引用面：9 顆 #10210 系統（日 7＋夜 PotActorFxExit 的 MeshTri／MeshTri_2，python 逐顆列出）
  的 `wpMeshKeys` 斷言由 landing probe 5b 鎖住（n>0、withGeo≥1、sample.meshGeo={vertices:4,
  indices:6}、9 鍵全在 MESH_GEOM）。

#### 9. 不落地與時序複核（Landing-SPEC §7／§8）

- **不落地**：工作選單進場動畫／背景底圖（`UIAni_Work_Open_M94` 等 11 顆關卡按鈕的三層動畫、
  `Panel/WorkBgTexture`）——以首頁導覽列取代該選單（使用者定案），曲線已存在
  `dig/windowanim_clips_raw.json` 可日後取用；`*_Close` 動畫——日服／國際服目錄全 0 命中，
  判定這版遊戲沒有；粒子 78／72 顆——被排除的 21／13 顆全是 `PSRenderer.m_Enabled=False`
  且無材質，遊戲本來就不畫。
- **時序複核**：`CoPlayFxExit` 等候語意（delay>0 才等）與 `fxExitTimeOffset`（ctor −0.5、
  prefab −0.4、Stand 0.0）與實作一致；**公式被 native 推翻一條**——`NewTrackEntry` 寫入
  `TrackEntry.delay` 恒 0，遊戲 duration＝max(0＋clip.duration)、**MixDuration 不計入**，
  原 `app.js:5020-5023` 的 `d = anim.duration + mix` 照舊 SPEC 實作 → FxExit 打點比遊戲晚
  0.2s。**已修（2026-12-28 追加修 12）**：`app.js:5025` 改 `const d = anim ? anim.duration : 0;`
  （只改這一行、行數不變），FxExit 打點回歸遊戲時序（詳見
  `arona-invest/ux/mechanism-ledger.md`）。摘要逐條記錄於文件。

#### 10. 本輪已知邊界（如實）

- **未來保護缺口（非本輪回歸）**：`makePlaceholderTex`（app.js:15431-15458）載入失敗後會進
  cache 並被 `particleTex()` 視為 truthy，wpGroup 分支的「貼圖就緒才重播」（app.js:17399-17401）
  擋不住 placeholder——若未來再有缺檔，仍會以 placeholder 過 gate。目前 6 張全在檔、無實害。
- **截圖目視看到的未修問題**：日間 `01_day_idle_bgfx.png` 中央仍有一條貫穿上下的銳利垂直白光柱
  （約 x=1100–1140）＋水平白帶（約 y=640–680）——Landing-SPEC §4 要求「補齊後重拍再判斷」，
  補齊後仍在，屬如實回報的未定案項目（形狀與亮度未判定，不宣稱對錯）。
- **既有靜態測試紅燈（非本輪造成，需主線裁決）**：本輪 app.js 17,655→19,678 行，
  `tests/gcl_row_probes_test.mjs` 54 條帳本中 44 條漂移 ≈985..1,274 行（超出 ±64 窗）→
  **已重錨（2026-12-28 追加修 12）**：99/99 PASS（98 條 ±3 直接命中／1 條有界重新定位／
  0 條資料鍵）；`ui_polish_static_test` 149/2（set.postfx 五語缺 key＋hud.restore
  文案，12-27 13:44 非 WIP 落地班引入）；`game_parity_flags_test` ReferenceError
  `_fxUrlIgnored`（commit-pair 隔離樹重跑同紅＝既有測試 bug）；`check_i18n.py` 懸空 12 個
  ＝既有清單逐字相同。
- **工作頁機制帳本**：已驗／未驗／不符／不適用逐項＋證據來源在
  `arona-invest/ux/mechanism-ledger.md`。

### 2026-12-28 追加修 12：收尾補正（FxExit 時序、MAT08 runtime 探針、gcl 重錨、夜間 Stand 粉白閃光結案）

1. **FxExit duration 拿掉 MixDuration（app.js:5025）**：`libil2cpp.so` 反組譯
   （`Player.Interact` 0x31419CC 寫 mixDuration 到 [x0,#0xB0]、0x31419D4 讀
   [x0,#0x90]＝`TrackEntry.delay`；`NewTrackEntry` 0x216011C 把 delay 寫成 0.0）證實
   遊戲 duration＝max(TrackEntry.delay(恒 0) + clip.duration)，MixDuration 不計入。
   改 `const d = anim ? anim.duration : 0;`（同函式註解改「max(TrackEntry.delay(0) +
   clip.duration)，MixDuration 不計（il2cpp Actor.Interact 複核）」）——只改這一行、
   `app.js` 總行數不變（19,678→19,679 係同輪另加系統地圖兩欄所致，見第 2 點）。
   效果：每條 interaction track 不再多 0.2s，FxExit 打點回歸遊戲時序。
   `tests/arona_night_probe_main.js`（:345-358）與 `tests/arona_lobby_probe_main.js`
   （:662-667）用 `fx.delay`（app.js 同份計算）＋事件時差容差 250ms，期望式隨之對齊。
2. **MAT08 runtime 著色值探針（Landing-SPEC §4）**：`window.__particleSystemsRef` 的系統
   地圖（app.js:16593）新增 `matColor`／`startColor` 兩欄（`def` 即 `arona_workpage.json`
   的 sys 物件原引用，無換算；＋1 行，gcl 錨點 17587/17588 仍落在 ±3 內）。landing probe
   新增：**4a-2**（資料面 18 顆 `Particle D (3)_1`／`FX_MAT_Blk_Arona_08` 的
   `matColor=[5.992157×3]`、`startColor.rgba=[0.193,0.615,1,1]` 全一致）與 **4c-3**
   （runtime 夜間 6 顆經 `__particleSystemsRef()` 讀值比對、wpGroup=
   `FX_Blk_Arona_UIWork_Emotion`）——兩者相乘（fragment 乘法鏈）非衝突，帳本 §8 notDone 消帳。
3. **gcl_row_probes_test 44 條重錨**：主線已重錨，本輪實跑
   `node tests/gcl_row_probes_test.mjs` → 99 條 row 級 PASS（98 條 ±3 直接命中／
   1 條有界重新定位／0 條資料鍵）。
4. **05_night_stand_tw 粉色白影＝登場剪影閃光（非 bug）**：資料證實來源＝夜間
   `StandActorFxEnter/FX__Blk_Arona_UIWork_Stand/POS/MeshTri`（group FxEnter，renderMode=4）：
   mesh `FX_MESH_BLK_A_Stand_01`（`mesh_geom.json` 鍵 -3251807618135228523，14 頂點）＋
   材質 `FX_MAT_Blk_Arona_01`（matSlots._Texture=`FX_TEX_Blk_A_Shape_01`），
   `bursts[0] count=2`、`startLifetime=0.5s`、`startColor.rgba=[1,0.353774,0.642994,1]`
   （粉）×(HDR matColor 2.462289)→粉白閃光——是 Stand 登場 0.5s 剪影閃光，**不是 bug**。
5. **本輪未開 Electron**：全部 runtime 斷言（4a-2 靜態可算、4c-3 需 Electron）由工作流程
   代跑 `tests/arona_landing_probe_main.js`＋extraProbes（arona_night／homepage_nav／
   arona_lobby）確認。
6. **把關第一輪失敗的兩項修正（2026-12-28 第二輪）**：
   - **boot timeout（landing／night probe，exit=2）**：Chromium 在 Wayland 視窗被遮蔽時
     會停 rAF → `app.js` 的 `waitFit`（3×rAF）永遠不跑 → `playStart()`／
     `startWorkpageScene()` 不呼叫 → `wpProbe().state` 恆 null（失敗 log 缺 `[layout]` 行
     可證）。修法：`app.js` 的 `waitFit` 改 `runFit`＋`setTimeout(runFit, 1200)` 停擺保險
     （`fitDone` 保證只跑一次；正常路徑行為不變、app.js 行數維持 19,679）；
     `tests/arona_landing_probe_main.js`／`tests/arona_night_probe_main.js` 開頭加
     `disable-renderer-backgrounding`＋`disable-backgrounding-occluded-windows` switches。
   - **loading_tip_text_probe 2 FAIL**：`assets/ui/ui_i18n.json` 缺 `nlTip.load1..4`／
     `nlTip.dl1..3`（`NL_TIPS` 引用的 8 個 key；表內無 → 畫面顯示原 key）。已自
     `~/.cache/ba-probe/arona-home/ui_i18n.new.json`（2026-12-27 合併版）補回 8 key × 5 語
     （5 語 key 數 300→307；`check_i18n.py` 懸空引用清單不變＝仍只有既有 12 個、未動其他
     既有缺 key）。
